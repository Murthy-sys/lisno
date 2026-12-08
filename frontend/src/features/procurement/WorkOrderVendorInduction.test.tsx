import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { authorizationFor } from "../../test/authFixtures";
import { designSignoffFixture } from "../../test/fixtures/designSignoff";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { BiddingInductionProvider, ProjectVendorInduction } from "./WorkOrderVendorInduction";
import { PreparedOrderActions } from "./PreparedOrderActions";
import { ProcurementBasketComparison } from "./ProcurementBasketComparison";
import type { BasketAward, BasketEnquiry } from "./procurementBasketApi";
import type { WorkOrderVendorInductionState } from "./workOrderVendorInductionApi";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({
  user: { id: "synthetic-buyer", role: "procurement" },
  authorization: authorizationFor("procurement", ["procurement.vendor_induction.read", "procurement.vendor_kpi.read"])
}) }));

const order = {
  id: "prepared-order", designSignoff: designSignoffFixture("project-one"), projectId: "project-one", status: "ready_to_issue",
  version: 3, issueReadiness: { required: true, canIssue: true, blockers: [], finalSource: null }
};
const approved: WorkOrderVendorInductionState = {
  vendorId: "vendor/one", vendorName: "Distinct finish vendor", status: "approved",
  submittedAt: "2026-12-02T08:00:00.000Z", reviewedAt: "2026-12-03T08:00:00.000Z"
};

describe("vendor induction in prepared release", () => {
  it("shows each appointed vendor's status and disables issue when one vendor is still awaiting review", () => {
    const awaiting = { ...approved, vendorId: "vendor-two", vendorName: "Distinct installation vendor", status: "submitted" as const, reviewedAt: null };
    renderWithQuery(<MemoryRouter><PreparedOrderActions source={{ ...order, vendorInduction: [approved, awaiting] }} kind="request" canManage /></MemoryRouter>);
    const induction = screen.getByRole("region", { name: "Vendor induction for work-order release" });
    expect(within(induction).getByText("Submitted for review")).toBeVisible();
    expect(within(induction).getByText("Approved")).toBeVisible();
    expect(within(induction).getByRole("link", { name: "Open induction for Distinct finish vendor" }))
      .toHaveAttribute("href", "/procurement/vendors/vendor%2Fone?section=induction");
    expect(screen.getByRole("button", { name: "Issue approved work orders" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reconcile estimate source" })).toBeEnabled();
  });

  it("keeps an open issue confirmation blocked when the vendor is reopened before the order version changes", async () => {
    const client = new QueryClient();
    const view = (vendor: WorkOrderVendorInductionState) => <QueryClientProvider client={client}><MemoryRouter>
      <PreparedOrderActions source={{ ...order, vendorInduction: [vendor] }} kind="order" canManage />
    </MemoryRouter></QueryClientProvider>;
    const { rerender } = render(view(approved));
    await userEvent.setup().click(screen.getByRole("button", { name: "Issue approved work orders" }));
    expect(screen.getByRole("button", { name: "Confirm issue" })).toBeEnabled();
    rerender(view({ ...approved, status: "reopened" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Complete vendor induction");
    expect(screen.getByRole("button", { name: "Confirm issue" })).toBeDisabled();
  });
});

it("keeps an approved basket award unissued until its awarded vendor's induction is approved", async () => {
  const digest = "a".repeat(64);
  const vendor = { ...approved, vendorId: "vendor-one", status: "awaiting_vendor" as const, submittedAt: null, reviewedAt: null };
  const enquiry: BasketEnquiry = {
    id: "enquiry-one", projectId: "project-one", mainBasketId: "basket-one", version: 1, status: "award_pending",
    estimateSource: { estimateId: "estimate-one", estimateVersion: 1, estimateReviewRoundId: "round-one" },
    preparationDigest: digest, vendorScopeCurrent: true, boqRevisionId: "boq-one", boqRevision: 1, boqDigest: digest,
    lines: [], invitations: [], bidCount: 0, awardId: "award-one"
  };
  let award: BasketAward = {
    id: "award-one", enquiryId: enquiry.id, projectId: enquiry.projectId, mainBasketId: enquiry.mainBasketId, version: 2,
    proposalRevisionId: "proposal-one", status: "ready_to_issue", requiresRevision: false, withdrawal: null, bidId: "bid-one", vendorId: vendor.vendorId,
    proposal: { revision: 1, proposalDigest: digest, boqRevisionId: "boq-one", bidId: "bid-one", vendorId: vendor.vendorId, vendorName: vendor.vendorName,
      totals: { netPaise: 175000, gstPaise: 0, totalPaise: 175000 }, approvedEstimatePaise: 300000, committedNetPaise: 0, terms: null, advanceBasisPoints: 2000,
      milestones: [], requiredSlots: ["procurement"], budgetOverrideRequired: false, recommendedBidId: null, nonRecommendedReason: null, programManagerId: null,
      designerId: null, officialKpiAssessmentId: "assessment-one", officialKpiAssessmentRevision: 1 }, approvals: [], lines: [], issuedPurchaseOrderId: null,
    vendorInduction: [vendor], issueBlocker: { code: "WORK_ORDER_VENDOR_INDUCTION_REQUIRED", message: "The selected vendor must complete induction." }
  };
  const api = "/api/v1/procurement/projects/project-one/baskets/basket-one/enquiries/enquiry-one";
  const issue = vi.fn();
  server.use(
    http.get(`${api}/comparison`, () => HttpResponse.json({ data: { rows: [], averageBidNetPaise: null, awardId: award.id } })),
    http.get(`${api}/awards/award-one`, () => HttpResponse.json({ data: award })),
    http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => HttpResponse.json({ data: {
      vendor: { id: "vendor-one", name: vendor.vendorName, vendorType: "execution" },
      activation: { gates: { inductionApproved: false } }, requestEligibility: "cooldown",
      request: { status: "sent", requestedAt: "2026-12-07T10:00:00Z" }, review: null, submission: null
    } })),
    http.post(`${api}/awards/award-one/issue`, issue)
  );
  renderWithQuery(<MemoryRouter><BiddingInductionProvider><ProjectVendorInduction projectId="project-one" actorId="synthetic-buyer" /><ProcurementBasketComparison projectId={enquiry.projectId} basketId={enquiry.mainBasketId} enquiry={enquiry}
    frozen={false} collaborative issueReadiness={order.issueReadiness} afterChange={async () => {}} /></BiddingInductionProvider></MemoryRouter>);
  const user = userEvent.setup();
  const panel = within(await screen.findByLabelText("Selected vendor induction"));
  expect(await panel.findByText("Awaiting vendor acknowledgement")).toBeVisible();
  expect(panel.getByText(vendor.vendorName)).toBeVisible();
  await user.click(await screen.findByRole("button", { name: "Review saved award" }));
  const modal = within(screen.getByRole("dialog", { name: "Award vendor" }));
  expect(await modal.findByText("Awaiting vendor acknowledgement")).toBeVisible();
  expect(modal.getByRole("button", { name: "Issue approved work order" })).toBeDisabled();
  expect(issue).not.toHaveBeenCalled();
  award = { ...award, vendorInduction: [{ ...approved, vendorId: vendor.vendorId }], issueBlocker: null };
  await user.click(modal.getByRole("button", { name: "Refresh induction status" }));
  expect(await modal.findByText("Approved")).toBeVisible();
  expect(modal.getByRole("button", { name: "Issue approved work order" })).toBeEnabled();
});
