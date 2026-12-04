import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { canonicalizeScaledDecimal, parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { materialSpecificationCommandSchema, type KnowledgeMaterialItem, type MaterialSpecificationCommand,
  type MaterialSpecificationDefinition, type MaterialSpecificationField, type MaterialSpecificationList } from "../domain/ai-estimator-knowledge-material.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel as Definition } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { aiEstimatorKnowledgeMaterialActorGuard, type AiEstimatorKnowledgeActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, unknown>;
type Audit = Pick<AuditService, "appendInMongoTransaction">;
const decimalScale = 18;

function dto(row: Row): MaterialSpecificationDefinition {
  return {
    id: String(row._id),
    materialTypeId: String(row.materialTypeId),
    revisionNumber: Number(row.revisionNumber),
    version: Number(row.version),
    status: row.status as MaterialSpecificationDefinition["status"],
    fields: row.fields as MaterialSpecificationDefinition["fields"],
    updatedAt: (row.updatedAt as Date).toISOString()
  };
}

async function requireMaterialType(materialTypeId: string, session?: ClientSession): Promise<void> {
  const query = AiEstimatorKnowledgeMaterialOptionModel.exists({ _id: materialTypeId, kind: "material_type" });
  if (session) query.session(session);
  if (!await query.exec()) throw new ApiError(404, "MATERIAL_TYPE_NOT_FOUND", "The selected Material type no longer exists.");
}

async function listDefinitions(materialTypeId: string, includeDraft: boolean, session?: ClientSession): Promise<MaterialSpecificationList> {
  await requireMaterialType(materialTypeId, session);
  const query = Definition.find({ materialTypeId, ...(includeDraft ? {} : { status: { $in: ["active", "retired"] } }) })
    .sort({ revisionNumber: -1 }).lean();
  if (session) query.session(session);
  const rows = await query.exec();
  return { items: rows.map(row => dto(row as Row)) };
}

export async function listMaterialSpecifications(actor: PublicUser, materialTypeId: string): Promise<MaterialSpecificationList> {
  const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
  return listDefinitions(materialTypeId, authorized.role === "super_admin");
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
      const { id: actorId } = await guard.requireMutationActor(actor, session);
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
      if (command.action === "save_draft") {
        const current = await Definition.findOne({ materialTypeId, status: "draft" }).session(session).lean().exec() as Row | null;
        if ((current?.version ?? 0) !== command.expectedVersion) conflict();
        if (current) await write(current, { fields: command.fields }, command.action);
        else {
          const latest = await Definition.findOne({ materialTypeId }).sort({ revisionNumber: -1 }).session(session).lean().exec() as Row | null;
          const document = {
            _id: `material-specification-${randomUUID()}`, materialTypeId, revisionNumber: Number(latest?.revisionNumber ?? 0) + 1,
            version: 1, status: "draft", fields: command.fields, createdById: actorId, updatedById: actorId,
            createdAt: occurredAt, updatedAt: occurredAt
          };
          await Definition.create([document], { session });
          await record(document._id, command.action, null, dto(document));
        }
      } else {
        const status = command.action === "activate" ? "draft" : "active";
        const current = await Definition.findOne({ _id: command.definitionId, materialTypeId, status,
          version: command.expectedVersion }).session(session).lean().exec() as Row | null;
        if (!current) return conflict();
        if (command.action === "activate") {
          const active = await Definition.findOne({ materialTypeId, status: "active" }).session(session).lean().exec() as Row | null;
          if (active) await write(active, { status: "retired" }, "supersede");
          await write(current, { status: "active" }, command.action);
        } else await write(current, { status: "retired" }, command.action);
      }
      return listDefinitions(materialTypeId, true, session);
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) conflict();
    throw error;
  }
}

function validateFieldValue(field: MaterialSpecificationField, value: string | boolean): string | boolean | undefined {
  if (field.kind === "boolean") return typeof value === "boolean" ? value : undefined;
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (field.kind === "choice") return field.choices?.some(choice => choice.id === value) ? value : undefined;
  if (field.kind === "text") return value;
  try {
    const parsed = parseScaledDecimal(value, decimalScale);
    if (field.minimum !== undefined && parsed < parseScaledDecimal(field.minimum, decimalScale) ||
      field.maximum !== undefined && parsed > parseScaledDecimal(field.maximum, decimalScale)) return undefined;
    return canonicalizeScaledDecimal(value, decimalScale);
  } catch {
    return undefined;
  }
}

/** An existing row may keep its original definition after it has been retired. */
export async function validateMaterialItemSpecification(item: KnowledgeMaterialItem, previous: KnowledgeMaterialItem | undefined,
  session: ClientSession, requireComplete = false): Promise<KnowledgeMaterialItem> {
  const sameType = previous?.materialTypeId === item.materialTypeId;
  const priorSpecification = sameType ? previous?.specification : undefined;
  const specification = item.specification ?? priorSpecification;
  const fail = (fields: Record<string, string>): never => {
    throw new ApiError(422, "INVALID_MATERIAL_SPECIFICATION", "Check the Material specification values.", fields);
  };
  if (!specification) {
    if (!sameType && item.materialTypeId &&
      await Definition.exists({ materialTypeId: item.materialTypeId, status: "active" }).session(session).exec()) {
      fail({ "specification.definitionId": "Use the active specification for this Material type." });
    }
    return item;
  }
  const allowedStatus = priorSpecification?.definitionId === specification.definitionId ? ["active", "retired"] : ["active"];
  const definition = await Definition.findOne({ _id: specification.definitionId, materialTypeId: item.materialTypeId,
    status: { $in: allowedStatus } }).session(session).lean().exec() as Row | null;
  if (!definition) return fail({ "specification.definitionId": "Choose a valid specification for this Material type." });
  const declared = new Map(dto(definition).fields.map(field => [field.id, field]));
  const errors: Record<string, string> = {};
  const values: Record<string, string | boolean> = {};
  for (const [id, value] of Object.entries(specification.values)) {
    const field = declared.get(id);
    const validated = field ? validateFieldValue(field, value) : undefined;
    if (validated === undefined) errors[`specification.values.${id}`] = field ? `Enter a valid value for ${field.label}.` : "This field is unavailable.";
    else values[id] = validated;
  }
  if (requireComplete) {
    for (const field of declared.values()) {
      if (field.required && !Object.hasOwn(specification.values, field.id)) errors[`specification.values.${field.id}`] = `${field.label} is required.`;
    }
  }
  if (Object.keys(errors).length) fail(errors);
  return { ...item, specification: { definitionId: specification.definitionId, values } };
}
