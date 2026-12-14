import { createHash } from "node:crypto";
import { createAdminMilestoneCertificationService } from "../src/services/procurement-milestone-payment-requests/certification.js";
import { createProjectPurchaseOrderInvoiceAssessmentService } from "../src/services/project-purchase-order-invoice-assessment.service.js";
import { createVendorPaymentChecksService } from "../src/services/vendor-payment-checks.service.js";
import { createVendorPaymentRequestsService } from "../src/services/vendor-payment-requests.service.js";
import { createPmcClientPaymentsService } from "../src/services/pmc-client-payments.service.js";
import { VendorWorkAssignmentModel } from "../src/models/VendorWorkAssignment.js";
import { resolvePmcOrderRouting } from "../src/services/pmc-client-payments/source.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import type { FileStorage } from "../src/storage/storage.js";
vi.mock("../src/services/vendor-readiness.service.js", () => ({ vendorActivation: vi.fn(async () => ({ lifecycleStatus: "active", effectiveStatus: "active", gates: { vendorSelfKpiComplete: true, procurementKpiComplete: true } })) }));
import { createProcurementMilestonePaymentRequestsService } from "../src/services/procurement-milestone-payment-requests.service.js";
import { ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel } from "../src/models/ProcurementMilestonePaymentRequest.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { VendorPaymentAcknowledgementModel } from "../src/models/VendorPaymentAcknowledgement.js";
import { VendorPaymentRequestModel } from "../src/models/VendorPaymentRequest.js";
import { readVendorExpenses } from "../src/services/project-vendor-expenses.js";
import { lcDigest } from "../src/domain/procurement-lifecycle.js";
import { readPaymentSource } from "../src/services/procurement-payments/source.js";
import { reservedMilestoneCash } from "../src/services/procurement-milestone-payment-requests/reservations.js";
import { readOrderPayments, paymentRows } from "../src/services/procurement-payments/projection.js";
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
const paymentModels = [ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel, VendorPaymentRequestModel, VendorPaymentAcknowledgementModel,ProcurementLifecycleCommandModel, ProcurementLifecycleEvidenceModel, ProcurementPaymentAccountModel, ProcurementPaymentAuthorizationModel, ProcurementPaymentObligationModel, ProcurementPaymentTransactionModel, ProcurementPaymentCorrectionModel, ProcurementPaymentReconciliationModel, ProcurementPaymentRetentionModel, AuditEventModel];
beforeAll(async () => { replica = await startMongoReplicaSet("milestone-payment-requests"); for (const model of paymentModels) await model.syncIndexes(); }, 120000);
beforeEach(async () => { await replica.clear(); key = 0; });
afterAll(async () => { await replica?.stop(); });

async function fixture(suffix = "a", total = 60000, legacy = false) {
  const f = await seedLifecycleFixture(suffix);
  await vendorDetails(f as Fixture);
  // This suite exercises the internal Finance route, with complete immutable issued lineage.
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems.$[].pricingMode": "sub_vendor" } });
  await EstimateModel.collection.updateOne({ _id: `${f.projectId}-estimate` }, { $set: { "lineItems.$[].pricingMode": "sub_vendor" } });
  const admin = lifecycleActor(`${f.projectId}-admin`, "super_admin");
  await UserModel.collection.insertOne({ _id: admin.id, name: admin.name, email: admin.email, role: admin.role, active: true, deletedAt: null } as any);
  const issued = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: f.revisionId });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { lines: issued!.lines.map((line: any, index: number) => ({ ...line, estimateId: `${f.projectId}-estimate`, estimateVersion: 1, estimateReviewRoundId: `${f.projectId}-review`, netPaise: (index === 2 ? total - Math.floor(total / 6) - Math.floor(total / 3) : Math.floor(total * (index + 1) / 6)), gstPaise: 0, totalPaise: (index === 2 ? total - Math.floor(total / 6) - Math.floor(total / 3) : Math.floor(total * (index + 1) / 6)) })) } });
  const awardId = `${f.orderId}-award`, proposalId = `${awardId}-proposal`, assessmentId = `${f.orderId}-assessment`, assessmentRevisionId = `${assessmentId}-revision`;
  const milestones = [{ id: "advance", name: "Advance", basisPoints: 5000, amountPaise: total / 2, reviewerSlots: ["procurement"] }, { id: "final", name: "Final", basisPoints: 5000, amountPaise: total / 2, reviewerSlots: ["procurement"] }, { id: "zero", name: "Zero milestone", basisPoints: 0, amountPaise: 0, reviewerSlots: [] }];
  await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { tenderAwardId: awardId, approvedTotalPaise: total, version: 1 } });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { tenderAwardId: awardId, totalPaise: total } });
  await ProcurementBasketAwardModel.collection.insertOne({ _id: awardId, projectId: f.projectId, status: "issued", issuedPurchaseOrderId: f.orderId, currentProposalRevisionId: proposalId } as any);
  await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: proposalId, awardId, projectId: f.projectId, vendorId: f.vendorId, milestones } as any);
  await ProcurementBasketInvoiceAssessmentModel.collection.insertOne({ _id: assessmentId, projectId: f.projectId, orderId: f.orderId, currentRevisionId: assessmentRevisionId, version: 1 } as any);
  await ProcurementBasketInvoiceAssessmentRevisionModel.collection.insertOne({ _id: assessmentRevisionId, assessmentId, projectId: f.projectId, orderId: f.orderId, awardId, invoiceNumber: "fixture-invoice", invoiceDate: "2026-11-20", invoiceEvidenceReference: "fixture-reference", tdsBasisPaise: total, tdsRateBasisPoints: 1000, withholdingEffectiveDate: "2026-11-20", withholdingRuleReference: "fixture-rule", reason: "Fixture reviewed assessment", assessedAt: lifecycleAt, assessedById: f.finance.id, invoiceTotalPaise: total, tdsPaise: total / 10, netPayablePaise: total * 9 / 10 } as any);
  await ProcurementLifecycleStateModel.collection.insertOne({ _id: `${f.projectId}-state`, projectId: f.projectId, version: 1, activatedAt: new Date(lifecycleAt.getTime() + (legacy ? 1000 : -1000)), policy: { timezone: "Asia/Kolkata", reviewIntervalDays: 7, inspectionCount: 2 }, adoption: legacy ? "existing" : "new" } as any);
  for (const milestone of milestones.filter(row => row.amountPaise)) {
    const source = await lcTransaction(session => readPaymentCertificationSource(f.projectId, f.orderId, milestone.id, session));
    await ProjectPaymentCertificationModel.collection.insertOne({ _id: `${f.orderId}-cert-${milestone.id}`, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, proposalRevisionId: proposalId, milestoneId: milestone.id, amountPaise: milestone.amountPaise, sourceToken: source.token, status: "certified" } as any);
  }
  return { ...f, admin, total, assessmentRevisionId, assessmentId, proposalId, milestones };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function order(f: Fixture, actor = f.finance) { return (await service.list(actor, f.projectId)).items.find(row => row.id === f.orderId)!; }
async function command(f: Fixture, input: Record<string, unknown>, actor = f.finance) {
  const current = await order(f, actor);
  return service.command(actor, f.projectId, { orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: `payment-command-${++key}`, ...input });
}
async function ready(f: Fixture) {
  await command(f, { action: "confirm_dates", dates: ["advance", "final"].map(milestoneId => ({ milestoneId, dueDate: "2026-11-26" })), reason: "Confirmed vendor terms" });
  return command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(row => ({ milestoneId: row.id, grossPaise: row.amountPaise, withholdingPaise: row.amountPaise / 10, netPaise: row.amountPaise * 9 / 10 })), reason: "Finance assessed invoice allocation" });
}
async function recordInput(f: Fixture, id: string, amountPaise: number, milestoneId = "advance", extra: Record<string, unknown> = {}) {
  const evidenceId = `${id}-evidence`;
  await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: evidenceId, projectId: f.projectId, entityId: id, purpose: "payment", uploaderId: f.buyer.id, referenceEpoch: 0 } as any);
  return { action: "record", transactionId: id, amountPaise, allocations: [{ milestoneId, amountPaise }], paidAt: lifecycleAt.toISOString(), method: "bank_transfer", reference: `Bank ${id}`, evidenceIds: [evidenceId], ...extra };
}

async function siblingOrder(f: Fixture, suffix: string, total: number, pmc = false): Promise<Fixture> {
  const orderId = `${f.projectId}-${suffix}`, revisionId = `${orderId}-revision`, proposalId = `${orderId}-proposal`, awardId = `${orderId}-award`;
  const originalOrder = await ProjectPurchaseOrderModel.collection.findOne({ _id: f.orderId });
  const originalRevision = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: f.revisionId });
  const round = await EstimateClientReviewRoundModel.collection.findOne({ _id: `${f.projectId}-review` });
  const roundId = `${orderId}-review`, estimateId = `${orderId}-estimate`;
  const lines = f.lines.map((line, index) => {
    const amountPaise = index === 2 ? total - Math.floor(total / 6) - Math.floor(total / 3) : Math.floor(total * (index + 1) / 6);
    return { ...line, id: `${orderId}-source-${index}`, pricingMode: pmc ? "pmc" : "sub_vendor", amountPaise,
      ...(pmc ? { pmcVendorPayable: true, pmcPaymentSplit: { version: 2, marginBps: 1000, vendorAmountPaise: amountPaise, lisnoAmountPaise: amountPaise / 10, estimatedValuePaise: amountPaise + amountPaise / 10, vendorPayablePaise: amountPaise, lisnoPayablePaise: amountPaise / 10, totalPayablePaise: amountPaise + amountPaise / 10, taxBasis: { subtotalPaise: amountPaise + amountPaise / 10, gstPaise: 0 } } } : {}) };
  });
  await EstimateClientReviewRoundModel.collection.insertOne({ ...round, _id: roundId, estimateId, estimateSnapshot: { ...round!.estimateSnapshot, lineItems: lines } } as any);
  await ProjectPurchaseOrderModel.collection.insertOne({ ...originalOrder, _id: orderId, orderNumber: `PO-${suffix}`, approvedRevisionId: revisionId, tenderAwardId: awardId, approvedTotalPaise: total } as any);
  await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...originalRevision, _id: revisionId, orderId, tenderAwardId: awardId, totalPaise: total,
    lines: originalRevision!.lines.map((line: any, index: number) => ({ ...line, id: `${orderId}-line-${index}`, sourceLineItemKey: lines[index]!.id,
      estimateId, estimateVersion: 1, estimateReviewRoundId: roundId, netPaise: lines[index]!.amountPaise, gstPaise: 0, totalPaise: lines[index]!.amountPaise })) } as any);
  const milestones = f.milestones.map(row => ({ ...row, amountPaise: total * row.basisPoints / 10000, reviewerSlots: pmc ? [] : row.reviewerSlots }));
  await ProcurementBasketAwardModel.collection.insertOne({ _id: awardId, projectId: f.projectId, status: "issued", issuedPurchaseOrderId: orderId, currentProposalRevisionId: proposalId } as any);
  await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: proposalId, awardId, projectId: f.projectId, vendorId: f.vendorId, milestones } as any);
  for (const [index, line] of lines.entries()) await VendorWorkAssignmentModel.collection.insertOne({ _id: `${orderId}-assignment-${index}`, projectId: f.projectId, vendorId: f.vendorId, orderId, orderRevision: 1, lineId: `${orderId}-line-${index}`, sourceLineItemKey: line.id, sourceSectionId: line.mainBasketId, status: "in_progress", progress: 0, version: 1 } as any);
  const assessmentId = `${orderId}-assessment`, assessmentRevisionId = `${assessmentId}-revision`;
  if (!pmc) {
    await ProcurementBasketInvoiceAssessmentModel.collection.insertOne({ _id: assessmentId, projectId: f.projectId, orderId, currentRevisionId: assessmentRevisionId, version: 1 } as any);
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.insertOne({ _id: assessmentRevisionId, assessmentId, projectId: f.projectId, orderId, awardId, invoiceNumber: "fixture-invoice", invoiceDate: "2026-11-20", invoiceEvidenceReference: "fixture-reference", tdsBasisPaise: total, tdsRateBasisPoints: 1000, withholdingEffectiveDate: "2026-11-20", withholdingRuleReference: "fixture-rule", reason: "Fixture reviewed assessment", assessedAt: lifecycleAt, assessedById: f.finance.id, invoiceTotalPaise: total, tdsPaise: total / 10, netPayablePaise: total * 9 / 10 } as any);
    for (const milestone of milestones.filter(row => row.amountPaise)) {
      const source = await lcTransaction(session => readPaymentCertificationSource(f.projectId, orderId, milestone.id, session));
      await ProjectPaymentCertificationModel.collection.insertOne({ _id: `${orderId}-cert-${milestone.id}`, projectId: f.projectId, orderId, orderRevisionId: revisionId, proposalRevisionId: proposalId, milestoneId: milestone.id, amountPaise: milestone.amountPaise, sourceToken: source.token, status: "certified" } as any);
    }
  }
  return { ...f, orderId, revisionId, proposalId, assessmentId, assessmentRevisionId, total, milestones, lines };
}

const requests = createProcurementMilestonePaymentRequestsService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
async function draft(f: Fixture, amountPaise?: number) {
  const page = await requests.list(f.buyer, f.projectId);
  expect(page.eligible).toBe(true);
  const opportunity = page.opportunities.find(row => row.orderId === f.orderId && row.milestoneId === "advance")!;
  // Historical cash-ceiling records remain supported, but new API creation is scheduled-gross only.
  const id = `historical-request-${++key}`, revisionId = `${id}-revision`;
  await ProcurementMilestonePaymentRequestRevisionModel.create({ _id: revisionId, requestId: id, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, vendorId: f.vendorId, sourceDigest: opportunity.sourceDigest, milestoneId: "advance", milestoneName: "Advance", orderNumber: opportunity.orderNumber, vendorName: opportunity.vendorName, basisPoints: opportunity.basisPoints, grossPaise: opportunity.grossPaise, amountPaise: amountPaise ?? opportunity.availableToRequestPaise, dueDate: "2026-11-26", reason: "Historical approved schedule", createdById: f.buyer.id, createdAt: lifecycleAt });
  await ProcurementMilestonePaymentRequestModel.create({ _id: id, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, vendorId: f.vendorId, milestoneId: "advance", currentRevisionId: revisionId, approvalStatus: "draft", active: true, version: 1, createdById: f.buyer.id, createdAt: lifecycleAt });
  return (await requests.detail(f.buyer, f.projectId, id)).request;
}
async function vendorDetails(f: Fixture) {
  await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $set: { name: "Fixture vendor", status: "active", version: 1, archivedAt: null, procurementProfile: { address: "Fixture address", email: "fixture@example.test", phoneNumber: "0000000000", nameOfRepresentative: "Fixture representative", gstRegistered: false, bankAccount: { accountHolderName: "Fixture beneficiary", bankName: "Fixture bank", accountNumber: "12345678", ifscCode: "TEST0000001", branchName: "Fixture branch" } } } }, { upsert: true });
}
async function scheduledDraft(f: Fixture) {
  if (!await AiEstimatorKnowledgeVendorModel.findById(f.vendorId).lean()) await vendorDetails(f);
  const prep = await requests.preparation(f.buyer, f.projectId, f.orderId, "advance");
  return requests.command(f.buyer, f.projectId, { action: "create", amountKind: "scheduled_gross_v1", preparationDigest: prep.preparationDigest, orderId: f.orderId, milestoneId: "advance", amountPaise: prep.opportunity.grossPaise, dueDate: "2026-11-26", reason: "Exact milestone request", expectedVersion: 0, sourceDigest: prep.opportunity.sourceDigest, idempotencyKey: `scheduled-create-${++key}` });
}
async function approved(f: Fixture, amountPaise?: number) {
  let row = await draft(f, amountPaise);
  row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `request-submit-${++key}` });
  return requests.decide(f.admin, f.projectId, row.id, { decision: "approve", reason: "Approved saved milestone", expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `request-approve-${++key}` });
}
async function combinedFixture(suffix: string, total = 60000) {
  const f = await fixture(suffix, total);
  await ProcurementBasketInvoiceAssessmentRevisionModel.collection.updateOne({ _id: f.assessmentRevisionId }, { $set: { tdsPaise: 0, netPayablePaise: total } });
  await command(f, { action: "confirm_dates", dates: ["advance", "final"].map(milestoneId => ({ milestoneId, dueDate: "2026-11-26" })), reason: "Confirmed payment terms" });
  await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(row => ({ milestoneId: row.id, grossPaise: row.amountPaise, withholdingPaise: 0, netPaise: row.amountPaise })), reason: "Exact assessed payable amount" });
  let row = await scheduledDraft(f);
  row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `combined-submit-${suffix}` });
  const payment = await order(f);
  const recorded = await recordInput(f, `combined-payment-${suffix}`, row.amountPaise);
  const input = { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: payment.version, sourceDigest: row.sourceDigest, idempotencyKey: `combined-command-${suffix}`, transactionId: recorded.transactionId, amountPaise: recorded.amountPaise, paidAt: recorded.paidAt, method: recorded.method, reference: recorded.reference, evidenceIds: recorded.evidenceIds, reason: "Approved completed payment with receipt" };
  return { f, row, input };
}

describe("non-PMC Procurement milestone requests", () => {
  it("searches the full eligible queue before pagination with literal display-field matching and canonical filters", async () => {
    const a = await fixture("list-a", 60000), b = await fixture("list-b", 100000);
    await ready(a); await ready(b);
    const first = await draft(a, 10000), second = await draft(b, 18000);
    const templates = await Promise.all([first, second].map(async row => ({
      request: await ProcurementMilestonePaymentRequestModel.findById(row.id).lean() as any,
      revision: await ProcurementMilestonePaymentRequestRevisionModel.findById(row.revisionId).lean() as any
    })));
    await ProcurementMilestonePaymentRequestModel.deleteMany({});
    await ProcurementMilestonePaymentRequestRevisionModel.deleteMany({});
    await ProjectModel.updateOne({ _id: a.projectId }, { $set: { name: "Alpha [North]" } });
    await ProjectModel.updateOne({ _id: b.projectId }, { $set: { name: "Beta South" } });
    const requestRows = [], revisionRows = [];
    for (let index = 0; index < 54; index++) {
      const template = templates[index % 2]!, id = `queue-${String(index).padStart(2, "0")}`, revisionId = `${id}-revision`;
      requestRows.push({ ...template.request, _id: id, currentRevisionId: revisionId, active: false, approvalStatus: index >= 52 ? "pending" : "draft" });
      revisionRows.push({ ...template.revision, _id: revisionId, requestId: id, vendorName: index % 2 ? "Joinery B" : "Joinery (A)", orderNumber: index === 53 ? "PO-FIND.[1]" : `PO-LIST-${index % 2 ? "B" : "A"}` });
    }
    await ProcurementMilestonePaymentRequestModel.collection.insertMany(requestRows);
    await ProcurementMilestonePaymentRequestRevisionModel.collection.insertMany(revisionRows);
    const firstPage = await requests.list(a.admin, undefined, { limit: 10 });
    expect(firstPage.total).toBe(54);
    expect(firstPage.items.map(row => row.id)).toEqual(Array.from({ length: 10 }, (_, index) => `queue-${String(index).padStart(2, "0")}`));
    const lastPage = await requests.list(a.admin, undefined, { limit: 10, offset: 50 });
    expect(lastPage.items.map(row => row.id)).toEqual(["queue-50", "queue-51", "queue-52", "queue-53"]);
    const literal = await requests.list(a.admin, undefined, { search: "  po-find.[1]  ", limit: 10 });
    expect(literal.total).toBe(1); expect(literal.items[0]!.id).toBe("queue-53");
    expect((await requests.list(a.admin, undefined, { search: ".*" })).total).toBe(0);
    expect((await requests.list(a.admin, undefined, { search: "[NORTH]", limit: 1, offset: 26 })).items[0]!.id).toBe("queue-52");
    expect((await requests.list(a.admin, undefined, { search: "joinery (a)", limit: 1 })).total).toBe(27);
    const filtered = await requests.list(a.admin, undefined, { status: "pending", limit: 1, offset: 1 });
    expect(filtered.total).toBe(2); expect(filtered.items[0]!.id).toBe("queue-53");
    expect((await requests.list(a.admin, undefined, { status: "pending", search: "alpha", limit: 25 })).items.map(row => row.id)).toEqual(["queue-52"]);
    expect((await requests.list(a.admin, undefined, { status: "pending", offset: 2 })).items).toEqual([]);
    expect((await requests.list(a.admin, a.projectId, { search: "Beta" })).total).toBe(0);
    const scoped = await requests.list(a.admin, a.projectId, { limit: 50 });
    expect(scoped.total).toBe(27); expect(scoped.items.every(row => row.projectId === a.projectId)).toBe(true);
    expect(JSON.stringify(scoped)).not.toContain("preparationSnapshot");
    expect(JSON.stringify(scoped)).not.toContain("accountNumber");
    await expect(requests.list(a.buyer, undefined, { search: "Beta" })).rejects.toMatchObject({ status: 404 });
    await expect(requests.list(lifecycleActor("unrelated-vendor", "vendor"), a.projectId, { search: "Alpha" })).rejects.toMatchObject({ status: 404 });
    await UserModel.updateOne({ _id: a.admin.id }, { $set: { active: false } });
    await expect(requests.list(a.admin, undefined, { search: "Alpha" })).rejects.toMatchObject({ status: 404 });
  });


  it("atomically approves and records exact cash once, exposes issued Main Lines and vendor acknowledgement", async () => {
    const { f, row, input } = await combinedFixture("combined-success");
    const other = await combinedFixture("combined-other", 100000);
    const review = await EstimateClientReviewRoundModel.collection.findOne({ _id: `${f.projectId}-review` });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems": review!.estimateSnapshot.lineItems.map((line: any, index: number) => ({ ...line, mainLineId: `issued-main-${index}`, mainLineName: "Same displayed name" })) } });
    // Refresh the saved commercial snapshot after the fixture's immutable source setup.
    const result = await requests.approveAndRecord(f.admin, f.projectId, row.id, input);
    expect(result.request).toMatchObject({ approvalStatus: "approved", paidPaise: 30000, status: "paid_awaiting_acknowledgement" });
    expect((await requests.list(f.admin, undefined, { status: "paid_awaiting_acknowledgement", limit: 1 })).items.map(item => item.id)).toEqual([row.id]);
    expect((await requests.list(f.admin, undefined, { status: "approved" })).total).toBe(0);
    expect((await requests.list(f.admin, undefined, { status: "pending" })).items.map(item => item.id)).toEqual([other.row.id]);
    expect(await requests.approveAndRecord(f.admin, f.projectId, row.id, input)).toEqual(result);
    await expect(requests.approveAndRecord(f.admin, f.projectId, "another-request", input)).rejects.toMatchObject({ status: 409 });
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, reference: "changed" })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(1);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: row.id })).toBe(1);
    expect((await requests.detail(other.f.admin, other.f.projectId, other.row.id)).request.paidPaise).toBe(0);
    const vendor = { ...lifecycleActor("combined-vendor", "vendor"), vendorId: f.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    const checks = createVendorPaymentChecksService({ storage: {} as FileStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    const check = (await checks.list(vendor)).items.find(item => item.id === input.transactionId)!;
    expect(check.mainLineScope?.map(line => line.mainLineId)).toEqual(["issued-main-0", "issued-main-1", "issued-main-2"]);
    expect(check.mainLineScope).toHaveLength(3);
    await expect(checks.acknowledge(f.admin, input.transactionId, { idempotencyKey: "combined-admin-no-ack" })).rejects.toMatchObject({ status: 404 });
    await checks.acknowledge(vendor, input.transactionId, { idempotencyKey: "combined-vendor-ack" });
    expect((await requests.detail(f.admin, f.projectId, row.id)).request.status).toBe("acknowledged");
    expect((await requests.list(f.admin, undefined, { status: "acknowledged" })).items.map(item => item.id)).toEqual([row.id]);
    expect((await requests.list(f.admin, undefined, { status: "paid_awaiting_acknowledgement" })).total).toBe(0);
    // Historical payment scope follows its issued revision, not a later current order pointer.
    await ProjectPurchaseOrderModel.updateOne({ _id: f.orderId }, { $set: { approvedRevisionId: "later-order-revision" } });
    expect((await checks.list(vendor)).items[0]!.mainLineScope).toEqual(check.mainLineScope);
    // A historical mixed revision's client-paid line is not labelled Lisno-paid.
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems.0.pricingMode": "pmc", "estimateSnapshot.lineItems.0.pmcVendorPayable": true, "estimateSnapshot.lineItems.0.pmcPaymentSplit": { version: 2, marginBps: 1000, vendorAmountPaise: 10000, lisnoAmountPaise: 1000, estimatedValuePaise: 11000, vendorPayablePaise: 10000, lisnoPayablePaise: 1000, totalPayablePaise: 11000, taxBasis: { subtotalPaise: 11000, gstPaise: 0 } } } });
    expect((await checks.list(vendor)).items[0]!.mainLineScope?.map(line => line.mainLineId)).toEqual(["issued-main-1", "issued-main-2"]);

  });
  it("rejects combined payment without Finance authorization and with net deductions", async () => {
    const f = await fixture("combined-net-difference");
    let row = await scheduledDraft(f);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "net-difference-submit" });
    const recorded = await recordInput(f, "net-difference-payment", row.amountPaise);
    const input = { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: (await order(f)).version, sourceDigest: row.sourceDigest, idempotencyKey: "net-difference-combined", transactionId: recorded.transactionId, amountPaise: recorded.amountPaise, paidAt: recorded.paidAt, method: recorded.method, reference: recorded.reference, evidenceIds: recorded.evidenceIds, reason: "Cannot overpay net obligation" };
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, input)).rejects.toMatchObject({ status: 409 });
    await ready(f);
    const current = (await requests.detail(f.admin, f.projectId, row.id)).request;
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, expectedPaymentVersion: (await order(f)).version, sourceDigest: current.sourceDigest })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(0);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: row.id })).toBe(0);
  });
  it("rolls back approval and account on receipt failure and rejects stale or tampered combined commands", async () => {
    const { f, row, input } = await combinedFixture("combined-rollback");
    for (const patch of [{ evidenceIds: ["unrelated-receipt"] }, { expectedPaymentVersion: input.expectedPaymentVersion - 1 }, { requestRevisionId: "other-revision" }, { amountPaise: input.amountPaise - 1 }]) {
      await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, ...patch })).rejects.toMatchObject({ status: 409 });
      expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(0);
      expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: row.id })).toBe(0);
      expect((await order(f)).version).toBe(input.expectedPaymentVersion);
      expect((await requests.detail(f.admin, f.projectId, row.id)).request.approvalStatus).toBe("pending");
    }
    const auditFailure = vi.fn(async () => { throw new Error("Injected audit failure"); });
    const failingAudit = createProcurementMilestonePaymentRequestsService({ audit: { appendInMongoTransaction: auditFailure } as any, now: () => lifecycleAt });
    await expect(failingAudit.approveAndRecord(f.admin, f.projectId, row.id, input)).rejects.toThrow();
    expect(auditFailure).toHaveBeenCalledOnce();
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(0);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: row.id })).toBe(0);
    expect((await order(f)).version).toBe(input.expectedPaymentVersion);
    await expect(requests.approveAndRecord(f.buyer, f.projectId, row.id, input)).rejects.toMatchObject({ status: 404 });
    await AiEstimatorKnowledgeVendorModel.updateOne({ _id: f.vendorId }, { $set: { "procurementProfile.bankAccount.accountNumber": "87654321" } });
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, input)).rejects.toMatchObject({ status: 409 });
  });
  it("serializes competing combined commands and preserves separate approval compatibility", async () => {
    const { f, row, input } = await combinedFixture("combined-race");
    const outcomes = await Promise.allSettled([requests.approveAndRecord(f.admin, f.projectId, row.id, input), requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, idempotencyKey: "competing-combined-key" })]);
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(1);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: row.id })).toBe(1);
    const competing = await combinedFixture("approval-race", 80000);
    const competingOutcomes = await Promise.allSettled([
      requests.approveAndRecord(competing.f.admin, competing.f.projectId, competing.row.id, competing.input),
      requests.decide(competing.f.admin, competing.f.projectId, competing.row.id, { expectedVersion: competing.row.version, sourceDigest: competing.row.sourceDigest, idempotencyKey: "competing-separate-approval", decision: "approve", reason: "Independent approval decision" })
    ]);
    expect(competingOutcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: competing.row.id })).toBe(1);
    const combinedWon = competingOutcomes[0]!.status === "fulfilled";
    expect(await ProcurementPaymentTransactionModel.countDocuments({ procurementMilestoneRequestId: competing.row.id })).toBe(combinedWon ? 1 : 0);
    expect((await requests.detail(competing.f.admin, competing.f.projectId, competing.row.id)).request.paidPaise).toBe(combinedWon ? 40000 : 0);
    const separate = await combinedFixture("combined-separate", 100000);
    await requests.decide(separate.f.admin, separate.f.projectId, separate.row.id, { expectedVersion: separate.row.version, sourceDigest: separate.row.sourceDigest, idempotencyKey: "separate-approval-key", decision: "approve", reason: "Existing approved unpaid flow" });
    await expect(requests.approveAndRecord(separate.f.admin, separate.f.projectId, separate.row.id, separate.input)).rejects.toMatchObject({ status: 409 });
    await command(separate.f, { ...await recordInput(separate.f, "separate-recorded-payment", 50000), procurementMilestoneRequestId: separate.row.id, procurementMilestoneRequestRevisionId: separate.row.revisionId }, separate.f.admin);
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: separate.row.id })).toBe(1);
  });

  it("caps approved cash when authorization rises and reconciles reductions without changing gross", async () => {
    const f = await fixture("cash-reassessment"); await vendorDetails(f); await ready(f);
    let row = await scheduledDraft(f);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "reassess-submit" });
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: row.sourceDigest, reason: "Initial net reviewed", idempotencyKey: "reassess-approve" });
    const setNet = async (net: number) => {
      await ProcurementBasketInvoiceAssessmentRevisionModel.collection.updateOne({ _id: f.assessmentRevisionId }, { $set: { tdsPaise: f.total - net - 27000, netPayablePaise: net + 27000 } });
      await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: [{ milestoneId: "advance", grossPaise: 30000, withholdingPaise: 30000-net, netPaise: net }, { milestoneId: "final", grossPaise: 30000, withholdingPaise: 3000, netPaise: 27000 }, { milestoneId: "zero", grossPaise: 0, withholdingPaise: 0, netPaise: 0 }], reason: "Reconciled Finance authorization" });
    };
    await command(f, { ...await recordInput(f, "reassessment-first", 10000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    await ProcurementBasketInvoiceAssessmentModel.collection.updateOne({ _id: f.assessmentId }, { $set: { currentRevisionId: "not-yet-authorized-assessment" } });
    const stale = (await requests.detail(f.buyer, f.projectId, row.id)).request;
    expect(stale).toMatchObject({ payableRemainingPaise: null, status: "partially_paid", canEdit: true, canRecord: false });
    await ProcurementBasketInvoiceAssessmentModel.collection.updateOne({ _id: f.assessmentId }, { $set: { currentRevisionId: f.assessmentRevisionId } });
    await setNet(10000);
    let current = (await requests.detail(f.admin, f.projectId, row.id)).request;
    expect(current).toMatchObject({ amountPaise: 30000, payableRemainingPaise: 0, status: "paid_awaiting_acknowledgement" });
    await setNet(30000);
    current = (await requests.detail(f.admin, f.projectId, row.id)).request;
    expect(current).toMatchObject({ payableCeilingPaise: 27000, payableRemainingPaise: 20000, availableToRecordPaise: 17000 });
    await expect(command(f, { ...await recordInput(f, "unapproved-increase", 20000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId })).rejects.toMatchObject({ status: 409 });
    await command(f, { ...await recordInput(f, "remaining-reviewed-cash", 17000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    current = (await requests.detail(f.buyer, f.projectId, row.id)).request;
    expect(current).toMatchObject({ payableRemainingPaise: 3000, availableToRecordPaise: 0, canRecord: false, canEdit: true });
    expect(current.blockers.some(b => b.code === "PURCHASE_REQUEST_CASH_REAPPROVAL_REQUIRED")).toBe(true);
    const preparation = await requests.preparation(f.buyer, f.projectId, f.orderId, "advance");
    let revised = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, orderId: f.orderId, milestoneId: "advance", amountKind: "scheduled_gross_v1", preparationDigest: preparation.preparationDigest, amountPaise: 30000, dueDate: row.dueDate, reason: "Review newly authorized balance", expectedVersion: current.version, sourceDigest: preparation.opportunity.sourceDigest, idempotencyKey: "review-higher-net" });
    revised = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: revised.id, expectedVersion: revised.version, sourceDigest: revised.sourceDigest, idempotencyKey: "resubmit-higher-net" });
    revised = await requests.decide(f.admin, f.projectId, revised.id, { decision: "approve", expectedVersion: revised.version, sourceDigest: revised.sourceDigest, reason: "Additional cash reviewed", idempotencyKey: "approve-higher-net" });
    expect(revised).toMatchObject({ amountPaise: 30000, payableCeilingPaise: 30000, payableRemainingPaise: 3000 });
    await command(f, { ...await recordInput(f, "newly-reviewed-cash", 3000), procurementMilestoneRequestId: revised.id, procurementMilestoneRequestRevisionId: revised.revisionId });
    expect((await requests.detail(f.admin, f.projectId, revised.id)).request.status).toBe("paid_awaiting_acknowledgement");
  });
  it("does not approve a zero cash ceiling when another reservation consumes the balance", async () => {
    const f = await fixture("reserved-cash"); await vendorDetails(f); await ready(f);
    let row = await scheduledDraft(f);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "reserved-submit" });
    await VendorPaymentRequestModel.collection.insertOne({ _id: "legacy-cash-reservation", projectId: f.projectId, orderId: f.orderId, milestoneId: "advance", amountPaise: 27000, approvalStatus: "approved" } as any);
    const blocked = (await requests.detail(f.admin, f.projectId, row.id)).request;
    expect(blocked).toMatchObject({ payableRemainingPaise: 27000, availableToRecordPaise: 0 });
    await expect(requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: blocked.currentSourceDigest, reason: "Must retain cash authority", idempotencyKey: "reserved-approve" })).rejects.toMatchObject({ status: 409 });
    await VendorPaymentRequestModel.collection.deleteOne({ _id: "legacy-cash-reservation" });
    const refreshed = (await requests.detail(f.admin, f.projectId, row.id)).request;
    const approved = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: refreshed.currentSourceDigest, reason: "Reservation released", idempotencyKey: "released-approve" });
    expect(approved.payableCeilingPaise).toBe(27000);
  });
  it("captures exact scheduled gross and private beneficiary snapshot, submits before authorization and pays only net", async () => {
    const f = await fixture("scheduled-flow"); await vendorDetails(f);
    const preparation = await requests.preparation(f.buyer, f.projectId, f.orderId, "advance");
    expect(preparation.snapshot.bank.accountNumber).toBe("12345678");
    expect(preparation.opportunity).toMatchObject({ grossPaise: 30000, authorizedNetPaise: null });
    const payload = { action: "create", amountKind: "scheduled_gross_v1", preparationDigest: preparation.preparationDigest, orderId: f.orderId, milestoneId: "advance", amountPaise: 30000, dueDate: "2026-11-26", reason: "Scheduled amount only", expectedVersion: 0, sourceDigest: preparation.opportunity.sourceDigest, idempotencyKey: "scheduled-tamper" };
    await expect(requests.command(f.buyer, f.projectId, { ...payload, amountPaise: 10000 })).rejects.toMatchObject({ status: 409 });
    await expect(requests.command(f.buyer, f.projectId, { ...payload, amountKind: undefined })).rejects.toMatchObject({ status: 409 });
    let row = await scheduledDraft(f);
    expect(row).toMatchObject({ amountKind: "scheduled_gross_v1", amountPaise: 30000, payableRemainingPaise: null, canSubmit: true });
    expect(JSON.stringify(await requests.list(f.admin, f.projectId))).not.toContain("12345678");
    const stored = await ProcurementMilestonePaymentRequestRevisionModel.findById(row.revisionId).lean();
    expect(stored).toMatchObject({ amountPaise: 0, scheduledGrossPaise: 30000 });
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.currentSourceDigest, preparationDigest: preparation.preparationDigest, idempotencyKey: "submit-before-finance" });
    await expect(requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: row.sourceDigest, reason: "Cannot approve without authority", idempotencyKey: "no-auth-approve" })).rejects.toMatchObject({ status: 409 });
    await ready(f);
    const detail = await requests.detail(f.admin, f.projectId, row.id);
    expect(detail.preparationDigest).toBe(detail.currentPreparationDigest);
    expect(detail.snapshot?.preparedBy.id).toBe(f.buyer.id);
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: detail.request.version, sourceDigest: detail.request.sourceDigest, reason: "Authorized net reviewed", idempotencyKey: "scheduled-approve" });
    expect(row).toMatchObject({ amountPaise: 30000, payableCeilingPaise: 27000, payableRemainingPaise: 27000 });
    await expect(command(f, { ...await recordInput(f, "gross-overpay", 30000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId })).rejects.toMatchObject({ status: 409 });
    await command(f, { ...await recordInput(f, "net-cash", 27000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    const paid = (await requests.detail(f.admin, f.projectId, row.id)).request;
    expect(paid).toMatchObject({ amountPaise: 30000, payableRemainingPaise: 0, paidPaise: 27000, status: "paid_awaiting_acknowledgement" });
    expect(paid.history[0]?.amountPaise).toBe(30000);
    await expect(scheduledDraft(f)).rejects.toMatchObject({ status: 409 });
  });
  it("requires explicit reviewed beneficiary revision and isolates authorized preparation detail", async () => {
    const f = await fixture("bank-change"), other = await fixture("bank-other", 100000); await vendorDetails(f); await ready(f);
    let row = await scheduledDraft(f);
    await expect(requests.detail(other.finance, f.projectId, row.id)).rejects.toMatchObject({ status: 404 });
    const before = await requests.detail(f.buyer, f.projectId, row.id);
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $set: { "procurementProfile.bankAccount.accountNumber": "87654321" }, $inc: { version: 1 } });
    expect((await requests.detail(f.buyer, f.projectId, row.id)).snapshot?.bank.accountNumber).toBe("12345678");
    await expect(requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "stale-bank-submit" })).rejects.toMatchObject({ status: 409 });
    const fresh = await requests.preparation(f.buyer, f.projectId, f.orderId, "advance");
    expect(fresh.preparationDigest).not.toBe(before.preparationDigest);
    row = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, amountKind: "scheduled_gross_v1", preparationDigest: fresh.preparationDigest, orderId: f.orderId, milestoneId: "advance", amountPaise: 30000, dueDate: row.dueDate, reason: "Reviewed beneficiary correction", expectedVersion: row.version, sourceDigest: fresh.opportunity.sourceDigest, idempotencyKey: "bank-new-revision" });
    expect((await requests.detail(f.admin, f.projectId, row.id)).snapshot?.bank.accountNumber).toBe("87654321");
    expect(row.history).toHaveLength(2);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "bank-reviewed-submit" });
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: row.sourceDigest, reason: "Reviewed current beneficiary", idempotencyKey: "bank-reviewed-approve" });
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $set: { "procurementProfile.bankAccount.accountNumber": "11112222" }, $inc: { version: 1 } });
    await expect(command(f, { ...await recordInput(f, "stale-beneficiary-payment", 100), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId })).rejects.toMatchObject({ status: 409 });
    const audit = JSON.stringify(await AuditEventModel.find({ entityId: row.id }).lean());
    expect(audit).not.toContain("12345678"); expect(audit).not.toContain("87654321");
  });
  it("blocks missing beneficiary submission but allows drafts and handles fully withheld scheduled requests", async () => {
    const f = await fixture("fully-withheld"); await vendorDetails(f);
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $unset: { "procurementProfile.bankAccount": "" } });
    let row = await scheduledDraft(f); expect(row.canSubmit).toBe(false);
    expect(row.submissionBlockers?.some(b => b.code === "PURCHASE_REQUEST_BANK_DETAILS_REQUIRED")).toBe(true);
    await vendorDetails(f);
    const fresh = await requests.preparation(f.buyer, f.projectId, f.orderId, "advance");
    row = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, amountKind: "scheduled_gross_v1", preparationDigest: fresh.preparationDigest, orderId: f.orderId, milestoneId: "advance", amountPaise: 30000, dueDate: row.dueDate, reason: "Complete beneficiary reviewed", expectedVersion: row.version, sourceDigest: fresh.opportunity.sourceDigest, idempotencyKey: "complete-bank" });
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "withheld-submit" });
    await command(f, { action: "confirm_dates", dates: ["advance", "final"].map(milestoneId => ({ milestoneId, dueDate: "2026-11-26" })), reason: "Confirm terms" });
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.updateOne({ _id: f.assessmentRevisionId }, { $set: { tdsPaise: f.total, netPayablePaise: 0 } });
    await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(m => ({ milestoneId: m.id, grossPaise: m.amountPaise, withholdingPaise: m.amountPaise, netPaise: 0 })), reason: "Fully withheld approved assessment" });
    row = (await requests.detail(f.admin, f.projectId, row.id)).request;
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", expectedVersion: row.version, sourceDigest: row.sourceDigest, reason: "No cash required", idempotencyKey: "withheld-approve" });
    expect(row).toMatchObject({ status: "no_payment_required", payableCeilingPaise: 0, payableRemainingPaise: 0, acknowledgedPaise: 0, canRecord: false });
  });

  it("routes separate PMC and Finance orders independently in one project through request, payment and acknowledgement", async () => {
    const f = await fixture("mixed-project", 60000), other = await fixture("separate-project", 100000);
    const sibling = await siblingOrder(f, "other-finance", 120000), pmcOrder = await siblingOrder(f, "pmc-order", 180000, true);
    await ready(f); await ready(sibling); await ready(other);
    const page = await requests.list(f.buyer, f.projectId);
    expect(page.eligible).toBe(true);
    expect(new Set(page.opportunities.map(row => row.orderId))).toEqual(new Set([f.orderId, sibling.orderId]));
    expect((await requests.list(f.buyer, f.projectId, { orderId: pmcOrder.orderId }))).toMatchObject({ eligible: false, opportunities: [], blockers: [{ code: "PMC_FLOW_UNCHANGED" }] });
    expect((await requests.list(f.buyer, f.projectId, { orderId: f.orderId })).opportunities.every(row => row.orderId === f.orderId)).toBe(true);
    expect((await order(f)).procurementMilestoneRequestRequired).toBe(true);
    expect((await lcTransaction(session => readOrderPayments(pmcOrder.projectId, pmcOrder.orderId, session))).procurementMilestoneRequestRequired).toBe(false);
    const a = await approved(f, 10000), b = await approved(sibling, 20000), unrelated = await approved(other, 30000);
    expect((await requests.list(f.admin, undefined)).items.map(row => row.id).sort()).toEqual([a.id, b.id, unrelated.id].sort());
    expect(await lcTransaction(async session => reservedMilestoneCash(f.projectId, f.orderId, "advance", await paymentRows(f.projectId, f.orderId, session), session))).toBe(10000);
    expect(await lcTransaction(async session => reservedMilestoneCash(f.projectId, sibling.orderId, "advance", await paymentRows(f.projectId, sibling.orderId, session), session))).toBe(20000);
    await expect(command(f, { ...await recordInput(f, "wrong-sibling", 1000), procurementMilestoneRequestId: b.id, procurementMilestoneRequestRevisionId: b.revisionId })).rejects.toMatchObject({ status: 409 });
    await command(f, { ...await recordInput(f, "mixed-finance-paid", 10000), procurementMilestoneRequestId: a.id, procurementMilestoneRequestRevisionId: a.revisionId });
    const vendor = { ...lifecycleActor("mixed-vendor", "vendor"), vendorId: f.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $set: { status: "active" } });
    const checks = createVendorPaymentChecksService({ storage: {} as FileStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    await checks.acknowledge(vendor, "mixed-finance-paid", { idempotencyKey: "mixed-finance-ack" });
    expect((await requests.list(f.finance, f.projectId)).items.find(row => row.id === a.id)).toMatchObject({ status: "acknowledged", acknowledgedPaise: 10000 });
    const pmc = createPmcClientPaymentsService({ storage: {} as FileStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    const pmcPage = await pmc.list(f.buyer, f.projectId, {}), opportunity = pmcPage.opportunities.find(row => row.orderId === pmcOrder.orderId && row.milestoneId === "advance")!;
    expect(opportunity.canRequest).toBe(true);
    const pending = await pmc.request(f.buyer, f.projectId, { orderId: pmcOrder.orderId, orderRevisionId: pmcOrder.revisionId, milestoneId: "advance", sourceDigest: opportunity.sourceDigest, amountPaise: 1000, dueDate: "2026-11-28", idempotencyKey: "pmc-still-client" });
    await expect(pmc.decide(f.admin, f.projectId, pending.id, { expectedVersion: pending.version, sourceDigest: pending.sourceDigest, decision: "approve", idempotencyKey: "wrong-pmc-authority" })).rejects.toMatchObject({ status: 404 });
    expect((await pmc.decide(f.client, f.projectId, pending.id, { expectedVersion: pending.version, sourceDigest: pending.sourceDigest, decision: "approve", idempotencyKey: "client-pmc-approve" })).approvalStatus).toBe("approved");
    const vendorRequests = createVendorPaymentRequestsService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    const source = await lcTransaction(session => resolvePmcOrderRouting(f.projectId, f.orderId, session));
    await expect(vendorRequests.request(vendor, f.projectId, { orderId: f.orderId, orderRevisionId: f.revisionId, orderLineId: `${f.orderId}-line-0`, milestoneId: "advance", sourceDigest: source.sourceDigest, amountPaise: 100, dueDate: "2026-11-28", idempotencyKey: "no-vendor-bypass" })).rejects.toMatchObject({ status: 409 });
  });

  it("fails closed for the selected order with missing approved mode without hiding a separate eligible order", async () => {
    const f = await fixture("missing-order-mode"), sibling = await siblingOrder(f, "eligible-sibling", 120000);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $unset: { "estimateSnapshot.lineItems.0.pricingMode": "" } });
    expect((await requests.list(f.buyer, f.projectId, { orderId: f.orderId }))).toMatchObject({ eligible: false, blockers: [{ code: "MILESTONE_CLASSIFICATION_UNAVAILABLE" }] });
    const page = await requests.list(f.buyer, f.projectId);
    expect(page.eligible).toBe(true); expect(page.opportunities.every(row => row.orderId === sibling.orderId)).toBe(true);
    await expect(requests.command(f.buyer, f.projectId, { action: "create", orderId: f.orderId, milestoneId: "advance", amountPaise: 1000, dueDate: "2026-11-28", reason: "No classification bypass", expectedVersion: 0, sourceDigest: "a".repeat(64), idempotencyKey: "unknown-class-create" })).rejects.toMatchObject({ status: 409 });
  });

  it("preserves exact scope, requires approval and derives partial cash and receipt acknowledgement across unequal projects", async () => {
    const a = await fixture("request-a", 60000), b = await fixture("request-b", 100000);
    await ready(a); await ready(b);
    const direct = await recordInput(a, "unapproved", 1000);
    await expect(command(a, direct)).rejects.toMatchObject({ status: 409 });
    const request = await approved(a), other = await approved(b);
    expect(request.amountPaise).toBe(27000); expect(other.amountPaise).toBe(45000);
    expect(request.history).toHaveLength(1); expect(request.decision?.actorId).toBe(a.admin.id);
    await expect(requests.list(b.finance, a.projectId)).rejects.toMatchObject({ status: 404 });
    await expect(command(a, { ...await recordInput(a, "wrong-request", 1000), procurementMilestoneRequestId: other.id, procurementMilestoneRequestRevisionId: other.revisionId })).rejects.toMatchObject({ status: 409 });
    const input = { ...await recordInput(a, "partial", 10000), procurementMilestoneRequestId: request.id, procurementMilestoneRequestRevisionId: request.revisionId };
    await expect(command(a, input, a.buyer)).rejects.toMatchObject({ status: 409 });
    await command(a, input);
    let current = (await requests.list(a.finance, a.projectId)).items[0]!;
    expect(current).toMatchObject({ paidPaise: 10000, remainingPaise: 17000, acknowledgedPaise: 0, status: "partially_paid" });
    const vendor = { ...lifecycleActor("matching-vendor", "vendor"), vendorId: a.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: a.vendorId }, { $set: { status: "active" } });
    const checks = createVendorPaymentChecksService({ storage: {} as FileStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    await expect(checks.acknowledge(a.admin, "partial", { idempotencyKey: "admin-cannot-ack" })).rejects.toMatchObject({ status: 404 });
    await checks.acknowledge(vendor, "partial", { idempotencyKey: "synthetic-ack-key" });
    current = (await requests.list(a.finance, a.projectId)).items[0]!;
    expect(current.acknowledgedPaise).toBe(10000);
    await expect(command(a, { ...await recordInput(a, "overpay", 18000), procurementMilestoneRequestId: request.id, procurementMilestoneRequestRevisionId: request.revisionId })).rejects.toMatchObject({ status: 409 });
  });
  it("keeps revisions and decisions immutable, releases returned reservations and rejects duplicate active requests", async () => {
    const f = await fixture("revisions"); await ready(f);
    let row = await draft(f, 10000);
    expect(await ProcurementMilestonePaymentRequestModel.countDocuments({ projectId: f.projectId, active: true })).toBe(1);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "submit-returned-one" });
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "return", reason: "Clarify planned amount", expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "return-request-one" });
    const priorRevision = row.revisionId;
    row = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, orderId: f.orderId, milestoneId: "advance", amountPaise: 9000, dueDate: "2026-11-27", reason: "Revised agreed payment", expectedVersion: row.version, sourceDigest: row.currentSourceDigest, idempotencyKey: "update-request-one" });
    expect(row.history).toHaveLength(2); expect(row.history.find(r => r.revisionId === priorRevision)?.decision?.decision).toBe("return");
    expect(row.approvalStatus).toBe("draft");
    const audit = await AuditEventModel.find({ entityId: row.id }).lean();
    expect(audit).toHaveLength(3);
    for (const event of audit) expect(event.newValues).toMatchObject({ projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, milestoneId: "advance", requestId: row.id });
    expect(audit.filter(event => event.actorId === f.buyer.id)).toHaveLength(2);
    expect(audit.find(event => event.actorId === f.admin.id)?.newValues).toMatchObject({ requestRevisionId: priorRevision });
  });
  it("excludes PMC and unknown classifications without adding a PMC recording gate", async () => {
    const f = await fixture("pmc-exclusion"); await ready(f);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems.0.pricingMode": "pmc" } });
    expect((await requests.list(f.buyer, f.projectId)).eligible).toBe(false);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $unset: { "estimateSnapshot.lineItems.0.pricingMode": "" } });
    await expect(command(f, await recordInput(f, "unknown-path", 1000))).rejects.toMatchObject({ status: 409 });
  });
  it("serializes active request creation and records actor-specific command replay", async () => {
    const f = await fixture("concurrent-request"); await ready(f); await vendorDetails(f);
    const results = await Promise.allSettled([scheduledDraft(f), scheduledDraft(f)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementMilestonePaymentRequestModel.countDocuments({ projectId: f.projectId, active: true })).toBe(1);
    const row = (await requests.list(f.buyer, f.projectId)).items[0]!;
    const input = { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "repeat-same-submit" };
    const first = await requests.command(f.buyer, f.projectId, input);
    expect(await requests.command(f.buyer, f.projectId, input)).toEqual(first);
    await expect(requests.command(f.buyer, f.projectId, { ...input, expectedVersion: 999 })).rejects.toMatchObject({ status: 409 });
  });
  it("allows a ready advance while future milestones remain uncertified and unscheduled", async () => {
    const f = await fixture("advance-only");
    await ProjectPaymentCertificationModel.deleteOne({ _id: `${f.orderId}-cert-final` });
    await command(f, { action: "confirm_dates", dates: [{ milestoneId: "advance", dueDate: "2026-11-26" }], reason: "Advance due now" });
    await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(row => ({ milestoneId: row.id, grossPaise: row.amountPaise, withholdingPaise: row.amountPaise / 10, netPaise: row.amountPaise * 9 / 10 })), reason: "Approve milestone payable" });
    const row = await approved(f, 10000);
    await command(f, { ...await recordInput(f, "advance-ready-payment", 10000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    expect((await requests.list(f.buyer, f.projectId)).opportunities.find(o => o.milestoneId === "final")?.canSubmit).toBe(false);
  });
  it("revises a paid ceiling with fresh approval and preserves reversal and replacement linkage", async () => {
    const f = await fixture("amendment"); await ready(f);
    let row = await approved(f, 10000);
    const firstRevision = row.revisionId;
    await command(f, { ...await recordInput(f, "first-cash", 10000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    row = (await requests.list(f.buyer, f.projectId)).items[0]!;
    expect(row.canEdit).toBe(true);
    row = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, orderId: f.orderId, milestoneId: "advance", amountPaise: 27000, dueDate: row.dueDate, reason: "Raise remaining milestone ceiling", expectedVersion: row.version, sourceDigest: row.currentSourceDigest, idempotencyKey: "amend-paid-ceiling" });
    expect(row).toMatchObject({ paidPaise: 10000, remainingPaise: 17000, approvalStatus: "draft", canSubmit: true });
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "submit-amended-ceiling" });
    row = await requests.decide(f.admin, f.projectId, row.id, { decision: "approve", reason: "Review increased ceiling", expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "approve-amended-ceiling" });
    expect(row.revisionId).not.toBe(firstRevision);
    await command(f, { action: "reverse", transactionId: "first-cash", reason: "Bank transfer returned" });
    await expect(command(f, await recordInput(f, "unlinked-replacement", 10000, "advance", { replacesTransactionId: "first-cash" }))).rejects.toMatchObject({ status: 409 });
    await command(f, { ...await recordInput(f, "replacement", 10000, "advance", { replacesTransactionId: "first-cash" }), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    const history = await service.history(f.finance, f.projectId);
    expect(history.items.find(p => p.id === "first-cash")?.procurementMilestoneRequestRevisionId).toBe(firstRevision);
    expect(history.items.find(p => p.id === "replacement")?.procurementMilestoneRequestRevisionId).toBe(row.revisionId);
  });
  it("grandfathers only already approved vendor requests and prevents new approvals bypassing Procurement", async () => {
    const f = await fixture("grandfather"); await ready(f);
    const sibling = await siblingOrder(f, "activation-sibling", 120000); await ready(sibling);
    await siblingOrder(f, "pmc-sibling", 180000, true);
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.updateOne({ _id: f.assessmentRevisionId }, { $set: { tdsPaise: 0, netPayablePaise: f.total } });
    await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.milestones.map(m => ({ milestoneId: m.id, grossPaise: m.amountPaise, withholdingPaise: 0, netPaise: m.amountPaise })), reason: "Attributable line net payable" });
    const source = await lcTransaction(session => resolvePmcOrderRouting(f.projectId, f.orderId, session));
    const fields = { projectId: f.projectId, vendorId: f.vendorId, vendorName: "Synthetic vendor", orderId: f.orderId, orderNumber: "PO-grandfather", orderRevisionId: f.revisionId, orderLineId: `${f.orderId}-line-0`, sourceLineItemKey: f.lines[0]!.id, mainLineId: f.lines[0]!.mainLineId, mainLineName: "Repeated item name", sourceDigest: source.sourceDigest, milestoneId: "advance", milestoneName: "Advance", amountPaise: 1000, dueDate: "2026-11-26", version: 1, createdAt: lifecycleAt, createdById: "vendor", requestDigest: "x" };
    await VendorPaymentRequestModel.create({ ...fields, _id: "old-approved", approvalStatus: "approved", idempotencyKey: "old-approved-key", decision: { decision: "approve", actorId: f.finance.id, at: lifecycleAt } });
    await VendorPaymentRequestModel.create({ ...fields, _id: "old-pending", approvalStatus: "pending", idempotencyKey: "old-pending-key" });
    await scheduledDraft(sibling);
    const activation = await ProcurementMilestonePaymentActivationModel.findById(f.projectId).lean();
    expect(activation?.grandfatheredVendorRequestIds).toEqual(["old-approved"]);
    await VendorPaymentRequestModel.create({ ...fields, _id: "after-cutoff-approved", approvalStatus: "approved", idempotencyKey: "after-cutoff-approved-key", decision: { decision: "approve", actorId: f.finance.id, at: lifecycleAt } });
    await expect(command(f, { ...await recordInput(f, "no-cutoff-bypass", 100), vendorPaymentRequestId: "after-cutoff-approved" })).rejects.toMatchObject({ status: 409 });
    expect((await ProcurementMilestonePaymentActivationModel.findById(f.projectId).lean())?.grandfatheredVendorRequestIds).toEqual(["old-approved"]);
    const vendorRequests = createVendorPaymentRequestsService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    await expect(vendorRequests.decide(f.finance, f.projectId, "old-pending", { decision: "approve", expectedVersion: 1, idempotencyKey: "pending-no-bypass" })).rejects.toMatchObject({ status: 409 });
    await vendorRequests.decide(f.finance, f.projectId, "old-pending", { decision: "reject", expectedVersion: 1, reason: "Use Procurement request", idempotencyKey: "pending-release-reservation" });
    let scheduled = await scheduledDraft(f);
    scheduled = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: scheduled.id, expectedVersion: scheduled.version, sourceDigest: scheduled.sourceDigest, idempotencyKey: "coexisting-scheduled-submit" });
    await command(f, { ...await recordInput(f, "grandfather-cash", 500), vendorPaymentRequestId: "old-approved" });
    expect((await service.history(f.finance, f.projectId)).items[0]?.vendorPaymentRequestId).toBe("old-approved");
    const remainingReserved = await lcTransaction(async session => reservedMilestoneCash(f.projectId, f.orderId, "advance", await paymentRows(f.projectId, f.orderId, session), session, undefined, "old-approved"));
    expect(remainingReserved).toBe(29000);

    await expect(command(f, { ...await recordInput(f, "admin-grandfather-cash", 100), vendorPaymentRequestId: "old-approved" }, f.admin)).rejects.toMatchObject({ status: 409 });
  });

  it("serializes concurrent payments against one approved ceiling and rejects stale revisions", async () => {
    const f = await fixture("cash-race"); await ready(f); const row = await approved(f, 10000);
    const one = await recordInput(f, "race-one", 7000), two = await recordInput(f, "race-two", 7000);
    const current = await order(f);
    const results = await Promise.allSettled([one, two].map((input, index) => service.command(f.finance, f.projectId, { ...input, orderId: f.orderId, expectedVersion: current.version, sourceDigest: current.sourceDigest, idempotencyKey: `cash-race-${index}`, procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId })));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((await requests.list(f.finance, f.projectId)).items[0]?.paidPaise).toBe(7000);
    const changed = await requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, orderId: f.orderId, milestoneId: row.milestoneId, amountPaise: 11000, dueDate: row.dueDate, reason: "Updated cash ceiling", expectedVersion: row.version, sourceDigest: row.currentSourceDigest, idempotencyKey: "revise-after-race" });
    expect(changed.approvalStatus).toBe("draft");
    await expect(command(f, { ...await recordInput(f, "old-link-after-revision", 1000), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId })).rejects.toMatchObject({ status: 409 });
  });
  it("does not exclude a non-PMC issued order because another approved estimate scope is PMC", async () => {
    const f = await fixture("second-approved-scope"); await ready(f);
    const estimate = await EstimateModel.collection.findOne({ _id: `${f.projectId}-estimate` });
    const round = await EstimateClientReviewRoundModel.collection.findOne({ _id: `${f.projectId}-review` });
    await EstimateModel.collection.insertOne({ ...estimate, _id: "second-pmc-estimate", clientDecisionAt: new Date(lifecycleAt.getTime() - 1000), lineItems: [{ ...f.lines[0], pricingMode: "pmc" }] } as any);
    await EstimateClientReviewRoundModel.collection.insertOne({ ...round, _id: "second-pmc-round", estimateId: "second-pmc-estimate", decidedAt: new Date(lifecycleAt.getTime() - 1000), estimateSnapshot: { ...round!.estimateSnapshot, lineItems: [{ ...f.lines[0], pricingMode: "pmc" }] } } as any);
    expect((await requests.list(f.buyer, f.projectId)).eligible).toBe(true);
    expect((await order(f)).procurementMilestoneRequestRequired).toBe(true);
  });

  it("does not withdraw a fully settled approval into an unpayable draft", async () => {
    const f = await fixture("fully-settled"); await ready(f); let row = await approved(f);
    await command(f, { ...await recordInput(f, "fully-settled-cash", row.amountPaise), procurementMilestoneRequestId: row.id, procurementMilestoneRequestRevisionId: row.revisionId });
    row = (await requests.list(f.buyer, f.projectId)).items[0]!;
    expect(row.canEdit).toBe(false);
    await expect(requests.command(f.buyer, f.projectId, { action: "update", requestId: row.id, orderId: f.orderId, milestoneId: row.milestoneId, amountPaise: row.amountPaise, dueDate: row.dueDate, reason: "Cannot withdraw paid approval", expectedVersion: row.version, sourceDigest: row.currentSourceDigest, idempotencyKey: "no-paid-draft" })).rejects.toMatchObject({ status: 409 });
    expect((await requests.list(f.finance, f.projectId)).items[0]?.approvalStatus).toBe("approved");
  });

});

const certifications = createAdminMilestoneCertificationService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
async function adminCertificationFixture(suffix: string, legacy = false) {
  const f = await fixture(suffix, 60000, legacy);
  await ProjectPaymentCertificationModel.deleteMany({ orderId: f.orderId });
  await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: f.proposalId }, { $set: { "milestones.0.reviewerSlots": ["procurement", "finance_head"] } });
  await UserModel.deleteOne({ _id: f.finance.id });
  let row = await scheduledDraft(f);
  row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `admin-submit-${++key}` });
  return { f, row };
}
describe("request-scoped invoice review", () => {
  it("allows request-scoped Admin invoice review with actual actor and denies cross-actor replay", async () => {
    const { f, row } = await adminCertificationFixture("authority-invoice");
    await ProcurementBasketInvoiceAssessmentModel.deleteMany({ orderId: f.orderId });
    await ProcurementBasketInvoiceAssessmentRevisionModel.deleteMany({ orderId: f.orderId });
    const invoices = createProjectPurchaseOrderInvoiceAssessmentService({ audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    const scope = { projectId: f.projectId, requestId: row.id };
    const read = await invoices.get(f.admin, "ignored-order", scope);
    expect(read.order.id).toBe(f.orderId); expect(read.assessment).toBeNull(); expect(read.canEdit).toBe(true); expect(read.readOnlyReason).toBeNull();
    const input = { expectedVersion: 0, idempotencyKey: "admin-invoice-review", invoiceNumber: "TEST-INV", invoiceDate: "2026-11-26", invoiceEvidenceReference: "Synthetic invoice evidence", invoiceTotalPaise: 60000, tdsBasisPaise: 60000, tdsRateBasisPoints: 1000, withholdingEffectiveDate: "2026-11-26", withholdingRuleReference: "Test withholding rule", reason: "Admin reviewed the synthetic vendor invoice" };
    const saved = await invoices.save(f.admin, "ignored-order", input, scope);
    expect(saved.assessedById).toBe(f.admin.id); expect(saved.netPayablePaise).toBe(54000);
    expect(await invoices.save(f.admin, "ignored-order", input, scope)).toEqual(saved);
    const other = lifecycleActor("invoice-other-admin", "super_admin");
    await UserModel.collection.insertOne({ _id: other.id, role: other.role, name: other.name, active: true, deletedAt: null } as any);
    await expect(invoices.save(other, "ignored-order", input, scope)).rejects.toMatchObject({ status: 409 });
    await expect(invoices.get(f.admin, f.orderId)).rejects.toMatchObject({ status: 403 });
    await ProcurementMilestonePaymentRequestModel.collection.updateOne({ _id: row.id }, { $set: { orderRevisionId: "old-revision" } });
    await expect(invoices.get(f.admin, "ignored-order", scope)).rejects.toMatchObject({ status: 409 });
    await expect(invoices.save(f.admin, "ignored-order", { ...input, idempotencyKey: "stale-request-assessment", expectedVersion: 1 }, scope)).rejects.toMatchObject({ status: 409 });
    await ProcurementMilestonePaymentRequestModel.collection.updateOne({ _id: row.id }, { $set: { orderRevisionId: f.revisionId } });
    await ProjectModel.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    const completed = await invoices.get(f.admin, "ignored-order", scope);
    expect(completed.canEdit).toBe(false);
    expect(completed.readOnlyReason).toBe("This project is signed off. Its procurement records are read-only.");
    await expect(invoices.save(f.admin, "ignored-order", { ...input, idempotencyKey: "completed-project-assessment", expectedVersion: 1 }, scope)).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementBasketInvoiceAssessmentRevisionModel.countDocuments({ orderId: f.orderId })).toBe(1);

  });
});

async function inlineFixture(suffix: string, historical = false, milestoneId = "advance") {
  const f = await fixture(suffix, 60000, historical);
  await ProcurementBasketInvoiceAssessmentModel.deleteMany({ orderId: f.orderId });
  await ProcurementBasketInvoiceAssessmentRevisionModel.deleteMany({ orderId: f.orderId });
  await ProjectPaymentCertificationModel.deleteMany({ orderId: f.orderId });
  const prep = await requests.preparation(f.buyer, f.projectId, f.orderId, milestoneId);
  let row = await requests.command(f.buyer, f.projectId, { action: "create", amountKind: "scheduled_gross_v1", preparationDigest: prep.preparationDigest, orderId: f.orderId, milestoneId, amountPaise: prep.opportunity.grossPaise, dueDate: "2026-11-26", reason: "Exact issued payment schedule", expectedVersion: 0, sourceDigest: prep.opportunity.sourceDigest, idempotencyKey: `inline-create-${suffix}` });
  row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `inline-submit-${suffix}` });
  const recorded = await recordInput(f, `inline-payment-${suffix}`, row.amountPaise, milestoneId);
  return { f, row, input: { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: 0, sourceDigest: row.sourceDigest, idempotencyKey: `inline-command-${suffix}`, transactionId: recorded.transactionId, amountPaise: recorded.amountPaise, paidAt: recorded.paidAt, method: recorded.method, reference: recorded.reference, evidenceIds: recorded.evidenceIds, reason: "Reviewed requested payment and completed transfer" } };
}
describe("direct non-PMC payment approval", () => {
  it("ignores reviewer churn without fake certification and approves an advance inline as Admin with vendor acknowledgement", async () => {
    const { f, row, input } = await inlineFixture("direct-admin");
    const before = await lcTransaction(session => readPaymentSource(f.projectId, f.orderId, session));
    await UserModel.deleteOne({ _id: f.finance.id });
    await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: f.proposalId }, { $set: { "milestones.0.reviewerSlots": ["program_manager", "designer", "procurement", "finance_head"] } });
    const after = await lcTransaction(session => readPaymentSource(f.projectId, f.orderId, session));
    expect(after.digest).toBe(before.digest);
    expect(after.milestones[0]).toMatchObject({ certified: false, certificationStatus: "not_required", token: null });
    const detail = await requests.detail(f.admin, f.projectId, row.id);
    expect(detail.paymentReview).toMatchObject({ requirements: { authorization: "schedule", opening: false }, actions: { approve: true, approveAndRecord: true } });
    const value = input;
    const paid = await requests.approveAndRecord(f.admin, f.projectId, row.id, value);
    expect(paid.request.status).toBe("paid_awaiting_acknowledgement");
    expect(await requests.approveAndRecord(f.admin, f.projectId, row.id, value)).toEqual(paid);
    expect(await ProjectPaymentCertificationModel.countDocuments({ orderId: f.orderId })).toBe(0);
    expect((await ProcurementPaymentAuthorizationModel.findOne({ orderId: f.orderId }).lean())?.authorizedById).toBe(f.admin.id);
    const vendor = { ...lifecycleActor("direct-ack-vendor", "vendor"), vendorId: f.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    const checks = createVendorPaymentChecksService({ storage: {} as FileStorage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
    await expect(checks.acknowledge(f.admin, input.transactionId, { idempotencyKey: "direct-invalid-ack" })).rejects.toMatchObject({ status: 404 });
    await checks.acknowledge(vendor, input.transactionId, { idempotencyKey: "direct-valid-ack" });
    expect((await requests.detail(f.admin, f.projectId, row.id)).request.status).toBe("acknowledged");
  });
  it("rolls back inline opening/date/authorization/approval on bad receipt, then accepts the same evidence retry", async () => {
    const { f, row, input } = await inlineFixture("direct-opening", true);
    const financialReview = { opening: { confirmed: true, reconciliationId: "direct-opening-review", evidenceIds: [], balances: f.milestones.map(m => ({ milestoneId: m.id, amountPaise: 0 })) }, advanceWithholdingPaise: 0 };
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, financialReview, evidenceIds: ["missing-proof"] })).rejects.toMatchObject({ status: 409 });
    for (const model of [ProcurementPaymentAccountModel, ProcurementPaymentAuthorizationModel, ProcurementPaymentObligationModel, ProcurementPaymentReconciliationModel, ProcurementMilestonePaymentRequestDecisionModel]) expect(await model.countDocuments({ projectId: f.projectId })).toBe(0);
    expect((await ProcurementMilestonePaymentRequestModel.findById(row.id).lean())?.approvalStatus).toBe("pending");
    expect(await ProcurementLifecycleEvidenceModel.countDocuments({ _id: input.evidenceIds[0] })).toBe(1);
    const result = await requests.approveAndRecord(f.admin, f.projectId, row.id, { ...input, financialReview });
    expect(result.request.paidPaise).toBe(30000);
    expect(await ProcurementPaymentReconciliationModel.countDocuments({ projectId: f.projectId })).toBe(1);
  });
  it("allows scoped Finance to approve and record exact invoice net without an additional approval and isolates projects", async () => {
    const { f, row, input } = await inlineFixture("direct-finance", false, "final");
    const other = await fixture("direct-foreign", 100000);
    const financialReview = { invoiceAssessment: { expectedVersion: 0, invoiceNumber: "DIRECT-INVOICE", invoiceDate: "2026-11-26", invoiceEvidenceReference: "Reviewed invoice reference", invoiceTotalPaise: 60000, tdsBasisPaise: 60000, tdsRateBasisPoints: 1000, withholdingEffectiveDate: "2026-11-26", withholdingRuleReference: "Reviewed withholding rule", reason: "Finance reviewed the complete vendor invoice" }, invoiceAllocations: f.milestones.map(m => ({ milestoneId: m.id, grossPaise: m.amountPaise, withholdingPaise: m.amountPaise / 10 })) };
    await expect(requests.approveAndRecord(other.finance, f.projectId, row.id, { ...input, financialReview })).rejects.toMatchObject({ status: 404 });
    await expect(requests.approveAndRecord(f.finance, f.projectId, row.id, { ...input, financialReview })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementBasketInvoiceAssessmentModel.countDocuments({ orderId: f.orderId })).toBe(0);
    const approved = await requests.decide(f.finance, f.projectId, row.id, { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: 0, sourceDigest: row.sourceDigest, idempotencyKey: "direct-finance-approve", decision: "approve", reason: "Reviewed invoice net payable", financialReview });
    expect(approved.approvalStatus).toBe("approved");
    const detail = await requests.detail(f.finance, f.projectId, row.id);
    expect(detail.paymentReview).toMatchObject({ recordAmountPaise: 27000, requirements: { authorization: "reuse" }, actions: { record: false } });
    const { amountPaise: _amount, paidAt: _date, reason: _reason, ...compactInput } = input;
    await expect(requests.recordPayment(f.finance, f.projectId, row.id, { ...compactInput, expectedVersion: approved.version, expectedPaymentVersion: detail.paymentReview!.expectedPaymentVersion, sourceDigest: detail.paymentReview!.sourceDigest, idempotencyKey: "direct-finance-compact" })).rejects.toMatchObject({ status: 409 });
    await expect(requests.recordPayment(f.finance, f.projectId, row.id, { ...compactInput, financialReview: {}, expectedVersion: approved.version, expectedPaymentVersion: detail.paymentReview!.expectedPaymentVersion, sourceDigest: detail.paymentReview!.sourceDigest, idempotencyKey: "direct-finance-compact-empty-review" })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementPaymentTransactionModel.countDocuments({ orderId: f.orderId })).toBe(0);
    const result = await requests.recordPayment(f.finance, f.projectId, row.id, { ...input, expectedVersion: approved.version, expectedPaymentVersion: detail.paymentReview!.expectedPaymentVersion, sourceDigest: detail.paymentReview!.sourceDigest, amountPaise: 27000, idempotencyKey: "direct-finance-record" });
    expect(result.request.status).toBe("paid_awaiting_acknowledgement");
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(1);
    expect((await ProcurementPaymentTransactionModel.findById(input.transactionId).lean())?.actorId).toBe(f.finance.id);
  });
  it("serializes Finance and Admin competing combined actions without double payment", async () => {
    const { f, row, input } = await inlineFixture("direct-race");
    const value = { ...input, financialReview: { advanceWithholdingPaise: 0 } };
    const result = await Promise.allSettled([requests.approveAndRecord(f.admin, f.projectId, row.id, value), requests.approveAndRecord(f.finance, f.projectId, row.id, { ...value, idempotencyKey: "direct-race-finance" })]);
    expect(result.filter(item => item.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ orderId: f.orderId })).toBe(1);
    expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(1);
  });
  it("requires explicit current financial proof for historical requests without original submission authorization", async () => {
    const f = await fixture("direct-legacy"); await ready(f);
    let row = await draft(f, 27000);
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: "legacy-proof-submit" });
    await ProcurementMilestonePaymentRequestRevisionModel.collection.updateOne({ _id: row.revisionId }, { $set: { sourceDigest: "a".repeat(64) } });
    const { ProcurementMilestonePaymentRequestSubmissionModel } = await import("../src/models/ProcurementMilestonePaymentRequest.js");
    await ProcurementMilestonePaymentRequestSubmissionModel.deleteMany({ requestId: row.id });
    const detail = await requests.detail(f.admin, f.projectId, row.id);
    expect(detail.paymentReview!.requirements.legacySource).toBe(true);
    const input = { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: detail.paymentReview!.expectedPaymentVersion, sourceDigest: detail.paymentReview!.sourceDigest, decision: "approve", reason: "Explicit current historical review", idempotencyKey: "legacy-explicit-review" };
    await expect(requests.decide(f.admin, f.projectId, row.id, input)).rejects.toMatchObject({ status: 409 });
    expect((await requests.decide(f.admin, f.projectId, row.id, { ...input, financialReview: { legacySourceConfirmed: true, legacyPreparationDigest: detail.paymentReview!.currentPreparationDigest } })).approvalStatus).toBe("approved");
    expect((await ProcurementMilestonePaymentRequestRevisionModel.findById(row.revisionId).lean())?.sourceDigest).toBe("a".repeat(64));
    await AiEstimatorKnowledgeVendorModel.collection.updateOne({ _id: f.vendorId }, { $set: { "procurementProfile.bankAccount.accountNumber": "98765432" }, $inc: { version: 1 } });
    const changed = await requests.detail(f.admin, f.projectId, row.id);
    expect(changed.paymentReview!.requirements.legacySource).toBe(true);
    const receipt = await recordInput(f, "legacy-reviewed-payment", 27000);
    const paymentInput = { expectedVersion: changed.request.version, requestRevisionId: row.revisionId, expectedPaymentVersion: changed.paymentReview!.expectedPaymentVersion,
      sourceDigest: changed.paymentReview!.sourceDigest, idempotencyKey: "legacy-reviewed-payment", transactionId: receipt.transactionId, amountPaise: 27000,
      paidAt: receipt.paidAt, method: receipt.method, reference: receipt.reference, evidenceIds: receipt.evidenceIds, reason: "Reviewed changed beneficiary for historical payment" };
    await expect(requests.recordPayment(f.admin, f.projectId, row.id, { ...paymentInput, financialReview: { legacySourceConfirmed: true, legacyPreparationDigest: detail.paymentReview!.currentPreparationDigest } })).rejects.toMatchObject({ status: 409 });
    const paid = await requests.recordPayment(f.admin, f.projectId, row.id, { ...paymentInput, financialReview: { legacySourceConfirmed: true, legacyPreparationDigest: changed.paymentReview!.currentPreparationDigest } });
    expect(paid.request.paidPaise).toBe(27000);
    expect((await requests.detail(f.admin, f.projectId, row.id)).paymentReview!.requirements.legacySource).toBe(false);

  });
});

it("records an approved unpaid request with missing authorization using its fixed approved cash amount", async () => {
  const { f, row, input } = await combinedFixture("approved-inline-setup");
  const approved = await requests.decide(f.admin, f.projectId, row.id, { expectedVersion: row.version, sourceDigest: row.sourceDigest,
    idempotencyKey: "approved-before-setup", decision: "approve", reason: "Approved current issued request" });
  await ProcurementPaymentAccountModel.updateOne({ projectId: f.projectId, orderId: f.orderId }, { $set: { currentAuthorizationId: null }, $inc: { version: 1 } });
  const detail = await requests.detail(f.admin, f.projectId, row.id);
  expect(detail.paymentReview).toMatchObject({ recordAmountPaise: 30000, requirements: { authorization: "invoice" }, actions: { record: true } });
  const result = await requests.recordPayment(f.admin, f.projectId, row.id, { ...input, expectedVersion: approved.version,
    expectedPaymentVersion: detail.paymentReview!.expectedPaymentVersion, sourceDigest: detail.paymentReview!.sourceDigest, idempotencyKey: "approved-setup-record" });
  expect(result.request.paidPaise).toBe(30000);
  expect(await ProcurementMilestonePaymentRequestDecisionModel.countDocuments({ requestId: row.id })).toBe(1);
});


describe("compact phase payments", () => {
  async function nativeFixture(suffix: string) {
    const f = await fixture(suffix);
    await ProcurementLifecycleStateModel.deleteMany({ projectId: f.projectId });
    await ProcurementBasketInvoiceAssessmentModel.deleteMany({ projectId: f.projectId });
    await ProcurementBasketInvoiceAssessmentRevisionModel.deleteMany({ projectId: f.projectId });
    const awardId = `${f.orderId}-award`, digest = lcDigest({ issued: f.orderId });
    const issueKey = createHash("sha256").update(JSON.stringify({ awardId, proposalRevisionId: f.proposalId, orderId: f.orderId })).digest("hex");
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { approvedRevision: 1, approvedAt: lifecycleAt, createIdempotencyKey: issueKey, createRequestDigest: digest, decisions: [{ decision: "approve", revisionId: f.revisionId, revision: 1, idempotencyKey: issueKey, requestDigest: digest }] } });
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { revision: 1, submittedAt: lifecycleAt, idempotencyKey: issueKey, requestDigest: digest } });
    await ProcurementBasketAwardModel.collection.updateOne({ _id: awardId }, { $set: { issueRequestDigest: digest } });
    return f;
  }
  async function compact(f: Fixture, milestoneId: string) {
    const prep = await requests.preparation(f.buyer, f.projectId, f.orderId, milestoneId);
    let row = await requests.command(f.buyer, f.projectId, { action: "create", amountKind: "scheduled_gross_v1", preparationDigest: prep.preparationDigest, orderId: f.orderId, milestoneId, amountPaise: prep.opportunity.grossPaise, dueDate: "2026-11-26", reason: "Scheduled phase", expectedVersion: 0, sourceDigest: prep.opportunity.sourceDigest, idempotencyKey: `compact-create-${++key}` });
    row = await requests.command(f.buyer, f.projectId, { action: "submit", requestId: row.id, expectedVersion: row.version, sourceDigest: row.sourceDigest, idempotencyKey: `compact-submit-${++key}` });
    const payment = await order(f);
    const record = await recordInput(f, `compact-payment-${++key}`, row.amountPaise, milestoneId);
    const input = { expectedVersion: row.version, requestRevisionId: row.revisionId, expectedPaymentVersion: payment.version, sourceDigest: row.sourceDigest, idempotencyKey: `compact-pay-${++key}`, transactionId: record.transactionId, method: record.method, reference: record.reference, evidenceIds: record.evidenceIds };
    return { row, input };
  }
  it("pays native issued advance and later phases at the exact amount without lifecycle setup or invoice entry", async () => {
    const f = await nativeFixture("compact-native");
    const first = await compact(f, "advance");
    expect((await requests.detail(f.admin, f.projectId, first.row.id)).paymentReview?.actions.approveAndRecord).toBe(true);
    const result = await requests.approveAndRecord(f.admin, f.projectId, first.row.id, first.input);
    expect(result).toMatchObject({ amountPaise: 30000, paidAt: lifecycleAt.toISOString() });
    expect(await requests.approveAndRecord(f.admin, f.projectId, first.row.id, first.input)).toEqual(result);
    let payment = await order(f);
    expect(payment.milestones.find(row => row.id === "advance")).toMatchObject({ paidPaise: 30000, scheduledRemainingPaise: 0 });
    expect(payment.milestones.find(row => row.id === "final")).toMatchObject({ paidPaise: 0, scheduledRemainingPaise: 30000 });
    const second = await compact(f, "final");
    await requests.approveAndRecord(f.finance, f.projectId, second.row.id, second.input);
    payment = await order(f);
    expect(payment.paidPaise).toBe(60000);
    expect(payment.milestones.find(row => row.id === "final")?.scheduledRemainingPaise).toBe(0);
    expect(await ProcurementLifecycleStateModel.countDocuments({ projectId: f.projectId })).toBe(0);
    expect(await ProcurementBasketInvoiceAssessmentModel.countDocuments({ projectId: f.projectId })).toBe(0);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ projectId: f.projectId })).toBe(2);
  });
  it("keeps explicit unknown and historical evidence unknown, without leaking another order history", async () => {
    const f = await nativeFixture("compact-unknown");
    const other = await siblingOrder(f, "other-history", 84000);
    await VendorPaymentRequestModel.collection.insertOne({ _id: "other-payment", idempotencyKey: "other-payment", projectId: f.projectId, orderId: other.orderId, amountPaise: 7000 } as any);
    expect((await order(f)).openingConfirmed).toBe(true);
    await VendorPaymentRequestModel.collection.insertOne({ _id: "native-prior-payment", idempotencyKey: "native-prior-payment", projectId: f.projectId, orderId: f.orderId, amountPaise: 3000 } as any);
    expect((await order(f)).openingConfirmed).toBe(false);
    expect((await order(f)).milestones[0]?.scheduledRemainingPaise).toBeNull();
    await VendorPaymentRequestModel.deleteOne({ _id: "native-prior-payment" });
    await ProcurementPaymentAccountModel.collection.insertOne({ _id: "native-unknown-account", projectId: f.projectId, orderId: f.orderId, version: 1, openingConfirmed: false, openingBalances: [] } as any);
    expect((await order(f)).openingConfirmed).toBe(false);
    await ProcurementPaymentAccountModel.deleteOne({ _id: "native-unknown-account" });
    await ProcurementPaymentAuthorizationModel.collection.insertOne({ _id: "orphan-native-authorization", projectId: f.projectId, orderId: f.orderId, allocations: [] } as any);
    expect((await order(f)).openingConfirmed).toBe(false);
  });
  it("does not erase recorded deductions to make a compact scheduled payment fit", async () => {
    const f = await fixture("compact-deduction");
    await ready(f);
    const { row, input } = await compact(f, "advance");
    expect((await requests.detail(f.admin, f.projectId, row.id)).paymentReview?.actions.approveAndRecord).toBe(false);
    await expect(requests.approveAndRecord(f.admin, f.projectId, row.id, input)).rejects.toThrow();
    expect((await order(f)).withholdingPaise).toBe(6000);
    expect(await ProcurementPaymentTransactionModel.countDocuments({ projectId: f.projectId })).toBe(0);
  });
});
