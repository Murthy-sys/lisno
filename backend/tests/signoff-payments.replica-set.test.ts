import { salesLedger } from "../src/services/sales-ledger.service.js";
import express from "express";
import request from "supertest";
import { errorHandler } from "../src/middleware/errors.js";
import type { AuthService } from "../src/services/auth.service.js";
import { createSignoffPaymentsRouter } from "../src/routes/signoff-payments.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import mongoose from "mongoose";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { PmcPaymentReceiptModel } from "../src/models/PmcPaymentReceipt.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ValidatedUpload } from "../src/middleware/upload.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { ClientSignoffPaymentReceiptModel } from "../src/models/ClientSignoffPaymentReceipt.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { SignoffAgreementAcceptanceModel } from "../src/models/SignoffAgreement.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { readDesignSignoff, signOffClientDesign } from "../src/services/design-signoff.service.js";
import { createSignoffPaymentsService, readEligibleSignoffReceipt } from "../src/services/signoff-payments.service.js";
import type { FileStorage } from "../src/storage/storage.js";
import { seedClientSignoffEvidence } from "./fixtures/client-signoff-evidence.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const timestamp = new Date("2026-11-28T09:00:00.000Z");
const client = { id: "payer", role: "client" } as const;
const outsider = { id: "another-client", role: "client" } as const;
const designer = { id: "designer", role: "designer" } as const;
const finance = { id: "finance", role: "finance_head" } as const;
const admin = { id: "admin", role: "super_admin" } as const;
const projectId = "receipt-project";
const allocation = (sourceLineItemKey = "source-line") => ({ estimateId: "receipt-estimate", estimateVersion: 1, estimateReviewRoundId: "quotation-round", sourceLineItemKey });

const sourceLine = (id = "source-line") => ({ id, source: "configuration", mainBasketId: "main-basket", mainLineId: id, mainLineName: "Approved work", roomName: "Room", unit: "sqft", quantity: 10 });
const awardedLine = (id = "source-line", quantityMilliUnits = 10000) => ({ id, estimateId: "receipt-estimate", estimateVersion: 1, estimateReviewRoundId: "quotation-round", sourceSectionId: "main-basket", sourceLineItemKey: id, uomCode: "sqft", quantityMilliUnits });
async function issuedFixture() {
  await ProjectPurchaseOrderModel.collection.insertOne({ _id: "issued-order", projectId, orderNumber: "WO-1", status: "approved", approvedRevisionId: "issued-revision", cancelledAt: null });
  await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: "issued-revision", projectId, orderId: "issued-order", lines: [awardedLine()] });
}

function receiptFile(label: string): ValidatedUpload {
  const data = Buffer.from(label);
  return { data, extension: ".png", originalFilename: "receipt.png", mimeType: "image/png", sizeBytes: data.length };
}

describe("Client signoff incoming payment receipts", () => {
  let database: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  let sourceDigest: string;
  let fileId = 0;
  const files = new Map<string, Buffer>();
  const storage: FileStorage = {
    async save({ data }) {
      const reference = String(++fileId);
      files.set(reference, data);
      return { reference };
    },
    async delete(reference) { files.delete(reference); },
    async read(reference) {
      const bytes = files.get(reference);
      if (!bytes) throw new Error("Missing test receipt");
      return bytes;
    },
    async saveGenerated() { throw new Error("Unexpected generated file"); },
    async open() { throw new Error("Unexpected stream"); }
  };
  const service = createSignoffPaymentsService(storage, createAuditService(createMongoRepository()));
  const command = (reference: string, amountPaise = 4_000) =>
    ({ sourceDigest, allocation: allocation(), reference, amountPaise, method: "upi" as const, paidOn: "2026-11-28" });

  beforeAll(async () => {
    database = await startMongoReplicaSet("client_signoff_payments");
    await ClientSignoffPaymentReceiptModel.createIndexes();
  }, 120_000);

  afterAll(async () => { await database?.stop(); });

  beforeEach(async () => {
    await database.clear();
    files.clear();
    await AuthorizationCoordinationModel.create({ _id: "authorization", revision: 1, updatedAt: timestamp });
    for (const actor of [client, outsider, designer, finance, admin]) {
      await UserModel.collection.insertOne({ _id: actor.id, name: actor.id, role: actor.role, active: true, deletedAt: null });
    }
    await ProjectModel.collection.insertOne({ _id: projectId, status: "active", clientId: client.id, primaryDesignerId: designer.id });
    const estimateId = "receipt-estimate";
    await EstimateModel.collection.insertOne({ _id: estimateId, projectId, version: 2, status: "client_approved",
      designPlanStatus: "approved", designPlanVersion: 1, designLifecycleVersion: 1, designPlanDesignerId: designer.id });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "quotation-round", estimateId, projectId, estimateVersion: 1,
      status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: timestamp,
      estimateSnapshot: { subtotal: 100, gst: 18, total: 118, subtotalPaise: 10_000, gstPaise: 1_800, totalPaise: 11_800, lineItems: [{ ...sourceLine(), included: true, pricingMode: "in_house", amountPaise: 10000 }] } });
    await DesignPlanReviewRoundModel.collection.insertOne({ _id: "design-round", estimateId, projectId, designPlanVersion: 1,
      status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: timestamp,
      submittedRevisionIds: ["revision-1"], attachments: [{ uploadId: "design-upload", sha256: "a".repeat(64) }] });
    await ProjectWorkflowTaskModel.collection.insertOne({ _id: "finance-task", projectId, kind: "finance", assigneeRole: "finance_head" });
    const view = await readDesignSignoff(projectId);
    sourceDigest = view.source!.sourceDigest;
    await seedClientSignoffEvidence(projectId, client.id, view.source!);
    await ClientSignoffPaymentReceiptModel.deleteMany({ projectId });
    await issuedFixture();
  });

  it("only verifies a booking advance against the current agreement and preserves its purpose on retry", async () => {
    const receipt = await service.submit(client, projectId, command("BOOK-100"), receiptFile("booking"));
    const ledger = () => salesLedger([{
      lead: { _id: "lead", projectId, ownerId: "sales", stage: "won", createdAt: timestamp, nextActionAt: timestamp },
      stages: [{ leadId: "lead", occurredAt: timestamp, toStage: "won", actorId: "sales", source: "workflow" }],
      assignedTo: "sales", assignedAt: timestamp, touches: [], publications: []
    }], { start: timestamp, quarter: timestamp, end: new Date() }, new Set(), true, true);
    expect(await ledger()).toMatchObject([{ bookingAdvance: "unmet", bookingReceipt: null }]);
    const verify = { decision: "verify", purpose: "booking_advance" } as const;
    await expect(service.decide(client, projectId, receipt.id, verify)).rejects.toMatchObject({ status: 404 });
    const result = await service.decide(finance, projectId, receipt.id, verify);
    expect(await ledger()).toMatchObject([{ bookingAdvance: "verified", bookingReceipt: { id: receipt.id } }]);
    expect(result).toMatchObject({ status: "verified", purpose: "booking_advance" });
    expect(await service.decide(finance, projectId, receipt.id, verify)).toEqual(result);
    await expect(service.decide(finance, projectId, receipt.id, { ...verify, purpose: "other" })).rejects.toMatchObject({ status: 409 });
    const next = await service.submit(client, projectId, command("BOOK-101"), receiptFile("next"));
    await SignoffAgreementAcceptanceModel.deleteMany({ projectId });
    expect(await ledger()).toMatchObject([{ bookingAdvance: "unavailable", bookingReceipt: null }]);
    await expect(service.decide(finance, projectId, next.id, verify)).rejects.toMatchObject({ status: 409 });
    expect(await ClientSignoffPaymentReceiptModel.findById(next.id).lean()).toMatchObject({ status: "pending" });
  });

  it("uses the approved quote before Finance materializes its bucket and credits a verified payment once", async () => {
    expect(await ProjectFinanceBucketModel.exists({ projectId })).toBeNull();
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 11_800, outstandingPaise: 11_800, canSubmit: true, paymentBreakdown: { available: true, hasPmc: false } });
    const input = command("BANK 123");
    const bytes = receiptFile("first receipt");
    const [first, second] = await Promise.all([
      service.submit(client, projectId, input, bytes),
      service.submit(client, projectId, input, bytes)
    ]);
    expect(first).toEqual(second);
    expect(files.size).toBe(1);
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 0, pendingPaise: 4_000, outstandingPaise: 11_800 });
    expect(await service.read(designer, projectId)).toEqual({ receiptSubmitted: true });
    await expect(service.file(designer, projectId, first.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.file(outsider, projectId, first.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.read(outsider, projectId)).rejects.toMatchObject({ status: 404 });
    expect((await service.file(finance, projectId, first.id)).bytes).toEqual(bytes.data);

    const [a, b] = await Promise.all([
      service.decide(finance, projectId, first.id, { decision: "verify" }),
      service.decide(finance, projectId, first.id, { decision: "verify" })
    ]);
    expect(a).toEqual(b);
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4_000, pendingPaise: 0, outstandingPaise: 7_800 });
    expect(await AuditEventModel.countDocuments({ action: "client_signoff_payment_verified" })).toBe(1);
  }, 50_000);

  it("reports the same screenshot and verified balance after checkbox signoff without an agreement", async () => {
    await SignoffAgreementAcceptanceModel.deleteMany({ projectId });
    const signoff = await readDesignSignoff(projectId);
    const source = signoff.source!;
    const input = command("CHECKBOX1");
    const image = receiptFile("checkbox project screenshot");
    expect(await service.read(client, projectId)).toMatchObject({ needsAgreement: true, canSubmit: false });
    await expect(service.submit(client, projectId, input, image)).rejects.toMatchObject({ code: "SIGNOFF_AGREEMENT_REQUIRED" });
    await signOffClientDesign({
      actor: client, projectId, audit: createAuditService(createMongoRepository()),
      command: { expectedReviewRoundId: source.reviewRoundId, expectedDesignPlanVersion: source.designPlanVersion,
        expectedDesignLifecycleVersion: source.designLifecycleVersion, expectedSourceDigest: sourceDigest,
        confirmation: true, idempotencyKey: "checkbox-signoff-receipt" }
    });

    const otherProjectId = "separate-receipt-project";
    const otherEstimateId = "separate-receipt-estimate";
    await ProjectModel.collection.insertOne({ _id: otherProjectId, status: "active", clientId: outsider.id });
    await EstimateModel.collection.insertOne({ _id: otherEstimateId, projectId: otherProjectId, version: 2, status: "client_approved",
      designPlanStatus: "approved", designPlanVersion: 1, designLifecycleVersion: 1, designPlanDesignerId: designer.id });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "separate-quotation", estimateId: otherEstimateId, projectId: otherProjectId,
      estimateVersion: 1, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: outsider.id, decidedAt: timestamp,
      estimateSnapshot: { subtotal: 200, gst: 36, total: 236, subtotalPaise: 20_000, gstPaise: 3_600, totalPaise: 23_600, lineItems: [{ included: true, pricingMode: "in_house", amountPaise: 20000 }] } });
    await DesignPlanReviewRoundModel.collection.insertOne({ _id: "separate-design", estimateId: otherEstimateId, projectId: otherProjectId,
      designPlanVersion: 1, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: outsider.id, decidedAt: timestamp,
      submittedRevisionIds: ["separate-revision"], attachments: [{ uploadId: "separate-upload", sha256: "b".repeat(64) }] });

    expect(await service.read(client, projectId)).toMatchObject({ needsAgreement: false, canSubmit: true });
    const receipt = await service.submit(client, projectId, input, image);
    expect(await ClientSignoffPaymentReceiptModel.findById(receipt.id).lean()).not.toHaveProperty("agreementAcceptanceId");
    for (const viewer of [client, finance, admin]) {
      expect(await service.read(viewer, projectId)).toMatchObject({ paidPaise: 0, outstandingPaise: 11_800, items: [{ id: receipt.id, status: "pending" }] });
      expect(await service.file(viewer, projectId, receipt.id)).toMatchObject({ bytes: image.data, mimeType: image.mimeType });
    }
    await expect(service.file(admin, otherProjectId, receipt.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.file(finance, otherProjectId, receipt.id)).rejects.toMatchObject({ status: 404 });
    await service.decide(finance, projectId, receipt.id, { decision: "verify" });
    for (const viewer of [client, finance, admin]) {
      expect(await service.read(viewer, projectId)).toMatchObject({ paidPaise: 4_000, outstandingPaise: 7_800, items: [{ id: receipt.id, status: "verified" }] });
    }
    expect(await service.read(outsider, otherProjectId)).toMatchObject({ totalPaise: 23_600, paidPaise: 0, outstandingPaise: 23_600, items: [], paymentBreakdown: { available: true, hasPmc: false, nonPmcLisnoPayablePaise: 23600 } });

    await ProjectModel.updateOne({ _id: projectId }, { $inc: { estimateRequirementsVersion: 1 } });
    await expect(service.submit(client, projectId, command("STALE"), receiptFile("stale screenshot")))
      .rejects.toMatchObject({ code: "SIGNOFF_PAYMENT_SOURCE_CHANGED" });
  }, 50_000);

  it("excludes rejected evidence from the balance and allows a new receipt for the same reference", async () => {
    const original = await service.submit(client, projectId, command("BANK 246"), receiptFile("original receipt"));
    await expect(service.submit(client, projectId, command("bank246"), receiptFile("duplicate"))).rejects.toMatchObject({ code: "DUPLICATE_PAYMENT_RECEIPT" });
    await expect(service.submit(client, projectId, command("bank789", 8_000), receiptFile("over limit"))).rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_OUTSTANDING" });
    await service.decide(admin, projectId, original.id, { decision: "reject", reason: "Reference is not readable." });
    const audit = await AuditEventModel.findOne({ action: "client_signoff_payment_rejected", entityId: original.id }).lean();
    expect(audit?.newValues).toEqual({ projectId, status: "rejected" });
    expect(audit?.reason).toBeNull();
    expect(await service.read(client, projectId)).toMatchObject({ receiptSubmitted: false, paidPaise: 0, pendingPaise: 0 });
    const replacement = await service.submit(client, projectId, command("bank246"), receiptFile("replacement receipt"));
    expect(replacement.id).not.toEqual(original.id);
    expect(await service.read(client, projectId)).toMatchObject({ receiptSubmitted: true, items: [
      { id: replacement.id, status: "pending" }, { id: original.id, status: "rejected" }
    ] });
  });

  it("does not credit the same transaction in a second project", async () => {
    const first = await service.submit(client, projectId, command("TRANSFER1"), receiptFile("first project proof"));
    await service.decide(admin, projectId, first.id, { decision: "verify" });
    await ProjectModel.collection.insertOne({ _id: "other-project", status: "active", clientId: outsider.id });
    await ClientSignoffPaymentReceiptModel.create({
      _id: "other-receipt", projectId: "other-project", signerId: outsider.id, sourceDigest, agreementAcceptanceId: "other-acceptance",
      amountPaise: 4_000, method: "online", paidOn: "2026-11-28", reference: "TRANSFER1", referenceKey: "TRANSFER1",
      fileName: "receipt.png", mimeType: "image/png", fileHash: "b".repeat(64), storageReference: "other-receipt-file",
      status: "pending", submittedAt: timestamp
    });
    await expect(service.decide(admin, "other-project", "other-receipt", { decision: "verify" }))
      .rejects.toMatchObject({ code: "DUPLICATE_PAYMENT_CREDIT", message: expect.stringContaining("transaction reference already belongs to a verified Lisno payment") });
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ status: "verified" })).toBe(1);
  });

  it.each(["file", "both"] as const)("reports safe %s duplicate evidence without revealing another project", async kind => {
    const first = await service.submit(client, projectId, command("ORIGINAL"), receiptFile("verified proof"));
    await service.decide(admin, projectId, first.id, { decision: "verify" });
    const row = await ClientSignoffPaymentReceiptModel.findById(first.id).lean();
    await ProjectModel.collection.insertOne({ _id: "private-project", status: "active", clientId: outsider.id });
    await ClientSignoffPaymentReceiptModel.collection.insertOne({ ...row, _id: "pending-conflict", projectId: "private-project", signerId: outsider.id,
      status: "pending", referenceKey: kind === "both" ? "ORIGINAL" : "DISTINCT", reference: kind === "both" ? "ORIGINAL" : "DISTINCT" });
    await expect(service.decide(admin, "private-project", "pending-conflict", { decision: "verify" })).rejects.toMatchObject({
      code: "DUPLICATE_PAYMENT_CREDIT", message: expect.stringContaining(kind === "both" ? "transaction reference and receipt file already" : "receipt file already")
    });
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ status: "verified" })).toBe(1);
    expect(await ClientSignoffPaymentReceiptModel.findById("pending-conflict").lean()).toMatchObject({ status: "pending" });
  });

  it("carries fully verified payments to revised scope for the same Client", async () => {
    const receipt = await service.submit(client, projectId, command("REVISED1", 11_800), receiptFile("full payment"));
    await ProjectModel.updateOne({ _id: projectId }, { $inc: { estimateRequirementsVersion: 1 } });
    const revised = await readDesignSignoff(projectId);
    expect(revised.source?.sourceDigest).not.toEqual(sourceDigest);
    const eligible = (signerId: string) => readEligibleSignoffReceipt(projectId, signerId, revised.source!.sourceDigest, revised.estimateId);
    expect(await eligible(client.id)).toBeNull();
    expect(await service.read(client, projectId)).toMatchObject({ receiptSubmitted: false });

    await service.decide(admin, projectId, receipt.id, { decision: "verify" });
    expect(await eligible(client.id)).toEqual(receipt.id);
    expect(await eligible(outsider.id)).toBeNull();
    expect(await service.read(client, projectId)).toMatchObject({
      receiptSubmitted: true, paidPaise: 11_800, outstandingPaise: 0, canSubmit: false
    });
    expect(await service.read(designer, projectId)).toEqual({ receiptSubmitted: true });
  });
  it("uses the saved PMC split for Lisno limits and excludes direct vendor receipts", async () => {
    const totals = { subtotalPaise: 22000, gstPaise: 3960, totalPaise: 26000, roundOffPaise: 40 };
    const split = buildEstimatePmcPayments([
      { ...sourceLine(), included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: 2000,
        pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2000, vendorAmountPaise: 10000 } },
      { ...sourceLine("second-line"), included: true, pricingMode: "in_house", amountPaise: 20000 }
    ], totals);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      estimateSnapshot: { ...totals, ...split, subtotal: 220, gst: 39.6, total: 260 }
    } });
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: "issued-revision" }, { $set: { lines: [awardedLine(), awardedLine("second-line")] } });
    // A working copy and direct vendor receipt must not alter the approved Lisno balance.
    await EstimateModel.collection.updateOne({ _id: "receipt-estimate" }, { $set: { totalPaise: 999999 } });
    await PmcPaymentReceiptModel.collection.insertOne({ _id: "direct-vendor-proof", projectId, amountPaise: 10000, acknowledgedAt: timestamp });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 26000, paidPaise: 0, outstandingPaise: 26000,
      paymentBreakdown: { available: true, hasPmc: true, pmcLisnoPayablePaise: 2360, pmcVendorPayablePaise: 10000,
        nonPmcLisnoPayablePaise: 23600, lisnoTotalPayablePaise: 26000, estimateReviewRoundId: "quotation-round" } });
    await expect(service.submit(client, projectId, command("OVER-PMC", 26001), receiptFile("too much")))
      .rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_OUTSTANDING" });
    const receipt = await service.submit(client, projectId, { ...command("LISNO-PMC", 4000), allocation: allocation("second-line") }, receiptFile("Lisno payment"));
    await service.decide(finance, projectId, receipt.id, { decision: "verify" });
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4000, outstandingPaise: 22000,
      paymentBreakdown: { lisnoTotalPayablePaise: 26000 } });
    // The PMC fee itself remains independently payable in multiple installments after the vendor advance.
    const firstFee = await service.submit(client, projectId, command("PMC-FEE-1", 1000), receiptFile("first PMC fee"));
    const secondFee = await service.submit(client, projectId, command("PMC-FEE-2", 1000), receiptFile("second PMC fee"));
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4000, pendingPaise: 2000 });
    await service.decide(admin, projectId, firstFee.id, { decision: "verify" });
    await service.decide(admin, projectId, firstFee.id, { decision: "verify" });
    await service.decide(finance, projectId, secondFee.id, { decision: "verify" });
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 6000, pendingPaise: 0, outstandingPaise: 20000 });
    expect(await AuditEventModel.countDocuments({ action: "client_signoff_payment_verified", entityId: firstFee.id })).toBe(1);
    expect(await PmcPaymentReceiptModel.findById("direct-vendor-proof").lean()).toMatchObject({ amountPaise: 10000, acknowledgedAt: timestamp });
  });

  it("blocks collecting or verifying against a legacy PMC total that does not reconcile", async () => {
    const receipt = await service.submit(client, projectId, command("LEGACY-PENDING"), receiptFile("pending historical payment"));
    const totals = { subtotalPaise: 10000, gstPaise: 1800, totalPaise: 11800, roundOffPaise: 0 };
    const split = buildEstimatePmcPayments([{ included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: 10000,
      pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2500 } }], totals, 1);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      estimateSnapshot: { ...totals, ...split, subtotal: 100, gst: 18, total: 118 }
    } });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: null, outstandingPaise: null, canSubmit: false,
      pendingPaise: 4000, paymentBreakdown: { available: false, hasPmc: true, lisnoTotalPayablePaise: null } });
    await expect(service.submit(client, projectId, command("LEGACY-NEW"), receiptFile("new legacy money")))
      .rejects.toMatchObject({ code: "SIGNOFF_PAYMENT_SOURCE_CHANGED" });
    await expect(service.decide(finance, projectId, receipt.id, { decision: "verify" }))
      .rejects.toMatchObject({ code: "SIGNOFF_PAYMENT_SOURCE_CHANGED" });
    expect(await ClientSignoffPaymentReceiptModel.findById(receipt.id).lean()).toMatchObject({ status: "pending", amountPaise: 4000 });
  });

  it("uses the newer immutable approved round instead of the working estimate", async () => {
    await EstimateModel.collection.updateOne({ _id: "receipt-estimate" }, { $set: { version: 3, totalPaise: 999999 } });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "new-quotation-round", estimateId: "receipt-estimate", projectId, estimateVersion: 2,
      status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: timestamp,
      estimateSnapshot: { subtotal: 300, gst: 54, total: 354, subtotalPaise: 30000, gstPaise: 5400, totalPaise: 35400,
        lineItems: [{ included: true, pricingMode: "sub_vendor", amountPaise: 30000 }] } });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 35400,
      paymentBreakdown: { available: true, hasPmc: false, estimateReviewRoundId: "new-quotation-round", nonPmcLisnoPayablePaise: 35400 } });
  });

  it("blocks a known Non-PMC snapshot that conflicts with its materialized Finance total", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      "estimateSnapshot.lineItems": [{ included: true, pricingMode: "in_house", amountPaise: 10000 }]
    } });
    await ProjectFinanceBucketModel.collection.insertOne({ _id: "conflicting-finance-bucket", projectId, estimateId: "receipt-estimate",
      estimateVersion: 1, estimateReviewRoundId: "quotation-round", approvedContractTotalPaise: 12000 });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: null, outstandingPaise: null, canSubmit: false,
      paymentBreakdown: { available: false, hasPmc: false, lisnoTotalPayablePaise: null } });
    await expect(service.submit(client, projectId, command("CONFLICTING-NON-PMC"), receiptFile("inconsistent total")))
      .rejects.toMatchObject({ code: "SIGNOFF_PAYMENT_SOURCE_CHANGED" });
    expect(await ProjectFinanceBucketModel.findById("conflicting-finance-bucket").lean()).toMatchObject({ approvedContractTotalPaise: 12000 });
  });

  it("blocks unawarded scope and ignores awards belonging to another project", async () => {
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: "issued-order" }, { $set: { projectId: "unrelated" } });
    expect(await service.read(client, projectId)).toMatchObject({ canSubmit: false, eligibility: { state: "awaiting_award", availableToSubmitPaise: 0 } });
    await expect(service.submit(client, projectId, command("NO-AWARD"), receiptFile("no award"))).rejects.toMatchObject({ code: "PAYMENT_AWARDED_SCOPE_UNAVAILABLE" });
    expect(files.size).toBe(0);
  });

  it("serializes simultaneous receipts against partial awarded capacity", async () => {
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: "issued-revision" }, { $set: { lines: [awardedLine("source-line", 5000)] } });
    const results = await Promise.allSettled([
      service.submit(client, projectId, command("PARTIAL-A"), receiptFile("partial A")),
      service.submit(client, projectId, command("PARTIAL-B"), receiptFile("partial B"))
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "PAYMENT_EXCEEDS_AWARDED_SCOPE" } });
    expect(await service.read(client, projectId)).toMatchObject({ pendingPaise: 4000, eligibility: { awardedEligiblePaise: 5900, availableToSubmitPaise: 1900 } });
    expect(files.size).toBe(1);
  });

  it("keeps an issued revision effective during amendment and preserves replay and historical verification", async () => {
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: "issued-order" }, { $set: { status: "draft", currentRevisionId: "unapproved-revision" } });
    expect(await service.read(client, projectId)).toMatchObject({ canSubmit: true, eligibility: { awardedEligiblePaise: 11800 } });
    const input = command("HISTORICAL"); const bytes = receiptFile("historical");
    const receipt = await service.submit(client, projectId, input, bytes);
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: "issued-order" }, { $set: { status: "cancelled", cancelledAt: timestamp } });
    expect(await service.submit(client, projectId, input, bytes)).toEqual(receipt);
    expect(files.size).toBe(1);
    await service.decide(finance, projectId, receipt.id, { decision: "verify" });
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4000, canSubmit: false, eligibility: { state: "awaiting_award" } });
  });

  it("retries against a concurrently approved revision that decreases awarded scope", async () => {
    let locked!: () => void;
    const lockReady = new Promise<void>(resolve => { locked = resolve; });
    let paymentReachedFence!: () => void;
    const paymentWaiting = new Promise<void>(resolve => { paymentReachedFence = resolve; });
    const original = ProjectModel.updateOne.bind(ProjectModel);
    const spy = vi.spyOn(ProjectModel, "updateOne").mockImplementation(((...args: Parameters<typeof ProjectModel.updateOne>) => {
      if ((args[0] as { clientId?: string }).clientId === client.id) paymentReachedFence();
      return original(...args);
    }) as typeof ProjectModel.updateOne);
    try {
      const replacement = mongoose.connection.transaction(async session => {
        await ProjectModel.updateOne({ _id: projectId }, { $inc: { purchaseOrderApprovalEpoch: 1 } }, { session });
        await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: "replacement-revision", projectId, orderId: "issued-order", lines: [awardedLine("source-line", 1000)] }, { session });
        await ProjectPurchaseOrderModel.updateOne({ _id: "issued-order" }, { $set: { approvedRevisionId: "replacement-revision" } }, { session });
        locked();
        await paymentWaiting;
      });
      await lockReady;
      const submission = service.submit(client, projectId, command("REVISION-RACE"), receiptFile("revision race"));
      const results = await Promise.allSettled([replacement, submission]);
      expect(results[0]?.status).toBe("fulfilled");
      expect(results[1]).toMatchObject({ status: "rejected", reason: { code: "PAYMENT_EXCEEDS_AWARDED_SCOPE" } });
      expect(await service.read(client, projectId)).toMatchObject({ pendingPaise: 0, eligibility: { awardedEligiblePaise: 1180 } });
      expect(files.size).toBe(0);
    } finally { spy.mockRestore(); }
  });

  it("keeps unequal projects' awarded capacities and receipt reservations independent", async () => {
    const secondProject = "unequal-project", secondEstimate = "unequal-estimate";
    await ProjectModel.collection.insertOne({ _id: secondProject, status: "active", clientId: outsider.id, primaryDesignerId: designer.id });
    await EstimateModel.collection.insertOne({ _id: secondEstimate, projectId: secondProject, version: 2, status: "client_approved",
      designPlanStatus: "approved", designPlanVersion: 1, designLifecycleVersion: 1, designPlanDesignerId: designer.id });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "unequal-quote", estimateId: secondEstimate, projectId: secondProject,
      estimateVersion: 1, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: outsider.id, decidedAt: timestamp,
      estimateSnapshot: { subtotal: 300, gst: 54, total: 354, subtotalPaise: 30000, gstPaise: 5400, totalPaise: 35400,
        lineItems: [{ ...sourceLine(), included: true, pricingMode: "in_house", amountPaise: 30000 }] } });
    await DesignPlanReviewRoundModel.collection.insertOne({ _id: "unequal-design", estimateId: secondEstimate, projectId: secondProject,
      designPlanVersion: 1, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: outsider.id, decidedAt: timestamp,
      submittedRevisionIds: ["unequal-design-revision"], attachments: [{ uploadId: "unequal-upload", sha256: "c".repeat(64) }] });
    const secondSource = (await readDesignSignoff(secondProject)).source!;
    await seedClientSignoffEvidence(secondProject, outsider.id, secondSource);
    await ClientSignoffPaymentReceiptModel.deleteMany({ projectId: secondProject });
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "unequal-order", projectId: secondProject, orderNumber: "WO-UNEQUAL", status: "approved", approvedRevisionId: "unequal-revision", cancelledAt: null });
    await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: "unequal-revision", projectId: secondProject, orderId: "unequal-order",
      lines: [{ ...awardedLine("source-line", 5000), estimateId: secondEstimate, estimateReviewRoundId: "unequal-quote" }] });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 11800, eligibility: { awardedEligiblePaise: 11800, availableToSubmitPaise: 11800 } });
    expect(await service.read(outsider, secondProject)).toMatchObject({ totalPaise: 35400, eligibility: { awardedEligiblePaise: 17700, availableToSubmitPaise: 17700 } });
    const firstReceipt = await service.submit(client, projectId, command("UNEQUAL-FIRST", 4000), receiptFile("unequal first"));
    await service.decide(finance, projectId, firstReceipt.id, { decision: "verify" });
    await service.submit(outsider, secondProject, { ...command("UNEQUAL-SECOND", 12000), sourceDigest: secondSource.sourceDigest, allocation: { ...allocation(), estimateId: secondEstimate, estimateReviewRoundId: "unequal-quote" } }, receiptFile("unequal second"));
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4000, pendingPaise: 0, eligibility: { awardedEligiblePaise: 11800, availableToSubmitPaise: 7800 } });
    expect(await service.read(outsider, secondProject)).toMatchObject({ paidPaise: 0, pendingPaise: 12000, eligibility: { awardedEligiblePaise: 17700, availableToSubmitPaise: 5700 } });
    await expect(service.submit(outsider, secondProject, { ...command("UNEQUAL-EXCESS", 5701), sourceDigest: secondSource.sourceDigest, allocation: { ...allocation(), estimateId: secondEstimate, estimateReviewRoundId: "unequal-quote" } }, receiptFile("unequal excess")))
      .rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_AWARDED_SCOPE" });
    await expect(service.read(client, secondProject)).rejects.toMatchObject({ status: 404 });
    await expect(service.read(outsider, projectId)).rejects.toMatchObject({ status: 404 });
    expect(await service.read(client, projectId)).toMatchObject({ eligibility: { availableToSubmitPaise: 7800 } });
  });

  async function seedLegacy(reference: string, amountPaise: number, bytes: Buffer, status: "pending" | "verified" = "pending") {
    const input = { ...command(reference, amountPaise), allocation: undefined };
    const fileHash = sha256Hex(bytes), referenceKey = reference.replace(/\s+/g, "").toUpperCase();
    const id = `client-signoff-payment-${sha256Hex(JSON.stringify([projectId, client.id, sourceDigest, amountPaise, "upi", input.paidOn, referenceKey, fileHash]))}`;
    await ClientSignoffPaymentReceiptModel.create({ _id: id, projectId, signerId: client.id, ...input, referenceKey,
      fileName: "receipt.png", mimeType: "image/png", fileHash, storageReference: "historical", status, submittedAt: timestamp });
    return { id, input };
  }

  async function twoSources() {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      "estimateSnapshot.lineItems": [{ ...sourceLine(), included: true, pricingMode: "in_house", amountPaise: 4000 },
        { ...sourceLine("second-line"), included: true, pricingMode: "in_house", amountPaise: 6000 }]
    } });
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: "issued-revision" }, { $set: { lines: [awardedLine(), awardedLine("second-line")] } });
  }

  it("preserves exact unallocated legacy replay but rejects new unscoped and cross-allocation reuse", async () => {
    const bytes = receiptFile("legacy replay");
    const legacy = await seedLegacy("LEGACY-REPLAY", 1000, bytes.data);
    expect(await service.submit(client, projectId, legacy.input, bytes)).toMatchObject({ id: legacy.id, allocation: null });
    expect(files.size).toBe(0);
    await expect(service.submit(client, projectId, { ...command("NEW-UNSCOPED"), allocation: undefined }, receiptFile("new unscoped")))
      .rejects.toMatchObject({ code: "PAYMENT_ALLOCATION_REQUIRED" });
    await expect(service.submit(client, projectId, command("LEGACY-REPLAY", 1000), bytes))
      .rejects.toMatchObject({ code: "DUPLICATE_PAYMENT_RECEIPT" });
    expect(files.size).toBe(0);
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ projectId })).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "client_signoff_payment_submitted" })).toBe(0);
  });

  it("requires current source identity and enforces a line limit independently of larger project capacity", async () => {
    await twoSources();
    for (const patch of [{ estimateVersion: 2 }, { estimateId: "other-project-estimate" }, { sourceLineItemKey: "unknown" }, { estimateReviewRoundId: "other-round" }]) {
      await expect(service.submit(client, projectId, { ...command("INVALID-SCOPE"), allocation: { ...allocation(), ...patch } }, receiptFile("invalid scope")))
        .rejects.toMatchObject({ code: "PAYMENT_ALLOCATION_UNAVAILABLE" });
    }
    await expect(service.submit(client, projectId, command("LINE-EXCESS", 4721), receiptFile("line excess")))
      .rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_LINE_SCOPE" });
    const paid = await service.submit(client, projectId, command("LINE-VALID", 3000), receiptFile("line valid"));
    expect(paid.allocation).toEqual(allocation());
    await expect(service.submit(client, projectId, { ...command("LINE-VALID", 3000), allocation: allocation("second-line") }, receiptFile("line valid")))
      .rejects.toMatchObject({ code: "DUPLICATE_PAYMENT_RECEIPT" });
    await service.decide(finance, projectId, paid.id, { decision: "verify" });
    expect(await service.read(client, projectId)).toMatchObject({ mainLinePayments: { groups: [
      { paidPaise: 3000, balancePaise: 1720, nextPaymentPaise: 1720 }, { paidPaise: 0, balancePaise: 7080, nextPaymentPaise: 7080 }
    ] } });
    expect(files.size).toBe(1);
  });

  it("serializes different-line submissions sharing a project cap reserved by legacy receipts", async () => {
    await twoSources();
    await seedLegacy("HISTORICAL-RESERVATION", 7000, Buffer.from("historical reservation"));
    const results = await Promise.allSettled([
      service.submit(client, projectId, command("ROOM-A-RACE", 4000), receiptFile("room a race")),
      service.submit(client, projectId, { ...command("ROOM-B-RACE", 4000), allocation: allocation("second-line") }, receiptFile("room b race"))
    ]);
    expect(results.filter(value => value.status === "fulfilled")).toHaveLength(1);
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ projectId })).toBe(2);
    expect(await AuditEventModel.countDocuments({ action: "client_signoff_payment_submitted" })).toBe(1);
    expect(files.size).toBe(1);
    expect(await service.read(client, projectId)).toMatchObject({ pendingPaise: 11000, eligibility: { availableToSubmitPaise: 800 } });
  });

  it("keeps line reservations correct when verification races a submission", async () => {
    const pending = await service.submit(client, projectId, command("DECISION-RACE-OLD", 7000), receiptFile("decision race old"));
    const results = await Promise.allSettled([
      service.decide(finance, projectId, pending.id, { decision: "verify" }),
      service.submit(client, projectId, command("DECISION-RACE-NEW", 5000), receiptFile("decision race new"))
    ]);
    expect(results[0]?.status).toBe("fulfilled");
    expect(results[1]?.status).toBe("rejected");
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 7000, pendingPaise: 0,
      mainLinePayments: { groups: [{ paidPaise: 7000, pendingPaise: 0, nextPaymentPaise: 4800 }] } });
    expect(files.size).toBe(1);
  });

  it("does not offer a source form for the remaining positive project roundoff", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      "estimateSnapshot.subtotalPaise": 22000, "estimateSnapshot.subtotal": 220,
      "estimateSnapshot.gstPaise": 3960, "estimateSnapshot.gst": 39.6,
      "estimateSnapshot.lineItems.0.amountPaise": 22000,
      "estimateSnapshot.totalPaise": 26000, "estimateSnapshot.total": 260, "estimateSnapshot.roundOffPaise": 40
    } });
    await service.submit(client, projectId, command("SOURCE-FULL", 25960), receiptFile("source full"));
    expect(await service.read(client, projectId)).toMatchObject({ canSubmit: false, pendingPaise: 25960,
      eligibility: { availableToSubmitPaise: 40 }, mainLinePayments: { groups: [{ nextPaymentPaise: 0 }] } });
    await expect(service.submit(client, projectId, command("ROUND-OFF", 40), receiptFile("round off")))
      .rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_LINE_SCOPE" });
    expect(files.size).toBe(1);
  });

  it("parses six real multipart fields and rejects malformed allocation while retaining legacy HTTP replay", async () => {
    const app = express();
    app.use(createSignoffPaymentsRouter({ authenticate: async () => client } as unknown as AuthService,
      storage, createAuditService(createMongoRepository()), 100000));
    app.use(errorHandler);
    const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY5kAAAAASUVORK5CYII=", "base64");
    const post = (reference: string, allocationValue?: string) => {
      const req = request(app).post(`/projects/${projectId}/signoff-payments`).set("Authorization", "Bearer test")
        .field("amountPaise", "1000").field("method", "upi").field("paidOn", "2026-11-28").field("reference", reference).field("sourceDigest", sourceDigest);
      if (allocationValue !== undefined) req.field("allocation", allocationValue);
      return req.attach("receipt", image, { filename: "receipt.png", contentType: "image/png" });
    };
    for (const invalid of ["{", JSON.stringify({ estimateId: "receipt-estimate" }), JSON.stringify({ ...allocation(), unexpected: true })]) {
      expect((await post("BAD-JSON", invalid)).status).toBe(400);
    }
    const missing = await post("NO-SCOPE");
    expect(missing.status).toBe(409); expect(missing.body.error.code).toBe("PAYMENT_ALLOCATION_REQUIRED");
    const accepted = await post("HTTP-ALLOCATED", JSON.stringify(allocation()));
    expect(accepted.status).toBe(200); expect(accepted.body.data.allocation).toEqual(allocation());
    expect((await post("HTTP-ALLOCATED", JSON.stringify(allocation()))).body.data.id).toBe(accepted.body.data.id);
    await service.decide(finance, projectId, accepted.body.data.id, { decision: "reject", reason: "Replace evidence" });
    const legacy = await seedLegacy("HTTP-LEGACY", 1000, image);
    const replay = await post("HTTP-LEGACY");
    expect(replay.status).toBe(200); expect(replay.body.data).toMatchObject({ id: legacy.id, allocation: null });
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ projectId })).toBe(2);
  });

});
