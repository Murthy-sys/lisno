import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../../test/render";
import { server } from "../../../test/server";
import { apiClient } from "../../../api/client";
import { PaymentOrderDetail, PaymentsPanel } from "./PaymentsPanel";
import { paymentOrderFixture, paymentPageFixture } from "./paymentFixtures";
import { designSignoffFixture } from "../../../test/fixtures/designSignoff";
import type { LifecycleAudience, PaymentOrder, PaymentTransactionHistory } from "./lifecycleApi";

function mount(order: PaymentOrder, audience: LifecycleAudience = "procurement", path = "/?tab=payments", loader?: (url: URL) => PaymentOrder | null) {
  const base = audience === "procurement" ? "/api/v1/procurement/projects/project-a/lifecycle" : `/api/v1/${audience}/projects/project-a/procurement-lifecycle`;
  server.use(http.get(`/api/v1/${audience}/projects/project-a/vendor-payment-requests`, () => HttpResponse.json({ data: { items: [] } })));
  server.use(http.get(`${base}/payments`, ({ request }) => { const current = loader ? loader(new URL(request.url)) : order; return HttpResponse.json({ data: current ? paymentPageFixture(current) : { ...paymentPageFixture(order), items: [] } }); }), http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { projectId: "project-a", items: [], total: 0, limit: 20, offset: 0 } })));
  renderWithQuery(<MemoryRouter initialEntries={[path]}><PaymentsPanel projectId="project-a" actorId="buyer-a" audience={audience} /></MemoryRouter>);
  return base;
}
async function form(label: string) {
  await userEvent.click(await screen.findByRole("button", { name: label }));
  return within(screen.getByRole("region", { name: label }));
}

describe("Vendor payment workspace", () => {
  it.each(["admin", "finance"] as const)("lets %s reconcile unknown direct-payment history outside the request panel", async audience => {
    let order: PaymentOrder = { ...paymentOrderFixture(["reconcile", "authorize", "confirm_dates"]), paymentPolicy: "request_approval", openingConfirmed: false, openingReconciliation: null, paidPaise: null, remainingPaise: null };
    const base = mount(order, audience, "/?paymentOrder=order-a", () => order);
    const commands: Record<string, unknown>[] = [];
    server.use(http.post(`${base}/payment-reconciliation`, async ({ request }) => {
      const command = await request.json() as Record<string, unknown>;
      commands.push(command);
      order = { ...order, openingConfirmed: true, paidPaise: 0, remainingPaise: 98000, version: 3,
        openingReconciliation: { id: String(command.reconciliationId), balances: [{ milestoneId: "advance", amountPaise: 0 }, { milestoneId: "final", amountPaise: 0 }] } };
      return HttpResponse.json({ data: order });
    }));
    const editor = await form("Reconcile opening payments");
    expect(screen.queryByRole("button", { name: "Authorize milestone amounts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm payment dates" })).not.toBeInTheDocument();
    expect(editor.getByLabelText("Advance previously paid in rupees")).toBeVisible();
    await userEvent.type(editor.getByLabelText("Reason"), "Statement checked; no earlier payments");
    await userEvent.click(editor.getByRole("button", { name: "Reconcile opening payments" }));
    expect(editor.getByRole("checkbox", { name: /I checked the previous payment records/ })).not.toBeChecked();
    expect(commands).toHaveLength(0);
    await userEvent.click(editor.getByRole("checkbox", { name: /I checked the previous payment records/ }));
    await userEvent.click(editor.getByRole("button", { name: "Reconcile opening payments" }));
    await waitFor(() => expect(commands).toHaveLength(1));
    expect(commands[0]).toMatchObject({ action: "reconcile", orderId: "order-a", expectedVersion: 2, openingBalances: [{ milestoneId: "advance", amountPaise: 0 }, { milestoneId: "final", amountPaise: 0 }] });
    await screen.findByText("Payment record saved. The transaction history and balances have been refreshed.");
    expect(screen.queryByRole("button", { name: "Reconcile opening payments" })).not.toBeInTheDocument();
  });

  it.each(["known", "not authorized", "procurement"] as const)("does not offer initial direct reconciliation when %s", async condition => {
    const order: PaymentOrder = { ...paymentOrderFixture(condition === "not authorized" ? [] : ["reconcile"]), paymentPolicy: "request_approval", openingConfirmed: condition === "known", openingReconciliation: null };
    mount(order, condition === "procurement" ? "procurement" : "admin");
    await screen.findByRole("article", { name: "Payments for PO-104" });
    expect(screen.queryByRole("button", { name: "Reconcile opening payments" })).not.toBeInTheDocument();
  });

  it.each(["focused request", "setup only", "disabled"] as const)("keeps direct reconciliation controlled for a %s view", async context => {
    const order: PaymentOrder = { ...paymentOrderFixture(["reconcile"]), paymentPolicy: "request_approval", openingConfirmed: false, openingReconciliation: null };
    server.use(http.get("/api/v1/admin/projects/project-a/procurement-lifecycle/payments", () => HttpResponse.json({ data: paymentPageFixture(order) })),
      http.get("/api/v1/admin/projects/project-a/procurement-lifecycle/payments/history", () => HttpResponse.json({ data: { projectId: "project-a", items: [], total: 0, limit: 20, offset: 0 } })));
    renderWithQuery(<MemoryRouter><PaymentOrderDetail projectId="project-a" actorId="admin-a" audience="admin" orderId="order-a" disabled={context === "disabled"} focusedRequestId={context === "focused request" ? "request-a" : undefined} setupOnly={context === "setup only"}/></MemoryRouter>);
    await screen.findByRole("article", { name: "Payments for PO-104" });
    if (context === "disabled") expect(screen.getByRole("button", { name: "Reconcile opening payments" })).toBeDisabled();
    else expect(screen.queryByRole("button", { name: "Reconcile opening payments" })).not.toBeInTheDocument();
  });

  it("preserves the existing certification-policy opening reconciliation action", async () => {
    const order: PaymentOrder = { ...paymentOrderFixture(["reconcile"]), paymentPolicy: "certification", openingConfirmed: false, openingReconciliation: null };
    mount(order, "finance");
    expect(await screen.findByRole("button", { name: "Reconcile opening payments" })).toBeEnabled();
    expect(screen.getByText(/Earlier payment history is unknown/)).toBeVisible();
  });
  it("shows the issued saved shares and gross amounts without deriving percentages from balances", async () => {
    const order = paymentOrderFixture([]);
    order.contractGrossPaise = 37_170_000;
    order.milestones = [
      ["advance", "Advance", 2000, 7_434_000], ["mobilisation", "Mobilisation", 1500, 5_575_500],
      ["progress_50", "Progress 50%", 2500, 9_292_500], ["progress_85", "Progress 85%", 2500, 9_292_500],
      ["final", "Final", 1500, 5_575_500]
    ].map(([id, name, basisPoints, amount]) => ({ ...order.milestones[0]!, id: String(id), name: String(name), basisPoints: Number(basisPoints), contractGrossPaise: Number(amount) }));
    mount(order, "admin");
    const table = within(await screen.findByRole("table", { name: "Milestone obligations" }));
    for (const [name, share, amount] of [["Advance", "20%", "₹74,340.00"], ["Mobilisation", "15%", "₹55,755.00"], ["Progress 50%", "25%", "₹92,925.00"], ["Progress 85%", "25%", "₹92,925.00"], ["Final", "15%", "₹55,755.00"]]) {
      const row = within(table.getByRole("rowheader", { name }).closest("tr")!);
      expect(row.getByText(share!, { exact: true })).toBeVisible(); expect(row.getByText(amount!, { exact: true })).toBeVisible();
    }
  });
  it("retains non-default saved shares and marks historical missing shares explicitly", async () => {
    const order = paymentOrderFixture([]);
    order.milestones[0] = { ...order.milestones[0]!, basisPoints: 3333, contractGrossPaise: 3 };
    order.milestones[1] = { ...order.milestones[1]!, basisPoints: null };
    mount(order, "admin");
    const table = within(await screen.findByRole("table", { name: "Milestone obligations" }));
    expect(table.getByText("33.33%", { exact: true })).toBeVisible();
    expect(table.getByText("Not recorded", { exact: true })).toBeVisible();
  });
  it.each(["outside current page", "missing", "wrong project", "wrong order"])("keeps deep-linked payment identity explicit when %s", async state => {
    const listed = paymentOrderFixture([]);
    const linked = { ...listed, id: "linked-order", orderNumber: "PO-LINKED", vendorName: "Linked vendor" };
    const reads: string[] = [];
    mount(listed, "admin", "/?paymentOrder=linked-order", url => {
      const id = url.searchParams.get("orderId"); if (!id) return listed;
      reads.push(id);
      return state === "missing" ? null : state === "wrong project" ? { ...linked, projectId: "another-project" }
        : state === "wrong order" ? listed : linked;
    });
    if (state === "outside current page") expect(await screen.findByRole("article", { name: "Payments for PO-LINKED" })).toBeVisible();
    else if (state === "missing") expect(await screen.findByText("This order is not available.")).toBeVisible();
    else expect(await screen.findByText("The selected payment order does not match this project or order. Refresh before continuing.")).toBeVisible();
    expect(reads).toEqual(["linked-order"]);
    expect(screen.queryByRole("article", { name: "Payments for PO-104" })).not.toBeInTheDocument();
  });

  it("keeps obligations and history readable while designer signoff blocks payment writes", async () => {
    const order = paymentOrderFixture();
    order.designSignoff = designSignoffFixture("project-a", { state: "awaiting_designer_signoff", signoff: null, procurementAllowed: false });
    mount(order);
    expect(await screen.findByText("Awaiting designer signoff")).toBeVisible();
    expect(await screen.findByRole("table", { name: "Milestone obligations" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Propose payment dates" })).toBeDisabled();
    expect(screen.getByRole("region", { name: "Payment transaction history" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh payments" })).toBeEnabled();
  });

  it("keeps unknown cash history explicit and filters by vendor identity", async () => {
    const order = paymentOrderFixture(); Object.assign(order, { openingConfirmed: false, openingReconciliation: null, paidPaise: null, remainingPaise: null, allowedActions: ["propose_dates"] });
    order.milestones[0]!.readiness = "awaiting_certification";
    const vendors: string[] = []; mount(order, "procurement", "/?tab=payments", url => { if (url.searchParams.has("vendorId")) vendors.push(url.searchParams.get("vendorId")!); return order; });
    expect(await screen.findByText(/Earlier payment history is unknown/)).toBeVisible();
    const cash = screen.getByText("Vendor cash paid").closest("div")!;
    expect(cash).toHaveTextContent("Not yet confirmed"); expect(cash).not.toHaveTextContent("₹0");
    expect(screen.getByText("Awaiting certification")).toBeVisible(); expect(within(screen.getByRole("table", { name: "Milestone obligations" })).getByText("Overdue", { exact: true })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Authorize milestone amounts" })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Vendor" }), "vendor-b");
    await waitFor(() => expect(vendors).toContain("vendor-b"));
  });

  it("records exact multi-milestone cash with private evidence and retries the same command", async () => {
    const order = paymentOrderFixture(); const base = mount(order); const attempts: Record<string, unknown>[] = []; let evidenceParent = "";
    // JSDOM File and Node's multipart parser use different realms. Assert the browser API boundary here;
    // real file signature/streaming checks run in the backend and browser suites.
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (path, data) => {
      expect(path).toBe("/procurement/projects/project-a/lifecycle/evidence");
      evidenceParent = String(data.get("entityId")); expect(data.get("purpose")).toBe("payment"); expect((data.get("file") as File).name).toBe("payment.pdf");
      return { items: [{ id: "evidence-a", entityId: evidenceParent, purpose: "payment", name: "payment.pdf", mimeType: "application/pdf", kind: "document" }] } as never;
    });
    server.use(http.post(`${base}/payments`, async ({ request }) => { attempts.push(await request.json() as Record<string, unknown>); return attempts.length === 1 ? HttpResponse.json({ error: { code: "TEMPORARY", message: "Temporary save failure" } }, { status: 503 }) : HttpResponse.json({ data: { ...order, version: 3 } }); }));
    const editor = await form("Record payment");
    expect((await axe.run(screen.getByRole("region", { name: "Vendor payments" }), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await userEvent.type(editor.getByLabelText("Payment amount in rupees"), "120.34");
    await userEvent.type(editor.getByLabelText("Advance allocation in rupees"), "100");
    await userEvent.type(editor.getByLabelText("Final allocation in rupees"), "20.34");
    await userEvent.type(editor.getByLabelText("Transaction reference"), "SYNTHETIC-REF-103");
    await userEvent.upload(editor.getByLabelText("Evidence files"), new File(["%PDF-synthetic"], "payment.pdf", { type: "application/pdf" }));
    await editor.findByRole("button", { name: "payment.pdf" });
    await userEvent.click(editor.getByRole("button", { name: /^Record payment$/ }));
    expect(await editor.findByRole("alert")).toHaveTextContent("Temporary save failure");
    expect(editor.getByLabelText("Transaction reference")).toHaveValue("SYNTHETIC-REF-103");
    await userEvent.click(editor.getByRole("button", { name: /^Record payment$/ }));
    await waitFor(() => expect(attempts).toHaveLength(2)); expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[0]).toMatchObject({ amountPaise: 12034, expectedVersion: 2, transactionId: evidenceParent, evidenceIds: ["evidence-a"], allocations: [{ milestoneId: "advance", amountPaise: 10000 }, { milestoneId: "final", amountPaise: 2034 }] });
  });

  it.each(["finance", "admin"] as const)("records partial payment through %s evidence and payment routes and refreshes its row balance", async audience => {
    let current = paymentOrderFixture(["record"]);
    const base = mount(current, audience, "/?paymentOrder=order-a", () => current);
    const commands: Record<string, unknown>[] = [];
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (path, data) => {
      expect(path).toBe(`/${audience}/projects/project-a/procurement-lifecycle/evidence`);
      return { items: [{ id: "evidence-partial", entityId: String(data.get("entityId")), purpose: "payment", name: "partial.pdf", mimeType: "application/pdf", kind: "document" }] } as never;
    });
    server.use(http.post(`${base}/payments`, async ({ request }) => {
      commands.push(await request.json() as Record<string, unknown>);
      current = { ...current, version: 3, paidPaise: 21_234, remainingPaise: 76_766,
        milestones: current.milestones.map(row => row.id === "advance" ? { ...row, paidPaise: 21_234, remainingPaise: 27_766 } : row) };
      return HttpResponse.json({ data: current });
    }));
    const editor = await form("Record payment");
    await userEvent.type(editor.getByLabelText("Payment amount in rupees"), "12.34");
    await userEvent.type(editor.getByLabelText("Advance allocation in rupees"), "12.34");
    await userEvent.type(editor.getByLabelText("Transaction reference"), "PARTIAL-REFERENCE");
    await userEvent.upload(editor.getByLabelText("Evidence files"), new File(["%PDF-synthetic"], "partial.pdf", { type: "application/pdf" }));
    await editor.findByRole("button", { name: "partial.pdf" });
    await userEvent.click(editor.getByRole("button", { name: /^Record payment$/ }));
    await screen.findByText("Payment record saved. The transaction history and balances have been refreshed.");
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ amountPaise: 1234, allocations: [{ milestoneId: "advance", amountPaise: 1234 }], evidenceIds: ["evidence-partial"] });
    const table = within(screen.getByRole("table", { name: "Milestone obligations" }));
    const advance = within(table.getByRole("rowheader", { name: "Advance" }).closest("tr")!);
    expect(advance.getByText("₹277.66")).toBeVisible();
    expect(advance.getByText("50%", { exact: true })).toBeVisible();
  });

  it("requires exact Finance allocations without spreading withholding automatically", async () => {
    const order = paymentOrderFixture(["confirm_dates", "authorize", "reconcile", "approve_retention"]); const base = mount(order, "finance"); const commands: Record<string, unknown>[] = [];
    server.use(http.post(`${base}/payment-authorizations`, async ({ request }) => { commands.push(await request.json() as Record<string, unknown>); return HttpResponse.json({ data: { ...order, version: 3 } }); }));
    const editor = await form("Authorize milestone amounts");
    expect(editor.getByLabelText("Advance withholding in rupees")).toHaveValue("");
    await userEvent.type(editor.getByLabelText("Advance gross allocation in rupees"), "500");
    await userEvent.type(editor.getByLabelText("Advance withholding in rupees"), "10");
    await userEvent.type(editor.getByLabelText("Final gross allocation in rupees"), "500");
    await userEvent.type(editor.getByLabelText("Final withholding in rupees"), "9");
    await userEvent.type(editor.getByLabelText("Reason"), "Allocate the assessed invoice");
    await userEvent.click(editor.getByRole("button", { name: "Authorize milestone amounts" }));
    expect(await editor.findByRole("alert")).toHaveTextContent("match the Finance assessment exactly"); expect(commands).toHaveLength(0);
    await userEvent.clear(editor.getByLabelText("Final withholding in rupees")); await userEvent.type(editor.getByLabelText("Final withholding in rupees"), "10");
    await userEvent.click(editor.getByRole("button", { name: "Authorize milestone amounts" }));
    await waitFor(() => expect(commands).toHaveLength(1)); expect(commands[0]).toMatchObject({ action: "authorize", basis: "invoice", assessmentRevisionId: "invoice-a", allocations: [{ milestoneId: "advance", grossPaise: 50000, withholdingPaise: 1000, netPaise: 49000 }, { milestoneId: "final", grossPaise: 50000, withholdingPaise: 1000, netPaise: 49000 }] });
  });

  it("retains the draft but blocks a stale write until the latest balances are reviewed", async () => {
    let current = paymentOrderFixture(); const base = mount(current, "procurement", "/?tab=payments", () => current); let calls = 0;
    server.use(http.post(`${base}/payment-dates`, () => { calls++; current = { ...current, version: 3 }; return HttpResponse.json({ error: { code: "PROCUREMENT_LIFECYCLE_CONFLICT", message: "Source changed" } }, { status: 409 }); }));
    const editor = await form("Propose payment dates"); await userEvent.type(editor.getByLabelText("Reason"), "Vendor requested revised dates");
    await userEvent.click(editor.getByRole("button", { name: "Propose payment dates" }));
    const review = await editor.findByRole("button", { name: "I reviewed the latest balances" });
    expect(editor.getByRole("button", { name: "Propose payment dates" })).toBeDisabled();
    expect(editor.getByLabelText("Reason")).toHaveValue("Vendor requested revised dates"); expect(calls).toBe(1);
    await waitFor(() => expect(review).toBeEnabled()); await userEvent.click(review);
    expect(editor.getByRole("button", { name: "Propose payment dates" })).toBeEnabled();
  });

  it("fetches a payment alert's order even beyond the first page and removes revoked data", async () => {
    const order = paymentOrderFixture(); const linked = { ...order, id: "order-last", orderNumber: "PO-999", vendorName: "Synthetic linked vendor" }; const base = mount(order, "procurement", "/?tab=payments&entity=order-last", url => url.searchParams.get("orderId") === "order-last" ? linked : order);
    expect(await screen.findByRole("article", { name: "Payments for PO-999" })).toBeVisible();
    server.use(http.get(`${base}/payments`, () => HttpResponse.json({ error: { code: "FORBIDDEN", message: "Assignment revoked" } }, { status: 403 })));
    await userEvent.click(screen.getByRole("button", { name: "Refresh payments" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available"); expect(screen.queryByText("Synthetic linked vendor")).not.toBeInTheDocument();
  });

  it.each(["finance", "admin"] as const)("lets %s correct an opening balance with evidence and retains the original history", async audience => {
    // Closed orders expose only correction actions; the UI follows that server action set.
    let order = paymentOrderFixture(["reconcile"]);
    const original: PaymentTransactionHistory = { id: "opening-a", orderId: order.id, vendorId: order.vendorId, kind: "opening_reconciliation", amountPaise: 20000,
      allocations: order.openingReconciliation!.balances, paidAt: null, recordedAt: "2026-11-20T06:00:00Z", actorId: "finance-original", actorName: "Original reviewer",
      method: null, reference: null, note: "Original statement reconciliation", evidenceIds: [], relatedTransactionId: null, reversed: false };
    const history = [original], lookups: string[] = [], commands: Record<string, unknown>[] = [];
    const base = mount(order, audience, "/?tab=payments", () => order);
    let evidenceParent = "";
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (path, data) => {
      expect(path).toBe(`/${audience}/projects/project-a/procurement-lifecycle/evidence`);
      evidenceParent = String(data.get("entityId"));
      return { items: [{ id: "evidence-correction", entityId: evidenceParent, purpose: "payment", name: "correction.pdf", mimeType: "application/pdf", kind: "document" }] } as never;
    });
    server.use(http.get(`${base}/payments/history`, ({ request }) => {
      const id = new URL(request.url).searchParams.get("transactionId"); if (id) lookups.push(id);
      const items = id ? history.filter(row => row.id === id) : history;
      return HttpResponse.json({ data: { projectId: order.projectId, items, total: items.length, limit: 20, offset: 0 } });
    }), http.post(`${base}/payment-reconciliation`, async ({ request }) => {
      const command = await request.json() as Record<string, unknown>; commands.push(command);
      const balances = command.openingBalances as Array<{ milestoneId: string; amountPaise: number }>;
      order = { ...order, version: 3, paidPaise: 0, remainingPaise: 98000, openingReconciliation: { id: String(command.reconciliationId), balances },
        milestones: order.milestones.map(row => ({ ...row, paidPaise: 0, remainingPaise: row.authorizedNetPaise })) };
      history.unshift({ ...original, id: String(command.reconciliationId), amountPaise: 0, allocations: balances, note: String(command.reason),
        evidenceIds: ["evidence-correction"], supersedesReconciliationId: original.id });
      return HttpResponse.json({ data: order });
    }));
    const editor = await form("Correct opening balance");
    expect(editor.getByLabelText("Advance previously paid in rupees")).toHaveValue("200.00");
    await userEvent.click(screen.getByRole("button", { name: "View linked original" }));
    await waitFor(() => expect(lookups).toContain("opening-a"));
    await userEvent.clear(editor.getByLabelText("Advance previously paid in rupees"));
    await userEvent.type(editor.getByLabelText("Advance previously paid in rupees"), "0.00");
    await userEvent.type(editor.getByLabelText("Reason"), "Statement confirms prior transfer was cancelled");
    await userEvent.click(editor.getByRole("checkbox", { name: /I checked the previous payment records/ }));
    await userEvent.click(editor.getByRole("button", { name: "Correct opening balance" }));
    expect(await editor.findByRole("alert")).toHaveTextContent("including a correction to zero"); expect(commands).toHaveLength(0);
    await userEvent.upload(editor.getByLabelText("Evidence files"), new File(["%PDF-synthetic"], "correction.pdf", { type: "application/pdf" }));
    await editor.findByRole("button", { name: "correction.pdf" });
    await userEvent.click(editor.getByRole("button", { name: "Correct opening balance" }));
    await waitFor(() => expect(commands).toHaveLength(1));
    expect(commands[0]).toMatchObject({ action: "reconcile", supersedesReconciliationId: "opening-a", reconciliationId: evidenceParent,
      openingBalances: [{ milestoneId: "advance", amountPaise: 0 }, { milestoneId: "final", amountPaise: 0 }], evidenceIds: ["evidence-correction"], expectedVersion: 2 });
    expect(evidenceParent).not.toBe("opening-a");
    expect(await screen.findByText("Superseded opening balance")).toBeVisible();
    expect(screen.getByText("Original statement reconciliation")).toBeVisible();
    expect(screen.getByText("Corrects a previous opening balance.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
  });

  it.each(["vendor"] as const)("preserves the %s request association when replacing a reversed Finance payment", async origin => {
    const order = paymentOrderFixture(["record"]); const base = mount(order, "finance");
    const linkage = origin === "vendor" ? { vendorPaymentRequestId: "vendor-request-old" } : { procurementMilestoneRequestId: "procurement-request-old", procurementMilestoneRequestRevisionId: "procurement-revision-old" };
    const commands: Record<string, unknown>[] = [];
    server.use(http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { items: [{ id: "payment-old", orderId: order.id, vendorId: order.vendorId,
      ...linkage, kind: "payment", amountPaise: 1000, allocations: [{ milestoneId: "advance", amountPaise: 1000 }], paidAt: "2026-11-20T06:00:00Z", recordedAt: "2026-11-20T06:00:00Z", actorId: "finance-a", actorName: "Finance reviewer",
      method: "bank_transfer", reference: "Reversed original", note: null, evidenceIds: [], relatedTransactionId: null, reversed: true }], total: 1, limit: 20, offset: 0 } })),
      http.post(`${base}/payments`, async ({ request }) => { commands.push(await request.json() as Record<string, unknown>); return HttpResponse.json({ data: order }); }));
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (_path, data) => ({ items: [{ id: "replacement-evidence", entityId: data.get("entityId"), purpose: "payment", name: "replacement.pdf", mimeType: "application/pdf", kind: "document" }] }) as never);
    await userEvent.click(await screen.findByRole("button", { name: "Record replacement payment" }));
    const editor = within(screen.getByRole("region", { name: "Record payment" }));
    await userEvent.type(editor.getByLabelText("Payment amount in rupees"), "10");
    await userEvent.type(editor.getByLabelText("Advance allocation in rupees"), "10");
    await userEvent.type(editor.getByLabelText("Transaction reference"), "REPLACEMENT-001");
    await userEvent.upload(editor.getByLabelText("Evidence files"), new File(["proof"], "replacement.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(editor.getByText("replacement.pdf")).toBeVisible());
    await userEvent.click(editor.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(commands).toHaveLength(1));
    expect(commands[0]).toMatchObject({ replacesTransactionId: "payment-old", ...linkage, amountPaise: 1000 });
  });

  it("keeps opening corrections and linked replacements out of Procurement controls", async () => {
    const order = paymentOrderFixture(["record", "reconcile"]); const base = mount(order);
    server.use(http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { items: [{ id: "payment-old", orderId: order.id, vendorId: order.vendorId,
      kind: "payment", amountPaise: 1000, allocations: [], paidAt: "2026-11-20T06:00:00Z", recordedAt: "2026-11-20T06:00:00Z", actorId: "finance-a", actorName: "Finance reviewer",
      method: "bank_transfer", reference: "Reversed original", note: null, evidenceIds: [], relatedTransactionId: null, reversed: true }], total: 1, limit: 20, offset: 0 } })));
    expect(await screen.findByText("Reversed original")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Correct opening balance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconcile opening payments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record replacement payment" })).not.toBeInTheDocument();
  });

  it("shows and enforces the unused retention grant separately from the milestone balance", async () => {
    const order = paymentOrderFixture(["record"]);
    order.milestones[0]!.retention = { id: "retention-a", amountPaise: 20000, remainingPaise: 4000, dueDate: "2027-01-15", ownerId: "finance-a", approvedAt: "2026-11-27T06:00:00Z", acknowledgedAt: "2026-11-27T07:00:00Z" };
    mount(order, "finance");
    expect(await screen.findByText(/Retention originally approved: ₹200.00. Retention remaining: ₹40.00/)).toBeVisible();
    const editor = await form("Record payment");
    await userEvent.type(editor.getByLabelText("Payment amount in rupees"), "50");
    await userEvent.type(editor.getByLabelText("Advance allocation in rupees"), "50");
    await userEvent.type(editor.getByLabelText("Transaction reference"), "EXCEEDS-RETENTION");
    await userEvent.click(editor.getByRole("button", { name: "Record payment" }));
    expect(await editor.findByRole("alert")).toHaveTextContent("cannot exceed the confirmed remaining retention");
  });

  it("does not substitute the approved grant when retention remaining is absent", async () => {
    const order = paymentOrderFixture([]);
    order.milestones[0]!.retention = { id: "retention-a", amountPaise: 20000, remainingPaise: 4000, dueDate: "2027-01-15", ownerId: "finance-a", approvedAt: "2026-11-27T06:00:00Z", acknowledgedAt: null };
    Reflect.deleteProperty(order.milestones[0]!.retention, "remainingPaise");
    mount(order, "finance");
    expect(await screen.findByText(/Retention originally approved: ₹200.00. Retention remaining: Not yet confirmed/)).toBeVisible();
  });
});
