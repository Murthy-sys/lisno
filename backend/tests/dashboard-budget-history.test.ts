import type { ClientSession } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { ProcurementPaymentTransactionModel } from "../src/models/ProcurementPaymentTransaction.js";
import { ProcurementPaymentCorrectionModel } from "../src/models/ProcurementPaymentCorrection.js";
import { ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProcurementPaymentAuthorizationModel } from "../src/models/ProcurementPaymentAuthorization.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { dashboardBudgetHistory, dashboardProjectBudgetAt } from "../src/services/dashboard-budget-history.js";
import type { FinanceEnrichment, ProjectFinanceBucketDto } from "../src/services/project-finance.service.js";
import type { VendorExpenses } from "../src/services/project-vendor-expenses.js";
import { approvedEstimateLineItemKey } from "../src/domain/estimate-line-item.js";

const at = (date: number) => new Date(Date.UTC(2026, 11, date));
const session = {} as ClientSession;
const bucket = { id: "bucket", projectId: "project", projectStatus: "active", costBudgetPaise: 8_000_000,
  recordedCostPaise: 500_000, commitmentBudget: { status: "ready", budgetUsedPaise: 9_000_000 } } as ProjectFinanceBucketDto;
const common = { projectId: "project", vendorId: "vendor", tenderAwardId: "award" };
const line = { id: "line", procurementItemId: "item", netPaise: 8_500_000, gstPaise: 0, totalPaise: 8_500_000,
  estimateId: "estimate", estimateVersion: 1, estimateReviewRoundId: "round",
  sourceLineItemKey: approvedEstimateLineItemKey({ id: "source", estimateId: "estimate", estimateVersion: 1, index: 0 }) };
const revision = { ...common, _id: "revision", orderId: "order", revision: 1, estimateId: "estimate", estimateVersion: 1,
  lines: [line], netPaise: line.netPaise, gstPaise: 0, totalPaise: line.totalPaise,
  financeRoutingResolved: true, financeNetPaise: line.netPaise, financeLineIds: ["line"] };
const order = { ...common, _id: "order", approvedRevisionId: "revision", approvedRevision: 1,
  approvedNetPaise: line.netPaise, approvedGstPaise: 0, approvedTotalPaise: line.totalPaise, approvedAt: at(2), status: "approved" };
const assignment = { ...common, orderId: "order", orderRevision: 1, lineId: "line", procurementItemId: "item",
  status: "client_approved", createdAt: at(2) };
const overhead = { _id: "expense", projectId: "project", bucketId: "bucket", status: "posted", type: "overhead",
  incurredAt: at(1), amountPaise: 500_000 };
const vendor: VendorExpenses = { amountPaise: 0, payments: [], unresolved: false, unresolvedPaidDates: [] };
const source = { orders: [order], revisions: [revision], assignments: [assignment], entries: [] };
function enrichment(changes: Partial<FinanceEnrichment["commitmentSources"]> = {}): FinanceEnrichment {
  return { vendorExpenses: vendor, commitmentSources: { ...source, ...changes }, projectNumber: null,
    procurementCostPaise: 0, employeePaymentPaise: 0, otherExpensePaise: 0, overdueTaskCount: 0 };
}

function query(rows: unknown) {
  return { select: vi.fn().mockReturnThis(), session: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(rows) } as any;
}

afterEach(() => vi.restoreAllMocks());
describe("dashboard budget history", () => {
  it("replays carried costs, issue, advance, reversal and partial coverage at UTC day boundaries", async () => {
    const payment = { ...common, orderId: "order", orderRevisionId: "revision", _id: "payment", authorizationId: "auth",
      evidenceIds: ["evidence"], amountPaise: 2_000_000, paidAt: at(3), currency: "INR",
      allocations: [{ milestoneId: "advance", amountPaise: 2_000_000 }] };
    vi.spyOn(FinanceLedgerEntryModel, "find").mockReturnValueOnce(query([overhead])).mockReturnValue(query([]));
    const transactions = vi.spyOn(ProcurementPaymentTransactionModel, "find").mockReturnValue(query([payment]));
    vi.spyOn(ProcurementPaymentCorrectionModel, "find").mockReturnValue(query([
      { orderId: "order", projectId: "project", transactionId: "payment", occurredAt: at(4) }
    ]));
    vi.spyOn(ProcurementPaymentAuthorizationModel, "find").mockReturnValue(query([{ ...common, orderId: "order",
      orderRevisionId: "revision", _id: "auth", proposalRevisionId: "proposal",
      allocations: [{ milestoneId: "advance", netPaise: 2_000_000, grossPaise: 2_000_000, withholdingPaise: 0 }] }]));
    vi.spyOn(ProjectPurchaseOrderRevisionModel, "find").mockReturnValue(query([revision]));
    vi.spyOn(ProcurementBasketAwardRevisionModel, "find").mockReturnValue(query([{ ...common, awardId: "award", _id: "proposal",
      milestones: [{ id: "advance", name: "Advance", amountPaise: line.netPaise, basisPoints: 10000 }] }]));
    vi.spyOn(ProcurementLifecycleEvidenceModel, "find").mockReturnValue(query([
      { _id: "evidence", entityId: "payment", projectId: "project", sha256: "a".repeat(64) }
    ]));
    vi.spyOn(EstimateClientReviewRoundModel, "findOne").mockReturnValue(query({
      estimateSnapshot: { lineItems: [{ id: "source", included: true, pricingMode: "sub_vendor" }] }
    }));
    const report = await dashboardBudgetHistory([bucket, { ...bucket, projectId: "unknown",
      commitmentBudget: { ...bucket.commitmentBudget, status: "needs_reconciliation" } }],
      new Map([["project", enrichment()]]), at(2), at(5), at(4), session);
    expect(report).toEqual({
      verifiedProjectCount: 1, excludedProjectCount: 1,
      opening: { date: "2026-12-01", budgetUsedPaise: 500_000, vendorPaymentsPaise: 0 },
      days: [
        { date: "2026-12-02", budgetUsedPaise: 9_000_000, vendorPaymentsPaise: 0 },
        { date: "2026-12-03", budgetUsedPaise: 9_000_000, vendorPaymentsPaise: 2_000_000 },
        { date: "2026-12-04", budgetUsedPaise: 9_000_000, vendorPaymentsPaise: 0 }
      ]
    });
    expect(transactions).toHaveBeenCalledTimes(1);
  });

  it("excludes client-paid work, counts duplicates once and releases cancelled orders", () => {
    const replay = (input: FinanceEnrichment, date: number) => dashboardProjectBudgetAt(bucket, input, new Map(), [overhead], vendor, +at(date), +at(9));
    expect(replay(enrichment({ assignments: [assignment, assignment] }), 3).budgetUsedPaise).toBe(9_000_000);
    expect(replay(enrichment({ revisions: [{ ...revision, financeNetPaise: 0, financeLineIds: [] }] }), 3).budgetUsedPaise).toBe(500_000);
    const cancelled = enrichment({ orders: [{ ...order, status: "cancelled", cancelledAt: at(3) }] });
    expect(replay(cancelled, 3).budgetUsedPaise).toBe(9_000_000);
    expect(replay(cancelled, 4).budgetUsedPaise).toBe(500_000);
  });

  it("does not reserve a ready-to-issue revision returned for changes before assignment", () => {
    const draft = { revision: 1, revisionId: "draft", decision: "approve", decidedAt: at(1) };
    const amended = enrichment({
      orders: [{ ...order, approvedRevision: 2, approvedAt: at(5),
        decisions: [draft, { ...draft, decision: "request_changes", decidedAt: at(2) }],
        receipts: [{ kind: "issue", revisionId: order.approvedRevisionId, recordedAt: at(5) }] }],
      revisions: [{ ...revision, revision: 2 }],
      assignments: [{ ...assignment, orderRevision: 2, createdAt: at(5) }]
    });
    expect(dashboardProjectBudgetAt(bucket, amended, new Map(), [overhead], vendor, +at(4), +at(9)))
      .toEqual({ budgetUsedPaise: 500_000, vendorPaymentsPaise: 0 });
  });

  it("shows a prior issued revision until superseded and leaves unproved dates blank", () => {
    const amended = enrichment({
      orders: [{ ...order, approvedRevision: 2, approvedAt: at(5),
        decisions: [{ revision: 1, revisionId: "older", decision: "approve", decidedAt: at(1) }],
        receipts: [{ kind: "issue", revisionId: "older", recordedAt: at(2) }] }],
      revisions: [{ ...revision, revision: 2 }],
      assignments: [{ ...assignment, status: "superseded" }, { ...assignment, orderRevision: 2, createdAt: at(5) }]
    });
    const old = new Map([["older", { ...revision, _id: "older", netPaise: 123, totalPaise: 123,
      lines: [{ ...line, netPaise: 123, totalPaise: 123 }], financeNetPaise: 123 }]]);
    const replay = (date: number, sources = old) => dashboardProjectBudgetAt(bucket, amended, sources, [overhead], vendor, +at(date), +at(9));
    expect(replay(2).budgetUsedPaise).toBe(500_000);
    expect(replay(3).budgetUsedPaise).toBe(500_123);
    expect(replay(3, new Map())).toEqual({ budgetUsedPaise: null, vendorPaymentsPaise: 0 });
    expect(replay(6).budgetUsedPaise).toBe(9_000_000);
    expect(dashboardProjectBudgetAt(bucket, amended, old, [], vendor, +at(6), +at(9)).budgetUsedPaise).toBeNull();
  });

  it("releases voided overhead and does not backfill missing assignment dates", () => {
    const voided = { ...overhead, status: "voided", voidedAt: at(3) };
    const snapshot = { ...bucket, recordedCostPaise: 0 };
    expect(dashboardProjectBudgetAt(snapshot, enrichment(), new Map(), [voided], vendor, +at(3), +at(9)).budgetUsedPaise).toBe(9_000_000);
    expect(dashboardProjectBudgetAt(snapshot, enrichment(), new Map(), [voided], vendor, +at(4), +at(9)).budgetUsedPaise).toBe(8_500_000);
    const unknown = enrichment({ assignments: [{ ...assignment, createdAt: null }] });
    expect(dashboardProjectBudgetAt(bucket, unknown, new Map(), [overhead], vendor, +at(4), +at(9)).budgetUsedPaise).toBeNull();
    expect(dashboardProjectBudgetAt(bucket, unknown, new Map(), [overhead], vendor, +at(9) + 1, +at(9)).budgetUsedPaise).toBe(9_000_000);
  });

  it("counts a vendor transaction matched to a ledger receipt once in each series", () => {
    const posted = { ...overhead, _id: "posted", type: "direct_spend", expenseClass: "procurement",
      purchaseOrderId: "order", paymentMilestoneId: "advance", incurredAt: at(3), amountPaise: 2_000_000 };
    const covered = { ...vendor, coveredEntryRelief: new Map([["posted", 2_000_000]]) };
    const point = dashboardProjectBudgetAt({ ...bucket, recordedCostPaise: 2_500_000 }, enrichment(),
      new Map(), [overhead, posted], covered, +at(4), +at(9));
    expect(point).toEqual({ budgetUsedPaise: 9_000_000, vendorPaymentsPaise: 2_000_000 });
  });

  it("distinguishes zero projects and no verifiable projects", async () => {
    const empty = await dashboardBudgetHistory([], new Map(), at(2), at(9), at(8), session);
    expect(empty.days).toHaveLength(7);
    expect(empty.days[0].budgetUsedPaise).toBe(0);
    const missing = await dashboardBudgetHistory([bucket], new Map(), at(2), at(9), at(8), session);
    expect(missing.days.every(day => day.budgetUsedPaise === null && day.vendorPaymentsPaise === null)).toBe(true);
  });
});
