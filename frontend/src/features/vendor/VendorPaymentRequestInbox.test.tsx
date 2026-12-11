import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { PaymentsPanel } from "../procurement/lifecycle/PaymentsPanel";
import { designSignoffFixture } from "../../test/fixtures/designSignoff";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { apiClient } from "../../api/client";
import { VendorPaymentRequestInbox } from "./VendorPaymentRequestInbox";
import { vendorPaymentRequestFixture } from "./vendorPaymentRequestFixtures";
import { paymentOrderFixture, paymentPageFixture } from "../procurement/lifecycle/paymentFixtures";
let request = vendorPaymentRequestFixture();
beforeEach(() => { request = vendorPaymentRequestFixture(); server.use(http.get("/api/v1/:audience/projects/project-a/vendor-payment-requests", () => HttpResponse.json({ data: { items: [request] } }))); });
const render = (audience: "finance" | "procurement" = "finance") => renderWithQuery(<VendorPaymentRequestInbox projectId="project-a" actorId="actor-a" audience={audience} />);
it("keeps Procurement requests read-only even if the response contains action flags", async () => {
  request.canRecord = true; render("procurement"); expect(await screen.findByText("Oak vendor · Ceiling works")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument(); expect(screen.queryByRole("button", { name: "Reject request" })).not.toBeInTheDocument(); expect(screen.queryByRole("button", { name: "Record requested payment" })).not.toBeInTheDocument();
});
it("requires explicit Finance confirmation and sends the request version", async () => {
  let command: unknown;
  server.use(http.post("/api/v1/finance/projects/project-a/vendor-payment-requests/request-a/decision", async ({ request: incoming }) => { command = await incoming.json(); request = { ...request, version: 2, approvalStatus: "approved", status: "approved", canDecide: false, canApprove: false, canReject: false, canRecord: true }; return HttpResponse.json({ data: request }); }));
  render(); await userEvent.click(await screen.findByRole("button", { name: "Approve request" })); expect(command).toBeUndefined();
  await userEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
  await waitFor(() => expect(command).toMatchObject({ expectedVersion: 1, decision: "approve", idempotencyKey: expect.any(String) }));
  expect(await screen.findByRole("button", { name: "Record requested payment" })).toBeEnabled();
});
it("requires a reason to reject and does not show Finance actions for Client requests", async () => {
  render(); await userEvent.click(await screen.findByRole("button", { name: "Reject request" })); expect(screen.getByRole("button", { name: "Confirm rejection" })).toBeDisabled(); await userEvent.type(screen.getByLabelText("Reason (required)"), "Work not certified"); expect(screen.getByRole("button", { name: "Confirm rejection" })).toBeEnabled();
});
it("hides actions for Client-routed PMC rows", async () => {
  request.recipient = "client"; render(); await screen.findByText("Client"); expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument();
});
it("rejects mismatched project rows and hides their details", async () => {
  request.projectId = "other"; render(); expect(await screen.findByRole("alert")).toHaveTextContent("not available"); expect(screen.queryByText("Oak vendor · Ceiling works")).not.toBeInTheDocument();
});
it("caps partial retained payment at the server-available amount and preserves request association", async () => {
  request = { ...request, orderRevisionId: "issued-revision-a", approvalStatus: "approved", status: "approved", canDecide: false, canApprove: false, canReject: false, canRecord: true };
  request.availableToRecordPaise = 5000;
  const order = paymentOrderFixture(["record"]); order.milestones[0]!.retention = { id: "retention-a", amountPaise: 12000, remainingPaise: 5000, dueDate: "2027-01-15", ownerId: "finance-a", approvedAt: "2026-11-27T06:00:00Z", acknowledgedAt: "2026-11-27T07:00:00Z" };
  const commands: Record<string, unknown>[] = [];
  const base = "/api/v1/finance/projects/project-a/procurement-lifecycle";
  server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })), http.post(`${base}/payments`, async ({ request: incoming }) => { commands.push(await incoming.json() as Record<string, unknown>); return HttpResponse.json({ data: order }); }));
  vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (_path, data) => ({ items: [{ id: "evidence-a", entityId: data.get("entityId"), purpose: "payment", name: "payment.pdf", mimeType: "application/pdf", kind: "document" }] }) as never);
  render(); await userEvent.click(await screen.findByRole("button", { name: "Record requested payment" }));
  const form = within(await screen.findByRole("region", { name: "Record payment" }));
  expect(form.queryByLabelText("Final allocation in rupees")).not.toBeInTheDocument();
  expect(form.getByLabelText("Payment amount in rupees")).toHaveValue("50.00");
  expect(form.getByLabelText("Advance allocation in rupees")).toHaveValue("50.00");
  await userEvent.clear(form.getByLabelText("Payment amount in rupees")); await userEvent.type(form.getByLabelText("Payment amount in rupees"), "60");
  await userEvent.clear(form.getByLabelText("Advance allocation in rupees")); await userEvent.type(form.getByLabelText("Advance allocation in rupees"), "60");
  await userEvent.type(form.getByLabelText("Transaction reference"), "BANK-001");
  await userEvent.click(form.getByRole("button", { name: "Record payment" }));
  expect(await form.findByRole("alert")).toHaveTextContent("within the amount currently available to record"); expect(commands).toHaveLength(0);
  await userEvent.clear(form.getByLabelText("Payment amount in rupees")); await userEvent.type(form.getByLabelText("Payment amount in rupees"), "50");
  await userEvent.clear(form.getByLabelText("Advance allocation in rupees")); await userEvent.type(form.getByLabelText("Advance allocation in rupees"), "50");
  await userEvent.upload(form.getByLabelText("Evidence files"), new File(["proof"], "payment.pdf", { type: "application/pdf" }));
  await waitFor(() => expect(form.getByText("payment.pdf")).toBeVisible());
  await userEvent.click(form.getByRole("button", { name: "Record payment" }));
  await waitFor(() => expect(commands).toHaveLength(1)); expect(commands[0]).toMatchObject({ vendorPaymentRequestId: "request-a", amountPaise: 5000, allocations: [{ milestoneId: "advance", amountPaise: 5000 }] });
});

it("allows server-authorized rejection of a stale request without offering approval", async () => {
  request.canApprove = false; request.canReject = true; request.blockers = [{ code: "SOURCE_CHANGED", message: "Payment source changed." }];
  const order = paymentOrderFixture();
  order.designSignoff = designSignoffFixture("project-a", { state: "awaiting_designer_signoff", signoff: null, procurementAllowed: false });
  const base = "/api/v1/finance/projects/project-a/procurement-lifecycle";
  server.use(http.get(`${base}/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })), http.get(`${base}/payments/history`, () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })));
  renderWithQuery(<MemoryRouter><PaymentsPanel projectId="project-a" actorId="finance-a" audience="finance" /></MemoryRouter>);
  const reject = await screen.findByRole("button", { name: "Reject request" });
  await waitFor(() => expect(reject).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument();
  await userEvent.click(reject); await userEvent.type(screen.getByLabelText("Reason (required)"), "Release stale reservation");
  expect(screen.getByRole("button", { name: "Confirm rejection" })).toBeEnabled();
});
it("does not offer recording when the current available cap is zero", async () => {
  request.canRecord = true; request.availableToRecordPaise = 0; request.canApprove = false; request.canReject = false;
  render(); await screen.findByText("Oak vendor · Ceiling works");
  expect(screen.queryByRole("button", { name: "Record requested payment" })).not.toBeInTheDocument();
});
