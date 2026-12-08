import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MaterialSignoffProposal, MaterialSignoffSource, MaterialSignoffSourceItem } from "../src/domain/material-signoff.js";
import { basketBidMatchesMaterialSignoff, calculateProcurementBasketBid, type ProcurementBasketBoqLine } from "../src/domain/procurement-basket-tender.js";
import { createMaterialSignoffAttachments, validateMaterialSignoffUploads } from "../src/services/material-signoff-attachments.service.js";
import type { FileStorage } from "../src/storage/storage.js";
import { materialSignoffItemDigest } from "../src/domain/material-signoff.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { DesignPlanSignoffModel } from "../src/models/DesignPlanSignoff.js";
import { MaterialSignoffBatchModel, MaterialSignoffItemModel } from "../src/models/MaterialSignoff.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { assertMaterialsForDesignerSignoff, assertSignedBasketMaterials, assertSignedDirectMaterials, projectSignedBasketMaterials } from "../src/services/material-signoff-order.service.js";
import { readMaterialSignoffSource } from "../src/services/material-signoff-source.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

vi.mock("../src/services/material-signoff-source.service.js", () => ({ readMaterialSignoffSource: vi.fn() }));
const projectId = "material-release-fixture";
const vendorId = "approved-material-vendor";
const deliveryDate = "2026-12-21";
const baseline: MaterialSignoffSourceItem = {
  key: "fixture-material-key", sourceLineItemKey: "work-line-1", mainLineId: "main-line-1",
  materialItemId: "original-material", materialRevisionId: "material-active", requiredQuantity: "8", unit: "nos",
  description: "Original hardware", brandId: "original-brand", brandName: "Original brand",
  demandSnapshot: {
    materialItemId: "original-material", revisionId: "material-active", specificationDefinitionId: "old-spec",
    description: "Original hardware", brandName: "Original brand", approvedWorkQuantity: "4", workUomId: "work-uom",
    unitsPerWorkUnit: "2", materialUnit: "nos", requiredQuantity: "8", packSize: null, packQuantity: null,
    orderPacks: null, verificationBeforeDelivery: false, verificationAfterDelivery: true
  }
};
const proposal: MaterialSignoffProposal = {
  materialItemId: "alternate-material", materialRevisionId: "material-active", brandName: "Approved brand", brandId: "alternate-brand",
  description: "Approved hardware", specification: [{ label: "Finish", value: "Satin" }],
  vendorId, vendorName: "Approved supplier", quantity: "8", unit: "nos", unitPricePaise: 12_000,
  totalPaise: 96_000, deliveryDate, feasible: true, materialChanged: true, brandChanged: true, specificationChanged: true,
  quantityChanged: false, priceReviewRequired: true, sampleRequired: false
};
const source: MaterialSignoffSource = {
  status: "available", digest: "a".repeat(64), approvalDigest: "b".repeat(64), items: [baseline],
  alternatives: [{ id: "alt", mainLineId: baseline.mainLineId, materialItemId: proposal.materialItemId, materialRevisionId: proposal.materialRevisionId,
    brandId: proposal.brandId, brandName: proposal.brandName, unit: "nos", description: proposal.description,
    materialTypeName: "Hardware", specificationDefinitionId: "new-spec" }],
  options: { brands: [], materials: [], vendors: [{ id: vendorId, label: "Approved supplier", itemKeys: [baseline.key] }] }
};
const order = {
  sourceLineItemKey: baseline.sourceLineItemKey, materialSignoffItemKey: baseline.key,
  itemName: proposal.description, brand: proposal.brandName!, vendorId, uomCode: "nos", uomName: "Nos",
  quantityMilliUnits: 8_000, unitPricePaise: 12_000, targetDate: deliveryDate
};

describe("Material sign-off guards at order release", () => {
  let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  beforeAll(async () => { db = await startMongoReplicaSet("material-signoff-order"); }, 120_000);
  afterAll(async () => { await db?.stop(); });
  beforeEach(async () => {
    await db.clear();
    vi.mocked(readMaterialSignoffSource).mockResolvedValue(source);
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({
      _id: baseline.mainLineId, activeRevisionId: baseline.materialRevisionId, status: "active", dependencyEpoch: 0
    });
  });

  async function approveAndRelease() {
    await MaterialSignoffItemModel.create({
      _id: "fixture-material-item", projectId, key: baseline.key, itemDigest: materialSignoffItemDigest(source, baseline),
      version: 1, status: "approved_for_procurement", baseline, committed: { proposal }
    });
    const release = await mongoose.connection.transaction(session =>
      assertMaterialsForDesignerSignoff(projectId, { projectId, state: "awaiting_designer_signoff" } as never, session));
    await DesignPlanSignoffModel.collection.insertOne({ _id: "fixture-signoff", projectId, signedAt: new Date(), ...release });
  }

  it("blocks Designer release until the current material is approved and preserves released coverage", async () => {
    await expect(mongoose.connection.transaction(session =>
      assertMaterialsForDesignerSignoff(projectId, { projectId } as never, session))).rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_REQUIRED" });
    await approveAndRelease();
    await expect(mongoose.connection.transaction(session => assertSignedDirectMaterials(projectId, [order], session))).resolves.toHaveProperty("size", 1);
    vi.mocked(readMaterialSignoffSource).mockResolvedValue({ ...source, items: [] });
    await expect(mongoose.connection.transaction(session => assertSignedDirectMaterials(projectId, [{ ...order, materialSignoffItemKey: undefined }], session)))
      .rejects.toMatchObject({ message: expect.stringContaining("no longer mapped") });
  });

  it("requires acknowledgment of the current checklist independently of material readiness", async () => {
    await approveAndRelease();
    const current = { ...source, handoverRequired: true };
    vi.mocked(readMaterialSignoffSource).mockResolvedValue(current);
    const release = () => mongoose.connection.transaction(session =>
      assertMaterialsForDesignerSignoff(projectId, { projectId, state: "awaiting_designer_signoff" } as never, session));
    await expect(release()).rejects.toMatchObject({ message: expect.stringContaining("acknowledge the current handover checklist") });

    const at = "2026-12-06T12:00:00.000Z";
    await MaterialSignoffBatchModel.create({ _id: projectId, projectId, version: 2, updatedAt: at, sourceDigest: current.digest,
      handover: { submittedVersion: 2, sourceDigest: current.digest, approvalDigest: current.approvalDigest,
        submittedBy: { actorId: "designer", name: "Designer", at }, itemKeys: [baseline.key] } });
    await expect(release()).rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_REQUIRED" });

    await MaterialSignoffBatchModel.updateOne({ _id: projectId }, { $set: {
      "handover.acknowledgment": { actorId: "procurement", name: "Procurement", at }
    } });
    await expect(release()).resolves.toMatchObject({ materialSignoffCoverage: [{ key: baseline.key, sourceLineItemKey: baseline.sourceLineItemKey }] });

    vi.mocked(readMaterialSignoffSource).mockResolvedValue({ ...current, digest: "c".repeat(64) });
    await expect(release()).rejects.toMatchObject({ message: expect.stringContaining("acknowledge the current handover checklist") });
  });

  it("does not accept a manual handover item as an orderable material mapping", async () => {
    await DesignPlanSignoffModel.collection.insertOne({ _id: "manual-handover-signoff", projectId, signedAt: new Date(),
      materialSignoffDigest: "a".repeat(64), materialSignoffCoverage: [] });
    const manual = { ...baseline, manual: true, requiredQuantity: "", demandSnapshot: undefined };
    vi.mocked(readMaterialSignoffSource).mockResolvedValue({ ...source, items: [], manualCandidates: [manual] });

    await expect(mongoose.connection.transaction(session => assertSignedDirectMaterials(projectId, [order], session)))
      .rejects.toMatchObject({ message: expect.stringContaining("Select a current approved material") });
  });

  it.each([
    { vendorId: "another-vendor" },
    { targetDate: "2026-12-24" },
    { brand: "Another brand" },
    { unitPricePaise: 15_000 },
    { materialSignoffItemKey: undefined },
    { quantityMilliUnits: 8_001 }
  ])("rejects a direct order whose fields differ from the approved proposal (%j)", async changed => {
    await approveAndRelease();
    await expect(mongoose.connection.transaction(session => assertSignedDirectMaterials(projectId, [{ ...order, ...changed }], session)))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_REQUIRED" });
  });

  it("keeps individual quantities when two order lines share a material approval", async () => {
    await approveAndRelease();
    const lines = [{ ...order, quantityMilliUnits: 5_000 }, { ...order, quantityMilliUnits: 3_000 }];
    const snapshots = await mongoose.connection.transaction(session => assertSignedDirectMaterials(projectId, lines, session));
    expect([...snapshots.values()].map(snapshot => snapshot.requiredQuantity)).toEqual(["5", "3"]);
  });

  it("requires explicit material prices within a bundled quote and compares prices on the material basis", async () => {
    await approveAndRelease();
    const work = [{ id: "boq-line", sourceLineItemKey: baseline.sourceLineItemKey, quantityMilliUnits: 4_000 }] as ProcurementBasketBoqLine[];
    const projected = await mongoose.connection.transaction(session => projectSignedBasketMaterials(projectId, work, session));
    const quote = { boqLineId: "boq-line", unitPricePaise: 40_000, gstBasisPoints: 1800 };
    expect(() => calculateProcurementBasketBid(projected, [quote])).toThrow("Quote each listed material");
    const rates = [{ key: baseline.key, unitPricePaise: 12_000 }];
    expect(() => calculateProcurementBasketBid(projected, [{ ...quote, unitPricePaise: 10_000, materialQuotes: rates }]))
      .toThrow("pre-tax line total");
    const bid = calculateProcurementBasketBid(projected, [{ ...quote, materialQuotes: rates }]);
    expect(basketBidMatchesMaterialSignoff(projected, bid.lines, vendorId)).toBe(true);
    expect(basketBidMatchesMaterialSignoff(projected, bid.lines, "other-vendor")).toBe(false);
    const mismatch = calculateProcurementBasketBid(projected, [{ ...quote, materialQuotes: [{ key: baseline.key, unitPricePaise: 12_001 }] }]);
    expect(basketBidMatchesMaterialSignoff(projected, mismatch.lines, vendorId)).toBe(false);
  });

  it("validates attachment contents and limits drafts to their uploader", async () => {
    const files = new Map<string, Buffer>();
    const storage = {
      save: async ({ data }: { data: Buffer }) => { files.set("opaque-reference", data); return { reference: "opaque-reference" }; },
      read: async (ref: string) => files.get(ref)!,
      delete: async (ref: string) => { files.delete(ref); }
    } as FileStorage;
    const attachments = createMaterialSignoffAttachments(storage);
    const designer = { id: "design-owner", role: "designer", name: "Designer", email: "designer@example.test" } as const;
    const buyer = { id: "buyer", role: "procurement", name: "Procurement", email: "buyer@example.test" } as const;
    const attachment = await attachments.save(projectId, designer, {
      data: Buffer.from("A sample material checklist"), filename: "checklist.txt", mimeType: "text/plain"
    });
    expect(attachment).toMatchObject({ filename: "checklist.txt", mimeType: "text/plain" });
    await expect(attachments.save(projectId, designer, {
      data: Buffer.from("Text pretending to be a PDF"), filename: "invalid.pdf", mimeType: "application/pdf"
    })).rejects.toMatchObject({ status: 400 });
    await expect(attachments.read(projectId, buyer, attachment.id, async () => false)).rejects.toMatchObject({ status: 404 });
    await expect(attachments.read(projectId, buyer, attachment.id, async () => true)).resolves.toMatchObject({ filename: "checklist.txt" });
    await expect(mongoose.connection.transaction(session => validateMaterialSignoffUploads(projectId, buyer, [attachment.id], session)))
      .rejects.toMatchObject({ status: 404 });
  });

  it("binds the basket to its approved alternate and checks the accumulated order quantity", async () => {
    await approveAndRelease();
    const work = [{ sourceLineItemKey: baseline.sourceLineItemKey, materialRequirements: [baseline.demandSnapshot!] }];
    const projected = await mongoose.connection.transaction(session => projectSignedBasketMaterials(projectId, work, session));
    expect(projected[0]?.materialRequirements?.[0]).toMatchObject({
      materialItemId: proposal.materialItemId, specificationDefinitionId: "new-spec", materialTypeName: "Hardware",
      approvedMaterialDeliveryDate: deliveryDate, approvedMaterialUnitPricePaise: 12_000, approvedMaterialVendorId: vendorId
    });
    await expect(mongoose.connection.transaction(session => assertSignedBasketMaterials(projectId, work, vendorId, session))).rejects
      .toMatchObject({ message: expect.stringContaining("material approvals changed") });
    await expect(mongoose.connection.transaction(session => assertSignedBasketMaterials(projectId, projected, vendorId, session))).resolves.toBeUndefined();
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "another-order", projectId, approvedRevisionId: "another-revision", cancelledAt: null });
    await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: "another-revision", projectId, lines: [
      { materialRequirements: [{ ...projected[0]!.materialRequirements![0]!, requiredQuantity: "1" }] }
    ] });
    await expect(mongoose.connection.transaction(session => assertSignedBasketMaterials(projectId, projected, vendorId, session))).rejects
      .toMatchObject({ message: expect.stringContaining("across current orders") });
  });
});
