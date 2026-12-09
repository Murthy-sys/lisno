import { ProcurementMainLineProvider } from "./ProcurementMainLineContext";
import { lifecycleFixtures } from "./lifecycle/lifecycleFixtures.test-support";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VendorInductionStaffDetail } from "../../../../shared/knowledge/vendorInduction";
import { authorizationFor } from "../../test/authFixtures";
import "../../test/render";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { server } from "../../test/server";
import { BiddingInductionProvider, ProjectVendorInduction, useBiddingInductionSelection } from "./WorkOrderVendorInduction";

let canRead = true;
let role: "procurement" | "super_admin" = "procurement";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "buyer", role }, authorization: authorizationFor(role,
  canRead ? ["procurement.vendor_induction.read", "procurement.vendor_kpi.read"] : []) }) }));
const vendor = { projectId: "project-one", basketId: "basket-one", enquiryId: "enquiry-one", vendorId: "vendor-one", vendorName: "Finish vendor" };
function detail(id = "vendor-one", approved = false): VendorInductionStaffDetail {
  return {
    vendor: { id, name: id === "vendor-one" ? "Finish vendor" : "Installation vendor", vendorType: "execution", emailAvailable: true },
    activation: { lifecycleStatus: "active", effectiveStatus: "active", gates: { inductionApproved: approved, vendorSelfKpiComplete: true, procurementKpiComplete: true, profileComplete: true, physicalAddressVerified: true } },
    draft: null, published: null, request: { status: "consumed", version: 1, requestedAt: "2026-12-07T07:00:00Z", expiresAt: "2026-12-10T07:00:00Z", sentAt: "2026-12-07T07:00:00Z", canResendAt: null },
    requestEligibility: approved ? "approved" : "awaiting_review",
    submission: { id: `${id}-submission`, requestId: "request-one", questionnaireVersion: 1, submittedAt: "2026-12-07T08:00:00Z", answers: [], questionnaire: { id: "questionnaire-one", version: 1, vendorType: "execution", questions: [], publishedAt: "2026-12-07T07:00:00Z" } },
    review: approved ? { id: "review-one", submissionId: `${id}-submission`, decision: "approved", reason: null, actorId: "reviewer", reviewedAt: "2026-12-07T09:00:00Z", version: 1 } : null,
    history: { submissions: [], reviews: [] }
  };
}
function Selection({ value }: { value: typeof vendor | null }) { useBiddingInductionSelection(value); return null; }
function View({ selected = vendor, projectId = "project-one", mounted = true }: { selected?: typeof vendor | null; projectId?: string; mounted?: boolean }) {
  return <MemoryRouter><BiddingInductionProvider>{mounted ? <Selection value={selected} /> : null}<ProjectVendorInduction projectId={projectId} actorId="buyer" /></BiddingInductionProvider></MemoryRouter>;
}
function renderPanel(element: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(element, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}
beforeEach(() => { canRead = true; role = "procurement"; });

describe("selected vendor induction panel", () => {
  it("shows a selection prompt without querying private vendor data", () => {
    const read = vi.fn(); server.use(http.get("/api/v1/procurement/vendor-inductions/:id", read));
    renderPanel(<View selected={null} />);
    expect(screen.getByText(/Select a vendor in Bidding & awards/)).toBeVisible(); expect(read).not.toHaveBeenCalled();
  });
  it("shows status before issuance and refreshes after Procurement review", async () => {
    let current = detail(); server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => HttpResponse.json({ data: current })));
    renderPanel(<View />);
    expect(await screen.findByText("Submitted for review")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open induction for Finish vendor" })).toHaveAttribute("href", "/procurement/vendors/vendor-one?section=induction");
    current = detail("vendor-one", true);
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh induction status" }));
    expect(await screen.findByText("Approved")).toBeVisible();
  });
  it("does not infer approved induction from an active vendor or mismatched review", async () => {
    const approved = detail("vendor-one", true); const current = { ...approved, review: { ...approved.review!, submissionId: "another-submission" } };
    server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => HttpResponse.json({ data: current })));
    renderPanel(<View />);
    expect(await screen.findByText("Induction not approved")).toBeVisible(); expect(screen.queryByText("Approved")).not.toBeInTheDocument();
  });
  it("clears old status when switching vendors and ignores a slow response", async () => {
    server.use(http.get("/api/v1/procurement/vendor-inductions/:id", async ({ params }) => {
      if (params.id === "vendor-one") await delay(100);
      return HttpResponse.json({ data: detail(String(params.id), params.id === "vendor-one") });
    }));
    const view = renderPanel(<View />);
    expect(await screen.findByText("Loading induction status…")).toBeVisible();
    view.rerender(<View selected={{ ...vendor, vendorId: "vendor-two", vendorName: "Installation vendor" }} />);
    expect(await screen.findByText("Submitted for review")).toBeVisible();
    await delay(130);
    expect(screen.queryByText("Approved")).not.toBeInTheDocument(); expect(screen.queryByText("Finish vendor")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open induction for Installation vendor" })).toHaveAttribute("href", "/procurement/vendors/vendor-two?section=induction");
    view.rerender(<View mounted={false} />);
    expect(await screen.findByText(/Select a vendor in Bidding & awards/)).toBeVisible();
  });
  it("shows errors without stale approval and does not display another project's selection", async () => {
    let fail = false; server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => fail ? HttpResponse.json({ error: { message: "Cannot read induction" } }, { status: 403 }) : HttpResponse.json({ data: detail("vendor-one", true) })));
    const view = renderPanel(<View />); expect(await screen.findByText("Approved")).toBeVisible(); fail = true;
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh induction status" }));
    expect(await screen.findByRole("alert")).toBeVisible(); expect(screen.queryByText("Approved")).not.toBeInTheDocument();
    view.rerender(<View projectId="project-two" />);
    expect(screen.getByText(/Select a vendor in Bidding & awards/)).toBeVisible();
  });
  it("shows the latest resent request instead of an old rejection", async () => {
    const previous = detail("vendor-one", true);
    const current = { ...previous, activation: { ...previous.activation, gates: { ...previous.activation.gates, inductionApproved: false } },
      requestEligibility: "cooldown", review: { ...previous.review!, decision: "rejected" },
      request: { ...previous.request!, status: "sent", requestedAt: "2026-12-07T10:00:00Z" } };
    server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => HttpResponse.json({ data: current })));
    renderPanel(<View />); expect(await screen.findByText("Awaiting vendor acknowledgement")).toBeVisible();
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });
  it("fails closed on vendor identity mismatch", async () => {
    server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => HttpResponse.json({ data: detail("vendor-two", true) })));
    renderPanel(<View />); expect(await screen.findByRole("alert")).toHaveTextContent("do not match"); expect(screen.queryByText("Approved")).not.toBeInTheDocument();
  });
  it("uses the Super Admin induction destination and respects read permission", async () => {
    role = "super_admin"; const read = vi.fn(() => HttpResponse.json({ data: detail() })); server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", read));
    const view = renderPanel(<View />); expect(await screen.findByText("Submitted for review")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open induction for Finish vendor" })).toHaveAttribute("href", "/admin/procurement/vendors/vendor-one?section=induction");
    canRead = false; view.rerender(<View />);
    expect(screen.getByText("You do not have permission to view vendor induction.")).toBeVisible(); expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});


it("shows only vendors from verified issued lines for the selected occurrence", async () => {
  const data = lifecycleFixtures(); const first = data.summary.source.items[0]!;
  data.summary.projectId = "project-one";
  data.summary.source.itemScopes = [{ id: "scope-one", projectId: "project-one", estimateId: "estimate-a", estimateVersion: 2, estimateReviewRoundId: null, sourceLineItemKey: first.sourceLineItemKey, mainLineId: first.mainLineId, basketId: "basket-one", itemName: first.itemName, roomName: first.roomName, roomId: first.roomId }];
  data.summary.source.items = [{ ...first, scopeId: "scope-one", vendorId: "vendor-two", vendorName: "Installation vendor" }, { ...first, id: "old-assignment", vendorId: "vendor-one", vendorName: "Unrelated old vendor" }];
  const reads: string[] = [];
  server.use(http.get("/api/v1/procurement/projects/project-one/lifecycle", () => HttpResponse.json({ data: data.summary })),
    http.get("/api/v1/procurement/vendor-inductions/:id", ({ params }) => { reads.push(String(params.id)); return HttpResponse.json({ data: detail(String(params.id)) }); }));
  renderPanel(<MemoryRouter initialEntries={["/?basket=basket-one&scope=scope-one"]}><BiddingInductionProvider><Selection value={vendor} /><ProcurementMainLineProvider projectId="project-one" actorId="buyer"><ProjectVendorInduction projectId="project-one" actorId="buyer" /></ProcurementMainLineProvider></BiddingInductionProvider></MemoryRouter>);
  expect(await screen.findByText("Installation vendor")).toBeVisible();
  expect(await screen.findByText("Submitted for review")).toBeVisible();
  expect(reads).toEqual(["vendor-two"]);
  expect(screen.queryByText("Unrelated old vendor")).not.toBeInTheDocument();
  expect(screen.getByText(/Shared vendor induction/)).toBeVisible();
});
