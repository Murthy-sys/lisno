import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { apiClient, ApiError } from "../../api/client";
import { PmcPaymentsPanel } from "./PmcPaymentsPanel";
import type { PmcPaymentRequest, PmcPaymentsPage } from "./pmcPaymentTypes";

const request: PmcPaymentRequest = { id:"request-a",version:3,sourceDigest:"source-a",projectId:"project-a",projectName:"Sample project",vendorId:"vendor-a",vendorName:"Sample vendor",orderId:"order-a",orderNumber:"PO-31",orderRevisionId:"revision-a",milestoneId:"advance",milestoneName:"Advance",itemNames:["Ceiling"],dueDate:"2026-12-20",amountPaise:125050,pendingPaise:50000,paidPaise:0,remainingPaise:125050,availableToSubmitPaise:75050,status:"awaiting_acknowledgement",approvalStatus:"approved",clientDecision:null,canApprove:false,canReject:false,canSubmit:true,blockers:[],receipts:[{id:"receipt-a",version:2,amountPaise:50000,paidOn:"2026-12-07",method:"upi",reference:"sample-reference",fileName:"receipt.png",mimeType:"image/png",submittedAt:"2026-12-07T10:00:00Z",acknowledgedAt:null,acknowledgedById:null,canAcknowledge:true}] };
function mount(audience:"client"|"vendor"|"procurement", rows: PmcPaymentRequest[]=[request]) {
 const page: PmcPaymentsPage={items:rows,total:rows.length,limit:20,offset:0,opportunities:audience==="procurement"?[{orderId:"order-a",orderRevisionId:"revision-a",orderNumber:"PO-31",vendorId:"vendor-a",vendorName:"Sample vendor",sourceDigest:"source-a",milestoneId:"advance",milestoneName:"Advance",itemNames:["Ceiling"],amountPaise:125050,availableToRequestPaise:125050,canRequest:true,blockers:[]}]:[]};
 const path=audience==="vendor"?"/api/v1/vendor/pmc-payments":`/api/v1/${audience}/projects/project-a/pmc-payments`;
 server.use(http.get(path,()=>HttpResponse.json({data:page})));
 const result=renderWithQuery(<MemoryRouter><PmcPaymentsPanel audience={audience} projectId="project-a" actorId={`${audience}-a`} /></MemoryRouter>);
 return {page,path,...result};
}
describe("PMC client-to-vendor payments",()=>{
 it("requires explicit client approval before offering receipt submission",async()=>{
  const pending={...request,status:"requested" as const,approvalStatus:"pending" as const,clientDecision:null,canApprove:true,canReject:true,canSubmit:false,receipts:[],pendingPaise:0};
  const {path,page}=mount("client",[pending]);let payload:unknown;
  server.use(http.post(`${path}/requests/request-a/decision`,async({request:incoming})=>{payload=await incoming.json();page.items=[{...request,version:4,canSubmit:true}];return HttpResponse.json({data:page.items[0]});}));
  await screen.findByText("Awaiting client approval");
  expect(screen.queryByRole("button",{name:"Submit receipt for Advance, PO-31"})).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button",{name:"Approve Advance payment, PO-31"}));
  await userEvent.type(screen.getByLabelText("Note (optional)"),"Ready to pay");
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve payment request"}));
  await screen.findByText("Payment request approved. You can now submit the transaction receipt.");
  expect(payload).toMatchObject({expectedVersion:3,sourceDigest:"source-a",decision:"approve",reason:"Ready to pay",idempotencyKey:expect.any(String)});
  expect(await screen.findByRole("button",{name:"Submit receipt for Advance, PO-31"})).toBeEnabled();
 });
 it("rejects a pending request and never offers upload or vendor approval actions",async()=>{
  const pending={...request,status:"requested" as const,approvalStatus:"pending" as const,canApprove:true,canReject:true,canSubmit:false,receipts:[],pendingPaise:0};
  const {path,page}=mount("client",[pending]);let payload:unknown;
  server.use(http.post(`${path}/requests/request-a/decision`,async({request:incoming})=>{payload=await incoming.json();page.items=[{...pending,status:"rejected",approvalStatus:"rejected",canApprove:false,canReject:false}];return HttpResponse.json({data:page.items[0]});}));
  await userEvent.click(await screen.findByRole("button",{name:"Reject Advance payment, PO-31"}));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Reject payment request"}));
  await screen.findByText("Payment request rejected.");
  expect(payload).toMatchObject({decision:"reject",expectedVersion:3});
  expect(screen.queryByRole("button",{name:/Submit receipt for/})).not.toBeInTheDocument();
 });
 it("does not expose client decisions to vendor or procurement even if a response includes allowed flags",async()=>{
  mount("vendor",[{...request,approvalStatus:"pending",canApprove:true,canReject:true,canSubmit:false}]);
  await screen.findByText("Sample project · PO-31");
  expect(screen.queryByRole("button",{name:/Approve Advance payment/})).not.toBeInTheDocument();
  expect(screen.queryByRole("button",{name:/Reject Advance payment/})).not.toBeInTheDocument();
 });
 it("keeps pending receipts separate from confirmed payment and exposes accessible controls",async()=>{
  const {container}=mount("client");
  await screen.findByText("Sample project · PO-31");
  expect(screen.getByText("Confirmed paid").nextElementSibling).toHaveTextContent("₹0.00");
  expect(screen.getByText("Remaining").nextElementSibling).toHaveTextContent("₹1,250.50");
  expect(screen.getByRole("button",{name:"Submit receipt for Advance, PO-31"})).toBeEnabled();
  expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
 });
 it("requests the exact issued milestone and integer paise from the client",async()=>{
  const {path}=mount("procurement",[]); let payload:unknown;
  server.use(http.post(`${path}/requests`,async({request:incoming})=>{payload=await incoming.json();return HttpResponse.json({data:request});}));
  await userEvent.click(await screen.findByRole("button",{name:"Request Advance payment from client for PO-31"}));
  await userEvent.type(screen.getByLabelText(/Payment due date/),"2026-12-20");
  await userEvent.click(screen.getByRole("button",{name:"Send payment request to client"}));
  await screen.findByText("Payment request sent to the client.");
  expect(payload).toMatchObject({orderId:"order-a",orderRevisionId:"revision-a",milestoneId:"advance",sourceDigest:"source-a",amountPaise:125050,dueDate:"2026-12-20"});
 });
 it("requires vendor confirmation and submits both expected versions",async()=>{
  mount("vendor");const post=vi.spyOn(apiClient,"post").mockResolvedValue(request);
  await userEvent.click(await screen.findByRole("button",{name:"Acknowledge payment sample-reference"}));
  const region=within(screen.getByRole("dialog",{name:"Acknowledge payment received"}));
  expect(region.getByRole("button",{name:"Acknowledge payment received"})).toBeDisabled();
  await userEvent.click(region.getByRole("checkbox"));
  await userEvent.click(region.getByRole("button",{name:"Acknowledge payment received"}));
  await waitFor(()=>expect(post).toHaveBeenCalledWith("/vendor/pmc-payments/receipts/receipt-a/acknowledge",expect.objectContaining({expectedVersion:2,expectedRequestVersion:3,idempotencyKey:expect.any(String)})));
  post.mockRestore();
 });
 it("retains a receipt draft on conflict and requires explicit review",async()=>{
  const {page}=mount("client");
  const upload=vi.spyOn(apiClient,"postMultipart").mockImplementation(async()=>{page.items=[{...request,version:4,availableToSubmitPaise:60000}];throw new ApiError(409,"CONFLICT","The payment changed");});
  await userEvent.click(await screen.findByRole("button",{name:"Submit receipt for Advance, PO-31"}));
  await userEvent.type(screen.getByLabelText(/Amount paid/),"100.25");
  await userEvent.type(screen.getByLabelText(/^Payment date/),"2026-12-07");
  await userEvent.type(screen.getByLabelText(/Transaction reference/),"my-reference");
  await userEvent.upload(screen.getByLabelText(/Transaction photo/),new File(["photo"],"receipt.png",{type:"image/png"}));
  fireEvent.submit(screen.getByRole("button",{name:"Submit payment receipt"}).closest("form")!);
  await screen.findByText(/Your entries are retained/);
  expect(screen.getByLabelText(/Transaction reference/)).toHaveValue("my-reference");
  expect(screen.getByRole("button",{name:"Submit payment receipt"})).toBeDisabled();
  expect(upload.mock.calls[0]?.[1].get("amountPaise")).toBe("10025");
  await userEvent.click(await screen.findByRole("button",{name:"I reviewed the latest payment"}));
  expect(screen.getByRole("button",{name:"Submit payment receipt"})).toBeEnabled();upload.mockRestore();
 });
 it("rejects an over-balance receipt and reuses its idempotency key on retry",async()=>{
  mount("client");const upload=vi.spyOn(apiClient,"postMultipart").mockRejectedValue(new Error("Temporarily unavailable"));
  await userEvent.click(await screen.findByRole("button",{name:"Submit receipt for Advance, PO-31"}));
  await userEvent.type(screen.getByLabelText(/Amount paid/),"1000");
  await userEvent.type(screen.getByLabelText(/^Payment date/),"2026-12-07");
  await userEvent.type(screen.getByLabelText(/Transaction reference/),"retry-reference");
  await userEvent.upload(screen.getByLabelText(/Transaction photo/),new File(["photo"],"receipt.png",{type:"image/png"}));
  const submit=()=>fireEvent.submit(screen.getByRole("button",{name:"Submit payment receipt"}).closest("form")!);
  submit();await screen.findByText("Enter a positive amount within the available balance.");expect(upload).not.toHaveBeenCalled();
  await userEvent.clear(screen.getByLabelText(/Amount paid/));await userEvent.type(screen.getByLabelText(/Amount paid/),"700.50");
  submit();await screen.findByText("Temporarily unavailable");
  submit();await waitFor(()=>expect(upload).toHaveBeenCalledTimes(2));
  expect(upload.mock.calls[0]?.[1].get("idempotencyKey")).toBe(upload.mock.calls[1]?.[1].get("idempotencyKey"));
  expect(upload.mock.calls[0]?.[1].get("expectedVersion")).toBe("3");
  expect(upload.mock.calls[0]?.[1].get("sourceDigest")).toBe("source-a");
 });
 it("removes payment details and drafts after access is revoked",async()=>{
  const {path}=mount("client");await screen.findByText("Sample project · PO-31");
  server.use(http.get(path,()=>HttpResponse.json({error:{code:"FORBIDDEN",message:"Denied"}},{status:403})));
  await userEvent.click(screen.getByRole("button",{name:"Refresh client-to-vendor payments"}));
  await screen.findByText("Payment information is no longer available to your account.");
  expect(screen.queryByText("Sample project · PO-31")).not.toBeInTheDocument();
 });
});
