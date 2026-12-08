import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { specificationFieldSchema, type MaterialSpecificationCommand, type MaterialSpecificationField } from "../domain/ai-estimator-knowledge-material.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeSpecificationMasterModel as Master } from "../models/AiEstimatorKnowledgeSpecificationMaster.js";
import { aiEstimatorKnowledgeActorGuard, aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

const key = z.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9_-]*$/u);
const name = z.string().trim().min(1).max(200);
const notes = z.string().trim().min(1).max(2_000);
const order = z.number().int().min(0).max(10_000);
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const groupValue = z.object({ name, description: notes.optional(), displayOrder: order, active: z.boolean() }).strict();
const fieldValue = z.object({ groupId: key, field: specificationFieldSchema }).strict();
const requestValue = z.object({ title: name, reason: notes, materialTypeId: z.string().min(1).max(160).optional() }).strict();
export const materialSpecificationMasterQuery = z.object({
  kind: z.enum(["group", "field", "request"]),
  offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50)
}).strict();
export const materialSpecificationMasterCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_group"), id: key, expectedVersion: version, value: groupValue }).strict(),
  z.object({ action: z.literal("save_field"), id: key, expectedVersion: version, value: fieldValue }).strict(),
  z.object({ action: z.literal("request"), value: requestValue }).strict(),
  z.object({ action: z.literal("review"), id: key, expectedVersion: version.min(1), decision: z.enum(["approved", "declined"]), notes: notes.optional() }).strict()
]);

type Row = { _id: string; kind: "group" | "field" | "request"; version: number; actorId: string; value: Record<string, unknown> };
type Mapping = Extract<MaterialSpecificationCommand, { action: "save_mapping" }>["mappings"][number];
type Audit = Pick<AuditService, "appendInMongoTransaction">;

function publicRecord(row: Row) {
  return { id: row._id.slice(row.kind.length + 1), kind: row.kind, version: row.version, value: row.value };
}

export async function listMaterialSpecificationMasters(actor: PublicUser, query: z.infer<typeof materialSpecificationMasterQuery>) {
  const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  const scope = query.kind === "request" && authorized.role !== "super_admin" ? { "value.requestedById": authorized.id } : {};
  const rows = await Master.find({ kind: query.kind, ...scope }).sort({ _id: 1 })
    .skip(query.offset).limit(query.limit + 1).lean().exec() as unknown as Row[];
  return {
    items: rows.slice(0, query.limit).map(publicRecord),
    nextOffset: rows.length > query.limit ? query.offset + query.limit : null
  };
}

function conflict(): never {
  throw new ApiError(409, "MATERIAL_SPECIFICATION_MASTER_CONFLICT", "This specification record changed. Refresh and try again.");
}

export async function writeMaterialSpecificationMaster(
  actor: PublicUser, input: z.infer<typeof materialSpecificationMasterCommand>, audit: Audit, now = () => new Date()
) {
  try {
    return await mongoose.connection.transaction(async session => {
      const guard = input.action === "request" ? aiEstimatorKnowledgeMaterialActorGuard : aiEstimatorKnowledgeActorGuard;
      const author = await guard.requireMutationActor(actor, session);
      const kind = input.action === "save_group" ? "group" : input.action === "save_field" ? "field" : "request";
      const key = input.action === "request" ? randomUUID() : input.id;
      const _id = `${kind}:${key}`;
      const previous = await Master.findById(_id, null, { session }).lean().exec() as unknown as Row | null;
      if (input.action !== "request" && (previous?.version ?? 0) !== input.expectedVersion) conflict();
      const at = now();
      let value: Record<string, unknown>;
      if (input.action === "review") {
        if (previous?.value.status !== "pending") conflict();
        value = { ...previous.value, status: input.decision, reviewNotes: input.notes ?? "", reviewedById: author.id, reviewedAt: at.toISOString() };
      } else if (input.action === "request") {
        if (input.value.materialTypeId && !await AiEstimatorKnowledgeMaterialOptionModel.exists({
          _id: input.value.materialTypeId, kind: "material_type", active: { $ne: false }
        }).session(session)) {
          throw new ApiError(422, "INVALID_MATERIAL_TYPE", "Choose an active Material Type for this request.");
        }
        value = { ...input.value, status: "pending", requestedById: author.id, requestedAt: at.toISOString() };
      } else if (input.action === "save_field") {
        const group = await Master.exists({ _id: `group:${input.value.groupId}`, "value.active": true }).session(session);
        if (!group) throw new ApiError(422, "INVALID_SPECIFICATION_GROUP", "Choose an active specification group.");
        value = { ...input.value, field: { ...input.value.field, id: key } };
      } else {
        value = input.value;
      }
      const next: Row = { _id, kind, version: (previous?.version ?? 0) + 1, value, actorId: author.id };
      if (!previous) await Master.create([next], { session });
      else {
        const write = await Master.updateOne({ _id, version: previous.version },
          { $set: { value, actorId: author.id }, $inc: { version: 1 } }, { session });
        if (write.modifiedCount !== 1) conflict();
      }
      await audit.appendInMongoTransaction({
        actorId: author.id, action: "ai_estimator_knowledge_material_configuration_updated",
        entityType: "ai_estimator_knowledge_material_specification_master", entityId: _id, occurredAt: at.toISOString(),
        oldValues: previous ? publicRecord(previous) : undefined,
        newValues: { ...publicRecord(next), operation: input.action }
      }, session);
      return publicRecord(next);
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) conflict();
    throw error;
  }
}

export async function compileMaterialSpecificationMappings(mappings: readonly Mapping[], session: ClientSession) {
  const rows = await Master.find({ _id: { $in: mappings.map(({ fieldId }) => `field:${fieldId}`) } }, null, { session }).lean().exec() as unknown as Row[];
  const fields = new Map(rows.map(row => [row._id.slice(6), fieldValue.parse(row.value)]));
  const groupIds = [...new Set([...fields.values()].map(field => `group:${field.groupId}`))];
  const groupRows = await Master.find({ _id: { $in: groupIds } }, null, { session }).lean().exec() as unknown as Row[];
  const groups = new Map(groupRows.map(row => [row._id.slice(6), groupValue.parse(row.value)]));
  return mappings.map((mapping, index) => {
    const entry = fields.get(mapping.fieldId);
    const group = entry && groups.get(entry.groupId);
    const invalid = (message: string): never => {
      throw new ApiError(422, "INVALID_MATERIAL_SPECIFICATION_MAPPING", "Check the specification mapping.", { [`mappings.${index}`]: message });
    };
    if (!entry || entry.field.active === false || !group?.active) return invalid("Choose an active field and group.");
    const field = entry.field;
    const choices = mapping.choiceIds ? field.choices?.filter(choice => mapping.choiceIds?.includes(choice.id)) : field.choices;
    if (mapping.choiceIds && choices?.length !== mapping.choiceIds.length) return invalid("Choose allowed values from the reusable field.");
    const parsed = specificationFieldSchema.safeParse({
      ...field,
      groupLabel: group.name,
      groupOrder: group.displayOrder,
      required: mapping.required ?? field.required,
      unit: mapping.unit ?? field.unit,
      scope: mapping.scope ?? field.scope,
      choices,
      defaultValue: mapping.defaultValue === null ? undefined : mapping.defaultValue ?? field.defaultValue,
      displayOrder: mapping.displayOrder ?? field.displayOrder ?? index
    } satisfies MaterialSpecificationField);
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "Check the field settings.");
    return Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined)) as MaterialSpecificationField;
  });
}
