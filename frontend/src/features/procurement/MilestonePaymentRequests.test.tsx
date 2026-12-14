import { directReviewFixture, preparationFixture, scheduledRequestFixture } from "./purchaseRequestTestFixtures";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { apiClient } from "../../api/client";
import { MilestonePaymentRequests } from "./MilestonePaymentRequests";
import { SuperAdminMilestonePaymentRequests } from "./SuperAdminMilestonePaymentRequests";
import { PmcPaymentsPanel } from "../pmc-payments/PmcPaymentsPanel";
import { PaymentsPanel } from "./lifecycle/PaymentsPanel";
import { paymentOrderFixture, paymentPageFixture } from "./lifecycle/paymentFixtures";
import type { ProcurementMilestonePaymentRequest, ProcurementMilestonePaymentRequestsPage } from "./milestonePaymentRequestsApi";
const requestFixture = (overrides: Partial<ProcurementMilestonePaymentRequest> = {}): ProcurementMilestonePaymentRequest => ({
  id: "request-a", projectId: "project-a", projectName: "Synthetic Orchard", orderId: "order-a", orderNumber: "PO-104", orderRevisionId: "issued-revision-a", vendorId: "vendor-a", vendorName: "Synthetic Joinery",
  milestoneId: "advance", milestoneName: "Advance", basisPoints: 2000, grossPaise: 7434000, amountPaise: 29000, paidPaise: 0, remainingPaise: 29000, acknowledgedPaise: 0, availableToRecordPaise: 29000, authorizedNetPaise: 49000, reservedPaise: 0,
  dueDate: "2026-12-20", reason: "Advance under the agreed schedule", approvalStatus: "draft", status: "draft", version: 1, revisionId: "request-revision-a", currentSourceDigest: "a".repeat(64), history: [], sourceDigest: "a".repeat(64), createdById: "buyer-a", createdAt: "2026-12-14T06:00:00Z", decision: null, canEdit: true, canSubmit: true, canDecide: false, canRecord: false, blockers: [], ...overrides
});
function page(items: ProcurementMilestonePaymentRequest[] = []): ProcurementMilestonePaymentRequestsPage {
  const r = requestFixture(); return { items, eligible: true, blockers: [], total: items.length, limit: 20, offset: 0, opportunities: [{ orderId: r.orderId, orderNumber: r.orderNumber, orderRevisionId: r.orderRevisionId, vendorId: r.vendorId, vendorName: r.vendorName, milestoneId: r.milestoneId, milestoneName: r.milestoneName, basisPoints: r.basisPoints, grossPaise: r.grossPaise, authorizedNetPaise: r.authorizedNetPaise, paidPaise: 20000, reservedPaise: 0, availableToRequestPaise: 29000, dueDate: r.dueDate, sourceDigest: r.sourceDigest, canPrepare: true, canSubmit: true, blockers: [] }] };
}
function mountPanel(audience: "procurement" | "finance" | "admin" = "procurement", onPay = vi.fn()) {
  renderWithQuery(<MemoryRouter><MilestonePaymentRequests projectId="project-a" orderId="order-a" actorId="actor-a" audience={audience} onPay={onPay} /></MemoryRouter>); return onPay;
}
describe("Procurement milestone requests", () => {
  beforeEach(() => {
    server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests/preparation", () => HttpResponse.json({ data: preparationFixture() })),
      http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests/request-a", () => HttpResponse.json({ data: { request: scheduledRequestFixture(), snapshot: preparationFixture().snapshot, preparationDigest: preparationFixture().preparationDigest, currentPreparationDigest: preparationFixture().preparationDigest, submissionBlockers: [] } })));
  });
  it("keeps Finance preparation scoped to the non-PMC order alongside an unchanged Client request", async () => {
    const financeOrder = { ...paymentOrderFixture([]), procurementMilestoneRequestRequired: true };
    const pmcOrder = { ...paymentOrderFixture([]), id: "pmc-order", vendorId: "pmc-vendor", vendorName: "Synthetic Ceiling", orderNumber: "PO-PMC", procurementMilestoneRequestRequired: false };
    let current = page(); const commands: Record<string, unknown>[] = []; const requestedOrders: string[] = [];
    const base = "/api/v1/procurement/projects/project-a";
    server.use(
      http.get(`${base}/lifecycle/payments`, ({ request }) => {
        const selected = new URL(request.url).searchParams.get("orderId");
        return HttpResponse.json({ data: selected ? paymentPageFixture(selected === pmcOrder.id ? pmcOrder : financeOrder) : { ...paymentPageFixture(financeOrder), items: [financeOrder, pmcOrder], total: 2 } });
      }),
      http.get(`${base}/lifecycle/payments/history`, () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })),
      http.get(`${base}/vendor-payment-requests`, () => HttpResponse.json({ data: { items: [] } })),
      http.get(`${base}/milestone-payment-requests`, ({ request }) => {
        const order = new URL(request.url).searchParams.get("orderId")!; requestedOrders.push(order);
        return HttpResponse.json({ data: order === financeOrder.id ? current : { ...page(), eligible: false, items: [], opportunities: [], blockers: [{ code: "PMC_FLOW_UNCHANGED", message: "Existing PMC flow applies." }] } });
      }),
      http.post(`${base}/milestone-payment-requests`, async ({ request }) => {
        const command = await request.json() as Record<string, unknown>; commands.push(command);
        const result = scheduledRequestFixture(command.action === "submit" ? { approvalStatus: "pending", status: "pending", version: 2, canSubmit: false, reason: "Finance advance for painting" } : { reason: String(command.reason) });
        current = page([result]); current.opportunities[0]!.existingRequestId = result.id;
        return HttpResponse.json({ data: result });
      }),
      http.get(`${base}/pmc-payments`, () => HttpResponse.json({ data: {
        items: [{ id: "pmc-request", projectId: "project-a", projectName: "Synthetic Orchard", orderId: pmcOrder.id, orderNumber: pmcOrder.orderNumber,
          vendorId: pmcOrder.vendorId, vendorName: pmcOrder.vendorName, milestoneName: "Mobilisation", milestoneId: "mobilisation", itemNames: ["Ceiling"],
          status: "requested", approvalStatus: "pending", dueDate: "2026-12-20", amountPaise: 175000, pendingPaise: 0, paidPaise: 0, remainingPaise: 175000,
          receipts: [], blockers: [], canSubmit: false, canApprove: false, canReject: false }], opportunities: [], total: 1, limit: 20, offset: 0
      } }))
    );
    renderWithQuery(<MemoryRouter><PaymentsPanel projectId="project-a" actorId="buyer-a" /><PmcPaymentsPanel audience="procurement" projectId="project-a" actorId="buyer-a" /></MemoryRouter>);
    const clientPanel = within(await screen.findByRole("region", { name: "Client-to-vendor payments" }));
    await clientPanel.findByText("Awaiting client approval");
    expect(clientPanel.getByText(/Payer: Project client/)).toBeVisible();
    await userEvent.click(await screen.findByRole("button", { name: "Prepare Advance request" }));
    const editor = within(await screen.findByRole("form", { name: "Prepare Advance request" }));
    expect(screen.getByText("Synthetic Joinery · PO-104")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Prepare purchase request" })).toBeVisible();
    await userEvent.type(editor.getByLabelText("Request reason"), "Finance advance for painting");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Request draft saved.");
    await userEvent.click(screen.getByRole("button", { name: /^Close$/ }));
    const nav = within(screen.getByRole("navigation", { name: "Vendor payment orders" }));
    await userEvent.click(nav.getByRole("button", { name: /Synthetic Ceiling/ }));
    expect(screen.queryByRole("form", { name: "Prepare Advance request" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Milestone payment requests" })).not.toBeInTheDocument();
    expect(clientPanel.getByText("Awaiting client approval")).toBeVisible();
    await userEvent.click(nav.getByRole("button", { name: /Synthetic Joinery/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit Advance request" }));
    expect(await screen.findByLabelText("Request reason")).toHaveValue("Finance advance for painting");
    await userEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("heading", { name: "Advance · Awaiting approval" });
    expect(commands[0]).toMatchObject({ action: "create", orderId: financeOrder.id });
    expect(commands[1]).toMatchObject({ action: "submit", requestId: "request-a" });
    expect(requestedOrders.length).toBeGreaterThan(1); expect(new Set(requestedOrders)).toEqual(new Set([financeOrder.id]));
    expect(clientPanel.getByText("Awaiting client approval")).toBeVisible();
    expect(clientPanel.queryByText(/Payment route: Finance/)).not.toBeInTheDocument();
  });
  it("prepares the exact saved milestone and submits without prior Finance authorization", async () => {
    let current = page(); const commands: Record<string, unknown>[] = [];
    server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: current })), http.post("/api/v1/procurement/projects/project-a/milestone-payment-requests", async ({ request }) => {
      const command = await request.json() as Record<string, unknown>; commands.push(command);
      const result = scheduledRequestFixture(command.action === "submit" ? { approvalStatus: "pending", status: "pending", version: 2, canSubmit: false } : {}); current = page([result]); return HttpResponse.json({ data: result });
    }));
    mountPanel(); await userEvent.click(await screen.findByRole("button", { name: "Prepare Advance request" }));
    const panel = within(await screen.findByRole("dialog", { name: "Prepare purchase request" }));
    await panel.findByLabelText("Request reason");
    expect(panel.getByLabelText("Scheduled gross request amount")).toHaveTextContent("₹74,340.00");
    expect(panel.queryByLabelText("Request cash ceiling in rupees")).not.toBeInTheDocument();
    expect(panel.getByText(/Awaiting Finance authorization/)).toBeVisible();
    await userEvent.type(panel.getByLabelText("Request reason"), "Scheduled advance");
    expect((await axe.run(screen.getByRole("dialog", { name: "Prepare purchase request" }), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await userEvent.click(panel.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("heading", { name: "Advance · Awaiting approval" });
    expect(commands[0]).toMatchObject({ action: "create", amountKind: "scheduled_gross_v1", orderId: "order-a", milestoneId: "advance", amountPaise: 7434000, preparationDigest: "b".repeat(64), sourceDigest: "a".repeat(64), expectedVersion: 0 });
    expect(commands[1]).toMatchObject({ action: "submit", requestId: "request-a", expectedVersion: 1 });
  });
  it("keeps previous revision decisions visible separately from the current request", async () => {
    const revised = requestFixture({ history: [{ revisionId: "old-revision", amountPaise: 20000, dueDate: "2026-12-15", reason: "Original advance request", createdById: "buyer-original", createdAt: "2026-12-12T06:00:00Z", decision: { decision: "return", actorId: "admin-original", at: "2026-12-13T06:00:00Z", reason: "Update the planned date" } }] });
    server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: page([revised]) })));
    mountPanel(); await userEvent.click(await screen.findByText("Request revision history"));
    expect(screen.getByText("Original advance request")).toBeVisible(); expect(screen.getByText(/Update the planned date/)).toBeVisible(); expect(screen.getByText(/Cash ceiling: ₹200.00 · Planned date: 2026-12-15/)).toBeVisible();
  });
  it("revises an approved partially paid request without duplicating it and preserves its paid floor", async () => {
    const approved = requestFixture({ approvalStatus: "approved", status: "partially_paid", paidPaise: 10000, remainingPaise: 19000, canEdit: true, canSubmit: false });
    const current = page([approved]); current.opportunities[0]!.existingRequestId = approved.id;
    const commands: Record<string, unknown>[] = [];
    server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: current })), http.post("/api/v1/procurement/projects/project-a/milestone-payment-requests", async ({ request }) => { commands.push(await request.json() as Record<string, unknown>); return HttpResponse.json({ data: approved }); }));
    mountPanel(); await userEvent.click(await screen.findByRole("button", { name: "Edit Advance request" }));
    expect(screen.queryByRole("button", { name: "Prepare Advance request" })).not.toBeInTheDocument(); expect(screen.getByText(/Saving a revision withdraws/)).toBeVisible();
    const amount = screen.getByLabelText("Request cash ceiling in rupees"); await userEvent.clear(amount); await userEvent.type(amount, "50");
    await userEvent.click(screen.getByRole("button", { name: "Save request draft" })); expect(await screen.findByText(/must exceed payments already recorded/)).toBeVisible(); expect(commands).toHaveLength(0);
    await userEvent.clear(amount); await userEvent.type(amount, "390"); await userEvent.click(screen.getByRole("button", { name: "Save request draft" }));
    await waitFor(() => expect(commands).toHaveLength(1)); expect(commands[0]).toMatchObject({ action: "update", requestId: approved.id, expectedVersion: approved.version, sourceDigest: approved.currentSourceDigest, amountPaise: 39000 });
  });
  it("retains text and blocks saving when refreshed source changes", async () => {
    let current = preparationFixture(); server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: page() })), http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests/preparation", () => HttpResponse.json({ data: current })));
    mountPanel(); await userEvent.click(await screen.findByRole("button", { name: "Prepare Advance request" }));
    await userEvent.type(await screen.findByLabelText("Request reason"), "Retain my draft reason");
    current = { ...current, preparationDigest: "c".repeat(64) };
    await userEvent.click(screen.getByRole("button", { name: "Check for updated vendor and order details" }));
    expect(await screen.findByText(/Vendor or order details changed/)).toBeVisible(); expect(screen.getByLabelText("Request reason")).toHaveValue("Retain my draft reason"); expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });
  it("omits PMC controls but exposes unknown classification blockers", async () => {
    let current = { ...page(), eligible: false, blockers: [{ code: "PMC_FLOW_UNCHANGED", message: "Existing PMC flow applies." }] };
    server.use(http.get("/api/v1/procurement/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: current })));
    const view = renderWithQuery(<MemoryRouter><MilestonePaymentRequests projectId="project-a" orderId="order-a" actorId="actor-a" audience="procurement" onPay={vi.fn()} /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByText("Loading milestone payment requests…")).not.toBeInTheDocument()); expect(screen.queryByRole("button", { name: /Prepare/ })).not.toBeInTheDocument();
    view.unmount(); current = { ...current, blockers: [{ code: "SOURCE_UNKNOWN", message: "Approved source unavailable." }] }; mountPanel(); expect(await screen.findByText("Approved source unavailable.")).toBeVisible();
  });
  it("offers settlement only for an approved actionable request and shows receipt totals separately", async () => {
    const approved = requestFixture({ approvalStatus: "approved", status: "partially_paid", paidPaise: 10000, remainingPaise: 19000, acknowledgedPaise: 5000, availableToRecordPaise: 19000, canSubmit: false, canRecord: true });
    server.use(http.get("/api/v1/finance/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: page([approved, requestFixture({ id: "pending-b", milestoneName: "Final", approvalStatus: "pending", status: "pending", canSubmit: false })]) })));
    const onPay = mountPanel("finance"); await userEvent.click(await screen.findByRole("button", { name: "Record Advance payment" })); expect(onPay).toHaveBeenCalledWith(approved); expect(screen.queryByRole("button", { name: "Record Final payment" })).not.toBeInTheDocument(); expect(screen.getAllByText("Vendor acknowledged")).toHaveLength(2);
  });
  it("keeps an oversight-only Super Admin queue read-only", async () => {
    const pending = requestFixture({ approvalStatus: "pending", status: "pending", canDecide: true, canSubmit: false });
    server.use(http.get("/api/v1/admin/milestone-payment-requests", () => HttpResponse.json({ data: page([pending]) })), http.get("/api/v1/admin/projects/project-a/milestone-payment-requests/request-a", () => HttpResponse.json({ data: { request: pending, snapshot: null } })));
    renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="admin-reader" canManage={false} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /Open details for Synthetic Joinery/ }));
    expect(await screen.findByRole("article", { name: "Review Advance payment request" })).toBeVisible(); expect(screen.queryByRole("button", { name: "Approve milestone payment" })).not.toBeInTheDocument();
  });
  it("does not expose decision mutations in the phase payment panel", async () => {
    const pending = requestFixture({ approvalStatus:"pending",status:"pending",canDecide:true });
    server.use(http.get("/api/v1/admin/milestone-payment-requests",()=>HttpResponse.json({data:page([pending])})),http.get("/api/v1/admin/projects/project-a/milestone-payment-requests/request-a",()=>HttpResponse.json({data:{request:pending,snapshot:null,paymentReview:directReviewFixture()}})));
    renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="admin-a" canManage/></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button",{name:/Open details for Synthetic Joinery/}));
    const article=within(await screen.findByRole("article",{name:"Review Advance payment request"}));
    expect(article.queryByLabelText("Decision")).not.toBeInTheDocument();
    expect(article.queryByRole("button",{name:/Return milestone|Reject milestone/})).not.toBeInTheDocument();
    expect(article.getByRole("button",{name:"View purchase order"})).toBeVisible();
  });
  it("switches approved requests on the same order without retaining the previous payment form", async () => {
    const advance = requestFixture({ approvalStatus: "approved", status: "approved", canSubmit: false, canRecord: true });
    const final = requestFixture({ id: "request-final", revisionId: "revision-final", milestoneId: "final", milestoneName: "Final", approvalStatus: "approved", status: "approved", canSubmit: false, canRecord: true });
    const data = page([advance, final]); const order = { ...paymentOrderFixture(["record"]), procurementMilestoneRequestRequired: true };
    server.use(http.get("/api/v1/admin/milestone-payment-requests", () => HttpResponse.json({ data })), http.get("/api/v1/admin/projects/project-a/milestone-payment-requests/:requestId", ({ params }) => HttpResponse.json({ data: { request: params.requestId === advance.id ? advance : final, snapshot: null, paymentReview:directReviewFixture({requestedAmountPaise:29000,recordAmountPaise:29000,actions:{approve:false,approveAndRecord:false,record:true}}) } })), http.get("/api/v1/admin/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data })), http.get("/api/v1/admin/projects/project-a/procurement-lifecycle/payments", () => HttpResponse.json({ data: paymentPageFixture(order) })));
    renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="admin-a" canManage /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /Open details for Synthetic Joinery, Synthetic Orchard, Advance/ }));
    await userEvent.type(await screen.findByLabelText("Transaction number"), "ADVANCE-DRAFT");
    expect(screen.queryByRole("button", { name: "Record Final payment" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close payment request" })); await userEvent.click(await screen.findByRole("button", { name: "Discard changes" })); await userEvent.click(screen.getByRole("button", { name: /Open details for Synthetic Joinery, Synthetic Orchard, Final/ }));
    expect(await screen.findByLabelText("Transaction number")).toHaveValue("");
    expect(screen.getByRole("button",{name:"Submit payment"})).toBeVisible();
  });
  it.each(["revision", "status", "ceiling", "missing", "error"])("retains but disables an open payment when its live request changes: %s", async change => {
    const approved = requestFixture({ approvalStatus: "approved", status: "approved", canSubmit: false, canRecord: true }); let current = page([approved]); let failed = false;
    const order = { ...paymentOrderFixture(["record"]), procurementMilestoneRequestRequired: true };
    server.use(http.get("/api/v1/admin/projects/project-a/procurement-lifecycle/payments", () => HttpResponse.json({ data: paymentPageFixture(order) })), http.get("/api/v1/admin/projects/project-a/procurement-lifecycle/payments/history", () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })), http.get("/api/v1/admin/projects/project-a/milestone-payment-requests", () => failed ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Request lookup unavailable" } }, { status: 503 }) : HttpResponse.json({ data: current })));
    renderWithQuery(<MemoryRouter><PaymentsPanel projectId="project-a" actorId="admin-a" audience="admin" /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "Record Advance payment" })); await userEvent.type(screen.getByLabelText("Transaction reference"), "RETAINED-DRAFT");
    if (change === "error") failed = true;
    else if (change === "missing") current = page([]);
    else current = page([{ ...approved, ...(change === "revision" ? { revisionId: "new-revision", version: 2 } : change === "status" ? { approvalStatus: "draft", status: "draft", canRecord: false } : { amountPaise: 19000, availableToRecordPaise: 19000 }) }]);
    await userEvent.click(screen.getByRole("button", { name: "Refresh milestone requests" }));
    expect(await screen.findByText(/The selected payment request changed or is unavailable/)).toBeVisible(); expect(screen.getByLabelText("Transaction reference")).toHaveValue("RETAINED-DRAFT");
    const editor = within(screen.getByRole("region", { name: "Record payment" })); expect(editor.getByRole("button", { name: "Record payment" })).toBeDisabled();
  });
  it("reviews the current approved revision before replacing a payment from an older revision", async () => {
    const approved = requestFixture({ revisionId: "request-revision-2", version: 3, approvalStatus: "approved", status: "approved", canSubmit: false, canRecord: true });
    const order = { ...paymentOrderFixture(["record"]), procurementMilestoneRequestRequired: true }; const commands: Record<string, unknown>[] = [];
    const base = "/api/v1/admin/projects/project-a/procurement-lifecycle";
    server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })), http.get("/api/v1/admin/projects/project-a/milestone-payment-requests", () => HttpResponse.json({ data: page([approved]) })),
      http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { items: [{ id: "old-payment", orderId: "order-a", vendorId: "vendor-a", procurementMilestoneRequestId: "request-a", procurementMilestoneRequestRevisionId: "request-revision-1", kind: "payment", amountPaise: 1000, allocations: [{ milestoneId: "advance", amountPaise: 1000 }], paidAt: "2026-12-10T06:00:00Z", recordedAt: "2026-12-10T06:00:00Z", actorId: "finance-old", actorName: "Original Finance", method: "bank_transfer", reference: "ORIGINAL-R1", note: null, evidenceIds: [], relatedTransactionId: null, reversed: true }], total: 1, limit: 20, offset: 0 } })),
      http.post(`${base}/payments`, async ({ request }) => { commands.push(await request.json() as Record<string, unknown>); return HttpResponse.json({ data: order }); }));
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (_path, data) => ({ items: [{ id: "replacement-proof", entityId: data.get("entityId"), purpose: "payment", name: "replacement.pdf", mimeType: "application/pdf", kind: "document" }] }) as never);
    renderWithQuery(<MemoryRouter><PaymentsPanel projectId="project-a" actorId="admin-a" audience="admin" /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "Record replacement payment" }));
    expect(screen.queryByRole("region", { name: "Record payment" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "I reviewed the current request for replacement" }));
    const editor = within(screen.getByRole("region", { name: "Record payment" })); expect(editor.getByLabelText("Payment amount in rupees")).toHaveValue("10.00");
    await userEvent.type(editor.getByLabelText("Transaction reference"), "REPLACEMENT-R2"); await userEvent.upload(editor.getByLabelText("Evidence files"), new File(["%PDF-test"], "replacement.pdf", { type: "application/pdf" })); await editor.findByRole("button", { name: "replacement.pdf" }); await userEvent.click(editor.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(commands).toHaveLength(1)); expect(commands[0]).toMatchObject({ replacesTransactionId: "old-payment", procurementMilestoneRequestId: "request-a", procurementMilestoneRequestRevisionId: "request-revision-2", amountPaise: 1000 });
  });
  it.each(["finance", "admin"] as const)("records approved request through %s with exact request/revision and one milestone", async audience => {
    const order = { ...paymentOrderFixture(["record"]), procurementMilestoneRequestRequired: true };
    const approved = requestFixture({ approvalStatus: "approved", status: "approved", canSubmit: false, canRecord: true }); const commands: Record<string, unknown>[] = [];
    const base = `/api/v1/${audience}/projects/project-a/procurement-lifecycle`;
    server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })), http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })), http.get(`/api/v1/${audience}/projects/project-a/vendor-payment-requests`, () => HttpResponse.json({ data: { items: [] } })), http.get(`/api/v1/${audience}/projects/project-a/milestone-payment-requests`, () => HttpResponse.json({ data: page([approved]) })), http.post(`${base}/payments`, async ({ request }) => { commands.push(await request.json() as Record<string, unknown>); return HttpResponse.json({ data: order }); }));
    vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (_path, data) => ({ items: [{ id: "proof-a", entityId: data.get("entityId"), purpose: "payment", name: "payment.pdf", mimeType: "application/pdf", kind: "document" }] }) as never);
    renderWithQuery(<MemoryRouter><PaymentsPanel projectId="project-a" actorId="reviewer-a" audience={audience} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "Record Advance payment" })); const form = within(screen.getByRole("region", { name: "Record payment" }));
    expect(form.getByLabelText("Payment amount in rupees")).toHaveValue("290.00"); expect(form.queryByLabelText("Final allocation in rupees")).not.toBeInTheDocument();
    await userEvent.type(form.getByLabelText("Transaction reference"), "REQUEST-PAYMENT-1"); await userEvent.upload(form.getByLabelText("Evidence files"), new File(["%PDF-test"], "payment.pdf", { type: "application/pdf" })); await form.findByRole("button", { name: "payment.pdf" }); await userEvent.click(form.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(commands).toHaveLength(1)); expect(commands[0]).toMatchObject({ procurementMilestoneRequestId: "request-a", procurementMilestoneRequestRevisionId: "request-revision-a", amountPaise: 29000, allocations: [{ milestoneId: "advance", amountPaise: 29000 }] }); expect(commands[0]).not.toHaveProperty("vendorPaymentRequestId");
  });
});
