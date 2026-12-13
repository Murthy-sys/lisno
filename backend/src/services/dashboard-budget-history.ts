import type { ClientSession } from "mongoose";
import type { DashboardBudgetHistory, DashboardBudgetPoint } from "../contracts/super-admin-dashboard.js";
import { projectFinanceCommitmentBudget } from "../domain/project-finance-commitments.js";
import { FinanceLedgerEntryModel } from "../models/FinanceLedgerEntry.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { classifyIssuedLines } from "./pmc-client-payments/source.js";
import type { FinanceEnrichment, ProjectFinanceBucketDto } from "./project-finance.service.js";
import { loadVendorExpenseProjection, type VendorExpenses } from "./project-vendor-expenses.js";

const day = 86_400_000;
type Row = Record<string, any>;
const timestamp = (value: unknown) => value instanceof Date ? value.getTime() : NaN;
const safe = (value: bigint) => value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;

interface Issue {
  id: string;
  revision: number;
  at: number;
}

// A collaborative approval can precede issue. The issue receipt takes precedence.
// Submission alone never creates a commitment.
function issuedVersions(order: Row): Issue[] {
  if (!order.approvedRevisionId) return [];
  const decisions: Row[] = order.decisions ?? [];
  const receipts: Row[] = order.receipts ?? [];
  const separatelyIssued = receipts.some(row => row.kind === "issue");
  const prior = decisions.filter((d, index) => {
    if (d.decision !== "approve" || d.revision >= order.approvedRevision) return false;
    // A collaborative order may be sent back from ready_to_issue before
    // any assignment exists. Legacy orders issued in the approval itself.
    if (decisions.slice(index + 1).some(row => row.revisionId === d.revisionId && row.decision !== "approve")) return false;
    return !separatelyIssued || receipts.some(row => row.revisionId === d.revisionId &&
      (row.kind === "issue" || row.kind === "amend"));
  });
  return [...prior.map((d: Row) => {
    const receipt = order.receipts?.find((r: Row) => r.kind === "issue" && r.revisionId === d.revisionId);
    return { id: d.revisionId, revision: d.revision, at: timestamp(receipt ? receipt.recordedAt : d.decidedAt) };
  }), { id: order.approvedRevisionId, revision: order.approvedRevision, at: timestamp(order.approvedAt) }];
}

async function priorRevisions(ids: string[], projectIds: string[], session: ClientSession) {
  const result = new Map<string, Row>();
  if (!ids.length) return result;
  const rows = await ProjectPurchaseOrderRevisionModel.find({ _id: { $in: ids }, projectId: { $in: projectIds } })
    .select("projectId vendorId orderId revision estimateId estimateVersion tenderAwardId lines netPaise gstPaise totalPaise")
    .session(session).lean() as Row[];
  for (const row of rows) {
    try {
      const lines = (await classifyIssuedLines(row.projectId, row.lines, session)).filter(l => l.route === "lisno_finance");
      result.set(row._id, { ...row, financeRoutingResolved: true, financeLineIds: lines.map(l => l.orderLineId),
        financeNetPaise: lines.reduce((sum, l) => sum + l.netPaise, 0) });
    } catch (error) {
      // A missing historical source leaves a gap only during its effective interval.
      if (!(error instanceof Error) || error.name !== "Error") throw error;
    }
  }
  return result;
}

function commitmentsBefore(source: FinanceEnrichment["commitmentSources"], prior: Map<string, Row>, end: number) {
  const orders: Row[] = [], assignments: Row[] = [], revisions: Row[] = [];
  for (const order of source.orders) {
    const versions = issuedVersions(order);
    if (!versions.length) continue;
    const history = source.assignments.filter(row => row.orderId === order._id);
    if (versions.some((v, i) => !Number.isFinite(v.at) ||
      (i && (v.at < versions[i - 1].at || v.revision <= versions[i - 1].revision)))) return null;
    const active = versions.filter(v => v.at < end).at(-1);
    if (history.some(row => row.orderRevision < order.approvedRevision &&
      !versions.some(v => v.revision === row.orderRevision)) && active?.id !== order.approvedRevisionId) return null;
    if (!active) continue;
    const current = active.id === order.approvedRevisionId;
    const revision = current ? source.revisions.find(row => row._id === active.id) : prior.get(active.id);
    if (!revision || revision.revision !== active.revision) return null;
    if ((order.status === "cancelled" || order.cancelledAt != null) && !Number.isFinite(timestamp(order.cancelledAt))) return null;
    const cancelled = timestamp(order.cancelledAt) < end;
    const rows = history.filter(row => row.orderRevision === active.revision);
    if (!cancelled && rows.some(row => !Number.isFinite(timestamp(row.createdAt)) ||
        (current && row.status === "superseded"))) return null;
    const effective = rows.filter(row => timestamp(row.createdAt) < end);
    if (!cancelled && rows.length && !effective.length) continue;
    // An amendment supersedes the older assignments only from its own issue date.
    assignments.push(...effective.map(row => !current && row.status === "superseded" ? { ...row, status: "ready" } : row));
    orders.push({ ...order, status: cancelled ? "cancelled" : "approved", cancelledAt: cancelled ? order.cancelledAt : null,
      ...(!current ? { approvedRevision: active.revision, approvedRevisionId: active.id, approvedNetPaise: revision.netPaise,
        approvedGstPaise: revision.gstPaise, approvedTotalPaise: revision.totalPaise } : {}) });
    revisions.push(revision);
  }
  return { orders, revisions, assignments };
}

function ledgerBefore(bucket: ProjectFinanceBucketDto, ledger: Row[], end: number) {
  const entries: Row[] = [];
  let total = 0n;
  for (const row of ledger) {
    const incurred = timestamp(row.incurredAt);
    if (row.bucketId !== bucket.id || !Number.isFinite(incurred) || !Number.isSafeInteger(row.amountPaise) || row.amountPaise < 1 ||
        !["posted", "voided"].includes(row.status) || !["direct_spend", "overhead"].includes(row.type) ||
        (row.status === "voided" && !Number.isFinite(timestamp(row.voidedAt)))) return null;
    if (incurred >= end || (row.status === "voided" && timestamp(row.voidedAt) < end)) continue;
    total += BigInt(row.amountPaise);
    if (row.type === "direct_spend" && row.expenseClass === "procurement") entries.push({ ...row, status: "posted" });
  }
  return { total, entries };
}

/** Replay dated evidence only. Never spread a present aggregate over earlier dates. */
export function dashboardProjectBudgetAt(bucket: ProjectFinanceBucketDto, enrichment: FinanceEnrichment,
  prior: Map<string, Row>, ledger: Row[], vendor: VendorExpenses, end: number, observedAt: number) {
  const gap = { budgetUsedPaise: null, vendorPaymentsPaise: null };
  if (vendor.unresolved) return gap;
  const expenses = ledgerBefore(bucket, ledger, end);
  const current = ledgerBefore(bucket, ledger, observedAt + 1);
  const closing = end === observedAt + 1;
  let cash = BigInt(vendor.amountPaise);
  // A receipt-backed ledger entry is already included in recorded costs.
  // Only count it in the payment series when Finance proved the match.
  if (vendor.coveredEntryRelief?.size) {
    if (!expenses) return gap;
    for (const row of expenses.entries) if (vendor.coveredEntryRelief.has(row._id)) cash += BigInt(row.amountPaise);
  }
  const vendorPaymentsPaise = safe(cash);
  if (closing) return { budgetUsedPaise: bucket.commitmentBudget.budgetUsedPaise, vendorPaymentsPaise };
  const recorded = expenses && safe(expenses.total + BigInt(vendor.amountPaise));
  const scope = commitmentsBefore(enrichment.commitmentSources, prior, end);
  if (!scope || !current || current.total + BigInt(enrichment.vendorExpenses?.amountPaise ?? 0) !== BigInt(bucket.recordedCostPaise) ||
      !expenses || recorded == null) return { budgetUsedPaise: null, vendorPaymentsPaise };
  const { budgetUsedPaise } = projectFinanceCommitmentBudget({
    ...scope, projectId: bucket.projectId, costBudgetPaise: bucket.costBudgetPaise, projectCompleted: bucket.projectStatus === "completed",
    recordedCostPaise: recorded, entries: expenses.entries, vendorPayments: vendor.payments, coveredEntryRelief: vendor.coveredEntryRelief
  });
  return { budgetUsedPaise, vendorPaymentsPaise };
}

export async function dashboardBudgetHistory(buckets: ProjectFinanceBucketDto[], enrichments: Map<string, FinanceEnrichment>,
  startAt: Date, endAt: Date, observedAt: Date, session: ClientSession): Promise<DashboardBudgetHistory> {
  const verified = buckets.filter(bucket => bucket.commitmentBudget.status === "ready" && enrichments.has(bucket.projectId));
  const ids = verified.map(bucket => bucket.projectId);
  const priorIds = ids.flatMap(id => enrichments.get(id)!.commitmentSources.orders.flatMap(order =>
    issuedVersions(order).slice(0, -1).map(v => v.id)));
  const prior = await priorRevisions(priorIds, ids, session);
  const byProject = new Map<string, Row[]>(ids.map(id => [id, []]));
  if (ids.length) {
    const ledger = await FinanceLedgerEntryModel.find({ projectId: { $in: ids } })
      .select("bucketId projectId incurredAt voidedAt amountPaise type expenseClass status purchaseOrderId paymentMilestoneId")
      .session(session).lean() as Row[];
    for (const row of ledger) byProject.get(row.projectId)!.push(row);
  }
  const replay = ids.length ? await loadVendorExpenseProjection(ids, session, true) : null;
  const points: DashboardBudgetPoint[] = [];
  for (let date = +startAt - day; date < +endAt; date += day) {
    const end = Math.min(date + day, +observedAt + 1);
    const payments = replay && await replay(end);
    let usage: bigint | null = (!ids.length && buckets.length) || date > +observedAt ? null : 0n;
    let cash: bigint | null = usage;
    for (const bucket of verified) {
      const id = bucket.projectId;
      const point = dashboardProjectBudgetAt(bucket, enrichments.get(id)!, prior, byProject.get(id)!, payments!.get(id)!, end, +observedAt);
      usage = usage === null || point.budgetUsedPaise === null ? null : usage + BigInt(point.budgetUsedPaise);
      cash = cash === null || point.vendorPaymentsPaise === null ? null : cash + BigInt(point.vendorPaymentsPaise);
    }
    points.push({ date: new Date(date).toISOString().slice(0, 10), budgetUsedPaise: usage === null ? null : safe(usage),
      vendorPaymentsPaise: cash === null ? null : safe(cash) });
  }
  return { opening: points[0], days: points.slice(1), verifiedProjectCount: ids.length, excludedProjectCount: buckets.length - ids.length };
}
