import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { ClientPmcAwards } from "./ClientPmcAwards";
import type { ClientPmcAward } from "../procurement/procurementBasketApi";

const award: ClientPmcAward = { id: "award-a", projectId: "project-a", version: 3, status: "pending_approvals", proposalRevisionId: "proposal-a", requiresRevision: false, canDecide: true, canApprove: true, inductionStatus: "approved", approvalBlocker: null,
  proposal: { approvalRoute: "client", clientId: "client-a", revision: 1, proposalDigest: "digest-a", vendorId: "vendor-a", vendorName: "Ceiling vendor", totals: { netPaise: 16000000, gstPaise: 2880000, totalPaise: 18880000 }, terms: "Delivery at site", advanceBasisPoints: 2000, milestones: [{id:"advance",name:"Advance",basisPoints:2000,amountPaise:3776000,reviewerSlots:[]},{id:"final",name:"Final",basisPoints:8000,amountPaise:15104000,reviewerSlots:[]}] },
  lines: [{boqLineId:"line-a",description:"POP false ceiling",quantityMilliUnits:20000,uomCode:"sq-ft",unitPricePaise:800000,gstBasisPoints:1800,netPaise:16000000,gstPaise:2880000,totalPaise:18880000}], approvals: [] };
const path = "/api/v1/client/projects/project-a/pmc-awards";
function mount(rows=[award]) {
  const page={rows};server.use(http.get(path,()=>HttpResponse.json({data:page.rows})));
  return {page,...renderWithQuery(<ClientPmcAwards projectId="project-a" actorId="client-a" />)};
}
describe("Client PMC vendor approvals",()=>{
  it("blocks approval until Procurement verifies induction but permits rejection",async()=>{
    mount([{...award,canApprove:false,inductionStatus:"submitted",approvalBlocker:{code:"VENDOR_AWARD_INDUCTION_REQUIRED",message:"Procurement must verify vendor induction before award approval."}}]);
    expect(await screen.findByRole("button",{name:"Approve vendor award for Ceiling vendor"})).toBeDisabled();
    expect(screen.getByText("Procurement must verify vendor induction before award approval.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button",{name:"Reject vendor award for Ceiling vendor"}));
    await userEvent.type(screen.getByLabelText(/Reason for rejection/),"Revise scope");
    expect(within(screen.getByRole("dialog")).getByRole("button",{name:"Reject vendor award"})).toBeEnabled();
  });

  it("shows exact quantities, GST and schedule and approves only the reviewed revision",async()=>{
    const {page,container}=mount();let payload:unknown;
    server.use(http.post(`${path}/award-a/decision`,async({request})=>{payload=await request.json();page.rows=[{...award,version:4,status:"ready_to_issue",canDecide:false}];return HttpResponse.json({data:page.rows[0]});}));
    await screen.findByText("POP false ceiling");
    expect(screen.getByText("20 sq-ft")).toBeInTheDocument();expect(screen.getByText("₹8,000.00")).toBeInTheDocument();
    expect(screen.getAllByText("₹1,88,800.00").length).toBeGreaterThan(0);
    expect(screen.getByText("₹37,760.00")).toBeInTheDocument();
    expect((await axe.run(container,{rules:{"color-contrast":{enabled:false}}})).violations).toEqual([]);
    await userEvent.click(screen.getByRole("button",{name:"Approve vendor award for Ceiling vendor"}));
    await userEvent.type(screen.getByLabelText("Note (optional)"),"Approved scope");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve vendor award"}));
    await screen.findByText("Vendor award approved. Procurement can continue the release process.");
    expect(payload).toMatchObject({expectedVersion:3,proposalRevisionId:"proposal-a",decision:"approve",reason:"Approved scope",idempotencyKey:expect.any(String)});
    expect(screen.queryByRole("button",{name:"Approve vendor award for Ceiling vendor"})).not.toBeInTheDocument();
  });
  it("rejects with a note and prevents repeat decisions",async()=>{
    const {page}=mount();let payload:unknown;
    server.use(http.post(`${path}/award-a/decision`,async({request})=>{payload=await request.json();page.rows=[{...award,status:"rejected",canDecide:false}];return HttpResponse.json({data:page.rows[0]});}));
    await userEvent.click(await screen.findByRole("button",{name:"Reject vendor award for Ceiling vendor"}));
    expect(within(screen.getByRole("dialog")).getByRole("button",{name:"Reject vendor award"})).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Reason for rejection/),"Please revise the quote");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Reject vendor award"}));
    await screen.findByText("Vendor award rejected.");expect(payload).toMatchObject({decision:"reject",reason:"Please revise the quote"});
    expect(screen.queryByRole("button",{name:"Reject vendor award for Ceiling vendor"})).not.toBeInTheDocument();
  });
  it("blocks a stale decision and requires reviewing the new full proposal",async()=>{
    const {page}=mount();let calls=0;
    server.use(http.post(`${path}/award-a/decision`,()=>{calls++;page.rows=[{...award,version:4,proposal:{...award.proposal,proposalDigest:"digest-b"}}];return HttpResponse.json({error:{code:"CONFLICT",message:"Proposal changed"}},{status:409});}));
    await userEvent.click(await screen.findByRole("button",{name:"Approve vendor award for Ceiling vendor"}));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve vendor award"}));
    await screen.findByText(/Close this dialog and review the latest/);
    expect(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve vendor award"})).toBeDisabled();expect(calls).toBe(1);
  });
  it("reuses decision idempotency on a retry and clears content on revoked access",async()=>{
    mount();const keys:unknown[]=[];
    server.use(http.post(`${path}/award-a/decision`,async({request})=>{keys.push((await request.json() as {idempotencyKey:string}).idempotencyKey);return HttpResponse.json({error:{code:"FAIL",message:"Please retry"}},{status:503});}));
    await userEvent.click(await screen.findByRole("button",{name:"Approve vendor award for Ceiling vendor"}));
    const confirm=within(screen.getByRole("dialog")).getByRole("button",{name:"Approve vendor award"});
    await userEvent.click(confirm);await screen.findByText("Please retry");await userEvent.click(confirm);await waitFor(()=>expect(keys).toHaveLength(2));expect(keys[1]).toBe(keys[0]);
    server.use(http.get(path,()=>HttpResponse.json({error:{code:"FORBIDDEN",message:"Denied"}},{status:403})));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Close"}));
    await userEvent.click(screen.getByRole("button",{name:"Refresh vendor approvals"}));
    await screen.findByText("Award information is no longer available to your account.");expect(screen.queryByText("Ceiling vendor")).not.toBeInTheDocument();
  });
});
