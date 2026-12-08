import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AiEstimatorKnowledgeMaterialSpecificationModel as Definition } from "../src/models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeSpecificationMasterModel as Master } from "../src/models/AiEstimatorKnowledgeSpecificationMaster.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { validateMaterialItemSpecification } from "../src/services/ai-estimator-knowledge-material-specification.service.js";
import { listMaterialSpecificationMasters, materialSpecificationMasterCommand, writeMaterialSpecificationMaster } from "../src/services/material-specification-master.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import mongoose from "mongoose";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const admin: PublicUser = { id: "spec-admin", name: "Admin", email: "spec-admin@example.test", role: "super_admin" };
const procurement: PublicUser = { id: "spec-procurement", name: "Buyer", email: "spec-procurement@example.test", role: "procurement" };
const supplier: PublicUser = { id: "spec-vendor", name: "Vendor", email: "spec-vendor@example.test", role: "vendor" };
const audit = createAuditService(createMemoryRepository());
const config = createAiEstimatorKnowledgeItemService({ audit });
const write = (actor: PublicUser, command: unknown) =>
  writeMaterialSpecificationMaster(actor, materialSpecificationMasterCommand.parse(command), audit);
const field = (label = "Thickness") => ({
  groupId: "technical",
  field: { id: "thickness", label, kind: "measurement", unit: "mm", decimalPrecision: 1, minimum: "1", required: true, defaultValue: "10" }
});

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("material-specification-master");
  await Promise.all([Master.init(), Definition.init()]);
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, procurement, supplier]) {
    await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email, emailNormalized: actor.email,
      passwordHash: "unavailable", role: actor.role, active: true, accountKind: "standard", version: 1, sessionVersion: 1,
      ...(actor.role === "vendor" ? { vendorId: "spec-test-vendor" } : {}) });
  }
});
afterAll(async () => { await replica?.stop(); });

describe("Reusable material specifications", { timeout: 30_000 }, () => {
  it("reuses one field across types, keeps published rules pinned and restricts publication", async () => {
    await write(admin, { action: "save_group", id: "technical", expectedVersion: 0,
      value: { name: "Technical", displayOrder: 2, active: true } });
    await write(admin, { action: "save_field", id: "thickness", expectedVersion: 0, value: field() });
    const category = await config.createMaterialMasterOption(procurement, { kind: "material_category", name: "Flooring" });
    const tile = await config.createMaterialMasterOption(procurement, { kind: "material_type", name: "Tile", categoryId: category.id });
    const wood = await config.createMaterialMasterOption(procurement, { kind: "material_type", name: "Wood", categoryId: category.id });
    const draft = (id: string, expectedVersion = 0, overrides = {}) => config.updateMaterialSpecifications(procurement, id, {
      action: "save_mapping", expectedVersion, categoryId: category.id, mappings: [{ fieldId: "thickness", ...overrides }]
    });
    const [{ items: [tileDraft] }, { items: [woodDraft] }] = await Promise.all([
      draft(tile.id), draft(wood.id, 0, { required: false, unit: "cm", defaultValue: null, scope: "brand" })
    ]);
    expect(tileDraft?.fields[0]).toMatchObject({ id: "thickness", defaultValue: "10", groupLabel: "Technical", groupOrder: 2 });
    expect(woodDraft?.fields[0]).toMatchObject({ id: "thickness", required: false, unit: "cm", scope: "brand" });
    expect(woodDraft?.fields[0]?.defaultValue).toBeUndefined();
    const publish = (actor: PublicUser, typeId: string, version: typeof tileDraft) => config.updateMaterialSpecifications(actor, typeId, {
      action: "activate", definitionId: version!.id, expectedVersion: version!.version
    });
    await expect(publish(procurement, tile.id, tileDraft)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { items: [tileActive] } = await publish(admin, tile.id, tileDraft);
    const base = { id: "tile-row", description: "Floor tile", brandId: "test-brand", materialTypeId: tile.id,
      details: { categoryId: category.id }, packSize: "Box", minimumOrderQuantity: 1 };
    await expect(mongoose.connection.transaction(session => validateMaterialItemSpecification(base, undefined, session)))
      .resolves.toMatchObject({ specification: { definitionId: tileActive!.id, values: { thickness: "10" } } });
    await expect(mongoose.connection.transaction(session => validateMaterialItemSpecification({
      ...base, specification: { definitionId: tileActive!.id, values: { thickness: "10.42" } }
    }, undefined, session))).rejects.toMatchObject({ code: "INVALID_MATERIAL_SPECIFICATION" });
    await write(admin, { action: "save_field", id: "thickness", expectedVersion: 1, value: field("Panel thickness") });
    await expect(publish(admin, wood.id, woodDraft)).rejects.toMatchObject({ code: "MATERIAL_SPECIFICATION_MAPPING_CHANGED" });
    const { items: [refreshed] } = await draft(wood.id, 1, { scope: "brand" });
    await expect(publish(admin, wood.id, refreshed)).resolves.toMatchObject({ items: [{ status: "active" }] });
    expect((await config.listMaterialSpecifications(admin, tile.id)).items[0]?.fields[0]?.label).toBe("Thickness");
  });

  it("audits requests and confines review to Super Admin", async () => {
    await expect(write(supplier, { action: "request", value: { title: "Coverage", reason: "Compare primers" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const submitted = await write(procurement, { action: "request", value: { title: "Coverage", reason: "Compare primers" } });
    const review = { action: "review", id: submitted.id, expectedVersion: submitted.version, decision: "approved" };
    await expect(write(procurement, review)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(write(admin, review)).resolves.toMatchObject({ version: 2, value: { status: "approved", reviewedById: admin.id } });
    await expect(listMaterialSpecificationMasters(procurement, { kind: "request", offset: 0, limit: 10 }))
      .resolves.toMatchObject({ items: [{ id: submitted.id, value: { status: "approved" } }] });
  });
});
