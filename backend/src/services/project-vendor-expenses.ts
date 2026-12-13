import type { ClientSession } from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { allocateIssuedMilestones, pmcRoutingSnapshotSchema } from "../domain/pmc-client-payments.js";
import { normalizedPaymentReference } from "../domain/procurement-payments.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { FinanceEntryDocumentModel } from "../models/FinanceEntryDocument.js";
import { FinanceLedgerEntryModel } from "../models/FinanceLedgerEntry.js";
import { ProcurementBasketAwardRevisionModel } from "../models/ProcurementBasketTender.js";
import { ProcurementLifecycleEvidenceModel } from "../models/ProcurementLifecycleEvidence.js";
import { ProcurementPaymentAuthorizationModel } from "../models/ProcurementPaymentAuthorization.js";
import { ProcurementPaymentCorrectionModel } from "../models/ProcurementPaymentCorrection.js";
import { ProcurementPaymentTransactionModel } from "../models/ProcurementPaymentTransaction.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { classifyIssuedLines } from "./pmc-client-payments/source.js";
import { lcTransaction } from "./procurement-lifecycle/transaction.js";
import type { LifecycleRow as Row } from "./procurement-lifecycle/access.js";

export interface VendorExpensePayment {
  transactionId: string;
  orderId: string;
  orderRevisionId: string;
  paidAt: Date;
  amountPaise: number;
  commitmentReliefPaise: number;
}

export interface VendorExpenses {
  coveredEntryRelief?: Map<string, number>;
  amountPaise: number;
  payments: VendorExpensePayment[];
  unresolved: boolean;
  unresolvedPaidDates: Date[];
}

export async function vendorExpenseProjectIds(startAt: Date, endAt: Date, session: ClientSession): Promise<string[]> {
  return ProcurementPaymentTransactionModel.distinct("projectId", { paidAt: { $gte: startAt, $lt: endAt } }).session(session);
}

const index = (rows: Row[]) => new Map<string, Row>(rows.map(row => [row._id, row]));
const money = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_FINANCE_AMOUNT_PAISE;
const sameOrder = (row: Row, payment: Row) =>
  row.projectId === payment.projectId && row.orderId === payment.orderId && row.vendorId === payment.vendorId;

// Use the authorization's immutable proposal and order revision, never today's
// certification, price, schedule, or approval pointer.
async function issuedScope(revision: Row, proposal: Row, session: ClientSession) {
  if (!revision.tenderAwardId || revision.tenderAwardId !== proposal.awardId ||
    revision.projectId !== proposal.projectId || revision.vendorId !== proposal.vendorId ||
    !Array.isArray(proposal.milestones) || !Array.isArray(revision.lines)) return null;
  try {
    const lines = await classifyIssuedLines(revision.projectId, revision.lines, session);
    const finance = lines.filter(line => line.route === "lisno_finance");
    const expected = allocateIssuedMilestones(lines, proposal.milestones);
    if (revision.totalPaise !== lines.reduce((sum, line) => sum + line.totalPaise, 0)) return null;
    if (revision.pmcPaymentRouting || finance.length > 0 && finance.length !== lines.length) {
      const saved = pmcRoutingSnapshotSchema.safeParse(revision.pmcPaymentRouting);
      if (!saved.success || !isDeepStrictEqual(saved.data, expected)) return null;
    }
    return {
      gross: finance.reduce((sum, line) => sum + line.totalPaise, 0),
      net: finance.reduce((sum, line) => sum + line.netPaise, 0),
      limits: new Map(expected.milestones.map(m => [m.id, m.financeAmountPaise])),
      keys: new Set(finance.map(line => line.sourceLineItemKey))
    };
  } catch (error) {
    // Approved-source validation errors are local to this revision. Storage
    // failures must propagate so the caller cannot publish a partial snapshot.
    if (error instanceof Error && ["Error", "RangeError", "ZodError"].includes(error.name)) return null;
    throw error;
  }
}

type Scope = NonNullable<Awaited<ReturnType<typeof issuedScope>>>;

function validAllocations(payment: Row, auth: Row, scope: Scope, paid: Map<string, number>) {
  if (!Array.isArray(auth.allocations) || !Array.isArray(payment.allocations) ||
    !money(payment.amountPaise) || !payment.amountPaise || payment.currency !== "INR") return false;
  const limits = new Map<string, number>();
  for (const part of auth.allocations) {
    const ceiling = scope.limits.get(part.milestoneId);
    if (ceiling === undefined || limits.has(part.milestoneId) || !money(part.netPaise) ||
      !money(part.withholdingPaise) || part.grossPaise !== part.netPaise + part.withholdingPaise ||
      part.grossPaise > ceiling) return false;
    limits.set(part.milestoneId, part.netPaise);
  }
  const milestones = new Set<string>();
  let total = 0;
  for (const part of payment.allocations) {
    const key = part.milestoneId;
    if (!money(part.amountPaise) || !part.amountPaise || milestones.has(key)) return false;
    const cumulative = (paid.get(key) ?? 0) + part.amountPaise;
    if (cumulative > (limits.get(key) ?? 0)) return false;
    milestones.add(key);
    paid.set(key, cumulative);
    total += part.amountPaise;
  }
  return total === payment.amountPaise;
}

// A milestone can have several installments. Require the issued order,
// milestone, immutable receipt bytes, reference and amount together.
function matchesReceipt(payment: Row, entry: Row, hashes: Set<string>, receipts: Map<string, string>) {
  const receipt = receipts.get(entry._id);
  return payment.allocations.length === 1 && entry.purchaseOrderId === payment.orderId &&
    entry.paymentMilestoneId === payment.allocations[0].milestoneId && entry.amountPaise === payment.amountPaise &&
    receipt && hashes.has(receipt) && typeof entry.reference === "string" && payment.normalizedReference &&
    normalizedPaymentReference(entry.reference) === payment.normalizedReference;
}

function overlaps(payment: Row, entry: Row, scope: Scope) {
  if (!entry.purchaseOrderId) return !entry.sourceLineItemKey || scope.keys.has(entry.sourceLineItemKey);
  return entry.purchaseOrderId === payment.orderId && (!entry.paymentMilestoneId ||
    payment.allocations.some((part: Row) => part.milestoneId === entry.paymentMilestoneId));
}

/** Incremental direct spend only. Never post to, or mutate, the underlying ledger. */
export async function readVendorExpenses(projectIds: string[], session?: ClientSession): Promise<Map<string, VendorExpenses>> {
  if (!projectIds.length) return new Map();
  if (!session) return lcTransaction(s => readVendorExpenses(projectIds, s));
  const project = await loadVendorExpenseProjection(projectIds, session, false);
  return project();
}

// The chart replays the same authorization, receipt matching and GST rounding
// as Finance. Load immutable evidence once per snapshot, never once per day.
export async function loadVendorExpenseProjection(projectIds: string[], session: ClientSession, history: boolean) {
  const empty = () => new Map<string, VendorExpenses>(projectIds.map(id => [id, {
    payments: [], amountPaise: 0, unresolved: false, unresolvedPaidDates: []
  }]));
  const filter = { projectId: { $in: projectIds } };
  const transactions = await ProcurementPaymentTransactionModel.find(filter)
    .select("-reference -note").sort({ recordedAt: 1, _id: 1 }).session(session).lean() as Row[];
  if (!transactions.length) return async () => empty();
  const byId = index(transactions);
  const reversals = await ProcurementPaymentCorrectionModel.find({ ...filter, kind: "reversal" })
    .select("transactionId orderId projectId occurredAt").session(session).lean() as Row[];
  const reversedBefore = (end: number) => new Set(reversals.filter(row => {
    const original = byId.get(row.transactionId);
    return original && original.projectId === row.projectId && original.orderId === row.orderId &&
      (!history || row.occurredAt < end);
  }).map(row => row.transactionId));
  const reversed = reversedBefore(Infinity);
  const candidates = history ? transactions : transactions.filter(row => !reversed.has(row._id));
  const ledger = await FinanceLedgerEntryModel.find({
    ...filter, ...(history ? {} : { status: "posted" }), type: "direct_spend", expenseClass: "procurement"
  }).select("projectId sourceLineItemKey purchaseOrderId paymentMilestoneId amountPaise reference incurredAt status voidedAt").session(session).lean() as Row[];
  if (!candidates.length && !ledger.length) return async () => empty();
  const auths = index(await ProcurementPaymentAuthorizationModel.find({
    ...filter, _id: { $in: candidates.map(p => p.authorizationId) }
  }).select("projectId orderId vendorId orderRevisionId proposalRevisionId allocations").session(session).lean());
  const revisions = index(await ProjectPurchaseOrderRevisionModel.find({
    ...filter, _id: { $in: candidates.map(p => p.orderRevisionId) }
  }).select("projectId orderId vendorId tenderAwardId totalPaise lines pmcPaymentRouting").session(session).lean());
  const proposals = index(await ProcurementBasketAwardRevisionModel.find({
    ...filter, _id: { $in: [...auths.values()].map(a => a.proposalRevisionId) }
  }).select("projectId vendorId awardId milestones").session(session).lean());
  const evidence = index(await ProcurementLifecycleEvidenceModel.find({
    ...filter, purpose: "payment", entityId: { $in: candidates.map(p => p._id) }
  }).select("projectId entityId +sha256").session(session).lean());
  const entries = index(ledger);
  const receipts = new Map<string, string>();
  if (ledger.length) {
    const documents = await FinanceEntryDocumentModel.find({ ...filter, entryId: { $in: [...entries.keys()] } })
      .select("projectId entryId +sha256").session(session).lean();
    for (const doc of documents) {
      if (entries.get(doc.entryId)?.projectId === doc.projectId) receipts.set(doc.entryId, doc.sha256);
    }
  }

  const scopes = new Map<string, Scope | null>();
  return async (end = Infinity) => {
    const result = empty();
    const reversed = reversedBefore(end);
    const payments = candidates.filter(row => !reversed.has(row._id) &&
      (!history || !(row.paidAt instanceof Date) || !Number.isFinite(+row.paidAt) || +row.paidAt < end));
    const projectLedger = new Map<string, Row[]>();
    for (const entry of ledger) {
      if (history && (entry.incurredAt >= end || (entry.status === "voided" && entry.voidedAt < end))) continue;
      const group = projectLedger.get(entry.projectId) ?? [];
      group.push(entry);
      projectLedger.set(entry.projectId, group);
    }
    if (history) {
      for (const reversal of reversals) {
        const original = byId.get(reversal.transactionId);
        if (!original || original.orderId !== reversal.orderId || original.projectId !== reversal.projectId ||
            !(reversal.occurredAt instanceof Date) || !Number.isFinite(+reversal.occurredAt) ||
            !(original.paidAt instanceof Date) || !Number.isFinite(+original.paidAt) || reversal.occurredAt < original.paidAt) {
          result.get(reversal.projectId)!.unresolved = true;
        }
      }
    }
    return reconcile({ result, reversed, payments, projectLedger, byId, scopes, auths, revisions, proposals, evidence, receipts, session });
  };
}

async function reconcile({ result, reversed, payments, projectLedger, byId, scopes, auths, revisions, proposals, evidence, receipts, session }: {
  result: Map<string, VendorExpenses>; reversed: Set<string>; payments: Row[]; projectLedger: Map<string, Row[]>;
  byId: Map<string, Row>; scopes: Map<string, Scope | null>; auths: Map<string, Row>; revisions: Map<string, Row>;
  proposals: Map<string, Row>; evidence: Map<string, Row>; receipts: Map<string, string>; session: ClientSession;
}) {
  const paidByRevision = new Map<string, Map<string, number>>();
  const eligible: Array<{ payment: Row; scope: Scope; project: VendorExpenses; unresolved: () => void }> = [];
  const matches = new Map<string, string | null>();
  for (const payment of payments) {
    const project = result.get(payment.projectId)!;
    const unresolved = () => {
      project.unresolved = true;
      if (payment.paidAt instanceof Date && Number.isFinite(payment.paidAt.getTime())) project.unresolvedPaidDates.push(payment.paidAt);
    };
    const auth = auths.get(payment.authorizationId);
    const revision = revisions.get(payment.orderRevisionId);
    const proposal = auth && proposals.get(auth.proposalRevisionId);
    if (!auth || !revision || !proposal || !sameOrder(auth, payment) || !sameOrder(revision, payment) ||
      auth.orderRevisionId !== revision._id || !payment.orderId || !payment.vendorId) {
      unresolved();
      continue;
    }
    const scopeKey = JSON.stringify([revision._id, proposal._id]);
    if (!scopes.has(scopeKey)) scopes.set(scopeKey, await issuedScope(revision, proposal, session));
    const scope = scopes.get(scopeKey);
    if (!scope) { unresolved(); continue; }
    if (scope.gross === 0) continue;
    const previous = byId.get(payment.replacesTransactionId);
    const paid = new Map(paidByRevision.get(revision._id));
    const hashes = new Set<string>();
    const evidenced = Array.isArray(payment.evidenceIds) && payment.evidenceIds.length &&
      payment.evidenceIds.every((id: string) => {
        const proof = evidence.get(id);
        if (!proof || proof.projectId !== payment.projectId || proof.entityId !== payment._id) return false;
        if (typeof proof.sha256 === "string" && /^[a-f0-9]{64}$/.test(proof.sha256)) hashes.add(proof.sha256);
        return true;
      });
    if (!evidenced || !(payment.paidAt instanceof Date) || !Number.isFinite(payment.paidAt.getTime()) ||
      (payment.replacesTransactionId && (!previous || !sameOrder(previous, payment) || !reversed.has(previous._id))) ||
      !validAllocations(payment, auth, scope, paid)) {
      unresolved();
      continue;
    }
    paidByRevision.set(revision._id, paid);
    eligible.push({ payment, scope, project, unresolved });
    for (const entry of projectLedger.get(payment.projectId) ?? []) {
      if (matchesReceipt(payment, entry, hashes, receipts)) {
        matches.set(entry._id, matches.has(entry._id) ? null : payment._id);
      }
    }
  }

  // Reversing a payment does not void a previously posted ledger receipt.
  // A surviving overlap must be reviewed, never silently erased or re-added.
  for (const id of reversed) {
    const payment = byId.get(id)!;
    for (const entry of projectLedger.get(payment.projectId) ?? []) {
      if (matches.get(entry._id) || entry.purchaseOrderId !== payment.orderId ||
        !Array.isArray(payment.allocations) || !payment.allocations.some((a: Row) => a.milestoneId === entry.paymentMilestoneId)) continue;
      const project = result.get(payment.projectId)!;
      project.unresolved = true;
      for (const date of [payment.paidAt, entry.incurredAt]) {
        if (date instanceof Date && Number.isFinite(date.getTime())) project.unresolvedPaidDates.push(date);
      }
    }
  }

  // Resolve every proven match before checking the other installments. A
  // covered payment must not suppress later cash on the same milestone.
  const grossPaid = new Map<string, bigint>();
  for (const { payment, scope, project, unresolved } of eligible) {
    const candidates = (projectLedger.get(payment.projectId) ?? []).filter(entry => {
      const match = matches.get(entry._id);
      return match ? match === payment._id : overlaps(payment, entry, scope);
    });
    const covered = candidates[0];
    if (covered && (candidates.length !== 1 || matches.get(covered._id) !== payment._id)) {
      unresolved();
      for (const entry of candidates) {
        if (entry.incurredAt instanceof Date) project.unresolvedPaidDates.push(entry.incurredAt);
      }
      continue;
    }
    if (!covered && !money(project.amountPaise + payment.amountPaise)) { unresolved(); continue; }
    // Commitments exclude GST. Calculate cumulative rounded net, then take its
    // delta so splitting a payment cannot change total relief by even a paise.
    const before = grossPaid.get(payment.orderRevisionId) ?? 0n;
    const after = before + BigInt(payment.amountPaise);
    const net = (cash: bigint) => (cash * BigInt(scope.net) + BigInt(scope.gross) / 2n) / BigInt(scope.gross);
    grossPaid.set(payment.orderRevisionId, after);
    const commitmentReliefPaise = Number(net(after) - net(before));
    if (covered) {
      // Its cash is already posted. Its net still participates in rounding
      // alongside the remaining installments on the same issued revision.
      (project.coveredEntryRelief ??= new Map()).set(covered._id, commitmentReliefPaise);
      continue;
    }
    project.amountPaise += payment.amountPaise;
    project.payments.push({
      transactionId: payment._id, orderId: payment.orderId, orderRevisionId: payment.orderRevisionId,
      paidAt: payment.paidAt, amountPaise: payment.amountPaise, commitmentReliefPaise
    });
  }
  return result;
}
