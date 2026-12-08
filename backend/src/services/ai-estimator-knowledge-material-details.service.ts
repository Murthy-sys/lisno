import type { WorkbookMasterOverlay } from "./material-workbook-masters.js";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import type { KnowledgeMaterialItem, MaterialNameCreate, MaterialNameList, MaterialNameOption } from "../domain/ai-estimator-knowledge-material.js";
import { materialNameCreateSchema } from "../domain/ai-estimator-knowledge-material.js";
import { normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import { hasPermission } from "../domain/authorization.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { MaterialConfigurationAttachmentModel } from "../models/MaterialConfigurationAttachment.js";
import { aiEstimatorKnowledgeActorGuard, aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { validateMaterialCategoryTypePair } from "./material-master-options.service.js";

type Audit = Pick<AuditService, "appendInMongoTransaction">;
type Details = NonNullable<KnowledgeMaterialItem["details"]>;
type Commercial = NonNullable<Details["commercial"]>;
const protectedPricingFields = ["referencePricePaise", "priceBasis", "gstBps", "validFrom", "validTo"] as const;
const invalid = (path: string, message: string): never => {
  throw new ApiError(422, "INVALID_MATERIAL_DETAILS", message, { [path]: message });
};

function nameDto(row: { _id: unknown; name: string; categoryId: string; materialTypeId: string }): MaterialNameOption {
  return { id: String(row._id), name: row.name, categoryId: row.categoryId, materialTypeId: row.materialTypeId };
}

export async function listMaterialNames(actor: PublicUser, filters: MaterialNameList) {
  await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  const normalized = filters.search ? normalizeKnowledgeIdentity(filters.search) : "";
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const rows = await AiEstimatorKnowledgeMaterialNameModel.find({
    ...(filters.id ? { _id: filters.id } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.materialTypeId ? { materialTypeId: filters.materialTypeId } : {}),
    ...(escaped ? { normalizedName: { $regex: escaped } } : {})
  }).sort({ normalizedName: 1, _id: 1 }).limit(100).lean().exec();
  return { items: rows.map(nameDto) };
}

export async function createMaterialName(actor: PublicUser, input: MaterialNameCreate, audit: Audit, now: () => Date) {
  const parsed = materialNameCreateSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Choose a Material Name, category and type.",
    Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  const value = parsed.data;
  const identity = { categoryId: value.categoryId, materialTypeId: value.materialTypeId, normalizedName: normalizeKnowledgeIdentity(value.name) };
  try {
    return await mongoose.connection.transaction(async session => {
      const { id: actorId } = await aiEstimatorKnowledgeActorGuard.requireMutationActor(actor, session);
      await validateMaterialCategoryTypePair(value.materialTypeId, value.categoryId, undefined, session);
      const current = await AiEstimatorKnowledgeMaterialNameModel.findOne(identity).session(session).lean().exec();
      if (current) return nameDto(current);
      const [created] = await AiEstimatorKnowledgeMaterialNameModel.create([{
        _id: `material-name-${randomUUID()}`, ...identity, name: value.name, createdById: actorId
      }], { session });
      const result = nameDto(created!);
      await audit.appendInMongoTransaction({ actorId, action: "ai_estimator_knowledge_material_option_created",
        entityType: "ai_estimator_knowledge_material_name", entityId: result.id, occurredAt: now().toISOString(),
        newValues: { ...result } }, session);
      return result;
    });
  } catch (error) {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) throw error;
    await aiEstimatorKnowledgeActorGuard.requireReadActor(actor);
    const existing = await AiEstimatorKnowledgeMaterialNameModel.findOne(identity).lean().exec();
    if (!existing) throw error;
    return nameDto(existing);
  }
}

export async function listMaterialUnits(actor: PublicUser) {
  await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  const rows = await AiEstimatorKnowledgeUomModel.find({ status: "active" })
    .select({ name: 1, code: 1, decimalScale: 1, purposes: 1, dimension: 1, baseFactor: 1 })
    .sort({ displayOrder: 1, _id: 1 }).lean().exec();
  return { items: rows.map(row => ({
    id: String(row._id), name: row.name, code: row.code, decimalScale: row.decimalScale,
    purposes: row.purposes ?? ["work"],
    ...(row.dimension ? { dimension: row.dimension } : {}),
    ...(row.baseFactor ? { baseFactor: row.baseFactor } : {})
  })) };
}

export function publicMaterialDetails(details: Details, canReadPrices: boolean): Details {
  if (canReadPrices || !details.commercial) return details;
  const { referencePricePaise: _price, priceBasis: _basis, gstBps: _gst, validFrom: _from, validTo: _to, ...commercial } = details.commercial;
  return { ...details, commercial };
}

function verificationStage(
  row: KnowledgeMaterialItem, previous: KnowledgeMaterialItem | undefined,
  flag: "verificationBeforeDelivery" | "verificationAfterDelivery",
  owners: "beforeDeliveryResponsibleRoles" | "afterDeliveryResponsibleRoles", enforceOwnership: boolean, preserveOmittedFlag: boolean
) {
  const enabled = row[flag] ?? (preserveOmittedFlag && previous?.[owners]?.length ? previous[flag] : undefined);
  const suppliedRoles = row[owners];
  const roles = suppliedRoles ?? previous?.[owners];
  if (enforceOwnership && enabled === true && !roles?.length && (previous?.[flag] !== true || suppliedRoles !== undefined)) {
    invalid(owners, "Choose at least one role responsible for physical verification.");
  }
  return {
    ...(enabled !== undefined ? { [flag]: enabled } : {}),
    ...(enabled === true ? (roles !== undefined ? { [owners]: roles } : {}) : { [owners]: undefined })
  };
}

export function materialEnhancementValues(row: KnowledgeMaterialItem, previous: KnowledgeMaterialItem | undefined, actor: Pick<PublicUser, "role">, enforceOwnership = true, preserveOmittedFlag = true): KnowledgeMaterialItem {
  let details = row.details ?? previous?.details;
  if (row.details && !hasPermission(actor.role, "procurement.material_configuration.vendor_prices.manage")) {
    const commercial = row.details.commercial;
    const existing = previous?.details?.commercial;
    const protectedFields: Commercial = {};
    for (const field of protectedPricingFields) {
      if (commercial?.[field] !== undefined && commercial[field] !== existing?.[field]) {
        throw new ApiError(403, "MATERIAL_REFERENCE_PRICING_FORBIDDEN", "Only an authorized pricing manager can change Material reference pricing.",
          { [`details.commercial.${field}`]: "You do not have permission to change this pricing field." });
      }
      Object.assign(protectedFields, existing?.[field] === undefined ? {} : { [field]: existing[field] });
    }
    if (Object.keys(protectedFields).length) details = { ...details, commercial: { ...commercial, ...protectedFields } };
  }
  const normalized = {
    ...row,
    ...(details !== undefined ? { details } : {}),
    ...verificationStage(row, previous, "verificationBeforeDelivery", "beforeDeliveryResponsibleRoles", enforceOwnership, preserveOmittedFlag),
    ...verificationStage(row, previous, "verificationAfterDelivery", "afterDeliveryResponsibleRoles", enforceOwnership, preserveOmittedFlag)
  };
  if (normalized.beforeDeliveryResponsibleRoles === undefined) delete normalized.beforeDeliveryResponsibleRoles;
  if (normalized.afterDeliveryResponsibleRoles === undefined) delete normalized.afterDeliveryResponsibleRoles;
  return normalized;
}

async function requireOption(id: string, kind: "material_category" | "material_type", path: string, session: ClientSession, overlay: WorkbookMasterOverlay) {
  if (overlay.some(master => master.id === id && master.kind === kind)) return;
  if (!await AiEstimatorKnowledgeMaterialOptionModel.exists({ _id: id, kind }).session(session)) {
    invalid(path, kind === "material_category" ? "Choose an available Material Category." : "Choose an available Material Type.");
  }
}

async function requireUnit(id: string, purpose: "material" | "pack", previousId: string | undefined, session: ClientSession, fence: boolean, overlay: WorkbookMasterOverlay) {
  const proposed = overlay.find(master => master.kind === "unit" && master.id === id);
  if (proposed && !fence) return { name: proposed.name, code: proposed.name.length <= 64 ? proposed.name : `U-${proposed.id.slice(-40)}`, decimalScale: 0 };
  const path = purpose === "material" ? "details.materialUnitId" : "details.packUnitId";
  const unit = await AiEstimatorKnowledgeUomModel.findOne({ _id: id, ...(previousId === id ? {} : { status: "active" }) })
    .session(session).lean().exec();
  if (!unit) return invalid(path, `Choose an available ${purpose} unit.`);
  if (fence && previousId !== id && (await AiEstimatorKnowledgeUomModel.updateOne(
    { _id: id, status: "active", version: unit.version }, { $inc: { dependencyEpoch: 1 } },
    { session, timestamps: false })).modifiedCount !== 1) invalid(path, "The selected unit changed. Refresh before saving.");
  return unit;
}

export async function requireMaterialAsset(mainLineId: string, id: string, path: string, session: ClientSession, kind?: "image" | "document") {
  const valid = await MaterialConfigurationAttachmentModel.exists({
    mainLineId, _id: id,
    ...(kind === "image" ? { mimeType: { $in: ["image/jpeg", "image/png", "image/webp"] } } :
      kind === "document" ? { mimeType: "application/pdf" } : {})
  }).session(session);
  if (!valid) invalid(path, "Choose a supported attachment uploaded to this Main Line.");
}

export async function validateMaterialEnhancementReferences(row: KnowledgeMaterialItem, previous: KnowledgeMaterialItem | undefined,
  mainLineId: string, session: ClientSession, fence = false, enforceMasterSelection = true, overlay: WorkbookMasterOverlay = []): Promise<KnowledgeMaterialItem> {
  const details = row.details;
  if (enforceMasterSelection) {
    const choosingName = Boolean(details?.materialId && details.materialId !== previous?.details?.materialId);
    await validateMaterialCategoryTypePair(row.materialTypeId, details?.categoryId,
      previous && !choosingName ? { materialTypeId: previous.materialTypeId, categoryId: previous.details?.categoryId } : undefined, session, overlay);
  }
  if (!details) return row;
  let result = row;
  if (details.categoryId) await requireOption(details.categoryId, "material_category", "details.categoryId", session, overlay);
  if (details.materialId && !overlay.some(master => master.kind === "material_name" && master.id === details.materialId && master.categoryId === details.categoryId && master.materialTypeId === row.materialTypeId) && !await AiEstimatorKnowledgeMaterialNameModel.exists({
    _id: details.materialId, categoryId: details.categoryId ?? null, materialTypeId: row.materialTypeId ?? null
  }).session(session)) invalid("details.materialId", "Choose a Material Name for the selected category and type.");
  const materialUnit = details.materialUnitId
    ? await requireUnit(details.materialUnitId, "material", previous?.details?.materialUnitId, session, fence, overlay) : undefined;
  if (details.packUnitId) {
    await requireUnit(details.packUnitId, "pack", previous?.details?.packUnitId, session, fence, overlay);
    if (!materialUnit || !row.packQuantity) invalid("packQuantity", "Enter the quantity of material contained in one pack.");
  }
  if (materialUnit) {
    const aliases = new Set([materialUnit.code, materialUnit.name].map(normalizeKnowledgeIdentity));
    const consumptionUnit = row.consumption?.materialUnit;
    if (consumptionUnit && !aliases.has(normalizeKnowledgeIdentity(consumptionUnit))) {
      const path = consumptionUnit === previous?.consumption?.materialUnit ? "details.materialUnitId" : "consumption.materialUnit";
      invalid(path, "Use the same Material Unit for this item and Work consumption.");
    }
    if (row.packQuantity) {
      if (!aliases.has(normalizeKnowledgeIdentity(row.packQuantity.unit))) {
        invalid("packQuantity.unit", "Use the selected Material Unit for the quantity in one pack.");
      }
      if ((row.packQuantity.quantity.split(".")[1]?.length ?? 0) > materialUnit.decimalScale) {
        invalid("packQuantity.quantity", `The selected Material Unit allows up to ${materialUnit.decimalScale} decimal places.`);
      }
      if (consumptionUnit) result = { ...row, packQuantity: { ...row.packQuantity, unit: consumptionUnit } };
    }
  }
  const commercial = details.commercial;
  if (commercial) {
    const vendors = new Set([
      ...(commercial.preferredVendorId ? [commercial.preferredVendorId] : []), ...(commercial.alternativeVendorIds ?? [])
    ]);
    const prior = new Set([
      ...(previous?.details?.commercial?.preferredVendorId ? [previous.details.commercial.preferredVendorId] : []),
      ...(previous?.details?.commercial?.alternativeVendorIds ?? [])
    ]);
    for (const id of [...vendors].sort()) {
      const retained = prior.has(id);
      const filter = { _id: id, ...(retained ? {} : { status: "active" }) };
      const available = fence && !retained
        ? (await AiEstimatorKnowledgeVendorModel.updateOne(filter, { $inc: { dependencyEpoch: 1 } },
          { session, timestamps: false })).matchedCount === 1
        : Boolean(await AiEstimatorKnowledgeVendorModel.exists(filter).session(session));
      if (!available) {
        invalid(id === commercial.preferredVendorId ? "details.commercial.preferredVendorId" : "details.commercial.alternativeVendorIds",
          "Choose an available procurement vendor.");
      }
    }
  }
  if (details.imageId) await requireMaterialAsset(mainLineId, details.imageId, "details.imageId", session, "image");
  if (details.product?.catalogueId) await requireMaterialAsset(mainLineId, details.product.catalogueId, "details.product.catalogueId", session, "document");
  if (details.product?.datasheetId) await requireMaterialAsset(mainLineId, details.product.datasheetId, "details.product.datasheetId", session, "document");
  return result;
}
