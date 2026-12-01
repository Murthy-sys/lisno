import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { withPublishedReview, withQuotationApproval } from "../estimates/clientEstimateReviewTestUtils";
import { estimateWorkflowKeys, type EstimateQueueItem } from "../estimates/estimateWorkflowApi";
import { ClientEstimationWorkspace } from "./ClientEstimationWorkspace";
import { canReviewCurrentQuotation } from "./clientQuotationReview";
import { type QuotationDetail, type QuotationRevision } from "./quotationApi";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: "client-one", role: "client" }, reviewSession: null }) }));

function fixture(phase: "pre" | "post" = "pre") {
  const source = { revisionId: "revision-one", itemVersion: 2, revisionVersion: 3, uomId: "unit" };
  const detail: QuotationDetail = { projectId: "project-one", estimateId: "estimate-one", estimateVersion: 3, workflowVersion: 3,
    pricedRevision: 2, phase, status: "sent_to_client", reviewState: "ready_for_approval", editingAllowed: true, editingBlockReason: null,
    totalPaise: 118000, isIncomplete: false, rooms: [{ id: "kitchen", name: "Kitchen" }],
    baskets: [{ id: "joinery", name: "Joinery", subBaskets: [{ id: "cabinet", name: "Cabinet work" }] }],
    lines: [{ id: "line-one", mainLineId: "cabinet", mainLineName: "Current cabinet", roomId: "kitchen", roomName: "Kitchen", mainBasketId: "joinery", mainBasketName: "Joinery",
      subBasketId: "cabinet", subBasketName: "Cabinet work", included: true, source, quantity: 2, uomName: "Unit", pricingMode: "sub_vendor", modeTier: "signature", ratePaise: 50000, amountPaise: 100000,
      choices: [{ modeTier: "signature", available: true, unavailableReason: null, source, ratePaise: 50000, amountPaise: 100000 }] }] };
  if (phase === "post") Object.assign(detail, {
    quotationApprovalState: "revision_pending_client" as const,
    currentQuotationApproved: false,
    requiresClientReapproval: true,
    quotationApprovalSource: null,
    currentQuotationApproval: null
  });
  const estimate: EstimateQueueItem = withQuotationApproval(withPublishedReview({ id: "estimate-one", projectId: detail.projectId, propertyType: "Villa", rooms: [], scopes: [], status: "sent_to_client" as const, approvalRequired: true,
    lineItems: [{ id: "line-one", source: "legacy", catalogueId: "cabinet", roomId: "kitchen", roomName: "Kitchen", specification: "Submitted cabinet", unit: "Unit", quantity: 2, rate: 350, amount: 700, included: true }],
    subtotal: 700, gst: 126, total: 826, lead: { _id: "lead-one", clientName: "Synthetic Client", projectName: "Synthetic Home", location: "Test location" } }), detail);
  Object.assign(estimate.publishedReview!.snapshot.lineItems[0]!, { source: "configuration", mainLineName: "Submitted cabinet", mainLineId: "cabinet", mainBasketId: "joinery", mainBasketName: "Submitted joinery", subBasketId: "cabinet", subBasketName: "Submitted cabinets" });
  if (phase === "post") {
    estimate.estimation!.salesApproval = null;
    estimate.preApprovedReview = { reviewRoundId: "approved-pre-round", estimateVersion: 2, snapshot: { ...estimate.publishedReview!.snapshot } };
    estimate.changesFromPre = { addedLineIds: [], removedLineIds: [], changedLineIds: [], scopeChanged: false, noChanges: true, beforeTotal: 826, afterTotal: 826 };
  }
  return { detail, estimate };
}

function revision(detail: QuotationDetail): QuotationRevision {
  return { estimateId: detail.estimateId!, estimateVersion: detail.estimateVersion!, pricedRevision: detail.pricedRevision, phase: detail.phase, status: detail.status };
}

function setup(estimate?: EstimateQueueItem) {
  const state = { rows: estimate ? [estimate] : [], code: 200 };
  const bodies: Record<string, unknown>[] = [];
  const draftReads: string[] = [];
  server.use(
    http.get("/api/v1/projects/project-one/:resource", ({ request }) => {
      draftReads.push(request.url);
      return new HttpResponse(null, { status: 403 });
    }),
    http.get("/api/v1/client/estimates", () => state.code === 200 ? HttpResponse.json({ data: state.rows })
      : HttpResponse.json({ error: { message: "Read denied" } }, { status: state.code })),
    http.post("/api/v1/client/estimates/estimate-one/decision", async ({ request }) => {
      const body = await request.json() as Record<string, unknown>;
      bodies.push(body);
      const current = state.rows[0]!;
      if (body.decision === "approve") {
        state.rows = [{ ...current, status: "client_approved",
          publishedReview: { ...current.publishedReview!, status: "approved", canDecide: false, version: current.publishedReview!.version + 1 },
          changeRequest: { recipientRole: "designer", status: "available", note: null } }];
        return HttpResponse.json({ data: state.rows[0] });
      }
      state.rows = [{ ...current, changeRequest: { recipientRole: "designer", status: "awaiting_designer", note: String(body.note) } }];
      return HttpResponse.json({ data: state.rows[0] });
    })
  );
  let cache!: QueryClient;
  function Capture() { cache = useQueryClient(); return null; }
  const rendered = renderWithQuery(<><Capture /><ClientEstimationWorkspace projectId="project-one" workspace showDesignReview={false} /></>);
  return { ...rendered, bodies, state, draftReads, refresh: () => act(async () => { await cache.invalidateQueries({ queryKey: estimateWorkflowKeys.client }); }) };
}

describe("Client estimate summary", () => {
  it("reads the shared snapshot and never opens a working quotation", async () => {
    const shared = { ...fixture().estimate, projectNumber: "Lisno000031" };
    const view = setup(shared);
    const summary = await screen.findByRole("region", { name: "Submitted estimate" });
    expect(screen.getByRole("heading", { name: "Estimate Summary" })).toBeVisible();
    expect(within(summary).getByText("Total including GST")).toBeVisible();
    expect(within(summary).getByText("Submitted cabinet", { selector: "strong" })).toBeVisible();
    expect(screen.getByText("Project ID: Lisno000031")).toBeVisible();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /configure|save changes/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve pre-design quotation" })).toBeEnabled();
    expect(view.draftReads).toEqual([]);
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("keeps the summary and section disclosures open initially and independently collapsible", async () => {
    const user = userEvent.setup();
    const estimate = fixture().estimate;
    Object.assign(estimate.publishedReview!.snapshot.lineItems[0]!, {
      modeTier: "signature",
      taxInclusiveAmountPaise: 82600,
      taxInclusiveRatePaise: 41300
    });
    setup(estimate);
    const summary = await screen.findByRole("region", { name: "Submitted estimate" });
    const reviewTrigger = within(summary).getByText("Review section-wise estimate", { selector: "summary" });
    const sectionLabel = within(summary).getByText("Submitted joinery");
    const sectionTrigger = sectionLabel.closest("summary")!;
    const review = reviewTrigger.closest("details");
    const section = sectionTrigger.closest("details");
    expect(review).toHaveAttribute("open");
    expect(section).toHaveAttribute("open");
    expect(sectionTrigger).toHaveTextContent("₹826");
    expect(within(section!).getByText(/2 Unit × ₹413/)).toBeVisible();
    expect(section).toHaveTextContent(/Configuration tier:\s*Signature/);
    await user.click(sectionTrigger);
    expect(section).not.toHaveAttribute("open");
    expect(review).toHaveAttribute("open");
    await user.click(reviewTrigger);
    expect(review).not.toHaveAttribute("open");
    await user.click(reviewTrigger);
    expect(review).toHaveAttribute("open");
    expect(section).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "View quotation" })).toBeEnabled();
  });

  it("waits for a project publication and fails closed on ambiguity or denied refresh", async () => {
    const view = setup({ ...fixture().estimate, projectId: "another" });
    await screen.findByText("Your team has not shared an estimate yet.");
    const local = fixture().estimate;
    view.state.rows = [local, { ...local, id: "ambiguous" }];
    await view.refresh();
    await screen.findByText("The submitted estimate could not be verified.");
    view.state.rows = [local];
    await userEvent.click(screen.getByRole("button", { name: "Refresh estimate" }));
    await screen.findByRole("button", { name: "Approve pre-design quotation" });
    view.state.code = 403; await view.refresh();
    expect(await screen.findByText("Your estimate could not be loaded.")).toBeVisible();
    expect(screen.queryByText("Submitted cabinet")).not.toBeInTheDocument();
    expect(view.draftReads).toEqual([]);
  });

  it("keeps the request beside the PDF and routes it to the Designer after approval and reload", async () => {
    const user = userEvent.setup(), view = setup(fixture().estimate);
    const request = await screen.findByRole("button", { name: "Request changes" });
    const group = screen.getByRole("group", { name: "Quotation actions" });
    expect(group).toContainElement(request);
    expect(group).toContainElement(screen.getByRole("button", { name: "View quotation" }));
    expect(request.compareDocumentPosition(screen.getByText("Review section-wise estimate")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(request);
    expect(screen.getByRole("dialog")).toHaveTextContent(/request will go to Sales/);
    await user.keyboard("{Escape}");
    expect(request).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Approve pre-design quotation" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm approval" }));
    await screen.findByText("Pre-design approval recorded");
    const openDesignerRequest = async () => {
      await waitFor(() => expect(screen.getByRole("button", { name: "Request changes" })).toBeEnabled());
      await user.click(screen.getByRole("button", { name: "Request changes" }));
      expect(screen.getByRole("dialog")).toHaveTextContent(/request will go to Designer/);
    };
    await openDesignerRequest();
    view.unmount();
    setup(view.state.rows[0]);
    await openDesignerRequest();
    expect(view.bodies).toHaveLength(1);
  });

  it("opens the PDF for the displayed revision and returns focus to View quotation", async () => {
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL() { return "blob:published-quotation"; }
      static revokeObjectURL() {}
    });
    try {
      const selected = fixture().estimate;
      const rounds: (string | null)[] = [];
      server.use(http.get("/api/v1/client/estimates/estimate-one/pdf", ({ request }) => {
        rounds.push(new URL(request.url).searchParams.get("roundId"));
        return new HttpResponse("%PDF-1.5", { headers: { "Content-Type": "application/pdf" } });
      }));
      setup(selected);
      const user = userEvent.setup();
      const trigger = await screen.findByRole("button", { name: "View quotation" });
      trigger.focus();
      await user.keyboard("{Enter}");
      const preview = screen.getByRole("dialog");
      expect(await within(preview).findByRole("link", { name: "Download PDF" })).toBeVisible();
      expect(rounds).toEqual([selected.publishedReview!.id]);
      await user.keyboard("{Escape}");
      expect(trigger).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers refresh when routing is missing and keeps the request disabled while it is checked", async () => {
    const estimate = fixture().estimate;
    const available = estimate.changeRequest;
    delete estimate.changeRequest;
    const view = setup(estimate), user = userEvent.setup();
    await screen.findByRole("button", { name: "View quotation" });
    expect(screen.getByRole("button", { name: "Request changes" })).toBeDisabled();
    expect(screen.getByText(/Change request availability could not be verified/)).toBeVisible();
    const refresh = screen.getByRole("button", { name: "Refresh estimate" });
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    server.use(http.get("/api/v1/client/estimates", async () => {
      await pending;
      return HttpResponse.json({ data: [{ ...estimate, changeRequest: available }] });
    }));
    await user.click(refresh);
    expect(screen.getByRole("button", { name: "Request changes" })).toBeDisabled();
    await act(async () => { finish(); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Request changes" })).toBeEnabled());
    expect(view.bodies).toEqual([]);
  });

  it("requests a Designer revision on an already approved initial estimate and shows the assignment wait", async () => {
    const selected = fixture().estimate;
    selected.status = "client_approved";
    selected.publishedReview = { ...selected.publishedReview!, status: "approved", canDecide: false };
    selected.changeRequest = { recipientRole: "designer", status: "available", note: null };
    const view = setup(selected), user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Request changes" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/request will go to Designer/)).toBeVisible();
    await user.type(within(dialog).getByRole("textbox"), "Use oak.");
    await user.click(within(dialog).getByRole("button", { name: "Send change request" }));
    expect(await screen.findByText("Change request awaiting Designer assignment")).toBeVisible();
    expect(view.bodies).toEqual([{ decision: "request_changes", note: "Use oak.", reviewRoundId: selected.publishedReview.id, reviewRoundVersion: 1 }]);
    expect(screen.getByText("Pre-design approval recorded")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request changes" })).not.toBeInTheDocument();
    expect(view.draftReads).toEqual([]);
  });
});

describe("Quotation approval source binding", () => {
  it("uses immutable review proof even when current Configuration reports incompatible working values", () => {
    const { detail, estimate } = fixture();
    detail.isIncomplete = true; detail.lines[0]!.mainLineName = "Configuration changed";
    expect(canReviewCurrentQuotation(detail, estimate, revision(detail))).toBe(true);
  });
  it.each(["sales-proof", "requirements", "round", "price", "phase", "version", "closed", "source"])("rejects inconsistent %s evidence", mismatch => {
    const { detail, estimate } = fixture();
    if (mismatch === "sales-proof") estimate.estimation!.salesApproval = null;
    if (mismatch === "requirements") estimate.publishedReview!.requirementsVersion = 9;
    if (mismatch === "round") estimate.estimation!.pendingReviewRoundId = "old-round";
    if (mismatch === "price") estimate.estimation!.pricedRevision = 9;
    if (mismatch === "phase") estimate.estimation!.phase = "post";
    if (mismatch === "version") estimate.publishedReview!.estimateVersion = 9;
    if (mismatch === "closed") estimate.estimation!.editClosedAt = "2026-11-03T12:00:00Z";
    if (mismatch === "source") estimate.reviewSourceIssue = "source_conflict";
    expect(canReviewCurrentQuotation(detail, estimate, revision(detail))).toBe(false);
  });
});
