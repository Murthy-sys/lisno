import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { canonicalizeScaledDecimal, parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { materialSpecificationCommandSchema, type KnowledgeMaterialItem, type MaterialSpecificationCommand,
  type MaterialSpecificationDefinition, type MaterialSpecificationField, type MaterialSpecificationList } from "../domain/ai-estimator-knowledge-material.js";
import { ApiError } from "../middleware/errors.js";
import { createKnowledgeContentDigest } from "../domain/ai-estimator-knowledge.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel as Definition } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { aiEstimatorKnowledgeMaterialActorGuard, type AiEstimatorKnowledgeActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import { requireMaterialAsset } from "./ai-estimator-knowledge-material-details.service.js";
import type { PublicUser } from "./auth.service.js";
import { compileMaterialSpecificationMappings } from "./material-specification-master.service.js";

type Row = Record<string, unknown>;
type Audit = Pick<AuditService, "appendInMongoTransaction">;
const decimalScale = 18;
export type SpecificationValue = NonNullable<KnowledgeMaterialItem["specification"]>["values"][string];
const dateValueSchema = z.string().date();
const categoryStatus = (status: "draft" | "active") => `category_${status}` as const;
const scopedStatus = (status: "draft" | "active", categoryId?: string | null) => categoryId ? categoryStatus(status) : status;
const publicStatus = (status: unknown): MaterialSpecificationDefinition["status"] =>
  status === "category_active" ? "active" : status === "category_draft" ? "draft" : status as MaterialSpecificationDefinition["status"];

function dto(row: Row): MaterialSpecificationDefinition {
  return {
    id: String(row._id),
    materialTypeId: String(row.materialTypeId),
    revisionNumber: Number(row.revisionNumber),
    version: Number(row.version),
    ...(row.categoryId ? { categoryId: String(row.categoryId) } : {}),
    status: publicStatus(row.status),
    ...(row.mapped && Array.isArray(row.mappings) ? { mappings: row.mappings as MaterialSpecificationDefinition["mappings"] } : {}),
    fields: [...row.fields as MaterialSpecificationDefinition["fields"]].sort((a, b) =>
      (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
    updatedAt: (row.updatedAt as Date).toISOString()
  };
}

async function requireMaterialType(materialTypeId: string, session?: ClientSession): Promise<void> {
  const query = AiEstimatorKnowledgeMaterialOptionModel.exists({ _id: materialTypeId, kind: "material_type" });
  if (session) query.session(session);
  if (!await query.exec()) throw new ApiError(404, "MATERIAL_TYPE_NOT_FOUND", "The selected Material type no longer exists.");
}

async function listDefinitions(materialTypeId: string, includeDraft: boolean | "mapped", session?: ClientSession): Promise<MaterialSpecificationList> {
  await requireMaterialType(materialTypeId, session);
  const published = { status: { $in: ["active", "category_active", "retired"] } };
  const visibility = includeDraft === true ? {} : includeDraft === "mapped" ? { $or: [published, { status: "category_draft", mapped: true }] } : published;
  const query = Definition.find({ materialTypeId, ...visibility })
    .sort({ revisionNumber: -1 }).lean();
  if (session) query.session(session);
  const rows = await query.exec();
  return { items: rows.map(row => dto(row as Row)) };
}

export async function listMaterialSpecifications(actor: PublicUser, materialTypeId: string): Promise<MaterialSpecificationList> {
  const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  return listDefinitions(materialTypeId, authorized.role === "super_admin" ? true : "mapped");
}

const conflict = (): never => { throw new ApiError(409, "MATERIAL_SPECIFICATION_VERSION_CONFLICT", "Refresh the specification before continuing."); };

export async function updateMaterialSpecifications(actor: PublicUser, materialTypeId: string, input: MaterialSpecificationCommand,
  guard: AiEstimatorKnowledgeActorGuard, audit: Audit, now: () => Date): Promise<MaterialSpecificationList> {
  const parsed = materialSpecificationCommandSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid Material specification.",
    Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  const command = parsed.data;
  try {
    return await mongoose.connection.transaction(async session => {
      const authorizer = command.action === "save_mapping" ? aiEstimatorKnowledgeMaterialActorGuard : guard;
      const { id: actorId } = await authorizer.requireMutationActor(actor, session);
      await requireMaterialType(materialTypeId, session);
      const occurredAt = now();
      const write = async (prior: Row, changes: Row, operation: string) => {
        const result = await Definition.updateOne(
          { _id: prior._id, materialTypeId, status: prior.status, version: prior.version },
          { $set: { ...changes, updatedById: actorId, updatedAt: occurredAt }, $inc: { version: 1 } },
          { session, runValidators: true, timestamps: false }
        );
        if (result.modifiedCount !== 1) conflict();
        await record(String(prior._id), operation, dto(prior), dto({
          ...prior, ...changes, version: Number(prior.version) + 1, updatedAt: occurredAt
        }));
      };
      const record = async (entityId: string, specificationOperation: string, previous: MaterialSpecificationDefinition | null,
        next: MaterialSpecificationDefinition) => audit.appendInMongoTransaction({
        actorId, action: "ai_estimator_knowledge_material_configuration_updated",
        entityType: "ai_estimator_knowledge_material_specification", entityId, occurredAt: occurredAt.toISOString(),
        oldValues: previous ? { ...previous } : undefined, newValues: { ...next, specificationOperation }
      }, session);
      if (command.action === "save_draft" || command.action === "save_mapping") {
        const categoryId = command.categoryId ?? null;
        if (categoryId && !await AiEstimatorKnowledgeMaterialOptionModel.exists({ _id: categoryId, kind: "material_category",
          ...(command.action === "save_mapping" ? { active: { $ne: false } } : {}) }).session(session)) {
          throw new ApiError(422, "INVALID_MATERIAL_CATEGORY", "Choose an available Material Category.", { categoryId: "Choose an available Material Category." });
        }
        if (command.action === "save_mapping" && !await AiEstimatorKnowledgeMaterialOptionModel.exists({
          _id: materialTypeId, kind: "material_type", categoryId, active: { $ne: false }
        }).session(session)) {
          throw new ApiError(422, "INVALID_MATERIAL_CATEGORY", "Choose a Material Type belonging to the selected category.");
        }
        const fields = command.action === "save_mapping" ? await compileMaterialSpecificationMappings(command.mappings, session) : command.fields;
        const badDefault = fields.find(field => field.defaultValue !== undefined && validateFieldValue(field, field.defaultValue) === undefined);
        if (badDefault) throw new ApiError(422, "INVALID_MATERIAL_SPECIFICATION", `Enter a valid default for ${badDefault.label}.`);
        const status = scopedStatus("draft", categoryId);
        const current = await Definition.findOne({ materialTypeId, categoryId, status }).session(session).lean().exec() as Row | null;
        if ((current?.version ?? 0) !== command.expectedVersion) conflict();
        const mappingState = command.action === "save_mapping"
          ? { mapped: true, mappings: command.mappings, mappingDigest: createKnowledgeContentDigest(fields) }
          : { mapped: false, mappings: [], mappingDigest: null };
        if (current) await write(current, { fields, ...mappingState }, command.action);
        else {
          const latest = await Definition.findOne({ materialTypeId }).sort({ revisionNumber: -1 }).session(session).lean().exec() as Row | null;
          const document = {
            _id: `material-specification-${randomUUID()}`, materialTypeId, revisionNumber: Number(latest?.revisionNumber ?? 0) + 1,
            version: 1, categoryId, status, fields, ...mappingState, createdById: actorId, updatedById: actorId,
            createdAt: occurredAt, updatedAt: occurredAt
          };
          await Definition.create([document], { session });
          await record(document._id, command.action, null, dto(document));
        }
      } else {
        const status = command.action === "activate" ? "draft" : "active";
        const current = await Definition.findOne({ _id: command.definitionId, materialTypeId, status: { $in: [status, categoryStatus(status)] },
          version: command.expectedVersion }).session(session).lean().exec() as Row | null;
        if (!current) return conflict();
        if (command.action === "activate") {
          const categoryId = typeof current.categoryId === "string" ? current.categoryId : null;
          if (current.mapped && (!categoryId || !await AiEstimatorKnowledgeMaterialOptionModel.exists({
            _id: materialTypeId, kind: "material_type", categoryId, active: { $ne: false }
          }).session(session) || !await AiEstimatorKnowledgeMaterialOptionModel.exists({
            _id: categoryId, kind: "material_category", active: { $ne: false }
          }).session(session))) {
            throw new ApiError(422, "INVALID_MATERIAL_CATEGORY", "Publish only mappings for an active Material Type and Category.");
          }
          if (current.mapped) {
            const mappings = current.mappings as Extract<MaterialSpecificationCommand, { action: "save_mapping" }>["mappings"];
            const latestFields = await compileMaterialSpecificationMappings(mappings, session);
            if (current.mappingDigest !== createKnowledgeContentDigest(latestFields)) {
              throw new ApiError(409, "MATERIAL_SPECIFICATION_MAPPING_CHANGED", "A reusable specification changed. Save the mapping draft again before publishing.");
            }
          }
          const activeStatus = scopedStatus("active", categoryId);
          const active = await Definition.findOne({ materialTypeId, categoryId, status: activeStatus }).session(session).lean().exec() as Row | null;
          if (active) await write(active, { status: "retired" }, "supersede");
          await write(current, { status: activeStatus }, command.action);
        } else await write(current, { status: "retired" }, command.action);
      }
      return listDefinitions(materialTypeId, actor.role === "super_admin" ? true : "mapped", session);
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) conflict();
    throw error;
  }
}

export async function resolveActiveMaterialDefinition(materialTypeId: string, categoryId?: string, session?: ClientSession) {
  const options = session ? { session } : undefined;
  if (categoryId) {
    const specific = await Definition.findOne({ materialTypeId, categoryId, status: "category_active" }, null, options).lean().exec();
    if (specific) return specific;
  }
  return Definition.findOne({ materialTypeId, status: "active", categoryId: null }, null, options).lean().exec();
}

function validateFieldValue(field: MaterialSpecificationField, value: SpecificationValue): SpecificationValue | undefined {
  if (field.kind === "boolean") return typeof value === "boolean" ? value : undefined;
  if (field.kind === "multi_choice") {
    if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length) return undefined;
    const choices = field.choices?.filter(choice => value.includes(choice.id));
    const known = choices?.map(choice => choice.id) ?? [];
    const custom = value.filter(entry => !known.includes(entry));
    return !custom.length || field.allowCustomValues ? [...known, ...custom] : undefined;
  }
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (field.kind === "choice") return field.allowCustomValues || field.choices?.some(choice => choice.id === value) ? value : undefined;
  if (field.kind === "date") return dateValueSchema.safeParse(value).success ? value : undefined;
  if (field.kind === "text") {
    if (value.length < (field.minimumLength ?? 0) || value.length > (field.maximumLength ?? 4000)) return undefined;
    if (field.pattern && !new RegExp(field.pattern, "u").test(value)) return undefined;
    return value;
  }
  if (field.kind === "file") return value;
  try {
    const parsed = parseScaledDecimal(value, decimalScale);
    if (field.minimum !== undefined && parsed < parseScaledDecimal(field.minimum, decimalScale) ||
      field.maximum !== undefined && parsed > parseScaledDecimal(field.maximum, decimalScale)) return undefined;
    const canonical = canonicalizeScaledDecimal(value, decimalScale);
    return (canonical.split(".")[1]?.length ?? 0) <= (field.decimalPrecision ?? decimalScale) ? canonical : undefined;
  } catch {
    return undefined;
  }
}

export { validateFieldValue as validateMaterialSpecificationFieldValue };

export function materialSpecificationDisplayValue(field: MaterialSpecificationField, value: SpecificationValue): string {
  const choiceLabel = (id: string) => field.choices?.find(choice => choice.id === id)?.label ?? id;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(choiceLabel).join(", ");
  if (field.kind === "file") return "Attachment on file";
  return choiceLabel(value);
}

/** An existing row may keep its original definition after it has been retired. */
export async function validateMaterialItemSpecification(item: KnowledgeMaterialItem, previous: KnowledgeMaterialItem | undefined,
  session: ClientSession, requireComplete = false, mainLineId?: string): Promise<KnowledgeMaterialItem> {
  const categoryId = item.details?.categoryId;
  const sameScope = previous?.materialTypeId === item.materialTypeId && previous?.details?.categoryId === categoryId;
  const priorSpecification = sameScope ? previous?.specification : undefined;
  let specification = item.specification ?? priorSpecification;
  if (!specification && item.materialTypeId && !sameScope) {
    const active = await resolveActiveMaterialDefinition(item.materialTypeId, categoryId, session);
    if (active?.mapped) specification = { definitionId: String(active._id), values: {} };
  }
  const fail = (fields: Record<string, string>): never => {
    throw new ApiError(422, "INVALID_MATERIAL_SPECIFICATION", "Check the Material specification values.", fields);
  };
  if (!specification) {
    if (!sameScope && item.materialTypeId && await resolveActiveMaterialDefinition(item.materialTypeId, categoryId, session)) {
      fail({ "specification.definitionId": "Use the active specification for this Material type and category." });
    }
    return item;
  }
  const pinned = priorSpecification?.definitionId === specification.definitionId;
  const definition = pinned
    ? await Definition.findOne({ _id: specification.definitionId, materialTypeId: item.materialTypeId,
      status: { $in: ["active", "category_active", "retired"] }, categoryId: { $in: [categoryId ?? null, null] } }, null, { session }).lean().exec()
    : item.materialTypeId ? await resolveActiveMaterialDefinition(item.materialTypeId, categoryId, session) : null;
  if (!definition || String(definition._id) !== specification.definitionId) {
    return fail({ "specification.definitionId": "Choose the applicable Material specification version." });
  }
  const declared = new Map(dto(definition).fields.map(field => [field.id, field]));
  const errors: Record<string, string> = {};
  const values: Record<string, SpecificationValue> = {};
  const defaults = pinned ? [] : [...declared.values()].flatMap(field =>
    field.active !== false && field.defaultValue !== undefined ? [[field.id, field.defaultValue] as const] : []);
  const effectiveValues = { ...Object.fromEntries(defaults), ...specification.values };
  for (const [id, value] of Object.entries(effectiveValues)) {
    const field = declared.get(id);
    const path = `specification.values.${id}`;
    const active = field?.active !== false || (pinned && JSON.stringify(priorSpecification?.values[id]) === JSON.stringify(value));
    if (field && active && !field.required && field.defaultValue !== undefined && (value === "" || Array.isArray(value) && !value.length)) continue;
    const validated = field && active ? validateFieldValue(field, value) : undefined;
    if (validated === undefined) {
      errors[path] = field && active ? `Enter a valid value for ${field.label}.` : "This field is unavailable.";
      continue;
    }
    if (field?.kind === "file") {
      if (!mainLineId || typeof validated !== "string") return fail({ [path]: "Choose a file uploaded to this Main Line." });
      await requireMaterialAsset(mainLineId, validated, path, session);
    }
    values[id] = validated;
  }
  if (requireComplete || definition.mapped && (!pinned || !isDeepStrictEqual(specification.values, priorSpecification?.values))) {
    for (const field of declared.values()) {
      if (field.active !== false && field.required && !Object.hasOwn(values, field.id)) errors[`specification.values.${field.id}`] = `${field.label} is required.`;
    }
  }
  if (Object.keys(errors).length) fail(errors);
  return { ...item, specification: { definitionId: specification.definitionId, values } };
}


/** Material-scope fields belong to the selected product group, while brand fields stay on the individual variant. */
export async function reconcileMaterialScopedSpecifications(rows: KnowledgeMaterialItem[], before: readonly KnowledgeMaterialItem[], session: ClientSession, synchronize: boolean) {
  const beforeById = new Map(before.map(row => [row.id, row]));
  const groups = new Map<string, KnowledgeMaterialItem[]>();
  for (const row of rows) {
    const identity = row.details?.materialId ? ["material", row.details.materialId] : row.materialGroupId ? ["group", row.materialGroupId] : undefined;
    if (!identity || !row.specification) continue;
    const key = JSON.stringify([...identity, row.materialTypeId, row.specification.definitionId]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const candidates = [...groups.values()].filter(group => group.length > 1 && group.some(row =>
    !isDeepStrictEqual(row.specification, beforeById.get(row.id)?.specification)));
  if (!candidates.length) return rows;
  const definitions = await Definition.find({
    _id: { $in: [...new Set(candidates.map(group => group[0]!.specification!.definitionId))] }
  }, { fields: 1 }, { session }).lean().exec();
  const fieldsByDefinition = new Map(definitions.map(definition => [String(definition._id),
    (definition.fields as MaterialSpecificationField[]).filter(field => field.scope === "material" && field.active !== false)]));
  const changes = new Map<string, Map<string, SpecificationValue | undefined>>();
  for (const group of candidates) {
    const definitionId = group[0]!.specification!.definitionId;
    for (const field of fieldsByDefinition.get(definitionId) ?? []) {
      const edits = group.flatMap(row => {
        const value = row.specification!.values[field.id];
        const previous = beforeById.get(row.id)?.specification;
        if (previous?.definitionId !== definitionId) return value === undefined ? [] : [{ row, value }];
        return isDeepStrictEqual(previous.values[field.id], value) ? [] : [{ row, value }];
      });
      const first = edits[0];
      if (!first) continue;
      const compared = synchronize ? edits : group.map(row => ({ row, value: row.specification!.values[field.id] }));
      const conflicts = compared.filter(edit => !isDeepStrictEqual(edit.value, first.value));
      if (conflicts.length) {
        throw new ApiError(422, "INCONSISTENT_MATERIAL_SPECIFICATION", `Use the same ${field.label} for all brands of this Material Name.`,
          Object.fromEntries([first, ...conflicts].map(({ row }) =>
            [`items.${row.id}.specification.values.${field.id}`, `${field.label} is shared by all brands.`])));
      }
      if (!synchronize) continue;
      for (const row of group) {
        const fields = changes.get(row.id) ?? new Map<string, SpecificationValue | undefined>();
        fields.set(field.id, first.value);
        changes.set(row.id, fields);
      }
    }
  }
  return rows.map(row => {
    const fields = changes.get(row.id);
    if (!fields || !row.specification) return row;
    const values = { ...row.specification.values };
    for (const [id, value] of fields) {
      if (value === undefined) delete values[id];
      else values[id] = value;
    }
    return { ...row, specification: { ...row.specification, values } };
  });
}
