import { FURNITURE_VISIT_FEE_PAISE } from "../contracts/furniture-visit-fee.js";
import { FURNITURE_DIMENSION_UNITS } from "../contracts/furniture-dimension-units.js";
import { CLIENT_KICKOFF_SIGNOFF_REQUIRED, clientKickoffChecklistInput, validateClientKickoffAnswers } from "../domain/client-kickoff-checklist.js";
import { handoffDesignerId } from "./sales-design-handoff.service.js";
import { HANDOFF_REQUIRED, handoffAcknowledged } from "../domain/sales-design-handoff.js";
import { furnitureMeasurementsSchema, furnitureCountSchema, estimateItemIdSchema, furnitureStoredItemSchema, furnitureStoredSubmissionSchema, personalFurnitureStoredSubmissionSchema, furnitureReviewSchema, validClientFurnitureChoice, currentClientFurnitureSubmission, workflowKickoffFurnitureBlocker } from "../domain/client-kickoff-furniture.js";
import { matchesSpacePlanningCompletion, type WorkflowSpacePlanningSource } from "../domain/workflow-space-planning.js";
import { executionChoiceDataSchema, executionChoiceIntegrityIssue, projectExecutionChoice } from "../domain/project-execution-choice.js";
import { executionChoiceOption } from "../contracts/project-execution-choice.js";
import { assertDesignRequirementsSubmissionAllowed } from "./design-requirements.service.js";
import { furnitureUomCreateSchema, type FurnitureUomCreateInput } from "../domain/workflow-uoms.js";
import { normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import type { WorkflowEstimateRoomContext } from "../domain/workflow-estimate-items.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CALENDAR_DAY_MS as DAY, DESIGN_WORKFLOW_ACTIONS, emptyDesignWorkflowState, WORKFLOW_STAGE_CLOCKS, workflowStageElapsedMs, workflowStageStartAt, workflowStageTimingStartAt, workflowClientKickoffCompleted, workflowDesignStartAt, workflowStagePrerequisiteBlockers, workflowIsPaused, workflowPausedMs, workflowSubmissionBlockers, workflowFurnitureRoomReady, type DesignWorkflowAction, type DesignWorkflowState, type WorkflowStageState, type StoredWorkflowMedia, type WorkflowRoom, type DesignWorkflowHistoryEvent } from "../domain/design-workflow-state.js";
import type { DesignStageType, ProjectDesignWorkflowStage } from "../domain/design-workflow.js";
import { sha256Hex, type StoredEstimateClientResponseProof } from "../domain/estimate-client-review.js";
import { ApiError } from "../middleware/errors.js";
import { RepositoryConflictError, type AppRepository } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import { requireActor, type Clock } from "./workflow.js";
import { isSecondaryMeasurementDesigner, type SecondaryMeasurementDesigner } from "../domain/measurement-ownership.js";
import { projectDesignerHandoff, readDesignerHandoffSource, readInitialEstimateApproval, type DesignerHandoffSource } from "./designer-handoff.service.js";

const keyCollectionScheduleSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("within_48_hours"), expectedAssignmentRevision: z.string().min(1).max(200) }).strict(),
  z.object({ mode: z.literal("chosen_datetime"), scheduledAt: z.string().datetime({ offset: true }), expectedAssignmentRevision: z.string().min(1).max(200) }).strict()
]);

export const workflowActionSchema = z.object({
  expectedVersion: z.coerce.number().int().nonnegative(),
  action: z.enum(DESIGN_WORKFLOW_ACTIONS),
  stageId: z.string().min(1).optional(),
  idempotencyKey: z.string().trim().min(8).max(120),
  note: z.string().trim().max(2000).default(""),
  data: z.preprocess((value) => {
    if (typeof value !== "string") return value;
    try { return JSON.parse(value); } catch { return value; }
  }, z.record(z.unknown()).default({}))
}).strict().superRefine((value, context) => {
  if (value.action !== "key_collection_schedule" && value.action !== "execution_path_select") return;
  const parsed = (value.action === "execution_path_select" ? executionChoiceDataSchema : keyCollectionScheduleSchema).safeParse(value.data);
  if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ ...issue, path: ["data", ...issue.path] });
});
export type WorkflowActionInput = z.infer<typeof workflowActionSchema>;
export type WorkflowCapabilities = { designer: boolean; primaryDesigner?: boolean; secondaryDesigner?: boolean; client: boolean; sales: boolean; finance: boolean; representative: boolean; manager: boolean };
export interface WorkflowAvailableAction { id: DesignWorkflowAction; label: string; actor: "designer" | "client" | "sales" | "finance"; requiresProof: boolean; disabledReason?: string }
const ACTIONS: Record<Exclude<DesignWorkflowAction, "confirm_initial_payment" | "execution_path_select">, { type: DesignStageType; label: string; actor: WorkflowAvailableAction["actor"]; file?: boolean }> = {
  internal_kickoff_complete: { type: "internal_kickoff", label: "Complete Internal Kick off and save", actor: "designer" },
  sales_calendar_accept: { type: "internal_kickoff", label: "Accept calendar meeting", actor: "sales" },
  client_kickoff_request: { type: "client_kickoff", label: "Request Client kickoff", actor: "designer" },
  client_kickoff_schedule: { type: "client_kickoff", label: "Choose meeting date", actor: "client" },
  client_kickoff_checklist_save: { type: "client_kickoff", label: "Save Client Kick off checklist", actor: "designer" },
  client_kickoff_complete: { type: "client_kickoff", label: "Complete Client Kick off", actor: "client" },
  key_collection_schedule: { type: "key_collection", label: "Confirm key collection appointment", actor: "client" },
  keys_handed_over: { type: "key_collection", label: "Confirm keys handed over", actor: "client" },
  keys_received: { type: "key_collection", label: "Confirm keys received", actor: "designer" },
  measurement_assign: { type: "site_measurement", label: "Assign measurement team member", actor: "designer" },
  measurement_access_block: { type: "site_measurement", label: "Report site access unavailable", actor: "client" },
  measurement_access_restore: { type: "site_measurement", label: "Confirm site access restored", actor: "client" },
  measurement_complete: { type: "site_measurement", label: "Complete measurement", actor: "designer" },
  furniture_scope: { type: "existing_furniture_dimensions", label: "Declare existing-furniture requirements", actor: "designer" },
  furniture_request: { type: "existing_furniture_dimensions", label: "Request existing furniture details", actor: "designer" },
  furniture_fee_confirm: { type: "existing_furniture_dimensions", label: "Acknowledge visit fee", actor: "client" },
  furniture_choice: { type: "existing_furniture_dimensions", label: "Confirm existing furniture", actor: "client" },
  furniture_scope_review: { type: "existing_furniture_dimensions", label: "Review existing furniture", actor: "client" },
  furniture_accept: { type: "existing_furniture_dimensions", label: "Accept furniture requirements", actor: "client" },
  furniture_scope_return: { type: "existing_furniture_dimensions", label: "Send back requirements", actor: "client" },
  furniture_upload: { type: "existing_furniture_dimensions", label: "Submit furniture dimensions", actor: "client", file: true },
  furniture_dimensions_approve: { type: "existing_furniture_dimensions", label: "Approve dimensions", actor: "client" },
  furniture_dimensions_return: { type: "existing_furniture_dimensions", label: "Send back dimensions", actor: "client" },
  space_planning_complete: { type: "space_planning_tentative_look_feel", label: "Complete space planning", actor: "designer" },
  furniture_proceed: { type: "existing_furniture_dimensions", label: "Confirm selected rooms can proceed", actor: "client" }
};
function missing(): never { throw new ApiError(404, "NOT_FOUND", "The requested resource was not found."); }
function blocked(reasons: string[]): never { throw new ApiError(409, "DESIGN_WORKFLOW_BLOCKED", reasons.join(" ")); }
export type WorkflowPaymentStatus = "awaiting_estimate_approval" | "awaiting_payment" | "received";
type WorkflowStageContext = { clientKickoffDesigner?: { id: string; name: string; clientName: string; handoffSignedAt: string | null }; salesDesignHandoffRequired?: boolean; designerHandoffSource?: DesignerHandoffSource; spacePlanning?: WorkflowSpacePlanningSource | null; spacePlanningIssue?: string; projectClientId?: string; paymentStatus: WorkflowPaymentStatus; projectId?: string; internalKickoffStageId?: string; furnitureStageId?: string; kickoffFurnitureSourceIssue?: string; furnitureRoomSource?: WorkflowEstimateRoomContext | null; furnitureRoomSourceIssue?: boolean; measurementStageId?: string; measurementOwners?: readonly SecondaryMeasurementDesigner[]; measurementAssignmentReason?: string };
const PAYMENT_APPROVAL_REQUIRED = "The project needs a confirmed approved estimate before Initial payment received can be recorded.";
const PAYMENT_SOURCE_ISSUE = "Reconcile the project's approved estimate source before confirming Initial payment received.";
const KICKOFF_DOCUMENT_UNAVAILABLE = "The submitted Internal Kick off document is unavailable. Contact your Designer to resolve the missing document.";

function submittedInternalKickoffEvent(state: DesignWorkflowState, projectId?: string, stageId?: string) {
  const completedAt = state.stages.internal_kickoff?.completedAt;
  if (!projectId || state.projectId !== projectId || !stageId || !workflowDesignStartAt(state) || !completedAt) return undefined;
  const matches = state.history.filter((event) => event.action === "internal_kickoff_complete" && event.stageId === stageId && event.at === completedAt && event.actorRole === "designer" && !event.onBehalfOfClient &&
    (event.proof || digitalKickoffEvidence(event.data)));
  return matches.length === 1 ? matches[0] : undefined;
}

function digitalKickoffEvidence(data: Record<string, unknown> | undefined) {
  const evidence = data?.salesDesignHandoff as { estimateId?: unknown; version?: unknown; signedAt?: unknown } | undefined;
  return evidence && typeof evidence.estimateId === "string" && evidence.estimateId &&
    typeof evidence.version === "number" && Number.isSafeInteger(evidence.version) && evidence.version > 0
    ? evidence : undefined;
}

function matchingKickoffChecklist(state: DesignWorkflowState, event: DesignWorkflowHistoryEvent) {
  const checklist = state.stages.client_kickoff?.clientKickoffChecklist;
  return checklist?.internalKickoffEventId === event.id ? checklist : undefined;
}

function kickoffChecklistSigned(state: DesignWorkflowState, event: DesignWorkflowHistoryEvent) {
  const checklist = matchingKickoffChecklist(state, event);
  return checklist && checklist.designerSignoff?.version === checklist.version ? checklist : undefined;
}

function paymentBlockingReason(context?: WorkflowStageContext): string {
  return context?.paymentStatus === "awaiting_estimate_approval" ? "Awaiting estimate approval before initial-payment confirmation." : "Awaiting Super Admin confirmation of Initial payment received.";
}

async function paymentApprovalSource(repository: AppRepository, projectId: string) {
  try {
    const source = await repository.findDesignWorkflowRoomContext(projectId);
    return { source, issue: source ? undefined : PAYMENT_APPROVAL_REQUIRED };
  } catch (error) {
    if (!(error instanceof RepositoryConflictError)) throw error;
    return { source: null, issue: PAYMENT_SOURCE_ISSUE };
  }
}

/** Hydrate the recorded pre-approval anchor without writing on reads or inventing a payment. */
export async function hydrateDesignWorkflowState(repository: AppRepository, projectId: string, state: DesignWorkflowState, lock = false) {
  const project = await repository.findProjectById(projectId);
  if (project?.estimationWorkflowVersion !== 2 && project?.estimationWorkflowVersion !== 3) return state;
  const context = await repository.findProjectEstimationContext(projectId, lock);
  state.estimationWorkflowVersion = project.estimationWorkflowVersion;
  if (project.estimationWorkflowVersion === 3) {
    state.quotationLocked = context?.currentQuotationApproved === true &&
      context.currentQuotationApproval?.designScopeRevision === context.designScopeRevision;
    state.furnitureVisitFeeRevision = context?.furnitureVisitFeeRevision === true;
    state.furnitureVisitFeeAccepted = context?.furnitureVisitFeeAccepted === true;
    state.designApprovalLocked = Boolean(state.quotationLocked && context?.designApproval &&
      context.designApproval.designScopeRevision === context.designScopeRevision &&
      context.designApproval.estimateReviewRoundId === context.currentQuotationApproval?.reviewRoundId);
    if (!state.designStartedAt && context?.quotationApprovedAt && state.quotationLocked) state.designStartedAt = context.designStartedAt ?? context.quotationApprovedAt;
  } else if (!state.designStartedAt && context?.preApprovedAt) state.designStartedAt = state.initialPaymentAt ?? context.preApprovedAt;
  return state;
}

export async function projectInitialPayment(repository: AppRepository, projectId: string, state: DesignWorkflowState, canConfirm: boolean, actorRole?: string) {
  const project = await repository.findProjectById(projectId);
  const collaborative = project?.estimationWorkflowVersion === 2 || project?.estimationWorkflowVersion === 3;
  const lifecycle = collaborative ? await repository.findProjectEstimationContext(projectId) : null;
  const effectiveApproval = project?.estimationWorkflowVersion === 3 ? lifecycle?.currentQuotationApproval : lifecycle?.finalApproval;
  const designReviewRoundId = project?.estimationWorkflowVersion === 3 ? lifecycle?.designApproval?.reviewRoundId : lifecycle?.finalApproval?.designReviewRoundId;
  const approvedSource = effectiveApproval && (project?.estimationWorkflowVersion !== 3 || lifecycle?.quotationLocked &&
    lifecycle.designApproval?.estimateReviewRoundId === effectiveApproval.reviewRoundId && lifecycle.designApproval.designScopeRevision === lifecycle.designScopeRevision);
  const exactReceipt = Boolean(effectiveApproval && state.initialPaymentEstimateId === lifecycle?.estimateId &&
    state.initialPaymentEstimateVersion === effectiveApproval.estimateVersion && state.initialPaymentReviewRoundId === effectiveApproval.reviewRoundId &&
    state.initialPaymentDesignReviewRoundId === designReviewRoundId && approvedSource);
  const metadata = collaborative ? { workflowVersion: project!.estimationWorkflowVersion, designStartedAt: state.designStartedAt ?? null,
    existingReceiptAt: state.initialPaymentAt, requiresAttestation: Boolean(state.initialPaymentAt && !exactReceipt) } : {};
  if (state.initialPaymentAt && (!collaborative || exactReceipt)) return { ...metadata, confirmedAt: state.initialPaymentAt, canConfirm: false, version: state.version, status: "received" as WorkflowPaymentStatus };
  const { source, issue } = collaborative
    ? approvedSource && effectiveApproval ? { source: { estimateId: lifecycle!.estimateId, estimateVersion: effectiveApproval.estimateVersion }, issue: undefined } : { source: null, issue: project?.estimationWorkflowVersion === 3 ? "Awaiting the current approved quotation and Client design approval." : "Awaiting Client final estimate approval after design completion." }
    : await paymentApprovalSource(repository, projectId);
  return { ...metadata, confirmedAt: null, canConfirm: canConfirm && Boolean(source) && (!collaborative || actorRole === "super_admin"), version: state.version, status: (source ? "awaiting_payment" : "awaiting_estimate_approval") as WorkflowPaymentStatus, ...(issue ? { issue } : {}) };
}

export async function requireDesignWorkflowScope(repository: AppRepository, actor: PublicUser, projectId: string, allowFinance = false) {
  const user = await requireActor(repository, actor);
  if (user.deletedAt) missing();
  const project = await repository.findProjectById(projectId);
  if (!project) missing();
  const representative = user.role === "super_admin" || user.role === "admin" && Boolean(await repository.findActiveProjectAccessGrant(user.id, projectId, "projects").then((grant) => grant?.source === "admin_initiator" && grant.active));
  const designer = user.role === "designer" && (project.estimationWorkflowVersion === 3
    ? project.primaryDesignerId === user.id || project.secondaryDesignerIds?.includes(user.id) === true
    : project.assignedDesignerIds.includes(user.id) || project.initiatingDesignerId === user.id);
  const primaryDesigner = designer && project.primaryDesignerId === user.id;
  const secondaryDesigner = isSecondaryMeasurementDesigner(project, user);
  const client = user.role === "client" && project.clientId === user.id;
  const sales = user.role === "estimator_sales" && project.assignedEstimatorId === user.id;
  const finance = user.role === "finance_head" || user.role === "super_admin";
  const manager = user.role === "design_head" || user.role === "design_manager" && project.managerId === user.id;
  if (!(representative || designer || client || sales || manager || allowFinance && finance)) missing();
  return { project, capabilities: { designer, primaryDesigner, secondaryDesigner, client: client || representative, sales, finance, representative, manager: manager || representative } };
}

/** Observers can inspect progress but never acquire an existing stage-action capability. */
export async function requireDesignWorkflowReadScope(repository: AppRepository, actor: PublicUser, projectId: string) {
  if (actor.role !== "procurement" && actor.role !== "site_manager") {
    return requireDesignWorkflowScope(repository, actor, projectId);
  }
  const user = await requireActor(repository, actor);
  const project = await repository.findProjectForUserRead(user, projectId);
  if (!project) missing();
  return { project, capabilities: { designer: false, client: false, sales: false,
    finance: false, representative: false, manager: false } };
}
export async function assertDesignWorkflowSubmissionAllowed(repository: AppRepository, projectId: string, options: { lock?: boolean; roomIds?: string[]; phase?: "upload" | "submission" } = {}) {
  const project = await repository.findProjectById(projectId);
  if (!project) missing();
  if (project.estimationWorkflowVersion === 3 && !project.designWorkflowStages?.length)
    blocked(["The quotation workflow is missing its configured design stages. Reconcile the project workflow before uploading or submitting designs."]);
  const readiness = options.phase === "upload" ? undefined : await assertDesignRequirementsSubmissionAllowed(repository, projectId, options.lock ?? false);
  const designRequirementsReadiness = readiness?.entries.length ? readiness : undefined;
  if (!project.designWorkflowStages) return designRequirementsReadiness;
  const state = await hydrateDesignWorkflowState(repository, projectId, await repository.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId), options.lock ?? false);
  const reasons = workflowSubmissionBlockers(state, options.roomIds, options.phase);
  const furniture = state.stages.existing_furniture_dimensions;
  if (options.phase !== "upload" && furniture?.acceptedAt) {
    const stageId = project.designWorkflowStages.find(stage => stage.type === "existing_furniture_dimensions")?.id;
    const context = await repository.findDesignWorkflowRoomContext(projectId, true).catch((error: unknown) => {
      if (error instanceof RepositoryConflictError) blocked(["The project approved estimate source must be reconciled before submission."]);
      throw error;
    });
    if (!furnitureConfirmationMatchesScope(state, stageId, context)) {
      const review = stageId && furnitureScopeReview(state, stageId, context, project.clientId);
      reasons.push(review && review.status !== "source_issue"
        ? "Awaiting Client furniture confirmation. The Client can review the current approved estimate in Existing furniture."
        : "The approved estimate no longer matches this furniture confirmation. Reconcile the project approved source before submitting.");
    }
    if (state.estimationWorkflowVersion === 3) {
      if (!stageId || furnitureRequirementsSubmission(state, stageId).kind !== "client" ||
        furniture.rooms?.some(room => room.dimensions && !currentFurnitureSubmission(state, stageId, room))) {
        reasons.push("The current Client furniture confirmation or measurement evidence is unavailable. Reconcile it before design submission.");
      }
    }
  }
  if (reasons.length) blocked(reasons);
  if (options.lock) {
    try { await repository.saveDesignWorkflowState(projectId, state.version, state); }
    catch (error) { if (error instanceof RepositoryConflictError) blocked(["The workflow changed. Refresh before submitting."]); throw error; }
  }
  return designRequirementsReadiness;
}
function kickoffChoiceBlocker(state: DesignWorkflowState, linkedClient: boolean): string | null {
  const issue = executionChoiceIntegrityIssue(state);
  if (issue || state.executionChoice) return issue;
  return linkedClient ? "Choose an execution option before Client kickoff." : "Awaiting the Client’s execution choice.";
}
function allowed(state: DesignWorkflowState, action: keyof typeof ACTIONS, at: number, actorId?: string): boolean {
  // Scheduling has its own initial-approval/assignment gate and dedicated Client UI.
  if (action === "key_collection_schedule") return false;
  if (action === "furniture_fee_confirm") {
    const request = state.stages.existing_furniture_dimensions?.clientFurnitureRequest;
    return state.estimationWorkflowVersion === 3 && request?.hasFurniture === true &&
      request.needsAssistance === true && !state.furnitureVisitFeeAccepted && Boolean(request.responseEventId);
  }
  const feeRevisionAllowsKickoff = state.furnitureVisitFeeRevision &&
    (action.startsWith("furniture_") || action.startsWith("client_kickoff_"));
  if (state.estimationWorkflowVersion === 3 && !state.quotationLocked && !feeRevisionAllowsKickoff) return false;
  if (!workflowDesignStartAt(state)) return false;
  if (state.estimationWorkflowVersion === 3 && action.startsWith("furniture_")) {
    if (state.designApprovalLocked) return false;
    const furniture = state.stages.existing_furniture_dimensions;
    const request = furniture?.clientFurnitureRequest;
    if (action === "furniture_request") return false;
    if (action === "furniture_scope_review") return state.quotationLocked === true && Boolean(furniture?.acceptedAt);
    if (action === "furniture_choice") return request?.hasFurniture == null && !furniture?.completedAt && Boolean(workflowStageStartAt(state, "client_kickoff", at) || workflowClientKickoffCompleted(state));
    if (action === "furniture_upload") return Boolean(request?.hasFurniture && furniture?.acceptedAt && !furniture.completedAt &&
      (!request.needsAssistance || request.assistanceFeePaise !== null || state.furnitureVisitFeeAccepted) &&
      furniture.rooms?.some(room => room.required && (!room.dimensions || room.dimensions.status === "changes_requested")));
    if (action === "furniture_dimensions_approve") return Boolean(request?.hasFurniture && furniture?.rooms?.some(room => room.dimensions?.status === "pending"));
    if (action === "furniture_dimensions_return") return Boolean(request?.hasFurniture && furniture?.rooms?.some(room =>
      room.dimensions?.status === "pending" || room.dimensions?.status === "approved" && room.dimensions.provenance === "client_self"));
    return false;
  }
  if (action === "furniture_request" || action === "furniture_choice" || action === "furniture_scope_review") return false;
  const paused = workflowIsPaused(state);
  if (action === "measurement_access_restore") return paused;
  if (action !== "sales_calendar_accept" && !workflowStageStartAt(state, ACTIONS[action].type, at)) return false;
  if (paused && action === "measurement_complete") return false;
  const internal = state.stages.internal_kickoff ?? {};
  const kickoff = state.stages.client_kickoff ?? {};
  const keys = state.stages.key_collection ?? {};
  const measurement = state.stages.site_measurement ?? {};
  const furniture = state.stages.existing_furniture_dimensions ?? {};
  switch (action) {
    case "internal_kickoff_complete": return !internal.completedAt;
    case "sales_calendar_accept": return !internal.calendarAcceptedAt;
    case "client_kickoff_request": return !workflowClientKickoffCompleted(state) && !kickoff.requestedAt;
    case "client_kickoff_schedule": return Boolean(kickoff.requestedAt && !workflowClientKickoffCompleted(state));
    case "client_kickoff_checklist_save": return !workflowClientKickoffCompleted(state);
    case "client_kickoff_complete": return !workflowClientKickoffCompleted(state);
    case "keys_handed_over": return !keys.handedOverAt;
    case "keys_received": return !keys.receivedAt;
    case "measurement_assign": return state.estimationWorkflowVersion !== 3 && !measurement.completedAt;
    case "measurement_access_block": return !measurement.completedAt && !paused;
    case "measurement_complete": return !measurement.completedAt && (state.estimationWorkflowVersion === 3 || Boolean(measurement.assignedDesignerId) && (!actorId || measurement.assignedDesignerId === actorId));
    case "furniture_scope": return !furniture.acceptedAt && !furniture.completedAt;
    case "furniture_accept":
    case "furniture_scope_return": return Boolean(furniture.rooms) && !furniture.acceptedAt && !furniture.completedAt && !furniture.scopeReturn;
    case "furniture_upload": return Boolean(furniture.acceptedAt) && !furniture.completedAt && Boolean(furniture.rooms?.some((room) => room.required && (!room.dimensions || room.dimensions.status === "changes_requested")));
    case "furniture_dimensions_approve":
    case "furniture_dimensions_return": return Boolean(furniture.acceptedAt) && !furniture.completedAt && Boolean(furniture.rooms?.some((room) => room.dimensions?.status === "pending"));
    case "space_planning_complete": return false;
    case "furniture_proceed": return false;
  }
}

function workflowActionActor(state: DesignWorkflowState, action: keyof typeof ACTIONS, capabilities: WorkflowCapabilities): WorkflowAvailableAction["actor"] | null {
  if (action === "key_collection_schedule") return capabilities.client && !capabilities.representative ? "client" : null;
  if (state.estimationWorkflowVersion === 3) {
    if (action === "measurement_assign") return null;
    if (action === "measurement_complete") return capabilities.secondaryDesigner ? "designer" : null;
  }
  if (state.estimationWorkflowVersion === 3 && action.startsWith("furniture_")) {
    if (action === "furniture_request") return null;
    if (capabilities.representative) return null;
    if (action === "furniture_choice" || action === "furniture_scope_review" || action === "furniture_fee_confirm" || action === "furniture_dimensions_approve") return "client";
    if (action === "furniture_upload") return state.stages.existing_furniture_dimensions?.clientFurnitureRequest?.needsAssistance ? "designer" : "client";
    if (action === "furniture_dimensions_return") return capabilities.primaryDesigner ? "designer" : "client";
    return null;
  }
  return action === "furniture_upload" && capabilities.designer ? "designer" : ACTIONS[action].actor;
}

function workflowActionNeedsProof(state: DesignWorkflowState, action: keyof typeof ACTIONS, actionActor: WorkflowAvailableAction["actor"], capabilities: WorkflowCapabilities): boolean {
  if (state.estimationWorkflowVersion === 3 && action.startsWith("furniture_")) return action === "furniture_upload" && actionActor === "designer";
  return Boolean(ACTIONS[action].file || actionActor === "client" && capabilities.representative);
}
export function workflowAvailableActions(state: DesignWorkflowState, type: DesignStageType, capabilities: WorkflowCapabilities, at: number, actorId?: string, context?: WorkflowStageContext): WorkflowAvailableAction[] {
  const choiceBlocked = type === "client_kickoff" && kickoffChoiceBlocker(state, capabilities.client && !capabilities.representative);
  const review = type === "existing_furniture_dimensions" && context?.furnitureStageId
    ? projectedFurnitureReview(state, context.furnitureStageId, context) : undefined;
  return Object.entries(ACTIONS).flatMap(([id, definition]) => {
    if (choiceBlocked && id !== "client_kickoff_checklist_save") return [];
    const actionActor = workflowActionActor(state, id as keyof typeof ACTIONS, capabilities);
    if (definition.type !== type || !actionActor || !capabilities[actionActor]) return [];
    if (id === "furniture_scope_review" && (!review || review.status === "source_issue" || actorId !== context?.projectClientId)) return [];
    if (review && id.startsWith("furniture_") && id !== "furniture_scope_review") return [];
    if ((id === "keys_handed_over" || id === "keys_received") && context?.designerHandoffSource?.evidence.acceptedRequest) {
      const keys = state.stages.key_collection;
      if (context.designerHandoffSource.issue || !keys?.appointment && !keys?.handedOverAt && !keys?.receivedAt) return [];
      if (id === "keys_received" && actorId !== context.designerHandoffSource.designer?.id) return [];
    }
    if (state.estimationWorkflowVersion === 3 && id === "furniture_dimensions_return" && actionActor === "designer" &&
      !state.stages.existing_furniture_dimensions?.rooms?.some(room => room.dimensions?.provenance === "client_self" && room.dimensions.status === "approved")) return [];
    if (state.estimationWorkflowVersion === 3 && id === "furniture_dimensions_return" && actionActor === "client" &&
      !state.stages.existing_furniture_dimensions?.rooms?.some(room => room.dimensions?.provenance === "designer_assisted" && room.dimensions.status === "pending")) return [];
    let disabledReason: string | undefined;
    if (id === "internal_kickoff_complete") {
      if (state.stages.internal_kickoff?.completedAt) return [];
      if (state.estimationWorkflowVersion === 3 && !state.quotationLocked) disabledReason = "Awaiting Client approval of the Designer-revised quotation.";
      else if (!workflowDesignStartAt(state)) disabledReason = state.estimationWorkflowVersion === 2 ? "Awaiting Client pre-estimate approval before design starts." : paymentBlockingReason(context);
      else if (context?.salesDesignHandoffRequired) disabledReason = HANDOFF_REQUIRED;
    } else if (!allowed(state, id as keyof typeof ACTIONS, at, actorId)) return [];
    if (id === "client_kickoff_checklist_save" || id === "client_kickoff_complete") {
      const submitted = submittedInternalKickoffEvent(state, context?.projectId, context?.internalKickoffStageId);
      if (id === "client_kickoff_checklist_save") {
        if (!actorId || actorId !== context?.clientKickoffDesigner?.id || !submitted || submitted.proof || kickoffChecklistSigned(state, submitted)) return [];
      } else {
        if (submitted && !submitted.proof && capabilities.representative) return [];
        disabledReason = submitted && !submitted.proof && !kickoffChecklistSigned(state, submitted) ? CLIENT_KICKOFF_SIGNOFF_REQUIRED
          : context?.kickoffFurnitureSourceIssue ?? workflowKickoffFurnitureBlocker(state, context?.furnitureStageId) ?? undefined;
        if (!disabledReason && !submitted) disabledReason = KICKOFF_DOCUMENT_UNAVAILABLE;
      }
    }
    const label = id === "furniture_scope" && state.stages.existing_furniture_dimensions?.rooms ? "Edit furniture requirements" : id === "furniture_upload" && state.stages.existing_furniture_dimensions?.rooms?.some((room) => room.dimensions?.status === "changes_requested") ? "Resubmit returned dimensions" : definition.label;
    return [{ id: id as keyof typeof ACTIONS, label, actor: actionActor, requiresProof: workflowActionNeedsProof(state, id as keyof typeof ACTIONS, actionActor, capabilities), ...(disabledReason ? { disabledReason } : {}) }];
  });
}
function dateField(data: Record<string, unknown>, key: string, at: number, future: boolean, optional = false): string | undefined {
  if (optional && data[key] === undefined) return undefined;
  const value = z.string().datetime({ offset: true }).safeParse(data[key]);
  if (!value.success || (future ? Date.parse(value.data) < at : Date.parse(value.data) > at)) throw new ApiError(400, "INVALID_WORKFLOW_DATE", future ? "Choose a current or future meeting date." : "A completed meeting cannot have a future date.");
  return value.data;
}
function checkData(data: Record<string, unknown>, fields: string[]) {
  if (Object.keys(data).some((key) => !fields.includes(key))) throw new ApiError(400, "INVALID_WORKFLOW_ACTION", "This action contains unsupported fields.");
}
const configuredFurnitureUom = { uomId: z.string().trim().min(1).max(128) };
const linearFurnitureUnit = { dimensionUnit: z.enum(FURNITURE_DIMENSION_UNITS) };
const furnitureInputIdentity = { estimateItemId: estimateItemIdSchema };
const furnitureInputItemSchema = z.union([
  furnitureMeasurementsSchema.extend({ ...furnitureInputIdentity, ...linearFurnitureUnit }).strict(),
  furnitureMeasurementsSchema.extend({ ...furnitureInputIdentity, ...configuredFurnitureUom }).strict(),
  furnitureCountSchema.extend({ ...furnitureInputIdentity, ...configuredFurnitureUom }).strict()
]);
const furnitureUploadSchema = z.object({ rooms: z.array(z.object({ roomId: z.string().min(1), items: z.array(furnitureInputItemSchema).min(1) }).strict()).min(1).max(100) }).strict();
const furnitureReturnedZeroValueResolutionSchema = z.object({ resolveReturnedZeroValueRoomIds: z.array(z.string().min(1)).min(1).max(100) }).strict();
const personalFurnitureIdentity = { id: z.string().trim().min(1).max(128), name: z.string().trim().min(1).max(240) };
const personalFurnitureItemSchema = z.union([
  furnitureMeasurementsSchema.extend({ ...personalFurnitureIdentity, ...linearFurnitureUnit }).strict(),
  furnitureMeasurementsSchema.extend({ ...personalFurnitureIdentity, ...configuredFurnitureUom }).strict(),
  furnitureCountSchema.extend({ ...personalFurnitureIdentity, ...configuredFurnitureUom }).strict()
]);
const personalFurnitureUploadSchema = z.object({ confirmed: z.literal(true).optional(),
  rooms: z.array(z.object({ roomId: z.string().min(1), items: z.array(personalFurnitureItemSchema).min(1).max(200) }).strict()).min(1).max(100) }).strict();
const clientFurnitureChoiceSchema = z.object({ hasFurniture: z.boolean(), needsAssistance: z.boolean().optional(), roomIds: z.array(z.string().min(1)).max(100).optional() }).strict();
const furnitureReviewRevision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const furnitureScopeReviewSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("confirm_saved"), expectedScopeRevision: furnitureReviewRevision }).strict(),
  clientFurnitureChoiceSchema.extend({ mode: z.literal("update_details"), expectedScopeRevision: furnitureReviewRevision,
    measurementRoomIds: z.array(z.string().min(1)).max(100).optional() }).strict()
]);

async function applyClientFurnitureAction(input: { repository: AppRepository; projectId: string; state: DesignWorkflowState;
  actor: PublicUser; capabilities: WorkflowCapabilities; action: DesignWorkflowAction; data: Record<string, unknown>;
  note: string; eventId: string; stageId: string; timestamp: string }) {
  const { repository, projectId, state, actor, capabilities, action, data, note, eventId, stageId, timestamp } = input;
  const current = state.stages.existing_furniture_dimensions ??= {};
  const prior = current.clientFurnitureRequest;
  if (action === "furniture_fee_confirm") {
    if (actor.role !== "client" || capabilities.representative || prior?.respondedById !== actor.id) missing();
    if (Object.keys(data).length) throw new ApiError(400, "INVALID_FURNITURE_CHOICE", "Confirm the displayed furniture visit fee.");
    if (!validClientFurnitureChoice(state, stageId) || !current.scopeEstimateId) blocked(["The assistance request could not be verified."]);
    await repository.acceptFurnitureVisitFee(projectId, current.scopeEstimateId, actor.id, eventId, timestamp);
    prior.assistanceFeePaise = FURNITURE_VISIT_FEE_PAISE;
    prior.assistanceFeeEventId = eventId;
    return { responseEventId: prior.responseEventId, assistanceFeePaise: FURNITURE_VISIT_FEE_PAISE };
  }
  const source = await repository.findDesignWorkflowRoomContext(projectId, true);
  if (!source) blocked(["The approved project room source is unavailable."]);
  if (action === "furniture_scope_review") {
    const parsed = furnitureScopeReviewSchema.safeParse(data);
    if (!parsed.success) throw new ApiError(400, "INVALID_FURNITURE_REVIEW", "Review the approved furniture scope and confirm the current details.");
    const review = furnitureScopeReview(state, stageId, source, actor.id);
    if (!review || review.status === "source_issue" || parsed.data.expectedScopeRevision !== source.estimateVersion) {
      blocked(["The approved furniture scope changed. Refresh before reviewing it."]);
    }
    const { mode } = parsed.data;
    if (mode === "confirm_saved" && review.status !== "confirm_saved") {
      blocked(["Update the furniture details for the changed rooms before confirming."]);
    }
    const previousScopeRevision = current.scopeEstimateVersion;
    const previousResponseEventId = prior?.responseEventId;
    const confirmedScope = { mode, previousScopeRevision, previousResponseEventId, estimateId: source.estimateId,
      approvedScopeRevision: source.estimateVersion, affectedRoomIds: review.affectedRoomIds };
    if (parsed.data.mode === "update_details") {
      const { hasFurniture, needsAssistance, roomIds = [], measurementRoomIds = [] } = parsed.data;
      const requiredRooms = new Set(roomIds);
      const updatedRooms = new Set(measurementRoomIds);
      if (hasFurniture ? typeof needsAssistance !== "boolean" || !roomIds.length
        : Boolean(roomIds.length || measurementRoomIds.length || needsAssistance)) {
        throw new ApiError(400, "INVALID_FURNITURE_CHOICE", "Confirm whether you have existing furniture and whether Lisno assistance is needed.");
      }
      if (requiredRooms.size !== roomIds.length || updatedRooms.size !== measurementRoomIds.length ||
        roomIds.some(id => !source.rooms.some(room => room.id === id)) || measurementRoomIds.some(id => !requiredRooms.has(id))) {
        throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Select unique rooms from the current approved estimate.");
      }
      const retainedMeasurements: Array<{ roomId: string; submissionEventId: string; responseEventId: string }> = [];
      const changedRooms = new Set(review.affectedRoomIds);
      const priorVerified = prior?.respondedById === actor.id && validClientFurnitureChoice(state, stageId);
      const retainAssistedFee = priorVerified && hasFurniture && needsAssistance === true && prior.needsAssistance === true;
      const rooms = source.rooms.map(({ id, name }) => {
        const required = requiredRooms.has(id);
        const savedRooms = current.rooms?.filter(room => room.id === id) ?? [];
        const saved = savedRooms[0];
        if (required && savedRooms.length === 1 && saved?.required && priorVerified && prior.needsAssistance === needsAssistance &&
          !changedRooms.has(id) && !updatedRooms.has(id)) {
          const evidence = currentClientFurnitureSubmission(state, stageId, saved);
          if (evidence && typeof evidence.data?.responseEventId === "string") {
            retainedMeasurements.push({ roomId: id, submissionEventId: evidence.id, responseEventId: evidence.data.responseEventId });
            return { ...saved, name };
          }
        }
        return { id, name, required, uploadedAt: null, proceed: false };
      });
      const requestEventId = priorVerified ? prior.requestEventId : undefined;
      const assistanceFeePaise = retainAssistedFee ? prior.assistanceFeePaise : null;
      current.clientFurnitureRequest = {
        ...(requestEventId ? { requestEventId, requestedAt: prior?.requestedAt, requestedById: prior?.requestedById } : {}),
        roomIds, hasFurniture, needsAssistance: hasFurniture ? needsAssistance! : null, assistanceFeePaise,
        respondedAt: timestamp, respondedById: actor.id, responseEventId: eventId
      };
      current.rooms = rooms;
      current.noExistingFurniture = !hasFurniture;
      current.acceptedAt = timestamp;
      delete current.scopeReturn;
      delete current.completedAt;
      Object.assign(confirmedScope, { roomIds, hasFurniture, needsAssistance: current.clientFurnitureRequest.needsAssistance,
        assistanceFeePaise, ...(requestEventId ? { requestEventId } : {}), retainedMeasurements });
    }
    current.scopeEstimateId = source.estimateId;
    current.scopeEstimateVersion = source.estimateVersion;
    current.scopeRoomFingerprints = workflowGeometryFingerprints(source);
    reconcileSiteMeasurementScope(state, source, timestamp);
    return confirmedScope;
  }
  if (action === "furniture_choice") {
    if (actor.role !== "client" || capabilities.representative) missing();
    const parsed = clientFurnitureChoiceSchema.safeParse(data);
    if (!parsed.success || parsed.data.hasFurniture && typeof parsed.data.needsAssistance !== "boolean" ||
      !parsed.data.hasFurniture && (parsed.data.needsAssistance === true || parsed.data.roomIds?.length)) {
      throw new ApiError(400, "INVALID_FURNITURE_CHOICE", "Confirm whether you have existing furniture and whether Lisno assistance is needed.");
    }
    const { hasFurniture, needsAssistance } = parsed.data;
    const roomIds = hasFurniture ? parsed.data.roomIds ?? prior?.roomIds ?? [] : [];
    if (hasFurniture && roomIds.length === 0 || new Set(roomIds).size !== roomIds.length ||
        roomIds.some(id => !source.rooms.some(room => room.id === id))) {
      throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Select the applicable rooms from this project.");
    }
    const assistanceRequested = hasFurniture && needsAssistance === true;
    const assistanceFeePaise = assistanceRequested ? FURNITURE_VISIT_FEE_PAISE : null;
    if (assistanceRequested) {
      await repository.acceptFurnitureVisitFee(projectId, source.estimateId, actor.id, eventId, timestamp);
    }
    const { assistanceFeeEventId: _previousFeeEventId, ...requestHistory } = prior ?? {};
    current.clientFurnitureRequest = { ...requestHistory, hasFurniture, needsAssistance: hasFurniture ? needsAssistance! : null,
      respondedById: actor.id, respondedAt: timestamp, responseEventId: eventId, roomIds, assistanceFeePaise };
    current.scopeEstimateId = source.estimateId; current.scopeEstimateVersion = source.estimateVersion;
    current.scopeRoomFingerprints = workflowGeometryFingerprints(source);
    current.acceptedAt = timestamp; current.noExistingFurniture = !hasFurniture;
    current.rooms = source.rooms.map(room => ({ id: room.id, name: room.name, required: roomIds.includes(room.id), uploadedAt: null, proceed: false }));
    delete current.completedAt; delete current.scopeReturn;
    return { ...parsed.data, roomIds, ...(prior?.requestEventId ? { requestEventId: prior.requestEventId } : {}), assistanceFeePaise };
  }
  const request = prior;
  if (!request || current.scopeEstimateId !== source.estimateId || current.scopeEstimateVersion !== source.estimateVersion ||
    request.roomIds.some(id => !source.rooms.some(room => room.id === id)) || !validClientFurnitureChoice(state, stageId)) blocked(["The furniture confirmation changed. Refresh its project room scope."]);
  if (!request.hasFurniture || !request.responseEventId) blocked(["The Client must confirm existing furniture before submitting measurements."]);
  if (action === "furniture_upload") {
    const parsed = personalFurnitureUploadSchema.safeParse(data);
    if (!parsed.success) throw new ApiError(400, "INVALID_FURNITURE_DIMENSIONS", "Enter personal item names, stable item IDs, and positive dimensions in mm, cm or ft, or a whole count with a configured unit.");
    const self = actor.role === "client";
    if (self ? request.needsAssistance !== false || parsed.data.confirmed !== true : !capabilities.designer || request.needsAssistance !== true || parsed.data.confirmed !== undefined) {
      throw new ApiError(403, "FORBIDDEN", "Only the Client can confirm self-entered dimensions; requested assistance must be submitted by an assigned Designer.");
    }
    const roomIds = parsed.data.rooms.map(room => room.roomId);
    if (new Set(roomIds).size !== roomIds.length || roomIds.some(id => !current.rooms?.some(room => room.id === id && room.required))) {
      throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Choose unique required rooms from the current furniture request.");
    }
    const itemIds = [...parsed.data.rooms.flatMap(room => room.items.map(item => item.id)),
      ...(current.rooms ?? []).filter(room => !roomIds.includes(room.id)).flatMap(room => room.dimensions?.items.map(item => item.id) ?? [])];
    if (new Set(itemIds).size !== itemIds.length) throw new ApiError(400, "INVALID_FURNITURE_DIMENSIONS", "Each personal furniture item must have a unique ID.");
    const rooms = await snapshotFurnitureUnits(repository, parsed.data.rooms, "INVALID_FURNITURE_UOM");
    for (const entry of rooms) {
      const room = current.rooms!.find(saved => saved.id === entry.roomId)!;
      if (room.dimensions && room.dimensions.status !== "changes_requested") blocked(["Return the current furniture submission before replacing its measurements."]);
      room.dimensions = { submissionEventId: eventId, revision: nextFurnitureRevision(state, stageId, room.id),
        status: self ? "approved" : "pending", items: entry.items, submittedAt: timestamp, submittedById: actor.id,
        provenance: self ? "client_self" : "designer_assisted", ...(self ? { clientConfirmedAt: timestamp, reviewedAt: timestamp } : {}) };
      room.uploadedAt = timestamp; room.proceed = false;
    }
    return { rooms, ...(request.requestEventId ? { requestEventId: request.requestEventId } : {}), responseEventId: request.responseEventId,
      provenance: self ? "client_self" : "designer_assisted", ...(self ? { confirmed: true } : {}) };
  }
  if (action === "furniture_dimensions_approve" || action === "furniture_dimensions_return") {
    const parsed = furnitureReviewSchema.safeParse(data);
    if (!parsed.success || new Set(parsed.data.submissions.map(row => row.roomId)).size !== parsed.data.submissions.length) throw new ApiError(400, "INVALID_FURNITURE_REVIEW", "Select unique rooms and their current submissions.");
    if (action === "furniture_dimensions_return" && !note) throw new ApiError(400, "WORKFLOW_NOTE_REQUIRED", "Explain which dimensions need correction.");
    for (const entry of parsed.data.submissions) {
      const room = current.rooms?.find(room => room.id === entry.roomId && room.required);
      const dimensions = room?.dimensions;
      if (!room || !dimensions || dimensions.submissionEventId !== entry.submissionEventId || !currentFurnitureSubmission(state, stageId, room)) blocked(["The furniture submission changed. Refresh before reviewing it."]);
      const self = dimensions.provenance === "client_self";
      if (self ? action !== "furniture_dimensions_return" || !capabilities.primaryDesigner || dimensions.status !== "approved"
        : actor.role !== "client" || dimensions.status !== "pending") throw new ApiError(403, "FORBIDDEN", "This furniture submission is not awaiting your decision.");
      dimensions.status = action === "furniture_dimensions_approve" ? "approved" : "changes_requested";
      dimensions.reviewedAt = timestamp;
      if (action === "furniture_dimensions_approve") dimensions.clientConfirmedAt = timestamp;
      else { dimensions.returnReason = note; delete dimensions.clientConfirmedAt; delete current.completedAt; }
    }
    return parsed.data;
  }
  blocked(["Use the Client furniture request and response actions for this workflow."]);
}
function canonicalFurnitureItems<T extends { estimateItemId: string }>(source: WorkflowEstimateRoomContext, roomId: string, items: T[], requireComplete = true) {
  const selected = source.rooms.find((room) => room.id === roomId)?.estimateItems ?? [];
  if (!selected.length) blocked(["This room has no selected items in the approved estimate. Correct the approved estimate or declare that the room has no existing furniture before continuing."]);
  if (requireComplete && items.length !== selected.length || new Set(items.map((item) => item.estimateItemId)).size !== items.length || items.some((item) => !selected.some((entry) => entry.id === item.estimateItemId))) throw new ApiError(400, "INVALID_FURNITURE_DIMENSIONS", "Enter measurements for every selected estimate item in this room, using its current estimate item ID.");
  return items.map((item) => ({ ...item, id: item.estimateItemId, name: selected.find((entry) => entry.id === item.estimateItemId)!.name }));
}
function canonicalReviewedFurnitureItems<T extends { estimateItemId: string }>(actionableSource: WorkflowEstimateRoomContext, historicalSource: WorkflowEstimateRoomContext, roomId: string, items: T[], requireComplete = true) {
  const actionableIds = new Set(actionableSource.rooms.find(room => room.id === roomId)?.estimateItems.map(item => item.id) ?? []);
  const source = items.some(item => !actionableIds.has(item.estimateItemId)) ? historicalSource : actionableSource;
  return { source, items: canonicalFurnitureItems(source, roomId, items, requireComplete) };
}
function assertFurnitureMeasurementTypes(source: WorkflowEstimateRoomContext, roomId: string, items: Array<{ estimateItemId: string; measurementType?: "count" | "dimensions" }>, reviewing = false) {
  const selected = source.rooms.find(room => room.id === roomId)!.estimateItems;
  if (items.some(item => (item.measurementType ?? "dimensions") !== selected.find(entry => entry.id === item.estimateItemId)!.measurementType)) {
    const message = "Point items require an actual number of points; other items require length and width. Send existing measurements back for correction before approval.";
    if (reviewing) blocked([message]);
    throw new ApiError(400, "INVALID_FURNITURE_MEASUREMENT_TYPE", message);
  }
}
const furnitureScopeRoomsSchema = z.array(z.object({ id: z.string().min(1), required: z.boolean() }).strict()).max(100);
const furnitureScopeSchema = z.object({ rooms: furnitureScopeRoomsSchema, notApplicable: z.boolean().optional(), dimensions: furnitureUploadSchema.shape.rooms.min(0).optional() }).strict();
const furnitureStoredScopeSchema = z.object({ rooms: furnitureScopeRoomsSchema, notApplicable: z.boolean().optional(), dimensions: furnitureStoredSubmissionSchema.shape.rooms.min(0) }).strict();
const furnitureRequirementsReviewSchema = z.object({ submissionEventId: z.string().min(1) }).strict();
async function canonicalDimensionRooms(repository: AppRepository, source: WorkflowEstimateRoomContext, submitted: z.infer<typeof furnitureUploadSchema>["rooms"]) {
  const itemRooms = submitted.map(entry => ({ roomId: entry.roomId, items: canonicalFurnitureItems(source, entry.roomId, entry.items) }));
  for (const room of itemRooms) assertFurnitureMeasurementTypes(source, room.roomId, room.items);
  return snapshotFurnitureUnits(repository, itemRooms, "FURNITURE_UOM_UNAVAILABLE");
}

type FurnitureInputItem = z.infer<typeof furnitureInputItemSchema> | z.infer<typeof personalFurnitureItemSchema>;

async function snapshotFurnitureUnits(
  repository: AppRepository, rooms: { roomId: string; items: (FurnitureInputItem & { id: string; name: string })[] }[], unavailableCode: string
) {
  const configuredIds = [...new Set(rooms.flatMap(room => room.items.flatMap(item => "uomId" in item ? [item.uomId] : [])))];
  const configured = configuredIds.length ? await repository.referenceWorkflowUoms(configuredIds) : [];
  const units = new Map(configured.map(uom => [uom.id, uom]));
  return rooms.map(room => ({
    roomId: room.roomId,
    items: room.items.map(item => {
      if ("dimensionUnit" in item) {
        const { dimensionUnit, ...measurement } = item;
        return { ...measurement, unit: dimensionUnit };
      }
      const selected = units.get(item.uomId);
      if (!selected) throw new ApiError(400, unavailableCode, "A selected UOM is no longer active. Choose an active configured UOM before submitting.");
      if (item.measurementType === "count") return { ...item, unit: selected.code, uomName: selected.name };
      const unit = FURNITURE_DIMENSION_UNITS.find(code => code === selected.code.trim().toLowerCase());
      if (!unit) throw new ApiError(400, "INVALID_FURNITURE_UOM", "Choose mm, cm, or ft for furniture dimensions.");
      return { ...item, unit, uomName: selected.name };
    })
  }));
}
function nextFurnitureRevision(state: DesignWorkflowState, stageId: string, roomId: string) {
  const eventIds = new Set(state.history.flatMap(event => {
    if (event.stageId !== stageId) return [];
    const parsed = event.action === "furniture_scope" ? furnitureStoredScopeSchema.safeParse(event.data) : event.action === "furniture_upload" ? (state.estimationWorkflowVersion === 3 ? personalFurnitureStoredSubmissionSchema : furnitureStoredSubmissionSchema).safeParse(event.data) : undefined;
    if (!parsed?.success) return [];
    const rooms = "dimensions" in parsed.data ? parsed.data.dimensions : parsed.data.rooms;
    return rooms.some(room => room.roomId === roomId) ? [event.id] : [];
  }));
  return Math.max(state.stages.existing_furniture_dimensions?.rooms?.find(room => room.id === roomId)?.dimensions?.revision ?? 0, eventIds.size) + 1;
}
async function assertFurnitureScopeSource(repository: AppRepository, projectId: string, current: WorkflowStageState, includeZeroValueItems = false) {
  const source = await repository.findDesignWorkflowRoomContext(projectId, true, includeZeroValueItems);
  if (!source || current.scopeEstimateId !== source.estimateId || current.scopeEstimateVersion !== source.estimateVersion || !current.rooms || !current.noExistingFurniture && (current.rooms.length !== source.rooms.length || current.rooms.some((room) => !source.rooms.some((saved) => saved.id === room.id)))) blocked(["The approved estimate no longer matches this furniture confirmation. Reconcile the project approved source before continuing."]);
  return source!;
}
async function requireFurnitureUomScope(repository: AppRepository, actor: PublicUser, projectId: string) {
  const scope = await requireDesignWorkflowScope(repository, actor, projectId);
  if (!scope.capabilities.designer && !scope.capabilities.client) missing();
  if (!scope.project.designWorkflowStages?.some(stage => stage.type === "existing_furniture_dimensions")) missing();
  return scope;
}
export function createDesignWorkflowStateService(repository: AppRepository, audit: AuditService, clock: Clock) {
  return {
    async listFurnitureUoms(actor: PublicUser, projectId: string) {
      await requireFurnitureUomScope(repository, actor, projectId);
      return repository.listActiveWorkflowUoms();
    },
    async createFurnitureUom(actor: PublicUser, projectId: string, value: FurnitureUomCreateInput) {
      return repository.runInTransaction(async tx => {
        await tx.coordinateAuthorizationMutation();
        const { capabilities } = await requireFurnitureUomScope(tx, actor, projectId);
        const state = await hydrateDesignWorkflowState(tx, projectId, await tx.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId), true);
        const uploadActor = workflowActionActor(state, "furniture_upload", capabilities);
        if (state.estimationWorkflowVersion === 3 && (!uploadActor || !capabilities[uploadActor])) missing();
        const declaringScope = capabilities.designer && allowed(state, "furniture_scope", clock().getTime(), actor.id);
        if (!declaringScope && !allowed(state, "furniture_upload", clock().getTime(), actor.id)) blocked(["Furniture requirements or dimensions must be awaiting your submission before adding a UOM."]);
        if (declaringScope) {
          if (!await tx.findDesignWorkflowRoomContext(projectId, true)) blocked(["The project's approved estimate room source is unavailable."]);
        } else await assertFurnitureScopeSource(tx, projectId, state.stages.existing_furniture_dimensions!);
        const parsed = furnitureUomCreateSchema.safeParse(value);
        if (!parsed.success) throw new ApiError(400, "INVALID_FURNITURE_UOM", "Enter a UOM code, name and quantity decimal places from 0 to 3.");
        const fields = parsed.data;
        const codeNormalized = normalizeKnowledgeIdentity(fields.code);
        const nameNormalized = normalizeKnowledgeIdentity(fields.name);
        const matches = await tx.findWorkflowUomsByIdentity(codeNormalized, nameNormalized);
        if (matches.some(row => row.status === "inactive")) throw new ApiError(409, "FURNITURE_UOM_INACTIVE", "A UOM with this code or name is inactive. Ask Configuration to reactivate it or choose an active UOM.");
        if (matches.length === 1 && normalizeKnowledgeIdentity(matches[0]!.code) === codeNormalized && normalizeKnowledgeIdentity(matches[0]!.name) === nameNormalized) {
          const { status: _status, ...uom } = matches[0]!;
          return { uom, reused: true };
        }
        if (matches.length) throw new ApiError(409, "FURNITURE_UOM_IDENTITY_CONFLICT", "This code or name already belongs to another UOM. Choose the existing UOM or use a distinct code and name.");
        const at = clock().toISOString();
        const uom = await tx.createWorkflowUom({ id: `knowledge-uom-${randomUUID()}`, ...fields, actorId: actor.id, at });
        await audit.append({ actorId: actor.id, action: "ai_estimator_knowledge_master_created", entityType: "ai_estimator_knowledge_uom", entityId: uom.id, occurredAt: at, newValues: { masterType: "uoms", ...uom, status: "active", version: 1, source: "furniture_dimensions", projectId } }, tx);
        return { uom, reused: false };
      });
    },
    async queue(actor: PublicUser) {
      const user = await requireActor(repository, actor);
      if (user.role !== "finance_head" && user.role !== "super_admin") missing();
      const rows = await Promise.all((await repository.listDesignWorkflowPaymentProjects()).map(async (project) => {
        const state = await hydrateDesignWorkflowState(repository, project.id, await repository.findDesignWorkflowState(project.id) ?? emptyDesignWorkflowState(project.id));
        const payment = await projectInitialPayment(repository, project.id, state, true, user.role);
        return payment.canConfirm ? { projectId: project.id, projectName: project.name, ...payment } : null;
      }));
      return rows.filter((row): row is NonNullable<typeof row> => row !== null);
    },
    async preflight(actor: PublicUser, projectId: string) { return requireDesignWorkflowScope(repository, actor, projectId, true); },
    async proof(actor: PublicUser, projectId: string, eventId: string) {
      const { project, capabilities } = await requireDesignWorkflowScope(repository, actor, projectId);
      const saved = await repository.findDesignWorkflowState(projectId);
      const state = saved ? await hydrateDesignWorkflowState(repository, projectId, saved) : null;
      const event = state?.history.find((event) => event.id === eventId);
      if (!event?.proof) missing();
      if (actor.role === "client" && event.action === "internal_kickoff_complete" && submittedInternalKickoffEvent(state!, projectId, project.designWorkflowStages?.find((stage) => stage.type === "internal_kickoff")?.id)?.id !== eventId) missing();
      if (!capabilities.client && !capabilities.designer && !capabilities.manager && !capabilities.sales) missing();
      return event.proof;
    },
    async media(actor: PublicUser, projectId: string, eventId: string, mediaId: string) {
      const { project, capabilities } = await requireDesignWorkflowScope(repository, actor, projectId);
      if (!capabilities.client && !capabilities.designer && !capabilities.manager && !capabilities.sales) missing();
      const state = await repository.findDesignWorkflowState(projectId);
      const event = state?.projectId === projectId ? state.history.find((item) => item.id === eventId && item.action === "measurement_complete" && project.designWorkflowStages?.some((stage) => stage.id === item.stageId && stage.type === "site_measurement")) : undefined;
      const media = event?.mediaFiles?.find((item) => item.id === mediaId);
      if (!media) missing();
      return media;
    },
    async act(actor: PublicUser, projectId: string, input: WorkflowActionInput, proof: StoredEstimateClientResponseProof | null, mediaFiles: StoredWorkflowMedia[] = []) {
      const at = clock();
      const timestamp = at.toISOString();
      let attemptedWrite = false;
      const hash = sha256Hex(Buffer.from(JSON.stringify({ action: input.action, stageId: input.stageId, data: input.data, note: input.note, proof: proof?.sha256, ...(mediaFiles.length ? { mediaFiles: mediaFiles.map(({ sha256, originalFilename, mimeType, byteSize, kind }) => ({ sha256, originalFilename, mimeType, byteSize, kind })) } : {}) })));
      try {
        return await repository.runInTransaction(async (tx) => {
          await tx.coordinateAuthorizationMutation();
          const { project, capabilities } = await requireDesignWorkflowScope(tx, actor, projectId, true);
          if ((input.action as string) === "client_kickoff_not_required") throw new ApiError(400, "WORKFLOW_ACTION_RETIRED", "Client Kick off is mandatory. Complete it after reviewing the Internal Kick off document.");
          if (!project.designWorkflowStages?.length) blocked(["This project does not have the configured design workflow."]);
          let state = await tx.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId);
          if (input.action !== "key_collection_schedule" && input.action !== "execution_path_select") state = await hydrateDesignWorkflowState(tx, projectId, state, true);
          if (input.action === "execution_path_select") {
            if (actor.role !== "client" || actor.id !== project.clientId || capabilities.representative) throw new ApiError(403, "FORBIDDEN", "Only the project Client can save an execution choice.");
            const integrityIssue = executionChoiceIntegrityIssue(state);
            if (integrityIssue) throw new ApiError(409, "EXECUTION_CHOICE_UNAVAILABLE", integrityIssue);
          }
          if (input.action === "key_collection_schedule" && (actor.role !== "client" || actor.id !== project.clientId || capabilities.representative)) throw new ApiError(403, "FORBIDDEN", "Only the project Client can confirm the key collection appointment.");
          if (input.action === "furniture_scope_review" && (actor.role !== "client" || actor.id !== project.clientId || capabilities.representative)) {
            throw new ApiError(403, "FORBIDDEN", "Only the project Client can review existing furniture.");
          }
          if (input.action === "furniture_scope_review" && (proof || mediaFiles.length)) {
            throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "Review existing furniture without attaching files.");
          }
          const repeated = state.history.find((event) => event.idempotencyKey === input.idempotencyKey);
          if (input.action === "space_planning_complete" && !capabilities.designer &&
              !(actor.role === "client" && project.clientId === actor.id && repeated?.actorId === actor.id &&
                repeated.actorRole === "client" && repeated.action === "space_planning_complete" && !repeated.onBehalfOfClient)) {
            throw new ApiError(403, "FORBIDDEN", "Only the assigned Designer can complete this stage.");
          }
          if (repeated) {
            if (repeated.actorId !== actor.id || repeated.requestHash !== hash) throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This action key was already used for a different request.");
            return { version: state.version, replayed: true };
          }
          if (input.action === "space_planning_complete") throw new ApiError(400, "WORKFLOW_ACTION_RETIRED", "Submit the renders for Client review to complete space planning.");
          if (input.action === "furniture_request") throw new ApiError(400, "WORKFLOW_ACTION_RETIRED", "The Client can confirm existing furniture during Client kickoff.");
          if (input.action === "key_collection_schedule") state = await hydrateDesignWorkflowState(tx, projectId, state, true);
          if (mediaFiles.length && input.action !== "measurement_complete") throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "Photos and videos are supported only for measurement completion.");
          if (state.version !== input.expectedVersion) throw new ApiError(409, "WORKFLOW_VERSION_CONFLICT", "The workflow changed. Refresh and try again.");
          if (state.estimationWorkflowVersion === 3 && state.designApprovalLocked && input.action.startsWith("furniture_") && input.action !== "furniture_fee_confirm") {
            throw new ApiError(409, "DESIGN_APPROVAL_LOCKED", "Reopen design review before changing furniture information.");
          }
          let onBehalfOfClient = false;
          let recordedActorName = actor.name;
          let recordedData = structuredClone(input.data);
          let auditDetails: Record<string, unknown> = {};
          const eventId = `workflow-event-${randomUUID()}`;
          if (input.action === "execution_path_select") {
            const parsed = executionChoiceDataSchema.safeParse(input.data);
            if (!parsed.success) throw new ApiError(400, "INVALID_WORKFLOW_ACTION", "Choose a supported execution option and acknowledge that it is permanent.");
            if (proof || mediaFiles.length) throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "Execution choice does not accept evidence uploads.");
            if (state.executionChoice) throw new ApiError(409, "EXECUTION_PATH_ALREADY_SELECTED", "The execution choice is already saved permanently and cannot be changed or revoked.");
            const approval = await readInitialEstimateApproval(tx, project);
            const view = projectExecutionChoice(project, state, actor, approval.status);
            if (!view.keyCollectionStageId || input.stageId !== view.keyCollectionStageId) missing();
            if (!view.canSelect) blocked([view.blockingReason ?? "Approve the initial estimate before choosing an execution option."]);
            const option = executionChoiceOption(parsed.data.optionId);
            state.executionChoice = { optionId: option.id, definitionVersion: option.definitionVersion, phaseIds: option.phases.map(phase => phase.id),
              selectedAt: timestamp, selectedById: actor.id, historyEventId: eventId, keyCollectionStageId: view.keyCollectionStageId };
            recordedData = { ...state.executionChoice, acknowledgedIrreversible: true };
            auditDetails = recordedData;
          } else if (input.action === "key_collection_schedule") {
            if (!project.designWorkflowStages.some(stage => stage.type === "key_collection" && stage.id === input.stageId)) missing();
            if (proof || mediaFiles.length) throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "Key collection scheduling does not accept evidence uploads.");
            const parsed = keyCollectionScheduleSchema.safeParse(input.data);
            if (!parsed.success) throw new ApiError(400, "INVALID_WORKFLOW_ACTION", "Choose a valid key collection appointment option.");
            const source = await readDesignerHandoffSource(tx, project, true);
            if (source.assignmentRevision !== parsed.data.expectedAssignmentRevision) throw new ApiError(409, "ASSIGNMENT_VERSION_CONFLICT", "The Designer assignment changed. Refresh and confirm the appointment again.");
            const current = state.stages.key_collection ??= {};
            if (current.appointment) throw new ApiError(409, "KEY_COLLECTION_ALREADY_SCHEDULED", "The key collection appointment is already confirmed.");
            if (!projectDesignerHandoff(source, project, state, actor, at).canSchedule || !source.approval || !source.designer || !source.assignmentRevision) blocked(["An approved initial estimate and an accepted Designer assignment are required to schedule key collection."]);
            const deadline = parsed.data.mode === "within_48_hours" ? at.getTime() + 2 * DAY : Date.parse(parsed.data.scheduledAt);
            if (!Number.isFinite(deadline) || deadline <= at.getTime()) throw new ApiError(400, "INVALID_WORKFLOW_DATE", "Choose a future date and time for key collection.");
            const deadlineAt = new Date(deadline).toISOString();
            current.appointment = { mode: parsed.data.mode, confirmedById: actor.id, confirmedAt: timestamp,
              originalDeadlineAt: deadlineAt, deadlineAt, assignmentRevision: source.assignmentRevision,
              designerId: source.designer.id, assignmentRequestId: source.evidence.acceptedRequest?.id ?? null,
              estimateId: source.approval.estimateId, estimateVersion: source.approval.estimateVersion, approvalReviewRoundId: source.approval.reviewRoundId };
            recordedData = { ...current.appointment };
            auditDetails = recordedData;
          } else if (input.action === "confirm_initial_payment") {
            checkData(input.data, []);
            const collaborative = project.estimationWorkflowVersion === 2 || project.estimationWorkflowVersion === 3;
            if (!capabilities.finance || collaborative && actor.role !== "super_admin" || !input.note) throw new ApiError(403, "PAYMENT_CONFIRMATION_NOT_ALLOWED", "Super Admin or Finance must record a payment receipt reference.");
            const lifecycle = collaborative ? await tx.findProjectEstimationContext(projectId, true) : null;
            const effectiveApproval = project.estimationWorkflowVersion === 3 ? lifecycle?.currentQuotationApproval : lifecycle?.finalApproval;
            const designReviewRoundId = project.estimationWorkflowVersion === 3 ? lifecycle?.designApproval?.reviewRoundId : lifecycle?.finalApproval?.designReviewRoundId;
            const confirmedCurrentApproval = effectiveApproval && lifecycle &&
              state.initialPaymentEstimateId === lifecycle.estimateId &&
              state.initialPaymentEstimateVersion === effectiveApproval.estimateVersion &&
              state.initialPaymentReviewRoundId === effectiveApproval.reviewRoundId &&
              state.initialPaymentDesignReviewRoundId === designReviewRoundId;
            if (input.stageId || state.initialPaymentAt && (!collaborative || confirmedCurrentApproval)) blocked(["The initial payment is already confirmed or this request names a stage."]);
            if (collaborative && !effectiveApproval) blocked(["The Client must approve the quotation before payment can be confirmed."]);
            if (project.estimationWorkflowVersion === 3 && (!lifecycle?.quotationLocked || !effectiveApproval ||
              lifecycle.designApproval?.estimateReviewRoundId !== effectiveApproval.reviewRoundId || lifecycle.designApproval.designScopeRevision !== lifecycle.designScopeRevision)) {
              blocked(["Approve the current quotation and uploaded design before confirming payment."]);
            }
            const { source, issue } = effectiveApproval && lifecycle ? { source: { estimateId: lifecycle.estimateId, estimateVersion: effectiveApproval.estimateVersion }, issue: undefined } : await paymentApprovalSource(tx, projectId);
            if (!source) blocked([issue!]);
            const attestation = Boolean(state.initialPaymentAt);
            state.initialPaymentAt ??= timestamp;
            if (effectiveApproval) {
              state.initialPaymentReviewRoundId = effectiveApproval.reviewRoundId;
              state.initialPaymentDesignReviewRoundId = designReviewRoundId ?? undefined;
            }
            state.initialPaymentEstimateId = source.estimateId;
            state.initialPaymentEstimateVersion = source.estimateVersion;
            recordedData = { estimateId: source.estimateId, estimateVersion: source.estimateVersion, confirmedAt: state.initialPaymentAt, ...(effectiveApproval ? { estimateReviewRoundId: effectiveApproval.reviewRoundId, designReviewRoundId: designReviewRoundId, attestation } : {}) };
            auditDetails = recordedData;
          } else {
            const definition = ACTIONS[input.action];
            const stage = project.designWorkflowStages.find((stage) => stage.id === input.stageId && stage.type === definition.type);
            if (!stage) missing();
            const actionActor = workflowActionActor(state, input.action, capabilities);
            if (!actionActor || !capabilities[actionActor]) throw new ApiError(403, "FORBIDDEN", "You cannot perform this stage action.");
            if (definition.type === "client_kickoff" && input.action !== "client_kickoff_checklist_save") {
              const reason = kickoffChoiceBlocker(state, actor.role === "client");
              if (reason) blocked([reason]);
            }
            if (input.action === "keys_handed_over" || input.action === "keys_received") {
              const source = await readDesignerHandoffSource(tx, project, true);
              if (source.evidence.acceptedRequest) {
                const keys = state.stages.key_collection;
                if (projectDesignerHandoff(source, project, state, actor, at).state === "source_issue" || !keys?.appointment && !keys?.handedOverAt && !keys?.receivedAt) blocked(["The Client must confirm a key collection appointment before collecting keys."]);
                if (input.action === "keys_received" && source.designer?.id !== actor.id) throw new ApiError(403, "FORBIDDEN", "Only the current primary Designer can confirm key receipt.");
              }
            }
            if (!allowed(state, input.action, at.getTime(), actor.id)) blocked(["This action is not available until its stage prerequisites are met."]);
            onBehalfOfClient = actionActor === "client" && capabilities.representative;
            const resolvingReturnedZeroValueRooms = input.action === "furniture_upload" && Object.hasOwn(input.data, "resolveReturnedZeroValueRoomIds");
            if (workflowActionNeedsProof(state, input.action, actionActor, capabilities) && !resolvingReturnedZeroValueRooms && !proof) throw new ApiError(400, "WORKFLOW_PROOF_REQUIRED", "Upload the required supporting document.");
            const current = state.stages[definition.type] ??= {};
            const furnitureSource = state.estimationWorkflowVersion !== 3 && definition.type === "existing_furniture_dimensions" && input.action !== "furniture_scope" ? await assertFurnitureScopeSource(tx, projectId, current) : undefined;
            if (state.estimationWorkflowVersion === 3 && definition.type === "existing_furniture_dimensions") {
              recordedData = await applyClientFurnitureAction({ repository: tx, projectId, state, actor, capabilities,
                action: input.action, data: input.data, note: input.note, eventId, stageId: stage.id, timestamp });
              if (input.action === "furniture_choice" || input.action === "furniture_fee_confirm" || input.action === "furniture_scope_review") auditDetails = recordedData;
            } else switch (input.action) {
              case "internal_kickoff_complete": {
                const handoffEstimate = await tx.findHandoffEstimate({ projectId });
                const acknowledgedVersion = handoffEstimate?.handoff?.salesAcknowledgement?.version;
                if (!handoffEstimate || !acknowledgedVersion || !handoffAcknowledged(handoffEstimate)) blocked([HANDOFF_REQUIRED]);
                checkData(input.data, ["meetingAt", "designHandoverAcknowledged"]);
                if (input.data.designHandoverAcknowledged !== true) throw new ApiError(400, "KICKOFF_HANDOVER_REQUIRED", state.estimationWorkflowVersion === 3 ? "Acknowledge the design handover following approval of the Designer-revised quotation." : state.estimationWorkflowVersion === 2 ? "Acknowledge the design handover following pre-estimate approval." : "Acknowledge that the design flow has been handed over to you after initial payment.");
                const designer = await requireActor(tx, actor);
                recordedActorName = designer.name;
                current.meetingAt = dateField(input.data, "meetingAt", at.getTime(), false);
                current.handoverAcknowledgedAt = timestamp;
                current.handoverAcknowledgedById = designer.id;
                current.handoverAcknowledgedByName = designer.name;
                current.completedAt = timestamp;
                recordedData = { designHandoverAcknowledged: true, meetingAt: current.meetingAt, completedAt: timestamp, handoverAcknowledgedAt: timestamp, handoverAcknowledgedById: designer.id, handoverAcknowledgedByName: designer.name, ...(proof ? {} : { salesDesignHandoff: { estimateId: handoffEstimate.id, version: acknowledgedVersion, signedAt: handoffEstimate.handoff?.designerAcknowledgement?.at } }) };
                auditDetails = recordedData;
                break;
              }
              case "sales_calendar_accept": checkData(input.data, []); current.calendarAcceptedAt = timestamp; break;
              case "client_kickoff_request": checkData(input.data, ["preferredAt"]); current.preferredAt = dateField(input.data, "preferredAt", at.getTime(), true); current.requestedAt = timestamp; break;
              case "client_kickoff_schedule": checkData(input.data, ["scheduledAt"]); current.scheduledAt = dateField(input.data, "scheduledAt", at.getTime(), true); break;
              case "client_kickoff_checklist_save": {
                if (actor.id !== handoffDesignerId(project)) throw new ApiError(403, "FORBIDDEN", "Only the assigned primary Designer can save the Client Kick off checklist.");
                if (proof || input.note) throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "Use the checklist fields and section remarks.");
                const submitted = submittedInternalKickoffEvent(state, projectId, project.designWorkflowStages.find(stage => stage.type === "internal_kickoff")?.id);
                if (!submitted || submitted.proof) blocked(["Complete Internal Kick off using the acknowledged Sales to Design handoff before filling this checklist."]);
                const currentChecklist = matchingKickoffChecklist(state, submitted);
                if (currentChecklist?.designerSignoff) blocked(["The signed checklist is read-only."]);
                const parsed = clientKickoffChecklistInput.safeParse(input.data);
                if (!parsed.success) throw new ApiError(400, "INVALID_CLIENT_KICKOFF_CHECKLIST", "Submit the checklist answers and acknowledgement.");
                const version = (currentChecklist?.version ?? 0) + 1;
                current.clientKickoffChecklist = {
                  internalKickoffEventId: submitted.id, version,
                  answers: validateClientKickoffAnswers(parsed.data.answers, parsed.data.acknowledge),
                  ...(parsed.data.acknowledge ? { signedKickoffAt: current.scheduledAt ?? timestamp, designerSignoff: { actorId: actor.id, actorName: actor.name, at: timestamp, version } } : {})
                };
                recordedData = { checklistVersion: version, internalKickoffEventId: submitted.id, signed: parsed.data.acknowledge };
                auditDetails = recordedData;
                break;
              }
              case "client_kickoff_complete": {
                const furnitureBlocker = workflowKickoffFurnitureBlocker(state, project.designWorkflowStages.find(stage => stage.type === "existing_furniture_dimensions")?.id);
                if (furnitureBlocker) blocked([furnitureBlocker]);
                if (state.estimationWorkflowVersion === 3) await assertFurnitureScopeSource(tx, projectId, state.stages.existing_furniture_dimensions!);
                const submitted = submittedInternalKickoffEvent(state, projectId, project.designWorkflowStages.find((stage) => stage.type === "internal_kickoff")?.id);
                if (!submitted) throw new ApiError(409, "KICKOFF_DOCUMENT_UNAVAILABLE", KICKOFF_DOCUMENT_UNAVAILABLE);
                const confirmationField = submitted.proof ? "reviewedDocumentEventId" : "confirmedHandoffEventId";
                const checklist = !submitted.proof ? kickoffChecklistSigned(state, submitted) : undefined;
                if (!submitted.proof) {
                  if (actor.role !== "client" || project.clientId !== actor.id || capabilities.representative) {
                    throw new ApiError(403, "FORBIDDEN", "Only the project Client can acknowledge the checklist.");
                  }
                  if (!checklist) blocked([CLIENT_KICKOFF_SIGNOFF_REQUIRED]);
                  if (input.data.checklistVersion !== checklist.version) {
                    throw new ApiError(409, "CLIENT_KICKOFF_CHECKLIST_CHANGED", "Refresh and acknowledge the current signed checklist.");
                  }
                }
                checkData(input.data, [confirmationField, ...(checklist ? ["checklistVersion"] : [])]);
                if (input.data[confirmationField] !== submitted.id) {
                  if (submitted.proof) throw new ApiError(400, "KICKOFF_DOCUMENT_REVIEW_REQUIRED", "Review the submitted Internal Kick off document and confirm it before completing Client Kick off.");
                  throw new ApiError(400, "KICKOFF_HANDOFF_CONFIRMATION_REQUIRED", "Confirm the current Internal Kick off completion.");
                }
                const supersededClientKickoff = current.notRequired === true && current.completedAt ? { completedAt: current.completedAt, timingBasis: current.timingBasis ?? "legacy" } : undefined;
                current.completedAt = timestamp;
                delete current.notRequired;
                if (checklist) checklist.clientAcknowledgement = { actorId: actor.id, at: timestamp, version: checklist.version };
                recordedData = { [confirmationField]: submitted.id, ...(checklist ? { checklistVersion: checklist.version } : {}), completedAt: timestamp, ...(supersededClientKickoff ? { supersededClientKickoff } : {}) };
                auditDetails = recordedData;
                break;
              }
              case "keys_handed_over": checkData(input.data, []); current.handedOverAt = timestamp; if (current.receivedAt) current.completedAt = timestamp; break;
              case "keys_received": checkData(input.data, []); current.receivedAt = timestamp; if (current.handedOverAt) current.completedAt = timestamp; break;
              case "measurement_assign": {
                checkData(input.data, ["designerId"]);
                const designer = typeof input.data.designerId === "string" ? await tx.findUserById(input.data.designerId) : null;
                if (!designer?.active || designer.role !== "designer" || !project.assignedDesignerIds.includes(designer.id)) throw new ApiError(400, "INVALID_MEASUREMENT_ASSIGNEE", "Select an assigned project Designer.");
                current.assignedDesignerId = designer.id; break;
              }
              case "measurement_access_block": checkData(input.data, []); if (!input.note) throw new ApiError(400, "WORKFLOW_NOTE_REQUIRED", "Explain why site access is unavailable."); state.pauses.push({ startedAt: timestamp, endedAt: null }); break;
              case "measurement_access_restore": checkData(input.data, []); state.pauses.find((pause) => pause.endedAt === null)!.endedAt = timestamp; break;
              case "measurement_complete": {
                checkData(input.data, []);
                if (!mediaFiles.length) throw new ApiError(400, "WORKFLOW_MEDIA_REQUIRED", "Upload at least one site photo or video.");
                if (state.estimationWorkflowVersion === 2 || state.estimationWorkflowVersion === 3) {
                  const source = await tx.findDesignWorkflowRoomContext(projectId, true);
                  if (source) { current.scopeEstimateId = source.estimateId; current.scopeEstimateVersion = source.estimateVersion; current.scopeRoomFingerprints = workflowGeometryFingerprints(source); }
                }
                current.completedAt = timestamp; break;
              }
              case "furniture_scope": {
                checkData(input.data, ["rooms", "notApplicable", "dimensions"]);
                const parsed = furnitureScopeSchema.safeParse(input.data);
                if (!parsed.success || parsed.data.notApplicable && parsed.data.rooms.length || !parsed.data.notApplicable && !parsed.data.rooms.length) throw new ApiError(400, "INVALID_FURNITURE_SCOPE", "Choose the project rooms, or explicitly declare no existing furniture.");
                const roomContext = await tx.findDesignWorkflowRoomContext(projectId, true);
                if (!roomContext) blocked(["The project's approved estimate room source is unavailable."]);
                const rooms = roomContext?.rooms ?? [];
                if (roomContext) { current.scopeEstimateId = roomContext.estimateId; current.scopeEstimateVersion = roomContext.estimateVersion; if (state.estimationWorkflowVersion === 2) current.scopeRoomFingerprints = workflowRoomFingerprints(roomContext); }
                if (!parsed.data.notApplicable && (new Set(parsed.data.rooms.map((room) => room.id)).size !== parsed.data.rooms.length || parsed.data.rooms.length !== rooms.length || parsed.data.rooms.some((room) => !rooms.some((saved) => saved.id === room.id)))) throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Declare applicability for each room in the approved estimate.");
                if (parsed.data.rooms.some((room) => room.required && !rooms.find((saved) => saved.id === room.id)?.estimateItems.length)) throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "A required room must contain selected items in the approved estimate. Correct the estimate or mark this room as not requiring furniture dimensions.");
                const requiredRooms = parsed.data.rooms.filter(room => room.required);
                const combined = parsed.data.dimensions !== undefined;
                if (!combined && requiredRooms.length && !["legacy", "reconciled"].includes(furnitureRequirementsSubmission(state, stage.id).kind)) blocked(["Include dimensions and a supporting document when replacing this furniture submission."]);
                let dimensionRooms: Awaited<ReturnType<typeof canonicalDimensionRooms>> = [];
                if (combined) {
                  const dimensions = parsed.data.dimensions!;
                  if (dimensions.length !== requiredRooms.length || new Set(dimensions.map(room => room.roomId)).size !== dimensions.length || dimensions.some(room => !requiredRooms.some(required => required.id === room.roomId))) throw new ApiError(400, "INVALID_FURNITURE_DIMENSIONS", "Provide dimensions for every required room and no optional rooms.");
                  if (requiredRooms.length && !proof) throw new ApiError(400, "WORKFLOW_PROOF_REQUIRED", "Upload the supporting furniture dimensions document.");
                  dimensionRooms = await canonicalDimensionRooms(tx, roomContext!, dimensions);
                }
                const previousRooms = current.rooms ?? [];
                const nextRooms = parsed.data.rooms.map(room => {
                  const preserved = current.scopeReconciliation && !current.scopeReconciliation.affectedRoomIds.includes(room.id) ? previousRooms.find(saved => saved.id === room.id && saved.required === room.required) : undefined;
                  const submitted = dimensionRooms.find(entry => entry.roomId === room.id);
                  return { ...preserved, ...room, name: rooms.find(saved => saved.id === room.id)!.name, uploadedAt: submitted ? timestamp : preserved?.uploadedAt ?? null, proceed: false,
                    ...(submitted ? { dimensions: { submissionEventId: eventId, revision: nextFurnitureRevision(state, stage.id, room.id), status: "pending" as const, items: structuredClone(submitted.items), submittedAt: timestamp } } : {}) };
                });
                current.noExistingFurniture = Boolean(parsed.data.notApplicable);
                current.rooms = nextRooms;
                if (combined) current.requirementsSubmissionEventId = eventId;
                else delete current.requirementsSubmissionEventId;
                recordedData = { rooms: parsed.data.rooms, ...(parsed.data.notApplicable !== undefined ? { notApplicable: parsed.data.notApplicable } : {}), ...(combined ? { dimensions: dimensionRooms } : {}) };
                delete current.scopeReturn; break;
              }
              case "furniture_accept":
              case "furniture_scope_return": {
                const bundle = furnitureRequirementsSubmission(state, stage.id);
                if (bundle.kind === "invalid") blocked(["The furniture requirements evidence does not match the current submission. Ask the Designer to resubmit the complete requirements and dimensions."]);
                if (input.action === "furniture_scope_return" && !input.note) throw new ApiError(400, "WORKFLOW_NOTE_REQUIRED", "Explain which furniture requirements need correction.");
                const historicalSource = bundle.kind === "combined" ? await assertFurnitureScopeSource(tx, projectId, current, true) : furnitureSource!;
                if (bundle.kind === "combined") {
                  const parsed = furnitureRequirementsReviewSchema.safeParse(input.data);
                  if (!parsed.success || parsed.data.submissionEventId !== bundle.event.id) blocked(["The furniture requirements changed. Refresh and review the current submission before deciding."]);
                  for (const room of current.rooms!.filter(room => room.required)) {
                    if (room.dimensions!.status !== "pending") blocked(["The furniture dimensions are not pending review."]);
                    const items = room.dimensions!.items;
                    if (items.some(item => !item.estimateItemId || item.id !== item.estimateItemId)) blocked(["The furniture submission must reference the selected estimate items."]);
                    // Older submissions may omit selected zero-quantity lines; returning them still validates every submitted identity.
                    const canonical = canonicalReviewedFurnitureItems(furnitureSource!, historicalSource, room.id, items.map(item => ({ ...item, estimateItemId: item.estimateItemId! })), input.action === "furniture_accept");
                    if (input.action === "furniture_accept") assertFurnitureMeasurementTypes(canonical.source, room.id, canonical.items, true);
                    if (canonical.items.some((item, index) => item.name !== items[index]!.name) || room.name !== historicalSource.rooms.find(source => source.id === room.id)?.name) blocked(["The submitted furniture items no longer match the approved estimate. Ask the Designer to resubmit them."]);
                  }
                  for (const room of current.rooms!.filter(room => room.required)) {
                    room.dimensions!.status = input.action === "furniture_accept" ? "approved" : "changes_requested";
                    room.dimensions!.reviewedAt = timestamp;
                    if (input.action === "furniture_scope_return") room.dimensions!.returnReason = input.note;
                  }
                  recordedData = { submissionEventId: bundle.event.id, submissions: current.rooms!.filter(room => room.required).map(room => ({ roomId: room.id, submissionEventId: bundle.event.id })) };
                } else checkData(input.data, []);
                if (input.action === "furniture_accept") {
                  if (current.rooms?.some(room => room.required && !(bundle.kind === "combined" ? historicalSource : furnitureSource!).rooms.find(entry => entry.id === room.id)?.estimateItems.length)) blocked(["A required room has no selected estimate items. Send the furniture requirements back for correction before accepting them."]);
                  current.acceptedAt = timestamp;
                  if (current.noExistingFurniture || current.rooms?.every(room => workflowFurnitureRoomReady(current, room))) current.completedAt = timestamp;
                } else current.scopeReturn = { reason: input.note, at: timestamp };
                break;
              }
              case "furniture_upload": {
                if (resolvingReturnedZeroValueRooms) {
                  const parsed = furnitureReturnedZeroValueResolutionSchema.safeParse(input.data);
                  if (!capabilities.designer) throw new ApiError(403, "FORBIDDEN", "Only an assigned Designer can resolve returned zero-value rooms.");
                  if (proof) throw new ApiError(400, "INVALID_WORKFLOW_EVIDENCE", "No document is needed to resolve returned zero-value rooms.");
                  if (!parsed.success || new Set(parsed.data.resolveReturnedZeroValueRoomIds).size !== parsed.data.resolveReturnedZeroValueRoomIds.length) throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Choose unique returned zero-value rooms to resolve.");
                  const historicalSource = await assertFurnitureScopeSource(tx, projectId, current, true);
                  for (const roomId of parsed.data.resolveReturnedZeroValueRoomIds) {
                    const room = current.rooms?.find(entry => entry.id === roomId && entry.required);
                    const actionableItems = furnitureSource!.rooms.find(entry => entry.id === roomId)?.estimateItems;
                    const historicalItems = historicalSource.rooms.find(entry => entry.id === roomId)?.estimateItems;
                    if (!room || room.dimensions?.status !== "changes_requested" || !currentFurnitureSubmission(state, stage.id, room) || !historicalItems?.length || actionableItems?.length !== 0) blocked(["A selected room is not a returned zero-value furniture room. Refresh and review its approved estimate source."]);
                    if (room.name !== historicalSource.rooms.find(entry => entry.id === roomId)?.name) blocked(["The returned room no longer matches its approved estimate source. Reconcile the project before continuing."]);
                    room.required = false;
                  }
                  recordedData = { resolveReturnedZeroValueRoomIds: parsed.data.resolveReturnedZeroValueRoomIds };
                  auditDetails = { resolvedZeroValueRoomIds: parsed.data.resolveReturnedZeroValueRoomIds };
                  if (current.rooms!.every(room => workflowFurnitureRoomReady(current, room))) current.completedAt ??= timestamp;
                  break;
                }
                const parsed = furnitureUploadSchema.safeParse(input.data);
                if (!parsed.success) throw new ApiError(400, "INVALID_FURNITURE_DIMENSIONS", "Enter a positive whole number for points or positive length and width for other items, with a configured UOM and the approved estimate item ID.");
                const submittedRooms = parsed.data.rooms;
                if (new Set(submittedRooms.map((room) => room.roomId)).size !== submittedRooms.length || submittedRooms.some((entry) => !current.rooms?.some((room) => room.id === entry.roomId && room.required))) throw new ApiError(400, "INVALID_FURNITURE_ROOMS", "Choose unique required rooms from the accepted furniture scope.");
                const canonicalRooms = await canonicalDimensionRooms(tx, furnitureSource!, submittedRooms);
                for (const entry of canonicalRooms) {
                  const room = current.rooms!.find((room) => room.id === entry.roomId)!;
                  if (room.dimensions && room.dimensions.status !== "changes_requested") blocked(["Pending or approved furniture dimensions cannot be overwritten. The Client must send pending dimensions back before correction."]);
                  room.dimensions = { submissionEventId: eventId, revision: nextFurnitureRevision(state, stage.id, room.id), status: "pending", items: structuredClone(entry.items), submittedAt: timestamp };
                  room.uploadedAt = timestamp;
                  room.proceed = false;
                }
                recordedData = { rooms: canonicalRooms };
                break;
              }
              case "furniture_dimensions_approve":
              case "furniture_dimensions_return": {
                const parsed = furnitureReviewSchema.safeParse(input.data);
                if (!parsed.success || new Set(parsed.data.submissions.map((entry) => entry.roomId)).size !== parsed.data.submissions.length) throw new ApiError(400, "INVALID_FURNITURE_REVIEW", "Choose unique rooms and their current dimension submissions.");
                if (input.action === "furniture_dimensions_return" && !input.note) throw new ApiError(400, "WORKFLOW_NOTE_REQUIRED", "Explain which furniture dimensions need correction.");
                const historicalSource = input.action === "furniture_dimensions_approve" ? await assertFurnitureScopeSource(tx, projectId, current, true) : furnitureSource!;
                const noLongerRequiredRoomIds: string[] = [];
                for (const entry of parsed.data.submissions) {
                  const room = current.rooms?.find((room) => room.id === entry.roomId && room.required);
                  const dimensions = room?.dimensions;
                  const submission = room ? currentFurnitureSubmission(state, stage.id, room) : undefined;
                  if (!dimensions || dimensions.status !== "pending" || dimensions.submissionEventId !== entry.submissionEventId || !submission) blocked(["The furniture dimensions changed. Refresh and review the current pending submission."]);
                  if (input.action === "furniture_dimensions_approve") {
                    if (dimensions.items.some((item) => !item.estimateItemId || item.id !== item.estimateItemId)) blocked(["These dimensions predate estimate item links. Send them back for a fresh submission against the selected estimate items."]);
                    const canonical = canonicalReviewedFurnitureItems(furnitureSource!, historicalSource, room!.id, dimensions.items.map((item) => ({ ...item, estimateItemId: item.estimateItemId! })));
                    assertFurnitureMeasurementTypes(canonical.source, room!.id, canonical.items, true);
                    if (canonical.items.some((item, index) => item.name !== dimensions.items[index]!.name)) blocked(["The submitted furniture items no longer match the approved estimate. Send the dimensions back for correction."]);
                  }
                  dimensions.status = input.action === "furniture_dimensions_approve" ? "approved" : "changes_requested";
                  dimensions.reviewedAt = timestamp;
                  if (input.action === "furniture_dimensions_return") {
                    dimensions.returnReason = input.note;
                    if (!furnitureSource!.rooms.find(sourceRoom => sourceRoom.id === room.id)?.estimateItems.length) {
                      room.required = false;
                      noLongerRequiredRoomIds.push(room.id);
                    }
                  }
                }
                if (noLongerRequiredRoomIds.length) {
                  recordedData = { ...recordedData, noLongerRequiredRoomIds };
                  auditDetails = { noLongerRequiredRoomIds };
                }
                if (current.rooms!.every((room) => workflowFurnitureRoomReady(current, room))) current.completedAt ??= timestamp;
                break;
              }
              case "furniture_proceed": blocked(["Required furniture dimensions need Client approval before proceeding."]);
            }
            if (["internal_kickoff_complete", "client_kickoff_complete", "measurement_complete"].includes(input.action) &&
              !(input.action === "client_kickoff_complete" && (recordedData.supersededClientKickoff as { timingBasis?: string } | undefined)?.timingBasis === "legacy")) {
              current.timingBasis = "sequential";
              recordedData = { ...recordedData, timingBasis: "sequential" };
              auditDetails = { ...auditDetails, timingBasis: "sequential" };
            }
          }
          if (state.estimationWorkflowVersion === 3 && input.action !== "execution_path_select") {
            const furniture = state.stages.existing_furniture_dimensions;
            if (furniture?.acceptedAt && furniture.clientFurnitureRequest?.hasFurniture !== null &&
              furniture.rooms?.every(room => workflowFurnitureRoomReady(furniture, room)) &&
              workflowStagePrerequisiteBlockers(state, "existing_furniture_dimensions").length === 0) furniture.completedAt ??= timestamp;
          }
          state.history.push({ id: eventId, idempotencyKey: input.idempotencyKey, requestHash: hash, action: input.action, stageId: input.stageId ?? null, actorId: actor.id, actorName: recordedActorName, actorRole: actor.role, onBehalfOfClient, at: timestamp, note: input.note, data: recordedData, proof, ...(mediaFiles.length ? { mediaFiles } : {}) });
          attemptedWrite = true;
          const saved = await tx.saveDesignWorkflowState(projectId, state.version, state, input.action === "execution_path_select" ? { purpose: "execution_choice" } : undefined);
          await audit.append({ actorId: actor.id, action: "design_workflow_action_recorded", entityType: "design_workflow", entityId: projectId, occurredAt: timestamp, newValues: { action: input.action, stageId: input.stageId ?? null, eventId, onBehalfOfClient, proofAvailable: Boolean(proof), ...(mediaFiles.length ? { mediaCount: mediaFiles.length } : {}), version: saved.version, ...auditDetails }, reason: input.note || null }, tx);
          return { version: saved.version, replayed: false };
        });
      } catch (error) {
        if ((proof || mediaFiles.length) && attemptedWrite) {
          let latest: DesignWorkflowState | null;
          try { latest = await repository.findDesignWorkflowState(projectId); }
          catch { throw new WorkflowProofRetentionError(); }
          const committed = latest?.history.find((event) => event.idempotencyKey === input.idempotencyKey && event.actorId === actor.id && event.requestHash === hash);
          if (committed) {
            const attemptedReferences = [...(proof ? [proof.storageReference] : []), ...mediaFiles.map((item) => item.storageReference)];
            const committedReferences = [...(committed.proof ? [committed.proof.storageReference] : []), ...(committed.mediaFiles ?? []).map((item) => item.storageReference)];
            const sameEvidence = attemptedReferences.length === committedReferences.length && attemptedReferences.every((reference, index) => reference === committedReferences[index]);
            // A partial match is not a safe cleanup signal; retain the entire attempt for reconciliation.
            if (!sameEvidence && attemptedReferences.some((reference) => committedReferences.includes(reference))) throw new WorkflowProofRetentionError();
            return { version: latest!.version, replayed: !sameEvidence };
          }
          if (unknownCommit(error)) throw new WorkflowProofRetentionError();
        }
        if (error instanceof RepositoryConflictError) throw new ApiError(409, "WORKFLOW_VERSION_CONFLICT", "The workflow changed. Refresh and try again.");
        throw error;
      }
    }
  };
}

function wallAt(state: DesignWorkflowState, startsAt: string | null, offset: number, now: number): string | null {
  if (!startsAt) return null;
  const start = Date.parse(startsAt);
  let target = start + offset;
  for (const pause of state.pauses) {
    const pauseStart = Math.max(start, Date.parse(pause.startedAt));
    const pauseEnd = pause.endedAt ? Math.min(Date.parse(pause.endedAt), now) : now;
    if (pauseStart < target) target += Math.max(0, pauseEnd - pauseStart);
  }
  return new Date(target).toISOString();
}
type FurnitureReviewEvidence = { eventId: string; mediaId?: string; filename: string; mimeType: string; byteSize: number; source: "site_measurement" | "furniture_requirements" | "furniture_dimensions" };

type FurnitureRequirementsSubmission = { kind: "client" } | { kind: "reconciled" } | { kind: "legacy" } | { kind: "invalid" } | { kind: "combined"; event: DesignWorkflowHistoryEvent };
function furnitureRequirementsSubmission(state: DesignWorkflowState, stageId: string): FurnitureRequirementsSubmission {
  const current = state.stages.existing_furniture_dimensions;
  if (state.estimationWorkflowVersion === 3) {
    const request = current?.clientFurnitureRequest;
    if (!request) return { kind: current?.rooms ? "invalid" : "legacy" };
    return { kind: validClientFurnitureChoice(state, stageId) ? "client" : "invalid" };
  }
  if (current?.scopeReconciliation) return { kind: "reconciled" };
  const latest = state.history.filter(event => event.action === "furniture_scope" && event.stageId === stageId).at(-1);
  const pointer = current?.requirementsSubmissionEventId;
  const combined = pointer !== undefined || Boolean(latest && Object.hasOwn(latest.data ?? {}, "dimensions")) || Boolean(!current?.acceptedAt && current?.rooms?.some(room => room.dimensions));
  if (!combined) return { kind: "legacy" };
  const invalid = { kind: "invalid" } as const;
  const matches = state.history.filter(event => event.id === pointer);
  const event = matches.length === 1 ? matches[0] : undefined;
  if (!pointer || !current?.rooms || !event || event !== latest || event.actorRole !== "designer" || event.onBehalfOfClient) return invalid;
  const parsed = furnitureStoredScopeSchema.safeParse(event.data);
  if (!parsed.success) return invalid;
  const submitted = parsed.data;
  if (submitted.notApplicable ? submitted.rooms.length !== 0 : submitted.rooms.length === 0) return invalid;
  if (Boolean(current.noExistingFurniture) !== Boolean(submitted.notApplicable) || new Set(submitted.rooms.map(room => room.id)).size !== submitted.rooms.length || new Set(current.rooms.map(room => room.id)).size !== current.rooms.length || current.rooms.length !== submitted.rooms.length) return invalid;
  if (current.rooms.some(room => !submitted.rooms.some(saved => saved.id === room.id && saved.required === room.required))) return invalid;
  const required = current.rooms.filter(room => room.required);
  if (required.length && !event.proof || submitted.dimensions.length !== required.length || new Set(submitted.dimensions.map(room => room.roomId)).size !== submitted.dimensions.length || submitted.dimensions.some(room => !required.some(saved => saved.id === room.roomId))) return invalid;
  for (const room of current.rooms) {
    const dimensions = room.dimensions;
    if (!room.required) { if (dimensions) return invalid; else continue; }
    if (!dimensions || dimensions.submissionEventId !== pointer || dimensions.submittedAt !== event.at || room.uploadedAt !== event.at || room.proceed || !["pending", "changes_requested", "approved"].includes(dimensions.status) || !Number.isInteger(dimensions.revision) || dimensions.revision < 1) return invalid;
    const items = z.array(furnitureStoredItemSchema).safeParse(dimensions.items);
    const saved = submitted.dimensions.find(entry => entry.roomId === room.id)!;
    if (!items.success || JSON.stringify(items.data) !== JSON.stringify(saved.items)) return invalid;
  }
  return { kind: "combined", event };
}

function currentFurnitureSubmission(state: DesignWorkflowState, stageId: string, room: WorkflowRoom): DesignWorkflowHistoryEvent | undefined {
  const dimensions = room.dimensions;
  if (!dimensions) return undefined;
  const matches = state.history.filter((event) => event.id === dimensions.submissionEventId);
  const event = matches.length === 1 ? matches[0] : undefined;
  if (state.estimationWorkflowVersion === 3) return currentClientFurnitureSubmission(state, stageId, room);
  if (event?.action === "furniture_scope") {
    if (state.stages.existing_furniture_dimensions?.scopeReconciliation) {
      const parsed = furnitureStoredScopeSchema.safeParse(event.data);
      const entry = parsed.success ? parsed.data.dimensions.find(item => item.roomId === room.id) : undefined;
      return event.stageId === stageId && event.actorRole === "designer" && !event.onBehalfOfClient && event.proof && event.at === dimensions.submittedAt && entry && JSON.stringify(entry.items) === JSON.stringify(dimensions.items) ? event : undefined;
    }
    const bundle = furnitureRequirementsSubmission(state, stageId);
    return bundle.kind === "combined" && bundle.event.id === event.id ? event : undefined;
  }
  if (!event?.proof || event.action !== "furniture_upload" || event.stageId !== stageId || event.at !== dimensions.submittedAt || !["designer", "client", "admin", "super_admin"].includes(event.actorRole)) return undefined;
  if (event.onBehalfOfClient !== (event.actorRole === "admin" || event.actorRole === "super_admin")) return undefined;
  const submitted = furnitureStoredSubmissionSchema.safeParse(event.data);
  if (!submitted.success) return undefined;
  const entries = submitted.data.rooms.filter((entry) => entry.roomId === room.id);
  const currentItems = z.array(furnitureStoredItemSchema).safeParse(dimensions.items);
  return entries.length === 1 && currentItems.success && JSON.stringify(entries[0]!.items) === JSON.stringify(currentItems.data) ? event : undefined;
}

/** Reuse the workflow's evidence checks without disclosing documents or private history. */
export function projectStatusWorkflowEvidence(state: DesignWorkflowState, stages: readonly ProjectDesignWorkflowStage[]): { workflow: boolean; furniture: boolean } {
  const kickoff = stages.find(stage => stage.type === "internal_kickoff");
  const furniture = stages.find(stage => stage.type === "existing_furniture_dimensions");
  return {
    workflow: Boolean(kickoff && state.stages.internal_kickoff?.completedAt && !submittedInternalKickoffEvent(state, state.projectId, kickoff.id)),
    furniture: Boolean(furniture && (furnitureRequirementsSubmission(state, furniture.id).kind === "invalid" ||
      state.stages.existing_furniture_dimensions?.rooms?.some(room => room.dimensions && !currentFurnitureSubmission(state, furniture.id, room))))
  };
}

function projectFurnitureEvidence(stageId: string, state: DesignWorkflowState, canReadProof: boolean, context?: WorkflowStageContext): FurnitureReviewEvidence[] | undefined {
  if (!canReadProof || !context?.projectId || state.projectId !== context.projectId) return undefined;
  const evidence: FurnitureReviewEvidence[] = [];
  const completedAt = state.stages.site_measurement?.completedAt;
  const measurementEvents = completedAt && context.measurementStageId ? state.history.filter((event) => event.action === "measurement_complete" && event.stageId === context.measurementStageId && event.at === completedAt && event.actorRole === "designer" && !event.onBehalfOfClient) : [];
  const measurement = measurementEvents.length === 1 ? measurementEvents[0] : undefined;
  if (measurement) {
    if (measurement.proof) evidence.push({ eventId: measurement.id, filename: measurement.proof.originalFilename, mimeType: measurement.proof.mimeType, byteSize: measurement.proof.byteSize, source: "site_measurement" });
    for (const media of measurement.mediaFiles ?? []) evidence.push({ eventId: measurement.id, mediaId: media.id, filename: media.originalFilename, mimeType: media.mimeType, byteSize: media.byteSize, source: "site_measurement" });
  }
  const bundle = furnitureRequirementsSubmission(state, stageId);
  const declaration = bundle.kind === "combined" ? bundle.event : bundle.kind === "legacy" ? state.history.filter((event) => event.action === "furniture_scope" && event.stageId === stageId).at(-1) : undefined;
  if (declaration?.proof && declaration.actorRole === "designer" && !declaration.onBehalfOfClient) evidence.push({ eventId: declaration.id, filename: declaration.proof.originalFilename, mimeType: declaration.proof.mimeType, byteSize: declaration.proof.byteSize, source: "furniture_requirements" });
  const dimensionEventIds = new Set(evidence.map(entry => entry.eventId));
  for (const room of state.stages.existing_furniture_dimensions?.rooms ?? []) {
    const event = currentFurnitureSubmission(state, stageId, room);
    if (event?.proof && !dimensionEventIds.has(event.id)) {
      dimensionEventIds.add(event.id);
      evidence.push({ eventId: event.id, filename: event.proof.originalFilename, mimeType: event.proof.mimeType, byteSize: event.proof.byteSize, source: "furniture_dimensions" });
    }
  }
  return evidence;
}

function projectFurnitureProgress(current: WorkflowStageState, evidence?: FurnitureReviewEvidence[], canReadProof = false, requirementsSubmissionEventId?: string) {
  const requiredRooms = current.rooms?.filter((room) => room.required) ?? [];
  const readyRoomCount = requiredRooms.filter((room) => workflowFurnitureRoomReady(current, room)).length;
  const phase = current.completedAt ? "completed" as const
    : !current.rooms ? "requirements_pending" as const
    : current.scopeReturn ? "requirements_changes_requested" as const
    : !current.acceptedAt ? "awaiting_client_acceptance" as const
    : requiredRooms.some((room) => room.dimensions?.status === "changes_requested") ? "dimension_changes_requested" as const
    : requiredRooms.some((room) => room.dimensions?.status === "pending") ? "awaiting_dimension_approval" as const
    : "awaiting_dimensions" as const;
  return { phase, notApplicable: Boolean(current.noExistingFurniture), requiredRoomCount: requiredRooms.length, readyRoomCount, pendingRoomCount: requiredRooms.length - readyRoomCount, ...(requirementsSubmissionEventId && canReadProof ? { requirementsSubmissionEventId } : {}), ...(current.scopeReturn && canReadProof ? { scopeReturn: { ...current.scopeReturn } } : {}), ...(evidence ? { evidence } : {}) };
}

function confirmedSpacePlanning(state: DesignWorkflowState, stageId: string, source: WorkflowSpacePlanningSource | null | undefined, clientId?: string): boolean {
  const current = state.stages.space_planning_tentative_look_feel;
  const approval = current?.spacePlanningApproval;
  if (!current?.completedAt || !approval || !source?.readyForCompletion || approval.estimateId !== source.estimateId || approval.designPlanVersion !== source.designPlanVersion || approval.reviewRoundId !== source.reviewRoundId) return false;
  const events = state.history.filter(event => event.action === "space_planning_complete" && event.stageId === stageId && event.at === current.completedAt);
  return events.length === 1 && matchesSpacePlanningCompletion(events[0]!, approval, current.completedAt, clientId);
}

export function projectOperationalStage(stage: ProjectDesignWorkflowStage, state: DesignWorkflowState, capabilities: WorkflowCapabilities, now: Date, actorId: string, measurementAssigneeName?: string, context?: WorkflowStageContext) {
  const stored = state.stages[stage.type] ?? {};
  const furnitureReview = stage.type === "existing_furniture_dimensions" && (capabilities.client || capabilities.designer) && !capabilities.representative
    ? projectedFurnitureReview(state, stage.id, context) : undefined;
  const spacePlanning = stage.type === "space_planning_tentative_look_feel" ? context?.spacePlanning : undefined;
  const validSpaceCompletion = stage.type !== "space_planning_tentative_look_feel" || spacePlanning?.reviewStatus !== "awaiting_designer_renders" && confirmedSpacePlanning(state, stage.id, spacePlanning, context?.projectClientId);
  const validKickoffCompletion = stage.type !== "client_kickoff" || workflowClientKickoffCompleted(state);
  const currentApprovalClient = spacePlanning?.portalApproverId === undefined || spacePlanning.portalApproverId === context?.projectClientId;
  const submittedAt = currentApprovalClient && spacePlanning?.submittedAt && Date.parse(spacePlanning.submittedAt) <= now.getTime() ? spacePlanning.submittedAt : undefined;
  const current = validSpaceCompletion && validKickoffCompletion ? stored :
    submittedAt ? { ...stored, completedAt: submittedAt, timingBasis: "sequential" as const } : { ...stored, completedAt: undefined };
  const at = current.completedAt ? Date.parse(current.completedAt) : now.getTime();
  const clock = WORKFLOW_STAGE_CLOCKS[stage.type];
  const legacyCompleted = Boolean(clock && stored.completedAt && !stored.timingBasis);
  const legacyStartDays = legacyCompleted && stage.type !== "internal_kickoff" ? 3 : 0;
  const startsAt = legacyCompleted ? workflowDesignStartAt(state) : workflowStageTimingStartAt(state, stage.type, at);
  const elapsed = workflowStageElapsedMs(state, startsAt, at);
  const paused = Boolean(startsAt) && workflowIsPaused(state) && !current.completedAt;
  const activeElapsed = clock ? Math.max(0, elapsed - legacyStartDays * DAY) : 0;
  let clientElapsed = 0;
  let owner = "Designer";
  if (stage.type === "client_kickoff" && startsAt && current.requestedAt) {
    const requestedElapsed = workflowStageElapsedMs(state, startsAt, Date.parse(current.requestedAt));
    const choices: Array<{ at: string; data?: Record<string, unknown> }> = state.history.filter((event) => event.action === "client_kickoff_schedule" && Date.parse(event.at) <= at);
    if (choices.length === 0 && current.scheduledAt) choices.push({ at: current.requestedAt, data: { scheduledAt: current.scheduledAt } });
    choices.forEach((choice, index) => {
      const selected = choice.data?.scheduledAt ?? (index === choices.length - 1 ? current.scheduledAt : undefined);
      if (typeof selected !== "string") return;
      const selectedAt = Date.parse(selected);
      const selectedElapsed = selectedAt - Date.parse(startsAt) - workflowPausedMs(state, Math.min(selectedAt, at), Date.parse(startsAt));
      if (selectedElapsed <= 4 * DAY) return;
      const segmentStart = Math.max(4 * DAY, requestedElapsed, workflowStageElapsedMs(state, startsAt, Date.parse(choice.at)));
      const nextChoice = choices[index + 1];
      const segmentEnd = nextChoice ? workflowStageElapsedMs(state, startsAt, Date.parse(nextChoice.at)) : elapsed;
      clientElapsed += Math.max(0, segmentEnd - segmentStart);
      if (!nextChoice && elapsed > segmentStart) owner = "Client";
    });
  }
  const furnitureSubmission = stage.type === "existing_furniture_dimensions" ? furnitureRequirementsSubmission(state, stage.id) : undefined;
  const actions = workflowAvailableActions(state, stage.type, capabilities, now.getTime(), actorId, context).map(action => {
    if (furnitureSubmission?.kind !== "combined") return action;
    if (action.id === "furniture_accept") return { ...action, label: "Approve requirements and dimensions" };
    if (action.id === "furniture_scope_return") return { ...action, label: "Send back requirements and dimensions" };
    return action;
  });
  const submitted = submittedInternalKickoffEvent(state, context?.projectId, context?.internalKickoffStageId);
  const canReadProof = capabilities.client || capabilities.designer || capabilities.manager || capabilities.sales;
  const canReadFurnitureDetails = canReadProof && context?.projectId === state.projectId;
  const showSubmittedDocument = stage.type === "client_kickoff" ? capabilities.client : stage.type === "internal_kickoff" && stage.id === submitted?.stageId && canReadProof;
  const submittedDocument = showSubmittedDocument && submitted?.proof ? { eventId: submitted.id, filename: submitted.proof.originalFilename, mimeType: submitted.proof.mimeType, uploadedAt: submitted.at } : undefined;
  const digitalHandoff = stage.type === "client_kickoff" && capabilities.client && submitted && !submitted.proof ? { eventId: submitted.id } : undefined;
  const checklist = stage.type === "client_kickoff" && submitted && !submitted.proof
    ? matchingKickoffChecklist(state, submitted) : undefined;
  const kickoffDesigner = stage.type === "client_kickoff" && submitted && !submitted.proof && capabilities.designer &&
    actorId === context?.clientKickoffDesigner?.id ? context.clientKickoffDesigner : undefined;
  const handoffSignedAt = digitalKickoffEvidence(submitted?.data)?.signedAt;
  const checklistState = {
    version: checklist?.version ?? 0,
    designerSignedAt: checklist?.designerSignoff?.at ?? null,
    clientAcknowledgedAt: checklist?.clientAcknowledgement?.at ?? null
  };
  const clientKickoffChecklist = kickoffDesigner && (checklist || !workflowClientKickoffCompleted(state)) ? {
    ...checklistState,
    header: {
      projectId: state.projectId,
      clientName: kickoffDesigner.clientName,
      designer: checklist?.designerSignoff?.actorName ?? kickoffDesigner.name,
      handoffSignedAt: typeof handoffSignedAt === "string" ? handoffSignedAt : kickoffDesigner.handoffSignedAt,
      kickoffAt: checklist?.signedKickoffAt ?? current.scheduledAt ?? null
    },
    answers: checklist?.answers ?? {},
    canEdit: actions.some(action => action.id === "client_kickoff_checklist_save" && !action.disabledReason)
  } : capabilities.client && !capabilities.representative && checklist?.designerSignoff ? checklistState : undefined;
  const reasons: string[] = [];
  if (stage.type === "client_kickoff" && !current.completedAt) {
    const reason = kickoffChoiceBlocker(state, capabilities.client && !capabilities.representative);
    if (reason) reasons.push(reason);
  }
  if (state.estimationWorkflowVersion === 3 && !state.quotationLocked && !(state.furnitureVisitFeeRevision &&
    ["existing_furniture_dimensions", "client_kickoff"].includes(stage.type))) reasons.push("Awaiting Client approval of the Designer-revised quotation.");
  else if (!workflowDesignStartAt(state)) reasons.push(state.estimationWorkflowVersion === 2 ? "Awaiting Client pre-estimate approval before design starts." : paymentBlockingReason(context));
  if (stage.type === "internal_kickoff" && !current.completedAt && capabilities.designer && context?.salesDesignHandoffRequired) reasons.push(HANDOFF_REQUIRED);
  if (paused) reasons.push("Site access is unavailable. All workflow clocks are paused.");
  if (stage.type === "existing_furniture_dimensions" && state.estimationWorkflowVersion === 3 && state.designApprovalLocked) reasons.push("Reopen design review before changing furniture information.");
  if (furnitureReview) reasons.push(furnitureReview.status === "source_issue" ? furnitureReview.reason : "Awaiting Client furniture confirmation.");
  if (!current.completedAt && (stage.type !== "space_planning_tentative_look_feel" || spacePlanning || context?.spacePlanningIssue || stored.spacePlanningApproval)) {
    const prerequisiteStage = stage.type === "existing_furniture_dimensions" && state.estimationWorkflowVersion === 3 ? "client_kickoff" : stage.type;
    reasons.push(...workflowStagePrerequisiteBlockers(state, prerequisiteStage));
  }
  if (stage.type === "site_measurement" && state.estimationWorkflowVersion === 3 && !current.completedAt && !context?.measurementOwners?.length) {
    reasons.push(context?.measurementAssignmentReason ?? "Assign a Secondary Designer in Design team to carry out onsite measurement.");
  }
  const completionReasons: string[] = [];
  if (stage.type === "space_planning_tentative_look_feel") {
    reasons.push(...workflowSubmissionBlockers(state, undefined, "upload"));
    completionReasons.push(...workflowSubmissionBlockers(state));
    if (context?.spacePlanningIssue) { reasons.push(context.spacePlanningIssue); completionReasons.push(context.spacePlanningIssue); }
    if (spacePlanning) {
      reasons.push(...spacePlanning.entryBlockingReasons);
      if (!current.completedAt) completionReasons.push(...spacePlanning.blockingReasons);
    }
    if (stored.completedAt && !current.completedAt && spacePlanning?.reviewStatus === "approved") {
      reasons.push("The historical completion does not match the current approved Design plan.");
    }
    completionReasons.push(...reasons);
  }
  const facts: Array<{ label: string; value: string }> = [];
  for (const [field, label] of [["meetingAt", "Meeting conducted"], ["calendarAcceptedAt", "Sales calendar accepted"], ["requestedAt", "Meeting requested"], ["preferredAt", "Requested meeting date"], ["scheduledAt", "Client meeting date"], ["handedOverAt", "Client handed over keys"], ["receivedAt", "Designer received keys"], ["mediaFolderUrl", "Photos and videos folder"]] as const) if (current[field]) facts.push({ label, value: current[field]! });
  if (stage.type === "site_measurement" && state.estimationWorkflowVersion === 3) {
    if (context?.measurementOwners?.length) facts.push({ label: current.completedAt ? "Current Secondary Designers" : context.measurementOwners.length === 1 ? "Secondary Designer" : "Secondary Designers", value: context.measurementOwners.map(person => person.name).join(", ") });
    const completion = current.completedAt ? state.history.find(event => event.action === "measurement_complete" && event.stageId === stage.id && event.at === current.completedAt) : undefined;
    if (completion) facts.push({ label: "Measurement completed by", value: completion.actorName });
  } else if (current.assignedDesignerId) facts.push({ label: "Assigned measurement Designer", value: measurementAssigneeName ?? "Assigned project Designer" });
  if (current.handoverAcknowledgedAt) facts.push({ label: "Design handover acknowledged by", value: current.handoverAcknowledgedByName ?? "Designer" }, { label: "Design handover acknowledged at", value: current.handoverAcknowledgedAt });
  if (current.managerHandedOverAt) facts.push({ label: "Previous manager handover", value: current.handoverManagerName ?? "Design Manager" }, { label: "Previous manager handover recorded at", value: current.managerHandedOverAt });
  if (current.noExistingFurniture) facts.push({ label: "Existing furniture", value: current.acceptedAt ? "Not applicable — accepted by Client" : "Not applicable — Client confirmation required" });
  const history = state.history.filter((event) => event.stageId === stage.id).map((event) => ({ id: event.id, action: event.action, actorName: event.actorName, actorRole: event.actorRole, onBehalfOfClient: event.onBehalfOfClient, at: event.at, mediaFiles: canReadProof ? (event.mediaFiles ?? []).map(({ id, originalFilename, mimeType, byteSize, kind }) => ({ id, filename: originalFilename, mimeType, byteSize, kind })) : [], note: event.action === "internal_kickoff_complete" && actorId && !capabilities.designer && !capabilities.sales && !capabilities.manager ? "" : event.note, proofAvailable: Boolean(event.proof) && (event.action !== "internal_kickoff_complete" || capabilities.designer || capabilities.sales || capabilities.manager || capabilities.client && submitted?.id === event.id) }));
  const reminders: Array<{ id: string; label: string; dueAt: string }> = [];
  if (capabilities.manager && clock && !current.completedAt && startsAt && !paused) {
    const greenEnd = clock.bands[0] * DAY;
    const reminderAt = elapsed >= greenEnd ? greenEnd + Math.floor((elapsed - greenEnd) / 10_800_000) * 10_800_000 : greenEnd - DAY;
    if (elapsed >= reminderAt) reminders.push({ id: `${state.projectId}:${stage.id}:${reminderAt}`, label: elapsed >= greenEnd ? "Stage SLA needs attention" : "Stage approaches Yellow in one day", dueAt: wallAt(state, startsAt, reminderAt, at)! });
  }
  return {
    ...(state.estimationWorkflowVersion === 3 ? { workflowVersion: 3 as const } : {}),
    status: (furnitureReview ? "blocked" : current.completedAt ? "completed" : !startsAt ? "not_started" : reasons.length ? "blocked" : "in_progress") as "completed" | "blocked" | "not_started" | "in_progress",
    version: state.version, availableActions: actions,
    ...(furnitureReview ? { furnitureReview } : {}),
    timing: {
      state: current.completedAt ? current.noExistingFurniture ? "not_applicable" : "completed" : !startsAt ? "waiting" : paused ? "paused" : clock ? "running" : "not_applicable",
      startsAt: legacyCompleted ? wallAt(state, startsAt, legacyStartDays * DAY, at) : startsAt,
      originalTargetAt: startsAt && clock ? new Date(Date.parse(startsAt) + clock.bands[0] * DAY).toISOString() : null,
      targetAt: clock ? wallAt(state, startsAt, clock.bands[0] * DAY, at) : null,
      endsAt: current.completedAt ?? null,
      slaAllowanceMs: clock ? clock.bands[0] * DAY : null,
      remainingMs: clock && startsAt ? Math.max(0, clock.bands[0] * DAY - elapsed) : null,
      band: clock && startsAt ? elapsed <= clock.bands[0] * DAY ? "On track" : elapsed <= clock.bands[1] * DAY ? "Yellow" : elapsed <= clock.bands[2] * DAY ? "Late" : "Overdue" : null,
      clockOwner: clock && startsAt ? owner : null, designerElapsedMs: Math.max(0, activeElapsed - clientElapsed), clientElapsedMs: clientElapsed
    }, blockingReasons: [...new Set(reasons)], facts, history, reminders,
    ...(spacePlanning && canReadProof ? { spacePlanning: { estimateId: spacePlanning.estimateId, designPlanVersion: spacePlanning.designPlanVersion, reviewRoundId: spacePlanning.reviewRoundId, totalImages: spacePlanning.totalImages, approvedImages: spacePlanning.approvedImages, readyForCompletion: false, reviewStatus: currentApprovalClient && (spacePlanning.reviewStatus !== "awaiting_client_render_approval" || submittedAt) && (spacePlanning.reviewStatus !== "awaiting_client_layout_review" || Date.parse(spacePlanning.layoutSubmittedAt ?? "") <= now.getTime()) ? spacePlanning.reviewStatus : undefined, completedAt: current.completedAt ?? null, completionBlockingReasons: [...new Set(completionReasons)] } } : {}),
    ...(stage.type === "existing_furniture_dimensions" ? { furniture: projectFurnitureProgress(current, projectFurnitureEvidence(stage.id, state, canReadProof, context), canReadFurnitureDetails, furnitureSubmission?.kind === "combined" ? furnitureSubmission.event.id : undefined),
      ...(current.clientFurnitureRequest && canReadFurnitureDetails ? { clientFurnitureRequest: { ...structuredClone(current.clientFurnitureRequest),
        assistanceFeePaise: state.furnitureVisitFeeAccepted ? current.clientFurnitureRequest.assistanceFeePaise : null } } : {}) } : {}),
    ...(submittedDocument ? { submittedDocument } : {}),
    ...(digitalHandoff ? { digitalHandoff } : {}),
    ...(clientKickoffChecklist ? { clientKickoffChecklist } : {}),
    ...(current.rooms ? { rooms: current.rooms.map((room) => ({ id: room.id, name: room.name, required: room.required, hasDimensions: Boolean(room.uploadedAt), canProceed: workflowFurnitureRoomReady(current, room), ...(room.dimensions && canReadFurnitureDetails ? { dimensions: structuredClone(room.dimensions) } : {}) })) } : {})
  };
}

export class WorkflowProofRetentionError extends ApiError {
  constructor() { super(503, "WORKFLOW_OUTCOME_UNCERTAIN", "This action could not be confirmed. Refresh before retrying."); }
}
function unknownCommit(error: unknown): boolean {
  const visited = new Set<object>();
  let current = error;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const value = current as { hasErrorLabel?: (label: string) => boolean; errorLabels?: unknown; cause?: unknown };
    if (value.hasErrorLabel?.("UnknownTransactionCommitResult") || Array.isArray(value.errorLabels) && value.errorLabels.includes("UnknownTransactionCommitResult")) return true;
    current = value.cause;
  }
  return false;
}

export function workflowRoomFingerprints(source: WorkflowEstimateRoomContext): Record<string, string> {
  return Object.fromEntries(source.rooms.map(room => [room.id, sha256Hex(JSON.stringify({ name: room.name, dimensions: room.estimateDimensions ?? null, items: [...room.estimateItems].sort((a, b) => a.id.localeCompare(b.id)) }))]));
}

function workflowGeometryFingerprints(source: WorkflowEstimateRoomContext): Record<string, string> {
  return Object.fromEntries(source.rooms.map(room => [room.id, sha256Hex(JSON.stringify({ name: room.name, dimensions: room.estimateDimensions ?? null }))]));
}

function projectedFurnitureReview(state: DesignWorkflowState, stageId: string, context?: WorkflowStageContext) {
  if (!context || context.furnitureRoomSource === undefined && !context.furnitureRoomSourceIssue) return undefined;
  if (context.furnitureRoomSourceIssue && state.estimationWorkflowVersion === 3 && state.stages.existing_furniture_dimensions?.acceptedAt) {
    return furnitureReviewSourceIssue();
  }
  return furnitureScopeReview(state, stageId, context.furnitureRoomSource ?? null, context.projectClientId);
}

function furnitureReviewSourceIssue() {
  return { status: "source_issue" as const, affectedRoomIds: [], currentRooms: [],
    reason: "The approved estimate for this furniture confirmation could not be verified. Refresh the project before continuing." };
}

function furnitureScopeReview(state: DesignWorkflowState, stageId: string, source: WorkflowEstimateRoomContext | null,
  clientId?: string | null) {
  const furniture = state.stages.existing_furniture_dimensions;
  if (state.estimationWorkflowVersion !== 3 || !state.quotationLocked || !furniture?.acceptedAt || !clientId) return undefined;
  if (source && furniture.scopeEstimateId === source.estimateId && furniture.scopeEstimateVersion === source.estimateVersion) return undefined;
  if (workflowClientKickoffCompleted(state) && furnitureConfirmationMatchesScope(state, stageId, source)) return undefined;
  if (!source || !source.estimateId || furniture.scopeEstimateId !== source.estimateId ||
    !Number.isSafeInteger(source.estimateVersion) || !furniture.scopeEstimateVersion ||
    source.estimateVersion <= furniture.scopeEstimateVersion || !source.rooms.length ||
    new Set(source.rooms.map(room => room.id)).size !== source.rooms.length || source.rooms.some(room => !room.id.trim()) ||
    state.designApprovalLocked) {
    return furnitureReviewSourceIssue();
  }
  const storedFingerprints = furniture.scopeRoomFingerprints ?? {};
  const currentFingerprints = workflowGeometryFingerprints(source);
  const savedIds = furniture.rooms?.map(room => room.id) ?? [];
  const affectedRoomIds = [...new Set([...savedIds, ...Object.keys(storedFingerprints), ...Object.keys(currentFingerprints)])].filter(id =>
    !savedIds.includes(id) || !Object.hasOwn(storedFingerprints, id) ||
    !Object.hasOwn(currentFingerprints, id) || storedFingerprints[id] !== currentFingerprints[id]
  );
  const canConfirmSaved = !affectedRoomIds.length && new Set(savedIds).size === savedIds.length &&
    !furniture.scopeReturn && furniture.clientFurnitureRequest?.respondedById === clientId &&
    validClientFurnitureChoice(state, stageId) && furniture.rooms?.every(room =>
      room.dimensions ? Boolean(currentClientFurnitureSubmission(state, stageId, room)) : !room.required);
  return {
    status: canConfirmSaved ? "confirm_saved" as const : "update_details" as const,
    approvedScopeRevision: source.estimateVersion,
    affectedRoomIds,
    currentRooms: source.rooms.map(({ id, name }) => ({ id, name }))
  };
}

/** An approved item edit can leave the Client's original no-furniture confirmation applicable. */
function furnitureConfirmationMatchesScope(state: DesignWorkflowState, stageId: string | undefined,
  source: WorkflowEstimateRoomContext | null): boolean {
  const furniture = state.stages.existing_furniture_dimensions;
  if (!source || !furniture || furniture.scopeEstimateId !== source.estimateId) return false;
  const savedVersion = furniture.scopeEstimateVersion;
  if (savedVersion === source.estimateVersion) return true;
  const request = furniture.clientFurnitureRequest;
  if (state.estimationWorkflowVersion !== 3 || !state.quotationLocked || !stageId || !source.estimateId.trim() ||
    savedVersion === undefined || !Number.isSafeInteger(savedVersion) || savedVersion < 1 ||
    !Number.isSafeInteger(source.estimateVersion) || source.estimateVersion <= savedVersion ||
    furniture.noExistingFurniture !== true || furniture.scopeReturn || request?.hasFurniture !== false ||
    request.needsAssistance !== null || request.assistanceFeePaise !== null ||
    !validClientFurnitureChoice(state, stageId) || request.roomIds.length !== 0) return false;

  const savedFingerprints = furniture.scopeRoomFingerprints;
  const savedRooms = furniture.rooms;
  if (!savedFingerprints || !savedRooms || !source.rooms.length ||
    savedRooms.length !== source.rooms.length || Object.keys(savedFingerprints).length !== source.rooms.length) return false;
  const savedRoomIds = new Set(savedRooms.map(room => room.id));
  const currentRoomIds = new Set(source.rooms.map(room => room.id));
  if (savedRoomIds.size !== savedRooms.length || currentRoomIds.size !== source.rooms.length ||
    source.rooms.some(room => !room.id.trim() || !savedRoomIds.has(room.id))) return false;

  // The recorded fingerprint includes null when the estimate has no room dimensions.
  const currentFingerprints = workflowGeometryFingerprints(source);
  return source.rooms.every(room => Object.hasOwn(savedFingerprints, room.id) &&
    savedFingerprints[room.id] === currentFingerprints[room.id]);
}

/** Reconcile the current room source while retaining immutable evidence and unaffected approvals. */
export async function reconcileWorkflowRoomScope(repository: AppRepository, projectId: string, at: string): Promise<string[]> {
  const state = await hydrateDesignWorkflowState(repository, projectId, await repository.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId), true);
  if (state.estimationWorkflowVersion !== 2 && state.estimationWorkflowVersion !== 3) return [];
  const source = await repository.findDesignWorkflowRoomContext(projectId, true);
  if (!source) blocked(["The saved estimate rooms are unavailable for reconciliation."]);
  const fingerprints = state.estimationWorkflowVersion === 3 ? workflowGeometryFingerprints(source!) : workflowRoomFingerprints(source!);
  const furniture = state.stages.existing_furniture_dimensions;
  const affected = new Set<string>();
  if (furniture?.scopeEstimateVersion !== undefined && furniture.scopeEstimateVersion !== source!.estimateVersion) {
    const prior = furniture.scopeRoomFingerprints ?? {};
    for (const roomId of new Set([...Object.keys(prior), ...Object.keys(fingerprints)])) if (prior[roomId] !== fingerprints[roomId]) affected.add(roomId);
  }
  // In v3 only the linked Client can rebind the furniture confirmation.
  if (state.estimationWorkflowVersion === 2 && furniture?.scopeEstimateVersion !== undefined && furniture.scopeEstimateVersion !== source.estimateVersion) {
    const currentRooms = furniture.rooms ?? [];
    const roomSetChanged = currentRooms.length !== source.rooms.length || currentRooms.some(room => !fingerprints[room.id]);
    furniture.scopeReconciliation = { at, previousRevision: furniture.scopeEstimateVersion, affectedRoomIds: [...affected] };
    furniture.scopeEstimateVersion = source.estimateVersion;
    furniture.scopeRoomFingerprints = fingerprints;
    furniture.rooms = source.rooms.map(room => {
      const priorRoom = currentRooms.find(saved => saved.id === room.id);
      if (priorRoom && !affected.has(room.id)) return priorRoom;
      const required = (priorRoom?.required ?? true) && room.estimateItems.length > 0;
      return { ...priorRoom, id: room.id, name: room.name, required, uploadedAt: priorRoom?.uploadedAt ?? null, proceed: false,
        ...(priorRoom?.dimensions ? { dimensions: { ...priorRoom.dimensions, status: "changes_requested" as const, reviewedAt: at, returnReason: "Estimate scope changed; confirm dimensions for the revised items." } } : {}) };
    });
    if (affected.size) {
      delete furniture.completedAt;
      if (roomSetChanged || furniture.noExistingFurniture) { delete furniture.acceptedAt; delete furniture.requirementsSubmissionEventId; furniture.noExistingFurniture = false; }
    }
  }
  reconcileSiteMeasurementScope(state, source, at);
  // Keep earlier space-planning evidence; its source check exposes stale confirmation until reapproved.
  await repository.saveDesignWorkflowState(projectId, state.version, state);
  return [...affected];
}

function reconcileSiteMeasurementScope(state: DesignWorkflowState, source: WorkflowEstimateRoomContext, at: string) {
  const measurement = state.stages.site_measurement;
  const saved = measurement?.scopeRoomFingerprints;
  if (!measurement || !saved) return;
  const geometry = workflowGeometryFingerprints(source);
  const affectedRoomIds = [...new Set([...Object.keys(geometry), ...Object.keys(saved)])].filter(id => geometry[id] !== saved[id]);
  if (affectedRoomIds.length) {
    delete measurement.completedAt;
    measurement.scopeReconciliation = { at, previousRevision: measurement.scopeEstimateVersion ?? 0, affectedRoomIds };
  }
}
