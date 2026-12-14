import { ProcurementMilestonePaymentRequestSubmissionModel, ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel } from "../src/models/ProcurementMilestonePaymentRequest.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { readVendorExpenses } from "../src/services/project-vendor-expenses.js";
import { lcDigest } from "../src/domain/procurement-lifecycle.js";
import { readPaymentSource } from "../src/services/procurement-payments/source.js";
import { readOrderPayments } from "../src/services/procurement-payments/projection.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { seedLifecycleFixture, lifecycleActor, lifecycleAt } from "./fixtures/procurement-lifecycle.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProcurementPaymentsService, readPaymentReadiness, listPaymentAlertSources } from "../src/services/procurement-payments.service.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { readPaymentCertificationSource } from "../src/services/project-manager/vendors.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementBasketInvoiceAssessmentModel, ProcurementBasketInvoiceAssessmentRevisionModel } from "../src/models/ProcurementBasketInvoiceAssessment.js";
import { ProjectPaymentCertificationModel } from "../src/models/ProjectPaymentCertification.js";
import { ProcurementLifecycleStateModel } from "../src/models/ProcurementLifecycleState.js";
import { ProcurementLifecycleCommandModel } from "../src/models/ProcurementLifecycleCommand.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProcurementPaymentAccountModel } from "../src/models/ProcurementPaymentAccount.js";
import { ProcurementPaymentAuthorizationModel } from "../src/models/ProcurementPaymentAuthorization.js";
import { ProcurementPaymentObligationModel } from "../src/models/ProcurementPaymentObligation.js";
import { ProcurementPaymentTransactionModel } from "../src/models/ProcurementPaymentTransaction.js";
import { ProcurementPaymentCorrectionModel } from "../src/models/ProcurementPaymentCorrection.js";
import { ProcurementPaymentReconciliationModel } from "../src/models/ProcurementPaymentReconciliation.js";
import { ProcurementPaymentRetentionModel } from "../src/models/ProcurementPaymentRetention.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { DesignPlanSignoffModel } from "../src/models/DesignPlanSignoff.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let key = 0;
const service = createProcurementPaymentsService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
const paymentModels = [ProcurementMilestonePaymentRequestSubmissionModel, ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel, ProcurementLifecycleCommandModel, ProcurementLifecycleEvidenceModel, ProcurementPaymentAccountModel, ProcurementPaymentAuthorizationModel, ProcurementPaymentObligationModel, ProcurementPaymentTransactionModel, ProcurementPaymentCorrectionModel, ProcurementPaymentReconciliationModel, ProcurementPaymentRetentionModel, AuditEventModel];
beforeAll(async () => { replica = await startMongoReplicaSet("procurement-payments"); for (const model of paymentModels) await model.syncIndexes(); }, 120000);
beforeEach(async () => { await replica.clear(); key = 0; });
afterAll(async () => { await replica?.stop(); });

async function fixture(suffix = "a", total = 60000, legacy = false) {
  const f = await seedLifecycleFixture(suffix);
  // This suite exercises the internal Finance route, with complete immutable issued lineage.
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems.$[].pricingMode": "sub_vendor" } });
  await EstimateModel.collection.updateOne({ _id: `${f.projectId}-estimate` }, { $set: { "lineItems.$[].pricingMode": "sub_vendor" } });
  const admin = lifecycleActor(`${f.projectId}-milestone-admin`, "super_admin");
  await UserModel.collection.insertOne({ _id: admin.id, ...admin, active: true } as any);
  const issued = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: f.revisionId });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { lines: issued!.lines.map((line: any, index: number) => ({ ...line, estimateId: `${f.projectId}-estimate`, estimateVersion: 1, estimateReviewRoundId: `${f.projectId}-review`, netPaise: (index === 2 ? total - Math.floor(total / 6) - Math.floor(total / 3) : Math.floor(total * (index + 1) / 6)), gstPaise: 0, totalPaise: (index === 2 ? total - Math.floor(total / 6) - Math.floor(total / 3) : Math.floor(total * (index + 1) / 6)) })) } });
  const awardId = `${f.orderId}-award`, proposalId = `${awardId}-proposal`, assessmentId = `${f.orderId}-assessment`, assessmentRevisionId = `${assessmentId}-revision`;
  const milestones = [{ id: "advance", name: "Advance", basisPoints: 5000, amountPaise: total / 2, reviewerSlots: ["procurement"] }, { id: "final", name: "Final", basisPoints: 5000, amountPaise: total / 2, reviewerSlots: ["procurement"] }, { id: "zero", name: "Zero milestone", basisPoints: 0, amountPaise: 0, reviewerSlots: [] }];
  await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { tenderAwardId: awardId, approvedTotalPaise: total, version: 1 } });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { tenderAwardId: awardId, totalPaise: total } });
  await ProcurementBasketAwardModel.collection.insertOne({ _id: awardId, projectId: f.projectId, status: "issued", issuedPurchaseOrderId: f.orderId, currentProposalRevisionId: proposalId } as any);
  await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: proposalId, awardId, projectId: f.projectId, vendorId: f.vendorId, milestones } as any);
  await ProcurementBasketInvoiceAssessmentModel.collection.insertOne({ _id: assessmentId, projectId: f.projectId, orderId: f.orderId, currentRevisionId: assessmentRevisionId } as any);
  await ProcurementBasketInvoiceAssessmentRevisionModel.collection.insertOne({ _id: assessmentRevisionId, assessmentId, projectId: f.projectId, orderId: f.orderId, awardId, invoiceTotalPaise: total, tdsPaise: total / 10, netPayablePaise: total * 9 / 10 } as any);
  await ProcurementLifecycleStateModel.collection.insertOne({ _id: `${f.projectId}-state`, projectId: f.projectId, version: 1, activatedAt: new Date(lifecycleAt.getTime() + (legacy ? 1000 : -1000)), policy: { timezone: "Asia/Kolkata", reviewIntervalDays: 7, inspectionCount: 2 }, adoption: legacy ? "existing" : "new" } as any);
  for (const milestone of milestones.filter(row => row.amountPaise)) {
    const source = await lcTransaction(session => readPaymentCertificationSource(f.projectId, f.orderId, milestone.id, session));
    await ProjectPaymentCertificationModel.collection.insertOne({ _id: `${f.orderId}-cert-${milestone.id}`, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, proposalRevisionId: proposalId, milestoneId: milestone.id, amountPaise: milestone.amountPaise, sourceToken: source.token, status: "certified" } as any);
  }
  return { ...f, admin, total, assessmentRevisionId, assessmentId, proposalId, milestones };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function order(f: Fixture, actor = f.finance) { return (await service.list(actor, f.projectId)).items[0]!; }
async function command(f: Fixture, input: Record<string, unknown>, actor = f.finance) {
  const current = await order(f, actor);
  const result = await service.command(actor, f.projectId, { orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: `payment-command-${++key}`, ...input });
  if (input.action === "authorize") await seedApprovedRequests(f, result);
  return result;
}
/** Approved snapshots isolate the ledger regressions; the request suite tests submission and decisions. */
async function seedApprovedRequests(f: Fixture, current: Awaited<ReturnType<typeof order>>) {
  for (const milestone of current.milestones.filter(row => (row.authorizedNetPaise ?? 0) > 0)) {
    const requestId = `${f.orderId}-approved-${milestone.id}`;
    const revisionId = `${requestId}-revision-${++key}`;
    const previous = await ProcurementMilestonePaymentRequestModel.findById(requestId).lean();
    await ProcurementMilestonePaymentRequestRevisionModel.create({ _id: revisionId, requestId, projectId: f.projectId, orderId: f.orderId,
      orderRevisionId: f.revisionId, vendorId: f.vendorId, sourceDigest: current.sourceDigest, milestoneId: milestone.id,
      milestoneName: milestone.name, orderNumber: current.orderNumber, vendorName: current.vendorName, basisPoints: milestone.basisPoints,
      grossPaise: milestone.contractGrossPaise, amountPaise: milestone.authorizedNetPaise, dueDate: milestone.dueDate!,
      reason: "Approved fixture milestone cash ceiling", createdById: f.buyer.id, createdAt: lifecycleAt });
    await ProcurementMilestonePaymentRequestSubmissionModel.create({ _id: `${revisionId}-submission`, requestId, revisionId, projectId: f.projectId,
      authorizationId: current.authorizationId, authorizedNetPaise: milestone.authorizedNetPaise,
      paymentVersion: current.version, actorId: f.buyer.id, at: lifecycleAt });
    await ProcurementMilestonePaymentRequestDecisionModel.create({ _id: `${revisionId}-decision`, requestId, revisionId, projectId: f.projectId,
      decision: "approve", reason: "Reviewed fixture milestone payment", actorId: f.admin.id, at: lifecycleAt });
    if (previous) await ProcurementMilestonePaymentRequestModel.updateOne({ _id: requestId }, { $set: { currentRevisionId: revisionId, approvalStatus: "approved" }, $inc: { version: 1 } });
    else await ProcurementMilestonePaymentRequestModel.create({ _id: requestId, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId,
      vendorId: f.vendorId, milestoneId: milestone.id, currentRevisionId: revisionId, approvalStatus: "approved", active: true, version: 1,
      createdById: f.buyer.id, createdAt: lifecycleAt });
  }
}
async function ready(f: Fixture) {
  await command(f, { action: "confirm_dates", dates: ["advance", "final"].map(milestoneId => ({ milestoneId, dueDate: "2026-11-26" })), reason: "Confirmed vendor terms" });
  return command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(row => ({ milestoneId: row.id, grossPaise: row.amountPaise, withholdingPaise: row.amountPaise / 10, netPaise: row.amountPaise * 9 / 10 })), reason: "Finance assessed invoice allocation" });
}
async function recordInput(f: Fixture, id: string, amountPaise: number, milestoneId = "advance", extra: Record<string, unknown> = {}) {
  const evidenceId = `${id}-evidence`;
  await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: evidenceId, projectId: f.projectId, entityId: id, purpose: "payment", uploaderId: f.buyer.id, referenceEpoch: 0 } as any);
  const request = await ProcurementMilestonePaymentRequestModel.findById(`${f.orderId}-approved-${milestoneId}`).lean();
  return { ...(request ? { procurementMilestoneRequestId: String(request._id), procurementMilestoneRequestRevisionId: request.currentRevisionId } : {}), action: "record", transactionId: id, amountPaise, allocations: [{ milestoneId, amountPaise }], paidAt: lifecycleAt.toISOString(), method: "bank_transfer", reference: `Bank ${id}`, evidenceIds: [evidenceId], ...extra };
}

describe("procurement external payment integrity", () => {
  it("projects immutable saved shares and gross across unequal schedules with a commercial-only direct-payment digest", async () => {
    const a = await fixture("saved-shares-a", 37_170_000), b = await fixture("saved-shares-b", 10_020);
    const schedules = [
      { f: a, values: [["advance", 2000, 7_434_000], ["mobilisation", 1500, 5_575_500], ["progress_50", 2500, 9_292_500], ["progress_85", 2500, 9_292_500], ["final", 1500, 5_575_500]] as const },
      { f: b, values: [["advance", 3333, 3339], ["final", 6667, 6681]] as const }
    ];
    for (const { f, values } of schedules) {
      const milestones = values.map(([id, basisPoints, amountPaise]) => ({ id, name: id, basisPoints, amountPaise, reviewerSlots: ["procurement"] }));
      await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: f.proposalId }, { $set: { milestones } });
      const projected = await order(f);
      expect(projected.milestones.map(row => [row.id, row.basisPoints, row.contractGrossPaise])).toEqual(values);
      expect(projected.milestones.reduce((sum, row) => sum + row.contractGrossPaise, 0)).toBe(f.total);
      expect(projected.milestones.every(row => row.remainingPaise === null)).toBe(true);
      const source = await lcTransaction(session => readPaymentSource(f.projectId, f.orderId, session));
      const commercialMilestones = source.milestones.map(row => ({ id: row.id, name: row.name, amountPaise: row.amountPaise }));
      const commercialDigest = lcDigest({ projectId: f.projectId, orderId: f.orderId, orderRevisionId: source.order.approvedRevisionId,
        status: source.order.status, cancelledAt: source.order.cancelledAt, vendorId: source.order.vendorId, proposalRevisionId: source.proposal?._id,
        milestones: commercialMilestones, assessment: source.assessment ? { id: source.assessment._id, gross: source.assessment.invoiceTotalPaise,
          withholding: source.assessment.tdsPaise, net: source.assessment.netPayablePaise } : null, blockers: source.blockers });
      expect(projected.sourceDigest).toBe(commercialDigest);
      await ProjectPaymentCertificationModel.collection.updateMany({ orderId: f.orderId }, { $set: { status: "rejected", sourceToken: "changed-reviewer-token" } });
      await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: f.proposalId }, { $set: { "milestones.0.reviewerSlots": ["designer", "finance_head"] } });
      expect((await order(f)).sourceDigest).toBe(projected.sourceDigest);
      expect((await order(f)).milestones.map(row => row.contractGrossPaise)).toEqual(values.map(row => row[2]));
    }
    expect((await order(a)).milestones[0]?.basisPoints).toBe(2000);
    expect((await order(b)).milestones[0]?.basisPoints).toBe(3333);
  });

  it("does not invent historical shares or expose unissued awards as payable schedules", async () => {
    const f = await fixture("historical-shares");
    await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: f.proposalId }, { $unset: { "milestones.0.basisPoints": "" },
      $set: { "milestones.1.basisPoints": 10001 } });
    expect((await order(f)).milestones.map(row => row.basisPoints)).toEqual([null, null, 0]);
    await ProcurementBasketAwardModel.collection.updateOne({ _id: `${f.orderId}-award` }, { $set: { status: "ready_to_issue" } });
    const unavailable = await order(f);
    expect(unavailable.sourceAvailable).toBe(false);
    expect(unavailable.milestones).toEqual([]);
    expect(unavailable.blockers).toContainEqual(expect.objectContaining({ code: "PAYMENT_SOURCE_UNAVAILABLE" }));
    await expect(command(f, { action: "authorize", basis: "advance", assessmentRevisionId: null,
      allocations: [{ milestoneId: "advance", grossPaise: 1000, withholdingPaise: 0, netPaise: 1000 }], reason: "Unissued award cannot pay" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("retains payment history, overdue alerts and exact replay while blocking unsigned payment changes", async () => {
    const f = await fixture("unsigned-payments"); await ready(f); const current = await order(f);
    const payload = { ...await recordInput(f, "payment-before-signoff-gate", 10000), orderId: f.orderId,
      expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: "payment-before-signoff-key" };
    const paid = await service.command(f.finance, f.projectId, payload);
    const history = await service.history(f.finance, f.projectId);
    await DesignPlanSignoffModel.deleteMany({ projectId: f.projectId });
    const page = await service.list(f.finance, f.projectId, { status: "overdue" });
    expect(page.designSignoff).toMatchObject({ procurementAllowed: false, state: "awaiting_client_signoff" });
    expect(page.items[0]).toMatchObject({ paidPaise: 10000, allowedActions: [] });
    expect(await service.history(f.finance, f.projectId)).toEqual(history);
    expect(await service.command(f.finance, f.projectId, payload)).toEqual(paid);
    await expect(command(f, { action: "reverse", transactionId: "payment-before-signoff-gate", reason: "Correction while unsigned" }))
      .rejects.toMatchObject({ code: "CLIENT_DESIGN_SIGNOFF_REQUIRED" });
    expect(await ProcurementPaymentTransactionModel.countDocuments({ projectId: f.projectId })).toBe(1);
  });
  it("separates gross, withholding and net across unequal projects; reads do not initialize money", async () => {
    const a = await fixture("a", 60000), b = await fixture("b", 140000);
    await FinanceLedgerEntryModel.collection.insertMany([{ _id: "cost-a", projectId: a.projectId, bucketId: "bucket-a", amountPaise: 31000 }, { _id: "cost-b", projectId: b.projectId, bucketId: "bucket-b", amountPaise: 73000 }] as any);
    await ProjectFinanceBucketModel.collection.insertMany([{ _id: "bucket-a", projectId: a.projectId, directSpendPaise: 31000 }, { _id: "bucket-b", projectId: b.projectId, directSpendPaise: 73000 }] as any);
    const ledgerBefore = await FinanceLedgerEntryModel.collection.find({}).sort({ _id: 1 }).toArray();
    const bucketsBefore = await ProjectFinanceBucketModel.collection.find({}).sort({ _id: 1 }).toArray();
    const before = await order(a); expect(before.paidPaise).toBe(0); expect(before.remainingPaise).toBeNull();
    expect(await ProcurementPaymentAccountModel.countDocuments()).toBe(0);
    await expect(service.list(b.buyer, a.projectId)).rejects.toMatchObject({ status: 404 });
    const aReady = await ready(a), bReady = await ready(b);
    expect([aReady.contractGrossPaise, aReady.withholdingPaise, aReady.authorizedNetPaise]).toEqual([60000, 6000, 54000]);
    expect(bReady.authorizedNetPaise).toBe(126000);
    expect((await service.list(a.finance, a.projectId, { status: "overdue", limit: 1 })).total).toBe(1);
    expect((await service.list(a.finance, a.projectId, { status: "paid" })).total).toBe(0); expect(aReady.milestones[2]?.timing).toBe("no_payment_required");
    const partial = await command(a, await recordInput(a, "partial-a", 17000));
    const expenses = await readVendorExpenses([a.projectId, b.projectId]);
    expect(expenses.get(a.projectId)).toMatchObject({ amountPaise: 17000, unresolved: false,
      payments: [{ transactionId: "partial-a", amountPaise: 17000 }] });
    expect(expenses.get(b.projectId)).toMatchObject({ amountPaise: 0, payments: [] });
    expect(await FinanceLedgerEntryModel.collection.find({}).sort({ _id: 1 }).toArray()).toEqual(ledgerBefore);
    expect(await ProjectFinanceBucketModel.collection.find({}).sort({ _id: 1 }).toArray()).toEqual(bucketsBefore);
    expect(partial.remainingPaise).toBe(37000); expect((await order(b)).paidPaise).toBe(0);
    expect(await lcTransaction(s => readPaymentReadiness(a.projectId, s, lifecycleAt))).toMatchObject({ ready: false });
  });

  it("replays authorized identical commands, rejects stale writes and concurrent overspend, and preserves reversal history", async () => {
    const f = await fixture(); await ready(f); const current = await order(f);
    const payload = { ...await recordInput(f, "payment-one", 27000), orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: "payment-original-key" };
    const first = await service.command(f.finance, f.projectId, payload);
    expect(await service.command(f.finance, f.projectId, payload)).toEqual(first);
    await expect(service.command(f.finance, f.projectId, { ...payload, amountPaise: 26000 })).rejects.toMatchObject({ status: 409 });
    await command(f, { action: "reverse", transactionId: "payment-one", reason: "Bank amount was entered incorrectly" });
    expect((await order(f)).paidPaise).toBe(0);
    await command(f, await recordInput(f, "payment-replacement", 17000, "advance", { reference: "Bank payment-one", replacesTransactionId: "payment-one" }));
    const state = await order(f); const common = { orderId: f.orderId, expectedVersion: state.version, sourceDigest: state.sourceDigest };
    const attempts = await Promise.allSettled(["race-one", "race-two"].map(async id => service.command(f.finance, f.projectId, { ...common, ...await recordInput(f, id, 10000), idempotencyKey: `concurrent-${id}` })));
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((await order(f)).milestones[0]?.remainingPaise).toBe(0);
    const expenses = (await readVendorExpenses([f.projectId])).get(f.projectId)!;
    expect(expenses.amountPaise).toBe(27000);
    expect(expenses.payments).toHaveLength(2);
    expect(expenses.payments.map(payment => payment.transactionId)).not.toContain("payment-one");
    const history = await service.history(f.finance, f.projectId, { limit: 2, offset: 1 });
    expect(history.total).toBe(4); expect(history.items).toHaveLength(2);
    expect(await ProcurementPaymentTransactionModel.findById("payment-one").lean()).toMatchObject({ amountPaise: 27000 });
    await ProjectWorkflowTaskModel.updateOne({ _id: `${f.projectId}-finance` }, { $set: { assigneeUserId: "replacement-person" } });
    await expect(service.command(f.finance, f.projectId, payload)).rejects.toMatchObject({ status: 404 });
  });

  it("ignores non-PMC certification while enforcing current assessment, original dates and scoped receipt evidence", async () => {
    const f = await fixture(); await ready(f);
    await command(f, { action: "propose_dates", dates: [{ milestoneId: "advance", dueDate: "2026-12-20" }], reason: "Vendor requested a later date" }, f.buyer);
    expect((await order(f)).milestones[0]).toMatchObject({ dueDate: "2026-11-26", originalDueDate: "2026-11-26", proposedDueDate: "2026-12-20", timing: "overdue" });
    const input = await recordInput(f, "evidence-parent", 1000);
    await expect(command(f, { ...input, transactionId: "wrong-parent" })).rejects.toMatchObject({ status: 409 });
    await ProjectPaymentCertificationModel.collection.updateOne({ _id: `${f.orderId}-cert-advance` }, { $set: { status: "rejected" } });
    expect((await order(f)).milestones[0]).toMatchObject({ readiness: "ready", certificationStatus: "not_required" });
    await ProjectPaymentCertificationModel.collection.updateOne({ _id: `${f.orderId}-cert-advance` }, { $set: { status: "certified" } });
    await ProcurementBasketInvoiceAssessmentModel.collection.updateOne({ _id: f.assessmentId }, { $set: { currentRevisionId: "missing-revision" } });
    await expect(command(f, input)).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementPaymentTransactionModel.countDocuments()).toBe(0);
  });

  it("keeps adopted-project balances unknown until evidenced opening reconciliation and blocks pending corrections", async () => {
    const f = await fixture("legacy", 60000, true); await ready(f);
    expect((await order(f)).paidPaise).toBeNull();
    const input = await recordInput(f, "legacy-new-payment", 5000);
    await expect(command(f, input)).rejects.toMatchObject({ status: 409 });
    await expect(command(f, { action: "reconcile", reconciliationId: "opening-record", openingBalances: [{ milestoneId: "advance", amountPaise: 12000 }], evidenceIds: [], reason: "Verified historical transfer" })).rejects.toMatchObject({ status: 409 });
    await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "opening-proof", projectId: f.projectId, entityId: "opening-record", purpose: "payment" } as any);
    const reconciled = await command(f, { action: "reconcile", reconciliationId: "opening-record", openingBalances: [{ milestoneId: "advance", amountPaise: 12000 }], evidenceIds: ["opening-proof"], reason: "Verified historical transfer" });
    expect(reconciled.paidPaise).toBe(12000); await command(f, input);
    await command(f, { action: "request_correction", transactionId: "legacy-new-payment", reason: "Review the bank transfer amount" }, f.buyer);
    const alerts = await lcTransaction(s => listPaymentAlertSources(f.projectId, s, lifecycleAt)); expect(alerts.some(row => row.kind === "payment_correction")).toBe(true);
    const history = await service.history(f.finance, f.projectId); expect(history.items.some(row => row.kind === "opening_reconciliation" && row.amountPaise === 12000)).toBe(true);
    await expect(command(f, { action: "reconcile", reconciliationId: "overwrite-opening", openingBalances: [], evidenceIds: [], reason: "Try to erase history" })).rejects.toMatchObject({ status: 409 });
  });

  it("requires separate Finance retention approval and Admin acknowledgement, then permits settlement after signoff", async () => {
    const f = await fixture(); await ready(f);
    await command(f, await recordInput(f, "advance-full", 27000));
    const retained = await command(f, { action: "approve_retention", milestoneId: "final", amountPaise: 27000, dueDate: "2026-12-20", ownerId: f.finance.id, reason: "Warranty retention agreed with vendor" });
    expect((await lcTransaction(s => readPaymentReadiness(f.projectId, s, lifecycleAt))).ready).toBe(false);
    const admin: PublicUser = lifecycleActor("payment-admin", "super_admin"); await UserModel.collection.insertOne({ _id: admin.id, ...admin, active: true } as any);
    const ack = { action: "acknowledge_retention", retentionId: retained.milestones[1]!.retention!.id, reason: "Reviewed future retained liability" };
    await expect(command(f, ack)).rejects.toMatchObject({ status: 404 }); await command(f, ack, admin);
    expect((await lcTransaction(s => readPaymentReadiness(f.projectId, s, lifecycleAt))).ready).toBe(true);
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed", completionDecisionId: "immutable-signoff" } });
    const paid = await command(f, await recordInput(f, "retention-settled", 27000, "final")); expect(paid.remainingPaise).toBe(0);
    await command(f, { action: "reverse", transactionId: "advance-full", reason: "Correct a pre-closeout bank reference" });
    expect((await lcTransaction(s => readPaymentReadiness(f.projectId, s, lifecycleAt))).ready).toBe(false);
    await command(f, await recordInput(f, "post-closeout-correction", 27000, "advance", { reference: "Corrected advance bank reference", replacesTransactionId: "advance-full" }));
    expect((await ProjectModel.findById(f.projectId).lean())?.completionDecisionId).toBe("immutable-signoff");
  });
  it("reconciles advance cash into invoice allocations without counting it twice and rejects assessment reductions below payments", async () => {
    const f = await fixture();
    const pointer = await ProcurementBasketInvoiceAssessmentModel.collection.findOne({ _id: f.assessmentId });
    await ProcurementBasketInvoiceAssessmentModel.collection.deleteOne({ _id: f.assessmentId });
    await command(f, { action: "confirm_dates", dates: ["advance", "final"].map(milestoneId => ({ milestoneId, dueDate: "2026-11-27" })), reason: "Confirmed payment schedule" });
    await command(f, { action: "authorize", basis: "advance", assessmentRevisionId: null, allocations: [{ milestoneId: "advance", grossPaise: 20000, withholdingPaise: 0, netPaise: 20000 }], reason: "Finance approved pre-invoice advance" });
    await command(f, await recordInput(f, "pre-invoice", 19000));
    await ProcurementBasketInvoiceAssessmentModel.collection.insertOne(pointer!);
    expect((await order(f)).paidPaise).toBe(19000); expect((await order(f)).remainingPaise).toBeNull();
    const assessed = await ready(f); expect(assessed.paidPaise).toBe(19000); expect(assessed.remainingPaise).toBe(35000);
    const input = await recordInput(f, "multi-milestone", 10000, "advance", { allocations: [{ milestoneId: "advance", amountPaise: 8000 }, { milestoneId: "final", amountPaise: 2000 }] });
    await expect(command(f, input)).rejects.toMatchObject({ status: 409 });
    await command(f, await recordInput(f, "advance-invoice-remainder", 8000));
    const paid = await command(f, await recordInput(f, "final-invoice-part", 2000, "final"));
    expect(paid.paidPaise).toBe(29000); expect(paid.milestones[0]?.remainingPaise).toBe(0);
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.updateOne({ _id: f.assessmentRevisionId }, { $set: { invoiceTotalPaise: 20000, tdsPaise: 2000, netPayablePaise: 18000 } });
    await expect(command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: [{ milestoneId: "advance", grossPaise: 10000, withholdingPaise: 1000, netPaise: 9000 }, { milestoneId: "final", grossPaise: 10000, withholdingPaise: 1000, netPaise: 9000 }, { milestoneId: "zero", grossPaise: 0, withholdingPaise: 0, netPaise: 0 }], reason: "Reconcile revised invoice" })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementPaymentTransactionModel.countDocuments()).toBe(3);
  });

  it("rejects duplicate external references, inactive actors, and issued-order scope changes", async () => {
    const f = await fixture(); await ready(f);
    await command(f, await recordInput(f, "unique-reference", 1000));
    await expect(command(f, await recordInput(f, "duplicate-reference", 1000, "advance", { reference: "  bank   UNIQUE-reference  " }))).rejects.toMatchObject({ status: 409 });
    await UserModel.updateOne({ _id: f.buyer.id }, { $set: { active: false } });
    await expect(service.list(f.buyer, f.projectId)).rejects.toMatchObject({ status: 404 });
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { cancelledAt: lifecycleAt } });
    const changed = await order(f); expect(changed.paidPaise).toBe(1000); expect(changed.sourceAvailable).toBe(false);
    await expect(command(f, await recordInput(f, "cancelled-order", 1000))).rejects.toMatchObject({ status: 409 });
  });

  it("consumes retention grants cumulatively before and after closeout without refilling them from ordinary reversals", async () => {
    const f = await fixture(); await ready(f);
    await command(f, await recordInput(f, "ordinary-preclose", 24300));
    await command(f, await recordInput(f, "other-milestone-paid", 27000, "final"));
    const approved = await command(f, { action: "approve_retention", milestoneId: "advance", amountPaise: 2700, dueDate: "2026-12-20", ownerId: f.finance.id, reason: "Retain the final vendor balance" });
    const retentionId = approved.milestones[0]!.retention!.id;
    const admin = lifecycleActor("retention-admin", "super_admin"); await UserModel.collection.insertOne({ _id: admin.id, ...admin, active: true } as any);
    await command(f, { action: "acknowledge_retention", retentionId, reason: "Acknowledge this exact retained grant" }, admin);
    const partial = await command(f, await recordInput(f, "retained-preclose", 1000));
    expect(partial.milestones[0]!.retention).toMatchObject({ id: retentionId, amountPaise: 2700, remainingPaise: 1700 });
    expect((await ProcurementPaymentTransactionModel.findById("retained-preclose").lean())!.allocations[0]).toMatchObject({ retentionId, retentionAmountPaise: 1000 });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed", completionDecisionId: "retention-signoff" } });
    const settled = await command(f, await recordInput(f, "retained-postclose", 1700));
    expect(settled.milestones[0]!.retention!.remainingPaise).toBe(0);
    // Finance retains correction authority; Procurement has no payable retained grant left.
    expect((await order(f, f.buyer)).allowedActions).not.toContain("record");
    await command(f, { action: "reverse", transactionId: "ordinary-preclose", reason: "Correct the original bank reference" });
    const reopened = await order(f, f.buyer);
    expect(reopened.milestones[0]).toMatchObject({ remainingPaise: 24300, retention: { remainingPaise: 0 } });
    expect(reopened.allowedActions).not.toContain("record");
    const retry = await recordInput(f, "retention-overdraw", 100);
    await expect(command(f, retry, f.buyer)).rejects.toMatchObject({ status: 409 });
    await expect(command(f, retry)).rejects.toMatchObject({ status: 409 });
    await expect(command(f, { ...retry, replacesTransactionId: "ordinary-preclose" }, f.buyer)).rejects.toMatchObject({ status: 409 });
    const corrected = await command(f, await recordInput(f, "ordinary-corrected", 24300, "advance", { replacesTransactionId: "ordinary-preclose" }));
    expect(corrected.milestones[0]!.retention!.remainingPaise).toBe(0);
    expect((await ProcurementPaymentTransactionModel.findById("ordinary-corrected").lean())!.allocations[0]).toMatchObject({ retentionId: null, retentionAmountPaise: 0 });
    await command(f, { action: "reverse", transactionId: "retained-postclose", reason: "Correct the retained transfer reference" });
    expect((await order(f, f.buyer)).milestones[0]!.retention!.remainingPaise).toBe(1700);
    const resettled = await command(f, await recordInput(f, "retained-resettled", 1700));
    expect(resettled.milestones[0]!.retention!.remainingPaise).toBe(0);
    expect((await ProjectModel.findById(f.projectId).lean())!.completionDecisionId).toBe("retention-signoff");
  });

  it("appends evidenced opening corrections with CAS and reconciles effective payments while preserving original history", async () => {
    const f = await fixture("opening-chain", 60000, true); await ready(f);
    async function reconciliation(id: string, amountPaise: number, supersedesReconciliationId?: string) {
      const evidenceId = `${id}-proof`;
      await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: evidenceId, projectId: f.projectId, entityId: id, purpose: "payment" } as any);
      return { action: "reconcile", reconciliationId: id, openingBalances: [{ milestoneId: "advance", amountPaise }], evidenceIds: [evidenceId], reason: "Reconcile verified historical bank evidence", ...(supersedesReconciliationId ? { supersedesReconciliationId } : {}) };
    }
    const initial = await command(f, await reconciliation("opening-original", 12000));
    expect(initial.openingReconciliation).toEqual({ id: "opening-original", balances: [{ milestoneId: "advance", amountPaise: 12000 }] });
    const original = await ProcurementPaymentReconciliationModel.findById("opening-original").lean();
    await command(f, await recordInput(f, "after-opening", 5000));
    const correction = await reconciliation("opening-correction", 0, "opening-original");
    await expect(command(f, { ...correction, evidenceIds: [] })).rejects.toMatchObject({ status: 409 });
    await expect(command(f, { ...correction, supersedesReconciliationId: "another-project-opening" })).rejects.toMatchObject({ status: 409 });
    await expect(command(f, { ...correction, openingBalances: [{ milestoneId: "advance", amountPaise: 25000 }] })).rejects.toMatchObject({ status: 409 });
    const corrected = await command(f, { ...correction, openingBalances: [{ milestoneId: "advance", amountPaise: 11000 }] });
    expect(corrected.paidPaise).toBe(16000);
    expect(corrected.openingReconciliation!.id).toBe("opening-correction");
    expect(await ProcurementPaymentReconciliationModel.findById("opening-original").lean()).toEqual(original);
    const current = await order(f);
    const candidates = await Promise.all([reconciliation("opening-race-a", 9000, "opening-correction"), reconciliation("opening-race-b", 10000, "opening-correction")]);
    const results = await Promise.allSettled(candidates.map((candidate, index) => service.command(f.finance, f.projectId, { ...candidate, orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: `opening-race-key-${index}` })));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const winner = await order(f); const winnerId = winner.openingReconciliation!.id;
    expect(await ProcurementPaymentReconciliationModel.countDocuments()).toBe(3);
    await expect(command(f, await reconciliation("opening-stale", 0, "opening-original"))).rejects.toMatchObject({ status: 409 });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed", completionDecisionId: "opening-signoff" } });
    expect((await order(f)).allowedActions).toContain("reconcile");
    const afterClose = await command(f, await reconciliation("opening-after-close", 0, winnerId));
    expect(afterClose.paidPaise).toBe(5000);
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { cancelledAt: lifecycleAt } });
    const unavailableSourceCorrection = await command(f, await reconciliation("opening-after-cancel", 1000, "opening-after-close"));
    expect(unavailableSourceCorrection.paidPaise).toBe(6000);
    expect(unavailableSourceCorrection.sourceAvailable).toBe(false);
    expect(await ProcurementPaymentReconciliationModel.findById("opening-after-cancel").lean()).toMatchObject({ supersedesReconciliationId: "opening-after-close", orderRevisionId: f.revisionId, vendorId: f.vendorId });
    const history = await service.history(f.finance, f.projectId);
    expect(history.items.filter(row => row.kind === "opening_reconciliation")).toHaveLength(5);
    expect(history.items.find(row => row.id === "opening-correction")).toMatchObject({ supersedesReconciliationId: "opening-original", amountPaise: 11000 });
    expect((await ProjectModel.findById(f.projectId).lean())!.completionDecisionId).toBe("opening-signoff");
  });

  it("does not permit an initial opening reconciliation after closeout or a Procurement replacement before closeout", async () => {
    const f = await fixture(); await ready(f);
    await command(f, await recordInput(f, "preclose-for-replacement", 1000));
    await command(f, { action: "reverse", transactionId: "preclose-for-replacement", reason: "Finance requested a reference correction" });
    await expect(command(f, await recordInput(f, "procurement-replacement", 1000, "advance", { replacesTransactionId: "preclose-for-replacement" }), f.buyer)).rejects.toMatchObject({ status: 409 });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    expect((await order(f)).allowedActions).not.toContain("reconcile");
    await expect(command(f, { action: "reconcile", reconciliationId: "closed-initial", openingBalances: [], evidenceIds: [], reason: "Try to initialize closed history" })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementPaymentReconciliationModel.countDocuments()).toBe(0);
  });

});


it("routes pure PMC away from Finance actions and alerts without writing internal payments", async () => {
  const f = await fixture("client-route");
  const split = { version: 2, marginBps: 1000, vendorAmountPaise: 10000, lisnoAmountPaise: 1000, estimatedValuePaise: 11000, vendorPayablePaise: 10000, lisnoPayablePaise: 1000, totalPayablePaise: 11000, taxBasis: { subtotalPaise: 11000, gstPaise: 0 } };
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems.$[].pricingMode": "pmc", "estimateSnapshot.lineItems.$[].pmcVendorPayable": true, "estimateSnapshot.lineItems.$[].pmcPaymentSplit": split } });
  expect((await service.list(f.finance, f.projectId)).items).toEqual([]);
  expect(await lcTransaction(session => listPaymentAlertSources(f.projectId, session, lifecycleAt))).toEqual([]);
  const current = await lcTransaction(session => readOrderPayments(f.projectId, f.orderId, session, lifecycleAt));
  expect(current.milestones.map(row => row.basisPoints)).toEqual([5000, 5000, 0]);
  expect(current.milestones.map(row => row.contractGrossPaise)).toEqual([0, 0, 0]);
  await expect(service.command(f.finance, f.projectId, { orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: "forbidden-pmc-finance", action: "confirm_dates", dates: [{ milestoneId: "advance", dueDate: "2026-11-26" }], reason: "Attempt internal route" })).rejects.toMatchObject({ status: 409 });
  expect(await ProcurementPaymentAccountModel.countDocuments({ projectId: f.projectId })).toBe(0);
  expect(await ProcurementPaymentTransactionModel.countDocuments({ projectId: f.projectId })).toBe(0);
});
