import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { materialMasterOptionSearchSchema } from "../src/domain/material-master-options.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../src/models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel as Option } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { UserModel } from "../src/models/User.js";
import { applyMaterialMasterCatalogue, inventoryMaterialMasterCatalogue, MATERIAL_MASTER_SEED } from "../src/operations/material-master-catalogue-reconciliation.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const admin: PublicUser = { id: "master-admin", name: "Admin", email: "master-admin@example.test", role: "super_admin" };
const procurement: PublicUser = { id: "master-procurement", name: "Buyer", email: "master-procurement@example.test", role: "procurement" };
const designer: PublicUser = { id: "master-designer", name: "Designer", email: "master-designer@example.test", role: "designer" };
const dbName = "material-master-options";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const audit = createAuditService(createMemoryRepository());
const api = createAiEstimatorKnowledgeItemService({ audit });

beforeAll(async () => {
  replica = await startMongoReplicaSet(dbName);
  await Option.syncIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, procurement, designer]) {
    await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email, emailNormalized: actor.email,
      passwordHash: "unavailable", role: actor.role, active: true, accountKind: "standard", version: 1, sessionVersion: 1 });
  }
  await AiEstimatorKnowledgeBasketModel.create({ _id: "master-basket", name: "Material work", nameNormalized: "material work",
    displayOrder: 1, status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
});
afterAll(async () => { await replica?.stop(); });

const createCategory = (name: string, displayOrder?: number) =>
  api.createMaterialMasterOption(procurement, { kind: "material_category", name, displayOrder });
const createType = (name: string, categoryId: string, displayOrder?: number) =>
  api.createMaterialMasterOption(procurement, { kind: "material_type", name, categoryId, displayOrder });

describe("Searchable material master options", { timeout: 30_000 }, () => {
  it("uses bounded, ordered active results, category-scoped types and independent legacy hydration", async () => {
    const second = await createCategory("Wall Paint", 2);
    const first = await createCategory("Floor Tiles", 1);
    const inactive = await createCategory("Hidden Flooring", 3);
    await api.updateMaterialMasterOption(procurement, inactive.id, { expectedVersion: 1, active: false });
    const tile = await createType("Glossy Tile", first.id);
    const paint = await createType("Glossy Paint", second.id);
    const legacy = await api.createMaterialOption(admin, { kind: "material_type", name: "Glossy Unlinked" });
    const browse = (args: Record<string, string>) => api.searchMaterialMasterOptions(procurement, materialMasterOptionSearchSchema.parse(args));
    expect(await browse({ kind: "material_category", limit: "1", selectedId: inactive.id })).toMatchObject({
      items: [{ id: first.id }], nextOffset: 1, selected: { id: inactive.id, active: false }
    });
    expect(await browse({ kind: "material_category", offset: "1", q: "" })).toMatchObject({ items: [{ id: second.id }], nextOffset: null });
    expect(await browse({ kind: "material_type", categoryId: first.id, q: "GLOSSY", selectedId: paint.id })).toMatchObject({
      items: [{ id: tile.id }], selected: { id: paint.id }
    });
    expect(await browse({ kind: "material_type", q: "glossy", selectedId: legacy.id })).toMatchObject({
      items: [], nextOffset: null, selected: { id: legacy.id, active: true, version: 1 }
    });
    expect(await browse({ kind: "material_type", includeUnlinked: "true" })).toMatchObject({ items: [{ id: legacy.id }] });
    expect(await browse({ kind: "material_category", includeInactive: "true", q: "hidden" })).toMatchObject({
      items: [{ id: inactive.id, active: false }]
    });
    const exact = await browse({ kind: "material_type", categoryId: first.id, q: "[" });
    expect(exact.items).toEqual([]);
  });

  it("checks authorizations, duplicates, concurrent updates and referenced parent changes", async () => {
    await expect(api.createMaterialMasterOption(designer, { kind: "material_category", name: "Unauthorized" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.searchMaterialMasterOptions(designer, { kind: "material_category" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const category = await createCategory("Floors and paving");
    const alternative = await createCategory("Finishes");
    const tile = await createType("Paver", category.id);

    await expect(createCategory(" floors and PAVING ")).rejects.toMatchObject({ code: "MATERIAL_MASTER_OPTION_DUPLICATE" });
    expect(await createType("Paver", alternative.id)).toMatchObject({ categoryId: alternative.id });
    await expect(createType(" paver ", category.id)).rejects.toMatchObject({ code: "MATERIAL_MASTER_OPTION_DUPLICATE" });

    const results = await Promise.allSettled([
      api.updateMaterialMasterOption(admin, tile.id, { expectedVersion: 1, name: "Paver tile" }),
      api.updateMaterialMasterOption(procurement, tile.id, { expectedVersion: 1, displayOrder: 5 })
    ]);
    expect(results.filter(row => row.status === "fulfilled")).toHaveLength(1);
    expect(results.find(row => row.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_MASTER_OPTION_STALE" } });
    await api.createMaterialName(admin, { name: "Warm paver", categoryId: category.id, materialTypeId: tile.id });
    await expect(api.updateMaterialMasterOption(procurement, tile.id, { expectedVersion: 2, categoryId: alternative.id }))
      .rejects.toMatchObject({ code: "MATERIAL_MASTER_PARENT_IN_USE", fields: { categoryId: expect.stringContaining("1 Material Name") } });
    await api.updateMaterialMasterOption(procurement, category.id, { expectedVersion: 1, active: false });
    expect(await api.updateMaterialMasterOption(procurement, tile.id, { expectedVersion: 2, active: true, displayOrder: 9 }))
      .toMatchObject({ active: true, displayOrder: 9, version: 3 });
    expect(await api.updateMaterialMasterOption(procurement, tile.id, { expectedVersion: 3, active: false }))
      .toMatchObject({ active: false, version: 4 });
    await expect(api.updateMaterialMasterOption(procurement, tile.id, { expectedVersion: 4, active: true }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_CATEGORY_TYPE" });
    expect(await AuditEventModel.exists({ actorId: procurement.id, entityId: tile.id, "newValues.active": false })).toBeTruthy();
  });

  it("keeps scoped, legacy and renamed type identities separate", async () => {
    const a = await createCategory("First category");
    const b = await createCategory("Second category");
    const first = await createType("Shared", a.id);
    const second = await createType("Shared", b.id);
    const legacy = await api.createMaterialOption(admin, { kind: "material_type", name: "Shared" });
    expect(new Set([first.id, second.id, legacy.id]).size).toBe(3);
    expect(await api.createMaterialOption(admin, { kind: "material_type", name: " SHARED " })).toMatchObject({ id: legacy.id });
    const other = await createType("Other", a.id);
    await expect(api.updateMaterialMasterOption(admin, other.id, { expectedVersion: 1, name: "Shared" }))
      .rejects.toMatchObject({ code: "MATERIAL_MASTER_OPTION_DUPLICATE" });
    await expect(api.updateMaterialMasterOption(admin, second.id, { expectedVersion: 1, categoryId: a.id }))
      .rejects.toMatchObject({ code: "MATERIAL_MASTER_OPTION_DUPLICATE" });
    expect(await api.updateMaterialMasterOption(admin, first.id, { expectedVersion: 1, name: "Renamed" }))
      .toMatchObject({ id: first.id, categoryId: a.id });
    expect(await createType("Shared", a.id)).not.toMatchObject({ id: first.id });
    await api.updateMaterialMasterOption(admin, other.id, { expectedVersion: 1, active: false });
    await expect(createType("Other", a.id)).rejects.toMatchObject({ code: "MATERIAL_MASTER_OPTION_DUPLICATE" });
    const unlinked = await Promise.all([
      api.createMaterialOption(admin, { kind: "material_type", name: "Concurrent legacy" }),
      api.createMaterialOption(admin, { kind: "material_type", name: "Concurrent legacy" })
    ]);
    expect(unlinked[0]?.id).toBe(unlinked[1]?.id);
    const concurrent = await Promise.allSettled([createType("Concurrent", a.id), createType("Concurrent", a.id)]);
    expect(concurrent.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_MASTER_OPTION_DUPLICATE" } });
    expect(await Option.findById(second.id).lean()).toMatchObject({ categoryId: b.id, name: "Shared" });
    expect((await Option.findById(legacy.id).lean())?.categoryId).toBeUndefined();
  });

  it("validates new material pairs and preserves an unchanged historical pair during an edit", async () => {
    const category = await createCategory("Electrical");
    const alternative = await createCategory("Hardware");
    const type = await createType("Switchboard", category.id);
    const brand = await api.createMaterialOption(admin, { kind: "brand", name: "Acme" });
    const originalName = await api.createMaterialName(admin, { name: "Standard switch", categoryId: category.id, materialTypeId: type.id });
    const otherName = await api.createMaterialName(admin, { name: "Alternate switch", categoryId: category.id, materialTypeId: type.id });
    let line = await api.createMainLine(admin, "master-basket", { name: "Switches" });
    const value = { description: "Industrial Switches", brandId: brand.id, packSize: "Box", minimumOrderQuantity: 1,
      materialTypeId: type.id, details: { categoryId: category.id } };
    const save = (operation: "add" | "update", row = value) => api.updateMaterialConfiguration(procurement, line.mainLineId,
      line.draftRevisionId!, { expectedVersion: line.version, category: "material", itemChange: { operation, id: "switch-row", value: row } }, true);
    await expect(save("add", { ...value, details: { categoryId: alternative.id } }))
      .rejects.toMatchObject({ fields: { "items.switch-row.materialTypeId": expect.any(String) } });
    const named = { ...value, details: { ...value.details, materialId: originalName.id } };
    line = await save("add", named);
    await api.updateMaterialMasterOption(admin, category.id, { expectedVersion: 1, active: false });
    await expect(api.createMaterialName(admin, { name: "New switches", categoryId: category.id, materialTypeId: type.id }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_CATEGORY_TYPE" });
    line = await save("update", { ...named, description: "Preserve historical selection" });
    expect(line.draftRevision?.materialItems?.[0]).toMatchObject({ ...named, description: "Preserve historical selection" });
    const renamed = { ...named, details: { ...named.details, materialId: otherName.id } };
    await expect(save("update", renamed)).rejects.toMatchObject({ fields: { "items.switch-row.details.categoryId": expect.any(String) } });
    await expect(save("update", { ...value, details: { categoryId: alternative.id } }))
      .rejects.toMatchObject({ fields: { "items.switch-row.materialTypeId": expect.any(String) } });
  });

  it("reconciles only consistent evidence and seeds existing conflicts without rewriting them", async () => {
    const a = await createCategory("Flooring & Tiles");
    const b = await createCategory("Another material category");
    const type = await api.createMaterialOption(admin, { kind: "material_type", name: "Vitrified Tiles" });
    const ambiguous = await api.createMaterialOption(admin, { kind: "material_type", name: "Ceramic Tiles" });
    const missing = await api.createMaterialOption(admin, { kind: "material_type", name: "No known category" });
    const wrongParent = await createType("Porcelain Tiles", b.id);
    for (const [id, materialTypeId, categoryId] of [["known", type.id, a.id],
      ["left", ambiguous.id, a.id], ["right", ambiguous.id, b.id]] as const) {
      await AiEstimatorKnowledgeMaterialNameModel.create({ _id: id, name: id, normalizedName: id, materialTypeId, categoryId, createdById: admin.id });
    }
    const report = await inventoryMaterialMasterCatalogue(dbName, true);
    expect(report.reconciliations).toEqual(expect.arrayContaining([
      expect.objectContaining({ typeId: type.id, categoryId: a.id, status: "backfill_ready" }),
      expect.objectContaining({ typeId: ambiguous.id, status: "conflicting_evidence" }),
      expect.objectContaining({ typeId: missing.id, status: "missing_evidence" })
    ]));
    expect(report.seedConflicts).toEqual(expect.arrayContaining([
      expect.objectContaining({ existingId: ambiguous.id, reason: "missing_parent" }),
      expect.objectContaining({ existingId: wrongParent.id, reason: "parent_mismatch" })
    ]));
    expect(await Option.findById(type.id).lean()).toMatchObject({ _id: type.id });
    expect((await Option.findById(type.id).lean())?.categoryId).toBeUndefined();
    const input = { dbName, includeSeed: true, actor: admin, audit };
    await expect(applyMaterialMasterCatalogue({ ...input, expectedDigest: "stale" })).rejects.toThrow("MATERIAL_MASTER_INVENTORY_STALE");
    expect((await applyMaterialMasterCatalogue({ ...input, expectedDigest: report.digest })).applied).toBeGreaterThan(0);
    const rerun = await inventoryMaterialMasterCatalogue(dbName, true);
    expect(rerun.backfill).toEqual([]);
    expect(rerun.seed).toEqual([]);
    expect((await applyMaterialMasterCatalogue({ ...input, expectedDigest: rerun.digest })).applied).toBe(0);
    expect(await Option.findById(type.id).lean()).toMatchObject({ categoryId: a.id, version: 2 });
    expect(await Option.findById(wrongParent.id).lean()).toMatchObject({ categoryId: b.id, version: 1 });
    expect((await Option.findById(ambiguous.id).lean())?.categoryId).toBeUndefined();
    expect(await Option.countDocuments({ kind: "material_category" })).toBe(MATERIAL_MASTER_SEED.length + 1);
  });
});
