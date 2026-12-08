import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignSignoffView } from "../src/contracts/design-signoff.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../src/models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { MaterialSignoffBatchModel } from "../src/models/MaterialSignoff.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { assertMaterialsForDesignerSignoff } from "../src/services/material-signoff-order.service.js";
import { readMaterialSignoffSource } from "../src/services/material-signoff-source.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const projectId = "material-catalog-project";
const estimateId = "approved-estimate";
vi.mock("../src/services/procurement.service.js", () => ({
  procurementItemSourceSnapshot: async () => ({ estimateId, estimateVersion: 1, estimateReviewRoundId: "approved-estimate-round",
    lineItems: [{ key: "approved-paint-line", mainLineId: "painting", quantity: 20, uomId: "square-foot" }] })
}));

const signoff = {
  projectId, estimateId, state: "awaiting_designer_signoff", responsibleDesigner: { id: "designer", name: "Designer" },
  source: { sourceDigest: "current-design" }, clientSignoff: { id: "current-client-signature" }
} as DesignSignoffView;

describe("material sign-off source for catalog entries", () => {
  let mongo: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  beforeAll(async () => { mongo = await startMongoReplicaSet("material-signoff-source"); }, 120_000);
  afterAll(async () => { await mongo?.stop(); });
  beforeEach(async () => {
    await mongo.clear();
    await ProjectModel.collection.insertOne({ _id: projectId, name: "Catalog fixture", estimationWorkflowVersion: 3, status: "active" });
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "painting", name: "Painting", activeRevisionId: "catalog-revision", status: "active" });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "catalog-revision", mainLineId: "painting", status: "active",
      materialItems: [{ id: "primer", description: "Primer catalog entry" }] });
  });

  it("provides a project checklist for a catalog entry with no mapped material quantity", async () => {
    const source = await mongoose.connection.transaction(session => readMaterialSignoffSource(projectId, undefined, session, signoff));
    expect(source, source.reason).toMatchObject({ status: "available", items: [], handoverRequired: true, projectChecklistEnabled: true });
    const release = () => mongoose.connection.transaction(session => assertMaterialsForDesignerSignoff(projectId, signoff, session));
    await expect(release()).rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_REQUIRED", message: expect.stringContaining("acknowledge") });
    const at = "2026-12-06T12:00:00.000Z";
    await MaterialSignoffBatchModel.create({ _id: projectId, projectId, version: 2, sourceDigest: source.digest, updatedAt: at,
      handover: { submittedVersion: 1, sourceDigest: source.digest, approvalDigest: source.approvalDigest, itemKeys: [],
        submittedBy: { actorId: "designer", name: "Designer", at }, acknowledgment: { actorId: "procurement-a", name: "Buyer", at } } });
    await expect(release())
      .resolves.toMatchObject({ materialSignoffDigest: expect.stringMatching(/^[a-f\d]{64}$/u), materialSignoffCoverage: [] });
  });

  it("keeps the project checklist available when a material configuration blocks design release", async () => {
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "painting" }, { $set: { draftRevisionId: "missing-draft" } });
    const source = await mongoose.connection.transaction(session => readMaterialSignoffSource(projectId, undefined, session, signoff));
    expect(source).toMatchObject({ status: "unavailable", projectChecklistEnabled: true, handoverRequired: true,
      estimateId, approvalDigest: expect.stringMatching(/^[a-f\d]{64}$/u) });
    await expect(mongoose.connection.transaction(session => assertMaterialsForDesignerSignoff(projectId, signoff, session)))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_REQUIRED", message: expect.stringContaining("material configuration") });
  });

  it("offers configured items on approved lines without copying the estimate work quantity", async () => {
    const material = {
      id: "primer", description: "Configured primer", brandId: "paint-brand", materialTypeId: "primer-type", packQuantity: { quantity: "4", unit: "litre" },
      specification: { definitionId: "primer-spec", values: { finish: "matt" } }
    };
    await AiEstimatorKnowledgeMaterialOptionModel.collection.insertMany([
      { _id: "paint-brand", kind: "brand", name: "Paint brand" },
      { _id: "primer-type", kind: "material_type", name: "Primer" }
    ]);
    await AiEstimatorKnowledgeMaterialSpecificationModel.collection.insertOne({ _id: "primer-spec", materialTypeId: "primer-type", status: "active",
      fields: [{ id: "finish", label: "Finish", kind: "choice", required: true, choices: [{ id: "matt", label: "Matt" }] }] });
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "unrelated", activeRevisionId: "unrelated-revision", status: "active" });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "unrelated-revision", mainLineId: "unrelated", status: "active",
      materialItems: [{ ...material, id: "unrelated-primer" }] });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "catalog-revision" }, { $set: { materialItems: [material] } });

    const read = (view = signoff) => mongoose.connection.transaction(session => readMaterialSignoffSource(projectId, undefined, session, view));
    const first = await read();
    expect(first, first.reason).toMatchObject({ status: "available", items: [], handoverRequired: true,
      manualCandidates: [{ manual: true, sourceLineItemKey: "approved-paint-line", mainLineId: "painting", requiredQuantity: "", unit: "litre",
        materialItemId: "primer", materialRevisionId: "catalog-revision", brandName: "Paint brand", materialTypeName: "Primer",
        specification: [{ label: "Finish", value: "Matt" }] }] });
    expect(first.manualCandidates?.[0]).not.toHaveProperty("demandSnapshot");

    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "current-draft", mainLineId: "painting", status: "draft",
      materialItems: [{ ...material, description: "Current saved primer" }] });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "painting" }, { $set: { draftRevisionId: "current-draft" } });
    const signed = { ...signoff, state: "signed_off", procurementAllowed: true, signoff: { id: "previous-signoff" } } as DesignSignoffView;
    const current = await read(signed);
    expect(current, current.reason).toMatchObject({ status: "available", items: [], handoverRequired: true,
      manualCandidates: [{ key: first.manualCandidates?.[0]?.key, description: "Current saved primer", materialRevisionId: "current-draft" }] });
    expect(current.digest).not.toEqual(first.digest);
    expect(await read({ ...signed, clientSignoff: null })).toMatchObject({ status: "historical", items: [] });
  });

  it("resolves the assigned Procurement owner and rejects a different reviewer", async () => {
    const owner = { id: "procurement-a", email: "procurement-a@example.test", name: "Assigned buyer", role: "procurement" as const };
    await UserModel.collection.insertOne({ _id: owner.id, name: owner.name, role: owner.role, active: true });
    await ProjectWorkflowTaskModel.collection.insertOne({ _id: "prep-task", projectId, estimateId,
      kind: "procurement", assigneeRole: "procurement", assigneeUserId: owner.id, version: 1 });
    await expect(mongoose.connection.transaction(session => readMaterialSignoffSource(projectId, owner, session, signoff)))
      .resolves.toMatchObject({ procurementId: owner.id, procurementName: owner.name, procurementTaskId: "prep-task" });
    await expect(mongoose.connection.transaction(session => readMaterialSignoffSource(projectId, { ...owner, id: "procurement-b" }, session, signoff)))
      .rejects.toMatchObject({ status: 404 });
  });
});
