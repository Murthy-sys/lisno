import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { apiClient } from "../../api/client";
import { server } from "../../test/server";
import { ClientPmcWorkspace, groupClientPmcScope } from "./ClientPaymentPanels";
import type { PmcClientScope, PmcDirectPaymentOpportunity, PmcPaymentRequest, PmcScopeLine } from "../pmc-payments/pmcPaymentTypes";
import type { ClientPmcAward } from "../procurement/procurementBasketApi";

const scopeLine = (id: string): PmcScopeLine => ({ sourceLineItemKey: `source-${id}`, mainLineId: id, mainLineName: id === "a" ? "Ceiling" : "Painting" });
const makeRequest = (id: string, orderId = id): PmcPaymentRequest => ({ id, version: 1, sourceDigest: `source-${id}`, projectId: "project-a", projectName: "Project", vendorId: "vendor-a", vendorName: "Same vendor", orderId, orderNumber: `PO-${orderId}`, orderRevisionId: `revision-${orderId}`, milestoneId: "advance", milestoneName: "Advance", itemNames: [orderId === "a" ? "Ceiling" : "Painting"], dueDate: "2026-12-20", amountPaise: id === "a" ? 125050 : 240000, pendingPaise: 0, paidPaise: 0, remainingPaise: id === "a" ? 125050 : 240000, availableToSubmitPaise: id === "a" ? 125050 : 240000, status: "requested", approvalStatus: "approved", clientDecision: null, canApprove: false, canReject: false, canSubmit: true, blockers: [], receipts: [] });
const makeScope = (): PmcClientScope => ({ sourceAvailable: true, approvedLines: [scopeLine("a"), scopeLine("b")], orders: ["a", "b"].map(id => ({ orderId: id, orderNumber: `PO-${id}`, vendorId: "vendor-a", vendorName: "Same vendor", awardId: null, scopeLines: [scopeLine(id)], requestCount: 1 })) });
const makeAward = (id: string): ClientPmcAward => ({ id: `award-${id}`, projectId: "project-a", version: 2, status: "pending_approvals", proposalRevisionId: `proposal-${id}`, requiresRevision: false, canDecide: true, canApprove: true, inductionStatus: "approved", approvalBlocker: null, scopeLines: [scopeLine(id)], issuedPurchaseOrderId: null,
  proposal: { approvalRoute: "client", clientId: "client-a", revision: 1, proposalDigest: `digest-${id}`, vendorId: `vendor-${id}`, vendorName: id === "a" ? "Ceiling vendor" : "Painting vendor", totals: { netPaise: 100000, gstPaise: 18000, totalPaise: 118000 }, terms: "", advanceBasisPoints: 10000, milestones: [{ id: "advance", name: "Advance", basisPoints: 10000, amountPaise: 118000, reviewerSlots: [] }] }, lines: [], approvals: [] });
const path = "/api/v1/client/projects/project-a/pmc-payments";
function RefreshQueries() {
  const client = useQueryClient();
  return <button onClick={() => void client.invalidateQueries()}>Refresh test queries</button>;
}
function mount(scope = makeScope(), rows = [makeRequest("a"), makeRequest("b")], pageSize = 20, awards: ClientPmcAward[] = [], directOpportunities: PmcDirectPaymentOpportunity[] = [], options: { initialEntry?: string; canReadAwards?: boolean } = {}) {
  const fixture = { scope, rows, awards, directOpportunities };
  server.use(http.get(path, ({ request }) => { const url = new URL(request.url); const order = url.searchParams.get("orderId"); const offset = Number(url.searchParams.get("offset") ?? 0); const selected = fixture.rows.filter(row => !order || row.orderId === order); return HttpResponse.json({ data: { items: selected.slice(offset, offset + pageSize), total: selected.length, offset, limit: pageSize, opportunities: [], directOpportunities: fixture.directOpportunities.filter(row => !order || row.orderId === order), clientScope: fixture.scope } }); }), http.get("/api/v1/client/projects/project-a/pmc-awards", () => HttpResponse.json({ data: fixture.awards })));
  return { fixture, ...renderWithQuery(<MemoryRouter initialEntries={[options.initialEntry ?? "/"]}><RefreshQueries /><ClientPmcWorkspace projectId="project-a" actorId="client-a" canReadAwards={options.canReadAwards} /></MemoryRouter>) };
}
const order = (id: string) => within(screen.getByRole("region", { name: `Payments for PO-${id}, Same vendor` }));
async function openReceipt(id: string) { await userEvent.click(await order(id).findByRole("button", { name: new RegExp(`Submit receipt for Advance, PO-${id}`) })); }

const direct = (id: string, milestoneId = "advance"): PmcDirectPaymentOpportunity => ({ orderId: id, orderNumber: `PO-${id}`, orderRevisionId: `revision-${id}`, vendorId: "vendor-a", vendorName: "Same vendor", sourceDigest: `source-${id}`, milestoneId, milestoneName: milestoneId === "advance" ? "Advance" : "Final", itemNames: [id === "a" ? "Ceiling" : "Painting"], amountPaise: id === "a" ? 125050 : 240000, availableToSubmitPaise: id === "a" ? 125050 : 240000, requestId: null, expectedVersion: null, canSubmit: true, blockers: [] });
const visibleField = (id: string, name: RegExp) => order(id).getAllByLabelText(name).find(element => !element.closest("[hidden]"))!;

describe("Client PMC payment panels", () => {
  it("shows complete order totals independently of a settled advance and paginated requests", async () => {
    const scope = makeScope();
    scope.orders[0].paymentSummary = { awardedAmountPaise: 18880000, paidPaise: 3776000, pendingAcknowledgementPaise: 100000, balancePaise: 15104000, nextPayableDate: "2026-12-07", status: "available", nextPayableStatus: "scheduled" };
    scope.orders[1].paymentSummary = { awardedAmountPaise: 2360000, paidPaise: 2360000, pendingAcknowledgementPaise: 0, balancePaise: 0, nextPayableDate: null, status: "available", nextPayableStatus: "fully_paid" };
    const advance = { ...makeRequest("a"), paidPaise: 125050, remainingPaise: 0, status: "acknowledged" as const };
    mount(scope, [advance, { ...makeRequest("later", "a"), milestoneId: "final", milestoneName: "Final" }, makeRequest("b")], 1);
    const summary = await screen.findByLabelText("Work-order summary for PO-a");
    expect(within(summary).getByText("₹1,88,800.00")).toBeVisible();
    expect(within(summary).getByText("₹37,760.00")).toBeVisible();
    expect(within(summary).getByText("₹1,51,040.00")).toBeVisible();
    expect(within(summary).getByText("2026-12-07")).toBeVisible();
    expect(order("a").getByText("Milestone balance").nextElementSibling).toHaveTextContent("₹0.00");
    expect(order("a").getByText(/Awaiting vendor acknowledgement:/)).toHaveTextContent("₹1,000.00");
    expect(order("a").queryByText(/Order revision:/)).not.toBeInTheDocument();
    expect(await order("b").findByText("Fully paid")).toBeVisible();
    await userEvent.click(order("a").getByRole("button", { name: "Load more payments for PO-a" }));
    expect(within(summary).getByText("₹1,51,040.00")).toBeVisible();
  });
  it("preserves unavailable amounts and updates summary after refresh without inventing a date", async () => {
    const { fixture, container } = mount();
    let summary = await screen.findByLabelText("Work-order summary for PO-a");
    expect(within(summary).getAllByText("Unavailable")).toHaveLength(4);
    fixture.scope.orders[0].paymentSummary = { awardedAmountPaise: 200000, paidPaise: null, pendingAcknowledgementPaise: null, balancePaise: null, nextPayableDate: null, status: "unavailable", nextPayableStatus: "unavailable" };
    await userEvent.click(screen.getByRole("button", { name: "Refresh test queries" }));
    await waitFor(() => expect(within(summary).getByText("₹2,000.00")).toBeVisible());
    expect(within(summary).getAllByText("Unavailable")).toHaveLength(3);
    fixture.scope.orders[0].paymentSummary = { awardedAmountPaise: 200000, paidPaise: 100000, pendingAcknowledgementPaise: 0, balancePaise: 100000, nextPayableDate: null, status: "available", nextPayableStatus: "not_scheduled" };
    await userEvent.click(screen.getByRole("button", { name: "Refresh test queries" }));
    expect(await order("a").findByText("Not scheduled")).toBeVisible();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    server.use(http.get(path, () => HttpResponse.json({ error: { code: "FORBIDDEN", message: "Denied" } }, { status: 403 })));
    await userEvent.click(screen.getByRole("button", { name: "Refresh test queries" }));
    await waitFor(() => expect(screen.queryByLabelText("Work-order summary for PO-a")).not.toBeInTheDocument());
  });

  it("hides only confirmed empty scope and reveals new scope after refresh", async () => {
    const { fixture, container } = mount({ sourceAvailable: true, approvedLines: [], orders: [] }, []);
    const panel = container.querySelector("#pmc-payments")!;
    await waitFor(() => expect(panel).not.toBeVisible());
    fixture.scope.approvedLines = [scopeLine("a")];
    await userEvent.click(screen.getByRole("button", { name: "Refresh test queries" }));
    await waitFor(() => expect(panel).toBeVisible());
    expect(screen.getByText("Ceiling", { selector: "strong" })).toBeVisible();
  });
  it("retains a compact empty state for initial and subsequent PMC deep links", async () => {
    const { container } = mount({ sourceAvailable: true, approvedLines: [], orders: [] }, [], 20, [], [], { initialEntry: "/#pmc-payments" });
    expect(await screen.findByText("No PMC items or vendor payments for this project.")).toBeVisible();
    const panel = container.querySelector("#pmc-payments")!;
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(panel).not.toBeVisible());
    window.history.replaceState(null, "", "#pmc-awards");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(panel).toBeVisible());
    expect(panel).toHaveAttribute("open");
    window.history.replaceState(null, "", "/");
  });
  it("reopens a collapsed workspace when moving between PMC deep links", async () => {
    const { container } = mount({ sourceAvailable: true, approvedLines: [], orders: [] }, [], 20, [], [], { initialEntry: "/#pmc-payments" });
    expect(await screen.findByText("No PMC items or vendor payments for this project.")).toBeVisible();
    const panel = container.querySelector("#pmc-payments")!;
    await userEvent.click(within(panel as HTMLElement).getByText("PMC vendor payments"));
    expect(panel).not.toHaveAttribute("open");
    try {
      window.history.replaceState(null, "", "#pmc-awards");
      fireEvent(window, new HashChangeEvent("hashchange"));
      await waitFor(() => expect(panel).toHaveAttribute("open"));
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });
  it("keeps unavailable source and partial permission states discoverable", async () => {
    const { container, unmount } = mount({ sourceAvailable: false, approvedLines: [], orders: [] }, []);
    expect(await screen.findByText(/current approved PMC scope is unavailable/)).toBeVisible();
    expect(container.querySelector("#pmc-payments")).toBeVisible();
    unmount();
    mount({ sourceAvailable: true, approvedLines: [], orders: [] }, [], 20, [], [], { canReadAwards: false });
    expect(await screen.findByText("Some PMC details are unavailable with your current access.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled();
  });
  it("keeps historical orders when the current approved PMC scope is empty", async () => {
    const scope = makeScope(); scope.approvedLines = [];
    mount(scope);
    expect(await screen.findByText("PO-a · Payable to Same vendor")).toBeVisible();
    expect(await order("a").findByText("Transaction receipts")).toBeVisible();
  });
  it("keeps awards-only scope available and does not hide a failed award query", async () => {
    const { unmount } = mount({ sourceAvailable: true, approvedLines: [], orders: [] }, [], 20, [makeAward("a")]);
    expect(await screen.findByRole("button", { name: "Approve vendor award for Ceiling vendor, Ceiling, proposal 1" })).toBeVisible();
    unmount();
    const empty = mount({ sourceAvailable: true, approvedLines: [], orders: [] }, []);
    await waitFor(() => expect(empty.container.querySelector("#pmc-payments")).not.toBeVisible());
    server.use(http.get("/api/v1/client/projects/project-a/pmc-awards", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Awards could not load" } }, { status: 503 })));
    await userEvent.click(screen.getByRole("button", { name: "Refresh test queries" }));
    expect(await screen.findByText(/Awards could not load/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled();
  });
  it("shows direct receipt forms without requests and preserves milestone and order drafts", async () => {
    const scope = makeScope(); scope.orders.forEach(row => row.requestCount = 0);
    const { container } = mount(scope, [], 20, [], [direct("a"), direct("a", "final"), direct("b")]);
    await screen.findByText("PO-a · Payable to Same vendor");
    await order("a").findByLabelText(/Payment milestone/); await order("b").findByLabelText(/Payment milestone/);
    await userEvent.type(visibleField("a", /Amount paid/), "125.50");
    const file = new File(["proof"], "advance.png", { type: "image/png" });
    await userEvent.upload(visibleField("a", /Transaction photo/), file);
    await userEvent.selectOptions(order("a").getByLabelText(/Payment milestone/), "final");
    await userEvent.type(visibleField("a", /Amount paid/), "42");
    await userEvent.type(visibleField("b", /Amount paid/), "77");
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled());
    expect(visibleField("a", /Amount paid/)).toHaveValue("42");
    await userEvent.selectOptions(order("a").getByLabelText(/Payment milestone/), "advance");
    expect(visibleField("a", /Amount paid/)).toHaveValue("125.50");
    expect((visibleField("a", /Transaction photo/) as HTMLInputElement).files?.[0]).toBe(file);
    expect(visibleField("b", /Amount paid/)).toHaveValue("77");
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("submits direct payment to its order and milestone, retries unchanged, then shows vendor acknowledgement state", async () => {
    const { fixture } = mount(makeScope(), [], 20, [], [direct("a"), direct("b")]);
    await screen.findByText("PO-a · Payable to Same vendor");
    await order("a").findByLabelText(/Payment milestone/); await order("b").findByLabelText(/Payment milestone/);
    await userEvent.type(visibleField("b", /Amount paid/), "77");
    await userEvent.type(visibleField("a", /Amount paid/), "125.50");
    fireEvent.change(visibleField("a", /Payment date/), { target: { value: "2026-12-07" } });
    await userEvent.type(visibleField("a", /Transaction reference/), "DIRECT-A");
    await userEvent.upload(visibleField("a", /Transaction photo/), new File(["proof"], "direct.png", { type: "image/png" }));
    let fail = true; const payloads: FormData[] = [];
    const post = vi.spyOn(apiClient, "postMultipart").mockImplementation(async (url, data) => {
      expect(url).toContain("/orders/a/receipts"); payloads.push(data);
      if (fail) throw new Error("Try direct again");
      const row = { ...makeRequest("a"), version: 2, status: "awaiting_acknowledgement" as const, pendingPaise: 12550, availableToSubmitPaise: 112500 };
      fixture.rows.push(row); fixture.directOpportunities[0] = { ...fixture.directOpportunities[0], requestId: "a", expectedVersion: 2 };
      return row as never;
    });
    fireEvent.submit(order("a").getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    await screen.findByText("Try direct again"); expect(visibleField("a", /Amount paid/)).toHaveValue("125.50");
    fail = false; fireEvent.submit(order("a").getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    await screen.findByText("Receipt submitted. Awaiting vendor acknowledgement.");
    await order("a").findByText("Awaiting vendor acknowledgement");
    expect(payloads[0].get("milestoneId")).toBe("advance"); expect(payloads[0].get("orderRevisionId")).toBe("revision-a"); expect(payloads[0].get("amountPaise")).toBe("12550");
    expect(payloads[0].get("vendorId")).toBeNull(); expect(payloads[1].get("idempotencyKey")).toBe(payloads[0].get("idempotencyKey"));
    expect(order("a").queryByLabelText(/Payment milestone/)).not.toBeInTheDocument();
    expect(visibleField("b", /Amount paid/)).toHaveValue("77"); post.mockRestore();
  });
  it("retains a dirty direct draft when a request appears during refresh and reuses it only after review", async () => {
    const { fixture } = mount(makeScope(), [], 20, [], [direct("a")]);
    await screen.findByText("PO-a · Payable to Same vendor"); await order("a").findByLabelText(/Payment milestone/);
    await userEvent.type(visibleField("a", /Amount paid/), "125.50");
    const file = new File(["proof"], "kept.png", { type: "image/png" });
    await userEvent.upload(visibleField("a", /Transaction photo/), file);
    fixture.rows.push(makeRequest("a")); fixture.directOpportunities[0] = { ...direct("a"), requestId: "a", expectedVersion: 1 };
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await screen.findByText(/payment record changed/);
    expect(visibleField("a", /Amount paid/)).toHaveValue("125.50");
    expect((visibleField("a", /Transaction photo/) as HTMLInputElement).files?.[0]).toBe(file);
    expect(order("a").queryByRole("button", { name: /Submit receipt for/ })).not.toBeInTheDocument();
    expect(order("a").getByRole("button", { name: "Submit payment receipt" })).toBeDisabled();
    await userEvent.click(order("a").getByRole("button", { name: "I reviewed the latest payment" }));
    fireEvent.change(visibleField("a", /Payment date/), { target: { value: "2026-12-07" } });
    await userEvent.type(visibleField("a", /Transaction reference/), "REUSE-A");
    const post = vi.spyOn(apiClient, "postMultipart").mockImplementation(async (url, data) => {
      expect(url).toContain("/orders/a/receipts"); expect(data.get("requestId")).toBe("a"); expect(data.get("expectedVersion")).toBe("1"); return makeRequest("a") as never;
    });
    fireEvent.submit(order("a").getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    await screen.findByText("Receipt submitted. Awaiting vendor acknowledgement."); expect(post).toHaveBeenCalledTimes(1); post.mockRestore();
  });
  it("uses server direct eligibility and blocks stale balances without losing entered details", async () => {
    const { fixture } = mount(makeScope(), [], 20, [], [{ ...direct("a"), canSubmit: false, blockers: [{ code: "PENDING", message: "Review the existing client decision first." }] }, direct("b")]);
    await screen.findByText("Review the existing client decision first.");
    expect(order("a").getByRole("button", { name: "Submit payment receipt" })).toBeDisabled();
    await userEvent.type(visibleField("b", /Amount paid/), "77");
    fixture.directOpportunities[1] = { ...fixture.directOpportunities[1], availableToSubmitPaise: 100000 };
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await screen.findByText(/payment record changed/);
    expect(order("b").getByRole("button", { name: "Submit payment receipt" })).toBeDisabled();
    expect(visibleField("b", /Amount paid/)).toHaveValue("77");
    await userEvent.click(order("b").getByRole("button", { name: "I reviewed the latest payment" }));
    expect(order("b").getByRole("button", { name: "Submit payment receipt" })).toBeEnabled();
  });

  it("keeps same-vendor Main Lines and independent receipt drafts separate across collapse and refresh", async () => {
    const { container } = mount();
    await screen.findByText("PO-a · Payable to Same vendor");
    await openReceipt("a"); await openReceipt("b");
    await userEvent.type(order("a").getByLabelText(/Amount paid/), "125.50");
    await userEvent.type(order("b").getByLabelText(/Amount paid/), "210");
    const upload = new File(["proof"], "a-proof.png", { type: "image/png" });
    await userEvent.upload(order("a").getByLabelText(/Transaction photo or receipt/), upload);
    const line = screen.getByText("Ceiling", { selector: "strong" }).closest("details")!;
    await userEvent.click(line.querySelector("summary")!); expect(line).not.toHaveAttribute("open");
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled());
    await userEvent.click(line.querySelector("summary")!);
    expect(order("a").getByLabelText(/Amount paid/)).toHaveValue("125.50");
    expect((order("a").getByLabelText(/Transaction photo or receipt/) as HTMLInputElement).files?.[0]).toBe(upload);
    expect(order("b").getByLabelText(/Amount paid/)).toHaveValue("210");
    expect((order("b").getByLabelText(/Transaction photo or receipt/) as HTMLInputElement).files).toHaveLength(0);
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("submits to the matching request and retains another order's draft on failure and success", async () => {
    const { fixture } = mount(); await screen.findByText("PO-a · Payable to Same vendor"); await openReceipt("a"); await openReceipt("b");
    await userEvent.type(order("b").getByLabelText(/Amount paid/), "77");
    await userEvent.type(order("a").getByLabelText(/Amount paid/), "125.50");
    fireEvent.change(order("a").getByLabelText(/Payment date/), { target: { value: "2026-12-07" } });
    await userEvent.type(order("a").getByLabelText(/Transaction reference/), "UTR-A");
    await userEvent.upload(order("a").getByLabelText(/Transaction photo or receipt/), new File(["proof"], "proof.png", { type: "image/png" }));
    let fail = true; const payloads: FormData[] = [];
    const post = vi.spyOn(apiClient, "postMultipart").mockImplementation(async (url, data) => { expect(url).toContain("/requests/a/receipts"); payloads.push(data); if (fail) throw new Error("Try again"); fixture.rows[0] = { ...fixture.rows[0], version: 2 }; return fixture.rows[0] as never; });
    fireEvent.submit(order("a").getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    await screen.findByText("Try again"); expect(order("a").getByLabelText(/Amount paid/)).toHaveValue("125.50");
    fail = false; fireEvent.submit(order("a").getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    await screen.findByText("Receipt submitted. Awaiting vendor acknowledgement.");
    expect(payloads[0].get("amountPaise")).toBe("12550"); expect(payloads[0].get("sourceDigest")).toBe("source-a");
    expect(payloads[1].get("idempotencyKey")).toBe(payloads[0].get("idempotencyKey"));
    expect(order("b").getByLabelText(/Amount paid/)).toHaveValue("77"); post.mockRestore();
  });
  it("appends order-scoped payment pages without losing an existing draft", async () => {
    mount(makeScope(), [makeRequest("a"), makeRequest("a2", "a"), makeRequest("b")], 1);
    await screen.findByText("PO-a · Payable to Same vendor"); await openReceipt("a"); await userEvent.type(order("a").getByLabelText(/Amount paid/), "12");
    await userEvent.click(order("a").getByRole("button", { name: "Load more payments for PO-a" }));
    await waitFor(() => expect(order("a").getAllByText("Transaction receipts")).toHaveLength(2));
    expect(order("a").getByLabelText(/Amount paid/)).toHaveValue("12");
    expect(order("b").getAllByText("Transaction receipts")).toHaveLength(1);
  });
  it("renders a shared order once and keeps an unawarded item visible", async () => {
    const scope = makeScope(); scope.orders = [{ ...scope.orders[0], scopeLines: [scopeLine("a"), scopeLine("b")] }];
    scope.approvedLines.push({ sourceLineItemKey: "source-c", mainLineId: "c", mainLineName: "Flooring" });
    mount(scope, [makeRequest("a")]);
    await screen.findByText("Shared order · Ceiling / Painting");
    expect(screen.getAllByText("PO-a · Payable to Same vendor")).toHaveLength(1);
    expect(screen.getByText("Flooring", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("Awaiting vendor selection. No payment is requested yet.")).toBeInTheDocument();
  });
  it("blocks stale forms while retaining entries and clears revoked payment context", async () => {
    const { fixture } = mount(); await screen.findByText("PO-a · Payable to Same vendor"); await openReceipt("a");
    await userEvent.type(order("a").getByLabelText(/Amount paid/), "14");
    fixture.rows[0] = { ...fixture.rows[0], version: 2 };
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled());
    await screen.findByText(/payment record changed/);
    expect(order("a").getByRole("button", { name: "Submit payment receipt" })).toBeDisabled();
    expect(order("a").getByLabelText(/Amount paid/)).toHaveValue("14");
    server.use(http.get(path, () => HttpResponse.json({ error: { code: "FORBIDDEN", message: "Denied" } }, { status: 403 })));
    await userEvent.click(screen.getByRole("button", { name: "Refresh PMC details" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh PMC details" })).toBeEnabled());
    await screen.findByText(/Payment information is no longer available/);
    expect(screen.queryByText("PO-a · Payable to Same vendor")).not.toBeInTheDocument();
  });
  it("keeps bid approvals scoped to each Main Line and submits the correct award", async () => {
    const { fixture } = mount(makeScope(), [], 20, [makeAward("a"), makeAward("b")]);
    let submitted: unknown;
    server.use(http.post("/api/v1/client/projects/project-a/pmc-awards/award-b/decision", async ({ request }) => { submitted = await request.json(); fixture.awards[1] = { ...fixture.awards[1], status: "ready_to_issue", canDecide: false }; return HttpResponse.json({ data: fixture.awards[1] }); }));
    await userEvent.click(await screen.findByRole("button", { name: "Approve vendor award for Painting vendor, Painting, proposal 1" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve vendor award" }));
    await screen.findByText("Vendor award approved. Procurement can continue the release process.");
    expect(submitted).toMatchObject({ proposalRevisionId: "proposal-b", expectedVersion: 2 });
    expect(screen.getByRole("button", { name: "Approve vendor award for Ceiling vendor, Ceiling, proposal 1" })).toBeEnabled();
  });
  it("removes cached payment panels when payment read access is revoked while awards remain readable", async () => {
    const fixture = makeScope();
    server.use(http.get(path, ({ request }) => { const orderId = new URL(request.url).searchParams.get("orderId"); return HttpResponse.json({ data: { items: orderId ? [makeRequest(orderId)] : [], total: 1, offset: 0, limit: 20, opportunities: [], clientScope: fixture } }); }), http.get("/api/v1/client/projects/project-a/pmc-awards", () => HttpResponse.json({ data: [makeAward("a")] })));
    function Harness() { const [allowed, setAllowed] = useState(true); return <><button onClick={() => setAllowed(false)}>Revoke payment access</button><ClientPmcWorkspace actorId="client-a" projectId="project-a" canReadPayments={allowed} /></>; }
    renderWithQuery(<MemoryRouter><Harness /></MemoryRouter>);
    await screen.findByText("PO-a · Payable to Same vendor"); await openReceipt("a");
    await userEvent.type(order("a").getByLabelText(/Amount paid/), "15");
    await userEvent.click(screen.getByRole("button", { name: "Revoke payment access" }));
    expect(screen.queryByText("PO-a · Payable to Same vendor")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Amount paid/)).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Approve vendor award for Ceiling vendor, Ceiling, proposal 1" })).toBeEnabled();
  });
  it("does not infer missing linkage from matching vendor or item names", () => {
    const scope = makeScope(); scope.orders[1].scopeLines = [];
    const groups = groupClientPmcScope(scope, []);
    expect(groups.find(group => group.id === "order:b")?.unresolved).toBe(true);
    expect(groups.find(group => group.id === "line:a")?.orders.map(value => value.orderId)).toEqual(["a"]);
  });
});
