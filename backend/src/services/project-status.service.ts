import { projectNumbersForProjectIds } from "../domain/project-number.js";
import type { AssistantReadScope } from "../contracts/project-chat-assistant.js";
import type { ChatActor } from "../contracts/project-chat.js";
import type { ProjectStatusSummary } from "../contracts/project-status.js";
import type { UserResponsibilityProject, UserResponsibilityReader } from "../contracts/user-responsibilities.js";
import type { ProjectCompletionSummary } from "../domain/project-completion.js";
import { deriveProjectStatus, type ProjectStatusInput } from "../domain/project-status.js";
import { secondaryMeasurementDesignerIds, secondaryMeasurementDesigners } from "../domain/measurement-ownership.js";
import { resolveChatMembership } from "../domain/project-chat-membership.js";
import { chatForbidden, chatNotFound } from "../domain/project-chat.js";
import { ApiError } from "../middleware/errors.js";
import { RepositoryConflictError, type AppRepository } from "../repositories/types.js";
import type { ChatEstimateSource, ChatSources, ChatTransaction, ProjectChatRepository } from "../repositories/project-chat.js";
import { readMongoProjectStatusExecutionEvidence, type ProjectStatusEstimateEvidence, type ProjectStatusExecutionEvidence } from "../repositories/project-status.js";
import { authenticatedChatUser } from "./project-chat-context.js";
import type { Clock } from "./workflow.js";
import { projectStatusWorkflowEvidence } from "./design-workflow-state.service.js";
import { readProjectCompletionSummary } from "./project-completion.service.js";
import type { ClientSession } from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { emptyDesignWorkflowState } from "../domain/design-workflow-state.js";
import { ESTIMATION_STATUSES, isCollaborativeEstimate, type EstimationApprovalReference } from "../domain/estimation-lifecycle.js";
import { hydrateDesignWorkflowState } from "./design-workflow-state.service.js";
import { projectDesignerHandoff, readDesignerHandoffSource } from "./designer-handoff.service.js";

export interface ProjectStatusService {
  get(actor: ChatActor, projectId: string): Promise<ProjectStatusSummary>;
  /** Administrative read bound to the target's enumerated responsibility page, never arbitrary project IDs. */
  readUserResponsibilities: UserResponsibilityReader;
  /** Internal scoped read; never accepts a service identity as a human actor. */
  getForClientScope(scope: AssistantReadScope, transaction?: ChatTransaction): Promise<ProjectStatusSummary>;
}

const validDate = (value: string | null) => Boolean(value && Number.isFinite(Date.parse(value)));
const positiveInteger = (value: number) => Number.isSafeInteger(value) && value > 0;

function commercialSource(sources: ChatSources, evidence: ProjectStatusEstimateEvidence): Pick<ProjectStatusInput, "estimate" | "commercial" | "quotationApproval"> {
  const projectId = sources.project.id;
  const conflict = (estimate: ChatEstimateSource | null = null): Pick<ProjectStatusInput, "estimate" | "commercial"> => ({ estimate,
    commercial: { state: "conflict", estimateId: estimate?.id ?? null, estimateVersion: estimate?.version ?? null } });
  if (evidence.projectId !== projectId) return conflict();
  const leadById = new Map(sources.leads.map(lead => [lead.id, lead]));
  const candidates = sources.estimates.filter(estimate => estimate.projectId === projectId || leadById.get(estimate.leadId)?.projectId === projectId);
  if (candidates.some(estimate => {
    const lead = leadById.get(estimate.leadId);
    return !lead || estimate.projectId && estimate.projectId !== projectId || lead.projectId && lead.projectId !== projectId;
  })) return conflict();
  const approved = candidates.filter(estimate => estimate.status === "client_approved");
  const estimate = approved.length === 1 ? approved[0]! : approved.length === 0 && candidates.length === 1 ? candidates[0]! : null;
  if (!estimate) {
    if (candidates.length || evidence.estimates.length || evidence.rounds.length || evidence.financeSource) return conflict();
    return { estimate: null, commercial: { state: "none", estimateId: null, estimateVersion: null } };
  }
  if (!positiveInteger(estimate.version) || new Set(candidates.map(row => row.id)).size !== candidates.length ||
      evidence.estimates.length !== candidates.length || evidence.estimates.some(row => {
        const projected = candidates.find(candidate => candidate.id === row.id);
        return !projected || row.leadId !== projected.leadId || row.projectId !== projected.projectId || row.version !== projected.version || row.status !== projected.status;
      })) return conflict(estimate);
  if (evidence.rounds.some(round => {
    const owner = candidates.find(candidate => candidate.id === round.estimateId);
    return !owner || owner.leadId !== round.leadId || round.projectId && round.projectId !== projectId ||
      !positiveInteger(round.estimateVersion) || !positiveInteger(round.sendGeneration) || !validDate(round.createdAt);
  })) return conflict(estimate);
  const rounds = evidence.rounds.filter(round => round.estimateId === estimate.id).sort((a, b) => b.sendGeneration - a.sendGeneration);
  if (new Set(rounds.map(round => round.id)).size !== rounds.length || new Set(rounds.map(round => round.sendGeneration)).size !== rounds.length ||
      rounds.some(round => round.estimateVersion > estimate.version)) return conflict(estimate);
  const latest = rounds[0];
  const row = evidence.estimates.find(item => item.id === estimate.id)!;
  const commercial: ProjectStatusInput["commercial"] = { state: "none", estimateId: estimate.id, estimateVersion: estimate.version };
  if (sources.project.estimationWorkflowVersion === 3 || estimate.estimation?.workflowVersion === 3) {
    const lifecycle = estimate.estimation;
    if (sources.project.estimationWorkflowVersion !== 3 || lifecycle?.workflowVersion !== 3 ||
      !isDeepStrictEqual(lifecycle, row.estimation) || estimate.projectId !== projectId ||
      !positiveInteger(lifecycle.pricedRevision) || !positiveInteger(lifecycle.designScopeRevision) ||
      !ESTIMATION_STATUSES.includes(lifecycle.status) || lifecycle.phase !== (lifecycle.preApproval ? "post" : "pre")) return conflict(estimate);
    const approvedRound = (reference: EstimationApprovalReference) => rounds.find(round =>
      round.id === reference.reviewRoundId && round.projectId === projectId && round.estimateVersion === reference.estimateVersion &&
      positiveInteger(reference.estimateVersion) && round.estimateVersion < estimate.version && round.status === "approved" &&
      round.decision === "approve" && validDate(round.decidedAt) && round.decidedAt === reference.approvedAt && Boolean(round.decidedById) &&
      (round.decisionSource === "client_portal" && round.decidedById === sources.project.clientId || round.decisionSource === "admin_proof" && round.proofValid));
    const pre = lifecycle.preApproval ? approvedRound(lifecycle.preApproval) : null;
    const final = lifecycle.finalApproval ? approvedRound(lifecycle.finalApproval) : null;
    if (lifecycle.preApproval && (!pre || pre.phase !== "pre") || lifecycle.finalApproval && (!pre || !final ||
      final.phase !== "post" || final.estimateVersion <= pre.estimateVersion || final.requirementsVersion !== lifecycle.finalApproval.requirementsVersion ||
      final.designScopeRevision !== lifecycle.finalApproval.designScopeRevision)) return conflict(estimate);
    const pending = lifecycle.pendingReviewRoundId ? rounds.find(round => round.id === lifecycle.pendingReviewRoundId) : null;
    if (lifecycle.status === "sent_to_client" ? !pending || pending.id !== latest?.id || pending.status !== "pending" ||
      pending.phase !== lifecycle.phase || pending.estimateVersion !== estimate.version || pending.decision || pending.decidedAt ||
      pending.requirementsVersion !== lifecycle.requirementsVersion || pending.designScopeRevision !== lifecycle.designScopeRevision
      : Boolean(pending)) return conflict(estimate);
    if (pre ? estimate.status !== "client_approved" : estimate.status !== lifecycle.status || final || evidence.financeSource) return conflict(estimate);
    const quotationApproval = row.quotationApproval;
    if (!pre) {
      commercial.state = pending ? "pending" : "none";
      return { estimate, commercial, quotationApproval: quotationApproval ?? null };
    }
    if (!quotationApproval || quotationApproval.quotationApprovalState === "source_issue") return conflict(estimate);
    const current = quotationApproval.currentQuotationApproval;
    const historical = lifecycle.finalApproval ?? lifecycle.preApproval;
    const financeReference = current ?? historical;
    if (evidence.financeSource && (!financeReference || evidence.financeSource.estimateId !== estimate.id ||
      evidence.financeSource.estimateVersion !== financeReference.estimateVersion || evidence.financeSource.reviewRoundId !== financeReference.reviewRoundId)) return conflict(estimate);
    commercial.state = quotationApproval.currentQuotationApproved ? "approved" :
      quotationApproval.quotationApprovalState === "revision_pending_client" ? "pending" : "none";
    commercial.estimateVersion = current?.estimateVersion ?? estimate.version;
    return { estimate, commercial, quotationApproval };
  }
  if (sources.project.estimationWorkflowVersion === 2 || isCollaborativeEstimate(estimate)) {
    const lifecycle = estimate.estimation;
    if (sources.project.estimationWorkflowVersion !== 2 || !lifecycle || !isCollaborativeEstimate(estimate) ||
        !isDeepStrictEqual(lifecycle, row.estimation) || estimate.projectId !== projectId ||
        !ESTIMATION_STATUSES.includes(lifecycle.status) || !positiveInteger(lifecycle.designScopeRevision) ||
        !Number.isSafeInteger(lifecycle.requirementsVersion) || lifecycle.requirementsVersion < 0 ||
        lifecycle.phase !== (lifecycle.preApproval ? "post" : "pre")) return conflict(estimate);
    const approvedRound = (reference: EstimationApprovalReference) => rounds.find(round =>
      round.id === reference.reviewRoundId && round.projectId === projectId && round.estimateVersion === reference.estimateVersion &&
      positiveInteger(reference.estimateVersion) && round.estimateVersion < estimate.version &&
      round.status === "approved" && round.decision === "approve" && validDate(round.decidedAt) &&
      round.decidedAt === reference.approvedAt && Boolean(round.decidedById) && (
        round.decisionSource === "client_portal" && round.decidedById === sources.project.clientId ||
        round.decisionSource === "admin_proof" && round.proofValid));
    const pre = lifecycle.preApproval ? approvedRound(lifecycle.preApproval) : null;
    const final = lifecycle.finalApproval ? approvedRound(lifecycle.finalApproval) : null;
    if (lifecycle.preApproval && (!pre || pre.phase && pre.phase !== "pre") ||
        lifecycle.finalApproval && (!pre || !final || final.id === pre.id || final.phase !== "post" ||
          final.estimateVersion <= pre.estimateVersion || final.decidedAt !== row.clientDecisionAt ||
          final.designReviewRoundId !== lifecycle.finalApproval.designReviewRoundId ||
          final.designPlanVersion !== lifecycle.finalApproval.designPlanVersion || final.designPlanVersion !== estimate.designPlanVersion ||
          final.designScopeRevision !== lifecycle.designScopeRevision || final.designScopeRevision !== lifecycle.approvedDesignScopeRevision ||
          final.designScopeRevision !== lifecycle.finalApproval.designScopeRevision || final.requirementsVersion !== lifecycle.requirementsVersion ||
          final.requirementsVersion !== lifecycle.finalApproval.requirementsVersion || estimate.designPlanStatus !== "approved" ||
          lifecycle.editClosedAt !== lifecycle.finalApproval.approvedAt || lifecycle.status !== "client_approved") ||
        !lifecycle.finalApproval && lifecycle.editClosedAt ||
        rounds.some(round => round.status === "approved" && round.id !== pre?.id && round.id !== final?.id)) return conflict(estimate);
    const pending = lifecycle.pendingReviewRoundId ? rounds.find(round => round.id === lifecycle.pendingReviewRoundId) : null;
    if (lifecycle.status === "sent_to_client" ? !pending || pending.id !== latest?.id || pending.status !== "pending" ||
        pending.phase !== lifecycle.phase || pending.estimateVersion !== estimate.version ||
        pending.decision || pending.decidedAt || pending.decidedById || pending.decisionSource ||
        pending.requirementsVersion !== lifecycle.requirementsVersion || lifecycle.phase === "post" && (
          estimate.designPlanStatus !== "approved" || !positiveInteger(pending.designPlanVersion ?? 0) ||
          pending.designPlanVersion !== estimate.designPlanVersion || !pending.designReviewRoundId ||
          pending.designScopeRevision !== lifecycle.designScopeRevision || pending.designScopeRevision !== lifecycle.approvedDesignScopeRevision)
        : Boolean(pending || lifecycle.pendingReviewRoundId)) return conflict(estimate);
    if (pre ? estimate.status !== "client_approved" : estimate.status !== lifecycle.status || lifecycle.finalApproval || evidence.financeSource) return conflict(estimate);
    if (!final && lifecycle.status === "client_approved") return conflict(estimate);
    const reference = lifecycle.finalApproval ?? lifecycle.preApproval;
    if (reference && evidence.financeSource && (evidence.financeSource.estimateId !== estimate.id ||
      evidence.financeSource.estimateVersion !== reference.estimateVersion || evidence.financeSource.reviewRoundId !== reference.reviewRoundId)) return conflict(estimate);
    commercial.state = final ? "approved" : pre ? "pre_approved" : pending ? "pending" : "none";
    commercial.estimateVersion = reference?.estimateVersion ?? estimate.version;
    return { estimate, commercial };
  }
  if (estimate.status === "sent_to_client") {
    if (!latest || latest.status !== "pending" || latest.estimateVersion !== estimate.version || latest.decision || latest.decisionSource || latest.decidedById || latest.decidedAt || evidence.financeSource) return conflict(estimate);
    commercial.state = "pending";
  } else if (estimate.status === "client_approved") {
    const version = estimate.version - 1;
    const validDecision = latest && latest.status === "approved" && latest.decision === "approve" && validDate(latest.decidedAt) &&
      latest.decidedAt === row.clientDecisionAt && Boolean(latest.decidedById) && (
        latest.decisionSource === "client_portal" && latest.decidedById === sources.project.clientId ||
        latest.decisionSource === "admin_proof" && latest.proofValid);
    const finance = evidence.financeSource;
    if (estimate.projectId !== projectId || !validDecision || !positiveInteger(version) || latest.estimateVersion !== version ||
        rounds.filter(round => round.status === "approved").length !== 1 ||
        finance && (finance.estimateId !== estimate.id || finance.estimateVersion !== version || finance.reviewRoundId !== latest.id)) return conflict(estimate);
    commercial.state = "approved";
    commercial.estimateVersion = version;
  } else if (evidence.financeSource || rounds.some(round => round.status === "approved") || latest && (
      latest.status === "changes_requested" && (latest.decision !== "request_changes" || !validDate(latest.decidedAt) || latest.estimateVersion >= estimate.version) ||
      latest.status === "pending" && (latest.decision !== null || latest.estimateVersion >= estimate.version && estimate.status !== "client_changes_requested") ||
      !["pending", "changes_requested"].includes(latest.status))) return conflict(estimate);
  return { estimate, commercial };
}

const emptyExecutionEvidence = (): ProjectStatusExecutionEvidence => ({ hasApprovedOrder: false, people: [], procurementOwnerIds: [], pendingVendorUserIds: [], vendorMemberIds: [] });

export function createProjectStatusService(options: {
  repository: AppRepository;
  chatRepository: ProjectChatRepository;
  clock?: Clock;
  /** Allows the memory repository to exercise the same status projection without a Mongo session. */
  executionEvidence?: (projectId: string, session?: ClientSession) => Promise<ProjectStatusExecutionEvidence>;
  completionSummary?: (projectId: string, session?: ClientSession) => Promise<ProjectCompletionSummary>;
}): ProjectStatusService {
  const clock = options.clock ?? (() => new Date());
  const executionEvidence = options.executionEvidence ?? ((projectId: string, session?: ClientSession) =>
    session ? readMongoProjectStatusExecutionEvidence(projectId, session) : Promise.resolve(emptyExecutionEvidence()));
  const completionSummary = options.completionSummary ?? ((projectId: string, session?: ClientSession) =>
    session ? readProjectCompletionSummary(projectId, session) : Promise.reject(new ApiError(409, "PROJECT_COMPLETION_LINEAGE_CONFLICT", "The completion snapshot is unavailable.")));
  const projectSnapshot = async (tx: ChatTransaction, sources: ChatSources, membership: ReturnType<typeof resolveChatMembership>, execution: ProjectStatusExecutionEvidence, viewer: Pick<ChatActor, "id" | "role">): Promise<ProjectStatusSummary> => {
    const projectId = sources.project.id;
        const estimateEvidence = await tx.app.findProjectStatusEstimateEvidence(projectId);
        const selected = commercialSource(sources, estimateEvidence);
        const handoffSource = await readDesignerHandoffSource(tx.app, sources.project);
        let handoffWorkflow = await tx.app.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId);
        try { handoffWorkflow = await hydrateDesignWorkflowState(tx.app, projectId, handoffWorkflow); }
        catch (error) { if (!(error instanceof RepositoryConflictError)) throw error; handoffSource.issue = "The project workflow source needs review."; }
        const pendingRequests = handoffSource.evidence.pendingRequests;
        const pendingDesigners = viewer.role === "super_admin"
          ? await Promise.all(pendingRequests.map(request => tx.app.findUserById(request.designerId))) : [];
        const input: ProjectStatusInput = {
          project: sources.project,
          participants: [...membership.participants.map(({ id, name, role }) => ({ id, name, role })), ...execution.people],
          ...(sources.project.estimationWorkflowVersion === 3 ? { measurementOwners: secondaryMeasurementDesigners(sources.project,
            await Promise.all(secondaryMeasurementDesignerIds(sources.project).map(id => tx.app.findUserById(id)))) } : {}),
          ...selected,
          designSignoff: await tx.app.findProjectDesignSignoff(projectId),
          salesOwnerIds: [...sources.leads.filter(lead => lead.projectId === projectId).flatMap(lead => lead.ownerId ? [lead.ownerId] : []), ...(selected.estimate ? [selected.estimate.ownerId] : [])],
          designAssignmentOwnerIds: sources.grants.filter(grant => grant.projectId === projectId && grant.active && grant.source === "admin_initiator").map(grant => grant.userId),
          designerHandoff: projectDesignerHandoff(handoffSource, sources.project, handoffWorkflow, viewer, clock()),
          keyCollectionScheduleRequired: Boolean(handoffSource.evidence.acceptedRequest),
          pendingDesignerRequests: pendingRequests.map((request, index) => {
            const designer = pendingDesigners[index];
            return { id: request.id, person: designer?.active && designer.role === "designer"
              ? { id: designer.id, name: designer.name, role: "designer" as const } : null };
          }),
          workflow: null, design: null, tasks: sources.workflowTasks, serverNow: clock().toISOString(), issues: {},
          execution: { completion: null, hasApprovedOrder: execution.hasApprovedOrder,
            procurementOwnerIds: execution.procurementOwnerIds, pendingVendorUserIds: execution.pendingVendorUserIds,
            hasCurrentProcurementItems: Boolean(["approved", "pre_approved"].includes(selected.commercial.state) && execution.procurementSources?.some(source =>
              source.estimateId === selected.commercial.estimateId && source.estimateVersion === selected.commercial.estimateVersion &&
              source.estimateReviewRoundId === estimateEvidence.financeSource?.reviewRoundId)) }
        };
        if (selected.commercial.state === "approved" || selected.commercial.state === "pre_approved") {
          input.workflow = await tx.app.findDesignWorkflowState(projectId);
          try {
            if (isCollaborativeEstimate(selected.estimate ?? {})) input.workflow = await hydrateDesignWorkflowState(tx.app, projectId, input.workflow ?? emptyDesignWorkflowState(projectId));
            if (input.workflow) Object.assign(input.issues!, projectStatusWorkflowEvidence(input.workflow, sources.project.designWorkflowStages ?? []));
            const rooms = await tx.app.findDesignWorkflowRoomContext(projectId, true);
            const scopeVersion = isCollaborativeEstimate(selected.estimate ?? {}) ? selected.estimate!.estimation!.designScopeRevision : selected.commercial.estimateVersion;
            if (!rooms || rooms.estimateId !== selected.estimate?.id || rooms.estimateVersion !== scopeVersion) input.commercial.state = "conflict";
            const furniture = input.workflow?.stages.existing_furniture_dimensions;
            if (furniture?.requirementsSubmissionEventId && rooms && !furniture.noExistingFurniture && (
              furniture.rooms?.length !== rooms.rooms.length || furniture.rooms?.some(room => !rooms.rooms.some(source => source.id === room.id))
            )) input.issues!.furniture = true;
          } catch (error) {
            if (!(error instanceof RepositoryConflictError)) throw error;
            input.commercial.state = "conflict";
          }
          if (input.commercial.state === "approved" || input.commercial.state === "pre_approved") {
            try {
              input.design = await tx.app.findDesignWorkflowSpacePlanningSource(projectId);
              if (input.design && (input.design.estimateId !== selected.estimate?.id || input.design.designPlanVersion !== selected.estimate?.designPlanVersion ||
                input.design.sourceIssue === "source_conflict")) input.issues!.design = true;
              const pendingId = selected.estimate?.estimation?.phase === "post" ? selected.estimate.estimation.pendingReviewRoundId : null;
              const pending = pendingId ? estimateEvidence.rounds.find(round => round.id === pendingId) : null;
              if (selected.estimate?.estimation?.workflowVersion === 2 && pending && (!input.design?.readyForCompletion || pending.designReviewRoundId !== input.design.reviewRoundId)) input.commercial.state = "conflict";
            } catch (error) {
              if (!(error instanceof RepositoryConflictError)) throw error;
              input.issues!.design = true;
            }
          }
          const final = selected.estimate?.estimation?.finalApproval;
          const effectiveApproval = selected.estimate?.estimation?.workflowVersion === 3
            ? selected.quotationApproval?.currentQuotationApproval : final;
          const designReviewRoundId = selected.estimate?.estimation?.workflowVersion === 3
            ? selected.estimate.estimation.designApproval?.reviewRoundId : final?.designReviewRoundId;
          const executionReleased = input.designSignoff?.procurementAllowed === true && (!isCollaborativeEstimate(selected.estimate ?? {}) || Boolean(effectiveApproval &&
            designReviewRoundId && input.design?.reviewRoundId === designReviewRoundId &&
            (selected.estimate?.estimation?.workflowVersion !== 3 ||
              selected.estimate.estimation.designApproval?.estimateReviewRoundId === effectiveApproval.reviewRoundId)));
          if (executionReleased && input.commercial.state === "approved" && sources.project.completionAuthority === "vendor_client" &&
              selected.estimate?.designPlanStatus === "approved" && input.design?.readyForCompletion) {
            try {
              input.execution!.completion = await completionSummary(projectId, tx.session);
            } catch (error) {
              if (!(error instanceof ApiError && error.status === 409) && !(error instanceof RepositoryConflictError)) throw error;
              input.issues!.execution = true;
            }
          }
        }
        return { ...deriveProjectStatus(input), projectNumber: projectNumbersForProjectIds([projectId], sources.leads).get(projectId) ?? null };
  };
  return {
    async readUserResponsibilities(actor, userId, query) {
      return options.chatRepository.snapshot(async tx => {
        const user = await authenticatedChatUser(tx, actor, clock, "identity.users.read");
        if (user.deletedAt) throw new ApiError(401, "INVALID_TOKEN", "Authentication token is no longer valid.");
        if (user.role !== "super_admin") chatForbidden();
        const target = await tx.app.findUserById(userId);
        if (!target || target.deletedAt) chatNotFound();
        if (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 100 ||
            !Number.isSafeInteger(query.offset) || query.offset < 0) {
          throw new ApiError(400, "VALIDATION_ERROR", "Choose a valid responsibility page.");
        }
        const page = await tx.app.pageUserResponsibilities(userId, { ...query, currentRole: target.role });
        const projects = new Map<string, UserResponsibilityProject | null>();
        // Sequential reads retain one coherent Mongo snapshot; each page project is enriched only once.
        for (const projectId of new Set(page.items.flatMap(row => row.projectId ? [row.projectId] : []))) {
          const project = await tx.app.findProjectById(projectId);
          if (!project) { projects.set(projectId, null); continue; }
          const summary: UserResponsibilityProject = {
            id: project.id, name: project.name, status: project.status,
            projectNumber: null, currentStage: null, stageState: "unavailable"
          };
          projects.set(projectId, summary);
          try {
            const sources = await tx.sources(projectId);
            if (!sources || sources.project.id !== projectId) continue;
            // Resolve the number separately so incomplete workflow evidence cannot erase a valid Project ID.
            summary.projectNumber = projectNumbersForProjectIds([projectId], sources.leads).get(projectId) ?? null;
            const membership = resolveChatMembership(sources, await tx.selections(projectId));
            const status = await projectSnapshot(tx, sources, membership, await executionEvidence(projectId, tx.session), actor);
            if (status.state !== "unavailable" && status.currentStage) {
              summary.currentStage = status.currentStage;
              summary.stageState = "available";
            }
          } catch (error) {
            // Only known inconsistent source evidence degrades a row. Authentication and storage errors still fail the read.
            if (!(error instanceof RepositoryConflictError) && !(error instanceof ApiError && error.status === 409 &&
                ["PROJECT_NUMBER_STATE_CONFLICT", "PROJECT_COMPLETION_LINEAGE_CONFLICT"].includes(error.code))) throw error;
          }
        }
        return {
          user: { id: target.id, role: target.role, version: target.version },
          destinationRole: query.destinationRole ?? null,
          readAt: clock().toISOString(), counts: page.counts, blockingCount: page.blockingCount,
          items: page.items.map(row => {
            if (!row.projectId) return row;
            const project = projects.get(row.projectId) ?? null;
            return { ...row, project, contextState: project ? "available" as const : "unavailable" as const };
          }),
          pagination: { limit: query.limit, offset: query.offset, total: page.total, hasMore: query.offset + page.items.length < page.total }
        };
      });
    },
    async get(actor, projectId) {
      return options.chatRepository.snapshot(async tx => {
        // Membership and every source read share one snapshot; no chat office-hours or write path.
        const user = await authenticatedChatUser(tx, actor, clock, "projects.status.read");
        const sources = await tx.sources(projectId);
        if (!sources) chatNotFound();
        const membership = resolveChatMembership(sources, await tx.selections(projectId));
        const execution = await executionEvidence(projectId, tx.session);
        if (actor.role === "vendor") {
          if (!user.vendorId || !execution.people.some(person => person.id === actor.id && person.role === "vendor" && person.vendorId === user.vendorId) ||
            !execution.vendorMemberIds.includes(actor.id)) chatNotFound();
        } else if (!membership.participants.some(person => person.id === actor.id) &&
            !execution.people.some(person => person.id === actor.id && person.role === "procurement" && actor.role === "procurement")) {
          chatNotFound();
        }
        return projectSnapshot(tx, sources, membership, execution, actor);
      });
    },
    async getForClientScope(scope, transaction) {
      const read = async (tx: ChatTransaction) => {
        const user = await tx.app.findUserById(scope.clientId);
        if (!user || !user.active || user.role !== "client" || (user.sessionVersion ?? 1) !== scope.sessionVersion) chatNotFound();
        const sources = await tx.sources(scope.projectId);
        if (!sources || sources.project.clientId !== user.id) chatNotFound();
        const membership = resolveChatMembership(sources, await tx.selections(scope.projectId));
        if (!membership.participants.some(person => person.id === user.id && person.role === "client")) chatNotFound();
        return projectSnapshot(tx, sources, membership, await executionEvidence(scope.projectId, tx.session), { id: user.id, role: user.role });
      };
      return transaction ? read(transaction) : options.chatRepository.snapshot(read);
    }
  };
}
