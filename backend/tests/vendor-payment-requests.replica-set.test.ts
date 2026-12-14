import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { seedLifecycleFixture, lifecycleActor, lifecycleAt } from "./fixtures/procurement-lifecycle.js";
import { createVendorPaymentRequestsService } from "../src/services/vendor-payment-requests.service.js";
import { createProcurementPaymentsService } from "../src/services/procurement-payments.service.js";
import { createPmcClientPaymentsService } from "../src/services/pmc-client-payments.service.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { buildIssuedPmcRouting, resolvePmcOrderRouting } from "../src/services/pmc-client-payments/source.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { readPaymentCertificationSource } from "../src/services/project-manager/vendors.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementBasketInvoiceAssessmentModel, ProcurementBasketInvoiceAssessmentRevisionModel } from "../src/models/ProcurementBasketInvoiceAssessment.js";
import { ProcurementLifecycleStateModel } from "../src/models/ProcurementLifecycleState.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProjectPaymentCertificationModel } from "../src/models/ProjectPaymentCertification.js";
import { ProcurementPaymentTransactionModel } from "../src/models/ProcurementPaymentTransaction.js";
import { VendorPaymentRequestModel } from "../src/models/VendorPaymentRequest.js";
import { PmcPaymentRequestModel } from "../src/models/PmcPaymentRequest.js";
import { PmcPaymentReceiptModel } from "../src/models/PmcPaymentReceipt.js";
import { PmcPaymentDecisionModel } from "../src/models/PmcPaymentDecision.js";
import { ChatNotificationModel } from "../src/models/ChatNotification.js";
import { UserModel } from "../src/models/User.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import type { FileStorage } from "../src/storage/storage.js";
import type { ValidatedUpload } from "../src/middleware/upload.js";

vi.mock("../src/services/vendor-readiness.service.js", () => ({ vendorActivation: vi.fn(async () => ({ lifecycleStatus: "active", effectiveStatus: "active", gates: { vendorSelfKpiComplete: true, procurementKpiComplete: true } })) }));
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let serial = 0;
const audit = createAuditService(createMemoryRepository());
const deps = { audit, now: () => lifecycleAt };
const requests = createVendorPaymentRequestsService(deps);
const finance = createProcurementPaymentsService(deps);
const blobs = new Map<string, Buffer>();
const storage = { save: async ({ data }: { data: Buffer }) => { const reference = `test-blob-${++serial}`; blobs.set(reference, data); return { reference }; }, read: async (reference: string) => blobs.get(reference)!, delete: async (reference: string) => { blobs.delete(reference); } } as FileStorage;
const pmc = createPmcClientPaymentsService({ ...deps, storage });
beforeAll(async () => { replica = await startMongoReplicaSet("vendor-payment-requests"); for (const model of [VendorPaymentRequestModel, PmcPaymentRequestModel, PmcPaymentReceiptModel, PmcPaymentDecisionModel, ProcurementPaymentTransactionModel]) await model.syncIndexes(); }, 120000);
beforeEach(async () => { await replica.clear(); blobs.clear(); serial = 0; });
afterAll(async () => { await replica?.stop(); });

async function fixture(suffix: string, mode: "pmc" | "finance" | "mixed", total = 60000, withholding = 0) {
  const f = await seedLifecycleFixture(suffix);
  const amounts = [total / 6, total / 3, total / 2];
  const lines = f.lines.map((line, i) => ({ ...line, pricingMode: mode === "pmc" || mode === "mixed" && i !== 1 ? "pmc" : "sub_vendor", amountPaise: amounts[i], pmcVendorPayable: mode !== "finance", pmcPaymentSplit: { version: 2, marginBps: 1000, vendorAmountPaise: amounts[i], lisnoAmountPaise: amounts[i]! / 10, estimatedValuePaise: amounts[i]! * 1.1, vendorPayablePaise: amounts[i], lisnoPayablePaise: amounts[i]! / 10, totalPayablePaise: amounts[i]! * 1.1, taxBasis: { subtotalPaise: amounts[i]! * 1.1, gstPaise: 0 } } }));
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { "estimateSnapshot.lineItems": lines } });
  const revision = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: f.revisionId });
  const awardId = `${f.orderId}-award`, proposalId = `${awardId}-proposal`, assessmentId = `${f.orderId}-assessment`, assessmentRevisionId = `${assessmentId}-revision`;
  const milestones = [{ id: "advance", name: "Advance", amountPaise: total / 2, basisPoints: 5000, reviewerSlots: ["procurement"] }, { id: "final", name: "Final", amountPaise: total / 2, basisPoints: 5000, reviewerSlots: ["procurement"] }];
  await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { version: 1, tenderAwardId: awardId, approvedTotalPaise: total } });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { tenderAwardId: awardId, orderNumber: `PO-${suffix}`, netPaise: total, gstPaise: 0, totalPaise: total, lines: revision!.lines.map((line: any, i: number) => ({ ...line, estimateId: `${f.projectId}-estimate`, estimateVersion: 1, estimateReviewRoundId: `${f.projectId}-review`, netPaise: amounts[i], gstPaise: 0, totalPaise: amounts[i] })) } });
  await ProcurementBasketAwardModel.collection.insertOne({ _id: awardId, projectId: f.projectId, vendorId: f.vendorId, status: "issued", issuedPurchaseOrderId: f.orderId, currentProposalRevisionId: proposalId } as any);
  await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: proposalId, awardId, projectId: f.projectId, vendorId: f.vendorId, milestones } as any);
  const vendor = { ...lifecycleActor(`vendor-user-${suffix}`, "vendor"), vendorId: f.vendorId };
  await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
  await AiEstimatorKnowledgeVendorModel.collection.insertOne({ _id: f.vendorId, status: "active" } as any);
  if (mode === "mixed") {
    const issued = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
    const routing = await lcTransaction(session => buildIssuedPmcRouting(f.projectId, issued!.lines, milestones, session));
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { pmcPaymentRouting: routing } });
  }
  const financeTotal = mode === "mixed" ? amounts[1]! : total;
  if (mode !== "pmc") {
    await ProcurementBasketInvoiceAssessmentModel.collection.insertOne({ _id: assessmentId, projectId: f.projectId, orderId: f.orderId, currentRevisionId: assessmentRevisionId } as any);
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.insertOne({ _id: assessmentRevisionId, assessmentId, projectId: f.projectId, orderId: f.orderId, awardId, invoiceTotalPaise: financeTotal, tdsPaise: withholding, netPayablePaise: financeTotal - withholding } as any);
    await ProcurementLifecycleStateModel.collection.insertOne({ _id: `${f.projectId}-state`, projectId: f.projectId, version: 1, activatedAt: new Date(lifecycleAt.getTime() - 1000), policy: { timezone: "Asia/Kolkata", reviewIntervalDays: 7, inspectionCount: 2 }, adoption: "new" } as any);
    for (const m of milestones) {
      const source = await lcTransaction(session => readPaymentCertificationSource(f.projectId, f.orderId, m.id, session));
      await ProjectPaymentCertificationModel.collection.insertOne({ _id: `${f.orderId}-cert-${m.id}`, projectId: f.projectId, orderId: f.orderId, orderRevisionId: f.revisionId, proposalRevisionId: proposalId, milestoneId: m.id, amountPaise: m.amountPaise, sourceToken: source.token, status: "certified" } as any);
    }
  }
  return { ...f, vendor, total, milestones, financialMilestones: milestones.map(m => ({ ...m, amountPaise: financeTotal / 2 })), assessmentRevisionId, withholding };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function command(f: Fixture, input: Record<string, unknown>, actor = f.finance) {
  const order = (await finance.list(actor, f.projectId)).items[0]!;
  return finance.command(actor, f.projectId, { orderId: f.orderId, expectedVersion: order.version, sourceDigest: order.sourceDigest, idempotencyKey: `command-key-${++serial}`, ...input });
}
async function ready(f: Fixture) {
  await command(f, { action: "confirm_dates", dates: f.milestones.map(m => ({ milestoneId: m.id, dueDate: "2026-11-28" })), reason: "Confirmed payment schedule" });
  await command(f, { action: "authorize", basis: "invoice", assessmentRevisionId: f.assessmentRevisionId, allocations: f.financialMilestones.map(m => ({ milestoneId: m.id, grossPaise: m.amountPaise, withholdingPaise: f.withholding / 2, netPaise: m.amountPaise - f.withholding / 2 })), reason: "Authorized assessed payment amounts" });
}
async function input(f: Fixture, amountPaise = 4000) {
  const order = (await requests.workspace(f.vendor)).orders[0]!;
  const scope = order.scopes[0]!;
  expect(scope.nextPayments[0]?.canRequest, JSON.stringify(scope.nextPayments[0]?.blockers)).toBe(true);
  return { orderId: order.orderId, orderRevisionId: order.orderRevisionId, sourceDigest: order.sourceDigest, orderLineId: scope.orderLineId, milestoneId: "advance", amountPaise, dueDate: "2026-11-28", idempotencyKey: `request-key-${++serial}` };
}
// Historical requests are immutable fixtures, not new requests through the retired non-PMC vendor path.
async function legacyRequest(f: Fixture, amountPaise = 4000, approvalStatus: "approved" | "pending" = "approved") {
  const source = await lcTransaction(session => resolvePmcOrderRouting(f.projectId, f.orderId, session));
  const id = `historical-request-${++serial}`;
  await VendorPaymentRequestModel.create({ _id: id, projectId: f.projectId, orderId: f.orderId, orderNumber: source.orderNumber,
    orderRevisionId: f.revisionId, orderLineId: source.lines[0]!.orderLineId, sourceLineItemKey: f.lines[0]!.id,
    mainLineId: f.lines[0]!.mainLineId, mainLineName: f.lines[0]!.mainLineName, vendorId: f.vendorId, vendorName: "Synthetic vendor",
    sourceDigest: source.sourceDigest, milestoneId: "advance", milestoneName: "Advance", amountPaise, dueDate: "2026-11-28",
    version: 1, approvalStatus, createdById: f.vendor.id, createdAt: lifecycleAt, idempotencyKey: id, requestDigest: id,
    decision: approvalStatus === "approved" ? { decision: "approve", actorId: f.finance.id, at: lifecycleAt } : null });
  return (await requests.list(f.finance, f.projectId)).items.find(row => row.id === id)!;
}
async function record(f: Fixture, requestId: string | undefined, amount = 1000, actor = f.finance, extra: Record<string, unknown> = {}) {
  const transactionId = `payment-${++serial}`, evidenceId = `${transactionId}-evidence`;
  await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: evidenceId, projectId: f.projectId, entityId: transactionId, purpose: "payment", uploaderId: actor.id, referenceEpoch: 0 } as any);
  return command(f, { action: "record", transactionId, amountPaise: amount, allocations: [{ milestoneId: "advance", amountPaise: amount }], paidAt: lifecycleAt.toISOString(), method: "bank_transfer", reference: transactionId, evidenceIds: [evidenceId], ...(requestId ? { vendorPaymentRequestId: requestId } : {}), ...extra }, actor);
}
function upload(): ValidatedUpload { const data = Buffer.from("synthetic receipt"); return { data, extension: ".png", mimeType: "image/png", originalFilename: "receipt.png", sizeBytes: data.length }; }

describe("vendor awarded payment requests", () => {
  it("retains independently validated award totals when PMC setup is incomplete without enabling requests", async () => {
    const f = await fixture("incomplete-display", "pmc");
    const payload = await input(f);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $unset: { "estimateSnapshot.lineItems.0.pmcPaymentSplit": "" } });
    const view = await requests.workspace(f.vendor);
    expect(view.summary).toEqual({ incompleteOrderCount: 1, approvedTotalPaise: 60000, paidPaise: null, balancePaise: null, knownPaidPaise: null, paidKnownOrderCount: 0, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: null });
    expect(view.orders[0]).toMatchObject({ projectStatus: "active", awardAvailable: true, approvedTotalPaise: 60000, paidPaise: null, balancePaise: null, sourceAvailable: false, scopes: [] });
    expect(view.orders[0]!.issuedLines).toHaveLength(3);
    expect(view.orders[0]!.issuedLines.map(l => l.approvedTotalPaise)).toEqual([10000, 20000, 30000]);
    await expect(requests.request(f.vendor, f.projectId, payload)).rejects.toMatchObject({ status: 409 });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $unset: { "estimateSnapshot.lineItems.0.mainLineId": "" } });
    const fallback = (await requests.workspace(f.vendor)).orders[0]!;
    expect(fallback.issuedLines[0]).toMatchObject({ mainLineId: null, mainLineName: null, itemName: view.orders[0]!.issuedLines[0]!.itemName, approvedTotalPaise: 10000 });
    expect(fallback.scopes).toEqual([]);
  });

  it("keeps multiple unequal issued orders in one project independent and reports incomplete coverage", async () => {
    const f = await fixture("multiple-display", "pmc");
    const order = await ProjectPurchaseOrderModel.collection.findOne({ _id: f.orderId });
    const revision = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: f.revisionId });
    const secondOrder = `${f.orderId}-second`, secondRevision = `${f.revisionId}-second`, secondAward = `${f.orderId}-award-second`;
    await ProjectPurchaseOrderModel.collection.insertOne({ ...order!, _id: secondOrder, orderNumber: "WO-SECOND", approvedRevisionId: secondRevision, approvedTotalPaise: 120000, tenderAwardId: secondAward });
    await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...revision!, _id: secondRevision, orderId: secondOrder, orderNumber: "WO-SECOND", tenderAwardId: secondAward, netPaise: 120000, totalPaise: 120000,
      lines: revision!.lines.map((l: any) => ({ ...l, netPaise: l.netPaise * 2, totalPaise: l.totalPaise * 2 })) });
    await ProcurementBasketAwardModel.collection.insertOne({ _id: secondAward, projectId: f.projectId, vendorId: f.vendorId, status: "issued", issuedPurchaseOrderId: secondOrder });
    const view = await requests.workspace(f.vendor);
    expect(view.orders.map(o => o.approvedTotalPaise)).toEqual([60000, 120000]);
    expect(view.orders.map(o => o.projectId)).toEqual([f.projectId, f.projectId]);
    expect(view.summary).toMatchObject({ approvedTotalPaise: 180000, incompleteOrderCount: 1, paidPaise: null, knownPaidPaise: 0, paidKnownOrderCount: 1, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: 180000 });
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: secondRevision }, { $set: { vendorId: "wrong-vendor" } });
    const broken = await requests.workspace(f.vendor);
    expect(broken.orders[0]!.approvedTotalPaise).toBe(60000);
    expect(broken.orders[1]).toMatchObject({ awardAvailable: false, approvedTotalPaise: null, issuedLines: [] });
    expect(broken.summary.approvedTotalPaise).toBeNull();
    expect(broken.summary).toMatchObject({ knownPaidPaise: 0, paidKnownOrderCount: 1, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: null });
  });

  it("shows unequal awarded scopes before receipts and preserves vendor isolation", async () => {
    const a = await fixture("a", "pmc"), b = await fixture("b", "pmc", 120000);
    expect((await requests.workspace(a.vendor)).summary).toEqual({ incompleteOrderCount: 0, approvedTotalPaise: 60000, paidPaise: 0, balancePaise: 60000, knownPaidPaise: 0, paidKnownOrderCount: 1, paidUnknownOrderCount: 0, balanceAfterKnownPaymentsPaise: 60000 });
    expect((await requests.workspace(b.vendor)).summary.approvedTotalPaise).toBe(120000);
    const payload = await input(a);
    await expect(requests.request(b.vendor, a.projectId, payload)).rejects.toMatchObject({ status: 404 });
    // Project access through another own order does not grant access to this order.
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "other-owned-order", projectId: a.projectId, vendorId: b.vendorId, approvedRevisionId: "other-revision" } as any);
    await expect(requests.request(b.vendor, a.projectId, payload)).rejects.toMatchObject({ status: 404 });
  });
  it("shows confirmed paid across owned projects while incomplete orders and foreign vendors remain separate", async () => {
    const a = await fixture("coverage-paid", "pmc"), b = await fixture("coverage-unknown", "pmc", 120000), foreign = await fixture("coverage-foreign", "pmc", 240000);
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: b.orderId }, { $set: { vendorId: a.vendorId } });
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: b.revisionId }, { $set: { vendorId: a.vendorId } });
    await ProcurementBasketAwardModel.collection.updateOne({ _id: `${b.orderId}-award` }, { $set: { vendorId: a.vendorId } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${b.projectId}-review` }, { $unset: { "estimateSnapshot.lineItems.0.pmcPaymentSplit": "" } });
    const created = await requests.request(a.vendor, a.projectId, await input(a));
    let current = await pmc.decide(a.client, a.projectId, created.id, { expectedVersion: created.version, sourceDigest: created.sourceDigest, decision: "approve", idempotencyKey: "coverage-approve" });
    current = await pmc.submit(a.client, a.projectId, created.id, { expectedVersion: current.version, sourceDigest: current.sourceDigest, amountPaise: 1000, paidOn: "2026-11-27", method: "upi", reference: "coverage-paid", idempotencyKey: "coverage-receipt" }, upload());
    const pendingView = await requests.workspace(a.vendor);
    expect(pendingView.summary.knownPaidPaise).toBe(0);
    const receipt = current.receipts[0]!;
    await pmc.acknowledge(a.vendor, receipt.id, { expectedVersion: receipt.version, expectedRequestVersion: current.version, idempotencyKey: "coverage-acknowledge" });
    const view = await requests.workspace(a.vendor);
    expect(view.orders).toHaveLength(2);
    expect(new Set(view.orders.map(order => order.projectId))).toEqual(new Set([a.projectId, b.projectId]));
    expect(view.summary).toEqual({ approvedTotalPaise: 180000, paidPaise: null, balancePaise: null, incompleteOrderCount: 1, knownPaidPaise: 1000, paidKnownOrderCount: 1, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: 179000 });
    expect(view.orders.find(order => order.orderId === a.orderId)).toMatchObject({ paidPaise: 1000, balancePaise: 59000 });
    expect(view.orders.find(order => order.orderId === b.orderId)).toMatchObject({ paidPaise: null, balancePaise: null, sourceAvailable: false, scopes: [] });
    expect((await requests.workspace(foreign.vendor)).summary).toMatchObject({ approvedTotalPaise: 240000, knownPaidPaise: 0, paidKnownOrderCount: 1, paidUnknownOrderCount: 0 });
  });

  it("routes PMC to Client and tracks a partial acknowledged payment on its exact Main Line", async () => {
    const f = await fixture("pmc", "pmc");
    const payload = await input(f);
    const created = await requests.request(f.vendor, f.projectId, payload);
    expect(created).toMatchObject({ recipient: "client", amountPaise: 4000, approvalStatus: "pending" });
    expect((await pmc.list(f.client, f.projectId)).items[0]?.id).toBe(created.id);
    expect(await requests.request(f.vendor, f.projectId, payload)).toMatchObject({ id: created.id });
    await expect(requests.request(f.vendor, f.projectId, { ...payload, amountPaise: 3999 })).rejects.toMatchObject({ status: 409 });
    let current = await pmc.decide(f.client, f.projectId, created.id, { expectedVersion: created.version, sourceDigest: created.sourceDigest, decision: "approve", idempotencyKey: "client-approve-key" });
    current = await pmc.submit(f.client, f.projectId, created.id, { expectedVersion: current.version, sourceDigest: current.sourceDigest, amountPaise: 1000, paidOn: "2026-11-27", method: "upi", reference: "client-partial", idempotencyKey: "client-receipt-key" }, upload());
    expect((await requests.workspace(f.vendor)).orders[0]?.scopes[0]).toMatchObject({ paidPaise: 0, pendingReceiptPaise: 1000 });
    const receipt = current.receipts[0]!;
    await pmc.acknowledge(f.vendor, receipt.id, { expectedVersion: receipt.version, expectedRequestVersion: current.version, idempotencyKey: "vendor-acknowledge-key" });
    const workspace = await requests.workspace(f.vendor);
    expect(workspace.summary).toMatchObject({ paidPaise: 1000, balancePaise: 59000 });
    expect(workspace.orders[0]?.scopes[0]).toMatchObject({ paidPaise: 1000, balancePaise: 9000, requestedOutstandingPaise: 3000 });
    expect(workspace.orders[0]?.scopes[1]?.paidPaise).toBe(0);
    expect(await ProcurementPaymentTransactionModel.countDocuments()).toBe(0);
  });
  it("blocks new non-PMC vendor requests and preserves approved legacy Finance settlements", async () => {
    const f = await fixture("finance", "finance"); await ready(f);
    const created = await legacyRequest(f);
    expect(created.recipient).toBe("finance");
    const source = await lcTransaction(session => resolvePmcOrderRouting(f.projectId, f.orderId, session));
    expect((await requests.workspace(f.vendor)).orders[0]?.scopes[0]?.nextPayments[0]?.canRequest).toBe(false);
    await expect(requests.request(f.vendor, f.projectId, { orderId: f.orderId, orderRevisionId: f.revisionId,
      orderLineId: source.lines[0]!.orderLineId, milestoneId: "advance", sourceDigest: source.sourceDigest,
      amountPaise: 1000, dueDate: "2026-11-28", idempotencyKey: "new-request-cannot-bypass" })).rejects.toMatchObject({ status: 409 });
    expect((await requests.list(f.buyer, f.projectId)).items[0]).toMatchObject({ id: created.id, canDecide: false, canRecord: false });
    await expect(requests.decide(f.buyer, f.projectId, created.id, { expectedVersion: created.version, decision: "approve", idempotencyKey: "buyer-decision-key" })).rejects.toMatchObject({ status: 404 });
    await expect(record(f, created.id, 1000, f.buyer)).rejects.toMatchObject({ status: 409 });
    // An old payment endpoint must not spend the reserved amount by omitting the request ID.
    await expect(record(f, undefined, 28000, f.buyer)).rejects.toMatchObject({ status: 409 });
    await record(f, created.id);
    const workspace = await requests.workspace(f.vendor);
    expect(workspace.summary).toMatchObject({ paidPaise: 1000, balancePaise: 59000 });
    expect(workspace.requests[0]).toMatchObject({ id: created.id, status: "partially_paid", paidPaise: 1000, remainingPaise: 3000 });
    expect(workspace.orders[0]?.scopes[0]).toMatchObject({ paidPaise: 1000, balancePaise: 9000, requestedOutstandingPaise: 3000 });
    expect(workspace.orders[0]?.scopes[0]?.nextPayments[0]?.availableToRequestPaise).toBe(1000);
    expect((await ProcurementPaymentTransactionModel.findOne({ vendorPaymentRequestId: created.id }).lean())?.amountPaise).toBe(1000);
  });
  it("preserves canonical paid history when the current issued source becomes unavailable", async () => {
    const f = await fixture("unavailable-history", "finance"); await ready(f);
    const created = await legacyRequest(f);
    await record(f, created.id, 1000);
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { cancelledAt: lifecycleAt } });
    const workspace = await requests.workspace(f.vendor);
    expect(workspace.summary.paidPaise).toBe(1000);
    expect(workspace.orders[0]).toMatchObject({ sourceAvailable: false, paidPaise: 1000, approvedTotalPaise: null, balancePaise: null, unallocatedPaidPaise: 1000 });
    expect(workspace.requests[0]).toMatchObject({ paidPaise: 1000, canRecord: false });
  });
  it("keeps approved retained-request payments available after project signoff", async () => {
    const f = await fixture("retained", "finance"); await ready(f);
    const created = await legacyRequest(f);
    const retained = await command(f, { action: "approve_retention", milestoneId: "advance", amountPaise: 30000, dueDate: "2027-01-01", ownerId: f.finance.id, reason: "Agreed retained vendor balance" });
    const admin = lifecycleActor("retention-admin", "super_admin");
    await UserModel.collection.insertOne({ _id: admin.id, ...admin, active: true } as any);
    await command(f, { action: "acknowledge_retention", retentionId: retained.milestones[0]!.retention!.id, reason: "Acknowledged retained payment" }, admin);
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    expect((await requests.list(f.finance, f.projectId)).items[0]).toMatchObject({ canRecord: true, availableToRecordPaise: 4000, canDecide: false });
    await record(f, created.id, 1000);
    expect((await requests.list(f.finance, f.projectId)).items[0]).toMatchObject({ paidPaise: 1000, availableToRecordPaise: 3000 });
    await expect(record(f, created.id, 3500)).rejects.toMatchObject({ status: 409 });
  });
  it("revalidates approval and settlement after Finance changes source-level net attribution", async () => {
    const f = await fixture("changed-authorization", "finance"); await ready(f);
    const approved = await legacyRequest(f, 2000);
    const pending = await legacyRequest(f, 2000, "pending");
    const oldAssessment = await ProcurementBasketInvoiceAssessmentRevisionModel.collection.findOne({ _id: f.assessmentRevisionId });
    f.assessmentRevisionId += "-withholding"; f.withholding = 6000;
    await ProcurementBasketInvoiceAssessmentRevisionModel.collection.insertOne({ ...oldAssessment, _id: f.assessmentRevisionId, tdsPaise: 6000, netPayablePaise: 54000 } as any);
    await ProcurementBasketInvoiceAssessmentModel.collection.updateOne({ projectId: f.projectId, orderId: f.orderId }, { $set: { currentRevisionId: f.assessmentRevisionId } });
    await ready(f);
    const current = (await requests.list(f.finance, f.projectId)).items;
    expect(current.find(row => row.id === pending.id)).toMatchObject({ canApprove: false, canReject: true });
    expect(current.find(row => row.id === approved.id)).toMatchObject({ canRecord: false });
    await expect(requests.decide(f.finance, f.projectId, pending.id, { expectedVersion: pending.version, decision: "approve", idempotencyKey: "stale-finance-approve" })).rejects.toMatchObject({ status: 409 });
    await expect(record(f, approved.id, 1000)).rejects.toMatchObject({ status: 409 });
    await requests.decide(f.finance, f.projectId, pending.id, { expectedVersion: pending.version, decision: "reject", reason: "Reconcile changed net allocation", idempotencyKey: "release-stale-request" });
    expect((await requests.list(f.finance, f.projectId)).items.find(row => row.id === pending.id)?.approvalStatus).toBe("rejected");
  });
  it("preserves request linkage through a post-signoff reversed-payment replacement", async () => {
    const f = await fixture("replacement", "finance"); await ready(f);
    const created = await legacyRequest(f);
    await record(f, created.id, 1000);
    const original = await ProcurementPaymentTransactionModel.findOne({ vendorPaymentRequestId: created.id }).lean();
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    await command(f, { action: "reverse", transactionId: original!._id, reason: "Correct the recorded transfer" });
    expect((await finance.history(f.finance, f.projectId)).items.find(row => row.id === original!._id)).toMatchObject({ vendorPaymentRequestId: created.id, reversed: true });
    await expect(record(f, undefined, 1000, f.finance, { replacesTransactionId: original!._id })).rejects.toMatchObject({ status: 409 });
    await record(f, created.id, 1000, f.finance, { replacesTransactionId: original!._id });
    expect((await requests.workspace(f.vendor)).summary.paidPaise).toBe(1000);
    expect((await requests.list(f.finance, f.projectId)).items[0]?.paidPaise).toBe(1000);
  });
  it("rejects competing new non-PMC requests and releases a rejected historical reservation", async () => {
    const f = await fixture("race", "finance"); await ready(f);
    const row = await legacyRequest(f, 4000, "pending");
    const source = await lcTransaction(session => resolvePmcOrderRouting(f.projectId, f.orderId, session));
    const payload = { orderId: f.orderId, orderRevisionId: f.revisionId, orderLineId: source.lines[0]!.orderLineId,
      milestoneId: "advance", sourceDigest: source.sourceDigest, amountPaise: 4000, dueDate: "2026-11-28", idempotencyKey: "new-request-one" };
    const attempts = await Promise.allSettled([requests.request(f.vendor, f.projectId, payload), requests.request(f.vendor, f.projectId, { ...payload, idempotencyKey: "new-request-two" })]);
    expect(attempts.every(result => result.status === "rejected")).toBe(true);
    expect(await VendorPaymentRequestModel.countDocuments({ projectId: f.projectId })).toBe(1);
    await requests.decide(f.finance, f.projectId, row.id, { expectedVersion: row.version, decision: "reject", reason: "Use Procurement approval", idempotencyKey: "reject-request-key" });
    expect((await requests.workspace(f.vendor)).orders[0]?.scopes[0]?.nextPayments[0]).toMatchObject({ canRequest: false, availableToRequestPaise: 5000 });
  });
  it("routes mixed-order Main Lines separately and does not leak PMC receipts into Finance scope", async () => {
    const f = await fixture("mixed", "mixed"); await ready(f);
    const payload = await input(f, 2000);
    const clientRequest = await requests.request(f.vendor, f.projectId, payload);
    let current = await pmc.decide(f.client, f.projectId, clientRequest.id, { expectedVersion: clientRequest.version, sourceDigest: clientRequest.sourceDigest, decision: "approve", idempotencyKey: "mixed-client-approve" });
    await pmc.submit(f.client, f.projectId, clientRequest.id, { expectedVersion: current.version, sourceDigest: current.sourceDigest, amountPaise: 1000, paidOn: "2026-11-27", method: "upi", reference: "mixed-pending", idempotencyKey: "mixed-receipt-key" }, upload());
    const order = (await requests.workspace(f.vendor)).orders[0]!;
    const financeScope = order.scopes.find(scope => scope.route === "lisno_finance")!;
    expect(financeScope).toMatchObject({ pendingReceiptPaise: 0, paidPaise: 0 });
    expect(financeScope.nextPayments[0]?.canRequest).toBe(true);
    const financeRequest = await requests.request(f.vendor, f.projectId, { ...payload, orderLineId: financeScope.orderLineId, amountPaise: 3000, idempotencyKey: "mixed-finance-request" });
    expect(financeRequest.recipient).toBe("finance");
    expect((await requests.list(f.finance, f.projectId)).items.map(row => row.id)).toEqual([financeRequest.id]);
    expect((await pmc.list(f.client, f.projectId)).items.map(row => row.id)).toEqual([clientRequest.id]);
    expect((await requests.list(f.buyer, f.projectId)).items).toHaveLength(2);
  });
  it("rejects stale scope and a competing legacy PMC reservation", async () => {
    const f = await fixture("stale", "pmc");
    const payload = await input(f, 5000);
    const old = (await pmc.list(f.buyer, f.projectId)).opportunities.find(row => row.milestoneId === "advance")!;
    await pmc.request(f.buyer, f.projectId, { orderId: old.orderId, orderRevisionId: old.orderRevisionId, sourceDigest: old.sourceDigest, milestoneId: old.milestoneId, amountPaise: 26000, dueDate: "2026-11-28", idempotencyKey: "procurement-reservation" });
    await expect(requests.request(f.vendor, f.projectId, payload)).rejects.toMatchObject({ status: 409 });
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { approvedTotalPaise: 60001 } });
    await expect(requests.request(f.vendor, f.projectId, { ...payload, idempotencyKey: "stale-source-request" })).rejects.toMatchObject({ status: 409 });
  });
  it("keeps multi-line withholding and unallocated historical payments explicit", async () => {
    const f = await fixture("withholding", "finance", 60000, 6000); await ready(f);
    const workspace = await requests.workspace(f.vendor);
    expect(workspace.orders[0]).toMatchObject({ approvedTotalPaise: 60000, authorizedNetPaise: 54000, withholdingPaise: 6000 });
    expect(workspace.orders[0]?.scopes[0]?.nextPayments[0]).toMatchObject({ canRequest: false, availableToRequestPaise: null });
    await expect(record(f, undefined, 1000)).rejects.toMatchObject({ status: 409 });
    // Existing unattributed canonical payments remain visible; new unlinked payments are blocked.
    await ProcurementPaymentTransactionModel.collection.insertOne({ _id: "historical-unallocated", projectId: f.projectId,
      orderId: f.orderId, orderRevisionId: f.revisionId, vendorId: f.vendorId, amountPaise: 1000,
      allocations: [{ milestoneId: "advance", amountPaise: 1000 }], paidAt: lifecycleAt, method: "bank_transfer",
      reference: "Historical transfer", evidenceIds: [], actorId: f.finance.id, occurredAt: lifecycleAt } as any);
    const after = await requests.workspace(f.vendor);
    expect(after.summary.paidPaise).toBe(1000);
    expect(after.orders[0]?.unallocatedPaidPaise).toBe(1000);
    expect(after.orders[0]?.scopes[0]).toMatchObject({ attributionAvailable: false, paidPaise: null, balancePaise: null });
  });
});
