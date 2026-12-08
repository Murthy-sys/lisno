import { AiEstimatorKnowledgeMaterialOptionModel as Options } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeSubBasketModel as Subs } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AI_ESTIMATOR_KNOWLEDGE_COMPONENT_SCHEMAS } from "../src/openapi/ai-estimator-knowledge.js";
import { MATERIAL_WORKBOOK_TECHNICAL_COLUMNS } from "../../shared/knowledge/materialConfigurationWorkbook.js";
import { materialTechnicalFields } from "../src/services/material-workbook-technical.js";
import { createMaterialCatalogueBuffer, parseMaterialCatalogueBuffer, createMaterialWorkbookBuffer, parseMaterialWorkbookBuffer } from "../../frontend/src/features/procurement/materialWorkbook.js";
import { Workbook } from "../../frontend/node_modules/exceljs/excel.js";
import express from "express";
import request from "supertest";
import { errorHandler } from "../src/middleware/errors.js";
import { createAiEstimatorKnowledgeAdminRouter, type AiEstimatorKnowledgeAdminRouterServices } from "../src/routes/ai-estimator-knowledge-admin.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AiEstimatorKnowledgeMaterialSpecificationModel as Definition } from "../src/models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../src/models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { MaterialConfigurationAttachmentModel } from "../src/models/MaterialConfigurationAttachment.js";
import { MaterialWorkbookImportModel } from "../src/models/MaterialWorkbookImport.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import {
  createMaterialConfigurationWorkbookService,
  materialCatalogueCommandSchema,
  materialWorkbookCommandSchema
} from "../src/services/material-configuration-workbook.service.js";
import { matchWorkbookOption, resolveWorkbookSpecification, workbookSpecificationData } from "../src/services/material-workbook-labels.js";
import { PDFDocument } from "pdf-lib";
import { materialWorkbookReferencePdf } from "../src/services/material-workbook-reference-pdf.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { MATERIAL_OPTION_LEGACY_INDEX, migrateMaterialTypeCategoryIndex } from "../src/migrations/material-type-category-index.js";

const admin: PublicUser = { id: "workbook-admin", name: "Admin", email: "admin@example.test", role: "super_admin" };
const buyer: PublicUser = { id: "workbook-procurement", name: "Procurement", email: "buyer@example.test", role: "procurement" };
const basketId = "workbook-basket";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("material-workbook");
  await MaterialWorkbookImportModel.init();
  await Options.createIndexes();
  await AiEstimatorKnowledgeMaterialNameModel.createIndexes();
  await AiEstimatorKnowledgeUomModel.createIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, buyer]) {
    await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email,
      emailNormalized: actor.email, passwordHash: "integration-unused", role: actor.role, active: true,
      accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
  }
  await AiEstimatorKnowledgeBasketModel.create({ _id: basketId, name: "Workbook test", nameNormalized: "workbook test",
    displayOrder: 1, status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
});
afterAll(async () => { await replica?.stop(); });

async function fixture() {
  const item = createAiEstimatorKnowledgeItemService({ audit: createAuditService(createMemoryRepository()) });
  const workbook = createMaterialConfigurationWorkbookService(item, "workbook-fixture-signing-key");
  const line = await item.createMainLine(admin, basketId, { name: "Approved work" });
  const otherLine = await item.createMainLine(admin, basketId, { name: "Another line" });
  const brand = await item.createMaterialOption(admin, { kind: "brand", name: "Test brand" });
  const category = await item.createMaterialMasterOption(admin, { kind: "material_category", name: "Timber" });
  const type = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Test type", categoryId: category.id });
  const value = {
    description: "Saved variant", brandId: brand.id, materialTypeId: type.id, packSize: "20 kg sack",
    minimumOrderQuantity: 1, pricePaise: 25250, verificationAfterDelivery: true, afterDeliveryResponsibleRoles: ["procurement" as const]
  };
  const saved = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
    expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: "existing-row", value: { ...value, details: { categoryId: category.id } } }
  });
  return { item, workbook, line: saved, otherLine, value, category, type };
}

describe("Material workbook transactional import", { timeout: 30_000 }, () => {
  it("resolves scalar pack amounts by stable Material Unit and preserves omitted legacy and product values", async () => {
    const { workbook, item, line, value, category } = await fixture();
    await AiEstimatorKnowledgeUomModel.create({ _id: "scalar-area", name: "Square metre", code: "m2", decimalScale: 2,
      purposes: ["material"], displayOrder: 1, status: "active", createdById: admin.id, updatedById: admin.id });
    const saved = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "update", id: "existing-row", value: {
        ...value, leadTime: "under_7_days", packQuantity: { quantity: "1.25", unit: "m2" },
        details: { categoryId: category.id, materialUnitId: "scalar-area", product: { model: "Retained", code: "KEEP-1" } }
      } }
    });
    const command = materialWorkbookCommandSchema.parse({ revisionId: saved.draftRevisionId, expectedVersion: saved.version,
      rows: [{ row: 6, operation: "update", id: "existing-row", values: { packQuantityAmount: "1.250" } }] });
    const unchanged = await workbook.preview(admin, line.mainLineId, command);
    expect(unchanged.issues).toEqual([]);
    expect(unchanged.rows[0]).toMatchObject({ operation: "ignore" });
    const tooPrecise = { ...command, rows: [{ ...command.rows[0]!, values: { packQuantityAmount: "2.501" } }] };
    expect((await workbook.preview(admin, line.mainLineId, tooPrecise)).issues).toContainEqual(expect.objectContaining({ column: "Pack Quantity" }));
    const changed = { ...command, rows: [{ ...command.rows[0]!, values: { packQuantityAmount: "2.5", materialUnitName: "m2" } }] };
    const preview = await workbook.preview(admin, line.mainLineId, changed);
    expect(preview.issues).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...changed, previewToken: preview.previewToken!, idempotencyKey: "scalar-existing" });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems![0]).toMatchObject({
      leadTime: "under_7_days", brandId: value.brandId, packQuantity: { quantity: "2.5", unit: "m2" },
      details: { product: { model: "Retained", code: "KEEP-1" }, materialUnitId: "scalar-area" }
    });
    expect(materialWorkbookCommandSchema.safeParse({ ...command, rows: [{ ...command.rows[0], values: {
      packQuantityAmount: "2", packQuantity: { quantity: "2", unit: "m2" }
    } }] }).success).toBe(false);
    for (const amount of ["0", "-1", "1e3", "bad"]) expect(materialWorkbookCommandSchema.safeParse({ ...command,
      rows: [{ ...command.rows[0], values: { packQuantityAmount: amount } }] }).success).toBe(false);
  });

  it("requires unit context for new or changed scalar amounts while retaining unchanged historical quantities", async () => {
    const { workbook, item, line, value, category } = await fixture();
    const saved = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "update", id: "existing-row", value: {
        ...value, details: { categoryId: category.id }, packQuantity: { quantity: "12", unit: "historic contents" }
      } }
    });
    const command = materialWorkbookCommandSchema.parse({ revisionId: saved.draftRevisionId, expectedVersion: saved.version,
      rows: [{ row: 6, operation: "update", id: "existing-row", values: { packQuantityAmount: "12.0" } }] });
    expect((await workbook.preview(admin, line.mainLineId, command)).issues).toEqual([]);
    const changed = { ...command, rows: [{ ...command.rows[0]!, values: { packQuantityAmount: "13" } }] };
    expect((await workbook.preview(admin, line.mainLineId, changed)).issues).toContainEqual(expect.objectContaining({ column: "Pack Quantity" }));
    const added = { ...command, rows: [{ row: 6, operation: "add" as const, values: {
      description: "Missing context", materialTypeName: "Test type", brandName: "Test brand", packQuantityAmount: "12"
    } }] };
    expect((await workbook.preview(admin, line.mainLineId, added)).issues).toContainEqual(expect.objectContaining({ column: "Pack Quantity" }));
  });

  it("rejects ambiguous selected units for scalar quantities", async () => {
    const { workbook, line } = await fixture();
    for (const unit of [
      { _id: "ambiguous-unit-a", name: "Bundle", code: "BDL" },
      { _id: "ambiguous-unit-b", name: "Other bundle", code: "Bundle" }
    ]) await AiEstimatorKnowledgeUomModel.create({ ...unit, decimalScale: 0, purposes: ["material"],
      displayOrder: 1, status: "active", createdById: admin.id, updatedById: admin.id });
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ row: 6, operation: "update", id: "existing-row", values: { materialUnitName: "Bundle", packQuantityAmount: "12" } }] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.previewToken).toBeNull();
    expect(preview.issues).toContainEqual(expect.objectContaining({ column: "Material Unit" }));
  });

  it("previews scalar new units without writes and applies them atomically", async () => {
    const { workbook, item, line } = await fixture();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ row: 6, operation: "add", values: { description: "Scalar new unit", materialTypeName: "Test type",
        brandName: "Test brand", materialUnitName: "New piece", packUnitName: "New carton", packQuantityAmount: "12", packSize: "Carton", minimumOrderQuantity: 1 } }] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(0);
    const fractional = { ...command, rows: [{ ...command.rows[0]!, values: { ...command.rows[0]!.values, packQuantityAmount: "1.5" } }] };
    expect((await workbook.preview(admin, line.mainLineId, fractional)).issues).toContainEqual(expect.objectContaining({ column: "Pack Quantity" }));
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "scalar-new" });
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(2);
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toContainEqual(expect.objectContaining({
      packQuantity: { quantity: "12", unit: "New piece" }
    }));
  });

  it("validates column origins without weakening child-row uniqueness and locates technical errors on the main sheet", async () => {
    const { workbook, line } = await fixture();
    const source = await workbook.export(admin, line.mainLineId);
    expect(AI_ESTIMATOR_KNOWLEDGE_COMPONENT_SCHEMAS.MaterialWorkbookSpecificationRow).toMatchObject({
      additionalProperties: false, required: ["row", "specification", "value"],
      properties: { source: { type: "string", enum: ["material_column"] } }
    });
    for (const field of MATERIAL_WORKBOOK_TECHNICAL_COLUMNS) {
      expect(materialTechnicalFields.find(([key]) => key === field.key)).toEqual([
        field.key, field.label, "unitLabel" in field ? "measurement" : "text"
      ]);
    }
    const column = { row: 6, source: "material_column" as const, specification: "technical.length", value: "-1", unit: "mm" };
    const command = { revisionId: source.revisionId, expectedVersion: source.expectedVersion, rows: [{ row: 6, operation: "update" as const, id: "existing-row", values: {}, specificationRows: [column] }] };
    expect(materialWorkbookCommandSchema.safeParse(command).success).toBe(true);
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.previewToken).toBeNull();
    expect(preview.issues).toContainEqual(expect.objectContaining({ sheet: "Material Configuration", row: 6, column: "Length" }));
    const withEntries = (entries: unknown[]) => ({ ...command, rows: [{ ...command.rows[0], specificationRows: entries }] });
    for (const entry of [
      { ...column, row: 7 }, { ...column, specification: "technical.productModel" },
      { ...column, specification: "custom-field" }, { ...column, brand: "Test brand" }
    ]) expect(materialWorkbookCommandSchema.safeParse(withEntries([entry])).success).toBe(false);
    expect(materialWorkbookCommandSchema.safeParse(withEntries([column, column])).success).toBe(false);
    expect(materialWorkbookCommandSchema.safeParse(withEntries([
      { ...column, source: undefined, row: 2 }, { ...column, source: undefined, row: 2, specification: "technical.width" }
    ])).success).toBe(false);
    expect(materialWorkbookCommandSchema.safeParse(withEntries([
      column, { ...column, specification: "technical.width" }, { ...column, source: undefined }
    ])).success).toBe(true);
    const missingUnit = await workbook.preview(admin, line.mainLineId,
      materialWorkbookCommandSchema.parse(withEntries([{ ...column, value: "1", unit: undefined }])));
    expect(missingUnit.issues).toContainEqual(expect.objectContaining({ sheet: "Material Configuration", row: 6, column: "Length unit" }));
  });

  it("roundtrips a new Main Line template with current type fields while preserving historical materials", async () => {
    const { item, workbook, line, otherLine, category, type, value } = await fixture();
    expect((await workbook.export(admin, otherLine.mainLineId)).templateTypes).toEqual([]);
    const secondCategory = await item.createMaterialMasterOption(admin, { kind: "material_category", name: "Metals" });
    const secondType = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Metal fitting", categoryId: secondCategory.id });
    const unrelatedType = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Other timber", categoryId: category.id });
    const definitionDefaults = { version: 1, createdById: admin.id, updatedById: admin.id };
    await Definition.create({
      ...definitionDefaults, _id: "old-timber", materialTypeId: type.id, status: "active", revisionNumber: 1,
      fields: [{ id: "old-field", label: "Old field", kind: "text", required: false }]
    });
    const pinned = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "update", id: "existing-row", value: {
        ...value, details: { categoryId: category.id, product: { model: "Legacy model", code: "LEGACY-01" } },
        specification: { definitionId: "old-timber", values: { "old-field": "Original value" } }
      } }
    });
    await item.updateMaterialConfiguration(admin, pinned.mainLineId, pinned.draftRevisionId!, {
      expectedVersion: pinned.version, category: "material", itemChange: { operation: "add", id: "second-type-row", value: {
        ...value, materialTypeId: secondType.id, details: { categoryId: secondCategory.id }
      } }
    });
    await item.updateMaterialConfiguration(admin, otherLine.mainLineId, otherLine.draftRevisionId!, {
      expectedVersion: otherLine.version, category: "material", itemChange: { operation: "add", id: "unrelated-row", value: {
        ...value, materialTypeId: unrelatedType.id, details: { categoryId: category.id }
      } }
    });
    await Definition.updateOne({ _id: "old-timber" }, { $set: { status: "retired" } });
    for (const definition of [
      { _id: "fallback-timber", materialTypeId: type.id, status: "active", revisionNumber: 2,
        fields: [{ id: "ignored-fallback", label: "Ignored fallback", kind: "text", required: false }] },
      { _id: "current-timber", materialTypeId: type.id, categoryId: category.id, status: "category_active", revisionNumber: 3, mapped: true,
        fields: [{ id: "quality-class", label: "Quality Class", kind: "choice", required: true,
          choices: [{ id: "structural", label: "Structural" }] },
        { id: "inactive-timber", label: "Inactive timber", kind: "text", required: false, active: false }] },
      { _id: "fallback-metal", materialTypeId: secondType.id, status: "active", revisionNumber: 1,
        fields: [{ id: "alloy-code", label: "Alloy code", kind: "text", required: false }] },
      { _id: "unrelated-timber", materialTypeId: unrelatedType.id, status: "active", revisionNumber: 1,
        fields: [{ id: "unrelated-detail", label: "Unrelated detail", kind: "text", required: false }] }
    ]) await Definition.create({ ...definitionDefaults, ...definition });

    const available = await workbook.export(admin, line.mainLineId);
    expect(available.templateTypes).toMatchObject([
      { materialTypeId: type.id, materialType: type.name, materialCategoryId: category.id, materialCategory: category.name,
        specificationReferences: [{ key: "quality-class", label: "Quality Class", required: true, allowedValues: ["Structural"], version: 3 }] },
      { materialTypeId: secondType.id, materialType: secondType.name, materialCategoryId: secondCategory.id,
        specificationReferences: [{ key: "alloy-code", label: "Alloy code", required: false }] }
    ]);
    expect((await workbook.export(admin, otherLine.mainLineId)).templateTypes).toMatchObject([
      { materialTypeId: unrelatedType.id, specificationReferences: [{ key: "unrelated-detail" }] }
    ]);
    expect(available.specificationReferences).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Old field" }),
      expect.objectContaining({ key: "technical.productModel" }),
      expect.objectContaining({ key: "technical.productCode" }),
      expect.objectContaining({ key: "technical.datasheet" })
    ]));
    const bytes = await createMaterialWorkbookBuffer(line.mainLineId, available, false);
    const untouched = await parseMaterialWorkbookBuffer(bytes);
    expect(untouched.workbook).toBeNull();
    expect(untouched.issues).toEqual([expect.objectContaining({ message: "Add at least one material row before previewing." })]);

    const book = new Workbook();
    await book.xlsx.load(bytes);
    const materials = book.getWorksheet("Material Configuration")!;
    const specs = book.getWorksheet("Material Specifications")!;
    const headers = materials.getRow(5).values as string[];
    const linkedRows = [6, 7].map(number => materials.getRow(number));
    const rowIds = linkedRows.map(row => String(row.getCell(headers.indexOf("Material Row ID")).value));
    expect(new Set(rowIds).size).toBe(2);
    expect(linkedRows.map(row => row.getCell(headers.indexOf("Material Type")).value)).toEqual([type.name, secondType.name]);
    const preparedKeys = (id: string) => {
      const keys: string[] = [];
      specs.eachRow(row => { if (row.getCell(1).value === id) keys.push(String(row.getCell(2).value)); });
      return keys;
    };
    expect(preparedKeys(rowIds[0]!)).toEqual(["quality-class"]);
    expect(preparedKeys(rowIds[0]!)).toContain("quality-class");
    expect(preparedKeys(rowIds[1]!)).toEqual(["alloy-code"]);
    expect(preparedKeys(rowIds[1]!)).toContain("alloy-code");
    const first = linkedRows[0]!;
    for (const [heading, field] of [["description", "New structural stock"], ["Brand", "Test brand"],
      ["packSize", "20 kg sack"], ["minimumOrderQuantity", 2]] as const) first.getCell(headers.indexOf(heading)).value = field;
    const firstSpecRow = (key: string) => {
      const row = specs.getRows(1, specs.rowCount)?.find(entry => entry.getCell(1).value === rowIds[0] && entry.getCell(2).value === key);
      if (!row) throw new Error("Missing prepared specification " + key);
      return row;
    };
    first.getCell(headers.indexOf("Length")).value = 25;
    first.getCell(headers.indexOf("Length unit")).value = "mm";
    first.getCell(headers.indexOf("Finish")).value = "Brushed";
    const parse = async () => {
      const parsed = await parseMaterialWorkbookBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
      expect(parsed.issues).toEqual([]);
      return materialWorkbookCommandSchema.parse(parsed.workbook!.command);
    };
    const missing = await workbook.preview(admin, line.mainLineId, await parse());
    expect(missing.previewToken).toBeNull();
    expect(missing.issues).toEqual(expect.arrayContaining([expect.objectContaining({ message: "Quality Class is required." })]));
    firstSpecRow("quality-class").getCell(3).value = "Structural";
    const command = await parse();
    expect(command.rows).toHaveLength(1);
    expect(command.rows[0]).toMatchObject({ operation: "add", values: { materialCategoryName: category.name, materialTypeName: type.name } });
    expect(command.rows[0]?.id).toBeUndefined();
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    await expect(workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "new-template" }))
      .resolves.toEqual({ appliedCount: 1 });
    const reopened = await item.getItem(admin, line.mainLineId);
    expect(reopened.draftRevision?.materialItems).toHaveLength(3);
    expect(reopened.draftRevision?.materialItems?.find(row => row.description === "New structural stock")).toMatchObject({
      materialTypeId: type.id, details: { categoryId: category.id, technicalDetails: { length: { value: 25, unit: "mm" }, finish: "Brushed" } },
      specification: { definitionId: "current-timber", values: { "quality-class": "structural" } }
    });
    expect(reopened.draftRevision?.materialItems?.find(row => row.id === "existing-row")).toMatchObject({
      details: { product: { model: "Legacy model", code: "LEGACY-01" } },
      specification: { definitionId: "old-timber", values: { "old-field": "Original value" } }
    });
  });

  it("generates fresh saved IDs for blank-ID XLSX additions and copied exported additions without duplicating retries", async () => {
    const { item, workbook, line } = await fixture();
    const original = line.draftRevision!.materialItems!.find(row => row.id === "existing-row")!;
    const source = await workbook.export(admin, line.mainLineId);
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer(line.mainLineId, source, true));
    const materials = book.getWorksheet("Material Configuration")!;
    const headers = materials.getRow(5).values as string[];
    const exportedValues = (materials.getRow(6).values as unknown[]).slice();
    expect(exportedValues[headers.indexOf("id")]).toBe("existing-row");
    for (const [index, description] of ["Blank identifiers one", "Blank identifiers two", "Copied exported addition"].entries()) {
      const row = materials.getRow(6 + index);
      row.values = exportedValues.slice() as typeof row.values;
      row.getCell(headers.indexOf("operation")).value = "add";
      row.getCell(headers.indexOf("description")).value = description;
      row.getCell(headers.indexOf("Material Row ID")).value = null;
      // A copied export can retain its hidden saved ID; explicit add must not update that source.
      if (index < 2) row.getCell(headers.indexOf("id")).value = null;
      row.getCell(headers.indexOf("Length")).value = 12 + index;
      row.getCell(headers.indexOf("Length unit")).value = "mm";
    }
    const bytes = new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer;
    const parsed = await parseMaterialWorkbookBuffer(bytes);
    expect(parsed.issues).toEqual([]);
    const command = materialWorkbookCommandSchema.parse(parsed.workbook!.command);
    expect(command.rows).toHaveLength(3);
    expect(command.rows.every(row => row.operation === "add" && row.id === undefined)).toBe(true);
    const parsedAgain = await parseMaterialWorkbookBuffer(bytes);
    expect(parsedAgain.issues).toEqual([]);
    expect(parsedAgain.workbook!.command).toEqual(parsed.workbook!.command);
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toEqual([original]);
    const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: "automatic-add-identifiers" };
    await expect(workbook.apply(admin, line.mainLineId, apply)).resolves.toEqual({ appliedCount: 3 });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems!;
    expect(saved).toHaveLength(4);
    expect(saved.find(row => row.id === "existing-row")).toEqual(original);
    const additions = saved.filter(row => row.id !== "existing-row");
    expect(new Set(additions.map(row => row.id)).size).toBe(3);
    expect(additions.every(row => typeof row.id === "string" && row.id.length > 0)).toBe(true);
    expect(additions.map(row => [row.description, row.details?.technicalDetails?.length])).toEqual([
      ["Blank identifiers one", { value: 12, unit: "mm" }],
      ["Blank identifiers two", { value: 13, unit: "mm" }],
      ["Copied exported addition", { value: 14, unit: "mm" }]
    ]);
    await expect(workbook.apply(admin, line.mainLineId, apply)).resolves.toEqual({ appliedCount: 3 });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toEqual(saved);
    expect((await workbook.history(admin, line.mainLineId)).items).toHaveLength(1);
  });

  it("edits a generated XLSX through the real parser, preview, apply and material reopen", async () => {
    const { item, workbook, line } = await fixture();
    const source = await workbook.export(admin, line.mainLineId);
    const bytes = await createMaterialWorkbookBuffer(line.mainLineId, source, true);
    const book = new Workbook();
    await book.xlsx.load(bytes);
    const sheet = book.getWorksheet("Material Specifications")!;
    const materials = book.getWorksheet("Material Configuration")!;
    const headers = materials.getRow(5).values as string[];
    const material = materials.getRow(6);
    material.getCell(headers.indexOf("Length")).value = 1e-7;
    material.getCell(headers.indexOf("Length unit")).value = "mm";
    const legacyModel = sheet.getRows(1, sheet.rowCount)?.find(row => row.getCell(2).value === "technical.productModel");
    if (legacyModel) legacyModel.getCell(3).value = "Model from actual Excel";
    else sheet.addRow([material.getCell(headers.indexOf("Material Row ID")).value, "technical.productModel", "Model from actual Excel"]);
    const parsed = await parseMaterialWorkbookBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
    expect(parsed.issues).toEqual([]);
    const command = materialWorkbookCommandSchema.parse(parsed.workbook!.command);
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "actual-xlsx" });
    const reopened = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.find(row => row.id === "existing-row");
    expect(reopened?.details).toMatchObject({ technicalDetails: { length: { value: 1e-7, unit: "mm" } },
      product: { model: "Model from actual Excel" } });
    const exported = await workbook.export(admin, line.mainLineId);
    const unchanged = await parseMaterialWorkbookBuffer(await createMaterialWorkbookBuffer(line.mainLineId, exported, true));
    expect(unchanged.issues).toEqual([]);
    const noOp = await workbook.preview(admin, line.mainLineId, materialWorkbookCommandSchema.parse(unchanged.workbook!.command));
    expect(noOp.issues).toEqual([]);
    expect(noOp.rows).toMatchObject([{ operation: "ignore" }]);

    const blankBook = new Workbook();
    await blankBook.xlsx.load(await createMaterialWorkbookBuffer(line.mainLineId, exported, true));
    const blankSheet = blankBook.getWorksheet("Material Configuration")!;
    const blankHeaders = blankSheet.getRow(5).values as string[];
    blankSheet.getRow(6).getCell(blankHeaders.indexOf("Length")).value = null;
    blankSheet.getRow(6).getCell(blankHeaders.indexOf("Length unit")).value = null;
    blankSheet.getRow(6).getCell(blankHeaders.indexOf("description")).value = "Edited with blank optional measurement";
    const blankParsed = await parseMaterialWorkbookBuffer(new Uint8Array(await blankBook.xlsx.writeBuffer()).slice().buffer);
    expect(blankParsed.issues).toEqual([]);
    const blankCommand = materialWorkbookCommandSchema.parse(blankParsed.workbook!.command);
    const blankPreview = await workbook.preview(admin, line.mainLineId, blankCommand);
    expect(blankPreview.issues).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...blankCommand, previewToken: blankPreview.previewToken!, idempotencyKey: "blank-columns-preserve" });
    const blankReopened = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.find(row => row.id === "existing-row");
    expect(blankReopened).toMatchObject({ description: "Edited with blank optional measurement", details: {
      technicalDetails: { length: { value: 1e-7, unit: "mm" } }, product: { model: "Model from actual Excel" }
    } });
  });

  it("saves fixed technical fields without definitions, preserves omitted values and rejects unsafe attachments atomically", async () => {
    const { item, workbook, line, otherLine, category, type, value } = await fixture();
    const otherType = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Second fixed type", categoryId: category.id });
    const otherBrand = await item.createMaterialOption(admin, { kind: "brand", name: "Second fixed brand" });
    for (const [id, mainLineId, mimeType] of [["fixed-pdf", line.mainLineId, "application/pdf"],
      ["foreign-pdf", otherLine.mainLineId, "application/pdf"], ["fixed-image", line.mainLineId, "image/png"]]) {
      await MaterialConfigurationAttachmentModel.create({ _id: id, mainLineId, mimeType, uploaderId: admin.id,
        filename: mimeType === "application/pdf" ? "fixed.pdf" : "fixed.png", storageReference: "fixture",
        sha256: "1".repeat(64), byteSize: 12, uploadedAt: new Date() });
    }
    let source = await workbook.export(admin, line.mainLineId);
    expect(source.items[0]?.specifications).toHaveLength(15);
    for (const [index, materialTypeId, brandId] of [[0, type.id, value.brandId], [1, otherType.id, otherBrand.id]] as const) {
      const command = materialWorkbookCommandSchema.parse({ revisionId: source.revisionId, expectedVersion: source.expectedVersion,
        rows: [{ row: 6, operation: "add", values: { description: `Fixed ${index}`, materialTypeId, brandId,
          packSize: value.packSize, minimumOrderQuantity: 1, details: {} }, specificationRows: [
            { row: 2, specification: "technical.length", value: String(index * 12), unit: "mm" },
            { row: 3, specification: "technical.finish", value: index ? "Polished" : "Matte" },
            { row: 4, specification: "technical.productCode", value: `MODEL-${index}` },
            { row: 5, specification: "technical.datasheet", value: "fixed-pdf" },
            { row: 10, specification: "technical.weight", value: "1e-7", unit: "kg" },
            { row: 11, specification: "technical.height", value: "1e+21", unit: "mm" }
          ] }] });
      // Category is selected by its existing master name in workbook requests.
      command.rows[0]!.values.details = undefined;
      command.rows[0]!.values.materialCategoryName = "Timber";
      const preview = await workbook.preview(admin, line.mainLineId, command);
      expect(preview.issues).toEqual([]);
      await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: `fixed-${index}` });
      source = await workbook.export(admin, line.mainLineId);
    }
    expect(await Definition.countDocuments()).toBe(0);
    const saved = source.items.find(row => row.description === "Fixed 0")!;
    const savedOther = source.items.find(row => row.description === "Fixed 1")!;
    expect(saved.details?.technicalDetails?.length).toEqual({ value: 0, unit: "mm" });
    expect(savedOther.details?.technicalDetails?.length).toEqual({ value: 12, unit: "mm" });
    const roundtrip = materialWorkbookCommandSchema.parse({ revisionId: source.revisionId, expectedVersion: source.expectedVersion,
      rows: [{ row: 6, operation: "update", id: saved.id, values: {}, specificationRows: saved.specifications
        .filter(entry => entry.value !== "").map(({ attachmentFilename: _file, ...entry }, index) => ({ ...entry, row: index + 2 })) }] });
    expect((await workbook.preview(admin, line.mainLineId, roundtrip)).rows).toMatchObject([{ operation: "ignore" }]);
    const partial = materialWorkbookCommandSchema.parse({ ...roundtrip, rows: [{ row: 6, operation: "update", id: saved.id,
      values: {}, specificationRows: [{ row: 7, specification: "technical.width", value: "5.5", unit: "cm" }] }] });
    const preview = await workbook.preview(admin, line.mainLineId, partial);
    expect(preview.issues).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...partial, previewToken: preview.previewToken!, idempotencyKey: "fixed-partial" });
    source = await workbook.export(admin, line.mainLineId);
    const reopened = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.find(row => row.id === saved.id);
    expect(reopened?.details).toMatchObject({ technicalDetails: { length: { value: 0, unit: "mm" }, width: { value: 5.5, unit: "cm" }, finish: "Matte" }, product: { code: "MODEL-0", datasheetId: "fixed-pdf" } });
    for (const entry of [{ specification: "technical.length", value: "-1", unit: "mm" },
      { specification: "technical.length", value: "2" },
      ...["fixed-image", "foreign-pdf", "https://example.test/file.pdf", "/tmp/file.pdf"].map(value => ({ specification: "technical.datasheet", value }))]) {
      const invalid = materialWorkbookCommandSchema.parse({ ...partial, expectedVersion: source.expectedVersion,
        rows: [{ row: 6, operation: "update", id: saved.id, values: {}, specificationRows: [{ row: 9, ...entry }] }] });
      expect((await workbook.preview(admin, line.mainLineId, invalid)).issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ sheet: "Material Specifications", row: 9, materialRow: 6 })
      ]));
    }
    expect((await workbook.export(admin, line.mainLineId)).expectedVersion).toBe(source.expectedVersion);
  });

  it("keeps new direct routes behind workspace isolation and operation-specific permissions", async () => {
    const { item, workbook, line, value } = await fixture();
    function appFor(actor: PublicUser, materialEngineEnabled: boolean) {
      const app = express();
      app.use(express.json());
      const auth = { authenticate: async () => actor } as unknown as AuthService;
      app.use(createAiEstimatorKnowledgeAdminRouter(auth, {
        item, materialEngineEnabled, materialWorkbook: workbook
      } as AiEstimatorKnowledgeAdminRouterServices));
      app.use(errorHandler);
      return app;
    }
    const root = "/procurement/material-configuration";
    const path = `${root}/main-lines/${line.mainLineId}/workbook`;
    await request(appFor(admin, true)).get(path).expect(401);
    await request(appFor(buyer, true)).get(path).set("Authorization", "Bearer test").expect(200);
    await request(appFor({ ...buyer, role: "client" }, true)).get(path).set("Authorization", "Bearer test").expect(403);
    await request(appFor(admin, false)).get(path).set("Authorization", "Bearer test").expect(503);
    const enabled = await request(appFor(admin, true)).get(path).set("Authorization", "Bearer test").expect(200);
    expect(enabled.body.data.items[0]).toMatchObject({ id: "existing-row" });
    expect(enabled.body.data.items[0]).not.toHaveProperty("pricePaise");
    await request(appFor(buyer, true)).get(root + "/workbook/reference.pdf").set("Authorization", "Bearer test")
      .expect("Content-Type", "application/pdf").expect(200);
    await request(appFor({ ...buyer, role: "client" }, true)).get(root + "/workbook/reference.pdf")
      .set("Authorization", "Bearer test").expect(403);
    const catalogue = await request(appFor(buyer, true)).get(`${root}/workbook`).set("Authorization", "Bearer test").expect(200);
    expect(catalogue.body.data.lines[0]).toMatchObject({ mainBasket: "Workbook test", subBasket: "", mainLine: "Approved work",
      items: [{ id: "existing-row", brandName: "Test brand", materialTypeName: "Test type" }] });
    await request(appFor(buyer, false)).get(`${root}/workbook`).set("Authorization", "Bearer test").expect(503);
    await request(appFor({ ...buyer, role: "client" }, true)).get(`${root}/workbook`).set("Authorization", "Bearer test").expect(403);
    const specifications = `${root}/material-types/${value.materialTypeId}/specifications`;
    const read = await request(appFor(buyer, true)).get(specifications).set("Authorization", "Bearer test").expect(200);
    expect(read.body.data).toEqual({ items: [] });
    await request(appFor(buyer, true)).post(specifications).set("Authorization", "Bearer test")
      .send({ action: "save_draft", expectedVersion: 0, fields: [] }).expect(403);
  });

  it("previews and applies atomically, preserves protected prices, and replays after a lost response", async () => {
    const { item, workbook, line, otherLine, value: { pricePaise, ...value } } = await fixture();
    const source = await workbook.export(admin, line.mainLineId);
    expect(source.items[0]).not.toHaveProperty("pricePaise");
    const command = materialWorkbookCommandSchema.parse({ revisionId: source.revisionId, expectedVersion: source.expectedVersion,
      rows: [
        { row: 6, operation: "update", id: "existing-row", values: { description: "Edited variant", verificationAfterDelivery: null } },
        { row: 7, operation: "add", values: { ...value, description: "New variant", minimumOrderQuantity: 3 } }
      ] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    expect(await item.getItem(admin, line.mainLineId)).toEqual(line);
    expect(await workbook.history(admin, line.mainLineId)).toEqual({ items: [] });
    const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: "import-action" };
    await expect(workbook.apply({ ...buyer, role: "client" }, line.mainLineId, apply)).rejects.toMatchObject({ status: 403 });
    await expect(workbook.apply(admin, otherLine.mainLineId, apply)).rejects.toMatchObject({ status: 409 });
    const results = await Promise.all([workbook.apply(admin, line.mainLineId, apply), workbook.apply(admin, line.mainLineId, apply)]);
    expect(results).toEqual([{ appliedCount: 2 }, { appliedCount: 2 }]);
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems ?? [];
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ id: "existing-row", description: "Edited variant", pricePaise });
    expect(saved[0]).not.toHaveProperty("verificationAfterDelivery");
    expect(saved[0]?.afterDeliveryResponsibleRoles ?? []).toEqual([]);
    expect(saved[1]).toMatchObject({ description: "New variant", minimumOrderQuantity: 3 });
    expect(await workbook.history(admin, line.mainLineId)).toMatchObject({ items: [{ appliedCount: 2 }] });
    await expect(workbook.apply(admin, line.mainLineId, { ...apply, rows: [command.rows[0]!] }))
      .rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_RETRY_MISMATCH" });
  });

  it("routes catalogue rows by their full path and applies them atomically for Procurement", async () => {
    const { item, workbook, line, otherLine, value: { pricePaise, ...value } } = await fixture();
    const secondBasket = "workbook-other-basket";
    await AiEstimatorKnowledgeBasketModel.create({ _id: secondBasket, name: "Second basket", nameNormalized: "second basket",
      displayOrder: 2, status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
    const grouped = await item.createMainLine(admin, secondBasket, { name: line.mainLineName, subBasketName: "Finishes" });
    const exportLine = (await workbook.exportCatalogue(buyer)).lines[0]!;
    const command = materialCatalogueCommandSchema.parse({ rows: [
      { row: 6, mainBasket: " WORKBOOK  TEST ", subBasket: "", mainLine: line.mainLineName, operation: "update", id: "existing-row",
        revisionId: exportLine.revisionId, expectedVersion: exportLine.expectedVersion, values: { description: "Updated original" } },
      { row: 7, mainBasket: "Second basket", subBasket: "Finishes", mainLine: grouped.mainLineName, operation: "add",
        values: { description: "Added in second basket", brandName: " test BRAND ", materialTypeName: "Test type",
          packSize: value.packSize, minimumOrderQuantity: 1 } }
    ] });
    const wrongPath = { rows: [command.rows[0]!, { ...command.rows[1]!, subBasket: "" }] };
    await expect(workbook.previewCatalogue(buyer, wrongPath)).resolves.toMatchObject({
      issues: [{ row: 7, column: "Main Line" }], previewToken: null
    });
    const preview = await workbook.previewCatalogue(buyer, command);
    expect(preview).toMatchObject({ issues: [], rows: [{ row: 6, operation: "update" }, { row: 7, operation: "add" }] });
    expect(preview.previewToken).toBeTruthy();
    const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: "catalogue-import" };
    expect((await item.getItem(admin, grouped.mainLineId)).draftRevision?.materialItems ?? []).toEqual([]);
    await expect(workbook.applyCatalogue(buyer, apply)).resolves.toEqual({ appliedCount: 2 });
    await expect(workbook.applyCatalogue(buyer, apply)).resolves.toEqual({ appliedCount: 2 });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toMatchObject([
      { description: "Updated original", pricePaise }
    ]);
    expect((await item.getItem(admin, grouped.mainLineId)).draftRevision?.materialItems).toMatchObject([
      { description: "Added in second basket", brandId: value.brandId, materialTypeId: value.materialTypeId }
    ]);
    expect((await item.getItem(admin, otherLine.mainLineId)).draftRevision?.materialItems ?? []).toEqual([]);
    expect(await workbook.history(admin, grouped.mainLineId)).toMatchObject({ items: [{ appliedCount: 1 }] });
  });

  it("maps technical XLSX entries to same-named Main Lines using the full catalogue hierarchy", async () => {
    const { item, workbook, line, value, category } = await fixture();
    await AiEstimatorKnowledgeBasketModel.create({ _id: "technical-second-basket", name: "Technical second basket",
      nameNormalized: "technical second basket", displayOrder: 2, status: "active", version: 1,
      createdById: admin.id, updatedById: admin.id });
    const second = await item.createMainLine(admin, "technical-second-basket", { name: line.mainLineName, subBasketName: "Walls" });
    await item.updateMaterialConfiguration(admin, second.mainLineId, second.draftRevisionId!, {
      expectedVersion: second.version, category: "material", itemChange: { operation: "add", id: "second-material",
        value: { ...value, description: "Second material", details: { categoryId: category.id } } }
    });
    const source = await workbook.exportCatalogue(admin);
    const book = new Workbook();
    await book.xlsx.load(await createMaterialCatalogueBuffer(source));
    const materials = book.getWorksheet("Material Configuration")!;
    const specs = book.getWorksheet("Material Specifications")!;
    const headers = materials.getRow(5).values as string[];
    const rowIdColumn = headers.indexOf("Material Row ID");
    expect(rowIdColumn).toBeGreaterThan(0);
    const expected = new Map<string, { technicalDetails: Record<string, unknown>; model: string }>();
    const measurements = [
      ["Length", "length", "mm"], ["Width", "width", "cm"], ["Height", "height", "m"],
      ["Thickness", "thickness", "mm"], ["Diameter", "diameter", "cm"], ["Weight", "weight", "kg"],
      ["Technical Rating", "technicalRating", "MPa"], ["Warranty Period", "warrantyPeriod", "years"]
    ] as const;
    materials.eachRow((row, number) => {
      if (number <= 5) return;
      const isSecond = row.getCell(1).value === "Technical second basket";
      const technicalDetails: Record<string, unknown> = {};
      measurements.forEach(([label, key, unit], index) => {
        const value = isSecond ? index + 37.5 : index;
        row.getCell(headers.indexOf(label)).value = value;
        row.getCell(headers.indexOf(`${label} unit`)).value = unit;
        technicalDetails[key] = { value, unit };
      });
      for (const [label, key, value] of [
        ["Colour", "colour", isSecond ? "Silver" : "Brown"],
        ["Finish", "finish", isSecond ? "Polished" : "Matte"],
        ["Material Grade", "materialGrade", isSecond ? "Grade B" : "Grade A"],
        ["Material Composition", "materialComposition", isSecond ? "Steel" : "Timber"]
      ]) {
        row.getCell(headers.indexOf(label!)).value = value!;
        technicalDetails[key!] = value;
      }
      const model = isSecond ? "Second model" : "First model";
      const rowId = String(row.getCell(rowIdColumn).value);
      expected.set(isSecond ? second.mainLineId : line.mainLineId, { technicalDetails, model });
      const legacyModel = specs.getRows(1, specs.rowCount)?.find(entry => entry.getCell(1).value === rowId && entry.getCell(2).value === "technical.productModel");
      if (legacyModel) legacyModel.getCell(3).value = model;
      else specs.addRow([rowId, "technical.productModel", model]);
    });
    expect(expected.size).toBe(2);
    const parsed = await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
    expect(parsed.issues).toEqual([]);
    const command = materialCatalogueCommandSchema.parse(parsed.workbook);
    const secondRow = command.rows.find(row => row.mainBasket === "Technical second basket")!;
    for (const patch of [{ mainBasket: "Missing basket" }, { subBasket: "" }, { subBasket: "Wrong sub basket" }]) {
      const invalid = await workbook.previewCatalogue(admin, { rows: command.rows.map(row => row === secondRow ? { ...row, ...patch } : row) });
      expect(invalid.previewToken).toBeNull();
      expect(invalid.issues).toEqual(expect.arrayContaining([expect.objectContaining({ row: secondRow.row, column: "Main Line" })]));
    }
    const preview = await workbook.previewCatalogue(admin, command);
    expect(preview.issues).toEqual([]);
    await workbook.applyCatalogue(admin, { ...command, previewToken: preview.previewToken!, idempotencyKey: "hierarchy-technical-xlsx" });
    for (const [targetId, materialId] of [
      [line.mainLineId, "existing-row"], [second.mainLineId, "second-material"]
    ] as const) {
      const reopened = (await item.getItem(admin, targetId)).draftRevision?.materialItems?.find(row => row.id === materialId);
      const values = expected.get(targetId)!;
      expect(reopened?.details?.technicalDetails).toEqual(values.technicalDetails);
      expect(reopened?.details?.product).toMatchObject({ model: values.model });
    }
    const unchanged = await parseMaterialCatalogueBuffer(await createMaterialCatalogueBuffer(await workbook.exportCatalogue(admin)));
    expect(unchanged.issues).toEqual([]);
    const noOp = await workbook.previewCatalogue(admin, materialCatalogueCommandSchema.parse(unchanged.workbook));
    expect(noOp.issues).toEqual([]);
    expect(noOp.rows).toHaveLength(2);
    expect(noOp.rows.every(row => row.operation === "ignore")).toBe(true);
  });

  it("resolves brand, material type and specification labels in a Main Line workbook", async () => {
    const { item, workbook, line, value } = await fixture();
    await Definition.create({ _id: "material-definition", materialTypeId: value.materialTypeId, status: "active",
      version: 1, revisionNumber: 1, createdById: admin.id, updatedById: admin.id,
      fields: [{ id: "field-finish", label: "Finish", kind: "choice", required: true, choices: [{ id: "choice-matte", label: "Matte" }] }]
    });
    const command = materialWorkbookCommandSchema.parse({
      revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ row: 6, operation: "add", values: {
        description: "Named material", brandName: "Test brand", materialTypeName: "Test type",
        packSize: value.packSize, minimumOrderQuantity: 1, specificationByLabel: { Finish: "Matte" }
      } }]
    });
    const unknown = { ...command, rows: [{ ...command.rows[0]!, values: { ...command.rows[0]!.values, brandName: "Unknown" } }] };
    await expect(workbook.preview(admin, line.mainLineId, unknown)).resolves.toMatchObject({
      issues: [], newMasters: [{ kind: "brand", name: "Unknown" }]
    });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    await expect(workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "named-row" }))
      .resolves.toEqual({ appliedCount: 1 });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.find(row => row.description === "Named material");
    expect(saved).toMatchObject({ brandId: value.brandId, materialTypeId: value.materialTypeId,
      specification: { definitionId: "material-definition", values: { "field-finish": "choice-matte" } } });
    expect((await workbook.export(admin, line.mainLineId)).items).toContainEqual(expect.objectContaining({
      id: saved?.id, brandName: "Test brand", materialTypeName: "Test type", specificationByLabel: { Finish: "Matte" }
    }));
  });

  it("merges identical legacy and child values and reports child conflicts, unit and brand errors", async () => {
    const { item, workbook, line, value } = await fixture();
    await Definition.create({
      _id: "child-sheet-definition", materialTypeId: value.materialTypeId, status: "active", revisionNumber: 1, version: 1,
      createdById: admin.id, updatedById: admin.id,
      fields: [
        { id: "measure", label: "Thickness", kind: "measurement", unit: "mm", required: true },
        { id: "finish", label: "Finish", kind: "choice", scope: "brand", required: true, choices: [{ id: "satin", label: "Satin" }] }
      ]
    });
    const payload = {
      revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ row: 6, operation: "add", values: {
        description: "Linked specification item", materialTypeName: "Test type", materialCategoryName: "Timber",
        brandName: "Test brand", packSize: "Box", minimumOrderQuantity: 1, specificationByLabel: { Thickness: "16.00" },
        brandProducts: { "Test brand": { product: { code: "SKU-10" } } }
      }, specificationRows: [
        { row: 2, specification: "measure", value: "16.0", unit: "mm" },
        { row: 3, specification: "Finish", value: "Satin", brand: "Test brand", productCode: "SKU-10" }
      ] }]
    };
    const command = materialWorkbookCommandSchema.parse(payload);
    for (const [index, patch, expectedColumn] of [
      [0, { value: "18" }, "Value"], [0, { unit: "kg" }, "Unit"], [1, { brand: "Unknown Brand" }, "Product Code"],
      [1, { productCode: "SKU-11" }, "Product Code"]
    ] as const) {
      const edited = { ...command, rows: command.rows.map(row => ({ ...row, specificationRows: row.specificationRows?.map(
        (child, childIndex) => childIndex === index ? { ...child, ...patch } : child) })) };
      const preview = await workbook.preview(buyer, line.mainLineId, edited);
      expect(preview.issues).toMatchObject([{ sheet: "Material Specifications", row: index + 2, materialRow: 6, column: expectedColumn }]);
      expect(preview.previewToken).toBeNull();
    }
    const preview = await workbook.preview(buyer, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: "child-specs" };
    await expect(workbook.apply(buyer, line.mainLineId, apply)).resolves.toEqual({ appliedCount: 1 });
    await expect(workbook.apply(buyer, line.mainLineId, apply)).resolves.toEqual({ appliedCount: 1 });
    const exported = await workbook.export(buyer, line.mainLineId);
    expect(exported.items).toContainEqual(expect.objectContaining({
      description: "Linked specification item", specifications: expect.arrayContaining([
        { specification: "Thickness", value: "16", unit: "mm" },
        expect.objectContaining({ specification: "Finish", value: "Satin", brand: "Test brand", productCode: "SKU-10" })
      ])
    }));
    expect(exported.specificationReferences).toEqual(expect.arrayContaining([
      expect.objectContaining({ materialType: "Test type", materialCategory: "Timber", label: "Thickness", scope: "material" }),
      expect.objectContaining({ label: "Finish", scope: "brand" })
    ]));
    const saved = await item.getItem(admin, line.mainLineId);
    expect(saved.draftRevision?.materialItems?.find(row => row.description === "Linked specification item")?.specification?.values)
      .toEqual({ measure: "16", finish: "satin" });
  });

  it("roundtrips applicable technical fields across two types and lines without losing omitted values", async () => {
    const { item, workbook, line, otherLine, value, category } = await fixture();
    const secondType = await item.createMaterialMasterOption(admin, { kind: "material_type", name: "Metal", categoryId: category.id });
    for (const [index, target, typeId] of [[0, line, value.materialTypeId], [1, otherLine, secondType.id]] as const) {
      const definitionId = `technical-${index}`;
      const extraValues = { Width: "2", Height: "3", Thickness: "4", Diameter: "5", Weight: "6", Colour: "Custom blue",
        "Material Grade": "A", "Material Composition": "Steel", "Product Model": "M1", "Technical Rating": "R1" };
      const extraFields = Object.keys(extraValues).map(label => ({ id: label.replaceAll(" ", "-"), label, required: false,
        kind: ["Width", "Height", "Thickness", "Diameter", "Weight"].includes(label) ? "measurement" : "text",
        ...(["Width", "Height", "Thickness", "Diameter", "Weight"].includes(label) && { unit: label === "Weight" ? "kg" : "mm" }) }));
      await Definition.create({ _id: definitionId, materialTypeId: typeId, status: "active", revisionNumber: 1, version: 1,
        createdById: admin.id, updatedById: admin.id, fields: [
          ...extraFields,
          { id: "length", label: "Length", kind: "measurement", unit: index ? "cm" : "mm", required: false },
          { id: "finish", label: "Finish", kind: "choice", required: false, allowCustomValues: true, choices: [{ id: "matte", label: "Matte" }] },
          { id: "code", label: "Product Code", kind: "text", scope: "brand", required: false },
          { id: "file", label: "Technical Datasheet", kind: "file", required: false },
          { id: "optional", label: "Warranty Period", kind: "text", required: false },
          { id: "inactive", label: "Old value", kind: "text", active: false, required: false }
        ] });
      const attachmentId = `material-configuration-file-${index}`;
      await MaterialConfigurationAttachmentModel.create({ _id: attachmentId, mainLineId: target.mainLineId,
        uploaderId: admin.id, filename: `technical-${index}.pdf`, mimeType: "application/pdf", storageReference: "fixture",
        sha256: "1".repeat(64), byteSize: 12, uploadedAt: new Date() });
      if (!index) {
        const blank = await workbook.export(admin, target.mainLineId);
        expect(blank.items[0]?.specifications).toEqual(expect.arrayContaining([
          expect.objectContaining({ specification: "Length", value: "", unit: "mm" }),
          expect.objectContaining({ specification: "Product Code", value: "", brand: "Test brand" })
        ]));
        expect(blank.items[0]?.specifications).not.toContainEqual(expect.objectContaining({ specification: "Old value" }));
      }
      const source = await workbook.export(admin, target.mainLineId);
      const command = materialWorkbookCommandSchema.parse({ revisionId: source.revisionId, expectedVersion: source.expectedVersion,
        rows: [{ row: 6, operation: "add", values: { brandName: "Test brand", packSize: value.packSize, minimumOrderQuantity: 1, materialTypeId: typeId,
          materialCategoryName: "Timber", description: `Technical ${index}`, details: { product: { code: "SELECTOR" } } }, specificationRows: [
          { row: 2, specification: "Length", value: "12.50", unit: index ? "cm" : "mm" },
          { row: 3, specification: "Finish", value: "Custom brushed" },
          { row: 4, specification: "Product Code", value: "TECH-CODE", brand: "Test brand", productCode: "SELECTOR" },
          { row: 5, specification: "Technical Datasheet", value: attachmentId },
          ...Object.entries(extraValues).map(([specification, value], i) => ({ row: 20 + i, specification, value }))
        ] }] });
      const preview = await workbook.preview(admin, target.mainLineId, command);
      expect(preview.issues).toEqual([]);
      await workbook.apply(admin, target.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: `technical-add-${index}` });
      const exported = await workbook.export(admin, target.mainLineId);
      const saved = exported.items.find(entry => entry.description === `Technical ${index}`)!;
      expect(saved.specifications).toEqual(expect.arrayContaining([
        expect.objectContaining({ specification: "Finish", value: "Custom brushed" }),
        expect.objectContaining({ specification: "Technical Datasheet", value: attachmentId, attachmentFilename: `technical-${index}.pdf` })
      ]));
      const roundtrip = materialWorkbookCommandSchema.parse({ revisionId: exported.revisionId, expectedVersion: exported.expectedVersion,
        rows: [{ row: 6, operation: "update", id: saved.id, values: {}, specificationRows: saved.specifications!
          .filter(entry => entry.value !== "").map(({ attachmentFilename: _filename, ...entry }, i) => ({ ...entry, row: i + 2 })) }] });
      expect((await workbook.preview(admin, target.mainLineId, roundtrip)).rows).toMatchObject([{ operation: "ignore" }]);
      const partial = materialWorkbookCommandSchema.parse({ ...roundtrip, rows: [{ ...roundtrip.rows[0], specificationRows: [
        { row: 9, specification: "Length", value: "18", unit: index ? "cm" : "mm" }
      ] }] });
      const changed = await workbook.preview(admin, target.mainLineId, partial);
      expect(changed.issues).toEqual([]);
      await workbook.apply(admin, target.mainLineId, { ...partial, previewToken: changed.previewToken!, idempotencyKey: `technical-update-${index}` });
      const reopened = (await item.getItem(admin, target.mainLineId)).draftRevision?.materialItems?.find(entry => entry.id === saved.id);
      expect(reopened?.specification?.values).toEqual({ ...Object.fromEntries(Object.entries(extraValues).map(([key, value]) => [key.replaceAll(" ", "-"), value])), length: "18", finish: "Custom brushed", code: "TECH-CODE", file: attachmentId });
      const current = await workbook.export(admin, target.mainLineId);
      await MaterialConfigurationAttachmentModel.create({ _id: `same-line-image-${index}`, mainLineId: target.mainLineId,
        uploaderId: admin.id, filename: "image.png", mimeType: "image/png", storageReference: "fixture",
        sha256: "1".repeat(64), byteSize: 12, uploadedAt: new Date() });
      const imageCommand = materialWorkbookCommandSchema.parse({ ...partial, expectedVersion: current.expectedVersion, rows: [{ ...partial.rows[0],
        specificationRows: [{ row: 12, specification: "Technical Datasheet", value: `same-line-image-${index}` }] }] });
      expect((await workbook.preview(admin, target.mainLineId, imageCommand)).issues).toMatchObject([
        { sheet: "Material Specifications", row: 12, materialRow: 6, column: "Value", message: "Choose a PDF datasheet uploaded to this Main Line." }
      ]);
      const legacyImage = materialWorkbookCommandSchema.parse({ ...partial, expectedVersion: current.expectedVersion, rows: [{ row: 6,
        operation: "update", id: saved.id, values: { specification: { definitionId, values: { file: `same-line-image-${index}` } } } }] });
      expect((await workbook.preview(admin, target.mainLineId, legacyImage)).issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ row: 6, message: "Choose a PDF datasheet uploaded to this Main Line." })
      ]));
      const invalid = materialWorkbookCommandSchema.parse({ ...partial, expectedVersion: current.expectedVersion, rows: [{ ...partial.rows[0],
        specificationRows: [{ row: 11, specification: "Technical Datasheet", value: `material-configuration-file-${1 - index}` }] }] });
      expect((await workbook.preview(admin, target.mainLineId, invalid)).issues).toMatchObject([
        { sheet: "Material Specifications", row: 11, materialRow: 6 }
      ]);
    }
  });

  it("preserves custom choices colliding with configured labels on unchanged workbook imports", async () => {
    const { value } = await fixture();
    const fields = [
      { id: "finish", label: "Finish", kind: "choice" as const, required: false, allowCustomValues: true,
        choices: [{ id: "matte", label: "Matte" }, { id: "gloss", label: "Gloss" }] },
      { id: "colours", label: "Colours", kind: "multi_choice" as const, required: false, allowCustomValues: true,
        choices: [{ id: "blue", label: "Blue" }] }
    ];
    await Definition.create({ _id: "collision-definition", materialTypeId: value.materialTypeId, status: "active", revisionNumber: 1,
      version: 1, createdById: admin.id, updatedById: admin.id, fields });
    const previous = { definitionId: "collision-definition", values: { finish: "Matte", colours: ["blue", "Blue", "Other"] } };
    const exported = workbookSpecificationData(previous, { fields });
    for (const jsonArray of [false, true]) {
      const rows = exported.map((entry, index) => ({ ...entry, row: index + 2,
        value: jsonArray && Array.isArray(entry.value) ? JSON.stringify(entry.value) : entry.value }));
      const unchanged = await resolveWorkbookSpecification({}, value.materialTypeId, previous, undefined, undefined, undefined, rows);
      expect(unchanged).toMatchObject({ specification: previous });
    }
    const extended = await resolveWorkbookSpecification({}, value.materialTypeId,
      { definitionId: previous.definitionId, values: { colours: ["Blue"] } }, undefined, undefined, undefined,
      [{ row: 2, specification: "Colours", value: ["Blue", "Green"] }]);
    expect(extended).toMatchObject({ specification: { values: { colours: ["Blue", "Green"] } } });
    const fresh = await resolveWorkbookSpecification({}, value.materialTypeId, undefined, undefined, undefined, undefined,
      [{ row: 2, specification: "Finish", value: "Matte" }]);
    expect(fresh).toMatchObject({ specification: { values: { finish: "matte" } } });
    const changed = await resolveWorkbookSpecification({}, value.materialTypeId, previous, undefined, undefined, undefined,
      [{ row: 2, specification: "Finish", value: "Gloss" }, { row: 3, specification: "Colours", value: ["Blue"] }]);
    expect(changed).toMatchObject({ specification: { values: { finish: "gloss", colours: ["blue"] } } });
  });

  it("expands named brand products with separate details and validates both verification stages", async () => {
    const { item, workbook, line } = await fixture();
    const second = await item.createMaterialOption(admin, { kind: "brand", name: "Second brand" });
    const command = materialWorkbookCommandSchema.parse({
      revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ row: 6, operation: "add", values: {
        description: "Multi-brand paint", materialTypeName: "Test type", packSize: "Drum", minimumOrderQuantity: 1,
        verificationBeforeDelivery: true, beforeDeliveryResponsibleRoles: ["designer", "site_manager"],
        verificationAfterDelivery: true,
        details: { sku: "P-42", leadTimeDays: 4, delivery: { storage: "Keep sealed" } },
        brandProducts: {
          "Test brand": { product: { model: "Interior" } },
          "Second brand": { product: { model: "Exterior" } }
        }
      } }]
    });
    await expect(workbook.preview(admin, line.mainLineId, command)).resolves.toMatchObject({
      issues: [{ row: 6, column: "After Delivery Responsible Roles" }], previewToken: null
    });
    command.rows[0]!.values.afterDeliveryResponsibleRoles = ["procurement"];
    command.rows[0]!.specificationRows = [
      { row: 6, source: "material_column", specification: "technical.length", value: "12", unit: "mm" },
      { row: 2, specification: "technical.length", value: "12.0", unit: "mm", brand: "Test brand" }
    ];
    const conflicting = structuredClone(command);
    conflicting.rows[0]!.specificationRows![1]!.value = "13";
    expect((await workbook.preview(admin, line.mainLineId, conflicting)).previewToken).toBeNull();
    const repeatedChild = structuredClone(command);
    repeatedChild.rows[0]!.specificationRows!.push({ ...repeatedChild.rows[0]!.specificationRows![1]!, row: 3 });
    expect((await workbook.preview(admin, line.mainLineId, repeatedChild)).previewToken).toBeNull();
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.rows).toMatchObject([
      { row: 6, operation: "add", brandName: "Test brand" },
      { row: 6, operation: "add", brandName: "Second brand" }
    ]);
    expect(preview.previewToken).toBeTruthy();
    await expect(workbook.apply(admin, line.mainLineId, {
      ...command, previewToken: preview.previewToken!, idempotencyKey: "multi-brand"
    })).resolves.toEqual({ appliedCount: 2 });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.filter(row => row.description === "Multi-brand paint");
    expect(saved).toHaveLength(2);
    for (const material of saved ?? []) expect(material.details?.technicalDetails?.length).toEqual({ value: 12, unit: "mm" });
    expect(saved?.[0]?.materialGroupId).toBeTruthy();
    expect(saved?.[1]?.materialGroupId).toBe(saved?.[0]?.materialGroupId);
    expect(saved?.[1]).toMatchObject({
      brandId: second.id, beforeDeliveryResponsibleRoles: ["designer", "site_manager"], afterDeliveryResponsibleRoles: ["procurement"],
      details: { sku: "P-42", leadTimeDays: 4, product: { model: "Exterior" }, delivery: { storage: "Keep sealed" } }
    });
    expect((await workbook.export(admin, line.mainLineId)).items).toContainEqual(expect.objectContaining({
      brandName: "Second brand", brandProducts: { "Second brand": { product: { model: "Exterior" }, specificationByLabel: undefined } }
    }));
  });

  it("resolves named master references and rejects attachments from another Main Line", async () => {
    const { item, workbook, line, otherLine, value, category } = await fixture();
    await AiEstimatorKnowledgeMaterialNameModel.create({
      _id: "named-plywood", name: "Waterproof plywood", normalizedName: "waterproof plywood", categoryId: category.id,
      materialTypeId: value.materialTypeId, createdById: admin.id
    });
    for (const unit of [
      { _id: "unit-area", code: "m2", name: "Square metre", decimalScale: 2, purposes: ["material"], dimension: "area", baseFactor: "1" },
      { _id: "unit-pack", code: "BOX", name: "Box", decimalScale: 0, purposes: ["pack"] }
    ]) {
      await AiEstimatorKnowledgeUomModel.create({
        ...unit, displayOrder: 1, status: "active", createdById: admin.id, updatedById: admin.id
      });
    }
    await MaterialConfigurationAttachmentModel.create({
      _id: "line-image", mainLineId: otherLine.mainLineId, uploaderId: admin.id, filename: "fixture.png",
      mimeType: "image/png", storageReference: "workbook-test", sha256: "1".repeat(64), byteSize: 12, uploadedAt: new Date()
    });
    const command = materialWorkbookCommandSchema.parse({
      revisionId: line.draftRevisionId, expectedVersion: line.version, rows: [{
        row: 6, id: "existing-row", operation: "update",
        values: { materialName: "waterproof plywood", materialCategoryName: "Timber", materialUnitName: "m2", packUnitName: "Box",
          packQuantity: { quantity: "16", unit: "m2" }, details: { sku: "WP-16", imageId: "line-image" } }
      }]
    });
    const invalid = await workbook.preview(admin, line.mainLineId, command);
    expect(invalid.issues).toMatchObject([{ row: 6, column: "details.imageId" }]);
    expect(invalid.previewToken).toBeNull();
    delete command.rows[0]!.values.details!.imageId;
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "masters" });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems?.[0]?.details).toMatchObject({
      materialId: "named-plywood", categoryId: category.id, materialUnitId: "unit-area", packUnitId: "unit-pack", sku: "WP-16"
    });
    expect((await workbook.export(admin, line.mainLineId)).items[0]).toMatchObject({
      materialName: "Waterproof plywood", materialCategoryName: "Timber", materialUnitName: "Square metre", packUnitName: "Box",
      details: { sku: "WP-16" }
    });
  });

  it("blocks commercial writes in a mixed Procurement catalogue import before applying", async () => {
    const { workbook, line } = await fixture();
    const command = materialCatalogueCommandSchema.parse({
      rows: [{ row: 6, operation: "update", id: "existing-row", revisionId: line.draftRevisionId, expectedVersion: line.version,
        mainBasket: "Workbook test", subBasket: "", mainLine: line.mainLineName,
        values: { description: "Changed", details: { commercial: { referencePricePaise: 12000, priceBasis: "per_pack" } } }
      }]
    });
    await expect(workbook.previewCatalogue(buyer, command)).resolves.toMatchObject({
      issues: [{ row: 6, column: "Commercial Details" }], previewToken: null
    });
  });

  it("rejects a stale catalogue preview without saving rows into other Main Lines", async () => {
    const { item, workbook, line, otherLine, category, value: { pricePaise: _price, ...value } } = await fixture();
    const command = materialCatalogueCommandSchema.parse({ rows: [line, otherLine].map((target, index) => ({
      row: 6 + index, mainBasket: "Workbook test", subBasket: "", mainLine: target.mainLineName, operation: "add",
      values: { ...value, description: `Addition ${index + 1}` }
    })) });
    const preview = await workbook.previewCatalogue(buyer, command);
    expect(preview.previewToken).toBeTruthy();
    await item.updateMaterialConfiguration(admin, otherLine.mainLineId, otherLine.draftRevisionId!, {
      expectedVersion: otherLine.version, category: "material",
      itemChange: { operation: "add", id: "concurrent-row", value: { ...value, description: "Concurrent save", details: { categoryId: category.id } } }
    });
    await expect(workbook.applyCatalogue(buyer, { ...command, previewToken: preview.previewToken!, idempotencyKey: "stale-catalogue" }))
      .rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_PREVIEW_REQUIRED" });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems).toMatchObject([{ id: "existing-row" }]);
    expect(await workbook.history(admin, line.mainLineId)).toEqual({ items: [] });
  });

  it("rejects a stale preview after a separate save and rejects a malformed row before writes", async () => {
    const { item, workbook, line, value: { pricePaise: _price, ...value } } = await fixture();
    const metadata = { revisionId: line.draftRevisionId!, expectedVersion: line.version };
    const bad = materialWorkbookCommandSchema.parse({ ...metadata, rows: [
      { row: 6, operation: "add", values: { ...value } },
      { row: 7, operation: "add", values: { ...value, minimumOrderQuantity: -1 } }
    ] });
    expect(await workbook.preview(admin, line.mainLineId, bad)).toMatchObject({
      issues: [{ row: 7, column: "minimumOrderQuantity" }], previewToken: null
    });
    const good = { ...bad, rows: [bad.rows[0]!] };
    const reviewed = await workbook.preview(admin, line.mainLineId, good);
    expect(reviewed.previewToken).toBeTruthy();
    await item.updateMaterialConfiguration(admin, line.mainLineId, metadata.revisionId, {
      expectedVersion: metadata.expectedVersion, category: "material",
      itemChange: { operation: "update", id: "existing-row", value: { ...value, description: "Newer saved value" } }
    });
    await expect(workbook.apply(admin, line.mainLineId, { ...good, previewToken: reviewed.previewToken!, idempotencyKey: "stale-action" }))
      .rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_STALE" });
    expect(await workbook.history(admin, line.mainLineId)).toEqual({ items: [] });
    const final = await item.getItem(admin, line.mainLineId);
    expect(final.draftRevision?.materialItems).toMatchObject([{ id: "existing-row", description: "Newer saved value" }]);
  });
});

it("renders the operator reference as a readable two-page PDF", async () => {
  const bytes = await materialWorkbookReferencePdf();
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getTitle()).toBe("Lisno Material Configuration workbook reference");
  expect(pdf.getPageCount()).toBe(2);
});


describe("Workbook proposed masters", { timeout: 30_000 }, () => {
  function newRow(row = 6) {
    return { row, operation: "add" as const, values: {
      description: `New material ${row}`, materialCategoryName: "New category", materialTypeName: "New type",
      materialName: "New name", brandName: "New brand", materialUnitName: "New piece", packUnitName: "New carton",
      packQuantity: { quantity: "12", unit: "New piece" }, packSize: "Carton", minimumOrderQuantity: 1
    } };
  }

  it.each(["main-line", "catalogue"])("reports legacy type uniqueness via %s without partial writes, then imports after the index transition", async path => {
    const { workbook, line, item, type } = await fixture();
    await Options.collection.createIndex({ kind: 1, normalizedName: 1 }, { name: MATERIAL_OPTION_LEGACY_INDEX, unique: true });
    try {
      const row = { ...newRow(), values: { ...newRow().values, materialTypeName: type.name } };
      const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId,
        expectedVersion: line.version, rows: [row] });
      const catalogueCommand = materialCatalogueCommandSchema.parse({ rows: [{ ...row, mainBasket: "Workbook test",
        subBasket: "", mainLine: line.mainLineName, revisionId: line.draftRevisionId, expectedVersion: line.version }] });
      const preview = () => path === "main-line" ? workbook.preview(buyer, line.mainLineId, command)
        : workbook.previewCatalogue(buyer, catalogueCommand);
      const apply = (previewToken: string) => path === "main-line"
        ? workbook.apply(buyer, line.mainLineId, { ...command, previewToken, idempotencyKey: "legacy-index-import" })
        : workbook.applyCatalogue(buyer, { ...catalogueCommand, previewToken, idempotencyKey: "legacy-index-import" });
      const beforeOptions = await Options.find().sort({ _id: 1 }).lean();
      const beforeItem = await item.getItem(admin, line.mainLineId);
      const auditBefore = await AuditEventModel.countDocuments();
      const reviewed = await preview();
      expect(reviewed.issues).toEqual([]);
      expect(reviewed.previewToken).toBeTruthy();
      await expect(apply(reviewed.previewToken!)).rejects.toMatchObject({ status: 409,
        code: "MATERIAL_TYPE_INDEX_UPDATE_REQUIRED",
        message: "Material Configuration needs a database update before importing this material type. Contact your administrator, then preview the workbook again." });
      expect(await Options.find().sort({ _id: 1 }).lean()).toEqual(beforeOptions);
      expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(0);
      expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(0);
      expect(await MaterialWorkbookImportModel.countDocuments()).toBe(0);
      expect(await AuditEventModel.countDocuments()).toBe(auditBefore);
      expect(await item.getItem(admin, line.mainLineId)).toEqual(beforeItem);

      expect(await migrateMaterialTypeCategoryIndex(Options.collection, { mode: "apply", backupVerified: true,
        writesQuiesced: true, backupIndexMetadata: async () => {} })).toMatchObject({ legacyPresent: false, replacementsPresent: true });
      expect(await Options.find().sort({ _id: 1 }).lean()).toEqual(beforeOptions);
      const refreshed = await preview();
      expect(refreshed.issues).toEqual([]);
      expect(await apply(refreshed.previewToken!)).toEqual({ appliedCount: 1 });
      expect(await Options.countDocuments({ kind: "material_type", name: type.name })).toBe(2);
      expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toHaveLength(2);
    } finally {
      const indexes = await Options.collection.listIndexes().toArray();
      if (indexes.some(index => index.name === MATERIAL_OPTION_LEGACY_INDEX)) await Options.collection.dropIndex(MATERIAL_OPTION_LEGACY_INDEX);
    }
  });

  it.each([admin, buyer].flatMap(actor => ["main-line", "catalogue"].map(path => ({ actor, path }))))(
    "$actor.role creates workbook masters via $path with no preview writes, correct links/audit and idempotent retry", async ({ actor, path }) => {
    const { workbook, line, item } = await fixture();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [newRow(), { ...newRow(7), values: { ...newRow(7).values, brandName: "Test brand" } }] });
    const catalogueCommand = materialCatalogueCommandSchema.parse({ rows: command.rows.map(row => ({
      ...row, mainBasket: "Workbook test", subBasket: "", mainLine: line.mainLineName,
      revisionId: line.draftRevisionId, expectedVersion: line.version
    })) });
    const before = await Options.countDocuments();
    const auditBefore = await AuditEventModel.countDocuments();
    const preview = path === "main-line" ? await workbook.preview(actor, line.mainLineId, command)
      : await workbook.previewCatalogue(actor, catalogueCommand);
    expect(preview.issues).toEqual([]);
    expect(preview.newMasters).toHaveLength(6);
    expect(preview.newMasters).toContainEqual({ kind: "material_name", name: "New name", categoryName: "New category", materialTypeName: "New type" });
    expect(await Options.countDocuments()).toBe(before);
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(0);
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(auditBefore);
    const receipt = { previewToken: preview.previewToken!, idempotencyKey: "new-masters" };
    const apply = () => path === "main-line"
      ? workbook.apply(actor, line.mainLineId, { ...command, ...receipt })
      : workbook.applyCatalogue(actor, { ...catalogueCommand, ...receipt });
    expect(await apply()).toEqual({ appliedCount: 2 });
    expect(await apply()).toEqual({ appliedCount: 2 });
    expect(await Options.countDocuments({ name: /^New/u })).toBe(3);
    const name = await AiEstimatorKnowledgeMaterialNameModel.findOne({ name: "New name" }).lean();
    const type = await Options.findOne({ name: "New type" }).lean();
    expect(name).toMatchObject({ categoryId: type!.categoryId, materialTypeId: type!._id, createdById: actor.id });
    const units = await AiEstimatorKnowledgeUomModel.find().lean();
    expect(units).toHaveLength(2);
    expect(units.find(unit => unit.name === "New piece")).toMatchObject({ purposes: ["material"], decimalScale: 0 });
    expect(units.find(unit => unit.name === "New carton")).toMatchObject({ purposes: ["pack"] });
    expect(units.every(unit => unit.baseFactor === undefined && unit.dimension === undefined)).toBe(true);
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems!;
    expect(saved.filter(row => row.details?.materialId === name!._id)).toHaveLength(2);
    expect(await AuditEventModel.countDocuments({ entityId: name!._id, actorId: actor.id })).toBe(1);
  });

  it.each([admin, buyer].flatMap(actor => ["main-line", "catalogue"].map(path => ({ actor, path }))))(
    "$actor.role cannot import via $path when inactive or after its persisted role is revoked", async ({ actor, path }) => {
    const { workbook, line, item } = await fixture();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId,
      expectedVersion: line.version, rows: [newRow()] });
    const catalogueCommand = materialCatalogueCommandSchema.parse({ rows: [{ ...newRow(), mainBasket: "Workbook test",
      subBasket: "", mainLine: line.mainLineName, revisionId: line.draftRevisionId, expectedVersion: line.version }] });
    const previewFor = (user: PublicUser) => path === "main-line" ? workbook.preview(user, line.mainLineId, command)
      : workbook.previewCatalogue(user, catalogueCommand);
    const auditBefore = await AuditEventModel.countDocuments();
    await expect(previewFor({ ...actor, role: "client" })).rejects.toMatchObject({ status: 403 });
    await UserModel.updateOne({ _id: actor.id }, { $set: { active: false } });
    await expect(previewFor(actor)).rejects.toMatchObject({ status: 401, code: "INVALID_TOKEN" });
    await UserModel.updateOne({ _id: actor.id }, { $set: { active: true } });
    const preview = await previewFor(actor);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    await UserModel.updateOne({ _id: actor.id }, { $set: { role: "client" } });
    const receipt = { previewToken: preview.previewToken!, idempotencyKey: "revoked-master-import" };
    const apply = path === "main-line" ? workbook.apply(actor, line.mainLineId, { ...command, ...receipt })
      : workbook.applyCatalogue(actor, { ...catalogueCommand, ...receipt });
    await expect(apply).rejects.toMatchObject({ status: 401, code: "INVALID_TOKEN" });
    expect(await Options.countDocuments({ name: /^New/u })).toBe(0);
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(0);
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(0);
    expect(await MaterialWorkbookImportModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(auditBefore);
    await UserModel.updateOne({ _id: actor.id }, { $set: { role: actor.role } });
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toHaveLength(1);
  });

  it("creates and reuses same-named types and names independently in each category", async () => {
    const { workbook, line, item } = await fixture();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [newRow(), { ...newRow(7), values: { ...newRow(7).values, materialCategoryName: "Other category" } }, { ...newRow(8), values: { ...newRow(8).values, brandName: "Test brand" } }] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.newMasters.filter(master => master.kind === "material_type")).toHaveLength(2);
    expect(preview.newMasters.filter(master => master.kind === "material_name")).toHaveLength(2);
    expect(await Options.countDocuments({ name: "New type" })).toBe(0);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "scoped" });
    const types = await Options.find({ name: "New type" }).lean();
    expect(types).toHaveLength(2);
    expect(new Set(types.map(type => type.categoryId)).size).toBe(2);
    const names = await AiEstimatorKnowledgeMaterialNameModel.find({ name: "New name" }).lean();
    expect(names).toHaveLength(2);
    for (const name of names) expect(types.find(type => type._id === name.materialTypeId)?.categoryId).toBe(name.categoryId);
    const current = await item.getItem(admin, line.mainLineId);
    const saved = current.draftRevision!.materialItems!;
    expect(saved.find(row => row.description === "New material 6")!.materialTypeId).toBe(saved.find(row => row.description === "New material 8")!.materialTypeId);
    expect(saved.find(row => row.description === "New material 7")!.materialTypeId).not.toBe(saved.find(row => row.description === "New material 6")!.materialTypeId);
    const ambiguous = await workbook.preview(admin, line.mainLineId, materialWorkbookCommandSchema.parse({
      revisionId: current.draftRevision!.id, expectedVersion: current.version,
      rows: [{ ...newRow(), values: { ...newRow().values, materialCategoryName: undefined } }]
    }));
    expect(ambiguous.issues.map(issue => issue.column)).toEqual(["Material Type"]);
    const update = await workbook.preview(admin, line.mainLineId, materialWorkbookCommandSchema.parse({
      revisionId: current.draftRevision!.id, expectedVersion: current.version,
      rows: [{ row: 6, operation: "update", id: saved.find(row => row.description === "New material 7")!.id,
        values: { materialTypeName: "New type", description: "Updated in saved category" } }]
    }));
    expect(update.issues).toEqual([]);
    expect(update.newMasters).toEqual([]);
  });

  it("keeps same-named type definitions scoped and never inherits one for a new category", async () => {
    const { workbook, line, item, type } = await fixture();
    const category = await item.createMaterialMasterOption(admin, { kind: "material_category", name: "Metal" });
    const otherType = await item.createMaterialMasterOption(admin, { kind: "material_type", name: type.name, categoryId: category.id });
    for (const [index, target] of [type, otherType].entries()) await Definition.create({
      _id: `scoped-definition-${index}`, materialTypeId: target.id, status: "active", version: 1, revisionNumber: 1,
      createdById: admin.id, updatedById: admin.id,
      fields: [{ id: `field-${index}`, label: index ? "Alloy" : "Finish", kind: "text", required: true }]
    });
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: ["Timber", "Metal", "New category"].map((name, index) => ({ ...newRow(6 + index), values: {
        ...newRow(6 + index).values, materialCategoryName: name, materialTypeName: type.name,
        ...(index < 2 && { specificationByLabel: index ? { Alloy: "Steel" } : { Finish: "Matte" } })
      } })) });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.newMasters.filter(master => master.kind === "material_type")).toHaveLength(1);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "definitions" });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems!;
    expect(saved.find(row => row.description === "New material 6")!.specification).toMatchObject({ definitionId: "scoped-definition-0", values: { "field-0": "Matte" } });
    expect(saved.find(row => row.description === "New material 7")!.specification).toMatchObject({ definitionId: "scoped-definition-1", values: { "field-1": "Steel" } });
    expect(saved.find(row => row.description === "New material 8")!.specification).toBeUndefined();
    expect(await Definition.countDocuments()).toBe(2);
  });

  it("preserves a saved category with its legacy category-less type without rebinding new rows", async () => {
    const { workbook, line, item, type, category, value } = await fixture();
    await Definition.create({ _id: "legacy-pinned", materialTypeId: type.id, status: "active", version: 1, revisionNumber: 1,
      createdById: admin.id, updatedById: admin.id, fields: [{ id: "finish", label: "Finish", kind: "text", required: true }] });
    const savedLine = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
      expectedVersion: line.version, category: "material", itemChange: { operation: "update", id: "existing-row", value: {
        ...value, details: { categoryId: category.id },
        specification: { definitionId: "legacy-pinned", values: { finish: "Original finish" } }
      } }
    });
    // Historical rows can carry a category even though the referenced type predates category links.
    await Options.updateOne({ _id: type.id }, { $unset: { categoryId: 1 } });
    const scoped = await item.createMaterialMasterOption(admin, { kind: "material_type", name: type.name, categoryId: category.id });
    const command = materialWorkbookCommandSchema.parse({ revisionId: savedLine.draftRevisionId, expectedVersion: savedLine.version,
      rows: [{ row: 6, operation: "update", id: "existing-row", values: {
        description: "Preserved legacy pair", materialTypeName: type.name, materialCategoryName: category.name
      } }, { row: 7, operation: "add", values: {
        description: "New scoped selection", materialTypeName: type.name, materialCategoryName: category.name,
        brandName: "Test brand", minimumOrderQuantity: 1, packSize: "Box"
      } }] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.newMasters).toEqual([]);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "legacy-pair" });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems!;
    expect(saved.find(row => row.id === "existing-row")).toMatchObject({ materialTypeId: type.id, details: { categoryId: category.id },
      specification: { definitionId: "legacy-pinned", values: { finish: "Original finish" } } });
    expect(saved.find(row => row.description === "New scoped selection")).toMatchObject({ materialTypeId: scoped.id, details: { categoryId: category.id } });
    const other = await item.createMaterialMasterOption(admin, { kind: "material_category", name: "Other legacy destination" });
    const current = await item.getItem(admin, line.mainLineId);
    const changed = await workbook.preview(admin, line.mainLineId, materialWorkbookCommandSchema.parse({
      revisionId: current.draftRevision!.id, expectedVersion: current.version, rows: [{ row: 6, operation: "update", id: "existing-row",
        values: { materialTypeName: type.name, materialCategoryName: other.name } }]
    }));
    expect(changed.issues).toEqual([]);
    expect(changed.newMasters).toEqual([{ kind: "material_type", name: type.name, categoryName: other.name }]);
  });

  it("retains a legacy saved type ID while rejecting ambiguous unscoped names", () => {
    const options = [
      { id: "legacy", kind: "material_type" as const, name: "Shared" },
      { id: "scoped-a", kind: "material_type" as const, name: "Shared", categoryId: "category-a" },
      { id: "scoped-b", kind: "material_type" as const, name: "Shared", categoryId: "category-b" }
    ];
    expect(matchWorkbookOption(options, "material_type", "shared", "legacy")).toBe("legacy");
    expect(matchWorkbookOption(options, "material_type", "shared")).toBeUndefined();
    expect(matchWorkbookOption(options, "material_type", "shared", "legacy", "category-b")).toBe("scoped-b");
  });

  it("allocates stable free IDs when imported categories, types and units have been renamed", async () => {
    const { workbook, line, item } = await fixture();
    const categoryIds = new Set<string>();
    const typeIds = new Set<string>();
    const unitIds = new Set<string>();
    for (let generation = 0; generation < 3; generation += 1) {
      const current = await item.getItem(admin, line.mainLineId);
      const command = materialWorkbookCommandSchema.parse({ revisionId: current.draftRevision!.id,
        expectedVersion: current.version, rows: [newRow()] });
      const preview = await workbook.preview(admin, line.mainLineId, command);
      expect(preview.issues).toEqual([]);
      expect(preview.newMasters).toContainEqual(expect.objectContaining({ kind: "material_category", name: "New category" }));
      const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: `renamed-${generation}` };
      expect(await workbook.apply(admin, line.mainLineId, apply)).toEqual({ appliedCount: 1 });
      expect(await workbook.apply(admin, line.mainLineId, apply)).toEqual({ appliedCount: 1 });
      const category = await Options.findOne({ kind: "material_category", name: "New category" }).lean();
      const type = await Options.findOne({ kind: "material_type", name: "New type" }).lean();
      const unit = await AiEstimatorKnowledgeUomModel.findOne({ name: "New piece" });
      categoryIds.add(category!._id);
      typeIds.add(type!._id);
      unitIds.add(unit!._id);
      expect(type!.categoryId).toBe(category!._id);
      if (generation === 2) break;
      await item.updateMaterialMasterOption(admin, category!._id, { expectedVersion: category!.version!, name: `Renamed category ${generation}` });
      await item.updateMaterialMasterOption(admin, type!._id, { expectedVersion: type!.version!, name: `Renamed type ${generation}` });
      // Unit name/code are both editable. Renaming both removes the old lookup alias.
      unit!.name = `Renamed unit ${generation}`;
      unit!.code = `RENAMED-${generation}`;
      await unit!.save();
    }
    expect(categoryIds.size).toBe(3);
    expect(typeIds.size).toBe(3);
    expect(unitIds.size).toBe(3);
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments({ name: "New name" })).toBe(3);
    expect(await Options.countDocuments({ kind: "brand", name: "New brand" })).toBe(1);
  });

  it("resolves new brands across Brand Products and linked technical rows", async () => {
    const { workbook, line, item } = await fixture();
    const row = newRow();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version,
      rows: [{ ...row, values: { ...row.values, brandProducts: {
        "New brand": { product: { code: "NEW-A" } }, "Second new brand": { product: { code: "NEW-B" } }
      } }, specificationRows: [
        { row: 2, specification: "technical.colour", value: "Red", brand: "new brand", productCode: "NEW-A" },
        { row: 3, specification: "technical.colour", value: "Blue", brand: "Second new brand", productCode: "NEW-B" }
      ] }] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.newMasters.filter(master => master.kind === "brand")).toHaveLength(2);
    await workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "new-brand-products" });
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems!.filter(material => material.description === row.values.description);
    expect(saved).toHaveLength(2);
    expect(saved.map(material => material.details?.technicalDetails?.colour).sort()).toEqual(["Blue", "Red"]);
    expect(saved.map(material => material.details?.product?.code).sort()).toEqual(["NEW-A", "NEW-B"]);
  });

  it("rolls back master writes, material changes, audit and receipt when saving fails", async () => {
    const { item, line } = await fixture();
    const workbook = createMaterialConfigurationWorkbookService({ ...item,
      async saveMaterialConfigurationBatchInSession(...args) { await item.saveMaterialConfigurationBatchInSession(...args); throw new Error("injected failure"); }
    }, "rollback-key");
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version, rows: [newRow()] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    const before = await AuditEventModel.countDocuments();
    await expect(workbook.apply(admin, line.mainLineId, { ...command, previewToken: preview.previewToken!, idempotencyKey: "rollback" })).rejects.toThrow("injected failure");
    expect(await Options.countDocuments({ name: /^New/u })).toBe(0);
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(0);
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(0);
    expect(await MaterialWorkbookImportModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(before);
    expect((await item.getItem(admin, line.mainLineId)).draftRevision!.materialItems).toHaveLength(1);
  });

  it("rejects inactive masters, invalid units and unauthorized roles", async () => {
    const { workbook, line, item } = await fixture();
    const command = materialWorkbookCommandSchema.parse({ revisionId: line.draftRevisionId, expectedVersion: line.version, rows: [newRow()] });
    await expect(workbook.preview({ ...buyer, role: "client" }, line.mainLineId, command)).rejects.toMatchObject({ status: 403 });
    const parentConflict = { ...command, rows: [newRow(), { ...newRow(7), values: { ...newRow(7).values, materialCategoryName: "Other category" } }] };
    expect((await workbook.preview(admin, line.mainLineId, parentConflict)).issues).toEqual([]);
    const brand = await item.createMaterialOption(admin, { kind: "brand", name: "Inactive brand" });
    await Options.updateOne({ _id: brand.id }, { $set: { active: false } });
    const inactive = { ...command, rows: [{ ...newRow(), values: { ...newRow().values, brandName: brand.name } }] };
    expect((await workbook.preview(admin, line.mainLineId, inactive)).issues).toContainEqual(expect.objectContaining({ column: "Brand" }));
    const decimal = { ...command, rows: [{ ...newRow(), values: { ...newRow().values, packQuantity: { quantity: "1.5", unit: "New piece" } } }] };
    expect((await workbook.preview(admin, line.mainLineId, decimal)).issues).toContainEqual(expect.objectContaining({ column: "packQuantity.quantity" }));
    expect(await Options.countDocuments({ name: /^New/u })).toBe(0);
  });

  it("serializes concurrent same-name imports and requires a refreshed preview after shared master creation", async () => {
    const { workbook, line, otherLine } = await fixture();
    const commands = [line, otherLine].map(target => materialWorkbookCommandSchema.parse({ revisionId: target.draftRevisionId,
      expectedVersion: target.version, rows: [newRow()] }));
    const previews = await Promise.all(commands.map((command, index) => workbook.preview(admin, [line, otherLine][index]!.mainLineId, command)));
    expect(previews.map(preview => preview.issues)).toEqual([[], []]);
    const results = await Promise.allSettled(commands.map((command, index) => workbook.apply(admin, [line, otherLine][index]!.mainLineId,
      { ...command, previewToken: previews[index]!.previewToken!, idempotencyKey: `concurrent-${index}` })));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_WORKBOOK_PREVIEW_REQUIRED" } });
    expect(await Options.countDocuments({ name: "New brand" })).toBe(1);
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(1);
    expect(await AiEstimatorKnowledgeUomModel.countDocuments()).toBe(2);
    const loser = results.findIndex(result => result.status === "rejected");
    const preview = await workbook.preview(admin, [line, otherLine][loser]!.mainLineId, commands[loser]!);
    expect(preview.newMasters).toEqual([]);
    await workbook.apply(admin, [line, otherLine][loser]!.mainLineId, { ...commands[loser]!, previewToken: preview.previewToken!, idempotencyKey: "refreshed" });
    expect(await AiEstimatorKnowledgeMaterialNameModel.countDocuments()).toBe(1);
  });

  it("exports empty sub-linked destinations with stable parents and preserves direct legacy paths", async () => {
    const { workbook, item, line } = await fixture();
    const otherBasket = "other-hierarchy-basket";
    await AiEstimatorKnowledgeBasketModel.create({ _id: otherBasket, name: "Other basket", nameNormalized: "other basket", displayOrder: 2,
      status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
    for (const [index, parent] of [basketId, otherBasket].entries()) {
      const sub = `empty-sub-${index}`;
      await Subs.create({ _id: sub, basketId: parent, name: "Shared child", nameNormalized: "shared child", displayOrder: 0,
        version: 1, createdById: admin.id, updatedById: admin.id });
      await item.createMainLine(admin, parent, { name: "Empty destination", subBasketId: sub });
    }
    const exported = await workbook.exportCatalogue(admin);
    expect(exported.hierarchy).toHaveLength(2);
    expect(new Set(exported.hierarchy.map(target => target.subBasketId)).size).toBe(2);
    expect(exported.hierarchy.every(target => target.mainLine === "Empty destination" && target.revisionId)).toBe(true);
    expect(exported.lines).toContainEqual(expect.objectContaining({ mainLine: line.mainLineName, subBasket: "" }));
    const first = exported.hierarchy[0]!;
    const second = exported.hierarchy[1]!;
    const valid = materialCatalogueCommandSchema.parse({ rows: [{ ...newRow(), mainBasket: first.mainBasket, subBasket: first.subBasket, mainLine: first.mainLine, revisionId: first.revisionId, expectedVersion: first.expectedVersion }] });
    expect((await workbook.previewCatalogue(admin, valid)).issues).toEqual([]);
    // A renamed child under the other basket cannot redirect the existing row's pinned revision.
    const staleParent = { rows: valid.rows.map(row => ({ ...row, mainBasket: second.mainBasket })) };
    expect((await workbook.previewCatalogue(admin, staleParent)).issues).toContainEqual(expect.objectContaining({ column: "Revision ID" }));
  });
});
