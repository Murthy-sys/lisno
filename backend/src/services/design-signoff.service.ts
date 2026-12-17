import mongoose, { type ClientSession } from "mongoose";
import type { ClientDesignSignoffCommand, ClientDesignSignoffSummary, ClientDesignSignoffView, DesignSignoffCommand, DesignSignoffSummary, DesignSignoffView } from "../contracts/design-signoff.js";
import { hasSubmittedFinalRenders, submittedRenderScope, requiredDesignLayoutTypes } from "../contracts/design-layout-requirements.js";
import { clientDesignSignoffSchema, DESIGN_SIGNOFF_DECLARATION_VERSION, designSignoffDigest, designSignoffSchema } from "../domain/design-signoff.js";
import { ApiError } from "../middleware/errors.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { SalesSurveyInvitationModel } from "../models/SalesSurveyInvitation.js";
import { ClientDesignSignoffModel } from "../models/ClientDesignSignoff.js";
import { DesignPlanReviewRoundModel } from "../models/DesignPlanReviewRound.js";
import { DesignPlanSignoffModel } from "../models/DesignPlanSignoff.js";
import { DesignWorkflowStateModel } from "../models/DesignWorkflowState.js";
import { EstimateModel } from "../models/Estimate.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { assertMaterialsForDesignerSignoff } from "./material-signoff-order.service.js";

type Row = Record<string, any>;
const conflict = (code: string, message: string): never => { throw new ApiError(409, code, message); };
const missing = (): never => { throw new ApiError(404, "DESIGN_SIGNOFF_UNAVAILABLE", "This design signoff is unavailable for your access."); };
function summary(row: Row): DesignSignoffSummary {
  return { id: String(row._id), reviewRoundId: row.reviewRoundId, designPlanVersion: row.designPlanVersion,
    designScopeRevision: row.designScopeRevision ?? null, sourceDigest: row.sourceDigest,
    signerId: row.signerId, signerName: row.signerName, signedAt: new Date(row.signedAt).toISOString(),
    declarationVersion: row.declarationVersion, note: row.note ?? null };
}

/** Caller must authorize the project before serializing this projection. This function never writes. */
export async function readDesignSignoff(projectId: string, session?: ClientSession, actor?: Pick<PublicUser, "id" | "role">): Promise<DesignSignoffView> {
  // A Mongo session cannot run parallel operations inside a transaction.
  const project = await ProjectModel.findById(projectId).session(session ?? null).lean();
  const estimates = await EstimateModel.find({ projectId }).limit(2).session(session ?? null).lean();
  const latest = await DesignPlanSignoffModel.findOne({ projectId }).sort({ signedAt: -1, _id: -1 }).session(session ?? null).lean();
  const estimate = estimates.length === 1 ? estimates[0] as Row : null;
  const view: DesignSignoffView = { projectId, estimateId: estimate ? String(estimate._id) : null,
    state: "awaiting_client_approval", responsibleDesigner: null, source: null, clientApproval: null,
    signoff: latest ? summary(latest) : null, canSignOff: false, procurementAllowed: false, blockers: [] };
  const block = (state: DesignSignoffView["state"], code: string, message: string) => {
    view.state = state; view.blockers.push({ code, message }); return view;
  };
  if (!project || !estimate) return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "Reconcile the project's approved design source before designer signoff.");
  const designer = estimate.designPlanDesignerId ? await UserModel.findOne({ _id: estimate.designPlanDesignerId, role: "designer", active: true, deletedAt: null })
    .select({ _id: 1, name: 1 }).session(session ?? null).lean() : null;
  if (designer) view.responsibleDesigner = { id: String(designer._id), name: String(designer.name) };
  if (estimate.status === "client_approved" && estimate.designPlanStatus === "in_progress" && estimate.renderPreparationLayoutVersion === estimate.designPlanVersion)
    return block("awaiting_designer_renders", "DESIGN_FINAL_RENDERS_REQUIRED", "Create and submit final renders for Client review.");
  if (estimate.status !== "client_approved" || estimate.designPlanStatus !== "approved") return block(latest ? "stale" : "awaiting_client_approval",
    "DESIGN_CLIENT_APPROVAL_REQUIRED", "Client approval of the current required designs is required before designer signoff.");
  const round = await DesignPlanReviewRoundModel.findOne({ estimateId: estimate._id, projectId,
    designPlanVersion: estimate.designPlanVersion, status: "approved", decision: "approve" }).session(session ?? null).lean() as Row | null;
  if (!round || !round.decidedById || !round.decidedAt || !Number.isFinite(new Date(round.decidedAt).getTime()) ||
    !Array.isArray(round.submittedRevisionIds) || !round.submittedRevisionIds.length || !Array.isArray(round.attachments) || !round.attachments.length ||
    round.attachments.some((a: Row) => typeof a.uploadId !== "string" || !a.uploadId || typeof a.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(a.sha256)))
    return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "The Client-approved design evidence needs reconciliation.");
  const lifecycle = estimate.estimation;
  if ([2, 3].includes(project.estimationWorkflowVersion) && (lifecycle?.workflowVersion !== project.estimationWorkflowVersion ||
    lifecycle.approvedDesignScopeRevision !== lifecycle.designScopeRevision || round.designScopeRevision !== lifecycle.designScopeRevision ||
    project.estimationWorkflowVersion === 3 && (lifecycle.designApproval?.reviewRoundId !== round._id || lifecycle.designApproval?.designPlanVersion !== estimate.designPlanVersion)))
    return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "Approve the current design scope before designer signoff.");
  const workflow = await DesignWorkflowStateModel.findById(projectId).select({ executionChoice: 1 }).session(session ?? null).lean();
  if (workflow?.executionChoice && (!["option_1", "option_2"].includes(workflow.executionChoice.optionId) ||
    workflow.executionChoice.definitionVersion !== 1 || !workflow.executionChoice.historyEventId)) {
    return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "The current Design requirements need reconciliation.");
  }
  const layout = round.designLayoutSnapshot;
  if (layout) {
    const choice = workflow?.executionChoice;
    if (!choice || layout.choice?.historyEventId !== choice.historyEventId || layout.choice?.optionId !== choice.optionId ||
      requiredDesignLayoutTypes(choice.optionId).some(type => !layout.requiredTypes?.includes(type) || !layout.layouts?.some((entry: Row) =>
        entry.layoutType === type && entry.revisionIds?.length && entry.revisionIds.every((id: string) => round.submittedRevisionIds.includes(id)) &&
        round.attachments.some((attachment: Row) => attachment.uploadId === entry.sourceUploadId && attachment.layoutType === type))))
      return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "The approved layouts do not match the project's current Design requirements.");
  }
  if (!layout && workflow?.executionChoice && requiredDesignLayoutTypes(workflow.executionChoice.optionId)
    .some(type => !round.attachments.some((attachment: Row) => attachment.layoutType === type))) {
    return block("source_issue", "DESIGN_SIGNOFF_SOURCE_ISSUE", "The historical review does not identify every required layout. Reconcile the layout evidence before preparing final renders or recording signoff.");
  }
  const sourceDigest = designSignoffDigest({ projectId, estimateId: String(estimate._id), reviewRoundId: String(round._id),
    designPlanVersion: round.designPlanVersion, designScopeRevision: round.designScopeRevision ?? null,
    ...(round.originalRenderPdfUploadId ? { originalRenderPdfUploadId: round.originalRenderPdfUploadId } : {}),
    requirementsVersion: project.estimateRequirementsVersion ?? null, designLayoutSnapshot: layout ?? null,
    currentLayoutChoice: workflow?.executionChoice ?? null, designRequirementsReadiness: round.designRequirementsReadiness ?? null,
    planManifestHash: round.planManifestHash ?? null, planDocuments: round.planDocuments ?? [],
    ...(round.legacyRenderDecisionSha256 ? { legacyRenderDecisionSha256: round.legacyRenderDecisionSha256 } : {}),
    submittedRevisionIds: round.submittedRevisionIds, attachments: round.attachments.map((a: Row) => ({ uploadId: a.uploadId, sha256: a.sha256, layoutType: a.layoutType ?? null })) });
  const assignmentDigest = designSignoffDigest({ designerId: estimate.designPlanDesignerId ?? null, assignedAt: estimate.designPlanAssignedAt ?? null,
    primaryDesignerId: project.primaryDesignerId ?? null, designTeamVersion: project.designTeamVersion ?? 0 });
  view.source = { reviewRoundId: String(round._id), designPlanVersion: Number(round.designPlanVersion), designScopeRevision: round.designScopeRevision ?? null,
    designLifecycleVersion: Number(estimate.designLifecycleVersion ?? 0), sourceDigest, assignmentDigest };
  const current = latest?.sourceDigest === sourceDigest ? latest : await DesignPlanSignoffModel.findOne({ projectId, sourceDigest }).session(session ?? null).lean();
  if (current && !current.clientSignoffId) {
    view.signoff = summary(current); view.state = "signed_off"; view.procurementAllowed = true; return view;
  }
  const clientSignoff = await ClientDesignSignoffModel.findOne({ projectId, estimateId: estimate._id,
    sourceDigest, signerId: project.clientId }).session(session ?? null).lean();
  view.clientSignoff = clientSignoff ? summarizeClientSignoff(clientSignoff) : null;
  if (view.clientSignoff) {
    const client = await UserModel.findById(view.clientSignoff.signerId).select("name").session(session ?? null).lean();
    view.clientApproval = { at: view.clientSignoff.signedAt, actorId: view.clientSignoff.signerId, actorName: client?.name ?? null, source: "client_portal" };
  }
  if (current?.clientSignoffId && current.clientSignoffId === view.clientSignoff?.id) {
    view.signoff = summary(current); view.state = "signed_off"; view.procurementAllowed = true; return view;
  }
  if (current) return block("source_issue", "DESIGN_SIGNOFF_CLIENT_CHANGED", "The Client changed. Reconcile the approved design scope before new Designer signoff.");
  if (!clientSignoff && (layout || workflow?.executionChoice || project.designWorkflowStages?.length || estimate.renderPreparationLayoutVersion) && (!hasSubmittedFinalRenders(round as Parameters<typeof hasSubmittedFinalRenders>[0]) ||
    !round.originalRenderPdfUploadId && submittedRenderScope(round).uploadIds.length > 0 && !round.legacyRenderDecisionSha256)) {
    view.source = null;
    return block("awaiting_designer_renders", "DESIGN_FINAL_RENDERS_REQUIRED", "Create and submit final renders for Client review.");
  }
  if (!clientSignoff) return block("awaiting_client_signoff", "CLIENT_DESIGN_SIGNOFF_REQUIRED", "Awaiting Client signoff after render review.");
  if (!designer || project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== estimate.designPlanDesignerId)
    return block("source_issue", "DESIGN_SIGNOFF_ASSIGNMENT_REQUIRED", "Reconcile the responsible Designer assignment before signoff.");
  if (project.status === "completed") return block(latest ? "stale" : "awaiting_designer_signoff",
    "PROJECT_COMPLETED", "Completed projects are read-only.");
  view.canSignOff = actor?.role === "designer" && actor.id === String(designer._id);
  return block(latest ? "stale" : "awaiting_designer_signoff", "DESIGN_SIGNOFF_REQUIRED", "Awaiting designer signoff before Procurement can proceed.");
}

/** Serialize every new Procurement mutation against concurrent design/source changes. */
export async function assertDesignSignoffForProcurement(projectId: string, session: ClientSession): Promise<DesignSignoffView> {
  if (!session.inTransaction()) throw new Error("Designer signoff enforcement requires a transaction.");
  const view = await readDesignSignoff(projectId, session);
  if (!view.procurementAllowed || !view.source || !view.estimateId) conflict(view.blockers[0]?.code ?? "DESIGN_SIGNOFF_REQUIRED", view.blockers.map(b => b.message).join(" ") || "Awaiting designer signoff.");
  await fenceSource(view, session);
  return view;
}

export async function fenceSource(view: DesignSignoffView, session: ClientSession) {
  const source = view.source!;
  const estimate = await EstimateModel.updateOne({ _id: view.estimateId, projectId: view.projectId, designPlanStatus: "approved",
    designPlanVersion: source.designPlanVersion, ...(source.designLifecycleVersion === 0 ? { $or: [{ designLifecycleVersion: 0 }, { designLifecycleVersion: { $exists: false } }] } : { designLifecycleVersion: source.designLifecycleVersion }) },
  { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
  const project = await ProjectModel.updateOne({ _id: view.projectId }, { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
  if (estimate.matchedCount !== 1 || project.matchedCount !== 1) conflict("DESIGN_SIGNOFF_SOURCE_CHANGED", "The design changed. Refresh before continuing.");
}

export async function signOffDesign(input: { actor: PublicUser; projectId: string; command: DesignSignoffCommand; audit: AuditService; now?: () => Date;
  release: (estimate: Row, at: Date, session: ClientSession) => Promise<void> }): Promise<DesignSignoffView> {
  const parsed = designSignoffSchema.safeParse(input.command);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Confirm the current approved design and provide valid signoff details.");
  const command = parsed.data;
  const commandDigest = designSignoffDigest(command);
  return mongoose.connection.transaction(async session => {
    await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, session });
    const actor = await UserModel.findOne({ _id: input.actor.id, role: "designer", active: true, deletedAt: null }).session(session).lean();
    const estimate = await EstimateModel.findOne({ projectId: input.projectId, designPlanDesignerId: input.actor.id }).session(session).lean();
    if (!actor || input.actor.role !== "designer" || !estimate) missing();
    const project = await ProjectModel.findById(input.projectId).session(session).lean();
    if (!project || project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== input.actor.id) missing();
    const previous = await DesignPlanSignoffModel.findOne({ projectId: input.projectId, signerId: input.actor.id, idempotencyKey: command.idempotencyKey }).session(session).lean();
    if (previous) {
      if (previous.commandDigest !== commandDigest) conflict("IDEMPOTENCY_KEY_CONFLICT", "This signoff key was already used for different details.");
      return previous.result as DesignSignoffView;
    }
    if (project.status === "completed") conflict("PROJECT_COMPLETED", "Completed projects are read-only.");
    const view = await readDesignSignoff(input.projectId, session, input.actor);
    const source = view.source;
    if (!source || !view.canSignOff) return conflict(view.blockers[0]?.code ?? "DESIGN_ALREADY_SIGNED_OFF", view.blockers[0]?.message ?? "This approved design already has a designer signoff.");
    if (source.reviewRoundId !== command.expectedReviewRoundId || source.designPlanVersion !== command.expectedDesignPlanVersion ||
      source.designLifecycleVersion !== command.expectedDesignLifecycleVersion || source.sourceDigest !== command.expectedSourceDigest || source.assignmentDigest !== command.expectedAssignmentDigest)
      conflict("DESIGN_SIGNOFF_SOURCE_CHANGED", "The approved design or responsible assignment changed. Refresh before signing.");
    await fenceSource(view, session);
    const materialSignoff = await assertMaterialsForDesignerSignoff(input.projectId, view, session);
    const at = (input.now ?? (() => new Date()))();
    const row = { _id: `design-signoff-${designSignoffDigest({ projectId: input.projectId, sourceDigest: source.sourceDigest })}`,
      projectId: input.projectId, estimateId: String(estimate._id), reviewRoundId: source.reviewRoundId, designPlanVersion: source.designPlanVersion,
      designScopeRevision: source.designScopeRevision, sourceDigest: source.sourceDigest, assignmentDigest: source.assignmentDigest,
      clientSignoffId: view.clientSignoff!.id, signerId: input.actor.id, signerName: String(actor.name), signedAt: at, declarationVersion: DESIGN_SIGNOFF_DECLARATION_VERSION,
      note: command.note || null, idempotencyKey: command.idempotencyKey, commandDigest,
      estimateReviewRoundId: estimate.estimation?.designApproval?.estimateReviewRoundId ?? estimate.estimation?.finalApproval?.reviewRoundId ?? null };
    const result: DesignSignoffView = { ...view, state: "signed_off", canSignOff: false, procurementAllowed: true, blockers: [], signoff: summary(row) };
    await DesignPlanSignoffModel.create([{ ...row, result, ...materialSignoff }], { session });
    await input.audit.appendInMongoTransaction({ actorId: input.actor.id, action: "design_plan_signed_off", entityType: "estimate", entityId: String(estimate._id),
      occurredAt: at.toISOString(), newValues: { projectId: input.projectId, signoffId: row._id, reviewRoundId: source.reviewRoundId, designPlanVersion: source.designPlanVersion } }, session);
    await input.release(estimate, at, session);
    return result;
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
}

function summarizeClientSignoff(row: Row): ClientDesignSignoffSummary {
  return { id: String(row._id), reviewRoundId: row.reviewRoundId, designPlanVersion: row.designPlanVersion,
    designScopeRevision: row.designScopeRevision ?? null, sourceDigest: row.sourceDigest,
    signerId: row.signerId, signedAt: new Date(row.signedAt).toISOString() };
}

function projectClientSignoff(view: DesignSignoffView, canClientSignOff: boolean): ClientDesignSignoffView {
  const { projectId, estimateId, state, source, blockers } = view;
  return { projectId, estimateId, state, blockers, canClientSignOff, clientSignoff: view.clientSignoff ?? null,
    source: source && { reviewRoundId: source.reviewRoundId, designPlanVersion: source.designPlanVersion,
      designScopeRevision: source.designScopeRevision, designLifecycleVersion: source.designLifecycleVersion, sourceDigest: source.sourceDigest } };
}

export async function readLinkedClientProject(actor: Pick<PublicUser, "id" | "role">, projectId: string, session?: ClientSession) {
  if (actor.role !== "client") return missing();
  const user = await UserModel.exists({ _id: actor.id, role: "client", active: true, deletedAt: null }).session(session ?? null);
  const project = await ProjectModel.findOne({ _id: projectId, clientId: actor.id }).select({ status: 1, assignedEstimatorId: 1 }).session(session ?? null).lean();
  if (!user || !project) return missing();
  return project;
}

export async function readClientDesignSignoff(actor: PublicUser, projectId: string): Promise<ClientDesignSignoffView> {
  await readLinkedClientProject(actor, projectId);
  const view = await readDesignSignoff(projectId);
  const previous = await ClientDesignSignoffModel.findOne({ projectId, signerId: actor.id,
    ...(view.source ? { sourceDigest: { $ne: view.source.sourceDigest } } : {}) }).sort({ signedAt: -1, _id: -1 }).lean();
  // Recheck linkage before returning a non-transactional projection.
  const project = await readLinkedClientProject(actor, projectId);
  return { ...projectClientSignoff(view, project.status !== "completed" && view.state === "awaiting_client_signoff"),
    previousClientSignoff: previous ? summarizeClientSignoff(previous) : null };
}

export async function signOffClientDesign(input: { actor: PublicUser; projectId: string; command: ClientDesignSignoffCommand; audit: AuditService; now?: () => Date }): Promise<ClientDesignSignoffView> {
  const parsed = clientDesignSignoffSchema.safeParse(input.command);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Confirm the current approved design before signing off.");
  const command = parsed.data;
  const commandDigest = designSignoffDigest(command);
  return mongoose.connection.transaction(async session => {
    await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, session });
    const project = await readLinkedClientProject(input.actor, input.projectId, session);
    const previous = await ClientDesignSignoffModel.findOne({ projectId: input.projectId, signerId: input.actor.id, idempotencyKey: command.idempotencyKey }).session(session).lean();
    if (previous) {
      if (previous.commandDigest !== commandDigest) conflict("IDEMPOTENCY_KEY_CONFLICT", "This signoff key was already used for different details.");
      return previous.result as ClientDesignSignoffView;
    }
    if (project.status === "completed") conflict("PROJECT_COMPLETED", "Completed projects are read-only.");
    const view = await readDesignSignoff(input.projectId, session);
    const source = view.source;
    if (!source || !view.estimateId || source.reviewRoundId !== command.expectedReviewRoundId ||
      source.designPlanVersion !== command.expectedDesignPlanVersion || source.designLifecycleVersion !== command.expectedDesignLifecycleVersion ||
      source.sourceDigest !== command.expectedSourceDigest) return conflict("DESIGN_SIGNOFF_SOURCE_CHANGED", "The approved design changed. Refresh before signing.");
    if (view.state !== "awaiting_client_signoff") return conflict("CLIENT_DESIGN_SIGNOFF_UNAVAILABLE", "This approved design does not require Client signoff.");
    await fenceSource(view, session);
    const at = (input.now ?? (() => new Date()))();
    const row = { _id: `client-design-signoff-${designSignoffDigest({ projectId: input.projectId, sourceDigest: source.sourceDigest, signerId: input.actor.id })}`,
      projectId: input.projectId, estimateId: view.estimateId, reviewRoundId: source.reviewRoundId,
      designPlanVersion: source.designPlanVersion, designScopeRevision: source.designScopeRevision, sourceDigest: source.sourceDigest,
      signerId: input.actor.id, signedAt: at, idempotencyKey: command.idempotencyKey, commandDigest };
    const clientSignoff = summarizeClientSignoff(row);
    const result = projectClientSignoff({ ...view, state: "awaiting_designer_signoff", blockers: [], clientSignoff }, false);
    await ClientDesignSignoffModel.create([{ ...row, result, salesSurveyVersion: 1, salesSurveyOwnerId: project.assignedEstimatorId ?? null }], { session });
    await SalesSurveyInvitationModel.updateOne({ _id: row._id }, { $setOnInsert: {
      projectId: input.projectId, clientId: input.actor.id, status: "pending", availableAt: at
    } }, { session, upsert: true, runValidators: true });
    await input.audit.appendInMongoTransaction({ actorId: input.actor.id, action: "client_design_signed_off", entityType: "estimate", entityId: view.estimateId,
      occurredAt: at.toISOString(), newValues: { projectId: input.projectId, signoffId: row._id, reviewRoundId: source.reviewRoundId, designPlanVersion: source.designPlanVersion } }, session);
    return result;
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
}
