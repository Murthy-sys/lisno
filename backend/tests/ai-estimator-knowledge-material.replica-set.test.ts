import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import PDFDocument from "pdfkit";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createKnowledgeRevisionDigest } from "../src/domain/ai-estimator-knowledge-completeness.js";
import { knowledgeMaterialSchema, knowledgeMaterialItemsSchema, knowledgeMaterialUpdateSchema, type KnowledgeMaterialConfiguration } from "../src/domain/ai-estimator-knowledge-material.js";
import { ProjectModel } from "../src/models/Project.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { mongoMaterialSelectionSource } from "../src/repositories/material-selections-mongo.js";
import { normalizeDesignRules } from "../src/domain/main-line-design-rules.js";
import { createMaterialConfigurationAttachments } from "../src/services/material-configuration-attachments.service.js";
import { createLocalStorage } from "../src/storage/local-storage.js";
import { createAiEstimatorKnowledgeReferenceService } from "../src/services/ai-estimator-knowledge-reference.service.js";
import { errorHandler } from "../src/middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../src/models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../src/models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeAdminRouter, type AiEstimatorKnowledgeAdminRouterServices } from "../src/routes/ai-estimator-knowledge-admin.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { createAiEstimatorKnowledgeContextService } from "../src/services/ai-estimator-knowledge-context.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { authorizationSnapshotFor, type AuthService, type PublicUser } from "../src/services/auth.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const admin: PublicUser = { id: "material-admin", name: "Configuration admin", email: "material-admin@example.test", role: "super_admin" };
const estimator: PublicUser = { id: "material-estimator", name: "Estimator", email: "material-estimator@example.test", role: "estimator_sales" };
const procurement: PublicUser = { id: "material-procurement", name: "Procurement", email: "material-procurement@example.test", role: "procurement" };
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const service = () => createAiEstimatorKnowledgeItemService({ audit: createAuditService(createMemoryRepository()) });

beforeAll(async () => {
  replica = await startMongoReplicaSet("knowledge-material");
  await Promise.all([AiEstimatorKnowledgeMaterialOptionModel.syncIndexes(), AiEstimatorKnowledgeRevisionModel.syncIndexes(),
    AiEstimatorKnowledgeMainLineModel.syncIndexes(), AiEstimatorKnowledgeSectionModel.syncIndexes(),
    AiEstimatorKnowledgeMaterialSpecificationModel.syncIndexes(), AiEstimatorKnowledgeMaterialNameModel.syncIndexes()]);
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, estimator, procurement]) await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email,
    emailNormalized: actor.email, passwordHash: "integration-unused", role: actor.role, active: true,
    accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
  await AiEstimatorKnowledgeBasketModel.create({ _id: "material-basket", name: "Materials", nameNormalized: "materials", displayOrder: 1,
    status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
});
afterAll(async () => { await replica?.stop(); });

async function completeMaterial(item: ReturnType<typeof service>): Promise<KnowledgeMaterialConfiguration> {
  const brand = await item.createMaterialOption(admin, { kind: "brand", name: "Acme" });
  const category = await item.createMaterialMasterOption(admin, { kind: "material_category", name: "Construction materials" });
  const type = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Cement", categoryId: category.id });
  return { description: "Dry material", brandId: brand.id, packSize: "Box of 12 / 20kg", minimumOrderQuantity: 3,
    verificationBeforeDelivery: false, verificationAfterDelivery: true, afterDeliveryResponsibleRoles: ["procurement"], leadTime: "under_3_days", stockCheckRequired: true,
    materialTypeId: type.id, details: { categoryId: category.id }, pricePaise: 50123 };
}

describe("Configuration Material revisions", { timeout: 30_000 }, () => {
  it("requires independent verification owners and preserves legacy ownerless settings through unrelated edits", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Verification owner validation" });
    const { pricePaise: _legacyPrice, ...value } = await completeMaterial(api);
    const update = (operation: "add" | "update", id: string, row: typeof value, engine = true) =>
      api.updateMaterialConfiguration(procurement, line.mainLineId, line.draftRevisionId!, {
        expectedVersion: line.version, category: "material", itemChange: { operation, id, value: row }
      }, true, engine);
    await expect(update("add", "item", { ...value, verificationBeforeDelivery: true }))
      .rejects.toMatchObject({ fields: { "items.item.beforeDeliveryResponsibleRoles": expect.any(String) } });
    line = await update("add", "item", {
      ...value, verificationBeforeDelivery: true, beforeDeliveryResponsibleRoles: ["designer", "site_manager"]
    });
    expect(line.draftRevision?.materialItems?.[0]).toMatchObject({
      beforeDeliveryResponsibleRoles: ["designer", "site_manager"], afterDeliveryResponsibleRoles: ["procurement"]
    });
    line = await update("update", "item", { ...value, verificationBeforeDelivery: false, beforeDeliveryResponsibleRoles: ["designer"] });
    expect(line.draftRevision?.materialItems?.[0]?.beforeDeliveryResponsibleRoles).toBeUndefined();
    line = await update("add", "legacy", { ...value, afterDeliveryResponsibleRoles: undefined }, false);
    line = await update("update", "legacy", { ...value, afterDeliveryResponsibleRoles: undefined, description: "Legacy description updated" });
    const legacy = line.draftRevision?.materialItems?.find(item => item.id === "legacy");
    expect(legacy).toMatchObject({ verificationAfterDelivery: true, description: "Legacy description updated" });
    expect(legacy?.afterDeliveryResponsibleRoles).toBeUndefined();
  });

  it("deduplicates Material Names and maintains named brand scope and per-variant product data", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Named materials" });
    const value = await completeMaterial(api);
    const categoryId = value.details!.categoryId!;
    await expect(api.createMaterialOption(procurement, { kind: "material_category", name: "Unapproved category" }, true))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    const name = { name: "Tile base", categoryId, materialTypeId: value.materialTypeId! };
    const [first, duplicate] = await Promise.all([
      api.createMaterialName(admin, name), api.createMaterialName(admin, { ...name, name: "Tile BASE" })
    ]);
    expect(first.id).toBe(duplicate.id);
    const second = await api.createMaterialName(admin, { ...name, name: "Tile finish" });
    await expect(api.createMaterialName(procurement, name)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const names = await api.listMaterialNames(procurement, { search: "tile" });
    expect(names.items.map(option => option.id).sort()).toEqual([first.id, second.id].sort());
    expect((await api.listMaterialNames(procurement, { id: second.id })).items).toEqual([second]);
    const otherBrandId = (await api.createMaterialOption(admin, { kind: "brand", name: "Alternative" })).id;
    const { brandId, materialTypeId, ...base } = value;
    const detail = (materialId: string, code: string) => ({ ...base, details: { materialId, categoryId, product: { code } } });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: "other-material",
        value: { ...detail(second.id, "OTHER"), brandId, materialTypeId } }
    });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", brandSelection: {
        materialId: first.id, materialTypeId, brandIds: [brandId, otherBrandId],
        brandItemDetails: { [brandId]: detail(first.id, "A"), [otherBrandId]: detail(first.id, "B") }
      }
    });
    expect(line.draftRevision?.materialItems).toMatchObject([
      { id: "other-material", details: { materialId: second.id, product: { code: "OTHER" } } },
      { brandId, details: { materialId: first.id, product: { code: "A" } } },
      { brandId: otherBrandId, details: { materialId: first.id, product: { code: "B" } } }
    ]);
    const definition = (await api.updateMaterialSpecifications(admin, materialTypeId!, {
      action: "save_draft", categoryId, expectedVersion: 0, fields: [
        { id: "usage", label: "Usage", kind: "text", scope: "material", required: false },
        { id: "finish", label: "Finish", kind: "text", scope: "brand", required: false }
      ]
    })).items[0]!;
    await api.updateMaterialSpecifications(admin, materialTypeId!, {
      action: "activate", definitionId: definition.id, expectedVersion: definition.version
    });
    const setSpecification = async (brand: string, usage: string, finish: string) => {
      const row = line.draftRevision!.materialItems!.find(item => item.details?.materialId === first.id && item.brandId === brand)!;
      const { id, materialGroupId: _group, ...details } = row;
      line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
        expectedVersion: line.version, category: "material",
        itemChange: { operation: "update", id,
          value: { ...details, specification: { definitionId: definition.id, values: { usage, finish } } } }
      });
    };
    await setSpecification(brandId!, "Interior", "Matt");
    await setSpecification(otherBrandId, "Interior", "Polished");
    await setSpecification(brandId!, "Interior and exterior", "Matt");
    expect(line.draftRevision?.materialItems?.slice(1)).toMatchObject([
      { brandId, specification: { values: { usage: "Interior and exterior", finish: "Matt" } } },
      { brandId: otherBrandId, specification: { values: { usage: "Interior and exterior", finish: "Polished" } } }
    ]);
  });

  it("validates configured pack ratios, scoped definitions, and protected reference prices", async () => {
    const api = service();
    const reference = createAiEstimatorKnowledgeReferenceService({ audit: createAuditService(createMemoryRepository()) });
    const materialUnit = await reference.createMaster(admin, "uoms", {
      name: "Square feet", code: "Sq.ft", decimalScale: 2, dimension: "area", baseFactor: "0.09290304"
    });
    const packUnit = await reference.createMaster(admin, "uoms", { name: "Box", code: "BOX", decimalScale: 0 });
    const units = await api.listMaterialUnits(procurement);
    expect(units.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: materialUnit.id, purposes: ["work"] }),
      expect.objectContaining({ id: packUnit.id, purposes: ["work"] })
    ]));
    const value = await completeMaterial(api);
    const categoryId = value.details!.categoryId!;
    const materialTypeId = value.materialTypeId!;
    const draft = async (category?: string) => {
      const result = await api.updateMaterialSpecifications(admin, materialTypeId, { action: "save_draft", expectedVersion: 0,
        categoryId: category, fields: category ? [
          { id: "finishes", label: "Finishes", kind: "multi_choice", required: true, choices: [{ id: "matt", label: "Matt" }] },
          { id: "release", label: "Release", kind: "date", required: false },
          { id: "length", label: "Length", kind: "measurement", unit: "mm", required: false, minimum: "1", maximum: "8" }
        ] : [{ id: "finish", label: "Finish", kind: "text", required: true }] });
      const created = result.items.find(entry => entry.status === "draft" && entry.categoryId === category)!;
      await api.updateMaterialSpecifications(admin, materialTypeId, { action: "activate", definitionId: created.id, expectedVersion: created.version });
      return created;
    };
    const typeDefault = await draft();
    const specific = await draft(categoryId);
    expect((await api.listMaterialSpecifications(procurement, materialTypeId)).items).toMatchObject([
      { id: specific.id, categoryId, status: "active" }, { id: typeDefault.id, status: "active" }
    ]);
    let line = await api.createMainLine(admin, "material-basket", { name: "Typed commercial material" });
    const { pricePaise: _old, ...unpriced } = value;
    const item = { ...unpriced, packQuantity: { quantity: "16.25", unit: "Sq.ft" },
      specification: { definitionId: specific.id, values: { finishes: ["matt"], release: "2026-12-07", length: "7.5" } },
      details: { categoryId, materialUnitId: materialUnit.id, packUnitId: packUnit.id,
        commercial: { referencePricePaise: 100_000, priceBasis: "per_pack" as const, gstBps: 1800 } } };
    const save = (actor: PublicUser, operation: "add" | "update", next: typeof item) =>
      api.updateMaterialConfiguration(actor, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material",
        itemChange: { operation, id: "material", value: next } }, true);
    await expect(save(procurement, "add", item)).rejects.toMatchObject({ code: "MATERIAL_REFERENCE_PRICING_FORBIDDEN" });
    await expect(save(admin, "add", { ...item, specification: { ...item.specification, definitionId: typeDefault.id } }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_SPECIFICATION" });
    await expect(save(admin, "add", { ...item, packQuantity: { quantity: "16.123", unit: "Sq.ft" } }))
      .rejects.toMatchObject({ fields: { "items.material.packQuantity.quantity": expect.any(String) } });
    line = await save(admin, "add", item);
    expect(line.draftRevision?.materialItems?.[0]).toMatchObject(item);
    await expect(reference.updateMaster(admin, "uoms", materialUnit.id, { expectedVersion: materialUnit.version, baseFactor: "2" }))
      .rejects.toMatchObject({ code: "REFERENCED_UOM_CONVERSION_IMMUTABLE" });
    line = await save(procurement, "update", { ...item, description: "Preserved pricing",
      details: { ...item.details, commercial: undefined } } as typeof item);
    expect(line.draftRevision?.materialItems?.[0]?.details?.commercial?.referencePricePaise).toBe(100_000);
    const workUnit = await reference.createMaster(admin, "uoms", { name: "Work", code: "WORK", decimalScale: 0 });
    await AiEstimatorKnowledgeSectionModel.updateOne({ mainLineId: line.mainLineId, revisionId: line.draftRevisionId, sectionKey: "overview" },
      { $set: { "payload.uomId": workUnit.id } });
    line = await api.saveMaterialConsumption(admin, line.mainLineId, line.draftRevisionId!, "material", {
      expectedVersion: line.version,
      consumption: { workUomId: workUnit.id, materialUnit: "Sq.ft", unitsPerWorkUnit: "1.25" }
    });
    line = await save(admin, "update", { ...item, packQuantity: { quantity: "16.25", unit: "Square feet" } });
    expect(line.draftRevision?.materialItems?.[0]?.packQuantity).toEqual({ quantity: "16.25", unit: "Sq.ft" });
    const unrelatedUnit = await reference.createMaster(admin, "uoms", {
      name: "Kilogram", code: "KG", decimalScale: 2, purposes: ["material"], dimension: "mass", baseFactor: "1"
    });
    await expect(save(admin, "update", { ...item, packQuantity: undefined,
      details: { ...item.details, materialUnitId: unrelatedUnit.id, packUnitId: undefined } } as unknown as typeof item))
      .rejects.toMatchObject({ fields: { "items.material.details.materialUnitId": expect.any(String) } });
  });

  it("keeps material attachments authenticated, typed, and scoped to their Main Line", async () => {
    const item = service();
    const line = await item.createMainLine(admin, "material-basket", { name: "Catalogue attachments" });
    const other = await item.createMainLine(admin, "material-basket", { name: "Other attachments" });
    const dir = await mkdtemp(join(tmpdir(), "material-configuration-files-"));
    try {
      const materialAttachments = createMaterialConfigurationAttachments(createLocalStorage(dir), 1024 * 1024);
      const http = (actor: PublicUser) => {
        const app = express();
        app.use(express.json());
        const auth = { authenticate: async () => actor, authorization: () => authorizationSnapshotFor(actor.role) } as unknown as AuthService;
        app.use(createAiEstimatorKnowledgeAdminRouter(auth,
          { item, materialEngineEnabled: true, materialAttachments } as AiEstimatorKnowledgeAdminRouterServices));
        app.use(errorHandler);
        return request(app);
      };
      const prefix = "/procurement/material-configuration/main-lines";
      const path = `${prefix}/${line.mainLineId}/attachments`;
      const headers = { Authorization: "Bearer test" };
      const pdf = new PDFDocument();
      const bytes: Buffer[] = [];
      const generated = new Promise<Buffer>((resolve, reject) => {
        pdf.on("data", chunk => bytes.push(Buffer.from(chunk)));
        pdf.once("end", () => resolve(Buffer.concat(bytes)));
        pdf.once("error", reject);
      });
      pdf.text("Material catalogue");
      pdf.end();
      const document = await generated;
      const file = { filename: "catalogue.pdf", contentType: "application/pdf" };
      await http(estimator).post(path).set(headers).attach("file", document, file).expect(403);
      await http(procurement).post(path).set(headers).attach("file", Buffer.from("wrong file"), file).expect(400);
      const upload = await http(procurement).post(path).set(headers).attach("file", document, file).expect(201);
      const specPath = `/admin/ai-estimator-knowledge/main-lines/${line.mainLineId}/specification-datasheets`;
      await http(admin).post(specPath).set(headers).attach("file", document, file).expect(404);
      const section = await item.getSection(admin, line.mainLineId, line.draftRevisionId!, "pricing");
      await expect(item.updateSection(admin, line.mainLineId, line.draftRevisionId!, "pricing", {
        expectedVersion: section.version, payload: { specifications: [{ id: "spec-pdf", name: "Plywood",
          technicalDetails: { thickness: { value: 18, unit: "mm" } } }] }
      })).rejects.toMatchObject({ code: "MATERIAL_TECHNICAL_DETAILS_ONLY" });
      const id = upload.body.data.id;
      expect(upload.body.data).toEqual({ id, filename: "catalogue.pdf", mimeType: "application/pdf", byteSize: document.length });
      await http(admin).get(`${path}/${id}`).set(headers).expect("Content-Type", /application\/pdf/).expect(200);
      await http(admin).get(`${prefix}/${other.mainLineId}/attachments/${id}`).set(headers).expect(404);
      const refreshedLine = await item.getItem(admin, line.mainLineId);
      Object.assign(line, { version: refreshedLine.version });
      const value = await completeMaterial(item);
      const save = (target: typeof line, details: NonNullable<typeof value.details>) => item.updateMaterialConfiguration(
        admin, target.mainLineId, target.draftRevisionId!, { category: "material", expectedVersion: target.version,
          itemChange: { operation: "add", id: "attachment-item", value: { ...value, details: { ...value.details, ...details } } } });
      await expect(save(other, { product: { catalogueId: id } })).rejects.toMatchObject({ code: "INVALID_MATERIAL_DETAILS" });
      await expect(save(line, { imageId: id })).rejects.toMatchObject({ fields: { "items.attachment-item.details.imageId": expect.any(String) } });
      expect((await save(line, { product: { catalogueId: id } })).draftRevision?.materialItems?.[0]?.details).toEqual({
        categoryId: value.details!.categoryId, product: { catalogueId: id }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("adds unequal independent rows, edits and removes only the identified row, and preserves Work neighbours", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Multiple materials" });
    const other = await api.createMainLine(admin, "material-basket", { name: "Other Main Line" });
    const initialSections = await AiEstimatorKnowledgeSectionModel.find({ mainLineId: line.mainLineId }).sort({ _id: 1 }).lean();
    const first = await completeMaterial(api);
    const brand = await api.createMaterialOption(admin, { kind: "brand", name: "Different brand" });
    const second = { ...first, brandId: brand.id, description: "Second item", packSize: "Pack of 5 XL", minimumOrderQuantity: 8, pricePaise: 99001 };
    const save = async (itemChange: any) => { line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", itemChange }); };
    await save({ operation: "add", id: "row-a", value: first });
    await save({ operation: "add", id: "row-b", value: second });
    expect(line.draftRevision?.category).toBe("work");
    expect((await api.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toEqual([{ ...first, id: "row-a" }, { ...second, id: "row-b" }]);
    await save({ operation: "update", id: "row-a", value: { ...first, pricePaise: 12000 } });
    expect(line.draftRevision?.materialItems?.[1]).toEqual({ ...second, id: "row-b" });
    await save({ operation: "remove", id: "row-a" });
    expect(line.draftRevision?.materialItems).toEqual([{ ...second, id: "row-b" }]);
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "work" });
    expect(line.draftRevision?.materialItems).toEqual([{ ...second, id: "row-b" }]);
    expect(await api.getItem(admin, other.mainLineId)).toEqual(other);
    expect(await AiEstimatorKnowledgeSectionModel.find({ mainLineId: line.mainLineId }).sort({ _id: 1 }).lean()).toEqual(initialSections);
    const event = await AuditEventModel.findOne({ action: "ai_estimator_knowledge_material_configuration_updated", "newValues.itemOperation": "remove" }).lean();
    expect(event?.newValues).toMatchObject({ itemId: "row-a", materialItems: [{ id: "row-b" }] });
  });

  it("atomically reconciles brands for one type while preserving retained variants and other types", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Type memberships" });
    const value = await completeMaterial(api);
    const typeId = value.materialTypeId!;
    const brandA = value.brandId!;
    const brandB = (await api.createMaterialOption(admin, { kind: "brand", name: "Second brand" })).id;
    const brandC = (await api.createMaterialOption(admin, { kind: "brand", name: "Third brand" })).id;
    const otherType = (await api.createMaterialMasterOption(admin, { kind: "material_type", name: "Board",
      categoryId: value.details!.categoryId! })).id;
    for (const row of [{ id: "a1", packSize: "small", materialTypeId: typeId }, { id: "a2", packSize: "large", materialTypeId: typeId },
      { id: "other", packSize: "single", materialTypeId: otherType }]) {
      line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material",
        itemChange: { operation: "add", id: row.id, value: { ...value, packSize: row.packSize, materialTypeId: row.materialTypeId } } });
    }
    const original = line.draftRevision!.materialItems!;
    const { brandId, materialTypeId, ...newItemDetails } = value;
    const select = (brandIds: string[], expectedVersion = line.version) => api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!,
      { category: "material", expectedVersion, brandSelection: { materialTypeId: typeId, brandIds, newItemDetails } });
    await expect(select([brandB, "missing-brand"])).rejects.toMatchObject({ code: "INVALID_MATERIAL_REFERENCE" });
    expect((await api.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toEqual(original);
    const initialVersion = line.version;
    line = await select([brandA, brandB, brandC]);
    expect(line.draftRevision!.materialItems!.slice(0, 3)).toEqual(original);
    const added = line.draftRevision!.materialItems!.slice(3);
    expect(added.map(row => row.brandId)).toEqual([brandB, brandC]);
    await expect(select([], initialVersion)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    line = await select([brandB, brandC]);
    expect(line.draftRevision!.materialItems).toEqual([original[2], ...added]);
  });

  it("edits one saved variant and reconciles its checked brands in one version", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Edit checked brands" });
    const value = await completeMaterial(api);
    const { brandId, materialTypeId, ...details } = value;
    for (const id of ["editing", "sibling"]) {
      line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
        expectedVersion: line.version, category: "material", itemChange: { operation: "add", id, value }
      });
    }
    const extra = (await api.createMaterialOption(admin, { kind: "brand", name: "Extra" })).id;
    const newItemDetails = { ...details, packSize: "edited pack" };
    const brandSelection = { editedItemId: "editing", materialTypeId, brandIds: [brandId, extra], newItemDetails };
    const command = { expectedVersion: line.version, category: "material" as const, brandSelection };
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      ...command, brandSelection: { ...brandSelection, editedItemId: "missing" }
    })).rejects.toMatchObject({ code: "MATERIAL_ITEM_NOT_FOUND" });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, command);
    expect(line.version).toBe(command.expectedVersion + 1);
    const groupId = line.draftRevision?.materialItems?.[0]?.materialGroupId;
    expect(groupId).toEqual(expect.any(String));
    expect(line.draftRevision?.materialItems).toEqual([
      { ...value, id: "editing", packSize: "edited pack", materialGroupId: groupId }, { ...value, id: "sibling" },
      { ...value, id: expect.any(String), packSize: "edited pack", brandId: extra, materialGroupId: groupId }
    ]);
  });

  it("links explicit variants to their saved parent and rejects duplicate brands and caller-provided groups", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Explicit variant links" });
    const value = await completeMaterial(api);
    const brandB = await api.createMaterialOption(admin, { kind: "brand", name: "Brand B" });
    const brandC = await api.createMaterialOption(admin, { kind: "brand", name: "Brand C" });
    const typeB = await api.createMaterialOption(admin, { kind: "material_type", name: "Another type" });
    const update = (input: Omit<Parameters<typeof api.updateMaterialConfiguration>[3], "expectedVersion" | "category">, enabled = true) =>
      api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", ...input }, false, enabled);
    line = await update({ material: value });
    const variant = { operation: "add" as const, id: "second", variantOfId: "legacy-material", value: { ...value, brandId: brandB.id } };
    await expect(update({ itemChange: variant }, false)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(update({ itemChange: { ...variant, value: { ...variant.value, materialGroupId: "from-caller" } as typeof variant.value } }))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(update({ itemChange: { ...variant, variantOfId: "other-line-parent" } }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_VARIANT_PARENT" });
    await expect(update({ itemChange: { ...variant, value: { ...variant.value, materialTypeId: typeB.id } } }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_VARIANT_PARENT" });
    await expect(update({ itemChange: { ...variant, value } })).rejects.toMatchObject({ code: "MATERIAL_VARIANT_BRAND_ALREADY_EXISTS" });
    line = await update({ itemChange: variant });
    const groupId = line.draftRevision?.materialItems?.[0]?.materialGroupId;
    expect(groupId).toEqual(expect.any(String));
    expect(line.draftRevision?.materialItems).toEqual([
      { ...value, id: "legacy-material", materialGroupId: groupId },
      { ...variant.value, id: "second", materialGroupId: groupId }
    ]);
    await expect(update({ itemChange: { ...variant, id: "third" } })).rejects.toMatchObject({ code: "MATERIAL_VARIANT_BRAND_ALREADY_EXISTS" });
    await expect(update({ itemChange: { operation: "update", id: "second", value } }))
      .rejects.toMatchObject({ code: "MATERIAL_VARIANT_BRAND_ALREADY_EXISTS" });
    line = await update({ itemChange: { operation: "update", id: "second", value: { ...value, brandId: brandC.id } } });
    expect(line.draftRevision?.materialItems?.[1]).toMatchObject({ materialGroupId: groupId, brandId: brandC.id });
    const { brandId: _brand, materialTypeId: _type, ...newItemDetails } = value;
    const brandD = await api.createMaterialOption(admin, { kind: "brand", name: "Brand D" });
    line = await update({ brandSelection: { materialTypeId: typeB.id, brandIds: [brandB.id, brandD.id], newItemDetails } }, false);
    expect(line.draftRevision?.materialItems?.filter(row => row.materialTypeId === typeB.id)
      .map(row => row.materialGroupId)).toEqual([undefined, undefined]);
  });

  it("fences concurrent specification drafts, restricts authority, and audits immutable history", async () => {
    const api = service();
    const materialTypeId = (await api.createMaterialOption(admin, { kind: "material_type", name: "Composite" })).id;
    const fields = [{ id: "thickness", label: "Thickness", kind: "decimal" as const, required: true, unit: "mm", minimum: "0.10" }];
    const create = { action: "save_draft" as const, expectedVersion: 0, fields };
    await expect(api.updateMaterialSpecifications(procurement, materialTypeId, create)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.listMaterialSpecifications(estimator, materialTypeId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const concurrent = await Promise.allSettled([api.updateMaterialSpecifications(admin, materialTypeId, create),
      api.updateMaterialSpecifications(admin, materialTypeId, create)]);
    expect(concurrent.map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(concurrent.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_SPECIFICATION_VERSION_CONFLICT" } });
    expect(await api.listMaterialSpecifications(procurement, materialTypeId)).toEqual({ items: [] });
    const draft = (await api.listMaterialSpecifications(admin, materialTypeId)).items[0]!;
    const activated = (await api.updateMaterialSpecifications(admin, materialTypeId, { action: "activate", definitionId: draft.id,
      expectedVersion: draft.version })).items[0]!;
    expect(activated).toMatchObject({ status: "active", revisionNumber: 1, fields: [{ minimum: "0.1" }] });
    const nextFields = [{ id: "grade", label: "Grade", kind: "choice" as const, required: true, choices: [{ id: "a", label: "A" }] }];
    const next = (await api.updateMaterialSpecifications(admin, materialTypeId, { ...create, fields: nextFields })).items[0]!;
    await api.updateMaterialSpecifications(admin, materialTypeId, { action: "activate", definitionId: next.id, expectedVersion: next.version });
    await expect(api.updateMaterialSpecifications(admin, materialTypeId, { action: "retire", definitionId: draft.id,
      expectedVersion: activated.version })).rejects.toMatchObject({ code: "MATERIAL_SPECIFICATION_VERSION_CONFLICT" });
    const history = (await api.listMaterialSpecifications(procurement, materialTypeId)).items;
    expect(history).toMatchObject([{ id: next.id, status: "active", revisionNumber: 2, fields: nextFields },
      { id: draft.id, status: "retired", revisionNumber: 1, fields: activated.fields }]);
    await api.updateMaterialSpecifications(admin, materialTypeId, { action: "retire", definitionId: next.id, expectedVersion: history[0]!.version });
    expect((await api.listMaterialSpecifications(procurement, materialTypeId)).items.map(item => item.status)).toEqual(["retired", "retired"]);
    expect(await AuditEventModel.countDocuments({ entityType: "ai_estimator_knowledge_material_specification", actorId: admin.id })).toBe(6);
  });

  it("renames only Material types by stable ID, fences competing labels, and leaves saved references intact", async () => {
    const api = service();
    const line = await api.createMainLine(admin, "material-basket", { name: "Type label references" });
    const value = await completeMaterial(api);
    const materialTypeId = value.materialTypeId!;
    const existing = await api.createMaterialOption(admin, { kind: "material_type", name: "Dry products" });
    await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { category: "material", expectedVersion: line.version,
      itemChange: { operation: "add", id: "dry-product", value } });
    const savedRevision = await AiEstimatorKnowledgeRevisionModel.findById(line.draftRevisionId).lean();
    const draft = (await api.updateMaterialSpecifications(admin, materialTypeId, {
      action: "save_draft", expectedVersion: 0, fields: [{ id: "bagged", label: "Bagged", kind: "boolean", required: false }]
    })).items[0]!;
    const command = { expectedName: "Cement", newName: "Concrete products" };
    await expect(api.updateMaterialTypeLabel(procurement, materialTypeId, command)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.updateMaterialTypeLabel(admin, value.brandId!, { ...command, expectedName: "Acme" })).rejects.toMatchObject({ code: "MATERIAL_TYPE_NOT_FOUND" });
    await expect(api.updateMaterialTypeLabel(admin, materialTypeId, { ...command, newName: "dry  PRODUCTS" })).rejects
      .toMatchObject({ code: "MATERIAL_OPTION_NAME_IN_USE" });
    const attempts = await Promise.allSettled([api.updateMaterialTypeLabel(admin, materialTypeId, command),
      api.updateMaterialTypeLabel(admin, materialTypeId, { ...command, newName: "Cementitious products" })]);
    const winner = attempts.find(result => result.status === "fulfilled")?.value;
    expect(winner).toMatchObject({ id: materialTypeId, kind: "material_type" });
    expect(attempts.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_TYPE_LABEL_CONFLICT" } });
    expect((await api.listMaterialOptions(procurement, "material_type", undefined, true)).items).toEqual(expect.arrayContaining([winner, existing]));
    expect(await AiEstimatorKnowledgeRevisionModel.findById(line.draftRevisionId).lean()).toEqual(savedRevision);
    expect((await api.listMaterialSpecifications(admin, materialTypeId)).items).toEqual([draft]);
    expect(await AuditEventModel.countDocuments({ entityType: "ai_estimator_knowledge_material_option", entityId: materialTypeId,
      action: "ai_estimator_knowledge_material_configuration_updated" })).toBe(1);
  });

  it("validates typed rows against their own pin, preserves legacy rows, and requires complete values at activation", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Typed and legacy" });
    const value = await completeMaterial(api);
    const materialTypeId = value.materialTypeId!;
    const save = (operation: "add" | "update", id: string, details: typeof value) =>
      api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
        category: "material", expectedVersion: line.version, itemChange: { operation, id, value: details }
      });
    line = await save("add", "legacy-row", value);
    const draft = (await api.updateMaterialSpecifications(admin, materialTypeId, { action: "save_draft", expectedVersion: 0,
      fields: [{ id: "width", label: "Width", kind: "decimal", required: true, minimum: "1", maximum: "12.5", unit: "cm" }] })).items[0]!;
    await api.updateMaterialSpecifications(admin, materialTypeId, { action: "activate", definitionId: draft.id, expectedVersion: draft.version });
    await expect(save("add", "typed-row", value)).rejects.toMatchObject({ code: "INVALID_MATERIAL_SPECIFICATION",
      fields: { "items.typed-row.specification.definitionId": expect.any(String) } });
    await expect(save("add", "typed-row", { ...value, specification: { definitionId: draft.id, values: { width: "12.6" } } }))
      .rejects.toMatchObject({ fields: { "items.typed-row.specification.values.width": expect.any(String) } });
    line = await save("add", "typed-row", { ...value, specification: { definitionId: draft.id, values: {} } });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { category: "material", expectedVersion: line.version });
    await expect(api.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version })).rejects
      .toMatchObject({ code: "INVALID_MATERIAL_SPECIFICATION", fields: { "specification.values.width": expect.any(String) } });
    const revised = (await api.updateMaterialSpecifications(admin, materialTypeId, { action: "save_draft", expectedVersion: 0,
      fields: [{ id: "width", label: "Size confirmed", kind: "boolean", required: true }] })).items[0]!;
    await api.updateMaterialSpecifications(admin, materialTypeId, { action: "activate", definitionId: revised.id, expectedVersion: revised.version });
    const typed = { ...value, specification: { definitionId: draft.id, values: { width: "5.50" } },
      packQuantity: { quantity: "2.500", unit: "kg" } };
    await expect(save("add", "new-old-pin", typed)).rejects.toMatchObject({ code: "INVALID_MATERIAL_SPECIFICATION" });
    line = await save("update", "typed-row", typed);
    line = await save("update", "legacy-row", { ...value, description: "Edited legacy" });
    const active = await api.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version });
    expect(active.activeRevision?.materialItems).toEqual([
      { ...value, id: "legacy-row", description: "Edited legacy" },
      { ...typed, id: "typed-row", specification: { definitionId: draft.id, values: { width: "5.5" } },
        packQuantity: { quantity: "2.5", unit: "kg" } }
    ]);
    const secondBrand = await api.createMaterialOption(admin, { kind: "brand", name: "Second typed brand" });
    const { brandId, materialTypeId: _type, pricePaise: _price, ...editedItemDetails } = typed;
    const grouped = await api.updateMaterialConfiguration(procurement, active.mainLineId, active.activeRevisionId!, {
      category: "material", expectedVersion: active.version, brandSelection: { materialTypeId, editedItemId: "typed-row",
        brandIds: [brandId!, secondBrand.id], editedItemDetails,
        newItemDetails: { ...editedItemDetails, specification: { definitionId: revised.id, values: { width: false } } } }
    }, true);
    expect(grouped.activeRevision?.materialItems).toEqual(active.activeRevision?.materialItems);
    const edited = grouped.draftRevision?.materialItems?.find(row => row.id === "typed-row");
    const added = grouped.draftRevision?.materialItems?.find(row => row.brandId === secondBrand.id);
    expect(edited).toMatchObject({ specification: { definitionId: draft.id, values: { width: "5.5" } },
      materialGroupId: expect.any(String), pricePaise: value.pricePaise });
    expect(added).toMatchObject({ specification: { definitionId: revised.id, values: { width: false } }, materialGroupId: edited?.materialGroupId });
  });

  it("applies workbook rows within the caller's transaction and leaves preview and failed batches side-effect free", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Workbook catalogue edits" });
    const value = await completeMaterial(api);
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      category: "material", expectedVersion: line.version, itemChange: { operation: "add", id: "existing", value }
    });
    const { pricePaise, ...withoutPrice } = value;
    const input = { expectedVersion: line.version, itemChanges: [
      { operation: "update" as const, id: "existing", value: { ...withoutPrice, description: "Revised" } },
      { operation: "add" as const, id: "new-row", value: { ...withoutPrice, packSize: "New pack" } }
    ] };
    await api.validateMaterialConfigurationBatch(procurement, line.mainLineId, line.draftRevisionId!, input);
    expect(await AiEstimatorKnowledgeMaterialOptionModel.countDocuments({ name: "New pack" })).toBe(0);
    const apply = (command = input, abort = false) => mongoose.connection.transaction(async session => {
      await api.saveMaterialConfigurationBatchInSession(procurement, line.mainLineId, line.draftRevisionId!, command, session);
      if (abort) throw new Error("Receipt write failed");
    });
    const invalid = { ...input, itemChanges: [input.itemChanges[0]!, {
      ...input.itemChanges[1]!, value: { ...input.itemChanges[1]!.value, brandId: "missing" }
    }] };
    await expect(apply(invalid)).rejects.toMatchObject({ fields: { "items.new-row.brandId": "Option is unavailable." } });
    await expect(apply(input, true)).rejects.toThrow("Receipt write failed");
    expect(await api.getItem(admin, line.mainLineId)).toEqual(line);
    expect(await AiEstimatorKnowledgeMaterialOptionModel.countDocuments({ name: "New pack" })).toBe(0);
    await apply();
    const saved = await api.getItem(admin, line.mainLineId);
    expect(saved.version).toBe(line.version + 1);
    expect(saved.draftRevision?.materialItems).toEqual([
      { ...value, id: "existing", description: "Revised", pricePaise },
      { ...withoutPrice, id: "new-row", packSize: "New pack" }
    ]);
    await expect(apply()).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });

  it("saves Work consumption through administrator authority and preserves it across regular material edits", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Material consumption" });
    const value = await completeMaterial(api);
    const workUomId = "uom-area";
    await AiEstimatorKnowledgeUomModel.create({ _id: workUomId, code: "SQFT", name: "Square feet", decimalScale: 3,
      displayOrder: 0, status: "active", createdById: admin.id, updatedById: admin.id });
    const overview = await api.getSection(admin, line.mainLineId, line.draftRevisionId!, "overview");
    const updated = await api.updateSection(admin, line.mainLineId, line.draftRevisionId!, "overview", {
      expectedVersion: overview.version, expectedAggregateVersion: line.version, payload: { uomId: workUomId }
    });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      category: "material", expectedVersion: updated.aggregateVersion, itemChange: { operation: "add", id: "mapped",
        value: { ...value, packQuantity: { quantity: "12.5", unit: "kg" } } }
    });
    const consumption = { workUomId, materialUnit: "kg", unitsPerWorkUnit: "0.3750" };
    const save = (actor: PublicUser, next: typeof consumption | null, expectedVersion = line.version) =>
      api.saveMaterialConsumption(actor, line.mainLineId, line.draftRevisionId!, "mapped", { expectedVersion, consumption: next });
    await expect(save(procurement, consumption)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(save(admin, { ...consumption, workUomId: "uom-unrelated" })).rejects.toMatchObject({ code: "INVALID_MATERIAL_WORK_UOM" });
    await expect(save(admin, { ...consumption, materialUnit: "lb" })).rejects.toMatchObject({ code: "MATERIAL_CONSUMPTION_UNIT_MISMATCH" });
    const originalVersion = line.version;
    line = await save(admin, consumption);
    expect(line.draftRevision).toMatchObject({ category: "work", materialItems: [ {
      id: "mapped", pricePaise: 50123, consumption: { ...consumption, unitsPerWorkUnit: "0.375" }
    }] });
    await expect(save(admin, null, originalVersion)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const { pricePaise: _price, ...details } = value;
    const common = { category: "material" as const, expectedVersion: line.version };
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      ...common, itemChange: { operation: "update", id: "mapped", value: { ...details, consumption } as typeof details }
    })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    line = await api.updateMaterialConfiguration(procurement, line.mainLineId, line.draftRevisionId!, {
      ...common, itemChange: { operation: "update", id: "mapped", value: { ...details, description: "Edited material" } }
    }, true);
    expect(line.draftRevision?.materialItems?.[0]).toMatchObject({ description: "Edited material", pricePaise: 50123,
      consumption: { ...consumption, unitsPerWorkUnit: "0.375" } });
    const otherBrand = await api.createMaterialOption(admin, { kind: "brand", name: "Other material brand" });
    for (const actor of [admin, procurement]) {
      await expect(api.updateMaterialConfiguration(actor, line.mainLineId, line.draftRevisionId!, {
        category: "material", expectedVersion: line.version, itemChange: { operation: "update", id: "mapped",
          value: { ...details, brandId: otherBrand.id } }
      }, actor.role === "procurement")).rejects.toMatchObject({ code: "MATERIAL_CONSUMPTION_IN_USE" });
      await expect(api.updateMaterialConfiguration(actor, line.mainLineId, line.draftRevisionId!, {
        category: "material", expectedVersion: line.version, itemChange: { operation: "remove", id: "mapped" }
      }, actor.role === "procurement")).rejects.toMatchObject({ code: "MATERIAL_CONSUMPTION_IN_USE" });
    }
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      category: "material", expectedVersion: line.version, brandSelection: { materialTypeId: value.materialTypeId!, brandIds: [] }
    })).rejects.toMatchObject({ code: "MATERIAL_CONSUMPTION_IN_USE" });
    line = await save(admin, null);
    expect(line.draftRevision?.materialItems?.[0]?.consumption).toBeUndefined();
  });

  it("normalizes legacy rows without writes and never resurrects a removed legacy item", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Legacy" });
    expect((await AiEstimatorKnowledgeRevisionModel.findById(line.draftRevisionId).lean())?.materialItems).toBeUndefined();
    const material = await completeMaterial(api);
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", material });
    const before = await AiEstimatorKnowledgeRevisionModel.findById(line.draftRevisionId).lean();
    expect((await api.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toEqual([{ ...material, id: "legacy-material" }]);
    expect(await AiEstimatorKnowledgeRevisionModel.findById(line.draftRevisionId).lean()).toEqual(before);
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", itemChange: { operation: "remove", id: "legacy-material" } });
    expect(line.draftRevision).toMatchObject({ material: null, materialItems: [], completeness: { percentage: 0 } });
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", material })).rejects.toMatchObject({ code: "MATERIAL_ITEMS_CLIENT_UPDATE_REQUIRED" });
    await expect(api.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version })).rejects.toMatchObject({ code: "KNOWLEDGE_ACTIVATION_BLOCKED" });
    expect((await api.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toEqual([]);
  });

  it("rejects row retries, stale writers, foreign IDs and denied actors without losing accepted rows", async () => {
    const api = service();
    const line = await api.createMainLine(admin, "material-basket", { name: "Conflicts" });
    const value = await completeMaterial(api);
    const input = { expectedVersion: line.version, category: "material" as const, itemChange: { operation: "add" as const, id: "stable-attempt", value } };
    await expect(api.updateMaterialConfiguration(estimator, line.mainLineId, line.draftRevisionId!, input)).rejects.toMatchObject({ status: 403 });
    const results = await Promise.allSettled([api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, input), api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { ...input, itemChange: { ...input.itemChange, id: "other-attempt" } })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const saved = await api.getItem(admin, line.mainLineId);
    const id = saved.draftRevision!.materialItems![0]!.id;
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { ...input, expectedVersion: saved.version, itemChange: { ...input.itemChange, id } })).rejects.toMatchObject({ code: "MATERIAL_ITEM_ALREADY_EXISTS" });
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { ...input, itemChange: { operation: "remove", id } })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: saved.version, category: "material", itemChange: { operation: "remove", id: "foreign-row" } })).rejects.toMatchObject({ code: "MATERIAL_ITEM_NOT_FOUND" });
    expect(await api.getItem(admin, line.mainLineId)).toEqual(saved);
    expect(await AuditEventModel.countDocuments({ action: "ai_estimator_knowledge_material_configuration_updated" })).toBe(1);
  });

  it("clones all row IDs, preserves historical digests, and blocks incomplete row activation", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "History" });
    const value = await completeMaterial(api);
    for (const id of ["a", "b"]) line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", itemChange: { operation: "add", id, value: { ...value, pricePaise: id === "a" ? 10000 : 17000 } } });
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material" });
    const rows = line.draftRevision!.materialItems;
    const active = await api.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version });
    const historical = await AiEstimatorKnowledgeRevisionModel.findById(active.activeRevisionId).lean();
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, active.activeRevisionId!, { expectedVersion: active.version, category: "material", itemChange: { operation: "remove", id: "a" } })).rejects.toMatchObject({ code: "KNOWLEDGE_REVISION_IMMUTABLE" });
    line = await api.createRevision(admin, line.mainLineId, { expectedVersion: active.version });
    expect(line.draftRevision?.materialItems).toEqual(rows);
    const duplicate = await api.duplicate(admin, line.mainLineId, { expectedVersion: line.version, name: "Multiple copy" });
    expect(duplicate.draftRevision?.materialItems).toEqual(rows);
    const { verificationBeforeDelivery, ...incomplete } = value;
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", itemChange: { operation: "update", id: "b", value: incomplete } });
    expect(line.blockers).toContainEqual(expect.objectContaining({ message: expect.stringContaining("item b") }));
    await expect(api.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version })).rejects.toMatchObject({ code: "KNOWLEDGE_ACTIVATION_BLOCKED" });
    expect(await AiEstimatorKnowledgeRevisionModel.findById(active.activeRevisionId).lean()).toEqual(historical);
  });

  it("reads and activates an unpriced Material draft despite stored legacy price blockers", async () => {
    const api = service();
    let line = await api.createMainLine(admin, "material-basket", { name: "Optional pack price" });
    const { pricePaise, ...unpriced } = await completeMaterial(api);
    line = await api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", material: unpriced
    });
    const draftId = line.draftRevisionId!;
    const legacyFinding = { code: "MATERIAL_PRICEPAISE_REQUIRED", sectionKey: "advanced",
      message: "Price is required for item legacy-material before activation.", blocking: true };
    await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: draftId }, { $set: { completeness: {
      percentage: 90, sections: [{ sectionKey: "advanced", state: "needs_attention", findings: [legacyFinding] }],
      blockers: [legacyFinding], warnings: []
    } } });
    const read = await api.getItem(admin, line.mainLineId);
    expect(read.blockers).toEqual([]);
    expect(read.draftRevision?.completeness).toMatchObject({ percentage: 100, blockers: [] });
    const stored = await AiEstimatorKnowledgeRevisionModel.findById(draftId).lean();
    expect(stored?.completeness.blockers).toEqual([legacyFinding]);
    const active = await api.activate(admin, line.mainLineId, draftId, { expectedVersion: line.version });
    expect(active.activeRevisionId).toBe(draftId);
    expect(active.activeRevision?.materialItems[0]?.pricePaise).toBeUndefined();
  });

  it("validates item commands, collection IDs and row-owned references without partial writes", async () => {
    const api = service();
    const line = await api.createMainLine(admin, "material-basket", { name: "Validation" });
    const value = await completeMaterial(api);
    const base = { expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: "row-a", value } };
    for (const key of ["description", "brandId", "packSize", "minimumOrderQuantity", "materialTypeId"]) {
      const incomplete = { ...value }; delete incomplete[key as keyof typeof incomplete];
      expect(knowledgeMaterialUpdateSchema.safeParse({ ...base, itemChange: { ...base.itemChange, value: incomplete } }).success).toBe(false);
    }
    expect(knowledgeMaterialUpdateSchema.safeParse({ ...base, material: value }).success).toBe(false);
    expect(knowledgeMaterialItemsSchema.safeParse([{ id: "same" }, { id: "same" }]).success).toBe(false);
    expect(knowledgeMaterialItemsSchema.safeParse(Array.from({ length: 101 }, (_, index) => ({ id: `row-${index}` }))).success).toBe(false);
    const before = await api.getItem(admin, line.mainLineId);
    await expect(api.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { ...base, category: "material", itemChange: { operation: "add", id: "row-a", value: { ...value, brandId: "foreign-brand", packSize: "Do not persist this pack" } } })).rejects.toMatchObject({ code: "INVALID_MATERIAL_REFERENCE", fields: { "items.row-a.brandId": "Option is unavailable." } });
    expect(await api.getItem(admin, line.mainLineId)).toEqual(before);
    expect(await AiEstimatorKnowledgeMaterialOptionModel.countDocuments({ name: "Do not persist this pack" })).toBe(0);
  });

  it("round-trips all fields, preserves Work sections and isolates another line", async () => {
    const item = service();
    const first = await item.createMainLine(admin, "material-basket", { name: "First" });
    const second = await item.createMainLine(admin, "material-basket", { name: "Second" });
    expect(first.draftRevision).toMatchObject({ category: "work", material: null });
    const before = await AiEstimatorKnowledgeSectionModel.find({ mainLineId: first.mainLineId }).sort({ _id: 1 }).lean();
    const material = await completeMaterial(item);
    const saved = await item.updateMaterialConfiguration(admin, first.mainLineId, first.draftRevisionId!, { expectedVersion: first.version, category: "material", material });
    expect(saved.draftRevision).toMatchObject({ category: "material", material, completeness: { percentage: 100, blockers: [] } });
    expect(saved.completeness.percentage).toBe(100);
    expect((await item.getItem(admin, first.mainLineId)).draftRevision?.material).toEqual(material);
    expect(await AiEstimatorKnowledgeSectionModel.find({ mainLineId: first.mainLineId }).sort({ _id: 1 }).lean()).toEqual(before);
    expect(await item.getItem(admin, second.mainLineId)).toEqual(second);
    expect((await item.listMaterialOptions(admin, "pack_size")).items).toMatchObject([{ name: material.packSize }]);
    const work = await item.updateMaterialConfiguration(admin, first.mainLineId, first.draftRevisionId!, { expectedVersion: saved.version, category: "work" });
    expect(work.draftRevision).toMatchObject({ category: "work", material });
    expect(work.blockers.some(blocker => blocker.code === "MISSING_UOM")).toBe(true);
  });

  it("enforces CAS, authorization, reference ownership and immutable history", async () => {
    const item = service();
    const first = await item.createMainLine(admin, "material-basket", { name: "First" });
    const material = await completeMaterial(item);
    await expect(item.updateMaterialConfiguration(estimator, first.mainLineId, first.draftRevisionId!, { expectedVersion: first.version, category: "material", material })).rejects.toMatchObject({ status: 403 });
    await expect(item.updateMaterialConfiguration(admin, first.mainLineId, first.draftRevisionId!, { expectedVersion: first.version, category: "material", material: { ...material, brandId: "foreign-brand" } })).rejects.toMatchObject({ code: "INVALID_MATERIAL_REFERENCE" });
    const saved = await item.updateMaterialConfiguration(admin, first.mainLineId, first.draftRevisionId!, { expectedVersion: first.version, category: "material", material });
    await expect(item.updateMaterialConfiguration(admin, first.mainLineId, first.draftRevisionId!, { expectedVersion: first.version, category: "work" })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const active = await item.activate(admin, saved.mainLineId, saved.draftRevisionId!, { expectedVersion: saved.version });
    await expect(item.updateMaterialConfiguration(admin, active.mainLineId, active.activeRevisionId!, { expectedVersion: active.version, category: "work" })).rejects.toMatchObject({ code: "KNOWLEDGE_REVISION_IMMUTABLE" });
    expect(await AuditEventModel.countDocuments({ action: "ai_estimator_knowledge_material_configuration_updated" })).toBe(1);
  });

  it("blocks incomplete activation, copies Material without Work requirements, and keeps active snapshots", async () => {
    const item = service();
    let line = await item.createMainLine(admin, "material-basket", { name: "Material" });
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", material: { packSize: "Loose", pricePaise: 0 } });
    await expect(item.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version })).rejects.toMatchObject({ code: "KNOWLEDGE_ACTIVATION_BLOCKED" });
    const material = await completeMaterial(item);
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material", material });
    const active = await item.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version });
    const historical = await AiEstimatorKnowledgeRevisionModel.findById(active.activeRevisionId).lean();
    const draft = await item.createRevision(admin, active.mainLineId, { expectedVersion: active.version });
    expect(draft.draftRevision).toMatchObject({ category: "material", material });
    const duplicate = await item.duplicate(admin, draft.mainLineId, { expectedVersion: draft.version, name: "Copy" });
    expect(duplicate.draftRevision).toMatchObject({ category: "material", material });
    await item.updateMaterialConfiguration(admin, draft.mainLineId, draft.draftRevisionId!, { expectedVersion: draft.version, category: "material", material: { ...material, pricePaise: 90100 } });
    expect(await AiEstimatorKnowledgeRevisionModel.findById(active.activeRevisionId).lean()).toEqual(historical);
  });

  it("reuses equivalent concurrent options and restricts existing Work brands to their current item", async () => {
    const item = service();
    const options = await Promise.all(["  Cement  ", "cement", "CEMENT"].map(name => item.createMaterialOption(admin, { kind: "material_type", name })));
    expect(new Set(options.map(option => option.id)).size).toBe(1);
    expect(await AiEstimatorKnowledgeMaterialOptionModel.countDocuments({ kind: "material_type" })).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "ai_estimator_knowledge_material_option_created" })).toBe(1);
    const line = await item.createMainLine(admin, "material-basket", { name: "Source" });
    const other = await item.createMainLine(admin, "material-basket", { name: "Other" });
    const pricing = await item.getSection(admin, line.mainLineId, line.draftRevisionId!, "pricing");
    await item.updateSection(admin, line.mainLineId, line.draftRevisionId!, "pricing", { expectedVersion: pricing.version, expectedAggregateVersion: line.version, payload: { brands: [{ id: "saved-brand", name: "Saved brand" }] } });
    expect((await item.listMaterialOptions(admin, "brand", line.mainLineId)).items).toContainEqual({ id: "saved-brand", kind: "brand", name: "Saved brand" });
    const refreshed = await item.getItem(admin, line.mainLineId);
    const saved = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: refreshed.version, category: "material", material: { brandId: "saved-brand" } });
    const duplicate = await item.duplicate(admin, line.mainLineId, { expectedVersion: saved.version, name: "Brand copy" });
    expect(duplicate.draftRevision?.material?.brandId).toBe("saved-brand");
    await expect(item.updateMaterialConfiguration(admin, duplicate.mainLineId, duplicate.draftRevisionId!, { expectedVersion: duplicate.version, category: "material", material: { brandId: "saved-brand" } })).resolves.toMatchObject({ draftRevision: { material: { brandId: "saved-brand" } } });
    await expect(item.updateMaterialConfiguration(admin, other.mainLineId, other.draftRevisionId!, { expectedVersion: other.version, category: "material", material: { brandId: "saved-brand" } })).rejects.toMatchObject({ code: "INVALID_MATERIAL_REFERENCE" });
  });

  it("saves two different items concurrently with one reusable pack-size suggestion", async () => {
    const item = service();
    const first = await item.createMainLine(admin, "material-basket", { name: "Concurrent first" });
    const second = await item.createMainLine(admin, "material-basket", { name: "Concurrent second" });
    const results = await Promise.all([first, second].map((line, index) => item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", material: { packSize: "Shared 20 kg pack", pricePaise: index ? 90100 : 50123 }
    })));
    expect(results.map(line => line.draftRevision?.material?.pricePaise)).toEqual([50123, 90100]);
    expect(await AiEstimatorKnowledgeMaterialOptionModel.countDocuments({ kind: "pack_size" })).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "ai_estimator_knowledge_material_configuration_updated" })).toBe(2);
  });

  it("refuses Material Work pricing without falling back to the saved Work payload", async () => {
    const item = service();
    let line = await item.createMainLine(admin, "material-basket", { name: "Material" });
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material" });
    const context = createAiEstimatorKnowledgeContextService();
    await expect(context.resolve(admin, { mainBasketId: "material-basket", mainLineId: line.mainLineId })).rejects.toMatchObject({ code: "MATERIAL_CONFIGURATION_NOT_PRICEABLE" });
  });

  it("resolves the Work context on the same Material revision when its Work unit is configured", async () => {
    const item = service();
    const reference = createAiEstimatorKnowledgeReferenceService({ audit: createAuditService(createMemoryRepository()) });
    const uom = await reference.createMaster(admin, "uoms", { code: "SQFT", name: "Square feet", decimalScale: 2 });
    let line = await item.createMainLine(admin, "material-basket", { name: "Work with material" });
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version, category: "material" });
    await AiEstimatorKnowledgeSectionModel.updateOne({ mainLineId: line.mainLineId, revisionId: line.draftRevisionId, sectionKey: "overview" },
      { $set: { payload: { uomId: uom.id }, applicability: "configured" } });
    const context = createAiEstimatorKnowledgeContextService();
    await expect(context.resolve(admin, { mainBasketId: "material-basket", mainLineId: line.mainLineId }))
      .resolves.toMatchObject({ lineage: { revisionId: line.draftRevisionId } });
  });

  it("checks Work pricing validation when activating a Material revision with configured Work pricing", async () => {
    const item = service();
    let line = await item.createMainLine(admin, "material-basket", { name: "Hybrid activation" });
    const material = await completeMaterial(item);
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", material });
    await AiEstimatorKnowledgeSectionModel.updateOne({ mainLineId: line.mainLineId, revisionId: line.draftRevisionId, sectionKey: "advanced" },
      { $set: { applicability: "configured", payload: { modeCalculations: { sub_vendor: { baseRatePaise: 2500 } } } } });
    await expect(item.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version }))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: { "payload.modeCalculations.pmc": expect.any(String) } });
  });

  it("checks saved Material references when activating a Work revision", async () => {
    const item = service();
    let line = await item.createMainLine(admin, "material-basket", { name: "Work activation with material" });
    const material = await completeMaterial(item);
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: "material-row", value: material } });
    expect(line.draftRevision?.category).toBe("work");
    await AiEstimatorKnowledgeMaterialOptionModel.deleteOne({ _id: material.brandId });
    await expect(item.activate(admin, line.mainLineId, line.draftRevisionId!, { expectedVersion: line.version }))
      .rejects.toMatchObject({ code: "INVALID_MATERIAL_REFERENCE", fields: { brandId: "Option is unavailable." } });
  });

  it("validates route bodies and protects Material endpoints", async () => {
    const item = service();
    const line = await item.createMainLine(admin, "material-basket", { name: "HTTP" });
    function appFor(actor: PublicUser) {
      const app = express(); app.use(express.json());
      const auth = { authenticate: async () => actor, authorization: () => authorizationSnapshotFor(actor.role) } as unknown as AuthService;
      app.use("/api/v1", createAiEstimatorKnowledgeAdminRouter(auth, { item } as AiEstimatorKnowledgeAdminRouterServices));
      app.use(errorHandler); return app;
    }
    const path = `/api/v1/admin/ai-estimator-knowledge/main-lines/${line.mainLineId}/revisions/${line.draftRevisionId}/material-configuration`;
    for (const material of [{ minimumOrderQuantity: 0 }, { minimumOrderQuantity: 1.2 }, { pricePaise: -1 }, { pricePaise: 1.5 }, { packSize: " " }, { leadTime: "tomorrow" }, { stockCheckRequired: "yes" }, { unexpected: true }]) {
      expect((await request(appFor(admin)).put(path).set("Authorization", "Bearer test").send({ expectedVersion: line.version, category: "material", material })).status).toBe(400);
    }
    expect((await request(appFor(estimator)).get("/api/v1/admin/ai-estimator-knowledge/material-options?kind=brand").set("Authorization", "Bearer test")).status).toBe(403);
    const created = await request(appFor(admin)).post("/api/v1/admin/ai-estimator-knowledge/material-options").set("Authorization", "Bearer test").send({ kind: "brand", name: "HTTP brand" });
    expect(created.status).toBe(201);
    expect((await request(appFor(admin)).put(path).set("Authorization", "Bearer test").send({ expectedVersion: line.version, category: "material", material: { packSize: "123abc", brandId: created.body.data.id } })).status).toBe(200);
  });

  it.each([procurement, admin])("shares scoped Procurement saves from $role with Designer and protects the active Work revision", async actor => {
    const item = service();
    const reference = createAiEstimatorKnowledgeReferenceService({ audit: createAuditService(createMemoryRepository()) });
    const subBasket = await reference.createSubBasket(admin, "material-basket", { name: "Sheet materials" });
    let line = await item.createMainLine(admin, "material-basket", { name: "Shared Main Line", subBasketId: subBasket.id });
    const neighbor = await item.createMainLine(admin, "material-basket", { name: "Ungrouped neighbor" });
    const initialValue = await completeMaterial(item);
    line = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "work", itemChange: { operation: "add", id: "admin-item", value: initialValue }
    });
    const activeRevisionId = line.draftRevisionId!;
    const designPayload = normalizeDesignRules({ answers: { physicalSampleApproval: true } });
    const workPayload = { brands: [{ id: "existing-work-brand", name: "Existing Work brand" }] };
    // Seed an existing active Work revision, keeping the ordinary Main Line and section structure.
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: activeRevisionId } as never, { $set: { status: "active" } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: line.mainLineId } as never,
      { $set: { status: "active", activeRevisionId, draftRevisionId: null } });
    for (const [sectionKey, payload] of [["overview", { selectionNeeded: true }], ["design", designPayload], ["pricing", workPayload]] as const) {
      await AiEstimatorKnowledgeSectionModel.collection.updateOne({ mainLineId: line.mainLineId, revisionId: activeRevisionId, sectionKey }, { $set: { payload } });
    }
    const original = await AiEstimatorKnowledgeRevisionModel.findById(activeRevisionId).lean();
    await ProjectModel.collection.insertOne({ _id: "project-material-sync", clientId: "client-material-sync", status: "design" } as never);
    await EstimateModel.collection.insertOne({ _id: "estimate-material-sync", projectId: "project-material-sync", version: 2,
      status: "client_approved", lineItems: [{ id: "approved-item", mainLineId: line.mainLineId, included: true }] } as never);

    function http(actor: PublicUser) {
      const app = express();
      app.use(express.json());
      const auth = { authenticate: async () => actor, authorization: () => authorizationSnapshotFor(actor.role) } as unknown as AuthService;
      app.use("/api/v1", createAiEstimatorKnowledgeAdminRouter(auth, { item, reference } as AiEstimatorKnowledgeAdminRouterServices));
      app.use(errorHandler);
      return request(app);
    }
    const prefix = "/api/v1/procurement/material-configuration";
    const detailPath = `${prefix}/main-lines/${line.mainLineId}`;
    const savePath = `${detailPath}/revisions/${activeRevisionId}/material-configuration`;
    const adminPath = `/api/v1/admin/ai-estimator-knowledge/main-lines/${line.mainLineId}`;
    const headers = { Authorization: "Bearer test" };
    const editor = http(actor);
    await http(estimator).get(detailPath).set(headers).expect(403);
    await http(procurement).get(adminPath).set(headers).expect(403);
    await http(procurement).put(`${adminPath}/revisions/${activeRevisionId}/sections/pricing`).set(headers).send({}).expect(403);
    const hierarchy = await editor.get(`${prefix}/baskets/material-basket/main-lines?subBasketId=${subBasket.id}`).set(headers).expect(200);
    expect(hierarchy.body.data.items.map((row: { id: string }) => row.id)).toEqual([line.mainLineId]);
    const ungrouped = await editor.get(`${prefix}/baskets/material-basket/main-lines?ungrouped=true`).set(headers).expect(200);
    expect(ungrouped.body.data.items.map((row: { id: string }) => row.id)).toEqual([neighbor.mainLineId]);
    const detail = await editor.get(detailPath).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({
      name: "Shared Main Line", status: "active", draftRevision: null,
      activeRevision: { id: activeRevisionId, category: "work", materialItems: [{ id: "admin-item" }] }
    });
    expect(JSON.stringify(detail.body.data)).not.toMatch(/pricePaise|Existing Work brand/);

    const { pricePaise, afterDeliveryResponsibleRoles: _roles, details: _category, ...material } = initialValue;
    const brand = await editor.post(`${prefix}/material-options`).set(headers).send({ kind: "brand", name: "Procurement brand" }).expect(201);
    const command = { expectedVersion: line.version, category: "material", itemChange: {
      operation: "add", id: "procurement-item", value: { ...material, description: "Procurement item", brandId: brand.body.data.id }
    } };
    await http(estimator).put(savePath).set(headers).send(command).expect(403);
    await editor.put(savePath).set(headers).send({ ...command, category: "work" }).expect(400);
    await editor.put(savePath).set(headers).send({ ...command, itemChange: {
      ...command.itemChange, value: { ...command.itemChange.value, pricePaise }
    } }).expect(400);
    await editor.put(savePath).set(headers).send({ ...command, expectedVersion: line.version - 1 }).expect(409);
    await editor.put(savePath).set(headers).send({ ...command, itemChange: {
      ...command.itemChange, value: { ...command.itemChange.value, brandId: "absent" }
    } }).expect(422);
    expect((await item.getItem(admin, line.mainLineId)).draftRevision).toBeNull();
    const saved = await editor.put(savePath).set(headers).send(command).expect(200);
    const draftRevisionId = saved.body.data.draftRevision.id;
    expect(draftRevisionId).not.toBe(activeRevisionId);
    expect(saved.body.data).toMatchObject({ status: "active", version: line.version + 2 });
    expect(saved.body.data.draftRevision).toMatchObject({ category: "work", materialItems: [{ id: "admin-item" }, { id: "procurement-item" }] });
    const description = "Updated from Procurement";
    const nextSave = await editor.put(`${detailPath}/revisions/${draftRevisionId}/material-configuration`).set(headers).send({
      category: "material", expectedVersion: saved.body.data.version,
      itemChange: { operation: "update", id: "admin-item", value: { ...material, description } }
    }).expect(200);
    expect(nextSave.body.data).toMatchObject({
      status: "active", version: line.version + 3,
      draftRevision: { id: draftRevisionId, category: "work", materialItems: [{ id: "admin-item", description }, { id: "procurement-item" }] }
    });
    expect(JSON.stringify(nextSave.body.data)).not.toContain("pricePaise");
    expect(await AiEstimatorKnowledgeRevisionModel.findById(activeRevisionId).lean()).toEqual(original);
    expect(await item.getSection(admin, line.mainLineId, draftRevisionId, "pricing")).toMatchObject({ payload: workPayload });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toEqual([
      { ...initialValue, id: "admin-item", description }, { ...command.itemChange.value, id: "procurement-item" }
    ]);
    expect(await mongoMaterialSelectionSource("project-material-sync")).toMatchObject({ lines: [{
      mainLineId: line.mainLineId, sourceRevisionId: draftRevisionId, materials: [{ id: "admin-item" }, { id: "procurement-item" }]
    }] });
    expect(await item.getItem(admin, neighbor.mainLineId)).toEqual(neighbor);
    const events = await AuditEventModel.find({ actorId: actor.id, entityId: draftRevisionId }).lean();
    expect(events.map(event => event.action).sort()).toEqual([
      "ai_estimator_knowledge_material_configuration_updated",
      "ai_estimator_knowledge_material_configuration_updated",
      "ai_estimator_knowledge_revision_created"
    ]);

    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: line.mainLineId } as never, { $set: { status: "archived" } });
    const archived = await editor.get(detailPath).set(headers).expect(200);
    expect(archived.body.data).toMatchObject({ status: "archived", draftRevision: { id: draftRevisionId } });
    expect(JSON.stringify(archived.body.data)).not.toContain("pricePaise");
    await http(admin).get(adminPath).set(headers).expect(404);
    await http(estimator).get(detailPath).set(headers).expect(403);
    await editor.put(`${detailPath}/revisions/${draftRevisionId}/material-configuration`).set(headers).send({
      ...command, expectedVersion: archived.body.data.version,
      itemChange: { operation: "remove", id: "admin-item" }
    }).expect(409);
    const afterRejectedSave = await editor.get(detailPath).set(headers).expect(200);
    expect(afterRejectedSave.body.data).toEqual(archived.body.data);
  });

  it("preserves legacy Work digests and includes retained Material changes", () => {
    const base = { mainLineId: "line", revisionNumber: 1, sections: [] };
    expect(createKnowledgeRevisionDigest(base)).toBe(createKnowledgeRevisionDigest({ ...base, category: "work", material: null }));
    expect(createKnowledgeRevisionDigest({ ...base, category: "work", material: { pricePaise: 100 } })).not.toBe(createKnowledgeRevisionDigest({ ...base, category: "work", material: { pricePaise: 200 } }));
    expect(knowledgeMaterialSchema.parse({ pricePaise: 0, stockCheckRequired: false, packSize: "100" })).toEqual({ pricePaise: 0, stockCheckRequired: false, packSize: "100" });
  });
});
