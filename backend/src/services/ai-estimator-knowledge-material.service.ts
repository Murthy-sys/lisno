import type { WorkbookMasterOverlay } from "./material-workbook-masters.js";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import type { KnowledgeMaterialConfiguration, KnowledgeMaterialOption, KnowledgeMaterialOptionKind,
  KnowledgeMaterialTypeLabelUpdate } from "../domain/ai-estimator-knowledge-material.js";
import { knowledgeMaterialOptionCreateSchema, knowledgeMaterialTypeLabelUpdateSchema } from "../domain/ai-estimator-knowledge-material.js";
import { normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import { knowledgeModeConfigurationPayloads } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import type { AiEstimatorKnowledgeActorGuard, AiEstimatorKnowledgeVendorActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, unknown>;
type Audit = Pick<AuditService, "appendInMongoTransaction">;
const dto = (row: Row): KnowledgeMaterialOption => ({ id: String(row._id), kind: row.kind as KnowledgeMaterialOptionKind, name: String(row.name) });

/** Reuse only brands belonging to this stable Main Line's current saved pricing. */
export async function currentWorkBrands(mainLineId: string, session?: ClientSession): Promise<KnowledgeMaterialOption[]> {
  const lineQuery = AiEstimatorKnowledgeMainLineModel.findById(mainLineId).lean();
  if (session) lineQuery.session(session);
  const line = await lineQuery.exec();
  if (!line || line.status === "archived") throw new ApiError(404, "NOT_FOUND", "Configuration item was not found.");
  const revisionId = line.draftRevisionId ?? line.activeRevisionId;
  if (!revisionId) return [];
  const query = AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "pricing" }).lean();
  if (session) query.session(session);
  const section = await query.exec();
  const options = new Map<string, KnowledgeMaterialOption>();
  for (const { payload } of knowledgeModeConfigurationPayloads(section?.payload ?? {})) {
    if (!Array.isArray(payload.brands)) continue;
    for (const value of payload.brands) {
      if (value && typeof value === "object" && typeof value.id === "string" && typeof value.name === "string") {
        options.set(value.id, { id: value.id, kind: "brand", name: value.name });
      }
    }
  }
  return [...options.values()];
}

export async function listMaterialOptions(actor: PublicUser, kind: KnowledgeMaterialOptionKind, mainLineId: string | undefined,
  guard: AiEstimatorKnowledgeVendorActorGuard): Promise<{ items: KnowledgeMaterialOption[] }> {
  await guard.requireReadActor(actor);
  const rows = await AiEstimatorKnowledgeMaterialOptionModel.find({ kind }).sort({ normalizedName: 1, _id: 1 }).lean().exec();
  const options = new Map(rows.map(row => [String(row._id), dto(row)]));
  if (kind === "brand" && mainLineId) for (const option of await currentWorkBrands(mainLineId)) options.set(option.id, option);
  return { items: [...options.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) };
}

export async function ensureMaterialOption(input: { kind: KnowledgeMaterialOptionKind; name: string }, actorId: string,
  session: ClientSession, audit: Audit, now: Date): Promise<KnowledgeMaterialOption> {
  const parsed = knowledgeMaterialOptionCreateSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid Material option.");
  const { kind, name } = parsed.data;
  const normalizedName = normalizeKnowledgeIdentity(name);
  const existing = await AiEstimatorKnowledgeMaterialOptionModel.findOne({ kind, normalizedName, ...(kind === "material_type" ? { categoryId: null } : {}) }).session(session).lean().exec();
  if (existing) return dto(existing);
  const [created] = await AiEstimatorKnowledgeMaterialOptionModel.create([{
    _id: `material-option-${randomUUID()}`, kind, name, normalizedName, createdById: actorId, createdAt: now, updatedAt: now
  }], { session });
  await audit.appendInMongoTransaction({ actorId, action: "ai_estimator_knowledge_material_option_created",
    entityType: "ai_estimator_knowledge_material_option", entityId: String(created!._id), occurredAt: now.toISOString(),
    newValues: { kind, name } }, session);
  return dto(created!.toObject());
}

export async function createMaterialOption(actor: PublicUser, input: { kind: KnowledgeMaterialOptionKind; name: string },
  guard: AiEstimatorKnowledgeVendorActorGuard, audit: Audit, now: () => Date): Promise<KnowledgeMaterialOption> {
  try {
    return await mongoose.connection.transaction(async session => {
      const authorized = await guard.requireMutationActor(actor, session);
      if (input.kind === "material_category" && authorized.role !== "super_admin") {
        throw new ApiError(403, "FORBIDDEN", "Only Super Admin can manage Material Categories.");
      }
      return ensureMaterialOption(input, authorized.id, session, audit, now());
    });
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    await guard.requireReadActor(actor);
    const existing = await AiEstimatorKnowledgeMaterialOptionModel.findOne({ kind: input.kind, normalizedName: normalizeKnowledgeIdentity(input.name),
      ...(input.kind === "material_type" ? { categoryId: null } : {}) }).lean().exec();
    if (!existing) throw error;
    return dto(existing);
  }
}

export async function updateMaterialTypeLabel(actor: PublicUser, materialTypeId: string, input: KnowledgeMaterialTypeLabelUpdate,
  guard: AiEstimatorKnowledgeActorGuard, audit: Audit, now: () => Date): Promise<KnowledgeMaterialOption> {
  const parsed = knowledgeMaterialTypeLabelUpdateSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid Material type label.");
  const { expectedName, newName } = parsed.data;
  const conflict = () => new ApiError(409, "MATERIAL_TYPE_LABEL_CONFLICT", "Refresh the Material type before changing its label.");
  try {
    return await mongoose.connection.transaction(async session => {
      const { id: actorId } = await guard.requireMutationActor(actor, session);
      const identity = { _id: materialTypeId, kind: "material_type" };
      const current = await AiEstimatorKnowledgeMaterialOptionModel.findOne(identity).session(session).lean().exec() as Row | null;
      if (!current) throw new ApiError(404, "MATERIAL_TYPE_NOT_FOUND", "The selected Material type no longer exists.");
      if (current.name !== expectedName) throw conflict();
      if (newName === expectedName) return dto(current);
      const occurredAt = now();
      const updated = await AiEstimatorKnowledgeMaterialOptionModel.findOneAndUpdate(
        { ...identity, name: expectedName },
        { $set: { name: newName, normalizedName: normalizeKnowledgeIdentity(newName), updatedAt: occurredAt, updatedById: actorId,
          version: Number(current.version ?? 1) + 1 } },
        { session, runValidators: true, returnDocument: "after", timestamps: false }
      ).lean().exec() as Row | null;
      if (!updated) throw conflict();
      await audit.appendInMongoTransaction({ actorId, action: "ai_estimator_knowledge_material_configuration_updated",
        entityType: "ai_estimator_knowledge_material_option", entityId: materialTypeId, occurredAt: occurredAt.toISOString(),
        oldValues: { kind: "material_type", name: expectedName },
        newValues: { kind: "material_type", name: newName, itemOperation: "rename_material_type" }
      }, session);
      return dto(updated);
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      throw new ApiError(409, "MATERIAL_OPTION_NAME_IN_USE", "Another Material type in this category already uses that label.",
        { newName: "Choose a distinct Material type label." });
    }
    throw error;
  }
}

export async function validateMaterialReferences(material: KnowledgeMaterialConfiguration | null | undefined,
  mainLineId: string, session: ClientSession, overlay: WorkbookMasterOverlay = []): Promise<void> {
  for (const [key, kind] of [["brandId", "brand"], ["materialTypeId", "material_type"]] as const) {
    const id = material?.[key];
    if (id === undefined) continue;
    const exists = await AiEstimatorKnowledgeMaterialOptionModel.exists({ _id: id, kind }).session(session);
    if (exists || overlay.some(master => master.id === id && master.kind === kind) || kind === "brand" && (await currentWorkBrands(mainLineId, session)).some(option => option.id === id)) continue;
    throw new ApiError(422, "INVALID_MATERIAL_REFERENCE", "Choose an available Material option.", { [key]: "Option is unavailable." });
  }
}
