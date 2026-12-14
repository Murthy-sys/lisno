import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { apiClient } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { PurchaseRequestPreviousPayments } from "./PurchaseRequestPreviousPayments";
import { paymentOrderFixture, paymentPageFixture } from "./lifecycle/paymentFixtures";
import type { PaymentHistoryPage, PaymentTransactionHistory } from "./lifecycle/lifecycleApi";

const row = (changes: Partial<PaymentTransactionHistory> = {}): PaymentTransactionHistory => ({
  id: "payment-a", orderId: "order-a", vendorId: "vendor-a", kind: "payment", amountPaise: 7434000,
  allocations: [{ milestoneId: "advance", amountPaise: 7434000 }], paidAt: "2026-12-14T06:00:00Z", recordedAt: "2026-12-14T06:05:00Z",
  actorId: "finance-a", method: "bank_transfer", reference: "BANK-001", note: null, evidenceIds: ["receipt-a"], relatedTransactionId: null, reversed: false, ...changes,
});
const page = (items: PaymentTransactionHistory[]): PaymentHistoryPage => ({ projectId: "project-a", items, total: items.length, limit: 10, offset: 0 });
function mount(audience: "admin" | "finance" = "admin") {
  let client: QueryClient;
  function CaptureClient() { client = useQueryClient(); return null; }
  const rendered = renderWithQuery(<MemoryRouter><CaptureClient/><PurchaseRequestPreviousPayments projectId="project-a" orderId="order-a" vendorId="vendor-a" actorId={`${audience}-a`} audience={audience} /></MemoryRouter>);
  return { ...rendered, client: client! };
}
function routes(items: PaymentTransactionHistory[], audience: "admin" | "finance" = "admin") {
  const base = `/api/v1/${audience}/projects/project-a/procurement-lifecycle`;
  const reads: URL[] = [];
  server.use(http.get(`${base}/payments`, ({ request }) => { reads.push(new URL(request.url)); return HttpResponse.json({ data: paymentPageFixture() }); }),
    http.get(`${base}/payments/history`, ({ request }) => { reads.push(new URL(request.url)); return HttpResponse.json({ data: page(items) }); }));
  return { base, reads };
}

describe("Purchase request previous payments", () => {
  it.each(["admin", "finance"] as const)("loads prior order payments without a paid current request for %s", async audience => {
    const { reads } = routes([row()], audience); mount(audience);
    const table = await screen.findByRole("table", { name: "Previous payments" });
    expect(within(table).getByText("₹74,340.00")).toBeVisible();
    expect(within(table).getByRole("rowheader", { name: "Advance" })).toBeVisible();
    expect(within(table).getByText("BANK-001")).toBeVisible();
    expect(within(table).getByText("Payment recorded")).toBeVisible();
    expect(screen.queryByText(/acknowledged/i)).not.toBeInTheDocument();
    expect(reads).toHaveLength(2);
    for (const url of reads) { expect(url.pathname).toContain(`/${audience}/projects/project-a/`); expect(url.searchParams.get("orderId")).toBe("order-a"); expect(url.searchParams.get("vendorId")).toBe("vendor-a"); }
    expect((await axe.run(table, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("shows saved upcoming phases, keeps unknown balances explicit, and excludes settled phases", async () => {
    const { base } = routes([]);
    const order = paymentOrderFixture();
    order.milestones = [{ ...order.milestones[0]!, scheduledRemainingPaise: 0 }, { ...order.milestones[1]!, scheduledRemainingPaise: null, dueDate: null }];
    server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })));
    renderWithQuery(<MemoryRouter><PurchaseRequestPreviousPayments projectId="project-a" orderId="order-a" vendorId="vendor-a" actorId="admin-a" audience="admin" showUpcoming /></MemoryRouter>);
    const table = within(await screen.findByRole("table", { name: "Upcoming payments" }));
    expect(table.queryByRole("rowheader", { name: "Advance" })).not.toBeInTheDocument();
    expect(table.getByText("Not yet confirmed")).toBeVisible();
    expect(table.getByText("Not scheduled")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Completed payments" })).not.toBeInTheDocument();
  });
  it("omits the entire history section when no previous records exist", async () => {
    const { reads } = routes([]); mount();
    await waitFor(() => expect(reads).toHaveLength(2)); await waitFor(() => expect(screen.queryByText("Loading previous payments…")).not.toBeInTheDocument());
    expect(screen.queryByRole("region", { name: "Previous payments" })).not.toBeInTheDocument();
  });
  it.each(["project", "order", "vendor", "metadata"])("rejects mismatched %s without showing foreign details", async mismatch => {
    const { base } = routes([row()]);
    if (mismatch === "metadata") server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture({ ...paymentOrderFixture(), vendorId: "vendor-b" }) })));
    else server.use(http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { ...page([row({ reference: "PRIVATE-FOREIGN", orderId: mismatch === "order" ? "order-b" : "order-a", vendorId: mismatch === "vendor" ? "vendor-b" : "vendor-a" })]), projectId: mismatch === "project" ? "project-b" : "project-a" } })));
    mount(); expect(await screen.findByRole("alert")).toHaveTextContent("do not match");
    expect(screen.queryByText("PRIVATE-FOREIGN")).not.toBeInTheDocument(); expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
  it("does not treat loading or error as an empty list and retries", async () => {
    const { base } = routes([row()]); let failed = true;
    server.use(http.get(`${base}/payments/history`, () => failed ? HttpResponse.json({ error: { message: "Temporary failure" } }, { status: 503 }) : HttpResponse.json({ data: page([row()]) })));
    mount(); expect(screen.getByText("Loading previous payments…")).toHaveTextContent("Loading previous payments");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    failed = false; await userEvent.click(screen.getByRole("button", { name: "Retry previous payments" }));
    expect(await screen.findByRole("table", { name: "Previous payments" })).toBeVisible();
  });
  it("paginates and refreshes the same scoped query after payment invalidation", async () => {
    const { base } = routes([]); const offsets: number[] = []; let updated = false;
    server.use(http.get(`${base}/payments/history`, ({ request }) => { const offset = Number(new URL(request.url).searchParams.get("offset")); offsets.push(offset); return HttpResponse.json({ data: { ...page([row({ reference: updated ? "REFRESHED" : offset ? "SECOND-PAGE" : "FIRST-PAGE" })]), total: 11, offset } }); }));
    const { client } = mount();
    await screen.findByText("FIRST-PAGE"); await userEvent.click(screen.getByRole("button", { name: "Next payments page" }));
    expect(await screen.findByText("SECOND-PAGE")).toBeVisible(); expect(screen.queryByText("FIRST-PAGE")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next payments page" })).toBeDisabled();
    updated = true; await client.invalidateQueries({ queryKey: ["procurement-lifecycle"] });
    expect(await screen.findByText("REFRESHED")).toBeVisible(); expect(offsets).toEqual([0, 10, 10]);
  });
  it("labels opening and reversal records without inventing payment dates or acknowledgement", async () => {
    routes([row({ id: "opening-a", kind: "opening_reconciliation", paidAt: null, method: null, reference: null }), row({ id: "reversal-a", kind: "reversal", paidAt: null, method: null, reference: null, evidenceIds: [], relatedTransactionId: "payment-original" })]); mount();
    const table = within(await screen.findByRole("table", { name: "Previous payments" }));
    expect(table.getByText("Opening balance recorded")).toBeVisible(); expect(table.getByText("Reversal recorded")).toBeVisible();
    expect(table.getAllByText("Recorded date")).toHaveLength(2); expect(screen.queryByText(/acknowledged/i)).not.toBeInTheDocument();
  });
  it("downloads receipts only through the selected Finance project evidence endpoint", async () => {
    routes([row()], "finance");
    const download = vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob: new Blob(["receipt"], { type: "application/pdf" }), filename: "receipt.pdf" });
    const create = vi.fn(() => "blob:synthetic-receipt"); vi.stubGlobal("URL", class extends URL { static createObjectURL = create; static revokeObjectURL = vi.fn(); });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mount("finance"); await userEvent.click(await screen.findByRole("button", { name: "Evidence 1" }));
    await waitFor(() => expect(download).toHaveBeenCalledWith("/finance/projects/project-a/procurement-lifecycle/evidence/receipt-a"));
    expect(click).toHaveBeenCalled(); expect(create).toHaveBeenCalled();
  });
});
