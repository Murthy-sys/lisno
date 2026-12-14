import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { apiClient } from "../../api/client";
import { AdminApproveRecordPayment } from "./AdminApproveRecordPayment";
import { SuperAdminMilestonePaymentRequests } from "./SuperAdminMilestonePaymentRequests";
import { directReviewFixture, scheduledRequestFixture, preparationSnapshotFixture } from "./purchaseRequestTestFixtures";
import { paymentOrderFixture, paymentPageFixture } from "./lifecycle/paymentFixtures";
const readyRequest = () => scheduledRequestFixture({ approvalStatus: "pending", status: "pending", canDecide: true, canSubmit: false, blockers: [], authorizedNetPaise: 7434000, payableRemainingPaise: 7434000, availableToRecordPaise: 7434000, remainingPaise: 7434000 });
const readyOrder = () => { const o = paymentOrderFixture(["record", "authorize", "reconcile"]); return { ...o, procurementMilestoneRequestRequired: true, milestones: [{ ...o.milestones[0]!, contractGrossPaise: 7434000, authorizedNetPaise: 7434000, remainingPaise: 7434000, scheduledRemainingPaise: 7434000, paidPaise: 0 },o.milestones[1]!] }; };
const base = "/api/v1/admin/projects/project-a";
let order = readyOrder(); let current = readyRequest();
const requestPage = () => ({ items: [current], eligible: true, blockers: [], opportunities: [], total: 1, limit: 20, offset: 0 });
const result = (transactionId:unknown) => ({request:current,transactionId,amountPaise:7434000,paidAt:"2026-12-14T10:00:00Z"});
beforeEach(() => {
  order = readyOrder(); current = readyRequest();
  server.use(http.get(`${base}/procurement-lifecycle/payments`, () => HttpResponse.json({ data: paymentPageFixture(order) })), http.get("/api/v1/admin/milestone-payment-requests", () => HttpResponse.json({ data: requestPage() })), http.get(`${base}/procurement-lifecycle/payments/history`, () => HttpResponse.json({ data: { projectId:"project-a", items: current.paidPaise ? [{id:"payment-a",orderId:"order-a",vendorId:"vendor-a",kind:"payment",amountPaise:current.paidPaise,allocations:[{milestoneId:"advance",amountPaise:current.paidPaise}],paidAt:"2026-12-14T10:00:00Z",recordedAt:"2026-12-14T10:00:00Z",actorId:"admin-a",method:"bank_transfer",reference:"TX-SYNTHETIC-101",note:null,evidenceIds:["receipt-a"],relatedTransactionId:null,reversed:false}] : [], total: current.paidPaise ? 1 : 0, limit: 10, offset: 0 } })), http.get(`${base}/milestone-payment-requests`, () => HttpResponse.json({ data: requestPage() })), http.get(`${base}/milestone-payment-requests/request-a`, () => HttpResponse.json({ data: { request: current, snapshot: preparationSnapshotFixture(), preparationDigest: "b", currentPreparationDigest: "b", submissionBlockers: [], paymentReview: directReviewFixture() } })));
  vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async (_path, data) => ({ items: [{ id: "receipt-a", entityId: data.get("entityId"), purpose: "payment", name: "receipt.pdf", mimeType: "application/pdf", kind: "document" }] }) as never);
});
async function fill() {
  await userEvent.type(await screen.findByLabelText("Transaction number"), "TX-SYNTHETIC-101");
  await userEvent.upload(screen.getByLabelText("Transaction proof"), new File(["%PDF-test"], "receipt.pdf", { type: "application/pdf" }));
  await screen.findByRole("button", { name: "receipt.pdf" });
}
it("shows three inputs, submits server-derived amount/time and refreshes completed/upcoming payments", async () => {
  const posted: Record<string, unknown>[] = [];
  server.use(http.post(`${base}/milestone-payment-requests/request-a/approve-and-record`, async ({ request }) => { const p = await request.json() as Record<string, unknown>; posted.push(p); current = { ...current, version: 2, approvalStatus: "approved", status: "paid_awaiting_acknowledgement", canDecide: false, paidPaise: 7434000, payableRemainingPaise: 0, availableToRecordPaise: 0 }; order.milestones[0] = {...order.milestones[0]!,scheduledRemainingPaise:0,paidPaise:7434000};return HttpResponse.json({ data: result(p.transactionId) }); }));
  renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="admin-a" canManage /></MemoryRouter>);
  await userEvent.click(await screen.findByRole("button", { name: /Open details for Synthetic Joinery/ }));
  const panel = within(await screen.findByRole("dialog",{name:"Purchase request"}));
  expect(panel.getByRole("heading",{name:"Requested amount"})).toBeVisible();expect(panel.getByText("Advance · 20%")).toBeVisible();expect(panel.getByRole("button",{name:"View purchase order"})).toBeVisible();
  for(const label of ["Decision","Decision reason","Actual payment date and time","Withholding amount (₹)"])expect(panel.queryByLabelText(label)).not.toBeInTheDocument();
  expect(panel.queryByRole("region",{name:"Commercial terms"})).not.toBeInTheDocument();
  expect(await panel.findByRole("table",{name:"Upcoming payments"})).toBeVisible();
  await fill();expect(screen.getByRole("button",{name:"Submit payment"})).toBeEnabled();
  expect((await axe.run(screen.getByRole("region",{name:"Submit payment"}),{rules:{"color-contrast":{enabled:false}}})).violations).toEqual([]);
  await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));
  expect(await screen.findByText("Payment recorded. Awaiting vendor acknowledgement.")).toBeVisible();
  const history=within(await screen.findByRole("table",{name:"Completed payments"}));expect(await history.findByText("TX-SYNTHETIC-101")).toBeVisible();
  const upcoming=within(screen.getByRole("table",{name:"Upcoming payments"}));expect(upcoming.queryByRole("rowheader",{name:"Advance"})).not.toBeInTheDocument();expect(upcoming.getByRole("rowheader",{name:"Final"})).toBeVisible();
  expect(posted).toHaveLength(1);expect(posted[0]).toMatchObject({expectedVersion:1,expectedPaymentVersion:2,requestRevisionId:"request-revision-a",sourceDigest:"a".repeat(64),method:"bank_transfer",reference:"TX-SYNTHETIC-101",evidenceIds:["receipt-a"]});
  for(const field of ["amountPaise","paidAt","reason","financialReview"])expect(posted[0]).not.toHaveProperty(field);
});
it.each(["admin","finance"] as const)("%s submits no-withholding schedule payment without extra setup inputs",async audience=>{
  const posted:Record<string,unknown>[]=[];
  server.use(http.post(`/api/v1/${audience}/projects/project-a/milestone-payment-requests/request-a/approve-and-record`,async({request})=>{const p=await request.json() as Record<string,unknown>;posted.push(p);return HttpResponse.json({data:result(p.transactionId)});}));
  renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId={`${audience}-a`} audience={audience} review={directReviewFixture({requirements:{legacySource:false,opening:false,authorization:"schedule",invoiceAssessment:false,invoiceAllocations:false}})} request={current} snapshotReviewed onSaved={vi.fn()}/></MemoryRouter>);
  await fill();await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));await waitFor(()=>expect(posted).toHaveLength(1));expect(posted[0]).not.toHaveProperty("financialReview");expect(screen.queryByLabelText(/Withholding/)).not.toBeInTheDocument();
});
it("retains receipt/reference and exact idempotency payload on failed retry",async()=>{
 const posted:Record<string,unknown>[]=[];const saved=vi.fn();
 server.use(http.post(`${base}/milestone-payment-requests/request-a/approve-and-record`,async({request})=>{const p=await request.json() as Record<string,unknown>;posted.push(p);return posted.length===1?HttpResponse.json({error:{message:"Try again",code:"UNAVAILABLE"}},{status:503}):HttpResponse.json({data:result(p.transactionId)});}));
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" review={directReviewFixture()} request={current} snapshotReviewed onSaved={saved}/></MemoryRouter>);
 await fill();await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));await screen.findByRole("alert");expect(screen.getByLabelText("Transaction number")).toHaveValue("TX-SYNTHETIC-101");await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));await waitFor(()=>expect(saved).toHaveBeenCalledOnce());expect(posted[1]).toEqual(posted[0]);expect(saved.mock.calls[0]?.[0]).toMatchObject({amountPaise:7434000,paidAt:"2026-12-14T10:00:00Z"});
});
it("shows one server blocker when existing deductions conflict, without silently changing amount",()=>{
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" review={directReviewFixture({hardBlockers:[{code:"EXACT_AMOUNT",message:"Recorded deductions conflict with this requested amount."}],actions:{approve:true,approveAndRecord:false,record:false}})} request={current} snapshotReviewed onSaved={vi.fn()}/></MemoryRouter>);
 expect(screen.getByText("Recorded deductions conflict with this requested amount.")).toBeVisible();expect(screen.getByText("₹74,340.00")).toBeVisible();expect(screen.getByRole("button",{name:"Submit payment"})).toBeDisabled();expect(screen.queryByText("Payment is not available for this request. Refresh its details.")).not.toBeInTheDocument();
});
it("shows the server record amount and blocks an approved request with a deduction conflict",()=>{
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" mode="record" request={{...current,approvalStatus:"approved"}} review={directReviewFixture({recordAmountPaise:7000000,hardBlockers:[{code:"EXACT_AMOUNT",message:"Recorded deductions conflict with this requested amount."}],actions:{approve:false,approveAndRecord:false,record:false}})} snapshotReviewed onSaved={vi.fn()}/></MemoryRouter>);
 expect(screen.getByText("Amount to record")).toBeVisible();expect(screen.getByText("₹70,000.00")).toBeVisible();expect(screen.getByText("₹74,340.00")).toBeVisible();expect(screen.getByRole("button",{name:"Submit payment"})).toBeDisabled();
});
it("records an already-approved request without a second approval or client amount",async()=>{
 const posted:Record<string,unknown>[]=[];server.use(http.post(`${base}/milestone-payment-requests/request-a/record-payment`,async({request})=>{const p=await request.json() as Record<string,unknown>;posted.push(p);return HttpResponse.json({data:result(p.transactionId)});}));
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" mode="record" request={{...current,approvalStatus:"approved",canDecide:false}} review={directReviewFixture({actions:{approve:false,approveAndRecord:false,record:true}})} snapshotReviewed onSaved={vi.fn()}/></MemoryRouter>);
 await fill();await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));await waitFor(()=>expect(posted).toHaveLength(1));expect(posted[0]).not.toHaveProperty("amountPaise");
});
it("keeps genuine historical blockers visible without restoring entry fields",()=>{
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" request={current} review={directReviewFixture({hardBlockers:[{code:"OPENING_UNKNOWN",message:"Historical payment balances need reconciliation."}],requirements:{legacySource:false,opening:true,authorization:"reuse",invoiceAssessment:false,invoiceAllocations:false},actions:{approve:false,approveAndRecord:false,record:false}})} snapshotReviewed onSaved={vi.fn()}/></MemoryRouter>);
 expect(screen.getByText("Historical payment balances need reconciliation.")).toBeVisible();expect(screen.getByRole("link",{name:"Review payment history in Finance"})).toHaveAttribute("href","/finance/projects/project-a?paymentOrder=order-a#vendor-payments");expect(screen.queryByLabelText(/already paid/)).not.toBeInTheDocument();expect(screen.getByRole("button",{name:"Submit payment"})).toBeDisabled();
});
it("keeps submission busy until transaction proof finishes uploading",async()=>{
 let finish:(value:unknown)=>void=()=>{};const state=vi.fn();vi.mocked(apiClient.postMultipartWithProgress).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as never);
 renderWithQuery(<MemoryRouter><AdminApproveRecordPayment actorId="admin-a" request={current} review={directReviewFixture()} snapshotReviewed onSaved={vi.fn()} onFormStateChange={state}/></MemoryRouter>);
 await userEvent.type(screen.getByLabelText("Transaction number"),"PAY-101");await userEvent.upload(screen.getByLabelText("Transaction proof"),new File(["%PDF"],"receipt.pdf",{type:"application/pdf"}));expect(state.mock.lastCall?.[0].busy).toBe(true);expect(screen.getByRole("button",{name:"Submit payment"})).toBeDisabled();finish({items:[{id:"receipt-a",name:"receipt.pdf",kind:"document"}]});await screen.findByRole("button",{name:"receipt.pdf"});await waitFor(()=>expect(state.mock.lastCall?.[0].busy).toBe(false));expect(screen.getByRole("button",{name:"Submit payment"})).toBeEnabled();
});
it("requires the guarded current PDF digest for legacy payment without a checkbox",async()=>{
 const posted:Record<string,unknown>[]=[];server.use(http.post(`${base}/milestone-payment-requests/request-a/approve-and-record`,async({request})=>{const p=await request.json() as Record<string,unknown>;posted.push(p);return HttpResponse.json({data:result(p.transactionId)});}));
 const props={actorId:"admin-a",request:{...current,amountKind:"legacy_cash_ceiling" as const},review:directReviewFixture({requirements:{legacySource:true,opening:false,authorization:"reuse",invoiceAssessment:false,invoiceAllocations:false},currentSnapshot:preparationSnapshotFixture(),currentPreparationDigest:"b".repeat(64)}),snapshotReviewed:true,onSaved:vi.fn()};
 function Harness(){const [digest,setDigest]=useState<string|null>(null);return <MemoryRouter><button onClick={()=>setDigest("b".repeat(64))}>PDF loaded</button><AdminApproveRecordPayment {...props} reviewedPreparationDigest={digest}/></MemoryRouter>;}
 renderWithQuery(<Harness/>);await fill();expect(screen.getByRole("button",{name:"Submit payment"})).toBeDisabled();expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole("button",{name:"PDF loaded"}));await userEvent.click(screen.getByRole("button",{name:"Submit payment"}));await waitFor(()=>expect(posted).toHaveLength(1));expect(posted[0]).toMatchObject({reviewedPreparationDigest:"b".repeat(64)});
});
