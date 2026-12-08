import { createHash, randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import {
  defaultMaterialSignoffTemplate,
  materialSignoffTemplateInputSchema,
  materialSignoffTemplatePublishSchema,
  materialSignoffTemplateScopeSchema,
  validateMaterialSignoffQuestions,
  type MaterialSignoffQuestion,
  type MaterialSignoffTemplate,
  type MaterialSignoffTemplateInput,
  type MaterialSignoffTemplatePublish,
  type MaterialSignoffTemplateScope,
} from "../domain/material-signoff-template.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { MaterialSignoffTemplateModel } from "../models/MaterialSignoffTemplate.js";
import { aiEstimatorKnowledgeActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

interface TemplateRevision extends Omit<MaterialSignoffTemplate, "id"> {
  _id: string;
  scopeKey: string;
  status: "draft" | "published";
  sourceDraftId?: string;
  actorId: string;
  updatedAt: Date;
  idempotencyKey: string;
  commandDigest: string;
}

export interface MaterialSignoffTemplateAdminView extends MaterialSignoffTemplate {
  status: "draft" | "published";
  actorId: string | null;
  updatedAt: string | null;
}

// Within a matching scope prefer Main Line, then Sub Basket, Main Basket and material type.
// Participating dimensions determine a unique candidate at each precedence.
const fields = ["materialTypeId", "mainBasketId", "subBasketId", "mainLineId"] as const;
const scopeKey = (scope: MaterialSignoffTemplateScope) => JSON.stringify(fields.map(field => scope[field] ?? null));
const digest = (command: unknown) => createHash("sha256").update(JSON.stringify(command)).digest("hex");
const conflict = (message: string): never => { throw new ApiError(409, "MATERIAL_SIGNOFF_TEMPLATE_CONFLICT", message); };
const invalid = (message: string): never => { throw new ApiError(400, "VALIDATION_ERROR", message); };

function templateView(revision: TemplateRevision): MaterialSignoffTemplate {
  return { id: revision._id, scope: revision.scope, version: revision.version, questions: revision.questions };
}
function adminView(revision: TemplateRevision): MaterialSignoffTemplateAdminView {
  return { ...templateView(revision), status: revision.status, actorId: revision.actorId, updatedAt: revision.updatedAt.toISOString() };
}
function candidateKeys(scope: MaterialSignoffTemplateScope): string[] {
  const keys = new Set<string>();
  for (let combination = (1 << fields.length) - 1; combination >= 0; combination--) {
    keys.add(JSON.stringify(fields.map((field, index) => combination & (1 << index) ? scope[field] ?? null : null)));
  }
  return [...keys];
}

export async function resolveMaterialSignoffTemplate(input: MaterialSignoffTemplateScope, session?: ClientSession): Promise<MaterialSignoffTemplate> {
  const scope = materialSignoffTemplateScopeSchema.parse(input);
  const keys = candidateKeys(scope);
  const query = MaterialSignoffTemplateModel.aggregate<{ _id: string; revision: TemplateRevision }>([
    { $match: { status: "published", scopeKey: { $in: keys } } },
    { $sort: { scopeKey: 1, version: -1 } },
    { $group: { _id: "$scopeKey", revision: { $first: "$$ROOT" } } },
  ]);
  if (session) query.session(session);
  const byScope = new Map((await query.exec()).map(({ _id, revision }) => [_id, revision]));
  for (const key of keys) {
    const revision = byScope.get(key);
    if (revision) return templateView(revision);
  }
  return defaultMaterialSignoffTemplate();
}

export async function listMaterialSignoffTemplates(actor: PublicUser): Promise<MaterialSignoffTemplateAdminView[]> {
  await aiEstimatorKnowledgeActorGuard.requireReadActor(actor);
  // Settings loads the latest draft and the active published version of each scope.
  const latest = await MaterialSignoffTemplateModel.aggregate<{ revision: TemplateRevision }>([
    { $sort: { scopeKey: 1, status: 1, version: -1 } },
    { $group: { _id: { scopeKey: "$scopeKey", status: "$status" }, revision: { $first: "$$ROOT" } } },
    { $sort: { "revision.updatedAt": -1, "revision._id": 1 } },
  ]).exec();
  return [
    { ...defaultMaterialSignoffTemplate(), status: "published", actorId: null, updatedAt: null },
    ...latest.map(({ revision }) => adminView(revision)),
  ];
}

async function assertScope(scope: MaterialSignoffTemplateScope, session: ClientSession) {
  if (scope.mainBasketId && !await AiEstimatorKnowledgeBasketModel.exists({ _id: scope.mainBasketId }).session(session)) {
    invalid("Choose an existing Main Basket.");
  }
  if (scope.subBasketId && !await AiEstimatorKnowledgeSubBasketModel.exists({
    _id: scope.subBasketId, ...(scope.mainBasketId ? { basketId: scope.mainBasketId } : {}),
  }).session(session)) invalid("Choose a Sub Basket in the selected Main Basket.");
  if (scope.mainLineId && !await AiEstimatorKnowledgeMainLineModel.exists({
    _id: scope.mainLineId, status: { $ne: "archived" },
    ...(scope.mainBasketId ? { basketId: scope.mainBasketId } : {}),
    ...(scope.subBasketId ? { subBasketId: scope.subBasketId } : {}),
  }).session(session)) invalid("Choose an available Main Line in the selected basket scope.");
  if (scope.materialTypeId && !await AiEstimatorKnowledgeMaterialOptionModel.exists({
    _id: scope.materialTypeId, kind: "material_type",
  }).session(session)) {
    invalid("Choose a configured material type.");
  }
}

function latest(scope: string, session: ClientSession) {
  return MaterialSignoffTemplateModel.findOne({ scopeKey: scope }).sort({ version: -1 }).session(session).lean<TemplateRevision>().exec();
}

async function replay(scope: string, actor: PublicUser, key: string, commandDigest: string, session: ClientSession) {
  const revision = await MaterialSignoffTemplateModel.findOne({ scopeKey: scope, idempotencyKey: key })
    .session(session).lean<TemplateRevision>().exec();
  if (revision && (revision.actorId !== actor.id || revision.commandDigest !== commandDigest)) {
    return conflict("This template command was already used for different details.");
  }
  return revision ? adminView(revision) : null;
}

async function appendRevision(input: {
  actor: PublicUser;
  audit: AuditService;
  session: ClientSession;
  scope: MaterialSignoffTemplateScope;
  questions: MaterialSignoffQuestion[];
  previousVersion: number;
  idempotencyKey: string;
  commandDigest: string;
  sourceDraftId?: string;
}) {
  const revision: TemplateRevision = {
    _id: `material-signoff-template-${randomUUID()}`,
    scopeKey: scopeKey(input.scope), scope: input.scope, questions: input.questions,
    version: input.previousVersion + 1, status: input.sourceDraftId ? "published" : "draft",
    ...(input.sourceDraftId ? { sourceDraftId: input.sourceDraftId } : {}),
    actorId: input.actor.id, updatedAt: new Date(), idempotencyKey: input.idempotencyKey, commandDigest: input.commandDigest,
  };
  await MaterialSignoffTemplateModel.create([revision], { session: input.session });
  await input.audit.appendInMongoTransaction({
    actorId: input.actor.id,
    action: input.sourceDraftId ? "material_signoff.template_published" : "material_signoff.template_draft_saved",
    entityType: "material_signoff_template", entityId: revision._id,
    occurredAt: revision.updatedAt.toISOString(),
    oldValues: { previousVersion: input.previousVersion || null },
    newValues: { scope: input.scope, version: revision.version,
      ...(input.sourceDraftId ? { sourceDraftId: input.sourceDraftId } : {}) },
  }, input.session);
  return adminView(revision);
}

export async function saveMaterialSignoffTemplate(actor: PublicUser, raw: MaterialSignoffTemplateInput, audit: AuditService) {
  const parsed = materialSignoffTemplateInputSchema.safeParse(raw);
  if (!parsed.success) return invalid("Review the material signoff template and revision.");
  const { scope, expectedVersion, idempotencyKey } = parsed.data;
  const questions = validateMaterialSignoffQuestions(parsed.data.questions);
  const key = scopeKey(scope);
  const commandDigest = digest(["draft", key, expectedVersion, questions]);
  return mongoose.connection.transaction(async session => {
    await aiEstimatorKnowledgeActorGuard.requireMutationActor(actor, session);
    const previous = await replay(key, actor, idempotencyKey, commandDigest, session);
    if (previous) return previous;
    const current = await latest(key, session);
    const baselineVersion = Object.values(scope).some(Boolean) ? 0 : defaultMaterialSignoffTemplate().version;
    if (current ? current.version !== expectedVersion : expectedVersion !== null && expectedVersion !== baselineVersion) {
      return conflict("The material signoff template changed. Reload before saving.");
    }
    await assertScope(scope, session);
    return appendRevision({ actor, audit, session, scope, questions, idempotencyKey, commandDigest,
      previousVersion: current?.version ?? baselineVersion });
  });
}

export async function publishMaterialSignoffTemplate(actor: PublicUser, raw: MaterialSignoffTemplatePublish, audit: AuditService) {
  const parsed = materialSignoffTemplatePublishSchema.safeParse(raw);
  if (!parsed.success) return invalid("Choose the material signoff draft and revision to publish.");
  const { id, expectedVersion, idempotencyKey } = parsed.data;
  const commandDigest = digest(["publish", id, expectedVersion]);
  return mongoose.connection.transaction(async session => {
    await aiEstimatorKnowledgeActorGuard.requireMutationActor(actor, session);
    const draft = await MaterialSignoffTemplateModel.findOne({ _id: id, status: "draft" })
      .session(session).lean<TemplateRevision>().exec();
    if (!draft) throw new ApiError(404, "NOT_FOUND", "Material signoff template draft not found.");
    const previous = await replay(draft.scopeKey, actor, idempotencyKey, commandDigest, session);
    if (previous) return previous;
    const current = await latest(draft.scopeKey, session);
    if (current?._id !== draft._id || draft.version !== expectedVersion) {
      return conflict("The material signoff draft changed. Reload before publishing.");
    }
    await assertScope(draft.scope, session);
    const questions = validateMaterialSignoffQuestions(draft.questions);
    return appendRevision({ actor, audit, session, scope: draft.scope, questions, idempotencyKey,
      commandDigest, previousVersion: draft.version, sourceDraftId: draft._id });
  });
}
