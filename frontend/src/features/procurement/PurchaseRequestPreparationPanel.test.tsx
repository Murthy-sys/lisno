import { directReviewFixture } from "./purchaseRequestTestFixtures";
import { PaymentCommandForm } from "./lifecycle/paymentForms";
import { paymentOrderFixture } from "./lifecycle/paymentFixtures";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { PurchaseRequestPreparationPanel } from "./PurchaseRequestPreparationPanel";
import { SuperAdminMilestonePaymentRequests } from "./SuperAdminMilestonePaymentRequests";
import { preparationFixture, scheduledRequestFixture } from "./purchaseRequestTestFixtures";
const base = "/api/v1/procurement/projects/project-a/milestone-payment-requests";
function mount(onClose = vi.fn()) { const p = preparationFixture(); renderWithQuery(<MemoryRouter><PurchaseRequestPreparationPanel projectId="project-a" actorId="buyer-a" opportunity={p.opportunity} disabled={false} onClose={onClose} /></MemoryRouter>); return onClose; }
beforeEach(() => server.use(http.get(`${base}/preparation`, () => HttpResponse.json({ data: preparationFixture() }))));
describe("prepared purchase request", () => {
  it.each(["approved", "changes_requested", "rejected"] as const)("creates a successor draft for an unchanged %s request", async approvalStatus => {
    const p = preparationFixture(); const request = scheduledRequestFixture({ approvalStatus }); const calls: Record<string, unknown>[] = [];
    server.use(http.get(`${base}/${request.id}`, () => HttpResponse.json({ data: { request, snapshot: p.snapshot, preparationDigest: p.preparationDigest, currentPreparationDigest: p.preparationDigest, submissionBlockers: [] } })), http.post(base, async ({ request: incoming }) => { calls.push(await incoming.json() as Record<string, unknown>); return HttpResponse.json({ data: scheduledRequestFixture({ version: 2, revisionId: "revision-next" }) }); }));
    renderWithQuery(<MemoryRouter><PurchaseRequestPreparationPanel projectId="project-a" actorId="buyer-a" opportunity={p.opportunity} request={request} disabled={false} onClose={vi.fn()} /></MemoryRouter>);
    await screen.findByLabelText("Request reason"); await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Request draft saved."); expect(calls).toHaveLength(1); expect(calls[0]).toMatchObject({ action: "update", requestId: request.id, expectedVersion: request.version });
  });

  it("keeps a saved draft after failed submission and retries without creating another revision", async () => {
    const commands: Record<string, unknown>[] = []; let submissions = 0;
    server.use(http.post(base, async ({ request }) => {
      const command = await request.json() as Record<string, unknown>; commands.push(command);
      if (command.action === "submit" && ++submissions === 1) return HttpResponse.json({ error: { code: "RETRY", message: "Please retry submission." } }, { status: 409 });
      return HttpResponse.json({ data: scheduledRequestFixture(command.action === "submit" ? { approvalStatus: "pending", status: "pending", version: 2 } : {}) });
    }));
    const close = mount(); await userEvent.type(await screen.findByLabelText("Request reason"), "Scheduled advance");
    await userEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    expect(await screen.findByText("Please retry submission.")).toBeVisible(); expect(screen.getByLabelText("Request reason")).toHaveValue("Scheduled advance");
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for approval" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(commands.map(command => command.action)).toEqual(["create", "submit", "submit"]);
    expect(commands[1]!.idempotencyKey).toBe(commands[2]!.idempotencyKey);
    expect(commands[0]).toMatchObject({ amountKind: "scheduled_gross_v1", amountPaise: 7434000 });
    expect(JSON.stringify(commands)).not.toContain("accountNumber");
  });
  it("allows an incomplete vendor draft but blocks submission and links the vendor workflow", async () => {
    const p = preparationFixture(); p.snapshot.bank.accountNumber = null; p.submissionBlockers = [{ code: "BANK_REQUIRED", message: "Complete the vendor bank account before submission." }];
    const calls: unknown[] = []; server.use(http.get(`${base}/preparation`, () => HttpResponse.json({ data: p })), http.post(base, async ({ request }) => { calls.push(await request.json()); return HttpResponse.json({ data: scheduledRequestFixture({ canSubmit: false, submissionBlockers: p.submissionBlockers }) }); }));
    mount(); await userEvent.type(await screen.findByLabelText("Request reason"), "Draft while bank details are completed");
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeDisabled(); expect(screen.getByRole("link", { name: /Open vendor directory/ })).toHaveAttribute("href", "/procurement/vendors");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" })); await screen.findByText("Request draft saved."); expect(calls).toHaveLength(1);
  });
  it("requires review before replacing changed beneficiary details and retains entered text", async () => {
    let p = preparationFixture(); server.use(http.get(`${base}/preparation`, () => HttpResponse.json({ data: p })));
    mount(); await userEvent.type(await screen.findByLabelText("Request reason"), "Keep this reason");
    p = { ...p, preparationDigest: "c".repeat(64), snapshot: { ...p.snapshot, bank: { ...p.snapshot.bank, bankName: "Updated Test Bank" } } };
    await userEvent.click(screen.getByRole("button", { name: "Check for updated vendor and order details" }));
    await screen.findByText(/Vendor or order details changed/);
    expect(screen.queryByText("Updated Test Bank")).not.toBeInTheDocument(); expect(screen.getByText("Test Bank")).toBeVisible();
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Load latest details for review" }));
    expect(screen.getByText("Updated Test Bank")).toBeVisible(); expect(screen.getByLabelText("Request reason")).toHaveValue("Keep this reason"); expect(screen.getByRole("button", { name: "Submit for approval" })).toBeEnabled();
  });
  it("guards unsaved changes and returns control only after explicit discard", async () => {
    const close = mount(); await userEvent.type(await screen.findByLabelText("Request reason"), "Unsaved reason");
    await userEvent.click(screen.getByRole("button", { name: /^Close$/ }));
    expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible(); expect(close).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" })); expect(screen.getByLabelText("Request reason")).toHaveValue("Unsaved reason");
    await userEvent.click(screen.getByRole("button", { name: /^Close$/ })); await userEvent.click(screen.getByRole("button", { name: "Discard changes" })); expect(close).toHaveBeenCalledOnce();
  });
  it("fails closed when preparation belongs to another order", async () => {
    const p = preparationFixture(); p.snapshot.order.id = "foreign-order";
    server.use(http.get(`${base}/preparation`, () => HttpResponse.json({ data: p })));
    mount(); await screen.findByText(/do not match this project/);
    expect(screen.queryByRole("region", { name: "Vendor bank details" })).not.toBeInTheDocument(); expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });
  it("uses authorized payable cash rather than scheduled gross as the payment default", async () => {
    const request = scheduledRequestFixture({ approvalStatus: "approved", status: "approved", payableCeilingPaise: 19000, payableRemainingPaise: 17000, remainingPaise: 17000, availableToRecordPaise: 17000, paidPaise: 2000, canRecord: true, blockers: [] });
    renderWithQuery(<MemoryRouter><PaymentCommandForm projectId="project-a" actorId="finance-a" audience="finance" order={paymentOrderFixture()} selection={{ action: "record", procurementMilestoneRequest: request }} onClose={vi.fn()} onSaved={vi.fn()} /></MemoryRouter>);
    expect(await screen.findByLabelText("Payment amount in rupees")).toHaveValue("170.00");
    expect(screen.getByLabelText("Advance allocation in rupees")).toHaveValue("170.00");
    expect(screen.getByText(/Request payable remaining: ₹170.00/)).toBeVisible();
  });
  it("loads payment detail only after selection without extra financial inputs", async () => {
    const request = scheduledRequestFixture({ approvalStatus: "pending", status: "pending", canDecide: true, canSubmit: false }); let detailReads = 0;
    server.use(http.get("/api/v1/admin/milestone-payment-requests", () => HttpResponse.json({ data: { items: [request], opportunities: [], total: 1, limit: 20, offset: 0, eligible: true, blockers: [] } })),
      http.get("/api/v1/admin/projects/project-a/milestone-payment-requests/request-a", () => { detailReads++; return HttpResponse.json({ data: { request, snapshot: preparationFixture().snapshot, preparationDigest: "b".repeat(64), currentPreparationDigest: "b".repeat(64), submissionBlockers: [], paymentReview:directReviewFixture({requirements:{legacySource:false,opening:false,authorization:"advance",invoiceAssessment:false,invoiceAllocations:false}}) } }); }));
    renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="admin-a" canManage /></MemoryRouter>);
    const select = await screen.findByRole("button", { name: /Open details for Synthetic Joinery/ }); expect(detailReads).toBe(0); expect(screen.queryByText("Test Bank")).not.toBeInTheDocument();
    await userEvent.click(select); await screen.findByLabelText("Transaction number"); expect(screen.queryByText("Test Bank")).not.toBeInTheDocument();
    const review = within(screen.getByRole("article", { name: "Review Advance payment request" }));
    expect(review.queryByLabelText("Decision")).not.toBeInTheDocument();
    expect(review.queryByLabelText(/Withholding amount/)).not.toBeInTheDocument();
    expect(review.getByRole("button",{name:"Submit payment"})).toBeDisabled();
    expect(review.getByRole("button",{name:"View purchase order"})).toBeVisible();
  });
});
