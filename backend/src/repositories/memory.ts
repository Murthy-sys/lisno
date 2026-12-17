import { isScoredLeadStage, leadHealthOrderRank } from "../domain/lead-health.js";
import { deletedUserEmailKey } from "./deleted-user-email.js";
import { CLOSED_LEAD_STAGES, SALES_NEXT_ACTION_SOURCES } from "../contracts/lead-follow-up.js";
import { defaultExecutionPolicy } from "../domain/vendor-execution.js";
import type { DashboardHeadlineObservation } from "../contracts/super-admin-dashboard.js";
import { HEADLINE_DEFINITION_VERSION, headlineObservationSlot } from "../domain/dashboard-headline-history.js";
import { memoryHeadlineCounts } from "./dashboard-headline-history.js";
import { createExecutionTimingSnapshot } from "../domain/execution-timing.js";
import { calculateWorkflowTimelines, defaultWorkflowTimelines } from "../contracts/workflow-timelines.js";
import { handoffTaskState } from "../domain/sales-design-handoff.js";
import { FURNITURE_VISIT_FEE_PAISE, isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import { availableSuperAdminSeat, requireRemainingSuperAdmin, SUPER_ADMIN_SEATS } from "../domain/super-admin-seats.js";
import { materialSelectionSaveIsValid } from "../domain/material-selections.js";
import { userAuthorizationVersion } from "../domain/user-authorization-version.js";
import { executionChoicePreservationIssue } from "../domain/project-execution-choice.js";
import { readUserLanguages, sameUserLanguages } from "../domain/user-languages.js";
import { normalizeUserLocation } from "../domain/user-location.js";
import { memoryUserResponsibilityCounts, memoryUserResponsibilities } from "./user-responsibilities.js";
import { projectNumbersForProjectIds, readProjectNumber } from "../domain/project-number.js";
import { readProjectInitiationMetadata } from "../domain/project-initiation-metadata.js";
import { projectManagerAssignmentFromProjection } from "../domain/project-manager-assignment-projection.js";
import { workflowSpacePlanningSource } from "../domain/workflow-space-planning.js";
import { workflowTaskDueAt } from "../domain/project-workflow.js";
import { furnitureUomOption } from "../domain/workflow-uoms.js";
import { normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import { workflowApprovedLines, workflowEstimateRoomDimensions, workflowEstimateRooms, WorkflowEstimateSourceError } from "../domain/workflow-estimate-items.js";
import { resolveQuotationApprovalFromRounds } from "../services/quotation-approval-state.service.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { timingSafeEqual } from "node:crypto";

import { normalizeEmail } from "../domain/email.js";
import {
  INVITABLE_ROLE_CODES,
  USER_INVITATION_DELIVERY_FAILURE_CODE_PATTERN,
  USER_INVITATION_TOKEN_HASH_PATTERN,
  USER_INVITATION_TTL_MS,
  VENDOR_ID_PATTERN,
  invitationEmailSchema,
  invitationNameSchema,
  normalizeInvitationEmail,
  normalizeInvitationMobile,
  presentationStatusForInvitation,
  tokenValidityForInvitation
} from "../domain/user-invitations.js";
import {
  PASSWORD_RESET_DELIVERY_FAILURE_CODE_PATTERN,
  PASSWORD_RESET_TOKEN_HASH_PATTERN,
  PASSWORD_RESET_TTL_MS
} from "../domain/password-resets.js";
import {
  hasPermission,
  PROJECT_MODULES,
  REQUESTABLE_PROJECT_MODULES
} from "../domain/authorization.js";
import {
  grantCanSupplyProjectModuleScope,
  legacyRelationshipAllows
} from "../domain/project-access.js";
import { demoSeedData } from "../seed/data.js";
import { adminProjectSummary } from "./admin-project-summary.js";
import {
  memorySuperAdminDashboardOverview,
  memorySuperAdminDashboardProjects,
  memorySuperAdminDashboardWorkforce
} from "./super-admin-dashboard.js";
import {
  RepositoryConflictError,
  RepositoryNotFoundError,
  type AppRepository,
  type AccessRequestRecord,
  type AccessRequestTransition,
  type AdminProjectStatusCounts,
  type AuditEventRecord,
  type AuditFilters,
  type DesignExtractionJobRecord,
  type DesignSectionRecord,
  type DesignSectionRevisionRecord,
  type DesignStageRecord,
  type DesignSourcePageRecord,
  type ExtractionDraftReplacement,
  type DesignVersionRecord,
  type EvaluationRecord,
  type EstimateSummaryRecord,
  type EstimatorOption,
  type FloorRecord,
  type LeadActivityRecord,
  type LeadRecord,
  type LeadStageTransitionRecord,
  type ManagerTreeNode,
  type NewAccessRequest,
  type NewProjectAccessGrant,
  type NewUser,
  type ProjectHierarchy,
  type ProjectRecord,
  type ProjectAccessGrantRecord,
  type PasswordResetRequestRecord,
  type SeedData,
  type TaskEventRecord,
  type TaskFilters,
  type TaskRecord,
  type UserInvitationAdminRecord,
  type UserInvitationRecord,
  type UserRecord
} from "./types.js";

const clone = <T>(value: T): T => structuredClone(value);
const byNameThenId = <T extends { id: string; name: string }>(left: T, right: T) =>
  left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
const byOrderThenId = <T extends { id: string; order: number }>(left: T, right: T) =>
  left.order - right.order || left.id.localeCompare(right.id);
const byDateThenId = <T extends { id: string }>(
  field: keyof T,
  left: T,
  right: T
) =>
  new Date(String(left[field])).getTime() -
    new Date(String(right[field])).getTime() ||
  left.id.localeCompare(right.id);
const newestProjectFirst = (left: ProjectRecord, right: ProjectRecord) =>
  new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime() ||
  right.id.localeCompare(left.id);
const adminProjectNameCollator = new Intl.Collator("en", { sensitivity: "accent", numeric: false });

interface MemorySnapshot {
  state: SeedData;
  counters: Map<string, number>;
  timestamp: number;
}

function memoryAdminEstimateSummaries(state: SeedData): EstimateSummaryRecord[] {
  const rounds = state.estimateReviewRounds ?? [];
  return (state.estimateSummaries ?? []).map((estimate) => {
    const project = state.projects.find(candidate => candidate.id === estimate.projectId);
    return estimate.estimation?.workflowVersion === 3
      ? { ...estimate, quotationApproval: resolveQuotationApprovalFromRounds({ ...estimate, _id: estimate.id }, rounds,
        { clientId: project?.clientId, primaryDesignerId: project?.primaryDesignerId, assignedEstimatorId: project?.assignedEstimatorId }) }
      : estimate;
  });
}

const snapshotReaders = new WeakMap<AppRepository, () => MemorySnapshot>();
const mutationMethods = new Set<keyof AppRepository>([
  "saveWorkflowTimelineConfiguration",
  "saveProjectInitiationDefaults",
  "saveDesignRequirementsState",
  "saveMaterialSelection",
  "saveDesignWorkflowState",
  "acceptFurnitureVisitFee",
  "saveSalesDesignHandoff",
  "createWorkflowUom",
  "referenceWorkflowUoms",
  "coordinateClientEmail",
  "saveProjectClientInvitation",
  "linkProjectClient",
  "createProjectInitiationReceipt",
  "createUserInvitation",
  "supersedeUserInvitation",
  "resendUserInvitation",
  "revokeUserInvitation",
  "acceptUserInvitation",
  "updateUserInvitationDelivery",
  "createPasswordReset",
  "supersedePasswordReset",
  "completePasswordReset",
  "updatePasswordResetDelivery",
  "coordinateAuthorizationMutation",
  "createAccessRequest",
  "findOrCreatePendingAccessRequest",
  "transitionAccessRequest",
  "createProjectAccessGrant",
  "findOrCreateActiveProjectAccessGrant",
  "revokeProjectAccessGrant",
  "revokeActiveProjectAccessGrantsForUser",
  "createProject",
  "createLead",
  "updateLead",
  "appendLeadActivity",
  "appendLeadStageTransition",
  "createHistoricalDeal",
  "updateHistoricalDeal",
  "deleteHistoricalDeal",
  "createUser",
  "updateUser",
  "deleteUser",
  "releaseDeletedUserEmailForVendorInvitation",
  "updateUserCredentials",
  "setUserProfilePhoto",
  "clearUserProfilePhoto",
  "linkUnclaimedProjectsToClient",
  "createFloor",
  "createDesignStage",
  "createTask",
  "updateTask",
  "appendTaskEvent",
  "createDesignVersion",
  "createNextDesignVersion",
  "updateDesignVersion",
  "enqueueExtractionJob",
  "claimExtractionJob",
  "claimExtractionJobById",
  "renewExtractionJobLease",
  "completeExtractionJob",
  "failExtractionJob",
  "replaceExtractionDraft",
  "createManualSection",
  "updateDraftSection",
  "createSectionRevision",
  "retryExtractionJob",
  "recoverFailedExtractionJob",
  "submitDesignSectionDrafts",
  "decideSubmittedSectionRevision",
  "createEvaluation",
  "appendAuditEvent"
]);

export function createMemoryRepository(seed: SeedData = demoSeedData): AppRepository {
  const normalizedSeed = clone(seed);
  normalizedSeed.userInvitations ??= [];
  normalizedSeed.passwordResetRequests ??= [];
  normalizedSeed.users = normalizedSeed.users.map((user) => ({
    ...user,
    accountKind: user.accountKind === "development_demo" ? "development_demo" : "standard",
    version: user.version ?? 1,
    sessionVersion: user.sessionVersion ?? 1
  }));
  normalizedSeed.estimateResponsibilities ??= [];
  normalizedSeed.estimateSummaries = (normalizedSeed.estimateSummaries ?? []).map(
    (estimate) => ({
      ...estimate,
      version: estimate.version ?? 1,
      subtotal: estimate.subtotal ?? estimate.total,
      gst: estimate.gst ?? 0,
      clientDecisionAt: estimate.clientDecisionAt ?? null,
      clientDecisionSource: estimate.clientDecisionSource ?? null,
      approvedBaseline: estimate.approvedBaseline ??
        legacyApprovedEstimateBaseline(estimate),
      clientReview: estimate.clientReview ?? null,
      assignedAdminId: estimate.assignedAdminId ?? null,
      rooms: estimate.rooms,
      designPlanStatus: estimate.designPlanStatus ?? null,
      designPlanVersion: estimate.designPlanVersion ?? 0,
      designPlanDesignerId: estimate.designPlanDesignerId ?? null,
      createdAt: estimate.createdAt ?? "1970-01-01T00:00:00.000Z",
      updatedAt: estimate.updatedAt ?? estimate.createdAt ?? "1970-01-01T00:00:00.000Z"
    })
  );
  normalizedSeed.projects = normalizedSeed.projects.map((project) => ({
    ...project,
    plannedEndAt: project.plannedEndAt ?? null,
    initiatingDesignerId: project.initiatingDesignerId ?? null,
    assignedEstimatorId: project.assignedEstimatorId ?? null,
    assignedDesignerIds: project.assignedDesignerIds ?? [],
    managerId: project.managerId ?? null
  }));
  normalizedSeed.leads = normalizedSeed.leads.map((lead) => ({
    ...lead,
    projectId: lead.projectId ?? null
  }));
  assertAuthorizationUniqueness(normalizedSeed);
  return buildMemoryRepository({
    state: normalizedSeed,
    counters: new Map(),
    timestamp: latestTimestamp(normalizedSeed)
  });
}

function legacyApprovedEstimateBaseline(
  estimate: EstimateSummaryRecord
): EstimateSummaryRecord["approvedBaseline"] {
  if (estimate.status !== "client_approved") return null;
  const currentVersion = Number(estimate.version ?? 1);
  const estimateVersion = Number.isSafeInteger(currentVersion) && currentVersion > 1
    ? currentVersion - 1
    : 1;
  return {
    estimateVersion,
    reviewRoundId: null,
    subtotal: Number(estimate.subtotal ?? estimate.total),
    gst: Number(estimate.gst ?? 0),
    total: Number(estimate.total),
    ...(estimate.subtotalPaise == null ? {} : { subtotalPaise: estimate.subtotalPaise }),
    ...(estimate.gstPaise == null ? {} : { gstPaise: estimate.gstPaise }),
    ...(estimate.totalPaise == null ? {} : { totalPaise: estimate.totalPaise }),
    decisionAt: estimate.clientDecisionAt ?? null,
    decisionSource: estimate.clientDecisionSource ?? null
  };
}

function buildMemoryRepository(initial: MemorySnapshot, inTransaction = false): AppRepository {
  const headlineObservations = new Map<string, DashboardHeadlineObservation>();
  let state = clone(initial.state);
  const counters = new Map(initial.counters);
  const transactionContext = new AsyncLocalStorage<boolean>();
  let writeTail: Promise<void> = Promise.resolve();
  let timestamp = initial.timestamp;

  const acquireWriteLock = async () => {
    const previousWrite = writeTail;
    let releaseWrite!: () => void;
    writeTail = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    await previousWrite;
    return releaseWrite;
  };

  const nextId = (prefix: string) => {
    const count = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, count);
    return `${prefix}-memory-${String(count).padStart(4, "0")}`;
  };
  const nextIso = () => {
    timestamp += 1;
    return new Date(timestamp).toISOString();
  };
  const ensureUniqueId = (records: Array<{ id: string }>, id: string, label: string) => {
    if (records.some((record) => record.id === id)) {
      throw new RepositoryConflictError(`${label} ${id} already exists.`);
    }
  };

  const implementation: AppRepository = {
    async findMaterialSelectionSource(projectId) {
      if (!state.projects.some(project => project.id === projectId)) return null;
      return clone(state.materialSelectionSources?.find(source => source.projectId === projectId) ?? { projectId, lines: [], issues: [] });
    },
    async listMaterialSelections(projectId) { return clone(state.materialSelectionStates?.filter(row => row.projectId === projectId) ?? []); },
    async saveMaterialSelection(next, expectedVersion) {
      state.materialSelectionStates ??= [];
      const index = state.materialSelectionStates.findIndex(row => row.id === next.id);
      if (!materialSelectionSaveIsValid(state.materialSelectionStates[index] ?? null, next, expectedVersion)) throw new RepositoryConflictError("Material selection history or version changed.");
      const saved = clone({ ...next, version: expectedVersion + 1 });
      if (index === -1) state.materialSelectionStates.push(saved); else state.materialSelectionStates[index] = saved;
      return clone(saved);
    },
    async findDesignRequirementsSource(projectId) {
      const project = state.projects.find(row => row.id === projectId);
      if (!project) return null;
      const configured = state.designRequirementsSources?.find(row => row.projectId === projectId);
      const estimate = state.estimateSummaries?.find(row => row.projectId === projectId);
      const workflow = state.designWorkflowStates?.find(row => row.projectId === projectId);
      const active = (ids: string[], role: string) => ids.filter(id => state.users.some(user => user.id === id && user.active && !user.deletedAt && user.role === role)).sort();
      const designTasks = (state.projectWorkflowAssignments ?? []).filter(task => task.projectId === projectId && task.kind === "design_plan_upload");
      const designSourceIds = [...new Set([estimate?.designPlanDesignerId, ...designTasks.map(task => task.assigneeUserId)].filter((id): id is string => Boolean(id)))];
      const poCandidate = project.estimationWorkflowVersion === 3 ? project.primaryDesignerId ?? null : designSourceIds.length === 1 ? designSourceIds[0]! : project.assignedDesignerIds.length === 1 ? project.assignedDesignerIds[0]! : null;
      const poAssignmentConsistent = (project.estimationWorkflowVersion !== 3 || designSourceIds.every(id => id === poCandidate)) && designSourceIds.length <= 1 && designTasks.length <= 1 && designTasks.every(task => task.assigneeRole === "designer" && task.assigneeUserId);
      return clone({ projectId, estimateId: estimate?.id ?? null, estimateVersion: estimate?.version ?? null,
        lines: [], issues: [], ...configured,
        clientId: active(project.clientId ? [project.clientId] : [], "client")[0] ?? null,
        designerIds: active([...new Set(project.assignedDesignerIds)], "designer"),
        poDesignerId: poAssignmentConsistent && poCandidate && active(project.assignedDesignerIds, "designer").includes(poCandidate) ? poCandidate : null,
        procurementIds: active((state.projectWorkflowAssignments ?? []).filter(task => task.projectId === projectId && task.kind === "procurement" && task.assigneeRole === "procurement" && !task.supersededAt && task.assigneeUserId).map(task => task.assigneeUserId!), "procurement"),
        initialPaymentAt: workflow?.initialPaymentAt ?? workflow?.history.find(event => event.action === "confirm_initial_payment")?.at ?? configured?.initialPaymentAt ?? null
      });
    },
    async findDesignRequirementsState(projectId) {
      return clone(state.designRequirementsStates?.find(row => row.projectId === projectId) ?? null);
    },
    async saveDesignRequirementsState(projectId, expectedVersion, next) {
      state.designRequirementsStates ??= [];
      const index = state.designRequirementsStates.findIndex(row => row.projectId === projectId);
      const current = state.designRequirementsStates[index] ?? { projectId, version: 0, history: [] };
      if (current.version !== expectedVersion || next.history.length !== current.history.length + 1 || JSON.stringify(next.history.slice(0, -1)) !== JSON.stringify(current.history)) throw new RepositoryConflictError("Design requirements history or version changed.");
      const saved = clone({ ...next, projectId, version: expectedVersion + 1 });
      if (index === -1) state.designRequirementsStates.push(saved); else state.designRequirementsStates[index] = saved;
      return clone(saved);
    },
    async findVendorBoundUsers(vendorId) { return clone(state.users.filter(user => user.vendorId === vendorId).slice(0, 2)); },
    async findProcurementVendorInvitationSource(sourceIntentId) {
      const source = state.procurementVendorInvitationSources?.find(row => row.sourceIntentId === sourceIntentId);
      if (!source || state.vendorInvitationTargets?.find(row => row.id === source.vendorId)?.status !== "active") return null;
      const issuer = state.users.find(row => row.id === source.actorId);
      if (!issuer?.active || userAuthorizationVersion(issuer) !== source.actorVersion || !hasPermission(issuer.role, "procurement.vendor_access.manage") || !hasPermission(issuer.role, "procurement.vendor_directory.read")) return null;
      return clone(source);
    },
    async findVendorWorkInvitationSource(sourceIntentId) {
      const source = state.vendorWorkInvitationSources?.find(row => row.sourceIntentId === sourceIntentId);
      if (!source || state.vendorInvitationTargets?.find(row => row.id === source.vendorId)?.status !== "active") return null;
      return clone(source);
    },
    async findVendorInvitationTarget(vendorId) {
      return clone(state.vendorInvitationTargets?.find((vendor) => vendor.id === vendorId) ?? null);
    },
    async findProjectDesignSignoff(projectId) {
      return clone(state.projectDesignSignoffs?.find(row => row.projectId === projectId) ?? {
        projectId, estimateId: null, state: "source_issue" as const, responsibleDesigner: null,
        source: null, clientApproval: null, signoff: null, canSignOff: false, procurementAllowed: false,
        blockers: [{ code: "DESIGN_SIGNOFF_REQUIRED", message: "Awaiting designer signoff before Procurement can proceed." }]
      });
    },
    async findProjectStatusEstimateEvidence(projectId) {
      const evidence = clone(state.projectStatusEstimateEvidence?.find(row => row.projectId === projectId) ?? {
        projectId,
        estimates: (state.estimateSummaries ?? []).filter(row => row.projectId === projectId || state.leads.some(lead => lead.id === row.leadId && lead.projectId === projectId))
          .map(row => ({ id: row.id, leadId: row.leadId, projectId: row.projectId, version: row.version, status: row.status, clientDecisionAt: row.clientDecisionAt, estimation: row.estimation,
            designPlanDesignerId: row.designPlanDesignerId ?? null, designPlanAssignedAt: row.designPlanAssignedAt ?? null })),
        rounds: [],
        financeSource: null
      });
      const approvalByEstimate = new Map(memoryAdminEstimateSummaries(state)
        .flatMap(estimate => estimate.quotationApproval ? [[estimate.id, estimate.quotationApproval] as const] : []));
      evidence.estimates = evidence.estimates.map(estimate => ({ ...estimate,
        ...(approvalByEstimate.has(estimate.id) ? { quotationApproval: approvalByEstimate.get(estimate.id) } : {}) }));
      return evidence;
    },
    async findDesignerAssignmentEvidence(projectId, lock = false) {
      const project = state.projects.find(row => row.id === projectId);
      if (lock && project) project.estimationFenceEpoch = (project.estimationFenceEpoch ?? 0) + 1;
      const evidence = state.designerAssignmentEvidence?.find(row => row.projectId === projectId);
      return clone({ pendingRequests: evidence?.pendingRequests ?? [], acceptedRequest: evidence?.acceptedRequest ?? null,
        ...(evidence?.designTiming ? { designTiming: evidence.designTiming } : {}) });
    },
    async findDesignWorkflowSpacePlanningSource(projectId) {
      const context = await implementation.findDesignWorkflowRoomContext(projectId);
      const sources = (state.designPlanReviewSources ?? []).filter(row => context ? row.estimateId === context.estimateId : row.projectId === projectId);
      if (sources.length > 1 || sources.some(row => row.projectId !== projectId || row.estimateId !== context?.estimateId)) throw new RepositoryConflictError("The Design plan source is ambiguous or unavailable.");
      const estimate = state.estimateSummaries?.find(row => row.id === context?.estimateId);
      if (sources[0]) {
        const source = clone(sources[0]);
        const currentRound = source.rounds.find(round => round.designPlanVersion === source.designPlanVersion);
        if (currentRound?.originalRenderPdf) currentRound.reviewContent = "renders";
        const project = state.projects.find(row => row.id === projectId);
        const workflow = state.designWorkflowStates?.find(row => row.projectId === projectId);
        const signoff = state.projectDesignSignoffs?.find(row => row.projectId === projectId);
        if (currentRound && currentRound.reviewContent !== "renders" && ["ready_for_client", "approved"].includes(source.designPlanStatus ?? "") &&
          (currentRound.reviewContent === "layouts" || source.renderPreparationLayoutVersion || project?.designWorkflowStages?.length || workflow?.executionChoice)) {
          const signed = signoff?.source?.reviewRoundId === currentRound.id &&
            signoff.source.designPlanVersion === currentRound.designPlanVersion && (signoff.procurementAllowed || signoff.clientSignoff);
          currentRound.reviewContent = signed ? undefined : "layouts";
        }
        return workflowSpacePlanningSource({ ...source, designPlanDesignerId: estimate?.designPlanDesignerId ?? null, commercialApprovedAt: estimate?.clientDecisionAt ?? null });
      }
      if (!context && state.estimateSummaries?.some(row => row.projectId === projectId && (row.designPlanStatus || row.designPlanVersion))) throw new RepositoryConflictError("The Design plan approved estimate is unavailable.");
      return estimate ? workflowSpacePlanningSource({ estimateId: estimate.id, projectId, designPlanStatus: estimate.designPlanStatus ?? null, designPlanVersion: estimate.designPlanVersion ?? 0, commercialApprovedAt: estimate.clientDecisionAt ?? null, approvedAt: null, approvedById: null, approvalSource: null, frozenAt: null, rounds: [], drawings: [], openFeedback: 0 }) : null;
    },
    async listActiveWorkflowUoms() {
      return (state.knowledgeUoms ?? []).filter(row => row.status === "active").sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id)).map(furnitureUomOption);
    },
    async findWorkflowUomsByIdentity(codeNormalized, nameNormalized) {
      return (state.knowledgeUoms ?? []).flatMap(row => row.status !== "archived" && (normalizeKnowledgeIdentity(row.code) === codeNormalized || normalizeKnowledgeIdentity(row.name) === nameNormalized) ? [{ ...furnitureUomOption(row), status: row.status }] : []);
    },
    async createWorkflowUom(input) {
      state.knowledgeUoms ??= [];
      if (state.knowledgeUoms.some(row => row.id === input.id || row.status !== "archived" && (normalizeKnowledgeIdentity(row.code) === normalizeKnowledgeIdentity(input.code) || normalizeKnowledgeIdentity(row.name) === normalizeKnowledgeIdentity(input.name)))) throw new RepositoryConflictError("A non-archived UOM already uses this code or name.");
      const displayOrder = Math.max(-1, ...state.knowledgeUoms.map(row => row.displayOrder)) + 1;
      if (!Number.isSafeInteger(displayOrder)) throw new RepositoryConflictError("The UOM display order is exhausted.");
      const row = { id: input.id, code: input.code, name: input.name, decimalScale: input.decimalScale, displayOrder, dependencyEpoch: 0, status: "active" as const, version: 1, createdById: input.actorId, updatedById: input.actorId, createdAt: input.at, updatedAt: input.at };
      state.knowledgeUoms.push(row);
      return furnitureUomOption(row);
    },
    async referenceWorkflowUoms(ids) {
      return [...new Set(ids)].sort().flatMap(id => {
        const row = state.knowledgeUoms?.find(row => row.id === id && row.status === "active");
        if (!row) return [];
        if (!Number.isSafeInteger(row.dependencyEpoch) || row.dependencyEpoch >= Number.MAX_SAFE_INTEGER) throw new RepositoryConflictError("The UOM dependency epoch is invalid.");
        row.dependencyEpoch += 1;
        return [furnitureUomOption(row)];
      });
    },
    async acceptFurnitureVisitFee(projectId, estimateId, actorId, eventId, at) {
      const estimate = state.estimateSummaries?.find(row => row.id === estimateId && row.projectId === projectId && row.status === "client_approved");
      const context = await implementation.findProjectEstimationContext(projectId);
      const lifecycle = estimate?.estimation;
      const reference = lifecycle?.workflowVersion === 3 ? lifecycle.finalApproval ?? lifecycle.preApproval : null;
      if (!estimate || !reference || !context || context.quotationApprovalState === "source_issue")
        throw new RepositoryConflictError("The approved project estimate is unavailable.");
      if (estimate.clientFurnitureVisitFee) return;
      estimate.clientFurnitureVisitFee = { feePaise: FURNITURE_VISIT_FEE_PAISE, actorId, eventId, acceptedAt: at, sourceReviewRoundId: reference.reviewRoundId };
    },
    async findDesignWorkflowRoomContext(projectId, includeEstimateItems = false, includeZeroValueItems = false) {
      const estimates = (state.estimateSummaries ?? []).filter((row) => row.projectId === projectId && row.status === "client_approved");
      if (estimates.length > 1) throw new RepositoryConflictError("The project's approved estimate source is ambiguous.");
      const estimate = estimates[0];
      if (!estimate) return null;
      if ([2, 3].includes(estimate.estimation?.workflowVersion ?? 0)) {
        const revision = estimate.estimation!.designScopeRevision;
        return { estimateId: estimate.id, estimateVersion: revision,
          rooms: includeEstimateItems ? workflowEstimateRooms(estimate.id, revision, estimate.rooms ?? [], estimate.lineItems ?? [], { includeZeroValueItems, includeUnpricedItems: true })
            : (estimate.rooms ?? []).map(room => ({ id: room.id, name: room.label, ...workflowEstimateRoomDimensions(room), estimateItems: [] })) };
      }
      const estimateVersion = estimate.approvedBaseline?.estimateVersion ?? Math.max(1, estimate.version - 1);
      if (!Number.isSafeInteger(estimate.version) || estimate.version < 1 || estimateVersion !== Math.max(1, estimate.version - 1)) throw new RepositoryConflictError("The approved estimate version does not match its finance source.");
      if (!includeEstimateItems) return { estimateId: estimate.id, estimateVersion, rooms: (estimate.rooms ?? []).map((room) => ({ id: room.id, name: room.label, ...workflowEstimateRoomDimensions(room), estimateItems: [] })) };
      try {
        const lines = workflowApprovedLines({ projectId, estimateId: estimate.id, estimateVersion, reviewRoundId: estimate.approvedBaseline?.reviewRoundId, rounds: (state.estimateReviewRounds ?? []).filter((round) => round.estimateId === estimate.id), legacyLines: estimate.lineItems ?? [] });
        return { estimateId: estimate.id, estimateVersion, rooms: workflowEstimateRooms(estimate.id, estimateVersion, estimate.rooms ?? [], lines, { includeZeroValueItems }) };
      } catch (error) {
        if (error instanceof WorkflowEstimateSourceError) throw new RepositoryConflictError(error.message);
        throw error;
      }
    },
    async findDesignWorkflowRoomOptions(projectId) {
      return (await implementation.findDesignWorkflowRoomContext(projectId, true))?.rooms ?? [];
    },
    async pageSalesDesignHandoffs(ownerId, pagination) {
      const leads = new Map(state.leads.map(row => [row.id, row]));
      const projects = new Map(state.projects.map(row => [row.id, row]));
      const workflows = new Map((state.designWorkflowStates ?? []).map(row => [row.projectId, row]));
      const items = (state.estimateSummaries ?? []).flatMap(row => {
        const lead = leads.get(row.leadId);
        const resolvedOwner = row.ownerId ?? lead?.ownerId ?? null;
        const projectId = row.projectId ?? lead?.projectId ?? null;
        const project = projectId ? projects.get(projectId) : undefined;
        if (!lead || resolvedOwner !== ownerId || lead.ownerId !== resolvedOwner ||
          (lead.projectId && lead.projectId !== projectId) ||
          (project?.assignedEstimatorId && project.assignedEstimatorId !== ownerId)) return [];
        return [{ estimateId: row.id, leadId: lead.id, projectId: project?.id ?? null,
          projectName: project?.name ?? lead.projectName, clientName: project?.clientName ?? lead.clientName,
          ...handoffTaskState(row.salesDesignHandoff ?? null, Boolean(project && workflows.get(project.id)?.stages.internal_kickoff?.completedAt)) }];
      }).sort((a, b) => a.estimateId < b.estimateId ? -1 : a.estimateId > b.estimateId ? 1 : 0);
      return paginate(items, pagination);
    },
    async findHandoffEstimate(scope) {
      const projectOf = (row: NonNullable<typeof state.estimateSummaries>[number]) =>
        row.projectId ?? state.leads.find(lead => lead.id === row.leadId)?.projectId ?? null;
      const rows = (state.estimateSummaries ?? []).filter(row => "estimateId" in scope
        ? row.id === scope.estimateId : projectOf(row) === scope.projectId);
      const row = rows.length === 1 ? rows[0] : undefined;
      if (!row) return null;
      const lead = state.leads.find(candidate => candidate.id === row.leadId);
      return clone({ id: row.id, leadId: row.leadId, projectId: projectOf(row), ownerId: row.ownerId ?? lead?.ownerId ?? null, createdAt: row.createdAt ?? null, handoff: row.salesDesignHandoff ?? null });
    },
    async saveSalesDesignHandoff(estimate, handoff) {
      const row = state.estimateSummaries?.find(candidate => candidate.id === estimate.id);
      if (!row || (row.salesDesignHandoff?.version ?? 0) !== (estimate.handoff?.version ?? 0)) throw new RepositoryConflictError("The handoff changed. Refresh and try again.");
      row.salesDesignHandoff = clone(handoff);
    },
    async findDesignWorkflowState(projectId) {
      return clone(state.designWorkflowStates?.find((row) => row.projectId === projectId) ?? null);
    },
    async findDesignTimezoneAt(projectId, at) { return defaultExecutionPolicy(projectId, at).timezone; },
    async findProjectEstimationContext(projectId, lock = false) {
      const project = state.projects.find(row => row.id === projectId);
      if (![2, 3].includes(project?.estimationWorkflowVersion ?? 0)) return null;
      const estimates = (state.estimateSummaries ?? []).filter(row => row.projectId === projectId);
      if (estimates.length > 1) throw new RepositoryConflictError("The project estimate source is ambiguous.");
      const estimate = estimates[0];
      if (!estimate) return null;
      const lifecycle = estimate.estimation;
      if (!lifecycle || lifecycle.workflowVersion !== project?.estimationWorkflowVersion) throw new RepositoryConflictError("The project estimate lifecycle is unavailable.");
      if (lifecycle.workflowVersion === 3) {
        const matching = (reference: NonNullable<typeof lifecycle.preApproval>) => (state.estimateReviewRounds ?? []).find(round =>
          round.id === reference.reviewRoundId && round.estimateId === estimate.id && round.projectId === projectId &&
          round.estimateVersion === reference.estimateVersion && round.status === "approved" && round.decision === "approve" &&
          round.decidedAt === reference.approvedAt);
        if (lifecycle.preApproval && !matching(lifecycle.preApproval)) throw new RepositoryConflictError("The project pre-approval source is unavailable.");
        if (lifecycle.finalApproval) {
          const final = matching(lifecycle.finalApproval);
          if (!final || final.phase !== "post" || final.requirementsVersion !== lifecycle.finalApproval.requirementsVersion ||
            final.designScopeRevision !== lifecycle.finalApproval.designScopeRevision) throw new RepositoryConflictError("The approved quotation source is unavailable.");
        }
        if (lifecycle.designApproval) {
          const design = lifecycle.designApproval;
          const round = (state.designPlanReviewSources ?? []).filter(source => source.projectId === projectId && source.estimateId === estimate.id)
            .flatMap(source => source.rounds).find(round => round.id === design.reviewRoundId && round.projectId === projectId && round.estimateId === estimate.id &&
              round.designPlanVersion === design.designPlanVersion && round.designScopeRevision === design.designScopeRevision &&
              round.status === "approved" && round.decision === "approve" && round.decidedAt === design.approvedAt);
          if (!round) throw new RepositoryConflictError("The approved design source is unavailable.");
        }
      }
      if (lock) project.estimationFenceEpoch = (project.estimationFenceEpoch ?? 0) + 1;
      const quotationApproval = lifecycle.workflowVersion === 3
        ? resolveQuotationApprovalFromRounds({ ...estimate, _id: estimate.id }, (state.estimateReviewRounds ?? []).map(round => ({
          ...round, _id: round.id
        })), { clientId: project.clientId, primaryDesignerId: project.primaryDesignerId, assignedEstimatorId: project.assignedEstimatorId }) : null;
      const memoryAssignedAt = (estimate as unknown as Record<string, unknown>).designPlanAssignedAt;
      const reference = lifecycle.workflowVersion === 3 ? lifecycle.finalApproval ?? lifecycle.preApproval : null;
      const historicalFeeRound = !estimate.clientFurnitureVisitFee && estimate.furnitureVisitFeePricedRevision != null && reference && quotationApproval?.quotationApprovalState !== "source_issue"
        ? (state.estimateReviewRounds ?? []).find(round => round.id === reference.reviewRoundId && round.estimateId === estimate.id)
        : null;
      const furnitureVisitFeeAccepted = Boolean(estimate.clientFurnitureVisitFee || historicalFeeRound?.estimateSnapshot?.lineItems?.some(isFurnitureVisitFeeLine));
      const derivedDesignStartedAt = lifecycle.workflowVersion === 3 && quotationApproval?.currentQuotationApproval && memoryAssignedAt
        ? new Date(Math.max(Date.parse(quotationApproval.currentQuotationApproval.approvedAt), Date.parse(String(memoryAssignedAt)))).toISOString()
        : null;
      return clone({ estimateId: estimate.id, workflowVersion: lifecycle.workflowVersion, preApprovedAt: lifecycle.preApproval?.approvedAt ?? null,
        preApproval: lifecycle.preApproval ?? null,
        quotationApprovedAt: lifecycle.workflowVersion === 3 ? quotationApproval?.currentQuotationApproval?.approvedAt ?? null : null,
        designStartedAt: lifecycle.workflowVersion === 3 ? lifecycle.designStartedAt ?? derivedDesignStartedAt : null,
        quotationLocked: lifecycle.workflowVersion === 3 ? quotationApproval?.currentQuotationApproved === true : !!lifecycle.editClosedAt,
        ...(lifecycle.workflowVersion === 3 && estimate.furnitureVisitFeePricedRevision === lifecycle.pricedRevision &&
          quotationApproval?.requiresClientReapproval && quotationApproval.quotationApprovalState !== "source_issue"
          ? { furnitureVisitFeeRevision: true } : {}),
        ...(furnitureVisitFeeAccepted ? { furnitureVisitFeeAccepted } : {}),
        ...(quotationApproval ?? {}), designApproval: lifecycle.workflowVersion === 3 ? lifecycle.designApproval ?? null : null,
        designScopeRevision: lifecycle.designScopeRevision, approvedDesignScopeRevision: lifecycle.approvedDesignScopeRevision,
        finalApproval: lifecycle.finalApproval });
    },
    async saveDesignWorkflowState(projectId, expectedVersion, next, options) {
      const current = state.designWorkflowStates?.find((row) => row.projectId === projectId);
      if ((current?.version ?? 0) !== expectedVersion) throw new RepositoryConflictError("Design workflow changed.");
      if (next.projectId !== projectId) throw new RepositoryConflictError("Design workflow project changed.");
      const choiceIssue = executionChoicePreservationIssue(current ?? null, next);
      if (choiceIssue) throw new RepositoryConflictError(choiceIssue);
      const { furnitureVisitFeeRevision: _transientFeeRevision, furnitureVisitFeeAccepted: _transientFeeAcceptance, ...workflow } = next;
      const saved = clone({ ...workflow, projectId, version: expectedVersion + 1 });
      state.designWorkflowStates ??= [];
      state.designWorkflowStates = state.designWorkflowStates.filter((row) => row.projectId !== projectId);
      state.designWorkflowStates.push(saved);
      if (options?.purpose === "execution_choice") return clone(saved);
      const project = state.projects.find(row => row.id === projectId && row.estimationWorkflowVersion === 3);
      const estimates = (state.estimateSummaries ?? []).filter(row => row.projectId === projectId && row.estimation?.workflowVersion === 3);
      if (project && estimates.length !== 1) throw new RepositoryConflictError("The project quotation source is ambiguous.");
      const estimate = estimates[0];
      if (project && estimate?.designPlanDesignerId) {
        const approval = resolveQuotationApprovalFromRounds({ ...estimate, _id: estimate.id }, state.estimateReviewRounds ?? [],
          { clientId: project.clientId, primaryDesignerId: project.primaryDesignerId, assignedEstimatorId: project.assignedEstimatorId });
        if (approval.currentQuotationApproval && estimate.estimation?.workflowVersion === 3) {
          const assignedAt = Date.parse(String(estimate.designPlanAssignedAt ?? approval.currentQuotationApproval.approvedAt));
          const approvedAt = Date.parse(approval.currentQuotationApproval.approvedAt);
          const openedAt = new Date(Math.max(assignedAt, approvedAt)).toISOString();
          if (!estimate.estimation.designStartedAt) estimate.estimation.designStartedAt = openedAt;
          state.projectWorkflowAssignments ??= [];
          const existing = state.projectWorkflowAssignments.find(task => task.projectId === projectId && task.estimateId === estimate.id &&
            task.kind === "design_plan_upload" && !task.supersededAt);
          if (existing) existing.assigneeUserId = estimate.designPlanDesignerId;
          else state.projectWorkflowAssignments.push({ id: `workflow-task-${estimate.id}-design-plan-upload`, projectId,
            estimateId: estimate.id, kind: "design_plan_upload", title: "Upload design plan", assigneeRole: "designer",
            assigneeUserId: estimate.designPlanDesignerId, designPlanVersion: estimate.designPlanVersion ?? 0,
            preparationOnly: false, status: "open", version: 1, openedAt, dueAt: workflowTaskDueAt("design_plan_upload", new Date(openedAt)).toISOString() });
        }
      }
      return clone(saved);
    },
    async listDesignWorkflowPaymentProjects() {
      return clone(state.projects.filter((project) => project.designWorkflowStages?.length && !state.designWorkflowStates?.some((workflow) => workflow.projectId === project.id && workflow.initialPaymentAt && (![2, 3].includes(project.estimationWorkflowVersion ?? 0) || workflow.initialPaymentReviewRoundId))).sort(newestProjectFirst));
    },
    async activateCollaborativeExecution(projectId, actorId, occurredAt) {
      const project = state.projects.find(row => row.id === projectId);
      // Internal operation: the approval/issuance caller has already checked authority.
      const actor = state.users.find(row => row.id === actorId && row.active);
      const context = await implementation.findProjectEstimationContext(projectId, true);
      const approval = context?.workflowVersion === 3 ? context.currentQuotationApproval : context?.finalApproval;
      const estimate = state.estimateSummaries?.find(row => row.id === context?.estimateId && row.projectId === projectId);
      const design = context?.workflowVersion === 3 ? context.designApproval : context?.finalApproval;
      const designRoundId = context?.workflowVersion === 3 ? context.designApproval?.reviewRoundId : context?.finalApproval?.designReviewRoundId;
      const round = (state.estimateReviewRounds ?? []).find(row => row.id === approval?.reviewRoundId && row.projectId === projectId &&
        row.estimateId === context?.estimateId && row.estimateVersion === approval?.estimateVersion && row.status === "approved" &&
        row.decision === "approve" && row.decidedAt && row.decidedById);
      const designRound = (state.designPlanReviewSources ?? []).filter(row => row.projectId === projectId && row.estimateId === context?.estimateId)
        .flatMap(row => row.rounds).find(row => row.id === designRoundId && row.projectId === projectId && row.estimateId === context?.estimateId &&
          row.designPlanVersion === design?.designPlanVersion && row.status === "approved" && row.decision === "approve");
      if (!project || !actor || !context || !approval || !round || !designRound ||
        estimate?.designPlanStatus !== "approved" || estimate.designPlanVersion !== design?.designPlanVersion ||
        approval.requirementsVersion !== project.estimateRequirementsVersion || approval.requirementsVersion !== estimate.estimation?.requirementsVersion ||
        approval.designScopeRevision !== context.designScopeRevision || context.approvedDesignScopeRevision !== context.designScopeRevision ||
        context.workflowVersion === 3 && (!context.quotationLocked || context.designApproval?.estimateReviewRoundId !== approval.reviewRoundId || context.designApproval.designScopeRevision !== context.designScopeRevision))
        throw new RepositoryConflictError("Current quotation and design approval are required for execution.");
      if (project.status !== "planning") return;
      if (!Number.isFinite(Date.parse(occurredAt)) || project.actualStartAt && (!Number.isFinite(Date.parse(project.actualStartAt)) || Date.parse(project.actualStartAt) > Date.parse(occurredAt)))
        throw new RepositoryConflictError("The execution activation date is invalid.");
      if (project.actualStartAt && Date.parse(project.actualStartAt) !== Date.parse(occurredAt) && !project.executionTiming)
        throw new RepositoryConflictError("Historical execution timing requires proven activation source and configuration records.");
      const configuration = state.workflowTimelineConfiguration
        ? { ...state.workflowTimelineConfiguration, matrices: calculateWorkflowTimelines(state.workflowTimelineConfiguration.bases) }
        : defaultWorkflowTimelines();
      project.executionTiming ??= createExecutionTimingSnapshot({ estimateId: context.estimateId,
        estimateVersion: approval.estimateVersion, estimateReviewRoundId: round.id,
        lineItems: round.estimateSnapshot?.lineItems ?? [], configuration,
        timezone: "Asia/Kolkata", policyVersion: 0, startedAt: project.actualStartAt ?? occurredAt,
        createdAt: occurredAt, createdById: actorId });
      project.status = "active";
      project.actualStartAt ??= occurredAt;
      project.updatedAt = occurredAt;
    },
    async runInTransaction(operation) {
      if (transactionContext.getStore()) {
        throw new Error("Nested memory transactions are not supported.");
      }
      const releaseWrite = await acquireWriteLock();
      const transactionRepository = buildMemoryRepository({
        state,
        counters,
        timestamp
      }, true);
      const transactionView = new Proxy(transactionRepository, {
        get(target, property, receiver) {
          if (property === "runInTransaction") {
            return async () => {
              throw new Error("Nested memory transactions are not supported.");
            };
          }
          return Reflect.get(target, property, receiver);
        }
      });
      try {
        const result = await transactionContext.run(true, () =>
          operation(transactionView)
        );
        const committed = snapshotReaders.get(transactionRepository)!();
        assertAuthorizationUniqueness(committed.state);
        state = committed.state;
        timestamp = committed.timestamp;
        counters.clear();
        for (const [key, value] of committed.counters) counters.set(key, value);
        return result;
      } finally {
        releaseWrite();
      }
    },

    async findProjectClientInvitation(projectId) {
      return clone(state.projectClientInvitations?.find(row => row.projectId === projectId) ?? null);
    },
    async findProjectClientInvitationByTokenHash(tokenHash) {
      return clone(state.projectClientInvitations?.find(row => row.tokenHash === tokenHash && row.status === "pending") ?? null);
    },
    async findLatestProjectClientInvitationIssuedAt(emailNormalized) {
      return state.projectClientInvitations?.filter(row => row.emailNormalized === emailNormalized).map(row => row.issuedAt).sort().at(-1) ?? null;
    },
    async saveProjectClientInvitation(record, expectedVersion) {
      state.projectClientInvitations ??= [];
      const current = state.projectClientInvitations.find(row => row.projectId === record.projectId);
      if ((current?.version ?? 0) !== expectedVersion || record.version !== expectedVersion + 1 || current && (current.id !== record.id || current.emailNormalized !== record.emailNormalized || current.invitedById !== record.invitedById)) throw new RepositoryConflictError("Project invitation changed.");
      if (record.tokenHash && state.projectClientInvitations.some(row => row.id !== record.id && row.tokenHash === record.tokenHash)) throw new RepositoryConflictError("Invitation token already exists.");
      state.projectClientInvitations = state.projectClientInvitations.filter(row => row.projectId !== record.projectId);
      state.projectClientInvitations.push(clone(record));
      return clone(record);
    },
    async linkProjectClient(projectId, emailNormalized, clientId, updatedAt) {
      const project = state.projects.find(row => row.id === projectId);
      const user = state.users.find(row => row.id === clientId);
      if (!project || project.clientId !== null || ![2, 3].includes(project.estimationWorkflowVersion ?? 0) || normalizeEmail(project.clientEmail) !== emailNormalized || !user || !user.active || user.role !== "client" || user.emailNormalized !== emailNormalized) throw new RepositoryConflictError("Project invitation is no longer available.");
      project.clientId = clientId;
      project.updatedAt = updatedAt;
    },
    async findWorkflowTimelineConfiguration() {
      return clone(state.workflowTimelineConfiguration ?? null);
    },
    async saveWorkflowTimelineConfiguration(record, expectedVersion) {
      if (!inTransaction) throw new Error("Workflow timeline writes require a transaction.");
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
        !Number.isSafeInteger(record.version) || record.version !== expectedVersion + 1 ||
        (state.workflowTimelineConfiguration?.version ?? 0) !== expectedVersion) {
        throw new RepositoryConflictError("Workflow timeline configuration changed.");
      }
      state.workflowTimelineConfiguration = clone(record);
      return clone(record);
    },
    async findProjectInitiationDefaults() {
      return clone(state.projectInitiationDefaults ?? null);
    },
    async saveProjectInitiationDefaults(record, expectedVersion) {
      if (!inTransaction) throw new Error("Project defaults writes require a transaction.");
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
        !Number.isSafeInteger(record.version) || record.version !== expectedVersion + 1 ||
        (state.projectInitiationDefaults?.version ?? 0) !== expectedVersion) {
        throw new RepositoryConflictError("Project defaults changed.");
      }
      state.projectInitiationDefaults = clone(record);
      return clone(record);
    },
    async findProjectInitiationReceipt(id) {
      return clone(state.projectInitiationReceipts?.find(row => row.id === id) ?? null);
    },
    async createProjectInitiationReceipt(receipt) {
      state.projectInitiationReceipts ??= [];
      if (state.projectInitiationReceipts.some(row => row.id === receipt.id)) throw new RepositoryConflictError("Project initiation changed.");
      state.projectInitiationReceipts.push(clone(receipt));
    },

    async coordinateClientEmail(emailNormalized) {
      normalizeEmail(emailNormalized);
    },

    async findPasswordResetById(id) {
      return copyOrNull(
        state.passwordResetRequests!.find((reset) => reset.id === id)
      );
    },

    async findPendingPasswordResetByUserId(userId) {
      return copyOrNull(
        state.passwordResetRequests!.find(
          (reset) => reset.userId === userId && reset.status === "pending"
        )
      );
    },

    async findPendingPasswordResetByTokenHash(tokenHash) {
      if (!PASSWORD_RESET_TOKEN_HASH_PATTERN.test(tokenHash)) return null;
      return copyOrNull(
        state.passwordResetRequests!.find(
          (reset) =>
            reset.status === "pending" && reset.tokenHash === tokenHash
        )
      );
    },

    async findLatestPasswordResetIssuedAt(userId) {
      return state.passwordResetRequests!
        .filter((reset) => reset.userId === userId)
        .sort(
          (left, right) =>
            Date.parse(right.issuedAt) - Date.parse(left.issuedAt) ||
            right.id.localeCompare(left.id)
        )[0]?.issuedAt ?? null;
    },

    async countPasswordResetsIssuedSince(userId, since) {
      const sinceMs = Date.parse(since);
      return state.passwordResetRequests!.filter(
        (reset) =>
          reset.userId === userId && Date.parse(reset.issuedAt) > sinceMs
      ).length;
    },

    async createPasswordReset(input) {
      const resets = state.passwordResetRequests!;
      ensureUniqueId(resets, input.id, "Password reset");
      assertPasswordResetState(input);
      if (
        input.tokenHash === null ||
        !PASSWORD_RESET_TOKEN_HASH_PATTERN.test(input.tokenHash)
      ) {
        throw new RepositoryConflictError("Password reset token digest is invalid.");
      }
      if (resets.some((reset) => reset.tokenHash === input.tokenHash)) {
        throw new RepositoryConflictError("Password reset token digest already exists.");
      }
      if (
        input.status !== "pending" ||
        resets.some(
          (reset) => reset.userId === input.userId && reset.status === "pending"
        )
      ) {
        throw new RepositoryConflictError(
          `Pending password reset already exists for User ${input.userId}.`
        );
      }
      const record = clone(input);
      resets.push(record);
      return clone(record);
    },

    async supersedePasswordReset(id, expectedVersion, change) {
      const resets = state.passwordResetRequests!;
      const index = resets.findIndex((reset) => reset.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Password reset ${id} was not found.`);
      }
      const current = resets[index]!;
      if (current.status !== "pending" || current.version !== expectedVersion) {
        throw new RepositoryConflictError(`Password reset ${id} changed concurrently.`);
      }
      const updated: PasswordResetRequestRecord = {
        ...current,
        tokenHash: null,
        status: "superseded",
        supersededByResetId: change.supersededByResetId,
        supersededAt: change.supersededAt,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      resets[index] = updated;
      return clone(updated);
    },

    async completePasswordReset(
      id,
      expectedVersion,
      expectedGeneration,
      expectedTokenHash,
      change
    ) {
      const resets = state.passwordResetRequests!;
      const index = resets.findIndex((reset) => reset.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Password reset ${id} was not found.`);
      }
      const current = resets[index]!;
      if (
        current.status !== "pending" ||
        current.version !== expectedVersion ||
        current.tokenGeneration !== expectedGeneration ||
        current.tokenHash === null ||
        !tokenHashesEqual(current.tokenHash, expectedTokenHash)
      ) {
        throw new RepositoryConflictError(`Password reset ${id} changed concurrently.`);
      }
      const updated: PasswordResetRequestRecord = {
        ...current,
        tokenHash: null,
        status: "completed",
        completedAt: change.completedAt,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      resets[index] = updated;
      return clone(updated);
    },

    async updatePasswordResetDelivery(id, tokenGeneration, change) {
      const resets = state.passwordResetRequests!;
      const index = resets.findIndex(
        (reset) =>
          reset.id === id &&
          reset.status === "pending" &&
          reset.tokenGeneration === tokenGeneration &&
          reset.deliveryStatus === "queued"
      );
      if (index < 0) return null;
      if (
        change.status === "failed" &&
        !PASSWORD_RESET_DELIVERY_FAILURE_CODE_PATTERN.test(change.failureCode)
      ) {
        throw new RepositoryConflictError("Password reset delivery code is invalid.");
      }
      const current = resets[index]!;
      const updated: PasswordResetRequestRecord = {
        ...current,
        deliveryStatus: change.status,
        deliveryAttemptedAt: change.attemptedAt,
        sentAt: change.status === "sent" ? change.sentAt : null,
        deliveryFailureCode:
          change.status === "failed" ? change.failureCode : null,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      resets[index] = updated;
      return clone(updated);
    },

    async findUserInvitationById(id) {
      return copyOrNull(
        state.userInvitations.find((invitation) => invitation.id === id)
      );
    },

    async findPendingUserInvitationByEmail(emailNormalized) {
      const normalizedEmail = normalizeInvitationEmail(emailNormalized);
      return copyOrNull(
        state.userInvitations.find(
          (invitation) =>
            invitation.status === "pending" &&
            invitation.emailNormalized === normalizedEmail
        )
      );
    },

    async findLatestUserInvitationIssuedAtByEmail(emailNormalized) {
      const normalizedEmail = normalizeInvitationEmail(emailNormalized);
      const latest = state.userInvitations
        .filter((invitation) => invitation.emailNormalized === normalizedEmail)
        .sort(
          (left, right) =>
            new Date(right.issuedAt).getTime() - new Date(left.issuedAt).getTime() ||
            right.id.localeCompare(left.id)
        )[0];
      return latest?.issuedAt ?? null;
    },

    async findPendingUserInvitationByTokenHash(tokenHash) {
      return copyOrNull(
        state.userInvitations.find(
          (invitation) =>
            invitation.status === "pending" &&
            invitation.tokenHash !== null &&
            tokenHashesEqual(invitation.tokenHash, tokenHash)
        )
      );
    },

    async pageUserInvitations(filters, pagination, now) {
      const search = filters.search?.trim().toLowerCase();
      const presented = state.userInvitations
        .filter((invitation) =>
          filters.status === undefined ? invitation.status === "pending" : true
        )
        .map((invitation) => presentMemoryInvitation(invitation, state, now))
        .filter(
          (invitation) =>
            (filters.status === undefined ||
              invitation.presentationStatus === filters.status) &&
            (filters.role === undefined || invitation.role === filters.role) &&
            (filters.deliveryStatus === undefined ||
              invitation.deliveryStatus === filters.deliveryStatus) &&
            (!search ||
              invitation.name.toLowerCase().includes(search) ||
              invitation.email.toLowerCase().includes(search))
        )
        .sort(
          (left, right) =>
            new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime() ||
            right.id.localeCompare(left.id)
        );
      return paginate(presented, pagination);
    },

    async hasUnclaimedClientProjectByEmail(emailNormalized) {
      const normalizedEmail = normalizeInvitationEmail(emailNormalized);
      return state.projects.some(
        (project) =>
          project.clientId === null &&
          project.clientEmailNormalized === normalizedEmail
      );
    },

    async createUserInvitation(input) {
      const record = normalizeNewMemoryInvitation(input);
      if (record.role === "super_admin") availableSuperAdminSeat(await implementation.readSuperAdminSeatLedger(record.issuedAt));
      ensureUniqueId(state.userInvitations, record.id, "User invitation");
      assertInvitationCanInsert(state, record);
      state.userInvitations.push(record);
      return clone(record);
    },

    async supersedeUserInvitation(id, expectedVersion, change) {
      const { index, current } = pendingInvitationForTransition(
        state.userInvitations,
        id,
        expectedVersion
      );
      const updated: UserInvitationRecord = {
        ...current,
        tokenHash: null,
        status: "superseded",
        supersededByInvitationId: change.supersededByInvitationId,
        supersededAt: change.supersededAt,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      assertUserInvitationState(updated);
      state.userInvitations[index] = updated;
      return clone(updated);
    },

    async resendUserInvitation(id, expectedVersion, change) {
      const { index, current } = pendingInvitationForTransition(
        state.userInvitations,
        id,
        expectedVersion
      );
      if (current.role === "super_admin") availableSuperAdminSeat(await implementation.readSuperAdminSeatLedger(change.issuedAt, id));
      if (change.tokenGeneration !== current.tokenGeneration + 1) {
        throw new RepositoryConflictError(
          `User invitation ${id} has an invalid token generation.`
        );
      }
      if (
        state.userInvitations.some(
          (invitation) =>
            invitation.id !== id &&
            invitation.tokenHash !== null &&
            tokenHashesEqual(invitation.tokenHash, change.tokenHash)
        )
      ) {
        throw new RepositoryConflictError("Invitation token hash already exists.");
      }
      const updated: UserInvitationRecord = {
        ...current,
        tokenHash: change.tokenHash,
        tokenGeneration: change.tokenGeneration,
        generationReceipt: change.generationReceipt ? clone(change.generationReceipt) : null,
        issuedAt: change.issuedAt,
        expiresAt: change.expiresAt,
        tokenIssuedById: change.tokenIssuedById,
        tokenIssuerVersion: change.tokenIssuerVersion,
        deliveryStatus: "queued",
        deliveryAttemptedAt: null,
        sentAt: null,
        deliveryFailureCode: null,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      assertUserInvitationState(updated);
      state.userInvitations[index] = updated;
      return clone(updated);
    },

    async revokeUserInvitation(id, expectedVersion, change) {
      const { index, current } = pendingInvitationForTransition(
        state.userInvitations,
        id,
        expectedVersion
      );
      const updated: UserInvitationRecord = {
        ...current,
        tokenHash: null,
        status: "revoked",
        revokedById: change.revokedById,
        revokedAt: change.revokedAt,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      assertUserInvitationState(updated);
      state.userInvitations[index] = updated;
      return clone(updated);
    },

    async acceptUserInvitation(
      id,
      expectedVersion,
      expectedGeneration,
      expectedTokenHash,
      change
    ) {
      const { index, current } = pendingInvitationForTransition(
        state.userInvitations,
        id,
        expectedVersion
      );
      if (
        current.tokenGeneration !== expectedGeneration ||
        current.tokenHash === null ||
        !tokenHashesEqual(current.tokenHash, expectedTokenHash)
      ) {
        throw new RepositoryConflictError(
          `User invitation ${id} token is no longer current.`
        );
      }
      if (
        state.userInvitations.some(
          (invitation) => invitation.acceptedUserId === change.acceptedUserId
        )
      ) {
        throw new RepositoryConflictError("Accepted invitation user already exists.");
      }
      const updated: UserInvitationRecord = {
        ...current,
        tokenHash: null,
        status: "accepted",
        acceptedUserId: change.acceptedUserId,
        acceptedAt: change.acceptedAt,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      assertUserInvitationState(updated);
      state.userInvitations[index] = updated;
      return clone(updated);
    },

    async updateUserInvitationDelivery(id, tokenGeneration, change) {
      const index = state.userInvitations.findIndex(
        (invitation) => invitation.id === id
      );
      if (index < 0) return null;
      const current = state.userInvitations[index]!;
      if (
        current.status !== "pending" ||
        current.tokenGeneration !== tokenGeneration ||
        current.deliveryStatus !== "queued"
      ) {
        return null;
      }
      const updated: UserInvitationRecord = {
        ...current,
        deliveryStatus: change.status,
        deliveryAttemptedAt: change.attemptedAt,
        sentAt: change.status === "sent" ? change.sentAt : null,
        deliveryFailureCode:
          change.status === "failed" ? change.failureCode : null,
        updatedAt: change.updatedAt
      };
      assertUserInvitationState(updated);
      state.userInvitations[index] = updated;
      return clone(updated);
    },

    async coordinateAuthorizationMutation() {
      // The memory repository's write lock is the coordination record equivalent.
    },

    async findAccessRequestById(id) {
      return copyOrNull(state.accessRequests.find((request) => request.id === id));
    },

    async findPendingAccessRequest(requesterId, projectId, module) {
      return copyOrNull(
        state.accessRequests.find(
          (request) =>
            request.requesterId === requesterId &&
            request.projectId === projectId &&
            request.module === module &&
            request.status === "pending"
        )
      );
    },

    async createAccessRequest(input: NewAccessRequest) {
      const normalized = normalizeNewAccessRequest(
        input,
        input.id ?? nextId("access-request")
      );
      ensureUniqueId(state.accessRequests, normalized.id, "Access request");
      if (
        state.accessRequests.some(
          (request) =>
            request.status === "pending" &&
            request.requesterId === normalized.requesterId &&
            request.projectId === normalized.projectId &&
            request.module === normalized.module
        )
      ) {
        throw new RepositoryConflictError("Pending access request already exists.");
      }
      state.accessRequests.push(normalized);
      return clone(normalized);
    },

    async findOrCreatePendingAccessRequest(input: NewAccessRequest) {
      const existing = await implementation.findPendingAccessRequest(
        input.requesterId,
        input.projectId,
        input.module
      );
      if (existing) return { record: existing, created: false };
      return {
        record: await implementation.createAccessRequest(input),
        created: true
      };
    },

    async transitionAccessRequest(
      id,
      expectedVersion,
      change: AccessRequestTransition
    ) {
      const index = state.accessRequests.findIndex((request) => request.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Access request ${id} was not found.`);
      }
      const current = state.accessRequests[index]!;
      if (current.version !== expectedVersion || current.status !== "pending") {
        throw new RepositoryConflictError(
          `Access request ${id} cannot transition at version ${expectedVersion}.`
        );
      }
      const transitioned: AccessRequestRecord = {
        ...current,
        ...clone(change),
        version: current.version + 1
      };
      state.accessRequests[index] = transitioned;
      return clone(transitioned);
    },

    async pageAccessRequestsForRequester(requesterId, filters, pagination) {
      const requests = filteredAccessRequests(state.accessRequests, filters)
        .filter((request) => request.requesterId === requesterId)
        .sort(compareAccessRequestChronology);
      return paginate(clone(requests), pagination);
    },

    async pageAccessRequestsForReview(scope, filters, pagination) {
      let requests = filteredAccessRequests(state.accessRequests, filters);
      if (scope.kind === "admin_initiator") {
        const existingProjects = new Set(state.projects.map((project) => project.id));
        const projectIds = new Set(
          state.projectAccessGrants
            .filter(
              (grant) =>
                grant.active &&
                grant.userId === scope.adminId &&
                grant.module === "projects" &&
                grant.source === "admin_initiator" &&
                existingProjects.has(grant.projectId)
            )
            .map((grant) => grant.projectId)
        );
        requests = requests.filter((request) => projectIds.has(request.projectId));
      }
      requests.sort(compareAccessRequestChronology);
      return paginate(clone(requests), pagination);
    },

    async findProjectAccessGrantById(id) {
      return copyOrNull(state.projectAccessGrants.find((grant) => grant.id === id));
    },

    async findProjectAccessGrantByAccessRequestId(accessRequestId) {
      return copyOrNull(
        state.projectAccessGrants.find(
          (grant) => grant.accessRequestId === accessRequestId
        )
      );
    },

    async findActiveProjectAccessGrant(userId, projectId, module) {
      return copyOrNull(
        state.projectAccessGrants.find(
          (grant) =>
            grant.active &&
            grant.userId === userId &&
            grant.projectId === projectId &&
            grant.module === module
        )
      );
    },

    async listActiveProjectAccessGrants(userId, module) {
      return clone(
        state.projectAccessGrants
          .filter(
            (grant) =>
              grant.active && grant.userId === userId && grant.module === module
          )
          .sort(
            (left, right) =>
              left.projectId.localeCompare(right.projectId) ||
              left.id.localeCompare(right.id)
          )
      );
    },

    async createProjectAccessGrant(input: NewProjectAccessGrant) {
      const normalized = normalizeNewProjectAccessGrant(
        input,
        input.id ?? nextId("project-access-grant")
      );
      ensureUniqueId(state.projectAccessGrants, normalized.id, "Project access grant");
      if (
        normalized.accessRequestId !== null &&
        state.projectAccessGrants.some(
          (grant) => grant.accessRequestId === normalized.accessRequestId
        )
      ) {
        throw new RepositoryConflictError("Access request grant already exists.");
      }
      if (
        state.projectAccessGrants.some(
          (grant) =>
            grant.active &&
            grant.userId === normalized.userId &&
            grant.projectId === normalized.projectId &&
            grant.module === normalized.module
        )
      ) {
        throw new RepositoryConflictError("Active project access grant already exists.");
      }
      state.projectAccessGrants.push(normalized);
      return clone(normalized);
    },

    async findOrCreateActiveProjectAccessGrant(input: NewProjectAccessGrant) {
      const existing = await implementation.findActiveProjectAccessGrant(
        input.userId,
        input.projectId,
        input.module
      );
      if (existing) return { record: existing, created: false };
      return {
        record: await implementation.createProjectAccessGrant(input),
        created: true
      };
    },

    async revokeProjectAccessGrant(id, expectedVersion, change) {
      const index = state.projectAccessGrants.findIndex((grant) => grant.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Project access grant ${id} was not found.`);
      }
      const current = state.projectAccessGrants[index]!;
      if (!current.active || current.version !== expectedVersion) {
        throw new RepositoryConflictError(
          `Project access grant ${id} cannot be revoked at version ${expectedVersion}.`
        );
      }
      const revocationReason = normalizeBoundedReason(
        change.revocationReason,
        "Revocation reason"
      );
      const revoked: ProjectAccessGrantRecord = {
        ...current,
        active: false,
        revokedAt: change.revokedAt,
        revokedById: change.revokedById,
        revocationReason,
        updatedAt: change.updatedAt,
        version: current.version + 1
      };
      state.projectAccessGrants[index] = revoked;
      return clone(revoked);
    },

    async revokeActiveProjectAccessGrantsForUser(userId, change) {
      const revocationReason = normalizeBoundedReason(
        change.revocationReason,
        "Revocation reason"
      );
      const revoked: ProjectAccessGrantRecord[] = [];
      for (let index = 0; index < state.projectAccessGrants.length; index += 1) {
        const current = state.projectAccessGrants[index]!;
        if (!current.active || current.userId !== userId) continue;
        const next: ProjectAccessGrantRecord = {
          ...current,
          active: false,
          revokedAt: change.revokedAt,
          revokedById: change.revokedById,
          revocationReason,
          updatedAt: change.updatedAt,
          version: current.version + 1
        };
        state.projectAccessGrants[index] = next;
        revoked.push(clone(next));
      }
      return revoked.sort(
        (left, right) =>
          left.projectId.localeCompare(right.projectId) || left.id.localeCompare(right.id)
      );
    },

    async findUserById(id) {
      return copyOrNull(state.users.find((user) => user.id === id));
    },

    async findUserByEmail(email) {
      const normalizedEmail = normalizeEmail(email);
      return copyOrNull(
        state.users.find((user) => user.emailNormalized === normalizedEmail)
      );
    },

    async releaseDeletedUserEmailForVendorInvitation(input) {
      if (!inTransaction) throw new RepositoryConflictError("Email release requires an invitation acceptance transaction.");
      const emailNormalized = normalizeEmail(input.emailNormalized);
      const invitation = state.userInvitations?.find(row => row.id === input.invitationId);
      if (!invitation || invitation.role !== "vendor" || !invitation.vendorId || invitation.status !== "pending" ||
          invitation.version !== input.expectedInvitationVersion || invitation.emailNormalized !== emailNormalized ||
          !Number.isFinite(Date.parse(input.releasedAt)) || Date.parse(invitation.expiresAt) <= Date.parse(input.releasedAt)) {
        throw new RepositoryConflictError("Vendor invitation changed before email release.");
      }
      const current = state.users.find(user => user.emailNormalized === emailNormalized);
      if (!current) return null;
      if (!current.deletedAt || current.active || current.role === "vendor" || current.vendorId) {
        throw new RepositoryConflictError("Email is reserved by an ineligible identity.");
      }
      const archivedKey = deletedUserEmailKey(current.id);
      if (state.users.some(user => user.id !== current.id && user.emailNormalized === archivedKey)) {
        throw new RepositoryConflictError("Deleted identity email reservation already exists.");
      }
      current.archivedEmail = current.email;
      current.archivedEmailNormalized = emailNormalized;
      current.emailReleasedAt = input.releasedAt;
      current.emailReleasedForInvitationId = invitation.id;
      current.emailNormalized = archivedKey;
      current.version = (current.version ?? 1) + 1;
      current.sessionVersion = (current.sessionVersion ?? 1) + 1;
      current.updatedAt = input.releasedAt;
      return { deletedUserId: current.id };
    },

    async collectDashboardHeadlineObservation(observedAt) {
      const slot = headlineObservationSlot(observedAt);
      const key = `${HEADLINE_DEFINITION_VERSION}:${slot}`;
      if (!headlineObservations.has(key)) headlineObservations.set(key, {
        definitionVersion: HEADLINE_DEFINITION_VERSION, slot, observedAt, counts: memoryHeadlineCounts(state.projects, observedAt), reason: null
      });
    },
    async listDashboardHeadlineObservations(startAt, endAt) {
      return clone([...headlineObservations.values()].filter(row => row.observedAt >= startAt && row.observedAt <= endAt).sort((a, b) => a.observedAt.localeCompare(b.observedAt)));
    },
    async readSuperAdminDashboardOverview(input) {
      return memorySuperAdminDashboardOverview(state, input);
    },

    async pageSuperAdminDashboardProjects(observedAt, filters) {
      return memorySuperAdminDashboardProjects(state, observedAt, filters);
    },

    async pageSuperAdminDashboardWorkforce(input) {
      return memorySuperAdminDashboardWorkforce(state, input);
    },

    async readSuperAdminSeatLedger(asOf, excludingInvitationId) {
      const occupied = state.users.filter(user => user.role === "super_admin" && user.active && !user.deletedAt).map(user => user.superAdminSeat ?? null);
      const reserved = state.userInvitations.filter(invitation => invitation.role === "super_admin" && invitation.status === "pending" && invitation.expiresAt > asOf && invitation.id !== excludingInvitationId).length;
      return { occupied, reserved };
    },

    async createUser(input: NewUser, reservationId?: string) {
      if (input.role === "program_manager") throw new RepositoryConflictError("The legacy Program Manager role cannot create new identities.");
      if ((input.role === "vendor") !== (typeof input.vendorId === "string" && VENDOR_ID_PATTERN.test(input.vendorId))) {
        throw new RepositoryConflictError("Vendor membership is required only for Vendor users.");
      }
      const emailNormalized = normalizeEmail(input.email);
      if (state.users.some((user) => user.emailNormalized === emailNormalized)) {
        throw new RepositoryConflictError(`User email ${emailNormalized} already exists.`);
      }
      const createdAt = input.createdAt ?? nextIso();
      const superAdminSeat = input.role === "super_admin" && input.active !== false
        ? availableSuperAdminSeat(await implementation.readSuperAdminSeatLedger(createdAt, reservationId)) : undefined;
      const record: UserRecord = {
        id: input.id ?? nextId("user"),
        name: input.name,
        email: input.email.trim(),
        emailNormalized,
        mobile: input.mobile ?? null,
        address: input.address ?? null,
        location: normalizeUserLocation(input.location),
        ...readUserLanguages(input),
        passwordHash: input.passwordHash,
        role: input.role,
        ...(superAdminSeat ? { superAdminSeat } : {}),
        ...(input.role === "vendor" ? { vendorId: input.vendorId } : {}),
        active: input.active ?? true,
        accountKind: input.accountKind ?? "standard",
        version: 1,
        sessionVersion: input.sessionVersion ?? 1,
        profileVersionOffset: 0,
        managerId: input.managerId ?? null,
        authorizedClientIds: input.authorizedClientIds ?? [],
        ...(input.avatar ? { avatar: input.avatar } : {}),
        ...(input.title ? { title: input.title } : {}),
        createdAt,
        updatedAt: input.updatedAt ?? createdAt
      };
      ensureUniqueId(state.users, record.id, "User");
      state.users.push(record);
      return clone(record);
    },

    async listUsers() {
      return clone([...state.users].sort(byNameThenId));
    },

    async listUsersByIds(ids) {
      const selected = new Set(ids);
      return clone(
        state.users.filter((user) => selected.has(user.id)).sort(byNameThenId)
      );
    },

    async pageUsers(filters, pagination) {
      const visibleRoles = new Set(filters.visibleRoles);
      const search = filters.search?.trim().toLowerCase();
      const users = state.users
        .filter((user) => !user.deletedAt && visibleRoles.has(user.role))
        .filter((user) => !filters.role || user.role === filters.role)
        .filter((user) => filters.active === undefined || user.active === filters.active)
        .filter(
          (user) =>
            !search ||
            user.name.toLowerCase().includes(search) ||
            user.email.toLowerCase().includes(search)
        )
        .sort(byNameThenId);
      return paginate(clone(users), pagination);
    },

    async countActiveUsersByRole(role) {
      return state.users.filter((user) => user.role === role && user.active && !user.deletedAt).length;
    },

    async summarizeUsers(visibleRoles) {
      const scope = new Set(visibleRoles);
      const users = state.users.filter((user) => !user.deletedAt && scope.has(user.role));
      const active = users.filter((user) => user.active).length;
      const presentRoles = new Set(users.map((user) => user.role));
      return {
        total: users.length,
        active,
        inactive: users.length - active,
        roleCount: presentRoles.size
      };
    },

    async countUserResponsibilities(userId) {
      return memoryUserResponsibilityCounts(state, userId);
    },

    async pageUserResponsibilities(userId, query) {
      return memoryUserResponsibilities(state, userId, query);
    },

    async deleteUser(userId, expectedVersion, change) {
      const index = state.users.findIndex((user) => user.id === userId);
      if (index < 0 || state.users[index]!.deletedAt) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      const current = state.users[index]!;
      if (current.role === "super_admin" && current.active) requireRemainingSuperAdmin(await implementation.countActiveUsersByRole("super_admin"));
      if ((current.version ?? 1) !== expectedVersion) {
        throw new RepositoryConflictError(`User ${userId} cannot be deleted at this version.`);
      }
      const updated: UserRecord = {
        ...current,
        active: false,
        deletedAt: change.deletedAt,
        deletedById: change.deletedById,
        updatedAt: change.deletedAt,
        version: expectedVersion + 1,
        sessionVersion: (current.sessionVersion ?? 1) + 1
      };
      state.users[index] = updated;
      return clone(updated);
    },

    async updateUser(userId, expectedVersion, change) {
      if (change.role === "program_manager") throw new RepositoryConflictError("The legacy Program Manager role is retired.");
      const index = state.users.findIndex((user) => user.id === userId);
      if (index < 0) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      const current = state.users[index]!;
      if (current.deletedAt) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if (current.version !== expectedVersion) {
        throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
      }
      if (change.role !== undefined && change.role !== current.role && (change.role === "vendor" || current.role === "vendor")) {
        throw new RepositoryConflictError("Vendor membership cannot be changed through role administration.");
      }
      const wasAdmin = current.role === "super_admin" && current.active;
      const willBeAdmin = (change.role ?? current.role) === "super_admin" && (change.active ?? current.active);
      if (wasAdmin && !willBeAdmin) requireRemainingSuperAdmin(await implementation.countActiveUsersByRole("super_admin"));
      const superAdminSeat = willBeAdmin && !wasAdmin ? availableSuperAdminSeat(await implementation.readSuperAdminSeatLedger(change.updatedAt)) : current.superAdminSeat;
      const location = change.location === undefined ? undefined : normalizeUserLocation(change.location);
      const languageChange = change.languagesKnown !== undefined || change.preferredLanguage !== undefined
        ? readUserLanguages({ languagesKnown: change.languagesKnown === undefined ? current.languagesKnown : change.languagesKnown, preferredLanguage: change.preferredLanguage === undefined ? current.preferredLanguage : change.preferredLanguage }) : undefined;
      const profileChanged = (location !== undefined && location !== (current.location ?? null)) ||
        (languageChange !== undefined && !sameUserLanguages(readUserLanguages(current), languageChange));
      const profileOnlyChange = profileChanged && change.role === undefined && change.active === undefined;
      const updated: UserRecord = {
        ...current,
        ...(wasAdmin || willBeAdmin ? { superAdminSeat: willBeAdmin ? superAdminSeat : null } : {}),
        ...(change.role === undefined ? {} : { role: change.role }),
        ...(change.active === undefined ? {} : { active: change.active }),
        ...(location === undefined ? {} : { location }),
        ...(languageChange ?? {}),
        ...(profileOnlyChange ? { profileVersionOffset: (current.profileVersionOffset ?? 0) + 1 } : {}),
        updatedAt: change.updatedAt,
        version: current.version + 1,
        sessionVersion: (current.sessionVersion ?? 1) + (
          (change.role !== undefined && change.role !== current.role) ||
          (change.active !== undefined && change.active !== current.active) ? 1 : 0
        )
      };
      state.users[index] = updated;
      return clone(updated);
    },

    async updateUserCredentials(
      userId,
      expectedVersion,
      expectedSessionVersion,
      change
    ) {
      const index = state.users.findIndex((user) => user.id === userId);
      if (index < 0) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      const current = state.users[index]!;
      if (current.deletedAt) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if (
        current.version !== expectedVersion ||
        (current.sessionVersion ?? 1) !== expectedSessionVersion
      ) {
        throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
      }
      const updated: UserRecord = {
        ...current,
        passwordHash: change.passwordHash,
        updatedAt: change.updatedAt,
        version: current.version + 1,
        sessionVersion: (current.sessionVersion ?? 1) + 1
      };
      state.users[index] = updated;
      return clone(updated);
    },

    async findUserProfilePhotoState(userId) {
      const user = state.users.find((candidate) => candidate.id === userId);
      if (!user) return null;
      return {
        revision: user.profilePhotoRevision ?? 0,
        photo: user.profilePhoto ? clone(user.profilePhoto) : null
      };
    },

    async setUserProfilePhoto(userId, expectedRevision, change) {
      const index = state.users.findIndex((user) => user.id === userId);
      if (index < 0) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      const current = state.users[index]!;
      if (current.deletedAt) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if ((current.profilePhotoRevision ?? 0) !== expectedRevision) {
        throw new RepositoryConflictError(`User ${userId} profile photo changed concurrently.`);
      }
      const updated: UserRecord = {
        ...current,
        profilePhoto: {
          storageKey: change.storageKey,
          version: expectedRevision + 1,
          updatedAt: change.updatedAt
        },
        profilePhotoRevision: expectedRevision + 1
      };
      state.users[index] = updated;
      return clone(updated);
    },

    async clearUserProfilePhoto(userId, expectedRevision) {
      const index = state.users.findIndex((user) => user.id === userId);
      if (index < 0) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      const current = state.users[index]!;
      if (current.deletedAt) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if ((current.profilePhotoRevision ?? 0) !== expectedRevision) {
        throw new RepositoryConflictError(`User ${userId} profile photo changed concurrently.`);
      }
      const { profilePhoto: _removed, ...rest } = current;
      const updated: UserRecord = { ...rest, profilePhotoRevision: expectedRevision + 1 };
      state.users[index] = updated;
      return clone(updated);
    },

    async pageAllLeads(filters, pagination) {
      const search = filters.search?.trim().toLowerCase();
      const leads = state.leads
        .filter((lead) => !filters.stage || lead.stage === filters.stage)
        .filter((lead) => !search || [lead.clientName, lead.clientEmail, lead.clientMobile, lead.projectName]
          .some((value) => value.toLowerCase().includes(search)))
        .sort(leadOrder(filters.sort));
      return paginate(clone(leads.map(lead => ({ ...lead, ownerId: lead.ownerId ?? null, projectNumber: readProjectNumber(lead.projectNumber), ...readProjectInitiationMetadata(lead) }))), pagination);
    },

    async pageLeadsForOwner(ownerId, filters, pagination) {
      const search = filters.search?.trim().toLowerCase();
      const leads = state.leads
        .filter((lead) => lead.ownerId === ownerId)
        .filter((lead) => !filters.stage || lead.stage === filters.stage)
        .filter((lead) => !search || [lead.clientName, lead.clientEmail, lead.clientMobile, lead.projectName]
          .some((value) => value.toLowerCase().includes(search)))
        .sort(leadOrder(filters.sort));
      return paginate(clone(leads.map(lead => ({ ...lead, ownerId: lead.ownerId ?? null, projectNumber: readProjectNumber(lead.projectNumber), ...readProjectInitiationMetadata(lead) }))), pagination);
    },

    async findLeadById(id) {
      const lead = state.leads.find((lead) => lead.id === id);
      return lead ? clone({ ...lead, ownerId: lead.ownerId ?? null, projectNumber: readProjectNumber(lead.projectNumber), ...readProjectInitiationMetadata(lead) }) : null;
    },

    async listOpenLeadsWithSalesNextAction(filter) {
      const leads = state.leads
        .filter((lead) => filter.ownerId === undefined || lead.ownerId === filter.ownerId)
        .filter((lead) => !CLOSED_LEAD_STAGES.includes(lead.stage))
        .filter((lead) => lead.nextActionSource != null && SALES_NEXT_ACTION_SOURCES.includes(lead.nextActionSource))
        .sort((left, right) => byDateThenId("nextActionAt", left, right));
      return clone(leads.map(lead => ({ ...lead, ownerId: lead.ownerId ?? null, projectNumber: readProjectNumber(lead.projectNumber), ...readProjectInitiationMetadata(lead) })));
    },

    async createLead(input) {
      if (Object.prototype.hasOwnProperty.call(input, "projectNumber")) throw new RepositoryConflictError("Project numbers are assigned only when an estimate is created.");
      ensureUniqueId(state.leads, input.id, "Lead");
      if (
        input.projectId !== null &&
        state.leads.some((lead) => lead.projectId === input.projectId)
      ) {
        throw new RepositoryConflictError("A lead already exists for this project.");
      }
      const record: LeadRecord = clone({ ...input, projectNumber: null, ...readProjectInitiationMetadata(input) });
      state.leads.push(record);
      return clone(record);
    },

    async updateLead(id, change) {
      if (Object.prototype.hasOwnProperty.call(change, "projectNumber")) throw new RepositoryConflictError("Project numbers cannot be changed through Lead updates.");
      const lead = state.leads.find((candidate) => candidate.id === id);
      if (!lead) throw new RepositoryNotFoundError(`Lead ${id} was not found.`);
      Object.assign(lead, clone(change));
      return clone({ ...lead, ownerId: lead.ownerId ?? null, projectNumber: readProjectNumber(lead.projectNumber), ...readProjectInitiationMetadata(lead) });
    },

    async appendLeadActivity(input) {
      ensureUniqueId(state.leadActivities, input.id, "Lead activity");
      const record: LeadActivityRecord = clone(input);
      state.leadActivities.push(record);
      return clone(record);
    },

    async listLastLeadReplies(leadIds, through) {
      const ids = new Set(leadIds);
      const replies = new Map<string, { occurredAt: string; outcome: "reached" | "asked_for_time" }>();
      for (const { leadId, occurredAt, outcome } of state.leadActivities) {
        if (!ids.has(leadId) || (outcome !== "reached" && outcome !== "asked_for_time")) continue;
        const previous = replies.get(leadId);
        if (Date.parse(occurredAt) <= through.getTime() && (!previous || Date.parse(occurredAt) > Date.parse(previous.occurredAt))) {
          replies.set(leadId, { occurredAt, outcome });
        }
      }
      return replies;
    },

    async listLeadActivities(leadId) {
      return clone(state.leadActivities
        .filter((activity) => activity.leadId === leadId)
        .sort((left, right) => byDateThenId("occurredAt", right, left)));
    },

    async actionEvidence(leadId) {
      const start = state.leadStageTransitions?.find(s => s.leadId === leadId && s.source === "initiation") as
        (LeadStageTransitionRecord & { initialDueAt?: string; initialActionType?: string }) | undefined;
      return { initial: start?.initialDueAt ? { id: start.id, due: start.initialDueAt, type: start.initialActionType } : undefined, sends: [] };
    },

    async appendLeadStageTransition(input, evidence) {
      const transitions = (state.leadStageTransitions ??= []);
      ensureUniqueId(transitions, input.id, "Lead stage transition");
      const record: LeadStageTransitionRecord = clone({ ...input, initialDueAt: evidence?.initialDueAt, initialActionType: evidence?.initialActionType });
      transitions.push(record);
      return clone(record);
    },

    async listLeadStageTransitions(leadId) {
      return clone((state.leadStageTransitions ?? [])
        .filter((transition) => transition.leadId === leadId)
        .sort((left, right) => byDateThenId("occurredAt", left, right)));
    },

    async listClosedLeadsWithTransitions() {
      const transitions = state.leadStageTransitions ?? [];
      return clone(state.leads.filter((lead) => lead.stage === "won" || lead.stage === "lost")
        .map((lead) => ({ lead, transitions: transitions.filter((transition) => transition.leadId === lead.id)
          .sort((left, right) => byDateThenId("occurredAt", left, right)) }))
        .filter((entry) => entry.transitions.length > 0)
        .sort((left, right) => left.lead.id.localeCompare(right.lead.id)));
    },

    async listApprovedContractTotalPaiseByProject() {
      // The memory repository holds no finance buckets, so no approved contract value is known here.
      return new Map<string, number>();
    },

    async listScoredStageLeadIds() {
      return state.leads.filter((lead) => isScoredLeadStage(lead.stage)).map((lead) => lead.id).sort();
    },

    async listRedHealthLeads(filter) {
      return clone(state.leads
        .filter((lead) => lead.health?.band === "red" && (filter.ownerId === undefined || lead.ownerId === filter.ownerId))
        .sort((left, right) => (left.health!.score - right.health!.score) || left.id.localeCompare(right.id)));
    },

    async listHistoricalDeals() {
      return clone([...(state.historicalDeals ?? [])].sort((left, right) => right.closedDate.localeCompare(left.closedDate) || left.id.localeCompare(right.id)));
    },

    async findHistoricalDealById(id) {
      const deal = (state.historicalDeals ?? []).find((candidate) => candidate.id === id);
      return deal ? clone(deal) : null;
    },

    async createHistoricalDeal(input) {
      const deals = (state.historicalDeals ??= []);
      ensureUniqueId(deals, input.id, "Historical deal");
      deals.push(clone(input));
      return clone(input);
    },

    async updateHistoricalDeal(id, change) {
      const deal = (state.historicalDeals ?? []).find((candidate) => candidate.id === id);
      if (!deal) throw new RepositoryNotFoundError(`Historical deal ${id} was not found.`);
      Object.assign(deal, clone(change));
      return clone(deal);
    },

    async deleteHistoricalDeal(id) {
      const deals = state.historicalDeals ?? [];
      const index = deals.findIndex((candidate) => candidate.id === id);
      if (index < 0) throw new RepositoryNotFoundError(`Historical deal ${id} was not found.`);
      deals.splice(index, 1);
    },

    async listProjectsForUserInModule(user, module) {
      if (!user.active) return [];
      if (user.role === "super_admin") {
        return clone([...state.projects].sort(byNameThenId));
      }
      const grantedProjectIds = new Set(
        state.projectAccessGrants
          .filter(
            (grant) =>
              grant.userId === user.id &&
              grant.module === module &&
              grantCanSupplyProjectModuleScope(user.role, grant)
          )
          .map((grant) => grant.projectId)
      );
      const projects = state.projects
        .filter(
          (project) =>
            legacyRelationshipAllows(user, project, module) ||
            grantedProjectIds.has(project.id)
        )
        .sort(byNameThenId);
      return clone(projects);
    },

    async listProjectsForDesignerIds(designerIds, limit) {
      const ids = new Set(designerIds);
      const projects = state.projects
        .filter(
          (project) =>
            (project.initiatingDesignerId !== null &&
              ids.has(project.initiatingDesignerId)) ||
            project.assignedDesignerIds.some((id) => ids.has(id))
        )
        .sort(byNameThenId);
      return clone(limit === undefined ? projects : projects.slice(0, limit));
    },

    async findProjectNumbers(projectIds) {
      return projectNumbersForProjectIds(projectIds, state.leads);
    },

    async pageProjectsForUserRead(user, pagination) {
      if (!user.active || user.role === "program_manager") return { items: [], total: 0 };
      if (user.role !== "site_manager" && user.role !== "procurement") {
        return implementation.pageProjectsForUserInModule(user, "projects", pagination);
      }
      const assignedIds = new Set((state.projectWorkflowAssignments ?? [])
        .filter(task => task.kind === "procurement" && task.assigneeRole === "procurement" &&
          task.assigneeUserId === user.id && task.supersededAt == null)
        .map(task => task.projectId));
      const grantedIds = new Set(state.projectAccessGrants
        .filter(grant => grant.userId === user.id && grant.module === "procurement" &&
          grantCanSupplyProjectModuleScope(user.role, grant))
        .map(grant => grant.projectId));
      return paginate(clone(state.projects.filter(project => user.role === "site_manager"
        ? memoryManagerOwnsProject(state, project, user.id)
        : assignedIds.has(project.id) || grantedIds.has(project.id)).sort(byNameThenId)), pagination);
    },

    async findProjectForUserRead(user, projectId) {
      if (!user.active || user.role === "program_manager") return null;
      if (user.role !== "site_manager" && user.role !== "procurement") {
        return (await implementation.listProjectsForUserInModule(user, "projects"))
          .find(project => project.id === projectId) ?? null;
      }
      const project = state.projects.find(row => row.id === projectId);
      if (!project) return null;
      const allowed = user.role === "site_manager" ? memoryManagerOwnsProject(state, project, user.id)
        : (state.projectWorkflowAssignments ?? []).some(task => task.projectId === project.id &&
          task.kind === "procurement" && task.assigneeRole === "procurement" &&
          task.assigneeUserId === user.id && task.supersededAt == null) ||
          state.projectAccessGrants.some(grant => grant.projectId === project.id && grant.userId === user.id &&
            grant.module === "procurement" && grantCanSupplyProjectModuleScope(user.role, grant));
      return allowed ? clone(project) : null;
    },

    async pageProjectsForUserInModule(user, module, pagination) {
      const projects = await implementation.listProjectsForUserInModule(user, module);
      return paginate(projects, pagination);
    },

    async pageAdminProjects(actor, input) {
      const search = input.search?.trim();
      const searchPattern = search
        ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
        : null;
      const visible = (await implementation.listProjectsForUserInModule(actor, "projects"))
        .filter((project) => !searchPattern ||
          [project.name, project.clientName, project.location].some((value) => searchPattern.test(value)));
      const statusCounts: AdminProjectStatusCounts = {
        all: visible.length, planning: 0, active: 0, on_hold: 0, completed: 0
      };
      for (const project of visible) statusCounts[project.status] += 1;
      const filtered = visible.filter((project) => !input.status || project.status === input.status);
      filtered.sort((left, right) => {
        if (input.sort === "name_asc" || input.sort === "name_desc") {
          return (input.sort === "name_asc" ? 1 : -1) * adminProjectNameCollator.compare(left.name, right.name) ||
            Buffer.compare(Buffer.from(left.id), Buffer.from(right.id));
        }
        return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime() ||
          Buffer.compare(Buffer.from(right.id), Buffer.from(left.id));
      });
      const selected = filtered.slice(
        input.offset,
        input.offset + input.limit
      );
      const estimates = memoryAdminEstimateSummaries(state);
      return {
        items: selected.map((project) =>
          adminProjectSummary(
            project,
            state.users,
            state.leads,
            estimates,
            actor,
            state.estimateReviewRounds ?? []
          )
        ),
        total: filtered.length,
        statusCounts
      };
    },

    async findSalesInitiatedProject(actor, projectId) {
      const currentActor = state.users.find(user => user.id === actor.id);
      if (actor.role !== "estimator_sales" || !currentActor?.active || currentActor.deletedAt || currentActor.role !== "estimator_sales") return null;
      const project = state.projects.find(candidate => candidate.id === projectId && candidate.assignedEstimatorId === actor.id);
      const leads = state.leads.filter(lead => lead.projectId === projectId);
      if (!project || leads.length !== 1 || leads[0]!.ownerId !== actor.id) return null;
      return clone(adminProjectSummary(project, state.users, leads, memoryAdminEstimateSummaries(state), currentActor, state.estimateReviewRounds ?? []));
    },
    async findAdminProject(actor, projectId) {
      const project = (await implementation.listProjectsForUserInModule(
        actor,
        "projects"
      )).find((candidate) => candidate.id === projectId);
      const estimates = memoryAdminEstimateSummaries(state);
      return project
        ? clone(adminProjectSummary(
            project,
            state.users,
            state.leads,
            estimates,
            actor,
            state.estimateReviewRounds ?? []
          ))
        : null;
    },

    async pageActiveEstimatorOptions(search, pagination) {
      const normalized = search.trim().toLowerCase();
      const options: EstimatorOption[] = state.users
        .filter((user) => user.active && user.role === "estimator_sales")
        .filter(
          (user) =>
            !normalized ||
            user.name.toLowerCase().includes(normalized) ||
            user.email.toLowerCase().includes(normalized)
        )
        .sort(byNameThenId)
        .map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          title: user.title ?? null
        }));
      return paginate(options, pagination);
    },

    async renameProjectName(id, name, expectedVersion, updatedAt) {
      const project = state.projects.find(row => row.id === id);
      if (!project || (project.nameVersion ?? 1) !== expectedVersion) return null;
      project.name = name;
      project.nameVersion = expectedVersion + 1;
      project.updatedAt = updatedAt;
      return clone(project);
    },

    async findProjectById(id) {
      return copyOrNull(state.projects.find((project) => project.id === id));
    },

    async linkUnclaimedProjectsToClient(emailNormalized, clientId, updatedAt) {
      const normalized = normalizeEmail(emailNormalized);
      const linked: ProjectRecord[] = [];
      for (const project of state.projects) {
        if (
          project.clientId === null &&
          project.clientEmailNormalized === normalized
        ) {
          project.clientId = clientId;
          project.updatedAt = updatedAt;
          linked.push(clone(project));
        }
      }
      return linked;
    },

    async createProject(input) {
      ensureUniqueId(state.projects, input.id, "Project");
      const record: ProjectRecord = clone(input);
      state.projects.push(record);
      return clone(record);
    },

    async createFloor(input) {
      ensureUniqueId(state.floors, input.id, "Floor");
      const record: FloorRecord = clone(input);
      state.floors.push(record);
      return clone(record);
    },

    async createDesignStage(input) {
      ensureUniqueId(state.stages, input.id, "Design stage");
      const record: DesignStageRecord = clone(input);
      state.stages.push(record);
      return clone(record);
    },

    async createTask(input) {
      ensureUniqueId(state.tasks, input.id, "Task");
      const record: TaskRecord = clone(input);
      state.tasks.push(record);
      return clone(record);
    },

    async getProjectHierarchy(projectId) {
      const project = state.projects.find((candidate) => candidate.id === projectId);
      if (!project) return null;

      const hierarchy: ProjectHierarchy = {
        ...clone(project),
        floors: state.floors
          .filter((floor) => floor.projectId === projectId)
          .sort(byOrderThenId)
          .map((floor) => ({
            ...clone(floor),
            stages: state.stages
              .filter((candidate) => candidate.floorId === floor.id)
              .sort(byOrderThenId)
              .map((designStage) => ({
                ...clone(designStage),
                tasks: state.tasks
                  .filter((candidate) => candidate.stageId === designStage.id)
                  .sort(byOrderThenId)
                  .map(clone)
              }))
          }))
      };

      return clone(hierarchy);
    },

    async getOrganizationTree() {
      const managers: ManagerTreeNode[] = state.users
        .filter((user) => user.active && user.role === "design_manager")
        .sort(byNameThenId)
        .map((manager) => ({
          id: manager.id,
          name: manager.name,
          email: manager.email,
          ...(manager.avatar ? { avatar: manager.avatar } : {}),
          ...(manager.title ? { title: manager.title } : {}),
          designerTotal: state.users.filter(
            (user) =>
              user.active &&
              user.role === "designer" &&
              user.managerId === manager.id
          ).length,
          designers: state.users
            .filter(
              (user) =>
                user.active && user.role === "designer" && user.managerId === manager.id
            )
            .sort(byNameThenId)
            .map((designer) => ({
              id: designer.id,
              name: designer.name,
              email: designer.email,
              ...(designer.avatar ? { avatar: designer.avatar } : {}),
              ...(designer.title ? { title: designer.title } : {})
            }))
        }));

      return clone(managers);
    },

    async pageOrganizationManagers(pagination) {
      const page = paginate(await implementation.getOrganizationTree(), pagination);
      return {
        ...page,
        items: page.items.map((manager) => ({
          ...manager,
          designers: manager.designers.slice(0, 20)
        }))
      };
    },

    async pageActiveManagers(search, pagination) {
      const query = search.trim().toLowerCase();
      const managers = state.users
        .filter(
          (user) =>
            user.active &&
            user.role === "design_manager" &&
            (query.length === 0 ||
              user.name.toLowerCase().includes(query) ||
              user.email.toLowerCase().includes(query) ||
              user.emailNormalized.includes(query))
        )
        .sort(byNameThenId);
      return paginate(managers, pagination);
    },

    async pageActiveDesigners(pagination) {
      const designers = state.users
        .filter((user) => user.active && user.role === "designer")
        .sort(byNameThenId);
      return paginate(clone(designers), pagination);
    },

    async pageDesignersForManager(managerId, pagination) {
      const designers = state.users
        .filter(
          (user) =>
            user.active &&
            user.role === "designer" &&
            user.managerId === managerId
        )
        .sort(byNameThenId);
      return paginate(clone(designers), pagination);
    },

    async findTaskById(id) {
      return copyOrNull(state.tasks.find((task) => task.id === id));
    },

    async listTasks(filters) {
      return clone(
        state.tasks
          .filter((task) => matchesTaskFilters(task, filters))
          .sort(
            (left, right) =>
              left.projectId.localeCompare(right.projectId) ||
              left.floorId.localeCompare(right.floorId) ||
              left.stageId.localeCompare(right.stageId) ||
              byOrderThenId(left, right)
          )
      );
    },

    async listTasksForProjectIds(projectIds, limit) {
      const ids = new Set(projectIds);
      const tasks = state.tasks.filter((task) => ids.has(task.projectId)).sort(compareTasks);
      return clone(limit === undefined ? tasks : tasks.slice(0, limit));
    },

    async listTasksForOwnerIds(ownerIds, limit) {
      const ids = new Set(ownerIds);
      const tasks = state.tasks.filter((task) => ids.has(task.ownerId)).sort(compareTasks);
      return clone(limit === undefined ? tasks : tasks.slice(0, limit));
    },

    async listFloorsForProjectIds(projectIds) {
      const ids = new Set(projectIds);
      return clone(
        state.floors
          .filter((floor) => ids.has(floor.projectId))
          .sort(
            (left, right) =>
              left.projectId.localeCompare(right.projectId) ||
              byOrderThenId(left, right)
          )
      );
    },

    async listKpiTasksForPeriod(ownerIds, periodStartAt, periodEndAt, limit) {
      const tasks = state.tasks
          .filter(
            (task) =>
              ownerIds.includes(task.ownerId) &&
              overlapsPeriod(task, periodStartAt, periodEndAt)
          )
          .sort(compareTasks);
      return clone(limit === undefined ? tasks : tasks.slice(0, limit));
    },

    /*
     * The memory repository has no workflow-task store: ProjectWorkflowTask is
     * written through Mongoose models directly, so nothing creates one here.
     * Design-task KPI behaviour stays fully covered; the workflow contribution
     * is exercised against Mongo.
     */
    async listWorkflowKpiTasksForPeriod() {
      return [];
    },

    async pageKpiTasksForPeriod(
      ownerIds,
      periodStartAt,
      periodEndAt,
      pagination
    ) {
      const tasks = await implementation.listKpiTasksForPeriod(
        ownerIds,
        periodStartAt,
        periodEndAt
      );
      return paginate(tasks, pagination);
    },

    async updateTask(id, expectedVersion, change) {
      const index = state.tasks.findIndex((task) => task.id === id);
      if (index < 0) throw new RepositoryNotFoundError(`Task ${id} was not found.`);
      const current = state.tasks[index]!;
      if (current.version !== expectedVersion) {
        throw new RepositoryConflictError(
          `Task ${id} has version ${current.version}, expected ${expectedVersion}.`
        );
      }

      const status = change.status ?? current.status;
      const completedAt =
        status === "completed"
          ? (change.completedAt ?? current.completedAt)
          : null;
      if (status === "completed" && !completedAt) {
        throw new RepositoryConflictError("Completed tasks require completedAt.");
      }

      const updated = {
        ...current,
        ...clone(change),
        status,
        completedAt,
        version: current.version + 1,
        updatedAt: nextIso()
      } as TaskRecord;
      state.tasks[index] = updated;
      return clone(updated);
    },

    async appendTaskEvent(input) {
      const id = input.id ?? nextId("task-event");
      ensureUniqueId(state.taskEvents, id, "Task event");
      const record: TaskEventRecord = {
        ...clone(input),
        id,
        note: input.note ?? null,
        createdAt: input.createdAt ?? nextIso()
      };
      state.taskEvents.push(record);
      return clone(record);
    },

    async listTaskEvents(taskId) {
      return clone(
        state.taskEvents
          .filter((event) => event.taskId === taskId)
          .sort((left, right) => byDateThenId("occurredAt", left, right))
      );
    },

    async listRecentTaskEvents(taskIds, limit) {
      const scopedTaskIds = new Set(taskIds);
      return clone(
        state.taskEvents
          .filter((event) => scopedTaskIds.has(event.taskId))
          .sort((left, right) => byDateThenId("occurredAt", right, left))
          .slice(0, limit)
      );
    },

    async pageTaskEvents(taskId, pagination, sort = "asc") {
      const events = await implementation.listTaskEvents(taskId);
      return paginate(sort === "desc" ? events.reverse() : events, pagination);
    },

    async listKpiTaskEventsForPeriod(
      taskId,
      actorId,
      periodStartAt,
      periodEndAt
    ) {
      return clone(
        state.taskEvents
          .filter((event) =>
            matchesKpiEvent(
              event,
              taskId,
              actorId,
              periodStartAt,
              periodEndAt
            )
          )
          .sort((left, right) => byDateThenId("occurredAt", left, right))
      );
    },

    async pageKpiTaskEventsForPeriod(
      taskId,
      actorId,
      periodStartAt,
      periodEndAt,
      pagination
    ) {
      const events = await implementation.listKpiTaskEventsForPeriod(
        taskId,
        actorId,
        periodStartAt,
        periodEndAt
      );
      return paginate(events, pagination);
    },

    async listKpiTaskEventsForTasks(
      taskOwners,
      periodStartAt,
      periodEndAt,
      limit
    ) {
      const ownerByTaskId = new Map(taskOwners.map((task) => [task.id, task.ownerId]));
      const events = state.taskEvents
          .filter((event) =>
            ownerByTaskId.get(event.taskId) === event.actorId &&
            matchesKpiEvent(event, event.taskId, event.actorId, periodStartAt, periodEndAt)
          )
          .sort((left, right) => byDateThenId("occurredAt", left, right));
      return clone(limit === undefined ? events : events.slice(0, limit));
    },

    async createDesignVersion(input) {
      const id = input.id ?? nextId("design-version");
      ensureUniqueId(state.designVersions, id, "Design version");
      if (
        state.designVersions.some(
          (version) =>
            version.projectId === input.projectId &&
            version.floorId === input.floorId &&
            version.stageId === input.stageId &&
            version.taskId === input.taskId &&
            version.versionNumber === input.versionNumber
        )
      ) {
        throw new RepositoryConflictError(
          "Design version target and version number already exist."
        );
      }
      const createdAt = input.createdAt ?? nextIso();
      const record: DesignVersionRecord = {
        ...clone(input),
        id,
        createdAt,
        updatedAt: input.updatedAt ?? createdAt
      };
      state.designVersions.push(record);
      return clone(record);
    },

    async createNextDesignVersion(input) {
      const versionNumber =
        Math.max(
          0,
          ...state.designVersions
            .filter(
              (version) =>
                version.projectId === input.projectId &&
                version.floorId === input.floorId &&
                version.stageId === input.stageId &&
                version.taskId === input.taskId
            )
            .map((version) => version.versionNumber)
        ) + 1;
      return implementation.createDesignVersion({
        ...input,
        versionNumber
      });
    },

    async findDesignVersionById(id) {
      return copyOrNull(state.designVersions.find((version) => version.id === id));
    },

    async listDesignVersions(projectId, limit) {
      const versions = state.designVersions
          .filter((version) => version.projectId === projectId)
          .sort(
            (left, right) =>
              left.floorId.localeCompare(right.floorId) ||
              left.stageId.localeCompare(right.stageId) ||
              left.versionNumber - right.versionNumber ||
              left.id.localeCompare(right.id)
          );
      return clone(limit === undefined ? versions : versions.slice(0, limit));
    },

    async listDesignVersionsForTaskIds(taskIds, limit) {
      const ids = new Set(taskIds);
      const versions = state.designVersions
          .filter((version) => version.taskId !== null && ids.has(version.taskId))
          .sort((left, right) => left.taskId!.localeCompare(right.taskId!) || left.versionNumber - right.versionNumber || left.id.localeCompare(right.id));
      return clone(limit === undefined ? versions : versions.slice(0, limit));
    },

    async listLatestClientVisibleDesignVersions(projectIds) {
      const latest = new Map<string, DesignVersionRecord>();
      for (const version of state.designVersions) {
        if (!projectIds.includes(version.projectId) || version.approvalStatus !== "approved" || !version.clientVisible) continue;
        const current = latest.get(version.projectId);
        if (!current || compareLatestClientVisibleVersion(version, current) > 0) latest.set(version.projectId, version);
      }
      return clone([...latest.values()].sort((left, right) => left.projectId.localeCompare(right.projectId)));
    },

    async pageDesignVersions(filters, pagination) {
      const versions = (await implementation.listDesignVersions(filters.projectId))
        .filter(
          (version) =>
            (filters.approvalStatus === undefined ||
              version.approvalStatus === filters.approvalStatus) &&
            (filters.clientVisible === undefined ||
              version.clientVisible === filters.clientVisible)
        )
        .sort((left, right) => byDateThenId("uploadedAt", left, right));
      return paginate(versions, pagination);
    },

    async updateDesignVersion(id, change) {
      const index = state.designVersions.findIndex((version) => version.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Design version ${id} was not found.`);
      }
      const updated: DesignVersionRecord = {
        ...state.designVersions[index]!,
        ...clone(change),
        updatedAt: nextIso()
      };
      state.designVersions[index] = updated;
      return clone(updated);
    },

    async enqueueExtractionJob(input) {
      ensureUniqueId(state.extractionJobs, input.id, "Design extraction job");
      if (
        state.extractionJobs.some(
          (job) => job.designVersionId === input.designVersionId
        )
      ) {
        throw new RepositoryConflictError(
          "Design version already has an extraction job."
        );
      }
      const createdAt = input.createdAt ?? input.queuedAt;
      const job: DesignExtractionJobRecord = {
        ...clone(input),
        nextAttemptAt:
          input.nextAttemptAt === null || input.nextAttemptAt === undefined
            ? (input.status === "queued" ? input.queuedAt : null)
            : input.nextAttemptAt,
        claimGeneration:
          Number.isSafeInteger(input.claimGeneration) && input.claimGeneration >= 0
            ? input.claimGeneration
            : 0,
        claimId: input.claimId ?? null,
        workerResultId: input.workerResultId ?? null,
        createdAt,
        updatedAt: input.updatedAt ?? createdAt
      };
      state.extractionJobs.push(job);
      return clone(job);
    },

    async claimExtractionJob(now, leaseExpiresAt) {
      const nowTime = new Date(now).getTime();
      const index = state.extractionJobs
        .map((job, candidateIndex) => ({ job, candidateIndex }))
        .filter(
          ({ job }) =>
            job.status === "queued" ||
            (job.status === "processing" &&
              job.leaseExpiresAt !== null &&
              new Date(job.leaseExpiresAt).getTime() <= nowTime)
        )
        .sort(
          (left, right) =>
            new Date(left.job.queuedAt).getTime() -
              new Date(right.job.queuedAt).getTime() ||
            left.job.id.localeCompare(right.job.id)
        )[0]?.candidateIndex;
      if (index === undefined) return null;

      const job = state.extractionJobs[index]!;
      const claimed: DesignExtractionJobRecord = {
        ...job,
        status: "processing",
        attemptCount: job.attemptCount + 1,
        startedAt: now,
        leaseExpiresAt,
        claimId: nextId("extraction-claim"),
        failureCode: null,
        failureMessage: null,
        updatedAt: now
      };
      state.extractionJobs[index] = claimed;
      return clone(claimed);
    },

    async findOldestClaimableExtractionJob(now) {
      const nowTime = new Date(now).getTime();
      return copyOrNull(
        state.extractionJobs
          .filter(
            (job) =>
              job.status === "queued" ||
              (job.status === "processing" &&
                job.leaseExpiresAt !== null &&
                new Date(job.leaseExpiresAt).getTime() <= nowTime)
          )
          .sort(
            (left, right) =>
              new Date(left.queuedAt).getTime() -
                new Date(right.queuedAt).getTime() ||
              left.id.localeCompare(right.id)
          )[0]
      );
    },

    async claimExtractionJobById(id, now, leaseExpiresAt) {
      const nowTime = new Date(now).getTime();
      const index = state.extractionJobs.findIndex(
        (job) =>
          job.id === id &&
          (job.status === "queued" ||
            (job.status === "processing" &&
              job.leaseExpiresAt !== null &&
              new Date(job.leaseExpiresAt).getTime() <= nowTime))
      );
      if (index < 0) return null;
      const job = state.extractionJobs[index]!;
      const claimed: DesignExtractionJobRecord = {
        ...job,
        status: "processing",
        attemptCount: job.attemptCount + 1,
        startedAt: now,
        leaseExpiresAt,
        claimId: nextId("extraction-claim"),
        failureCode: null,
        failureMessage: null,
        updatedAt: now
      };
      state.extractionJobs[index] = claimed;
      return clone(claimed);
    },

    async renewExtractionJobLease(id, claimId, now, leaseExpiresAt) {
      const index = state.extractionJobs.findIndex((job) => job.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
      }
      ensureCurrentExtractionClaim(state.extractionJobs[index]!, claimId, now);
      const renewed = {
        ...state.extractionJobs[index]!,
        leaseExpiresAt,
        updatedAt: now
      };
      state.extractionJobs[index] = renewed;
      return clone(renewed);
    },

    async completeExtractionJob(id, claimId, completedAt) {
      const index = state.extractionJobs.findIndex((job) => job.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
      }
      ensureCurrentExtractionClaim(state.extractionJobs[index]!, claimId, completedAt);
      const completed: DesignExtractionJobRecord = {
        ...state.extractionJobs[index]!,
        status: "designer_review",
        completedAt,
        leaseExpiresAt: null,
        claimId: null,
        failureCode: null,
        failureMessage: null,
        updatedAt: completedAt
      };
      state.extractionJobs[index] = completed;
      return clone(completed);
    },

    async failExtractionJob(id, claimId, failureCode, failureMessage, completedAt) {
      const index = state.extractionJobs.findIndex((job) => job.id === id);
      if (index < 0) {
        throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
      }
      ensureCurrentExtractionClaim(state.extractionJobs[index]!, claimId, completedAt);
      const failed: DesignExtractionJobRecord = {
        ...state.extractionJobs[index]!,
        status: "processing_failed",
        completedAt,
        leaseExpiresAt: null,
        claimId: null,
        failureCode,
        failureMessage,
        updatedAt: completedAt
      };
      state.extractionJobs[index] = failed;
      return clone(failed);
    },

    async findExtractionJobById(id) {
      return copyOrNull(state.extractionJobs.find((job) => job.id === id));
    },

    async findExtractionJobByVersionId(designVersionId) {
      return copyOrNull(
        state.extractionJobs.find((job) => job.designVersionId === designVersionId)
      );
    },

    async listSourcePages(designVersionId) {
      return clone(
        state.sourcePages
          .filter((page) => page.designVersionId === designVersionId)
          .sort((left, right) => left.pageNumber - right.pageNumber || left.id.localeCompare(right.id))
      );
    },

    async findSourcePageById(id) {
      return copyOrNull(state.sourcePages.find((page) => page.id === id));
    },

    async replaceExtractionDraft(input) {
      const jobIndex = state.extractionJobs.findIndex(
        (job) => job.id === input.jobId
      );
      if (jobIndex < 0) {
        throw new RepositoryNotFoundError(`Design extraction job ${input.jobId} was not found.`);
      }
      const job = state.extractionJobs[jobIndex]!;
      if (job.designVersionId !== input.designVersionId) {
        throw new RepositoryConflictError("Extraction job does not match the draft version.");
      }
      if (job.workerResultId === input.workerResultId) return;
      ensureCurrentExtractionClaim(job, input.claimId, input.processedAt);
      validateExtractionDraft(input);
      const existingSections = state.designSections.filter(
        (section) => section.designVersionId === input.designVersionId
      );
      const sectionIds = new Set(existingSections.map((section) => section.id));
      if (
        state.designSectionRevisions.some(
          (revision) =>
            sectionIds.has(revision.sectionId) && revision.reviewStatus !== "draft"
        )
      ) {
        throw new RepositoryConflictError(
          "Reviewed section revisions cannot be replaced by extraction output."
        );
      }
      state.sourcePages = state.sourcePages.filter(
        (page) => page.designVersionId !== input.designVersionId
      );
      state.designSections = state.designSections.filter(
        (section) => section.designVersionId !== input.designVersionId
      );
      state.designSectionRevisions = state.designSectionRevisions.filter(
        (revision) => !sectionIds.has(revision.sectionId)
      );

      for (const page of input.sourcePages) {
        ensureUniqueId(state.sourcePages, page.id, "Design source page");
        state.sourcePages.push(clone(page));
      }
      for (const { section, revision } of input.sections) {
        ensureUniqueId(state.designSections, section.id, "Design section");
        ensureUniqueId(state.designSectionRevisions, revision.id, "Design section revision");
        state.designSections.push(clone(section));
        state.designSectionRevisions.push(clone(revision));
      }
      if (jobIndex >= 0) {
        state.extractionJobs[jobIndex] = {
          ...state.extractionJobs[jobIndex]!,
          workerResultId: input.workerResultId,
          updatedAt: input.processedAt
        };
      }
    },

    async listDesignSections(designVersionId) {
      return clone(
        state.designSections
          .filter((section) => section.designVersionId === designVersionId)
          .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
      );
    },

    async findDesignSectionById(id) {
      return copyOrNull(state.designSections.find((section) => section.id === id));
    },

    async listSectionRevisions(sectionId) {
      return clone(
        state.designSectionRevisions
          .filter((revision) => revision.sectionId === sectionId)
          .sort((left, right) => left.revisionNumber - right.revisionNumber)
      );
    },

    async findSectionRevisionById(id) {
      return copyOrNull(state.designSectionRevisions.find((revision) => revision.id === id));
    },

    async createManualSection(input) {
      ensureUniqueId(state.designSections, input.id, "Design section");
      const section: DesignSectionRecord = { ...clone(input), source: "manual" };
      state.designSections.push(section);
      return clone(section);
    },

    async updateDraftSection(id, change, expected) {
      const index = state.designSections.findIndex((section) => section.id === id);
      if (index < 0) throw new RepositoryNotFoundError(`Design section ${id} was not found.`);
      const latestRevision = state.designSectionRevisions
        .filter((revision) => revision.sectionId === id)
        .sort((left, right) => right.revisionNumber - left.revisionNumber)[0];
      const statuses = expected?.statuses ?? ["draft"];
      if (
        !latestRevision ||
        !statuses.includes(latestRevision.reviewStatus) ||
        (expected && latestRevision.revisionNumber !== expected.revisionNumber) ||
        (expected?.active !== undefined &&
          state.designSections[index]!.active !== expected.active)
      ) {
        throw new RepositoryConflictError("Only sections with a draft latest revision can be edited.");
      }
      const updated: DesignSectionRecord = {
        ...state.designSections[index]!,
        ...clone(change),
        updatedAt: nextIso()
      };
      state.designSections[index] = updated;
      return clone(updated);
    },

    async createSectionRevision(input) {
      ensureUniqueId(state.designSectionRevisions, input.id, "Design section revision");
      if (!state.designSections.some((section) => section.id === input.sectionId)) {
        throw new RepositoryNotFoundError(`Design section ${input.sectionId} was not found.`);
      }
      if (
        state.designSectionRevisions.some(
          (revision) =>
            revision.sectionId === input.sectionId &&
            revision.revisionNumber === input.revisionNumber
        )
      ) {
        throw new RepositoryConflictError("Design section revision number already exists.");
      }
      state.designSectionRevisions.push(clone(input));
      return clone(input);
    },

    async retryExtractionJob(id, queuedAt) {
      const index = state.extractionJobs.findIndex((job) => job.id === id);
      if (index < 0) throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
      if (state.extractionJobs[index]!.status !== "processing_failed") {
        throw new RepositoryConflictError("Only failed extraction jobs can be retried.");
      }
      const updated = {
        ...state.extractionJobs[index]!,
        status: "queued" as const,
        queuedAt,
        startedAt: null,
        completedAt: null,
        leaseExpiresAt: null,
        failureCode: null,
        failureMessage: null,
        claimId: null,
        updatedAt: queuedAt
      };
      state.extractionJobs[index] = updated;
      return clone(updated);
    },

    async recoverFailedExtractionJob(id, recoveredAt) {
      const index = state.extractionJobs.findIndex((job) => job.id === id);
      if (index < 0) throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
      if (state.extractionJobs[index]!.status !== "processing_failed") {
        throw new RepositoryConflictError("Only failed extraction jobs can use manual recovery.");
      }
      const updated = {
        ...state.extractionJobs[index]!,
        status: "designer_review" as const,
        completedAt: recoveredAt,
        failureCode: null,
        failureMessage: null,
        updatedAt: recoveredAt
      };
      state.extractionJobs[index] = updated;
      return clone(updated);
    },

    async submitDesignSectionDrafts(designVersionId, submittedAt) {
      const activeIds = new Set(
        state.designSections
          .filter((section) => section.designVersionId === designVersionId && section.active)
          .map((section) => section.id)
      );
      if (activeIds.size === 0) {
        throw new RepositoryConflictError("At least one active section is required.");
      }
      let count = 0;
      for (const sectionId of activeIds) {
        const latest = state.designSectionRevisions
          .filter((revision) => revision.sectionId === sectionId)
          .sort((left, right) => right.revisionNumber - left.revisionNumber)[0];
        if (!latest || latest.reviewStatus === "rejected") {
          throw new RepositoryConflictError("Every active section must have an eligible draft.");
        }
        if (latest.reviewStatus === "approved" || latest.reviewStatus === "submitted") continue;
        const index = state.designSectionRevisions.findIndex((item) => item.id === latest.id);
        state.designSectionRevisions[index] = {
          ...latest,
          reviewStatus: "submitted",
          submittedAt
        };
        count += 1;
      }
      if (count === 0) {
        throw new RepositoryConflictError("At least one draft section is required.");
      }
      const jobIndex = state.extractionJobs.findIndex((job) => job.designVersionId === designVersionId);
      if (jobIndex < 0) throw new RepositoryNotFoundError("Design extraction job was not found.");
      state.extractionJobs[jobIndex] = {
        ...state.extractionJobs[jobIndex]!,
        status: "submitted",
        updatedAt: submittedAt
      };
      return count;
    },

    async decideSubmittedSectionRevision(
      revisionId,
      expectedRevisionNumber,
      decision,
      reviewerId,
      comment,
      reviewedAt
    ) {
      const revisionIndex = state.designSectionRevisions.findIndex(
        (revision) => revision.id === revisionId
      );
      if (revisionIndex < 0) {
        throw new RepositoryNotFoundError("Design section revision was not found.");
      }
      const current = state.designSectionRevisions[revisionIndex]!;
      if (
        current.revisionNumber !== expectedRevisionNumber ||
        current.reviewStatus !== "submitted"
      ) {
        throw new RepositoryConflictError("The submitted section revision changed.");
      }
      state.designSectionRevisions[revisionIndex] = {
        ...current,
        reviewStatus: decision,
        reviewerId,
        reviewedAt,
        rejectionComment: decision === "rejected" ? comment : null
      };
      const section = state.designSections.find((item) => item.id === current.sectionId);
      if (!section) {
        throw new RepositoryNotFoundError("Design section was not found.");
      }
      const activeSectionIds = new Set(
        state.designSections
          .filter((item) => item.designVersionId === section.designVersionId && item.active)
          .map((item) => item.id)
      );
      const latestReviewable = [...activeSectionIds].map((sectionId) =>
        state.designSectionRevisions
          .filter((item) => item.sectionId === sectionId && item.reviewStatus !== "draft")
          .sort((left, right) => right.revisionNumber - left.revisionNumber)[0]
      );
      if (latestReviewable.some((item) => !item)) {
        throw new RepositoryConflictError("Every active section must have a submitted revision.");
      }
      const approved = latestReviewable.filter((item) => item!.reviewStatus === "approved").length;
      const rejected = latestReviewable.filter((item) => item!.reviewStatus === "rejected").length;
      const awaitingReview = latestReviewable.length - approved - rejected;
      const extractionStatus = rejected > 0
        ? "changes_requested" as const
        : approved === latestReviewable.length
          ? "approved" as const
          : "submitted" as const;
      const jobIndex = state.extractionJobs.findIndex(
        (job) => job.designVersionId === section.designVersionId
      );
      if (jobIndex < 0) {
        throw new RepositoryNotFoundError("Design extraction job was not found.");
      }
      state.extractionJobs[jobIndex] = {
        ...state.extractionJobs[jobIndex]!,
        status: extractionStatus,
        updatedAt: reviewedAt
      };
      return {
        revision: clone(state.designSectionRevisions[revisionIndex]!),
        extractionStatus,
        progress: {
          approved,
          rejected,
          awaitingReview,
          total: latestReviewable.length
        }
      };
    },

    async createEvaluation(input) {
      const id = input.id ?? nextId("evaluation");
      ensureUniqueId(state.evaluations, id, "Evaluation");
      const record: EvaluationRecord = {
        ...clone(input),
        id,
        revisionOf: input.revisionOf ?? null,
        createdAt: input.createdAt ?? nextIso()
      };
      state.evaluations.push(record);
      return clone(record);
    },

    async listEvaluationsForSubject(subjectUserId) {
      return clone(
        state.evaluations
          .filter((evaluation) => evaluation.subjectUserId === subjectUserId)
          .sort((left, right) => byDateThenId("createdAt", right, left))
      );
    },

    async listEvaluationsForSubjectIds(subjectUserIds, limit) {
      const ids = new Set(subjectUserIds);
      const evaluations = state.evaluations
          .filter((evaluation) => ids.has(evaluation.subjectUserId))
          .sort((left, right) => byDateThenId("createdAt", right, left));
      return clone(limit === undefined ? evaluations : evaluations.slice(0, limit));
    },

    async pageEvaluationsForSubject(subjectUserId, pagination) {
      const evaluations = await implementation.listEvaluationsForSubject(
        subjectUserId
      );
      return paginate(evaluations, pagination);
    },

    async appendAuditEvent(input) {
      const id = input.id ?? nextId("audit-event");
      ensureUniqueId(state.auditEvents, id, "Audit event");
      const record: AuditEventRecord = {
        ...clone(input),
        id,
        reason: input.reason ?? null,
        createdAt: input.createdAt ?? nextIso()
      };
      state.auditEvents.push(record);
      return clone(record);
    },

    async listAuditEvents(filters) {
      return clone(
        state.auditEvents
          .filter((event) => matchesAuditFilters(event, filters))
          .sort((left, right) => filters.sort === "desc"
            ? byDateThenId("occurredAt", right, left)
            : byDateThenId("occurredAt", left, right))
      );
    },

    async pageAuditEvents(filters, pagination) {
      const events = await implementation.listAuditEvents(filters);
      return paginate(events, pagination);
    }
  };
  const repository = new Proxy(implementation, {
    get(target, property: keyof AppRepository, receiver) {
      const value = Reflect.get(target, property, receiver) as unknown;
      if (
        property === "runInTransaction" ||
        !mutationMethods.has(property) ||
        typeof value !== "function"
      ) {
        return typeof value === "function" ? value.bind(target) : value;
      }
      return async (...args: unknown[]) => {
        if (transactionContext.getStore()) {
          throw new Error(
            "Use the transaction repository for writes inside a memory transaction."
          );
        }
        const releaseWrite = await acquireWriteLock();
        try {
          return await value.apply(target, args);
        } finally {
          releaseWrite();
        }
      };
    }
  }) as AppRepository;
  snapshotReaders.set(repository, () => ({
    state: clone(state),
    counters: new Map(counters),
    timestamp
  }));
  return repository;
}

function normalizeNewMemoryInvitation(
  input: UserInvitationRecord
): UserInvitationRecord {
  const record: UserInvitationRecord = {
    ...(input.authority ? { authority: clone(input.authority) } : {}),
    ...(input.generationReceipt ? { generationReceipt: clone(input.generationReceipt) } : {}),
    id: input.id,
    name: invitationNameSchema.parse(input.name),
    email: invitationEmailSchema.parse(input.email),
    emailNormalized: normalizeInvitationEmail(input.email),
    role: input.role,
    ...(input.role === "vendor" ? { vendorId: input.vendorId } : {}),
    mobile: normalizeInvitationMobile(input.mobile),
    location: normalizeUserLocation(input.location),
    ...readUserLanguages(input),
    tokenHash: input.tokenHash,
    tokenGeneration: input.tokenGeneration,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
    status: input.status,
    invitedById: input.invitedById,
    tokenIssuedById: input.tokenIssuedById,
    tokenIssuerVersion: input.tokenIssuerVersion,
    acceptedUserId: input.acceptedUserId,
    acceptedAt: input.acceptedAt,
    revokedById: input.revokedById,
    revokedAt: input.revokedAt,
    supersededByInvitationId: input.supersededByInvitationId,
    supersededAt: input.supersededAt,
    deliveryStatus: input.deliveryStatus,
    deliveryAttemptedAt: input.deliveryAttemptedAt,
    sentAt: input.sentAt,
    deliveryFailureCode: input.deliveryFailureCode,
    version: 1,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt
  };
  assertUserInvitationState(record);
  return record;
}

function pendingInvitationForTransition(
  invitations: UserInvitationRecord[],
  id: string,
  expectedVersion: number
) {
  const index = invitations.findIndex((invitation) => invitation.id === id);
  if (index < 0) {
    throw new RepositoryNotFoundError(`User invitation ${id} was not found.`);
  }
  const current = invitations[index]!;
  if (current.status !== "pending" || current.version !== expectedVersion) {
    throw new RepositoryConflictError(
      `User invitation ${id} cannot transition at version ${expectedVersion}.`
    );
  }
  return { index, current };
}

function tokenHashesEqual(left: string, right: string): boolean {
  if (
    !USER_INVITATION_TOKEN_HASH_PATTERN.test(left) ||
    !USER_INVITATION_TOKEN_HASH_PATTERN.test(right)
  ) {
    return false;
  }
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function assertInvitationCanInsert(seed: SeedData, record: UserInvitationRecord) {
  assertUserInvitationState(record);
  if (
    record.status === "pending" &&
    seed.userInvitations.some(
      (invitation) =>
        invitation.status === "pending" &&
        invitation.emailNormalized === record.emailNormalized
    )
  ) {
    throw new RepositoryConflictError(
      "Pending user invitation already exists for this email."
    );
  }
  if (
    record.tokenHash !== null &&
    seed.userInvitations.some(
      (invitation) =>
        invitation.tokenHash !== null &&
        tokenHashesEqual(invitation.tokenHash, record.tokenHash!)
    )
  ) {
    throw new RepositoryConflictError("Invitation token hash already exists.");
  }
  if (
    record.acceptedUserId !== null &&
    seed.userInvitations.some(
      (invitation) => invitation.acceptedUserId === record.acceptedUserId
    )
  ) {
    throw new RepositoryConflictError("Accepted invitation user already exists.");
  }
}

function assertUserInvitationState(invitation: UserInvitationRecord) {
  const conflict = (message: string): never => {
    throw new RepositoryConflictError(
      `User invitation ${invitation.id} ${message}`
    );
  };
  if (!invitation.id) conflict("requires an id.");
  const receipt = invitation.generationReceipt;
  if (receipt && (!invitation.authority || receipt.tokenGeneration !== invitation.tokenGeneration || !["vendor_work_order", "procurement_vendor"].includes(receipt.sourceKind) || !receipt.sourceIntentId || !receipt.commandId)) conflict("has an invalid generation receipt.");
  if (invitation.authority && (!["vendor_work_order", "procurement_vendor"].includes(invitation.authority.kind) || invitation.role !== "vendor" || invitation.authority.vendorId !== invitation.vendorId || invitation.authority.emailNormalized !== invitation.emailNormalized || !invitation.authority.sourceIntentId)) conflict("has invalid work-order authority.");
  try {
    if (invitation.name !== invitationNameSchema.parse(invitation.name)) {
      conflict("has a non-canonical name.");
    }
    if (invitation.email !== invitationEmailSchema.parse(invitation.email)) {
      conflict("has a non-canonical email.");
    }
    if (invitation.emailNormalized !== normalizeInvitationEmail(invitation.email)) {
      conflict("has a non-canonical normalized email.");
    }
    if (invitation.mobile !== normalizeInvitationMobile(invitation.mobile)) {
      conflict("has a non-canonical mobile.");
    }
  } catch (error) {
    if (error instanceof RepositoryConflictError) throw error;
    conflict("has invalid identity fields.");
  }
  if (!INVITABLE_ROLE_CODES.includes(invitation.role)) {
    conflict("has a non-invitable role.");
  }
  if (invitation.role === "vendor" ? typeof invitation.vendorId !== "string" || !VENDOR_ID_PATTERN.test(invitation.vendorId) : invitation.vendorId != null) {
    conflict("has invalid vendor identity.");
  }
  if (
    !Number.isInteger(invitation.tokenGeneration) ||
    invitation.tokenGeneration < 1 ||
    !Number.isInteger(invitation.tokenIssuerVersion) ||
    invitation.tokenIssuerVersion < 1 ||
    !Number.isInteger(invitation.version) ||
    invitation.version < 1
  ) {
    conflict("has invalid generation or version metadata.");
  }
  const issuedAt = Date.parse(invitation.issuedAt);
  const expiresAt = Date.parse(invitation.expiresAt);
  if (
    !Number.isFinite(issuedAt) ||
    !Number.isFinite(expiresAt) ||
    expiresAt - issuedAt !== USER_INVITATION_TTL_MS
  ) {
    conflict("must expire exactly 24 hours after issue.");
  }
  if (invitation.status === "pending") {
    if (
      invitation.tokenHash === null ||
      !USER_INVITATION_TOKEN_HASH_PATTERN.test(invitation.tokenHash)
    ) {
      conflict("requires a valid pending token hash.");
    }
    if (
      invitation.acceptedUserId !== null ||
      invitation.acceptedAt !== null ||
      invitation.revokedById !== null ||
      invitation.revokedAt !== null ||
      invitation.supersededByInvitationId !== null ||
      invitation.supersededAt !== null
    ) {
      conflict("has terminal metadata while pending.");
    }
  } else {
    if (invitation.tokenHash !== null) {
      conflict("must clear token material when terminal.");
    }
    const accepted =
      invitation.acceptedUserId !== null && invitation.acceptedAt !== null;
    const revoked = invitation.revokedById !== null && invitation.revokedAt !== null;
    const superseded =
      invitation.supersededByInvitationId !== null &&
      invitation.supersededAt !== null;
    if (
      (invitation.status === "accepted" &&
        (!accepted || revoked || superseded)) ||
      (invitation.status === "revoked" &&
        (!revoked || accepted || superseded)) ||
      (invitation.status === "superseded" &&
        (!superseded || accepted || revoked))
    ) {
      conflict("has invalid terminal metadata.");
    }
  }
  if (
    invitation.deliveryStatus === "queued" &&
    (invitation.deliveryAttemptedAt !== null ||
      invitation.sentAt !== null ||
      invitation.deliveryFailureCode !== null)
  ) {
    conflict("has telemetry while delivery is queued.");
  }
  if (
    invitation.deliveryStatus === "sent" &&
    (invitation.deliveryAttemptedAt === null ||
      invitation.sentAt === null ||
      invitation.deliveryFailureCode !== null)
  ) {
    conflict("has invalid sent delivery telemetry.");
  }
  if (
    invitation.deliveryStatus === "failed" &&
    (invitation.deliveryAttemptedAt === null ||
      invitation.sentAt !== null ||
      invitation.deliveryFailureCode === null ||
      !USER_INVITATION_DELIVERY_FAILURE_CODE_PATTERN.test(
        invitation.deliveryFailureCode
      ))
  ) {
    conflict("has invalid failed delivery telemetry.");
  }
}

function presentMemoryInvitation(
  invitation: UserInvitationRecord,
  seed: SeedData,
  now: string
): UserInvitationAdminRecord {
  const inviter = seed.users.find((user) => user.id === invitation.invitedById);
  if (!inviter) {
    throw new RepositoryConflictError(
      `User invitation ${invitation.id} has no inviter.`
    );
  }
  const issuer = seed.users.find(
    (user) => user.id === invitation.tokenIssuedById
  );
  const automatic = invitation.authority;
  const source = automatic ? (automatic.kind === "procurement_vendor" ? seed.procurementVendorInvitationSources : seed.vendorWorkInvitationSources)?.find(row => row.sourceIntentId === automatic.sourceIntentId) : null;
  const sourceIssuer = source ? seed.users.find(row => row.id === source.actorId) : null;
  const manualAuthority = automatic?.kind !== "procurement_vendor" || !!(source && "actorVersion" in source && sourceIssuer?.active && userAuthorizationVersion(sourceIssuer) === source.actorVersion && hasPermission(sourceIssuer.role, "procurement.vendor_access.manage") && hasPermission(sourceIssuer.role, "procurement.vendor_directory.read"));
  const issuerMatches = automatic
    ? manualAuthority && invitation.role === "vendor" && automatic.vendorId === invitation.vendorId && automatic.emailNormalized === invitation.emailNormalized && source?.vendorId === automatic.vendorId && invitationEmailSchema.safeParse(source.email).success && normalizeInvitationEmail(source.email) === automatic.emailNormalized && seed.vendorInvitationTargets?.find(row => row.id === automatic.vendorId)?.status === "active"
    : issuer?.active === true && !issuer.deletedAt && issuer.role === "super_admin" && userAuthorizationVersion(issuer) === invitation.tokenIssuerVersion;
  const tokenValidity = tokenValidityForInvitation({
    storedStatus: invitation.status,
    expiresAt: invitation.expiresAt,
    issuerMatches,
    now
  });
  const presentationStatus = presentationStatusForInvitation({
    storedStatus: invitation.status,
    expiresAt: invitation.expiresAt,
    deliveryStatus: invitation.deliveryStatus,
    now
  });
  const claimed = seed.users.some(
    (user) => user.emailNormalized === invitation.emailNormalized
  );
  const reserved = seed.projects.some(
    (project) =>
      project.clientId === null &&
      project.clientEmailNormalized === invitation.emailNormalized
  );
  const availableActions =
    invitation.status !== "pending"
      ? ([] as const)
      : claimed || reserved || (automatic && !issuerMatches)
        ? (["revoke"] as const)
        : (["resend", "revoke"] as const);
  return {
    id: invitation.id,
    name: invitation.name,
    email: invitation.email,
    role: invitation.role,
    ...(invitation.role === "vendor" ? { vendorId: invitation.vendorId } : {}),
    mobile: invitation.mobile,
    location: invitation.location ?? null,
    ...readUserLanguages(invitation),
    tokenValidity,
    presentationStatus,
    currentLinkAvailable:
      tokenValidity === "current" && !claimed && !reserved,
    availableActions,
    invitedBy: {
      id: inviter.id,
      name: inviter.name,
      email: inviter.email,
      role: inviter.role
    },
    issuedAt: invitation.issuedAt,
    expiresAt: invitation.expiresAt,
    deliveryStatus: invitation.deliveryStatus,
    deliveryAttemptedAt: invitation.deliveryAttemptedAt,
    sentAt: invitation.sentAt,
    version: invitation.version,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt
  };
}

function compareLatestClientVisibleVersion(left: DesignVersionRecord, right: DesignVersionRecord) {
  return new Date(left.approvedAt ?? 0).getTime() - new Date(right.approvedAt ?? 0).getTime()
    || new Date(left.uploadedAt).getTime() - new Date(right.uploadedAt).getTime()
    || left.id.localeCompare(right.id);
}

function ensureCurrentExtractionClaim(
  job: DesignExtractionJobRecord,
  claimId: string,
  now: string
) {
  if (
    job.status !== "processing" ||
    job.claimId !== claimId ||
    job.leaseExpiresAt === null ||
    new Date(job.leaseExpiresAt).getTime() <= new Date(now).getTime()
  ) {
    throw new RepositoryConflictError("Extraction job claim is no longer current.");
  }
}

function validateExtractionDraft(input: ExtractionDraftReplacement) {
  const pageIds = new Set<string>();
  const pageNumbers = new Set<number>();
  for (const page of input.sourcePages) {
    if (
      page.designVersionId !== input.designVersionId ||
      pageIds.has(page.id) ||
      pageNumbers.has(page.pageNumber)
    ) {
      throw new RepositoryConflictError("Extraction source pages are inconsistent.");
    }
    pageIds.add(page.id);
    pageNumbers.add(page.pageNumber);
  }
  const sectionIds = new Set<string>();
  const revisionIds = new Set<string>();
  for (const { section, revision } of input.sections) {
    if (
      section.designVersionId !== input.designVersionId ||
      section.source !== "ocr" ||
      !section.active ||
      !pageIds.has(section.sourcePageId) ||
      sectionIds.has(section.id) ||
      revisionIds.has(revision.id) ||
      revision.sectionId !== section.id ||
      revision.sourcePageId !== section.sourcePageId ||
      revision.revisionNumber !== 1 ||
      revision.reviewStatus !== "draft" ||
      revision.label !== section.label ||
      revision.submittedAt !== null ||
      revision.reviewerId !== null ||
      revision.reviewedAt !== null ||
      revision.rejectionComment !== null
    ) {
      throw new RepositoryConflictError("Extraction section proposal is inconsistent.");
    }
    sectionIds.add(section.id);
    revisionIds.add(revision.id);
  }
}

function copyOrNull<T>(value: T | undefined): T | null {
  return value === undefined ? null : clone(value);
}

const PROJECT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function normalizeNewAccessRequest(
  input: NewAccessRequest,
  id: string
): AccessRequestRecord {
  if (!PROJECT_ID_PATTERN.test(input.projectId)) {
    throw new RepositoryConflictError("Access request project ID is invalid.");
  }
  if (!REQUESTABLE_PROJECT_MODULES.includes(input.module)) {
    throw new RepositoryConflictError("Access request module is invalid.");
  }
  return {
    id,
    requesterId: input.requesterId,
    projectId: input.projectId,
    module: input.module,
    reason: normalizeBoundedReason(input.reason, "Access request reason"),
    status: "pending",
    reviewerId: null,
    decisionReason: null,
    decisionFingerprint: null,
    approvedGrantId: null,
    reviewedAt: null,
    version: 1,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt
  };
}

function normalizeNewProjectAccessGrant(
  input: NewProjectAccessGrant,
  id: string
): ProjectAccessGrantRecord {
  if (!PROJECT_ID_PATTERN.test(input.projectId)) {
    throw new RepositoryConflictError("Project access grant project ID is invalid.");
  }
  if (!PROJECT_MODULES.includes(input.module)) {
    throw new RepositoryConflictError("Project access grant module is invalid.");
  }
  if (
    (input.source === "access_request" && input.accessRequestId === null) ||
    (input.source !== "access_request" && input.accessRequestId !== null)
  ) {
    throw new RepositoryConflictError(
      "accessRequestId is required only for access_request grants."
    );
  }
  return {
    id,
    projectId: input.projectId,
    userId: input.userId,
    module: input.module,
    source: input.source,
    accessRequestId: input.accessRequestId,
    grantedById: input.grantedById,
    active: true,
    grantedAt: input.grantedAt,
    revokedAt: null,
    revokedById: null,
    revocationReason: null,
    version: 1,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt
  };
}

function normalizeBoundedReason(value: string, label: string): string {
  const normalized = value.trim();
  if (normalized.length < 1 || normalized.length > 1000) {
    throw new RepositoryConflictError(`${label} must contain 1 to 1000 characters.`);
  }
  return normalized;
}

function filteredAccessRequests(
  requests: AccessRequestRecord[],
  filters: { status?: AccessRequestRecord["status"]; module?: AccessRequestRecord["module"] }
) {
  return requests.filter(
    (request) =>
      (filters.status === undefined || request.status === filters.status) &&
      (filters.module === undefined || request.module === filters.module)
  );
}

function compareAccessRequestChronology(
  left: AccessRequestRecord,
  right: AccessRequestRecord
) {
  return byDateThenId("createdAt", right, left);
}

function assertAuthorizationUniqueness(seed: SeedData) {
  const admins = seed.users.filter(user => user.role === "super_admin" && user.active && !user.deletedAt);
  if (admins.length > SUPER_ADMIN_SEATS.length) throw new RepositoryConflictError("At most three Super Admin accounts can be active.");
  for (const admin of admins) {
    admin.superAdminSeat ??= SUPER_ADMIN_SEATS.find(seat => !admins.some(other => other.superAdminSeat === seat));
    if (!SUPER_ADMIN_SEATS.some(seat => seat === admin.superAdminSeat) || admins.some(other => other !== admin && other.superAdminSeat === admin.superAdminSeat)) {
      throw new RepositoryConflictError("Invalid Super Admin seat.");
    }
  }
  for (const user of seed.users) {
    if (user.role === "vendor" ? typeof user.vendorId !== "string" || !VENDOR_ID_PATTERN.test(user.vendorId) : user.vendorId != null) {
      throw new RepositoryConflictError(`User ${user.id} has invalid vendor membership.`);
    }
  }
  assertUserInvitationUniqueness(seed.userInvitations);
  assertPasswordResetUniqueness(seed.passwordResetRequests ?? []);
  const requestIds = new Set<string>();
  const pendingTuples = new Set<string>();
  for (const request of seed.accessRequests) {
    if (requestIds.has(request.id)) {
      throw new RepositoryConflictError(`Access request ${request.id} already exists.`);
    }
    requestIds.add(request.id);
    if (request.status !== "pending") continue;
    const tuple = JSON.stringify([
      request.requesterId,
      request.projectId,
      request.module
    ]);
    if (pendingTuples.has(tuple)) {
      throw new RepositoryConflictError("Pending access request already exists.");
    }
    pendingTuples.add(tuple);
  }
  const grantIds = new Set<string>();
  const activeTuples = new Set<string>();
  const accessRequestIds = new Set<string>();
  for (const grant of seed.projectAccessGrants) {
    if (grantIds.has(grant.id)) {
      throw new RepositoryConflictError(`Project access grant ${grant.id} already exists.`);
    }
    grantIds.add(grant.id);
    if (grant.accessRequestId !== null) {
      if (accessRequestIds.has(grant.accessRequestId)) {
        throw new RepositoryConflictError("Access request grant already exists.");
      }
      accessRequestIds.add(grant.accessRequestId);
    }
    if (!grant.active) continue;
    const tuple = JSON.stringify([grant.userId, grant.projectId, grant.module]);
    if (activeTuples.has(tuple)) {
      throw new RepositoryConflictError("Active project access grant already exists.");
    }
    activeTuples.add(tuple);
  }
}

function assertPasswordResetUniqueness(
  resets: PasswordResetRequestRecord[]
) {
  const ids = new Set<string>();
  const pendingUsers = new Set<string>();
  const tokenHashes: string[] = [];
  for (const reset of resets) {
    assertPasswordResetState(reset);
    if (ids.has(reset.id)) {
      throw new RepositoryConflictError(`Password reset ${reset.id} already exists.`);
    }
    ids.add(reset.id);
    if (reset.status === "pending") {
      if (
        reset.tokenHash === null ||
        !PASSWORD_RESET_TOKEN_HASH_PATTERN.test(reset.tokenHash) ||
        pendingUsers.has(reset.userId)
      ) {
        throw new RepositoryConflictError(
          `Pending password reset already exists for User ${reset.userId}.`
        );
      }
      pendingUsers.add(reset.userId);
    } else if (reset.tokenHash !== null) {
      throw new RepositoryConflictError("Terminal password reset retained a token.");
    }
    if (reset.tokenHash !== null) {
      if (tokenHashes.some((hash) => tokenHashesEqual(hash, reset.tokenHash!))) {
        throw new RepositoryConflictError("Password reset token digest already exists.");
      }
      tokenHashes.push(reset.tokenHash);
    }
  }
}

function assertPasswordResetState(reset: PasswordResetRequestRecord) {
  if (
    !(["pending", "superseded", "completed"] as const).includes(reset.status) ||
    !(["queued", "sent", "failed"] as const).includes(reset.deliveryStatus) ||
    !Number.isSafeInteger(reset.userVersion) ||
    reset.userVersion < 1 ||
    !Number.isSafeInteger(reset.sessionVersion) ||
    reset.sessionVersion < 1 ||
    !Number.isSafeInteger(reset.tokenGeneration) ||
    reset.tokenGeneration < 1 ||
    !Number.isSafeInteger(reset.version) ||
    reset.version < 1 ||
    Date.parse(reset.expiresAt) - Date.parse(reset.issuedAt) !==
      PASSWORD_RESET_TTL_MS
  ) {
    throw new RepositoryConflictError("Password reset version or expiry is invalid.");
  }
  if (
    reset.status === "pending"
      ? reset.tokenHash === null ||
        !PASSWORD_RESET_TOKEN_HASH_PATTERN.test(reset.tokenHash) ||
        reset.supersededByResetId !== null ||
        reset.supersededAt !== null ||
        reset.completedAt !== null
      : reset.status === "superseded"
        ? reset.tokenHash !== null ||
          !reset.supersededByResetId ||
          reset.supersededAt === null ||
          reset.completedAt !== null
        : reset.tokenHash !== null ||
          reset.supersededByResetId !== null ||
          reset.supersededAt !== null ||
          reset.completedAt === null
  ) {
    throw new RepositoryConflictError("Password reset state is invalid.");
  }
  if (
    reset.deliveryStatus === "queued"
      ? reset.deliveryAttemptedAt !== null ||
        reset.sentAt !== null ||
        reset.deliveryFailureCode !== null
      : reset.deliveryStatus === "sent"
        ? reset.deliveryAttemptedAt === null ||
          reset.sentAt === null ||
          reset.deliveryFailureCode !== null
        : reset.deliveryAttemptedAt === null ||
          reset.sentAt !== null ||
          reset.deliveryFailureCode === null ||
          !PASSWORD_RESET_DELIVERY_FAILURE_CODE_PATTERN.test(
            reset.deliveryFailureCode
          )
  ) {
    throw new RepositoryConflictError("Password reset delivery state is invalid.");
  }
}

function assertUserInvitationUniqueness(
  invitations: UserInvitationRecord[]
) {
  const ids = new Set<string>();
  const pendingEmails = new Set<string>();
  const tokenHashes: string[] = [];
  const acceptedUserIds = new Set<string>();
  for (const invitation of invitations) {
    assertUserInvitationState(invitation);
    if (ids.has(invitation.id)) {
      throw new RepositoryConflictError(
        `User invitation ${invitation.id} already exists.`
      );
    }
    ids.add(invitation.id);
    if (invitation.status === "pending") {
      if (pendingEmails.has(invitation.emailNormalized)) {
        throw new RepositoryConflictError(
          "Pending user invitation already exists for this email."
        );
      }
      pendingEmails.add(invitation.emailNormalized);
    }
    if (invitation.tokenHash !== null) {
      if (tokenHashes.some((hash) => tokenHashesEqual(hash, invitation.tokenHash!))) {
        throw new RepositoryConflictError("Invitation token hash already exists.");
      }
      tokenHashes.push(invitation.tokenHash);
    }
    if (invitation.acceptedUserId !== null) {
      if (acceptedUserIds.has(invitation.acceptedUserId)) {
        throw new RepositoryConflictError(
          "Accepted invitation user already exists."
        );
      }
      acceptedUserIds.add(invitation.acceptedUserId);
    }
  }
}

function matchesTaskFilters(task: TaskRecord, filters: TaskFilters) {
  return (
    (filters.projectId === undefined || task.projectId === filters.projectId) &&
    (filters.floorId === undefined || task.floorId === filters.floorId) &&
    (filters.stageId === undefined || task.stageId === filters.stageId) &&
    (filters.ownerId === undefined || task.ownerId === filters.ownerId)
  );
}

function compareTasks(left: TaskRecord, right: TaskRecord) {
  return (
    left.projectId.localeCompare(right.projectId) ||
    left.floorId.localeCompare(right.floorId) ||
    left.stageId.localeCompare(right.stageId) ||
    byOrderThenId(left, right)
  );
}

function matchesAuditFilters(event: AuditEventRecord, filters: AuditFilters) {
  const hasVisibilityScope =
    filters.visibleActorIds !== undefined ||
    filters.visibleTaskIds !== undefined;
  const isVisible =
    !hasVisibilityScope ||
    filters.visibleActorIds?.includes(event.actorId) === true ||
    (event.entityType === "task" &&
      filters.visibleTaskIds?.includes(event.entityId) === true);
  return (
    isVisible &&
    (filters.actorId === undefined || event.actorId === filters.actorId) &&
    (filters.entityType === undefined || event.entityType === filters.entityType) &&
    (filters.entityId === undefined || event.entityId === filters.entityId)
    && (filters.entityIds === undefined || filters.entityIds.includes(event.entityId))
  );
}

function overlapsPeriod(
  task: TaskRecord,
  periodStartAt: string,
  periodEndAt: string
) {
  const periodStart = new Date(periodStartAt).getTime();
  const periodEnd = new Date(periodEndAt).getTime();
  const taskStart = new Date(task.plannedStartAt).getTime();
  const taskEnd = new Date(task.currentDeadlineAt).getTime();
  const completedAt = task.completedAt
    ? new Date(task.completedAt).getTime()
    : undefined;
  return (
    (taskStart <= periodEnd && taskEnd >= periodStart) ||
    (completedAt !== undefined &&
      completedAt >= periodStart &&
      completedAt <= periodEnd)
  );
}

function matchesKpiEvent(
  event: TaskEventRecord,
  taskId: string,
  actorId: string,
  periodStartAt: string,
  periodEndAt: string
) {
  return (
    event.taskId === taskId &&
    event.actorId === actorId &&
    event.type !== "deadline_revised" &&
    new Date(event.occurredAt).getTime() >=
      new Date(periodStartAt).getTime() &&
    new Date(event.occurredAt).getTime() <= new Date(periodEndAt).getTime()
  );
}

function paginate<T>(
  items: T[],
  pagination: { limit: number; offset: number }
) {
  return {
    items: clone(
      items.slice(pagination.offset, pagination.offset + pagination.limit)
    ),
    total: items.length
  };
}

function latestTimestamp(seed: SeedData): number {
  const timestamps = [
    ...seed.users.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.userInvitations.flatMap((record) => [
      record.issuedAt,
      record.expiresAt,
      record.acceptedAt,
      record.revokedAt,
      record.supersededAt,
      record.deliveryAttemptedAt,
      record.sentAt,
      record.createdAt,
      record.updatedAt
    ]),
    ...(seed.passwordResetRequests ?? []).flatMap((record) => [
      record.issuedAt,
      record.expiresAt,
      record.supersededAt,
      record.completedAt,
      record.deliveryAttemptedAt,
      record.sentAt,
      record.createdAt,
      record.updatedAt
    ]),
    ...seed.projects.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.floors.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.stages.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.tasks.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.taskEvents.map((record) => record.createdAt),
    ...seed.designVersions.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.extractionJobs.flatMap((record) => [
      record.queuedAt,
      record.startedAt,
      record.completedAt,
      record.leaseExpiresAt,
      record.createdAt,
      record.updatedAt
    ]),
    ...seed.sourcePages.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.designSections.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.designSectionRevisions.map((record) => record.createdAt),
    ...seed.evaluations.map((record) => record.createdAt),
    ...seed.auditEvents.map((record) => record.createdAt),
    ...seed.accessRequests.flatMap((record) => [record.createdAt, record.updatedAt]),
    ...seed.projectAccessGrants.flatMap((record) => [record.createdAt, record.updatedAt])
  ]
    .filter((value): value is string => value !== null && value !== undefined)
    .map((value) => new Date(value).getTime());

  return Math.max(0, ...timestamps);
}

function memoryManagerOwnsProject(state: SeedData, project: ProjectRecord, userId: string): boolean {
  const ownership = projectManagerAssignmentFromProjection(project, state.projectWorkflowAssignments ?? [], memoryAdminEstimateSummaries(state), state.users);
  return ownership.state === "assigned" && ownership.ownerId === userId;
}

/** Lead list order: by last update, or by health with a stable tie-break. */
function leadOrder(sort: "health" | "updated" | undefined) {
  return (left: LeadRecord, right: LeadRecord): number => {
    if (sort === "health") {
      const rank = leadHealthOrderRank(left) - leadHealthOrderRank(right);
      if (rank !== 0) return rank;
      const score = (left.health?.score ?? 0) - (right.health?.score ?? 0);
      if (score !== 0) return score;
    }
    return byDateThenId("updatedAt", right, left);
  };
}
