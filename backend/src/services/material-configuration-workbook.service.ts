import { planWorkbookMasters, usedWorkbookMasters, workbookMasterDisclosure, type WorkbookMaster } from "./material-workbook-masters.js";
import { materialTechnicalFields, exportMaterialTechnical, isMaterialTechnicalKey, materialTechnicalReferences, resolveMaterialTechnical } from "./material-workbook-technical.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";

import { hasPermission, type PermissionCode } from "../domain/authorization.js";
import { AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT, createKnowledgeContentDigest, normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import {
  MATERIAL_VERIFICATION_ROLES,
  materialItemDetailsSchema,
  knowledgeMaterialItemChangeSchema,
  knowledgeMaterialSchema,
  type KnowledgeMaterialItem,
  normalizedMaterialItems
} from "../domain/ai-estimator-knowledge-material.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { MaterialConfigurationAttachmentModel } from "../models/MaterialConfigurationAttachment.js";
import { resolveActiveMaterialDefinition } from "./ai-estimator-knowledge-material-specification.service.js";
import type { MaterialSpecificationField } from "../domain/ai-estimator-knowledge-material.js";
import { MaterialWorkbookImportModel } from "../models/MaterialWorkbookImport.js";
import { aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AiEstimatorKnowledgeItemService } from "./ai-estimator-knowledge-item.service.js";
import type { PublicUser } from "./auth.service.js";
import {
  exportWorkbookDetails, loadWorkbookReferences, matchWorkbookOption, resolveWorkbookDetails, workbookTypeCategory,
  resolveWorkbookSpecification, specificationLabels, workbookOptions, workbookReferenceLabels,
  workbookSpecificationData, workbookSpecificationLabels, workbookSpecificationReferences, workbookWorkBrands
} from "./material-workbook-labels.js";

const materialColumnFields = materialTechnicalFields
  .filter(([key]) => key !== "productModel" && key !== "productCode" && key !== "datasheet")
  .map(([key, label, kind]) => ({ key, label, unitLabel: kind === "measurement" ? `${label} unit` : undefined }));
const maximumRows = 100;
const maximumSpecificationRows = 5_000;
const specificationSheet = "Material Specifications";
const headerRow = 5;
const previewLifetimeMs = 30 * 60 * 1000;
const workbookFields = [
  "description", "brandId", "materialTypeId", "packSize", "minimumOrderQuantity",
  "verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired",
  "packQuantity", "specification"
] as const;

const optionName = z.string().trim().min(1).max(200);
const specificationValue = z.string().trim().min(1).max(4000);
const specificationCellValue = z.union([specificationValue, z.boolean(), z.array(specificationValue).max(50)]);
const specificationByLabel = z.record(optionName, specificationCellValue)
  .refine(values => Object.keys(values).length <= 50, "Use up to 50 specification fields.");
const workbookValueFields = Object.fromEntries(workbookFields.map(field => [field, z.unknown().optional()])) as
  Record<(typeof workbookFields)[number], z.ZodOptional<z.ZodUnknown>>;
const stableId = z.string().max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const verificationRoles = z.array(z.enum(MATERIAL_VERIFICATION_ROLES)).max(MATERIAL_VERIFICATION_ROLES.length)
  .refine(roles => new Set(roles).size === roles.length, "Select each verification role only once.");
const importCommercial = z.strictObject({
  referencePricePaise: z.number().int().nonnegative().optional(),
  priceBasis: z.enum(["per_pack", "per_unit"]).optional(),
  gstBps: z.number().int().min(0).max(10000).optional(),
  preferredVendorName: optionName.optional(),
  alternativeVendorNames: z.array(optionName).max(50).optional(),
  validFrom: z.string().date().optional(), validTo: z.string().date().optional(),
  paymentTerms: z.string().trim().min(1).max(2000).optional()
});
const workbookDetailsSchema = materialItemDetailsSchema.pick({
  sku: true, imageId: true, leadTimeDays: true, product: true, delivery: true, technicalDetails: true
}).extend({
  commercial: importCommercial.optional(),
  quality: materialItemDetailsSchema.shape.quality.unwrap().innerType().optional()
});
const brandProductsSchema = z.record(optionName, z.strictObject({
  product: materialItemDetailsSchema.shape.product,
  specificationByLabel: specificationByLabel.optional()
})).refine(products => Object.keys(products).length > 0 && Object.keys(products).length <= maximumRows,
  "Enter one to 100 named brand products.");
const specificationRowSchema = z.strictObject({
  source: z.literal("material_column").optional(),
  row: z.number().int().min(2).max(maximumSpecificationRows + 1),
  specification: optionName,
  value: specificationCellValue,
  unit: optionName.optional(),
  brand: optionName.optional(),
  productCode: optionName.optional()
}).refine(row => !row.productCode || !!row.brand, "Enter the Brand when specifying a Product Code.")
  .refine(row => !row.source || (!row.brand && !row.productCode && materialColumnFields.some(field => `technical.${field.key}` === row.specification)),
    "Use a supported unscoped technical field for a material column.");

function distinctSpecificationRows(rows: readonly { row: number; specificationRows?: readonly { row: number; specification: string; source?: "material_column" }[] }[]) {
  const entries = rows.flatMap(row => (row.specificationRows ?? []).map(entry => ({ parent: row.row, ...entry })));
  if (entries.length > maximumSpecificationRows || entries.some(entry => entry.source && entry.row !== entry.parent)) return false;
  const keys = entries.map(entry => entry.source ? `column:${entry.row}:${entry.specification}` : `child:${entry.row}`);
  return new Set(keys).size === keys.length;
}

const rowSchema = z.object({
  row: z.number().int().min(headerRow + 1).max(headerRow + maximumRows),
  operation: z.enum(["add", "update"]),
  id: stableId.optional(),
  specificationRows: z.array(specificationRowSchema).max(maximumSpecificationRows).optional(),
  values: z.strictObject({
    ...workbookValueFields,
    packQuantityAmount: knowledgeMaterialSchema.shape.packQuantity.unwrap().shape.quantity.optional(),
    brandName: optionName.optional(), materialTypeName: optionName.optional(), specificationByLabel: specificationByLabel.optional(),
    materialName: optionName.optional(), materialCategoryName: optionName.optional(),
    materialUnitName: optionName.optional(), packUnitName: optionName.optional(),
    beforeDeliveryResponsibleRoles: verificationRoles.optional(), afterDeliveryResponsibleRoles: verificationRoles.optional(),
    details: workbookDetailsSchema.optional(), brandProducts: brandProductsSchema.optional()
  }).refine(values => values.packQuantityAmount === undefined || values.packQuantity === undefined, {
    path: ["packQuantityAmount"], message: "Use either Pack Quantity or legacy packQuantity, not both."
  })
}).strict();

export const materialWorkbookCommandSchema = z.object({
  revisionId: stableId,
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  rows: z.array(rowSchema).min(1).max(maximumRows).refine(distinctSpecificationRows, "Use each Material Specifications row once.")
}).strict();
const applyFields = {
  previewToken: z.string().regex(/^\d{13}\.[a-f0-9]{64}$/u),
  idempotencyKey: stableId
};
export const materialWorkbookApplySchema = materialWorkbookCommandSchema.extend(applyFields);

const name = z.string().trim().max(AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
const catalogueRowSchema = rowSchema.extend({
  mainBasket: name.min(1),
  subBasket: name,
  mainLine: name.min(1),
  revisionId: materialWorkbookCommandSchema.shape.revisionId.optional(),
  expectedVersion: materialWorkbookCommandSchema.shape.expectedVersion.optional()
});
export const materialCatalogueCommandSchema = z.strictObject({
  rows: z.array(catalogueRowSchema).min(1).max(maximumRows).refine(distinctSpecificationRows, "Use each Material Specifications row once.")
});
export const materialCatalogueApplySchema = materialCatalogueCommandSchema.extend(applyFields);

type CatalogueCommand = z.infer<typeof materialCatalogueCommandSchema>;
type CatalogueRow = CatalogueCommand["rows"][number];

type Command = z.infer<typeof materialWorkbookCommandSchema>;
type Change = Exclude<z.infer<typeof knowledgeMaterialItemChangeSchema>, { operation: "remove" }>;
type PreviewIssue = {
  row: number | null;
  column?: string;
  message: string;
  sheet?: typeof specificationSheet | "Material Configuration";
  materialRow?: number;
};
type PlannedRow = {
  row: number;
  operation: "add" | "update" | "ignore";
  id?: string;
  description?: string;
  brandName?: string;
};

const pathKey = (mainBasket: string, subBasket: string, mainLine: string) =>
  JSON.stringify([mainBasket, subBasket, mainLine].map(normalizeKnowledgeIdentity));

async function catalogueLines(rows?: readonly CatalogueRow[], session?: ClientSession) {
  const baskets = await AiEstimatorKnowledgeBasketModel.find({
    status: "active",
    ...(rows && { nameNormalized: { $in: rows.map(row => normalizeKnowledgeIdentity(row.mainBasket)) } })
  }, "_id name", { session }).sort({ displayOrder: 1, _id: 1 }).lean().exec();
  const lines = await AiEstimatorKnowledgeMainLineModel.find({
    basketId: { $in: baskets.map(basket => basket._id) },
    status: { $ne: "archived" },
    ...(rows && { nameNormalized: { $in: rows.map(row => normalizeKnowledgeIdentity(row.mainLine)) } })
  }, "_id name basketId subBasketId draftRevisionId activeRevisionId version", { session })
    .sort({ displayOrder: 1, _id: 1 }).lean().exec();
  const subs = await AiEstimatorKnowledgeSubBasketModel.find({
    _id: { $in: lines.flatMap(line => line.subBasketId ? [line.subBasketId] : []) }
  }, "_id name basketId", { session }).lean().exec();
  const basketById = new Map(baskets.map(basket => [basket._id, basket]));
  const subById = new Map(subs.map(sub => [sub._id, sub]));
  return lines.flatMap(line => {
    const basket = basketById.get(line.basketId);
    const sub = subById.get(line.subBasketId);
    if (!basket || (line.subBasketId && sub?.basketId !== line.basketId)) return [];
    return [{
      mainBasketId: String(basket._id), subBasketId: sub ? String(sub._id) : undefined,
      mainBasket: basket.name as string, subBasket: (sub?.name ?? "") as string, mainLine: line.name as string,
      mainLineId: String(line._id), revisionId: (line.draftRevisionId ?? line.activeRevisionId) as string | null,
      expectedVersion: line.version as number
    }];
  }).sort((a, b) => a.mainBasket.localeCompare(b.mainBasket) ||
    a.subBasket.localeCompare(b.subBasket) || a.mainLine.localeCompare(b.mainLine));
}

type SavedItems = Awaited<ReturnType<typeof catalogueSnapshot>>["items"];

const commercialPermission = "procurement.material_configuration.vendor_prices.manage" as const;

async function exportLabels(items: readonly SavedItems[number][], includeCommercial: boolean) {
  const options = await workbookOptions([...new Set(items.flatMap(item => [
    item.brandId, item.materialTypeId, item.details?.categoryId
  ].filter((id): id is string => Boolean(id))))], []);
  const definitions = await workbookSpecificationLabels([...new Set(items.flatMap(item =>
    item.specification ? [item.specification.definitionId] : []))]);
  const activeDefinitions = new Map<string, string | null>();
  for (const item of items) {
    if (item.specification || !item.materialTypeId) continue;
    const key = JSON.stringify([item.materialTypeId, item.details?.categoryId]);
    if (activeDefinitions.has(key)) continue;
    const definition = await resolveActiveMaterialDefinition(item.materialTypeId, item.details?.categoryId);
    activeDefinitions.set(key, definition ? String(definition._id) : null);
    if (!definition) continue;
    definitions.set(String(definition._id), { fields: definition.fields as MaterialSpecificationField[], revisionNumber: definition.revisionNumber });
  }
  const references = await workbookReferenceLabels(items);
  return { options, definitions, activeDefinitions, references, includeCommercial };
}

function exportDefinitionId(item: SavedItems[number], labels: Awaited<ReturnType<typeof exportLabels>>) {
  return item.specification?.definitionId ?? labels.activeDefinitions.get(JSON.stringify([item.materialTypeId, item.details?.categoryId])) ?? undefined;
}

async function exportItems(items: SavedItems, mainLineId: string, labels: Awaited<ReturnType<typeof exportLabels>>, archived = false) {
  const brandNames = new Map(labels.options.filter(option => option.kind === "brand").map(option => [option.id, option.name]));
  const typeNames = new Map(labels.options.filter(option => option.kind === "material_type").map(option => [option.id, option.name]));
  const categories = new Map(labels.options.filter(option => option.kind === "material_category").map(option => [option.id, option.name]));
  if (!archived && items.some(item => item.brandId && !brandNames.has(item.brandId))) {
    for (const option of await workbookWorkBrands(mainLineId)) brandNames.set(option.id, option.name);
  }
  const attachmentIds = items.flatMap(item => [...Object.values(item.specification?.values ?? {}).filter((value): value is string => typeof value === "string"), ...(item.details?.product?.datasheetId ? [item.details.product.datasheetId] : [])]);
  const attachments = attachmentIds.length ? await MaterialConfigurationAttachmentModel.find({
    mainLineId, _id: { $in: attachmentIds }
  }, "_id filename").lean().exec() : [];
  const filenames = new Map(attachments.map(attachment => [String(attachment._id), attachment.filename as string]));
  return items.map(saved => {
    const brandName = saved.brandId ? brandNames.get(saved.brandId) : undefined;
    const definitionId = exportDefinitionId(saved, labels);
    const definition = definitionId ? labels.definitions.get(definitionId) : undefined;
    const fields = definition?.fields;
    const brandSpecification = saved.specification && fields && brandName
      ? specificationLabels(saved.specification, fields, "brand") : undefined;
    const product = saved.details?.product;
    const brandProducts = brandName && (product || (brandSpecification && Object.keys(brandSpecification).length > 0))
      ? { [brandName]: { product, specificationByLabel: brandSpecification } } : undefined;
    return {
      id: saved.id,
      ...Object.fromEntries(workbookFields.map(field => [field, saved[field]])),
      ...exportWorkbookDetails(saved, labels.references, categories, labels.includeCommercial),
      beforeDeliveryResponsibleRoles: saved.beforeDeliveryResponsibleRoles,
      afterDeliveryResponsibleRoles: saved.afterDeliveryResponsibleRoles,
      brandName, brandProducts,
      specifications: [...exportMaterialTechnical(saved.details, brandName), ...(definitionId && definition ? workbookSpecificationData(saved.specification ?? { definitionId, values: {} }, definition, brandName, saved.details?.product?.code) : [])]
          .map(entry => ({ ...entry, ...(typeof entry.value === "string" && filenames.has(entry.value) && {
            attachmentFilename: filenames.get(entry.value)
          }) })),
      materialTypeName: saved.materialTypeId ? typeNames.get(saved.materialTypeId) : undefined,
      specificationByLabel: saved.specification && fields
        ? specificationLabels(saved.specification, fields, brandName ? "material" : undefined)
        : undefined
    };
  });
}

function exportSpecificationReferences(items: readonly SavedItems[number][], labels: Awaited<ReturnType<typeof exportLabels>>) {
  const names = new Map(labels.options.map(option => [option.id, option.name]));
  const seen = new Set<string>();
  return items.flatMap(item => {
    const definitionId = exportDefinitionId(item, labels);
    const type = item.materialTypeId && names.get(item.materialTypeId);
    if (!type) return [];
    const scope = JSON.stringify([item.materialTypeId, item.details?.categoryId, definitionId]);
    if (seen.has(scope)) return [];
    seen.add(scope);
    const category = item.details?.categoryId ? names.get(item.details.categoryId) : undefined;
    const definition = definitionId ? labels.definitions.get(definitionId) : undefined;
    return [...materialTechnicalReferences(type, category), ...(definition ? workbookSpecificationReferences(type, category, definition) : [])];
  });
}

async function exportTemplateTypes(items: SavedItems, labels: Awaited<ReturnType<typeof exportLabels>>) {
  const options = new Map(labels.options.map(option => [option.id, option]));
  const parentIds = [...new Set(labels.options.flatMap(option =>
    option.kind === "material_type" && option.categoryId && !options.has(option.categoryId) ? [option.categoryId] : []
  ))];
  for (const category of await workbookOptions(parentIds, [])) options.set(category.id, category);

  const templateTypes = [];
  const seen = new Set<string>();
  for (const item of items) {
    const type = item.materialTypeId ? options.get(item.materialTypeId) : undefined;
    if (type?.kind !== "material_type" || type.active === false) continue;
    // Legacy rows can lack a category. New workbook rows use the type's current parent.
    const categoryId = type.categoryId ?? item.details?.categoryId;
    const category = categoryId ? options.get(categoryId) : undefined;
    if (categoryId && (category?.kind !== "material_category" || category.active === false)) continue;
    const scope = JSON.stringify([type.id, categoryId]);
    if (seen.has(scope)) continue;
    seen.add(scope);

    const cachedId = labels.activeDefinitions.get(scope);
    const active = cachedId === undefined ? await resolveActiveMaterialDefinition(type.id, categoryId) : undefined;
    const definition = active ? { fields: active.fields as MaterialSpecificationField[], revisionNumber: active.revisionNumber }
      : cachedId ? labels.definitions.get(cachedId) : undefined;
    templateTypes.push({
      materialTypeId: type.id, materialType: type.name,
      ...(category && { materialCategoryId: category.id, materialCategory: category.name }),
      specificationReferences: definition ? workbookSpecificationReferences(type.name, category?.name, definition, "template") : []
    });
  }
  return templateTypes;
}

const resolvesReferences = (command: Command) => command.rows.some(({ values, specificationRows }) =>
  specificationRows?.length || values.brandName !== undefined || values.materialTypeName !== undefined || values.specificationByLabel !== undefined ||
  values.materialName !== undefined || values.materialCategoryName !== undefined ||
  values.materialUnitName !== undefined || values.packUnitName !== undefined || values.packQuantityAmount !== undefined ||
  values.brandProducts !== undefined || values.details !== undefined ||
  values.beforeDeliveryResponsibleRoles !== undefined || values.afterDeliveryResponsibleRoles !== undefined);

const linePreviewDigest = (command: Command, changes: readonly Change[], masters: readonly WorkbookMaster[]) =>
  createKnowledgeContentDigest(resolvesReferences(command) ? [command, changes, masters] : command);

type CatalogueLine = Awaited<ReturnType<typeof catalogueLines>>[number];
async function catalogueSnapshot(line: CatalogueLine, session?: ClientSession) {
  const revision = line.revisionId && await AiEstimatorKnowledgeRevisionModel.findOne({
    _id: line.revisionId, mainLineId: line.mainLineId
  }, "material materialItems", { session }).lean().exec();
  if (!revision || !line.revisionId) throw new ApiError(409, "MATERIAL_WORKBOOK_NO_REVISION", "Create a Main Line revision first.");
  return {
    revisionId: line.revisionId,
    expectedVersion: line.expectedVersion,
    archived: false,
    items: normalizedMaterialItems(revision.material, revision.materialItems)
  };
}

export function createMaterialConfigurationWorkbookService(
  item: AiEstimatorKnowledgeItemService,
  signingSecret: string,
  now: () => Date = () => new Date()
) {
  function signPreview(actor: PublicUser, mainLineId: string, digest: string, expires: number): string {
    const signature = createHmac("sha256", signingSecret)
      .update(JSON.stringify(["material-workbook-v1", actor.id, mainLineId, digest, expires]))
      .digest("hex");
    return `${expires}.${signature}`;
  }

  function requireWorkbookPermission(actor: PublicUser, permission: PermissionCode) {
    if (!hasPermission(actor.role, permission)) {
      throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
    }
  }

  async function current(actor: PublicUser, mainLineId: string) {
    const detail = await item.getItem(actor, mainLineId, true);
    const revision = detail.draftRevision ?? detail.activeRevision;
    if (!revision) throw new ApiError(409, "MATERIAL_WORKBOOK_NO_REVISION", "Create a Main Line revision first.");
    return {
      revisionId: revision.id,
      expectedVersion: detail.version,
      archived: detail.status === "archived",
      items: normalizedMaterialItems(revision.material, revision.materialItems)
    };
  }

  async function plan(actor: PublicUser, mainLineId: string, command: Command, suppliedSnapshot?: Awaited<ReturnType<typeof current>>, session?: ClientSession) {
    const snapshot = suppliedSnapshot ?? await current(actor, mainLineId);
    if (snapshot.archived || snapshot.revisionId !== command.revisionId || snapshot.expectedVersion !== command.expectedVersion) {
      throw new ApiError(409, "MATERIAL_WORKBOOK_STALE", "Refresh the Main Line and download a new workbook.");
    }

    const issues: PreviewIssue[] = [];
    const rows: PlannedRow[] = [];
    const changes: Change[] = [];
    const rowByItemId = new Map<string, number>();
    const childRowsByItemId = new Map<string, Map<string, number>>();
    const seenRows = new Set<number>();
    const existing = new Map(snapshot.items.map(saved => [saved.id, saved]));
    const names = command.rows.flatMap(({ values, specificationRows }) => [
      values.brandName, values.materialTypeName, values.materialCategoryName, ...Object.keys(values.brandProducts ?? {}),
      ...(specificationRows ?? []).map(child => child.brand)
    ].filter((label): label is string => label !== undefined));
    const typeIds = [...snapshot.items.flatMap(saved => [saved.materialTypeId, saved.details?.categoryId].filter((id): id is string => !!id)),
      ...command.rows.flatMap(({ values }) => typeof values.materialTypeId === "string" ? [values.materialTypeId] : [])];
    const options = await workbookOptions(typeIds, names, session);
    if (command.rows.some(({ values, specificationRows }) => values.brandName !== undefined || values.brandProducts !== undefined ||
      specificationRows?.some(child => child.brand))) {
      options.push(...await workbookWorkBrands(mainLineId, session));
    }
    const references = await loadWorkbookReferences(command.rows.map(row => row.values), options, session,
      snapshot.items.flatMap(row => row.details?.materialUnitId ? [row.details.materialUnitId] : []));
    const proposed = await planWorkbookMasters(actor, command.rows, snapshot.items, options, references, session);
    issues.push(...proposed.issues);

    function writableValues(saved?: KnowledgeMaterialItem): Omit<KnowledgeMaterialItem, "id" | "pricePaise" | "consumption" | "materialGroupId"> {
      if (!saved) return {};
      const { id: _id, pricePaise: _price, consumption: _consumption, materialGroupId: _group, ...fields } = saved;
      return fields;
    }

    function makeId(row: number, brandId?: string) {
      const identity = [mainLineId, command.revisionId, command.expectedVersion, row];
      return "mw-" + createKnowledgeContentDigest(brandId ? [...identity, brandId] : identity).slice(0, 32);
    }

    async function planChange(
      row: Command["rows"][number], id: string, brandId: string | undefined, saved?: KnowledgeMaterialItem,
      parent?: { id: string; saved?: KnowledgeMaterialItem },
      perBrand?: NonNullable<Command["rows"][number]["values"]["brandProducts"]>[string],
      brandChildren: readonly z.infer<typeof specificationRowSchema>[] = []
    ) {
      const addIssue = (column: string, message: string) => issues.push({ row: row.row, column, message });
      if (rowByItemId.has(id)) {
        addIssue("id", "Update each material item only once per workbook.");
        return;
      }
      rowByItemId.set(id, row.row);
      if (row.values.specification === null) {
        addIssue("Specification", "A specification must retain its definition. Update its values instead.");
        return;
      }
      const previous = writableValues(saved);
      const inherited = !saved && parent?.saved ? writableValues(parent.saved) : undefined;
      const value: Record<string, unknown> = { ...(inherited ?? previous) };
      if (inherited) {
        const { commercial: _commercial, product: _product, ...details } = inherited.details ?? {};
        value.details = details;
        delete value.specification;
      }
      for (const field of workbookFields) {
        const incoming = row.values[field];
        if (incoming === null) delete value[field];
        else if (incoming !== undefined) value[field] = incoming;
      }
      if (brandId !== undefined) value.brandId = brandId;
      const brandLabel = options.find(option => option.id === value.brandId && option.kind === "brand")?.name ?? row.values.brandName;
      if (proposed.issues.some(issue => issue.row === row.row && ["Material Category", "Material Type"].includes(issue.column))) return;
      if (row.values.materialTypeName) {
        const prior = saved ?? parent?.saved;
        const resolved = matchWorkbookOption(options, "material_type", row.values.materialTypeName, prior?.materialTypeId,
          workbookTypeCategory(options, row.values.materialCategoryName, prior), prior?.details?.categoryId);
        if (!resolved || row.values.materialTypeId !== undefined) {
          addIssue("Material Type", "Use a unique configured material type name.");
          return;
        }
        value.materialTypeId = resolved;
      }
      const materialTypeId = typeof value.materialTypeId === "string" ? value.materialTypeId : undefined;
      const resolved = resolveWorkbookDetails({
        ...row.values, details: perBrand?.product
          ? { ...row.values.details, product: { ...row.values.details?.product, ...perBrand.product } }
          : row.values.details
      }, references, materialTypeId, inherited ? value.details as KnowledgeMaterialItem["details"] : saved?.details, !saved);
      if (resolved.issues.length) {
        for (const issue of resolved.issues) addIssue(issue.column, issue.message);
        return;
      }
      if (resolved.details) value.details = resolved.details;
      if (row.values.packQuantityAmount !== undefined) {
        const quantity = row.values.packQuantityAmount;
        const selectedUnit = references.units.find(unit => unit.id === resolved.details?.materialUnitId);
        if (selectedUnit) {
          const knownNames = [selectedUnit.name, ...(selectedUnit.aliases ?? [])].map(normalizeKnowledgeIdentity);
          const retainedUnit = [saved?.consumption?.materialUnit, saved?.packQuantity?.unit]
            .find(unit => unit && knownNames.includes(normalizeKnowledgeIdentity(unit)));
          value.packQuantity = { quantity, unit: retainedUnit ?? selectedUnit.name };
        } else if (!resolved.details?.materialUnitId && !row.values.materialUnitName && saved?.packQuantity &&
          knowledgeMaterialSchema.shape.packQuantity.unwrap().shape.quantity.parse(saved.packQuantity.quantity) === quantity) {
          // Older saved rows can roundtrip unchanged without inventing a Material Unit reference.
          value.packQuantity = saved.packQuantity;
        } else {
          addIssue("Pack Quantity", "Select a Material Unit before entering or changing Pack Quantity.");
          return;
        }
      }
      for (const [flag, rolesField, column] of [
        ["verificationBeforeDelivery", "beforeDeliveryResponsibleRoles", "Before Delivery Responsible Roles"],
        ["verificationAfterDelivery", "afterDeliveryResponsibleRoles", "After Delivery Responsible Roles"]
      ] as const) {
        const supplied = row.values[rolesField];
        if (value[flag] === true) {
          if (supplied) value[rolesField] = supplied;
          if ((!saved || saved[flag] !== true || supplied !== undefined) &&
            !(Array.isArray(value[rolesField]) && value[rolesField].length)) {
            addIssue(column, "Choose at least one responsible role when this verification is enabled.");
          }
        } else if (!saved || row.values[flag] !== undefined || supplied !== undefined) {
          delete value[rolesField];
        }
      }
      if (issues.some(issue => (issue.materialRow ?? issue.row) === row.row)) return;

      const materialChildren = (row.specificationRows ?? []).filter(child => child.brand === undefined);
      const allChildren = [...materialChildren, ...brandChildren];
      const childRows = allChildren.filter(child => !isMaterialTechnicalKey(child.specification));
      const wrongProduct = brandChildren.find(child => child.productCode &&
        (!resolved.details?.product?.code || normalizeKnowledgeIdentity(child.productCode) !== normalizeKnowledgeIdentity(resolved.details.product.code)));
      if (wrongProduct) {
        issues.push({ sheet: specificationSheet, row: wrongProduct.row, materialRow: row.row, column: "Product Code",
          message: "Use the Product Code configured for this material and Brand." });
        return;
      }
      const fixedRows = allChildren.filter(child => isMaterialTechnicalKey(child.specification));
      if (fixedRows.length) {
        const fixed = await resolveMaterialTechnical(fixedRows, resolved.details, mainLineId, session);
        for (const issue of fixed.issues) {
          const field = issue.source === "material_column"
            ? materialColumnFields.find(field => `technical.${field.key}` === issue.specification) : undefined;
          issues.push({ message: issue.message, sheet: field ? "Material Configuration" : specificationSheet,
            materialRow: row.row, row: field ? row.row : issue.row ?? row.row,
            column: field ? issue.column === "Unit" && field.unitLabel ? field.unitLabel : field.label : issue.column });
        }
        if (fixed.issues.length) return;
        value.details = fixed.details;
      }
      const labels = row.values.specificationByLabel;
      const brandLabels = perBrand?.specificationByLabel;
      const explicit = labels !== undefined || brandLabels !== undefined || childRows.length > 0 || row.values.specification !== undefined;
      const scopeChanged = materialTypeId !== saved?.materialTypeId || resolved.details?.categoryId !== saved?.details?.categoryId;
      if (explicit || ((row.values.materialTypeName !== undefined || resolved.details?.categoryId !== undefined) &&
          scopeChanged && row.values.specification === undefined)) {
        const technical = knowledgeMaterialSchema.shape.specification.safeParse(row.values.specification);
        if (explicit && !technical.success) {
          addIssue("Specification", "Use a supported Technical Specification JSON format.");
          return;
        }
        const result = await resolveWorkbookSpecification(labels ?? {}, materialTypeId,
          scopeChanged ? undefined : saved?.specification, session, resolved.details?.categoryId, brandLabels,
          childRows, technical.data, mainLineId);
        if (explicit && "message" in result) {
          if (result.row !== undefined) {
            issues.push({ sheet: specificationSheet, row: result.row, materialRow: row.row,
              column: result.column ?? "Specification", message: result.message });
          } else addIssue("Specification", result.message);
          return;
        }
        if ("specification" in result) {
          value.specification = result.specification;
          if (result.sourceRows.size) childRowsByItemId.set(id, result.sourceRows);
        } else delete value.specification;
      }
      if (saved && createKnowledgeContentDigest(previous) === createKnowledgeContentDigest(value)) {
        rows.push({ row: row.row, operation: "ignore", id, description: saved.description, brandName: brandLabel });
        return;
      }
      const operation = saved ? "update" : "add";
      const parsed = knowledgeMaterialItemChangeSchema.safeParse({
        id, operation, value, ...(parent && !saved && { variantOfId: parent.id })
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          addIssue(issue.path.slice(1).join(".") || "Material", issue.message);
        }
        return;
      }
      if (parsed.data.operation === "remove") throw new Error("Unexpected workbook material removal.");
      changes.push(parsed.data);
      rows.push({ row: row.row, operation, id, description: parsed.data.value.description, brandName: brandLabel });
    }

    for (const row of command.rows) {
      if (issues.some(issue => issue.row === row.row)) continue;
      if (seenRows.has(row.row)) {
        issues.push({ row: row.row, message: "Workbook row numbers must be unique." });
        continue;
      }
      seenRows.add(row.row);
      const anchorId = row.id ?? makeId(row.row);
      const anchor = existing.get(anchorId);
      if (row.operation === "update" && (!row.id || !anchor) || row.operation === "add" && (row.id || anchor)) {
        issues.push({ row: row.row, column: "id", message: row.operation === "update"
          ? "Use an existing material item ID from this revision." : "Leave the material item ID empty for a new item." });
        continue;
      }
      const matchingGroup = anchor?.materialGroupId
        ? snapshot.items.filter(item => item.materialGroupId === anchor.materialGroupId && item.materialTypeId === anchor.materialTypeId)
        : anchor ? [anchor] : [];
      const products = new Map<string, NonNullable<typeof row.values.brandProducts>[string]>();
      for (const [brandName, details] of Object.entries(row.values.brandProducts ?? {})) {
        const savedVariant = matchingGroup.find(variant => options.some(option =>
          option.id === variant.brandId && option.kind === "brand" && normalizeKnowledgeIdentity(option.name) === normalizeKnowledgeIdentity(brandName)));
        const brandId = matchWorkbookOption(options, "brand", brandName, savedVariant?.brandId);
        if (!brandId || products.has(brandId)) {
          issues.push({ row: row.row, column: "Brand Products", message: "Use each uniquely configured brand name once." });
          break;
        }
        products.set(brandId, details);
      }
      const childrenByBrand = new Map<string, z.infer<typeof specificationRowSchema>[]>();
      for (const child of row.specificationRows ?? []) {
        if (!child.brand) continue;
        const brandName = child.brand;
        const savedVariant = matchingGroup.find(variant => options.some(option => option.id === variant.brandId &&
          option.kind === "brand" && normalizeKnowledgeIdentity(option.name) === normalizeKnowledgeIdentity(brandName)));
        const brandId = matchWorkbookOption(options, "brand", brandName, savedVariant?.brandId);
        if (!brandId) {
          issues.push({ sheet: specificationSheet, row: child.row, materialRow: row.row, column: "Brand",
            message: "Use a unique configured Brand." });
          continue;
        }
        const group = childrenByBrand.get(brandId);
        if (group) group.push(child);
        else childrenByBrand.set(brandId, [child]);
        if (!products.has(brandId) && brandId !== anchor?.brandId) products.set(brandId, {});
      }
      if (issues.some(issue => (issue.materialRow ?? issue.row) === row.row)) continue;
      let baseBrandId = anchor?.brandId;
      if (row.values.brandName) {
        baseBrandId = matchWorkbookOption(options, "brand", row.values.brandName, anchor?.brandId);
        if (!baseBrandId || row.values.brandId !== undefined) {
          issues.push({ row: row.row, column: "Brand", message: "Use a unique configured brand name." });
          continue;
        }
      }
      if (products.size && row.values.brandId !== undefined) {
        issues.push({ row: row.row, column: "Brand", message: "Use configured brand names with Brand Products." });
        continue;
      }
      if (products.size && anchor && baseBrandId !== anchor.brandId) {
        issues.push({ row: row.row, column: "Brand", message: "Keep the original brand when updating a group of variants." });
        continue;
      }
      if (anchor && [...products.keys()].some(brandId => brandId !== anchor.brandId)) {
        const requestedType = row.values.materialTypeName
          ? matchWorkbookOption(options, "material_type", row.values.materialTypeName, anchor.materialTypeId,
            workbookTypeCategory(options, row.values.materialCategoryName, anchor), anchor.details?.categoryId)
          : row.values.materialTypeId;
        if (requestedType !== undefined && requestedType !== anchor.materialTypeId) {
          issues.push({ row: row.row, column: "Material Type", message: "Keep the original material type when updating a group of variants." });
          continue;
        }
      }
      baseBrandId ??= typeof row.values.brandId === "string" ? row.values.brandId : products.keys().next().value;
      await planChange(row, anchorId, row.values.brandId === undefined || products.size ? baseBrandId : undefined,
        anchor, undefined, baseBrandId ? products.get(baseBrandId) : undefined,
        baseBrandId ? childrenByBrand.get(baseBrandId) : undefined);
      if (issues.some(issue => (issue.materialRow ?? issue.row) === row.row)) continue;
      for (const [brandId, detail] of products) {
        if (brandId === baseBrandId) continue;
        const candidates = matchingGroup.filter(variant => variant.brandId === brandId);
        if (candidates.length > 1) {
          issues.push({ row: row.row, column: "Brand Products", message: "More than one saved variant uses this brand. Update each exported row directly." });
          continue;
        }
        const candidate = candidates[0];
        await planChange(row, candidate?.id ?? makeId(row.row, brandId), brandId, candidate,
          { id: anchorId, saved: anchor }, detail, childrenByBrand.get(brandId));
      }
      if (rows.length > maximumRows) {
        issues.push({ row: row.row, column: "Brand Products", message: `Use at most ${maximumRows} expanded material rows per import.` });
        break;
      }
    }
    return { changes, rows, issues, rowByItemId, childRowsByItemId, masters: usedWorkbookMasters(proposed.masters, changes) };
  }

  async function validatePlan(actor: PublicUser, mainLineId: string, command: Command, planned: Awaited<ReturnType<typeof plan>>) {
    const { changes, issues, rowByItemId, childRowsByItemId } = planned;
    if (!changes.length || issues.length) return;
    try {
      await item.validateMaterialConfigurationBatch(actor, mainLineId, command.revisionId, {
        expectedVersion: command.expectedVersion, itemChanges: changes
      }, planned.masters);
    } catch (error) {
      if (!(error instanceof ApiError) || (
        ![400, 404, 409, 422].includes(error.status) && error.code !== "MATERIAL_REFERENCE_PRICING_FORBIDDEN"
      )) throw error;
      const fields = Object.entries(error.fields ?? {});
      const ids = [...rowByItemId.keys()].sort((left, right) => right.length - left.length);
      for (const [path, message] of fields) {
        const itemId = ids.find(id => path.startsWith(`items.${id}.`));
        const field = itemId ? path.slice(`items.${itemId}.`.length) : path;
        const materialRow = itemId ? rowByItemId.get(itemId) : undefined;
        const scalarQuantity = command.rows.find(row => row.row === materialRow)?.values.packQuantityAmount !== undefined;
        const column = scalarQuantity && (field === "packQuantity" || field.startsWith("packQuantity.")) ? "Pack Quantity"
          : field.startsWith("details.commercial.") ? "Commercial Details" : field;
        const specificationId = field.startsWith("specification.values.") ? field.slice("specification.values.".length) : undefined;
        const childRow = itemId && specificationId ? childRowsByItemId.get(itemId)?.get(specificationId) : undefined;
        if (childRow !== undefined) issues.push({ sheet: specificationSheet, row: childRow, materialRow, column: "Value", message });
        else issues.push({ row: materialRow ?? null, column, message });
      }
      if (!fields.length) issues.push({ row: null, message: error.message });
    }
  }

  async function planCatalogue(actor: PublicUser, command: CatalogueCommand, session?: ClientSession) {
    const targets = new Map<string, CatalogueLine[]>();
    for (const line of await catalogueLines(command.rows, session)) {
      const key = pathKey(line.mainBasket, line.subBasket, line.mainLine);
      targets.set(key, [...(targets.get(key) ?? []), line]);
    }

    const issues: PreviewIssue[] = [];
    const seen = new Set<number>();
    const groups = new Map<CatalogueLine, Command["rows"]>();
    for (const { mainBasket, subBasket, mainLine, revisionId, expectedVersion, ...row } of command.rows) {
      if (seen.has(row.row)) {
        issues.push({ row: row.row, message: "Workbook row numbers must be unique." });
        continue;
      }
      seen.add(row.row);
      const matches = targets.get(pathKey(mainBasket, subBasket, mainLine));
      if (!matches || matches.length !== 1) {
        issues.push({ row: row.row, column: "Main Line", message: matches?.length
          ? "This basket path matches more than one Main Line."
          : "No available Main Line matches this Main Basket, Sub Basket and Main Line." });
        continue;
      }
      const line = matches[0]!;
      if (!line.revisionId) {
        issues.push({ row: row.row, column: "Main Line", message: "Create a Main Line revision before importing materials." });
        continue;
      }
      if ((row.operation === "update" || revisionId !== undefined || expectedVersion !== undefined) &&
        (revisionId !== line.revisionId || expectedVersion !== line.expectedVersion)) {
        issues.push({ row: row.row, column: "Revision ID", message: "The exported revision or version does not match this Main Line. Export the current list again." });
        continue;
      }
      const group = groups.get(line);
      if (group) group.push(row);
      else groups.set(line, [row]);
    }

    const batches = [];
    const masterMap = new Map<string, WorkbookMaster>();
    const rows: PlannedRow[] = [];
    for (const [line, groupRows] of groups) {
      const snapshot = await catalogueSnapshot(line, session);
      const group = { revisionId: snapshot.revisionId, expectedVersion: snapshot.expectedVersion, rows: groupRows };
      const planned = await plan(actor, line.mainLineId, group, snapshot, session);
      if (!session) await validatePlan(actor, line.mainLineId, group, planned);
      issues.push(...planned.issues.map(issue => ({ ...issue, row: issue.row ?? groupRows[0]!.row })));
      rows.push(...planned.rows);
      if (rows.length > maximumRows) {
        issues.push({ row: groupRows[0]!.row, column: "Brand Products", message: "Use at most 100 expanded material rows per import." });
        break;
      }
      for (const master of planned.masters) {
        const previous = masterMap.get(master.id);
        if (previous && (previous.categoryId !== master.categoryId || previous.materialTypeId !== master.materialTypeId)) {
          issues.push({ row: groupRows[0]!.row, column: "Material Type", message: "The same new master cannot have different parents." });
        } else if (previous?.purposes && master.purposes) {
          previous.purposes = [...new Set([...previous.purposes, ...master.purposes])].sort();
        } else masterMap.set(master.id, { ...master });
      }
      batches.push({ mainLineId: line.mainLineId, revisionId: group.revisionId, expectedVersion: group.expectedVersion, changes: planned.changes });
    }
    return { batches, masters: [...masterMap.values()], issues, rows: rows.sort((a, b) => a.row - b.row) };
  }

  const catalogueScope = "material-catalogue";
  const catalogueDigest = (command: CatalogueCommand, batches: Awaited<ReturnType<typeof planCatalogue>>["batches"], masters: readonly WorkbookMaster[]) =>
    createKnowledgeContentDigest([command, batches, masters]);

  return {
    async exportCatalogue(actor: PublicUser) {
      requireWorkbookPermission(actor, "procurement.material_configuration.read");
      await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
      const targets = await catalogueLines();
      const revisions = await AiEstimatorKnowledgeRevisionModel.find({
        _id: { $in: targets.flatMap(line => line.revisionId ? [line.revisionId] : []) }
      }, "_id mainLineId material materialItems").lean().exec();
      const revisionsById = new Map(revisions.map(revision => [String(revision._id), revision]));
      const savedLines = targets.flatMap(({ mainLineId, revisionId, mainBasketId: _basketId, subBasketId: _subId, ...line }) => {
        const revision = revisionId && revisionsById.get(revisionId);
        if (!revisionId || !revision || revision.mainLineId !== mainLineId) return [];
        const items = normalizedMaterialItems(revision.material, revision.materialItems);
        return items.length ? [{ ...line, mainLineId, revisionId, items }] : [];
      });
      const labels = await exportLabels(savedLines.flatMap(line => line.items), hasPermission(actor.role, commercialPermission));
      const lines = [];
      for (const { items, mainLineId, ...line } of savedLines) {
        lines.push({ ...line, items: await exportItems(items, mainLineId, labels) });
      }
      const hierarchy = targets.flatMap(target => target.subBasketId && target.revisionId &&
        revisionsById.get(target.revisionId)?.mainLineId === target.mainLineId
        ? [{ ...target, subBasketId: target.subBasketId, revisionId: target.revisionId }] : []);
      return { lines, hierarchy, specificationReferences: exportSpecificationReferences(savedLines.flatMap(line => line.items), labels) };
    },
    async previewCatalogue(actor: PublicUser, command: CatalogueCommand) {
      requireWorkbookPermission(actor, "procurement.material_configuration.manage");
      await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
      const { batches, issues, rows, masters } = await planCatalogue(actor, command);
      return { issues, rows, newMasters: masters.map(workbookMasterDisclosure), previewToken: !issues.length && batches.some(batch => batch.changes.length)
        ? signPreview(actor, catalogueScope, catalogueDigest(command, batches, masters), now().valueOf() + previewLifetimeMs)
        : null };
    },
    async applyCatalogue(actor: PublicUser, input: z.infer<typeof materialCatalogueApplySchema>) {
      requireWorkbookPermission(actor, "procurement.material_configuration.manage");
      const { previewToken, idempotencyKey, ...command } = input;
      const requestDigest = createKnowledgeContentDigest(command);
      const receiptId = createKnowledgeContentDigest([catalogueScope, actor.id, idempotencyKey]);
      return mongoose.connection.transaction(async session => {
        await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
        const receipt = await MaterialWorkbookImportModel.findById(receiptId).session(session).lean().exec();
        if (receipt) {
          if (receipt.requestDigest !== requestDigest) {
            throw new ApiError(409, "MATERIAL_WORKBOOK_RETRY_MISMATCH", "This workbook action was already used for a different import.");
          }
          return { appliedCount: receipt.itemIds.length };
        }
        const { batches, issues, masters } = await planCatalogue(actor, command, session);
        const expires = Number(previewToken.split(".")[0]);
        const expected = signPreview(actor, catalogueScope, catalogueDigest(command, batches, masters), expires);
        const changed = batches.filter(batch => batch.changes.length);
        if (issues.length || !changed.length || expires <= now().valueOf() ||
          !timingSafeEqual(Buffer.from(previewToken), Buffer.from(expected))) {
          throw new ApiError(409, "MATERIAL_WORKBOOK_PREVIEW_REQUIRED", "The catalogue or workbook changed. Preview the current workbook again before applying.");
        }
        await item.createWorkbookMastersInSession(actor, masters, session);
        const receiptFields = { requestDigest, actorId: actor.id, appliedAt: now() };
        for (const { mainLineId, revisionId, expectedVersion, changes } of changed) {
          await item.saveMaterialConfigurationBatchInSession(actor, mainLineId, revisionId, {
            expectedVersion, itemChanges: changes
          }, session);
          await MaterialWorkbookImportModel.create([{
            ...receiptFields, _id: createKnowledgeContentDigest([receiptId, mainLineId]),
            mainLineId, sourceRevisionId: revisionId, itemIds: changes.map(change => change.id)
          }], { session });
        }
        const itemIds = changed.flatMap(batch => batch.changes.map(change => change.id));
        await MaterialWorkbookImportModel.create([{ ...receiptFields, _id: receiptId, itemIds }], { session });
        return { appliedCount: itemIds.length };
      });
    },
    async export(actor: PublicUser, mainLineId: string) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.export");
      const { revisionId, expectedVersion, items, archived } = await current(actor, mainLineId);
      const labels = await exportLabels(items, hasPermission(actor.role, commercialPermission));
      const [savedItems, templateTypes] = await Promise.all([
        exportItems(items, mainLineId, labels, archived), exportTemplateTypes(items, labels)
      ]);
      return { revisionId, expectedVersion, items: savedItems,
        specificationReferences: exportSpecificationReferences(items, labels), templateTypes };
    },
    async preview(actor: PublicUser, mainLineId: string, command: Command) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.preview");
      const planned = await plan(actor, mainLineId, command);
      await validatePlan(actor, mainLineId, command, planned);
      const { changes, rows, issues, masters } = planned;
      return { issues, rows, newMasters: masters.map(workbookMasterDisclosure), previewToken: !issues.length && changes.length
        ? signPreview(actor, mainLineId, linePreviewDigest(command, changes, masters), now().valueOf() + previewLifetimeMs) : null };
    },
    async apply(actor: PublicUser, mainLineId: string, input: z.infer<typeof materialWorkbookApplySchema>) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.apply");
      const { previewToken, idempotencyKey, ...command } = input;
      const requestDigest = createKnowledgeContentDigest(command);
      const receiptId = createKnowledgeContentDigest([actor.id, mainLineId, idempotencyKey]);
      return mongoose.connection.transaction(async session => {
        await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
        const receipt = await MaterialWorkbookImportModel.findById(receiptId).session(session).lean().exec();
        if (receipt) {
          if (receipt.requestDigest !== requestDigest) {
            throw new ApiError(409, "MATERIAL_WORKBOOK_RETRY_MISMATCH", "This workbook action was already used for a different import.");
          }
          return { appliedCount: receipt.itemIds.length };
        }
        const expires = Number(previewToken.split(".")[0]);
        const previewRequired = () => new ApiError(409, "MATERIAL_WORKBOOK_PREVIEW_REQUIRED", "Preview the current workbook again before applying.");
        const matches = (digest: string) => timingSafeEqual(
          Buffer.from(previewToken), Buffer.from(signPreview(actor, mainLineId, digest, expires)));
        const named = resolvesReferences(command);
        if (expires <= now().valueOf() || (!named && !matches(requestDigest))) throw previewRequired();
        const { changes, issues, masters } = await plan(actor, mainLineId, command, undefined, session);
        if (issues.length || !changes.length || (named && !matches(linePreviewDigest(command, changes, masters)))) throw previewRequired();
        await item.createWorkbookMastersInSession(actor, masters, session);
        await item.saveMaterialConfigurationBatchInSession(actor, mainLineId, command.revisionId, {
          expectedVersion: command.expectedVersion, itemChanges: changes
        }, session);
        await MaterialWorkbookImportModel.create([{
          _id: receiptId, mainLineId, sourceRevisionId: command.revisionId, requestDigest,
          actorId: actor.id, appliedAt: now(), itemIds: changes.map(change => change.id)
        }], { session });
        return { appliedCount: changes.length };
      });
    },
    async history(actor: PublicUser, mainLineId: string) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.preview");
      await item.getItem(actor, mainLineId, true);
      const rows = await MaterialWorkbookImportModel.find({ mainLineId })
        .sort({ appliedAt: -1, _id: 1 }).limit(50).lean().exec();
      return { items: rows.map(row => ({
        batchId: row._id,
        appliedCount: row.itemIds.length,
        appliedAt: row.appliedAt.toISOString()
      })) };
    }
  };
}

export type MaterialConfigurationWorkbookService = ReturnType<typeof createMaterialConfigurationWorkbookService>;
