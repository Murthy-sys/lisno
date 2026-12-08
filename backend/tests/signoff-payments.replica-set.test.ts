import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { PmcPaymentReceiptModel } from "../src/models/PmcPaymentReceipt.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
    ({ sourceDigest, reference, amountPaise, method: "upi" as const, paidOn: "2026-11-28" });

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
      estimateSnapshot: { subtotal: 100, gst: 18, total: 118, subtotalPaise: 10_000, gstPaise: 1_800, totalPaise: 11_800 } });
    await DesignPlanReviewRoundModel.collection.insertOne({ _id: "design-round", estimateId, projectId, designPlanVersion: 1,
      status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: timestamp,
      submittedRevisionIds: ["revision-1"], attachments: [{ uploadId: "design-upload", sha256: "a".repeat(64) }] });
    await ProjectWorkflowTaskModel.collection.insertOne({ _id: "finance-task", projectId, kind: "finance", assigneeRole: "finance_head" });
    const view = await readDesignSignoff(projectId);
    sourceDigest = view.source!.sourceDigest;
    await seedClientSignoffEvidence(projectId, client.id, view.source!);
    await ClientSignoffPaymentReceiptModel.deleteMany({ projectId });
  });

  it("uses the approved quote before Finance materializes its bucket and credits a verified payment once", async () => {
    expect(await ProjectFinanceBucketModel.exists({ projectId })).toBeNull();
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 11_800, outstandingPaise: 11_800, canSubmit: true, paymentBreakdown: { available: false, hasPmc: null } });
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
      .rejects.toMatchObject({ code: "DUPLICATE_PAYMENT_CREDIT", message: "This transaction cannot be credited again." });
    expect(await ClientSignoffPaymentReceiptModel.countDocuments({ status: "verified" })).toBe(1);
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
      { included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: 2000,
        pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2000, vendorAmountPaise: 10000 } },
      { included: true, pricingMode: "in_house", amountPaise: 20000 }
    ], totals);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "quotation-round" }, { $set: {
      estimateSnapshot: { ...totals, ...split, subtotal: 220, gst: 39.6, total: 260 }
    } });
    // A working copy and direct vendor receipt must not alter the approved Lisno balance.
    await EstimateModel.collection.updateOne({ _id: "receipt-estimate" }, { $set: { totalPaise: 999999 } });
    await PmcPaymentReceiptModel.collection.insertOne({ _id: "direct-vendor-proof", projectId, amountPaise: 10000, acknowledgedAt: timestamp });
    expect(await service.read(client, projectId)).toMatchObject({ totalPaise: 26000, paidPaise: 0, outstandingPaise: 26000,
      paymentBreakdown: { available: true, hasPmc: true, pmcLisnoPayablePaise: 2360, pmcVendorPayablePaise: 10000,
        nonPmcLisnoPayablePaise: 23600, lisnoTotalPayablePaise: 26000, estimateReviewRoundId: "quotation-round" } });
    await expect(service.submit(client, projectId, command("OVER-PMC", 26001), receiptFile("too much")))
      .rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_OUTSTANDING" });
    const receipt = await service.submit(client, projectId, command("LISNO-PMC", 4000), receiptFile("Lisno payment"));
    await service.decide(finance, projectId, receipt.id, { decision: "verify" });
    expect(await service.read(client, projectId)).toMatchObject({ paidPaise: 4000, outstandingPaise: 22000,
      paymentBreakdown: { lisnoTotalPayablePaise: 26000 } });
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

});
