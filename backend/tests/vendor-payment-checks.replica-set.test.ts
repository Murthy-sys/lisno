import { ProcurementMilestonePaymentRequestSubmissionModel, ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel } from "../src/models/ProcurementMilestonePaymentRequest.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { readOrderPayments } from "../src/services/procurement-payments/projection.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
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
beforeAll(async () => { replica = await startMongoReplicaSet("vendor-payment-checks"); for (const model of paymentModels) await model.syncIndexes(); await VendorPaymentAcknowledgementModel.init(); }, 120000);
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

import { createVendorPaymentChecksService } from "../src/services/vendor-payment-checks.service.js";
import { VendorPaymentAcknowledgementModel } from "../src/models/VendorPaymentAcknowledgement.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { createHash } from "node:crypto";
import type { FileStorage } from "../src/storage/storage.js";
vi.mock("../src/services/vendor-readiness.service.js", () => ({ vendorActivation: vi.fn(async () => ({ lifecycleStatus: "active", effectiveStatus: "active", gates: { vendorSelfKpiComplete: true, procurementKpiComplete: true } })) }));
const bytes = Buffer.from("payment receipt");
const storage = { read: async () => bytes } as FileStorage;
const checks = createVendorPaymentChecksService({ storage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
async function paidFixture(suffix: string, amount = 10000) {
 const f = await fixture(suffix);
 const vendor = { ...lifecycleActor(`vendor-user-${suffix}`, "vendor"), vendorId: f.vendorId };
 await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
 await AiEstimatorKnowledgeVendorModel.collection.insertOne({ _id: f.vendorId, status: "active" } as any);
 await ready(f);
 const id = `paid-${suffix}`;
 await command(f, await recordInput(f, id, amount));
 await ProcurementLifecycleEvidenceModel.collection.updateOne({ _id: `${id}-evidence` }, { $set: { originalFilename: "receipt.png", mimeType: "image/png", byteSize: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), storageReference: "opaque-proof" } });
 return { ...f, vendor, id };
}

describe("vendor payment checks", () => {
 it("scopes real Finance payments and evidence, preserves financial totals and idempotent actor history", async () => {
  const a = await paidFixture("owned", 10000), b = await paidFixture("other", 17000);
  const before = await order(a);
  const page = await checks.list(a.vendor);
  expect(page.total).toBe(1);
  expect(page.summary).toEqual({ totalAmountPaise: 10000, acknowledged: 0, pending: 1 });
  expect(page.items[0]).toMatchObject({ id: a.id, amountPaise: 10000, status: "pending", canAcknowledge: true, source: "lisno" });
  expect(JSON.stringify(page)).not.toContain("opaque-proof");
  await expect(checks.file(b.vendor, a.id, `${a.id}-evidence`)).rejects.toMatchObject({ status: 404 });
  await expect(checks.acknowledge(b.vendor, a.id, { idempotencyKey: "foreign-payment-key" })).rejects.toMatchObject({ status: 404 });
  expect((await checks.file(a.vendor, a.id, `${a.id}-evidence`)).bytes).toEqual(bytes);
  const input = { idempotencyKey: "owned-payment-key" };
  const acknowledged = await checks.acknowledge(a.vendor, a.id, input);
  expect(acknowledged).toMatchObject({ status: "acknowledged", canAcknowledge: false, acknowledgedAt: lifecycleAt.toISOString() });
  expect(await checks.acknowledge(a.vendor, a.id, input)).toEqual(acknowledged);
  expect(await VendorPaymentAcknowledgementModel.countDocuments()).toBe(1);
  expect(await VendorPaymentAcknowledgementModel.findOne().lean()).toMatchObject({ actorId: a.vendor.id, vendorId: a.vendorId });
  expect(await order(a)).toEqual(before);
  expect((await checks.list(a.vendor, { status: "pending" })).total).toBe(0);
  expect((await checks.list(a.vendor, { status: "acknowledged" })).total).toBe(1);
  await command(a, { action: "reverse", transactionId: a.id, reason: "Bank transfer reversed" });
  expect(await checks.acknowledge(a.vendor, a.id, input)).toMatchObject({ status: "reversed", acknowledgedAt: lifecycleAt.toISOString(), canAcknowledge: false });
  const reversed = await checks.list(a.vendor, { status: "acknowledged" });
  expect(reversed.total).toBe(1); // Existing historical filter semantics remain unchanged.
  expect(reversed.summary).toEqual({ totalAmountPaise: 0, acknowledged: 0, pending: 0 });
 });
 it("acknowledges separate Lisno installments and a later milestone independently", async () => {
  const f = await paidFixture("installments", 10000);
  await command(f, await recordInput(f, "advance-second", 17000));
  expect((await checks.list(f.vendor)).summary).toEqual({ totalAmountPaise: 27000, acknowledged: 0, pending: 2 });
  await checks.acknowledge(f.vendor, "advance-second", { idempotencyKey: "second-installment-ack" });
  expect((await checks.list(f.vendor)).summary).toEqual({ totalAmountPaise: 27000, acknowledged: 1, pending: 1 });
  await checks.acknowledge(f.vendor, f.id, { idempotencyKey: "first-installment-ack" });
  await command(f, await recordInput(f, "final-first", 9000, "final"));
  expect((await checks.list(f.vendor, { status: "pending" })).items.map(row => row.id)).toEqual(["final-first"]);
  await checks.acknowledge(f.vendor, "final-first", { idempotencyKey: "final-installment-ack" });
  expect((await checks.list(f.vendor)).summary).toEqual({ totalAmountPaise: 36000, acknowledged: 3, pending: 0 });
  expect((await order(f)).paidPaise).toBe(36000);
  expect(await VendorPaymentAcknowledgementModel.countDocuments()).toBe(3);
 });
 it("blocks reversal-first acknowledgement and treats a replacement independently", async () => {
  const f = await paidFixture("reversal");
  await command(f, { action: "reverse", transactionId: f.id, reason: "Incorrect payment reference" });
  await expect(checks.acknowledge(f.vendor, f.id, { idempotencyKey: "reverse-first-key" })).rejects.toMatchObject({ status: 409 });
  await command(f, await recordInput(f, "replacement", 8000, "advance", { replacesTransactionId: f.id }));
  expect((await checks.list(f.vendor, { status: "pending" })).items.map(row => row.id)).toEqual(["replacement"]);
  expect(await checks.acknowledge(f.vendor, "replacement", { idempotencyKey: "replacement-key" })).toMatchObject({ status: "acknowledged" });
  expect((await checks.list(f.vendor, { limit: 1, offset: 1 })).total).toBe(2);
 });
 it("serializes competing acknowledgement keys and Finance reversal", async () => {
  const f = await paidFixture("race");
  const results = await Promise.allSettled([
    checks.acknowledge(f.vendor, f.id, { idempotencyKey: "acknowledgement-race-one" }),
    checks.acknowledge(f.vendor, f.id, { idempotencyKey: "acknowledgement-race-two" }),
    command(f, { action: "reverse", transactionId: f.id, reason: "Concurrent bank correction" })
  ]);
  expect(results[2]?.status).toBe("fulfilled");
  expect(await VendorPaymentAcknowledgementModel.countDocuments()).toBeLessThanOrEqual(1);
  expect((await checks.list(f.vendor)).items[0]).toMatchObject({ status: "reversed", canAcknowledge: false });
  expect((await order(f)).paidPaise).toBe(0);
 });
 it("rejects inactive, rebound and non-vendor actors", async () => {
  const f = await paidFixture("identity");
  await expect(checks.list(f.finance)).rejects.toMatchObject({ status: 404 });
  await UserModel.updateOne({ _id: f.vendor.id }, { $set: { active: false } });
  await expect(checks.list(f.vendor)).rejects.toMatchObject({ status: 404 });
  await UserModel.collection.updateOne({ _id: f.vendor.id }, { $set: { active: true, vendorId: "different-vendor" } });
  await expect(checks.acknowledge(f.vendor, f.id, { idempotencyKey: "rebound-vendor-key" })).rejects.toMatchObject({ status: 404 });
 });
});

import { createPmcClientPaymentsService } from '../src/services/pmc-client-payments.service.js';
import type { ValidatedUpload } from '../src/middleware/upload.js';
const pmcStorage = { ...storage, save: async () => ({ reference: "pmc-proof" }), delete: async () => {} } as FileStorage;
const pmcService = createPmcClientPaymentsService({ storage: pmcStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
async function pmcFixture(suffix = 'pmc') {
    const f = await seedLifecycleFixture(suffix);
    const lines = f.lines.map(l => ({ ...l, pmcVendorPayable: true, pmcPaymentSplit: { version: 2, marginBps: 1000, vendorAmountPaise: l.amountPaise, lisnoAmountPaise: l.amountPaise / 10, estimatedValuePaise: l.amountPaise * 1.1, vendorPayablePaise: l.amountPaise, lisnoPayablePaise: l.amountPaise / 10, totalPayablePaise: l.amountPaise * 1.1, taxBasis: { subtotalPaise: l.amountPaise * 1.1, gstPaise: 0 } } }));
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { 'estimateSnapshot.lineItems': lines } });
    const revision = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { totalPaise: 60000, tenderAwardId: `award-${suffix}`, lines: revision!.lines.map(l => ({ ...l, estimateId: `${f.projectId}-estimate`, estimateVersion: 1, estimateReviewRoundId: `${f.projectId}-review`, gstPaise: 0 })) } });
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { version: 1, tenderAwardId: `award-${suffix}` } });
    await ProcurementBasketAwardModel.collection.insertOne({ _id: `award-${suffix}`, projectId: f.projectId, status: 'issued', issuedPurchaseOrderId: f.orderId, currentProposalRevisionId: `proposal-${suffix}` } as any);
    await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: `proposal-${suffix}`, awardId: `award-${suffix}`, projectId: f.projectId, vendorId: f.vendorId, milestones: [{ id: 'advance', name: 'Advance', amountPaise: 12000, basisPoints: 2000, reviewerSlots: [] }, { id: 'final', name: 'Final', amountPaise: 48000, basisPoints: 8000 }] } as any);
    const vendor = { ...lifecycleActor(`vendor-user-${suffix}`, 'vendor'), vendorId: f.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    await AiEstimatorKnowledgeVendorModel.collection.insertOne({ _id: f.vendorId, status: 'active' } as any);
    return { ...f, vendor };
}
async function approve(f: Awaited<ReturnType<typeof pmcFixture>>, r: Awaited<ReturnType<typeof pmcService.request>>) {
    return pmcService.decide(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'approve', idempotencyKey: 'approve-request-key' });
}
async function request(f: Awaited<ReturnType<typeof pmcFixture>>, approved = true) {
    const page = await pmcService.list(f.buyer, f.projectId, {});
    const o = page.opportunities.find(o => o.milestoneId === 'advance')!;
    expect(o.canRequest).toBe(true);
    const r = await pmcService.request(f.buyer, f.projectId, { orderId: o.orderId, orderRevisionId: o.orderRevisionId, milestoneId: o.milestoneId, sourceDigest: o.sourceDigest, amountPaise: 12000, dueDate: '2026-11-28', idempotencyKey: 'request-key-1' });
    return approved ? approve(f, r) : r;
}
function file(content: string): ValidatedUpload { const data = Buffer.from(content); return { data, extension: '.png', mimeType: 'image/png', originalFilename: 'receipt.png', sizeBytes: data.length }; }

it("paginates PMC receipts and Lisno transactions together and reuses PMC acknowledgement", async () => {
 const pmc = await pmcFixture("combined-pmc"), finance = await paidFixture("combined-finance", 17000);
 for (const model of [ProjectPurchaseOrderModel, ProjectPurchaseOrderRevisionModel, ProcurementPaymentAccountModel, ProcurementPaymentTransactionModel, ProcurementPaymentAuthorizationModel]) {
   await model.collection.updateMany({ projectId: finance.projectId }, { $set: { vendorId: pmc.vendorId } });
 }
 let r = await request(pmc);
 r = await pmcService.submit(pmc.client, pmc.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 12000, paidOn: '2026-11-27', method: 'upi', reference: 'combined-reference', idempotencyKey: 'combined-submit-key' }, file('proof'));
 const page = await checks.list(pmc.vendor);
 expect(page.total).toBe(2);
 expect(page.summary).toEqual({ totalAmountPaise: 29000, acknowledged: 0, pending: 2 });
 expect(new Set(page.items.map(row => row.source))).toEqual(new Set(['pmc', 'lisno']));
 const first = await checks.list(pmc.vendor, { limit: 1 });
 const second = await checks.list(pmc.vendor, { limit: 1, offset: 1 });
 expect([first.items[0]?.id, second.items[0]?.id]).toEqual(page.items.map(row => row.id));
 expect(first.summary).toEqual(page.summary);
 expect(second.summary).toEqual(page.summary);
 const searched = await checks.list(pmc.vendor, { search: " COMBINED-REFERENCE " });
 expect(searched.total).toBe(1);
 expect(searched.items[0]?.source).toBe("pmc");
 expect(searched.summary).toEqual(page.summary);
 const row = page.items.find(row => row.source === 'pmc')!;
 expect(row.pmc).toEqual({ requestId: r.id, expectedVersion: r.receipts[0]!.version, expectedRequestVersion: r.version });
 await pmcService.acknowledge(pmc.vendor, row.id, { expectedVersion: row.pmc!.expectedVersion, expectedRequestVersion: row.pmc!.expectedRequestVersion, idempotencyKey: 'combined-ack-key' });
 const acknowledged = await checks.list(pmc.vendor, { status: 'acknowledged' });
 expect(acknowledged.items[0]?.id).toBe(row.id);
 expect(acknowledged.summary).toEqual({ totalAmountPaise: 29000, acknowledged: 1, pending: 1 });
});


it("searches beyond page one without changing full authorized totals", async () => {
 const f = await paidFixture("search-pages", 10001);
 await paidFixture("unrelated-vendor", 19007);
 const original = await ProcurementPaymentTransactionModel.collection.findOne({ _id: f.id });
 for (let index = 0; index < 22; index++) {
   await ProcurementPaymentTransactionModel.collection.insertOne({ ...original, _id: `page-payment-${index}`, normalizedReference: `PAGE-PAYMENT-${index}`, reference: index === 21 ? "Unique [Late] Reference" : `Page payment ${index}`, recordedAt: new Date(lifecycleAt.getTime() - (index + 1) * 1000), amountPaise: 100 + index, allocations: [{ milestoneId: "advance", amountPaise: 100 + index }] } as any);
 }
 // An invalid authorization is visible as unavailable but must not inflate totals.
 await ProcurementPaymentTransactionModel.collection.insertOne({ ...original, _id: "unavailable-payment", normalizedReference: "UNAVAILABLE-PAYMENT", authorizationId: "missing-authorization", amountPaise: 88888, reference: "unavailable" } as any);
 const page = await checks.list(f.vendor);
 expect(page.total).toBe(24);
 expect(page.items).toHaveLength(20);
 expect(page.items.some(row => row.reference === "Unique [Late] Reference")).toBe(false);
 const summary = { totalAmountPaise: 10001 + 22 * 100 + 231, acknowledged: 0, pending: 23 };
 expect(page.summary).toEqual(summary);
 const search = await checks.list(f.vendor, { search: "[late]", status: "pending" });
 expect(search.items.map(row => row.id)).toEqual(["page-payment-21"]);
 expect(search.total).toBe(1);
 expect(search.summary).toEqual(summary);
 const noRegex = await checks.list(f.vendor, { search: "Unique.*" });
 expect(noRegex.total).toBe(0);
 expect(noRegex.summary).toEqual(summary);
 const orderSearch = await checks.list(f.vendor, { search: page.items[0]!.orderNumber, offset: 20 });
 expect(orderSearch.total).toBe(24);
 expect(orderSearch.items).toHaveLength(4);
 expect(orderSearch.summary).toEqual(summary);
 const projectSearch = await checks.list(f.vendor, { search: page.items[0]!.projectName.toUpperCase() });
 expect(projectSearch.total).toBe(24);
});
