import { designSignoffFixture } from "../../test/fixtures/designSignoff";
import { useQuery } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { projectFinanceKeys } from "../finance/projectFinanceApi";
import { ProcurementBasketApprovalQueue } from "./ProcurementBasketApprovalQueue";
import type { BasketAward } from "./procurementBasketApi";
import type { ProjectStatusSummary } from "../../api/types";
import { authorizationFor } from "../../test/authFixtures";
import * as statusApi from "../project-status/projectStatusApi";

const auth = vi.hoisted(() => ({ role: "super_admin" as "super_admin" | "finance_head", payments: false }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "admin-viewer", role: auth.role }, status: "authenticated", authorization: authorizationFor(auth.role, [...authorizationFor(auth.role).permissions, ...(auth.payments ? ["procurement.lifecycle.oversight" as const, "finance.procurement_payments.manage" as const] : [])]) }) }));

beforeEach(() => {
  auth.role = "super_admin"; auth.payments = false;
  vi.spyOn(statusApi, "getProjectStatus").mockImplementation(async projectId => ({
    projectId, projectName: "Aurora Villa", projectStatus: "active", state: "active", serverNow: "2026-11-24T10:00:00Z", issue: null,
    currentStage: { key: "procurement", label: "Procurement review" },
    pendingActions: [{ id: "procurement-review", stageKey: "procurement", stageLabel: "Procurement review", action: "Review award", state: "pending", responsibleRole: "super_admin", people: [{ id: "reviewer", name: "Maya", role: "super_admin" }], scheduledAt: null, deadlineAt: null, blocker: null }]
  } satisfies ProjectStatusSummary));
});

const award: BasketAward = { designSignoff: designSignoffFixture("project-one"),
  id: "award-one", enquiryId: "enquiry-one", projectId: "project-one", mainBasketId: "basket-one",
  version: 4, status: "pending_approvals", requiresRevision: false, withdrawal: null, proposalRevisionId: "proposal-four", vendorId: "vendor-one",
  bidId: "bid-one", issuedPurchaseOrderId: null, approvals: [],
  lines: [{ boqLineId: "line-one", description: "Primer coat", quantityMilliUnits: 2000, uomCode: "sq-ft",
    unitPricePaise: 30000, gstBasisPoints: 1800, netPaise: 60000, gstPaise: 10800, totalPaise: 70800 }],
  proposal: { revision: 4, proposalDigest: "d".repeat(64), boqRevisionId: "boq-one", bidId: "bid-one",
    vendorId: "vendor-one", vendorName: "Sharma Interiors", totals: { netPaise: 60000, gstPaise: 10800, totalPaise: 70800 },
    approvedEstimatePaise: 50000, committedNetPaise: 1000, terms: "Complete the agreed scope.", advanceBasisPoints: 2000,
    lineTerms: [{ boqLineId: "line-one", scopeType: "execution", targetDate: "2026-11-30", deliveryLocation: "Aurora site" }],
    milestones: [{ id: "advance", name: "Advance", basisPoints: 2000, amountPaise: 14160 }],
    requiredSlots: ["budget_override"], budgetOverrideRequired: true, recommendedBidId: "bid-one",
    nonRecommendedReason: null, programManagerId: null, designerId: null, officialKpiAssessmentId: "kpi-one",
    officialKpiAssessmentRevision: 1 }
};

function FinanceCacheProbe({ read }: { read: () => Promise<number> }) {
  const detail = useQuery({ queryKey: projectFinanceKeys.bucket("project-one"), queryFn: read, staleTime: Infinity });
  const portfolio = useQuery({ queryKey: projectFinanceKeys.projects, queryFn: read, staleTime: Infinity });
  const filtered = useQuery({ queryKey: projectFinanceKeys.budgetProjects({ budgetStatus: "within_budget" }), queryFn: read, staleTime: Infinity });
  return <output aria-label="Cached finance budgets">{[detail.data, portfolio.data, filtered.data].join("|")}</output>;
}

describe("work order approval queue", () => {
  it.each(["draft", "pending_approvals", "ready_to_issue", "issued"] as const)("offers payment navigation only after issuance: %s", async status => {
    auth.payments = true;
    const current: BasketAward = { ...award, status, issuedPurchaseOrderId: status === "issued" ? "order/one" : null };
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: award.id, projectId: award.projectId, enquiryId: award.enquiryId, mainBasketId: award.mainBasketId, projectName: "Aurora Villa", basketName: "Painting", vendorName: "Sharma Interiors", grossPaise: 70800, slot: "budget_override", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: current }))
    );
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /Aurora Villa.*Painting/ }));
    await screen.findByRole("heading", { name: "Sharma Interiors" });
    if (status === "issued") expect(screen.getByRole("link", { name: "Open vendor payments" })).toHaveAttribute("href", "/finance/projects/project-one?paymentOrder=order%2Fone#vendor-payments");
    else {
      expect(screen.queryByRole("link", { name: "Open vendor payments" })).not.toBeInTheDocument();
      expect(screen.getByText(status === "ready_to_issue" ? "Procurement must issue this work order before Finance can set up milestone payments." : "Complete the required approvals and issue this work order before setting up milestone payments.")).toBeVisible();
    }
  });

  it.each(["super_admin", "finance_head"] as const)("allows %s to decide the Finance slot without an override", async role => {
    auth.role = role;
    const decisions: unknown[] = [];
    let current: BasketAward = { ...award, proposal: { ...award.proposal, requiredSlots: ["finance_head"], budgetOverrideRequired: false,
      milestones: [{ ...award.proposal.milestones[0]!, reviewerSlots: ["finance_head"] }] } };
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: award.id, projectId: award.projectId,
        enquiryId: award.enquiryId, mainBasketId: award.mainBasketId, projectName: "Aurora Villa", basketName: "Painting",
        vendorName: "Sharma Interiors", grossPaise: 70800, slot: "finance_head", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: current })),
      http.post("/api/v1/work-order-approvals/award-one/decision", async ({ request }) => {
        decisions.push(await request.json());
        current = { ...current, version: 5, status: "ready_to_issue", approvals: [{ slot: "finance_head", actorId: "admin-viewer",
          decision: "approve", reason: null, decidedAt: "2026-12-14T00:00:00Z" }] };
        return HttpResponse.json({ data: current });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: /Sharma Interiors.*Finance/u }));
    expect(await screen.findByText("Finance decision · Proposal revision 4")).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Payment rows for your approval" })).getByText("Advance")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]).toMatchObject({ slot: "finance_head", expectedVersion: 4, proposalRevisionId: "proposal-four", decision: "approve" });
    expect(await screen.findByText("Your approval was recorded. Procurement needs to complete work order issuance.")).toBeVisible();
  });

  it.each([false, true])("keeps Finance and override separate and blocks a second decision after refresh: %s", async concurrent => {
    const decisions: unknown[] = [];
    let current: BasketAward = { ...award, proposal: { ...award.proposal, requiredSlots: ["finance_head", "budget_override"] } };
    const recordFinance = () => { current = { ...current, version: 5, approvals: [{ slot: "finance_head", actorId: "admin-viewer",
      decision: "approve", reason: null, decidedAt: "2026-12-14T00:00:00Z" }] }; };
    if (!concurrent) recordFinance();
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: ["finance_head", "budget_override"].map(slot => ({
        awardId: award.id, projectId: award.projectId, enquiryId: award.enquiryId, mainBasketId: award.mainBasketId,
        projectName: "Aurora Villa", basketName: "Painting", vendorName: "Sharma Interiors", grossPaise: 70800, slot, status: "pending_approvals" })) })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: current })),
      http.post("/api/v1/work-order-approvals/award-one/decision", async ({ request }) => {
        decisions.push(await request.json()); recordFinance();
        return HttpResponse.json({ error: { code: "PROCUREMENT_BASKET_AWARD_VERSION_CONFLICT", message: "This award changed. Reload before deciding." } }, { status: 409 });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: /Sharma Interiors.*Finance/u })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Sharma Interiors.*Budget override/u }));
    expect(await screen.findByText("Budget override decision · Proposal revision 4")).toBeVisible();
    expect(screen.getByText("Finance and Budget override require decisions from different people. You may decide one of these slots on this proposal.")).toBeVisible();
    if (concurrent) {
      expect(screen.getByRole("button", { name: "Approve revision" })).toBeDisabled();
      await user.type(screen.getByLabelText("Reason for budget override"), "Reviewed budget exception.");
      await user.click(screen.getByRole("button", { name: "Approve revision" }));
      await waitFor(() => expect(decisions).toHaveLength(1));
      expect(decisions[0]).toMatchObject({ slot: "budget_override", decision: "approve" });
    }
    expect(await screen.findByText("You already recorded a decision on this proposal. Another eligible reviewer must handle this approval slot.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve revision" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject revision" })).not.toBeInTheDocument();
    expect(screen.queryByText("Your approval was recorded on this award revision.")).not.toBeInTheDocument();
    expect(decisions).toHaveLength(concurrent ? 1 : 0);
  });

  it.each(["matching", "wrong project", "wrong award"])("shows status only for the selected matching award: %s", async match => {
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: "award-one", projectId: "project-one", enquiryId: "enquiry-one", mainBasketId: "basket-one", projectName: "Aurora Villa", basketName: "Painting", vendorName: "Sharma Interiors", grossPaise: 70800, slot: "budget_override", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: { ...award, ...(match === "wrong project" ? { projectId: "project-two" } : match === "wrong award" ? { id: "award-two" } : {}) } }))
    );
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /></MemoryRouter>);
    const row = await screen.findByRole("button", { name: /Aurora Villa.*Painting.*Sharma Interiors/u });
    expect(statusApi.getProjectStatus).not.toHaveBeenCalled();
    await userEvent.click(row);
    await screen.findByRole("heading", { name: "Sharma Interiors" });
    if (match === "matching") {
      const chip = await screen.findByRole("button", { name: "Project status for Aurora Villa" });
      expect(chip).toHaveTextContent("Maya");
      expect(chip.closest(".procurement-basket__monitor-head")).not.toBeNull();
      expect(statusApi.getProjectStatus).toHaveBeenCalledWith("project-one", expect.any(AbortSignal));
      await userEvent.click(screen.getByRole("button", { name: /Back to approvals/ }));
    } else expect(statusApi.getProjectStatus).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Project status/ })).not.toBeInTheDocument();
  });

  it.each([
    { slot: "procurement", label: "procurement", paymentRows: ["Advance", "Final"] },
    { slot: "program_manager", label: "Project Manager", paymentRows: ["Advance"] },
    { slot: "designer", label: "designer", paymentRows: ["Mobilisation"] }
  ] as const)("shows the saved payment rows and posts the current $label slot", async ({ slot, label, paymentRows }) => {
    const decisions: unknown[] = [];
    const procurementAward: BasketAward = { ...award, version: 2,
      proposal: { ...award.proposal, requiredSlots: ["program_manager", "designer", "procurement", "finance_head"],
        milestones: [
          { id: "advance", name: "Advance", basisPoints: 2000, amountPaise: 1200000, reviewerSlots: ["program_manager", "procurement"] },
          { id: "mobilisation", name: "Mobilisation", basisPoints: 1500, amountPaise: 900000, reviewerSlots: ["designer"] },
          { id: "progress_50", name: "Progress 50%", basisPoints: 2500, amountPaise: 1500000, reviewerSlots: [] },
          { id: "progress_85", name: "Progress 85%", basisPoints: 2500, amountPaise: 1500000, reviewerSlots: ["finance_head"] },
          { id: "final", name: "Final", basisPoints: 1500, amountPaise: 900000, reviewerSlots: ["procurement"] }
        ] } };
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: "award-one", projectId: "project-one", enquiryId: "enquiry-one",
        mainBasketId: "basket-one", projectName: "Aurora Villa", basketName: "Painting", vendorName: "Sharma Interiors",
        grossPaise: 6_000_000, slot, status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: procurementAward })),
      http.post("/api/v1/work-order-approvals/award-one/decision", async ({ request }) => {
        decisions.push(await request.json());
        return HttpResponse.json({ data: procurementAward });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /></MemoryRouter>);
    const assigned = await screen.findByRole("button", { name: /Aurora Villa.*Painting.*Sharma Interiors/u });
    expect(assigned).toHaveTextContent(label);
    await user.click(assigned);
    const rows = await screen.findByRole("region", { name: "Payment rows for your approval" });
    expect(screen.getByText(`${label} decision · Proposal revision 4`)).toBeVisible();
    for (const name of ["Advance", "Mobilisation", "Progress 50%", "Progress 85%", "Final"]) {
      if (paymentRows.some((row) => row === name)) expect(within(rows).getByText(name)).toBeVisible();
      else expect(within(rows).queryByText(name)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/program manager/iu)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]).toMatchObject({ slot, decision: "approve", expectedVersion: 2, proposalRevisionId: "proposal-four" });
  });

  it("requires an explicit override reason and posts the frozen proposal revision", async () => {
    const decisions: unknown[] = [];
    let currentAward = award;
    const readBudget = vi.fn(async () => currentAward.status === "issued" ? 5000 : 0);
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: "award-one", projectId: "project-one", enquiryId: "enquiry-one",
        mainBasketId: "basket-one", projectName: "Aurora Villa", basketName: "Painting", vendorName: "Sharma Interiors",
        grossPaise: 70800, slot: "budget_override", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: currentAward })),
      http.post("/api/v1/work-order-approvals/award-one/decision", async ({ request }) => {
        decisions.push(await request.json());
        currentAward = { ...award, version: 6, status: "issued", issuedPurchaseOrderId: "order-one",
          approvals: [{ slot: "budget_override", actorId: "admin-viewer", decision: "approve",
            reason: "Verified approved budget exception.", decidedAt: "2026-10-05T00:00:00Z" }] };
        return HttpResponse.json({ data: currentAward });
      })
    );
    const user = userEvent.setup();
    const view = renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /><FinanceCacheProbe read={readBudget} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("0|0|0"));
    await user.click(await screen.findByRole("button", { name: /Aurora Villa.*Painting.*Sharma Interiors/u }));
    expect(await screen.findByRole("heading", { name: "Sharma Interiors" })).toBeVisible();
    expect(screen.getByText("Primer coat")).toBeVisible();
    expect(screen.getByRole("table", { name: "Proposed work order lines and details" })).toHaveTextContent("execution");
    expect(screen.getByRole("table", { name: "Proposed work order lines and details" })).toHaveTextContent("Aurora site");
    expect(screen.getByRole("button", { name: "Approve revision" })).toBeDisabled();
    await user.type(screen.getByLabelText("Reason for budget override"), "Verified approved budget exception.");
    const report = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
    expect(report.violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]).toMatchObject({ expectedVersion: 4, proposalRevisionId: "proposal-four",
      slot: "budget_override", decision: "approve", reason: "Verified approved budget exception." });
    expect(await screen.findByText("Your approval was recorded. The work order is issued and its payment schedule is locked.")).toBeVisible();
    expect(await screen.findByText("Approved")).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("5000|5000|5000"));
  });

  it("reuses a decision key when the first request fails", async () => {
    const requests: Array<{ idempotencyKey: string }> = [];
    const issued: BasketAward = { ...award, version: 6, status: "issued", issuedPurchaseOrderId: "order-one",
      approvals: [{ slot: "budget_override", actorId: "admin-viewer", decision: "approve",
        reason: "Verified approved budget exception.", decidedAt: "2026-10-05T00:00:00Z" }] };
    let currentAward = award;
    const readBudget = vi.fn(async () => currentAward.status === "issued" ? 5000 : 0);
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: "award-one", projectId: "project-one",
        enquiryId: "enquiry-one", mainBasketId: "basket-one", projectName: "Aurora Villa", basketName: "Painting",
        vendorName: "Sharma Interiors", grossPaise: 70800, slot: "budget_override", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: currentAward })),
      http.post("/api/v1/work-order-approvals/award-one/decision", async ({ request }) => {
        requests.push(await request.json() as { idempotencyKey: string });
        if (requests.length === 1) return HttpResponse.json({ error: { code: "TEMPORARY_ERROR", message: "Decision unavailable." } }, { status: 503 });
        currentAward = issued;
        return HttpResponse.json({ data: issued });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /><FinanceCacheProbe read={readBudget} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("0|0|0"));
    await user.click(await screen.findByRole("button", { name: /Aurora Villa.*Painting.*Sharma Interiors/u }));
    await user.type(screen.getByLabelText("Reason for budget override"), "Verified approved budget exception.");
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(await screen.findByText("Decision unavailable.")).toBeVisible();
    expect(readBudget).toHaveBeenCalledTimes(3);
    expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("0|0|0");
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.idempotencyKey).toBe(requests[0]?.idempotencyKey);
    expect(await screen.findByText("Your approval was recorded. The work order is issued and its payment schedule is locked.")).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("5000|5000|5000"));
  });

  it("refreshes a committed decision when its response is lost", async () => {
    const issued: BasketAward = { ...award, version: 6, status: "issued", issuedPurchaseOrderId: "order-one",
      approvals: [{ slot: "budget_override", actorId: "admin-viewer", decision: "approve",
        reason: "Verified approved budget exception.", decidedAt: "2026-10-05T00:00:00Z" }] };
    let currentAward = award;
    const readBudget = vi.fn(async () => currentAward.status === "issued" ? 5000 : 0);
    server.use(
      http.get("/api/v1/work-order-approvals", () => HttpResponse.json({ data: [{ awardId: "award-one", projectId: "project-one",
        enquiryId: "enquiry-one", mainBasketId: "basket-one", projectName: "Aurora Villa", basketName: "Painting",
        vendorName: "Sharma Interiors", grossPaise: 70800, slot: "budget_override", status: "pending_approvals" }] })),
      http.get("/api/v1/work-order-approvals/award-one", () => HttpResponse.json({ data: currentAward })),
      http.post("/api/v1/work-order-approvals/award-one/decision", () => {
        currentAward = issued;
        return HttpResponse.error();
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter><ProcurementBasketApprovalQueue /><FinanceCacheProbe read={readBudget} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("0|0|0"));
    await user.click(await screen.findByRole("button", { name: /Aurora Villa.*Painting.*Sharma Interiors/u }));
    await user.type(screen.getByLabelText("Reason for budget override"), "Verified approved budget exception.");
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    expect(await screen.findByText("Your approval was recorded. The work order is issued and its payment schedule is locked.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve revision" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Cached finance budgets")).toHaveTextContent("5000|5000|5000"));
  });
});
