import type { WorkbookMasterOverlay } from "./material-workbook-masters.js";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import { materialMasterOptionCreateSchema, materialMasterOptionUpdateSchema,
  type MaterialMasterOption, type MaterialMasterOptionCreate, type MaterialMasterOptionKind,
  type MaterialMasterOptionPage, type MaterialMasterOptionSearch, type MaterialMasterOptionUpdate } from "../domain/material-master-options.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel as Option } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Audit = Pick<AuditService, "appendInMongoTransaction">;
type MasterRow = {
  _id: string;
  kind: string;
  name: string;
  categoryId?: string | null;
  active?: boolean;
  displayOrder?: number;
  version?: number;
};

const isMasterKind = (kind: string): kind is MaterialMasterOptionKind => kind === "material_category" || kind === "material_type";
const active = { $ne: false };
const unavailableOption = () => new ApiError(404, "MATERIAL_MASTER_OPTION_NOT_FOUND", "The Material Category or Type is unavailable.");
const staleOption = () => new ApiError(409, "MATERIAL_MASTER_OPTION_STALE", "This option changed. Refresh the list before saving.");
const duplicateName = () => new ApiError(409, "MATERIAL_MASTER_OPTION_DUPLICATE", "This Material Category name or category-scoped Type name already exists.",
  { name: "Choose a distinct name." });

function optionDto(row: MasterRow): MaterialMasterOption {
  if (!isMasterKind(row.kind)) throw unavailableOption();
  return {
    id: String(row._id), kind: row.kind, name: row.name, ...(row.categoryId ? { categoryId: row.categoryId } : {}),
    active: row.active !== false, displayOrder: row.displayOrder ?? 0, version: row.version ?? 1
  };
}

export async function searchMaterialMasterOptions(actor: PublicUser, query: MaterialMasterOptionSearch): Promise<MaterialMasterOptionPage> {
  await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  const { kind, categoryId, selectedId } = query;
  const selected = selectedId ? await Option.findOne({ _id: selectedId, kind }).lean().exec() : null;
  const selection = selected ? { selected: optionDto(selected) } : {};
  if (kind === "material_type") {
    if (!categoryId && !query.includeUnlinked) return { items: [], nextOffset: null, ...selection };
    if (categoryId && !await Option.exists({ _id: categoryId, kind: "material_category", ...(query.includeInactive ? {} : { active }) })) {
      return { items: [], nextOffset: null, ...selection };
    }
  }

  const escaped = normalizeKnowledgeIdentity(query.q ?? "").replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;
  const rows = await Option.aggregate<MasterRow>([
    { $match: { kind, ...(kind === "material_type" ? { categoryId: categoryId ?? null } : {}),
      ...(query.includeInactive ? {} : { active }),
      ...(escaped ? { normalizedName: { $regex: escaped } } : {}) } },
    { $addFields: { displayOrder: { $ifNull: ["$displayOrder", 0] } } },
    { $sort: { displayOrder: 1, normalizedName: 1, _id: 1 } },
    { $skip: offset },
    { $limit: limit + 1 },
    { $project: { kind: 1, name: 1, categoryId: 1, active: 1, displayOrder: 1, version: 1 } }
  ]).exec();
  return { items: rows.slice(0, limit).map(optionDto), nextOffset: rows.length > limit ? offset + limit : null, ...selection };
}

function categoryProblem(message: string, path = "categoryId"): never {
  throw new ApiError(422, "INVALID_MATERIAL_CATEGORY_TYPE", message, { [path]: message });
}

async function requireActiveCategory(categoryId: string, session: ClientSession): Promise<void> {
  if (!await Option.exists({ _id: categoryId, kind: "material_category", active }).session(session)) {
    categoryProblem("Choose an active Material Category.");
  }
}

function isDuplicate(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
}

export async function createMaterialMasterOption(actor: PublicUser, input: MaterialMasterOptionCreate, audit: Audit,
  now: () => Date): Promise<MaterialMasterOption> {
  const parsed = materialMasterOptionCreateSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid Material Category or Type.");
  const value = parsed.data;
  try {
    return await mongoose.connection.transaction(async session => {
      const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
      if (value.kind === "material_type") await requireActiveCategory(value.categoryId, session);
      const normalizedName = normalizeKnowledgeIdentity(value.name);
      if (!normalizedName || normalizedName.length > 200) {
        throw new ApiError(422, "INVALID_MATERIAL_MASTER_OPTION_NAME", "Enter a valid Material Category or Type name.",
          { name: "Use 1 to 200 characters after normalization." });
      }
      if (await Option.exists({ kind: value.kind, normalizedName,
        ...(value.kind === "material_type" ? { categoryId: value.categoryId } : {}) }).session(session)) throw duplicateName();
      const occurredAt = now();
      const [created] = await Option.create([{
        _id: `material-option-${randomUUID()}`, ...value, normalizedName,
        displayOrder: value.displayOrder ?? 0, active: true, version: 1,
        createdById: authorized.id, updatedById: authorized.id, createdAt: occurredAt, updatedAt: occurredAt
      }], { session });
      const result = optionDto(created!);
      await audit.appendInMongoTransaction({
        actorId: authorized.id, action: "ai_estimator_knowledge_material_option_created",
        entityType: "ai_estimator_knowledge_material_option", entityId: result.id, occurredAt: occurredAt.toISOString(),
        newValues: { ...result }
      }, session);
      return result;
    });
  } catch (error) {
    if (isDuplicate(error)) throw duplicateName();
    throw error;
  }
}

async function requireSafeParentChange(typeId: string, previousCategoryId: string, session: ClientSession) {
  const pair = { materialTypeId: typeId, "details.categoryId": previousCategoryId };
  const revisions = await AiEstimatorKnowledgeRevisionModel.countDocuments({ $or: [
    { materialItems: { $elemMatch: pair } },
    { "material.materialTypeId": typeId, "material.details.categoryId": previousCategoryId }
  ] }).session(session);
  const names = await AiEstimatorKnowledgeMaterialNameModel.countDocuments({ materialTypeId: typeId, categoryId: previousCategoryId }).session(session);
  const definitions = await AiEstimatorKnowledgeMaterialSpecificationModel.countDocuments({
    materialTypeId: typeId, categoryId: previousCategoryId, status: { $ne: "retired" }
  }).session(session);
  if (revisions || names || definitions) {
    throw new ApiError(409, "MATERIAL_MASTER_PARENT_IN_USE", "This Material Type is still used under its current category.",
      { categoryId: `${revisions} material revision(s), ${names} Material Name(s) and ${definitions} specification version(s) use this category.` });
  }
}

export async function updateMaterialMasterOption(actor: PublicUser, optionId: string, input: MaterialMasterOptionUpdate,
  audit: Audit, now: () => Date): Promise<MaterialMasterOption> {
  const parsed = materialMasterOptionUpdateSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid update to the Material Category or Type.");
  const { expectedVersion, ...change } = parsed.data;
  try {
    return await mongoose.connection.transaction(async session => {
      const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
      const current = await Option.findOne({ _id: optionId, kind: { $in: ["material_category", "material_type"] } }).session(session).lean().exec();
      if (!current) throw unavailableOption();
      const previous = optionDto(current);
      if (previous.version !== expectedVersion) throw staleOption();

      if (change.categoryId !== undefined) {
        if (current.kind !== "material_type") categoryProblem("Only a Material Type can have a parent category.");
        await requireActiveCategory(change.categoryId, session);
        if (previous.categoryId && previous.categoryId !== change.categoryId) {
          await requireSafeParentChange(optionId, previous.categoryId, session);
        }
      }
      if (current.kind === "material_type" && change.active === true && !previous.active) {
        const parent = change.categoryId ?? previous.categoryId;
        if (!parent) return categoryProblem("Choose a parent category before activating this Material Type.");
        await requireActiveCategory(parent, session);
      }

      const changes = Object.fromEntries(Object.entries(change).filter(([key, value]) =>
        value !== undefined && value !== previous[key as keyof MaterialMasterOption]));
      if (!Object.keys(changes).length) return previous;
      if (change.name !== undefined) {
        const normalized = normalizeKnowledgeIdentity(change.name);
        if (!normalized || normalized.length > 200) {
          throw new ApiError(422, "INVALID_MATERIAL_MASTER_OPTION_NAME", "Enter a valid Material Category or Type name.",
            { name: "Use 1 to 200 characters after normalization." });
        }
        changes.normalizedName = normalized;
      }

      if (change.name !== undefined || change.categoryId !== undefined) {
        if (await Option.exists({ kind: current.kind, normalizedName: changes.normalizedName ?? current.normalizedName,
          ...(current.kind === "material_type" ? { categoryId: change.categoryId ?? current.categoryId ?? null } : {}),
          _id: { $ne: optionId } }).session(session)) throw duplicateName();
      }

      const occurredAt = now();
      const updated = await Option.findOneAndUpdate({
        _id: optionId, ...(current.version === undefined ? { version: { $exists: false } } : { version: current.version })
      }, { $set: { ...changes, version: previous.version + 1, updatedById: authorized.id, updatedAt: occurredAt } },
      { session, returnDocument: "after", runValidators: true, timestamps: false }).lean().exec();
      if (!updated) throw staleOption();
      const result = optionDto(updated);
      await audit.appendInMongoTransaction({
        actorId: authorized.id, action: "ai_estimator_knowledge_material_configuration_updated",
        entityType: "ai_estimator_knowledge_material_option", entityId: optionId, occurredAt: occurredAt.toISOString(),
        oldValues: { ...previous }, newValues: { ...result }
      }, session);
      return result;
    });
  } catch (error) {
    if (isDuplicate(error)) throw duplicateName();
    throw error;
  }
}

/** Old revision pins may retain their original pair, including an inactive or unassigned option. */
export async function validateMaterialCategoryTypePair(materialTypeId: string | undefined, categoryId: string | undefined,
  previous: { materialTypeId: string | undefined; categoryId: string | undefined } | undefined, session: ClientSession, overlay: WorkbookMasterOverlay = []): Promise<void> {
  if (previous && previous.materialTypeId === materialTypeId && previous.categoryId === categoryId) return;
  if (!materialTypeId && !categoryId) return;
  if (!materialTypeId) return categoryProblem("Choose a Material Type for this category.", "materialTypeId");
  if (!categoryId) return categoryProblem("Choose the Material Category before selecting a Material Type.", "details.categoryId");
  if (!overlay.some(master => master.id === categoryId && master.kind === "material_category") && !await Option.exists({ _id: categoryId, kind: "material_category", active }).session(session)) {
    return categoryProblem("Choose an active Material Category.", "details.categoryId");
  }
  if (!overlay.some(master => master.id === materialTypeId && master.kind === "material_type" && master.categoryId === categoryId) && !await Option.exists({ _id: materialTypeId, kind: "material_type", categoryId, active }).session(session)) {
    categoryProblem("Choose an active Material Type that belongs to the selected category.", "materialTypeId");
  }
}
