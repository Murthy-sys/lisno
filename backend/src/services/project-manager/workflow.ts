import { verifiedProjectCommitment } from "../../domain/project-deadlines.js";
import { readProjectExecutionTiming } from "../project-execution-timing-read.js";
import { recoverExecutionTiming } from "../execution-timing.service.js";
import { ProjectModel } from "../../models/Project.js";
import type { ClientSession } from "mongoose";
import {
  PM_STAGES, PM_STAGE_LABELS, type PMStageKey, type PMStagePlan, type PMWorkflowCheck,
  type PMWorkflowDecision, type PMWorkflowQuery, type PMWorkflowView
} from "../../contracts/project-manager-workflow.js";
import { INITIAL_WORKFLOW_CHECKS, FINAL_QUALITY_CHECKS, pmWorkflowCommandSchema, workflowStatus } from "../../domain/project-manager/workflow.js";
import { allocateStagePlan, localWorkingDate, workingDaysBetween } from "../../domain/project-manager/working-calendar.js";
import { ApiError } from "../../middleware/errors.js";
import { ProjectManagerWorkflowModel, ProjectManagerWorkflowPlanModel, ProjectManagerWorkflowQueryModel } from "../../models/ProjectManagerWorkflow.js";
import { ProjectManagerEventModel } from "../../models/ProjectManagerEvent.js";
import { ProjectSnagModel } from "../../models/ProjectSnag.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { UserModel } from "../../models/User.js";
import type { PublicUser } from "../auth.service.js";
import { readWorkingCalendar } from "../working-calendar.service.js";
import { readProjectCompletionSummary } from "../project-completion.service.js";
import { assertExecutionVerified, currentExecutionVerification } from "../vendor-execution.service.js";
import { readPMWorkflowHandover } from "./handover.js";
import { readPMSources } from "./sources.js";
import { readPMApprovedSource } from "./approved-source.js";
import { readProjectSnagOwners } from "./client.js";
import { assertPMEvidence } from "./evidence.js";
import { pmConflict, pmDigest, pmHistory, pmNewId, pmRecord, pmReplay, pmTransaction, requirePMProject, type PMDependencies, type PMRow } from "./common.js";

const iso = (value: unknown): string | null => {
  if (!value) return null;
  const at = new Date(value as string); return Number.isFinite(at.getTime()) ? at.toISOString() : null;
};
const unique = (values: string[]) => [...new Set(values)];
const localDateOrNull = (value: string | null, timezone: string): string | null => {
  if (typeof timezone !== "string" || !timezone.trim()) return null;
  try { return value ? localWorkingDate(new Date(value), timezone) : null; } catch { return null; }
};
const closedQuery = (query: PMWorkflowQuery) => query.status === "resolved" || query.status === "closed";
function queryClosureSatisfied(query: PMWorkflowQuery, queries: readonly PMWorkflowQuery[], visiting = new Set<string>()): boolean {
  if (!closedQuery(query) || visiting.has(query.id)) return false;
  const path = new Set(visiting); path.add(query.id);
  return query.dependencyIds.every(id => {
    const dependency = queries.find(row => row.id === id);
    return Boolean(dependency && queryClosureSatisfied(dependency, queries, path));
  });
}
function mandatoryQueryBasis(queries: readonly PMWorkflowQuery[]) {
  const relevant = new Set<string>();
  const include = (query: PMWorkflowQuery) => {
    if (relevant.has(query.id)) return;
    relevant.add(query.id);
    for (const id of query.dependencyIds) { const dependency = queries.find(row => row.id === id); if (dependency) include(dependency); }
  };
  queries.filter(query => query.mandatory).forEach(include);
  return queries.filter(query => relevant.has(query.id)).map(query => ({ id: query.id, version: query.version, status: query.status, dependencyIds: query.dependencyIds, resolvedAt: query.resolvedAt }));
}
const qualityId = (key: string, criterion: string) => `quality-${pmDigest(key).slice(0, 24)}-${criterion}`;
const queryDto = (row: PMRow): PMWorkflowQuery => ({
  id: String(row._id), version: row.version, title: row.title, description: row.description, category: row.category,
  raisedById: row.raisedById, assignedToId: row.assignedToId, priority: row.priority, mandatory: row.mandatory,
  status: row.status, evidenceIds: row.evidenceIds, dependencyIds: row.dependencyIds, sourceId: row.sourceId ?? null,
  resolutionRemarks: row.resolutionRemarks ?? null, createdAt: row.createdAt, resolvedAt: row.resolvedAt ?? null
});

export interface PMWorkflowDependencies extends PMDependencies {
  /** Authenticated source adapter verifies mandatory stored handover files before receipt. */
  verifyHandoverDocuments?: (actor: PublicUser, projectId: string, session: ClientSession) => Promise<void>;
}

export function createPMWorkflowService(deps: PMWorkflowDependencies) {
  const now = deps.now ?? (() => new Date());

  async function snapshot(actor: PublicUser, project: PMRow, session: ClientSession, forWrite = false) {
    const projectId = String(project._id), at = now();
    const state = await ProjectManagerWorkflowModel.findById(projectId).session(session).lean() as PMRow | null;
    const calendar = await readWorkingCalendar(session);
    const planRows = await ProjectManagerWorkflowPlanModel.find({ projectId }).sort({ revision: 1 }).session(session).lean();
    const plans = planRows.map(row => row.plan as PMStagePlan);
    const plan = plans.find(row => row.id === state?.planId) ?? null;
    const historical = project.status === "completed";
    const handover = await readPMWorkflowHandover(actor, projectId, session, state?.acknowledgement ?? null);
    const source = await readPMSources(actor, project, session, at);
    if (forWrite && source.source) await readPMApprovedSource(projectId, session, { forWrite: true });
    const queries = (await ProjectManagerWorkflowQueryModel.find({ projectId }).sort({ createdAt: 1, _id: 1 }).session(session).lean()).map(queryDto);
    const snags = await ProjectSnagModel.find({ projectId }).select({ _id: 1, version: 1, status: 1 }).sort({ _id: 1 }).session(session).lean();
    const executionBlockers: string[] = [];
    const verifications: unknown[] = [];
    if (!source.source) executionBlockers.push(...source.progress.issues, "The approved execution source is unavailable.");
    else {
      try {
        const summary = await readProjectCompletionSummary(projectId, session);
        // These downstream decisions must not form a cycle with PM final inspection.
        const later = new Set(["VENDOR_WORK_PENDING", "CLIENT_REVIEW_PENDING", "SITE_COMPLETION_PENDING", "PROCUREMENT_READINESS_PENDING", "SNAGS_PENDING"]);
        executionBlockers.push(...summary.blockers.filter(blocker => !later.has(blocker.code)).map(blocker => blocker.message));
        verifications.push({ source: summary.estimateSource, orders: summary.approvedOrders.map(order => ({ orderId: order.orderId, revisionId: order.revisionId })), scope: summary.scope });
      } catch (error) {
        if (!(error instanceof ApiError) || error.status >= 500) throw error;
        executionBlockers.push(error.message);
      }
      for (const assignment of source.assignments) {
        const verification = await currentExecutionVerification(assignment, session);
        // Client acceptance and routine assignment metadata are downstream of PM
        // verification and must not invalidate the same inspected work.
        verifications.push({ assignmentId: String(assignment._id), orderRevision: assignment.orderRevision, verification });
        try { await assertExecutionVerified(assignment, session); }
        catch (error) {
          if (!(error instanceof ApiError) || error.status >= 500) throw error;
          executionBlockers.push(`${assignment.itemName ?? "Work item"}: ${error.message}`);
        }
      }
      for (const line of source.lines) {
        if (line.exception || line.scope === "supply") continue;
        if (line.scope === "unknown" || !line.allocations.length || Math.abs(line.allocations.reduce((sum, allocation) => sum + allocation.quantity, 0) - line.quantity) > 0.000001) executionBlockers.push(`Approved work coverage is incomplete for ${line.id}.`);
      }
    }
    const qualityBasis = pmDigest({ source: source.source, verifications });
    const definitions: Array<Pick<PMWorkflowCheck, "id" | "section" | "label" | "required" | "sourceLineItemKey">> = [...INITIAL_WORKFLOW_CHECKS];
    for (const line of source.source?.allLineItems ?? []) {
      if (!line.included || source.lines.find(item => item.id === line.key)?.exception === "not_applicable") continue;
      for (const [criterion, label] of FINAL_QUALITY_CHECKS) definitions.push({ id: qualityId(line.key, criterion), section: "quality", label: `${line.roomName} · ${line.specification || line.key}: ${label}`, required: true, sourceLineItemKey: line.key });
    }
    const checks: PMWorkflowCheck[] = definitions.map(definition => {
      const saved = (state?.checks ?? []).find((row: PMRow) => row.id === definition.id && (definition.section !== "quality" || row.sourceToken === qualityBasis));
      return { ...definition, answer: saved?.answer ?? null, remarks: saved?.remarks ?? "", evidenceIds: saved?.evidenceIds ?? [], actorId: saved?.actorId ?? null, recordedAt: saved?.recordedAt ?? null };
    });
    const initialChecks = checks.filter(check => check.section !== "quality");
    const qualityChecks = checks.filter(check => check.section === "quality");
    const readinessBasis = pmDigest({ handover: handover.sourceToken, checks: initialChecks });
    const receipt = handover.acknowledgement && handover.acknowledgement.sourceToken === handover.sourceToken && !handover.blockers.length ? handover.acknowledgement : null;
    const readiness = receipt && state?.readiness?.sourceToken === readinessBasis && initialChecks.every(check => check.answer === "pass") ? state.readiness as PMWorkflowDecision : null;
    const queryBlockers = queries.filter(query => query.mandatory && !queryClosureSatisfied(query, queries)).map(query => `Resolve mandatory query: ${query.title}`);
    const executionComplete = Boolean(readiness && source.source && !executionBlockers.length && !queryBlockers.length);
    const relevantQueries = mandatoryQueryBasis(queries);
    const signoffBasis = pmDigest({ qualityBasis, readiness, checks: qualityChecks, queries: relevantQueries, snags });
    const qualityBlockers = [
      ...(!executionComplete ? ["Complete mandatory execution activities and queries first."] : []),
      ...(!qualityChecks.length ? ["Final quality scope is unavailable."] : []),
      ...(snags.some(snag => snag.status !== "verified") ? ["All open snags require repair and Project Manager verification."] : [])
    ];
    const signoff = executionComplete && state?.signoff?.sourceToken === signoffBasis && qualityChecks.length && qualityChecks.every(check => check.answer === "pass") && !qualityBlockers.length ? state.signoff as PMWorkflowDecision : null;
    const timingRead = await readProjectExecutionTiming(project, source.policy?.timezone ?? "Asia/Kolkata", session, at);
    const timing = project.executionTiming;
    const timingStart = iso(timing?.startedAt), actualStart = iso(project.actualStartAt);
    const validStartDate = localDateOrNull(timingStart, timing?.timezone);
    const timingValid = Boolean(timing && ["calculated", "tentative"].includes(timing.duration?.status) && Number.isSafeInteger(timing.duration?.workdays) && timing.duration.workdays >= 6 && timing.duration.workdays <= 5840 && validStartDate && actualStart === timingStart);
    const suggestedStartDate = timingValid ? validStartDate : null;
    const suggestedTotalDays = timingValid ? Number(timing.duration.workdays) : null;
    const sourceToken = pmDigest({ projectId, stateVersion: state?.version ?? 0, timing, timingEvidence: timingRead.fingerprint, actualStart, calendar, handover: handover.sourceToken, qualityBasis, queries, snags });
    const timingBlockers = !plan ? [timingValid ? "Create the stage schedule from the saved execution timing." : timingRead.deadline.calculation?.state === "awaiting_start" ? "The approved execution duration is available, but execution has not started. Stage dates can be planned after execution starts." : "The approved execution timing needs setup or review."] : [];
    const stageBlockers: Record<PMStageKey, string[]> = {
      handover: [...timingBlockers, ...handover.blockers],
      mobilization: [...timingBlockers, ...(!receipt ? ["Acknowledge the current design handover first."] : [])],
      execution: [...timingBlockers, ...(!readiness ? ["Complete site readiness acknowledgment first."] : []), ...executionBlockers, ...queryBlockers],
      quality: [...timingBlockers, ...qualityBlockers]
    };
    const completed = { handover: Boolean(receipt), mobilization: Boolean(readiness), execution: executionComplete, quality: Boolean(signoff) };
    const progress = {
      handover: receipt ? 100 : handover.available ? 0 : null,
      mobilization: readiness ? 100 : Math.floor(initialChecks.filter(check => check.answer === "pass").length / (initialChecks.length + 1) * 100),
      execution: executionComplete ? 100 : source.progress.actual === null ? null : Math.min(99, source.progress.actual),
      quality: signoff ? 100 : qualityChecks.length ? Math.floor(qualityChecks.filter(check => check.answer === "pass").length / (qualityChecks.length + 1) * 100) : null
    };
    const executionCompletedAt = executionComplete ? [readiness?.at, ...source.work.map(work => work.verification?.verifiedAt), ...queries.filter(query => query.mandatory).map(query => query.resolvedAt)].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null : null;
    const completionSources = { handover: handover.sourceToken, mobilization: readinessBasis,
      execution: pmDigest({ qualityBasis, readiness, queries: relevantQueries }), quality: signoffBasis };
    const stages = PM_STAGES.map(key => {
      const allocation = plan?.stages.find(row => row.key === key);
      const today = localWorkingDate(at, plan?.calendar.timezone ?? calendar.timezone);
      const elapsed = allocation && plan ? workingDaysBetween(allocation.startDate, today, plan.calendar) : null;
      const currentCompletion = key === "handover" ? receipt?.at ?? null : key === "mobilization" ? readiness?.at ?? null : key === "quality" ? signoff?.at ?? null : executionCompletedAt;
      const actualCompletedAt = currentCompletion ?? state?.actualCompleted?.[key] ?? null;
      const delayDate = completed[key] && actualCompletedAt && plan ? localWorkingDate(new Date(actualCompletedAt), plan.calendar.timezone) : today;
      const delayEnd = new Date(`${delayDate}T00:00:00Z`); delayEnd.setUTCDate(delayEnd.getUTCDate() + 1);
      const overdueDays = allocation && plan && delayDate > allocation.endDate ? Math.max(0, workingDaysBetween(allocation.endDate, delayEnd.toISOString().slice(0, 10), plan.calendar) - 1) : 0;
      const relevant = key === "mobilization" ? initialChecks : key === "quality" ? qualityChecks : [];
      const pending = key === "handover" && handover.available && !receipt ? "acknowledgement" as const : key === "mobilization" && relevant.every(check => check.answer === "pass") && !readiness ? "acknowledgement" as const : key === "quality" && relevant.length && relevant.every(check => check.answer === "pass") && !signoff ? "review" as const : undefined;
      return { key, label: PM_STAGE_LABELS[key], status: workflowStatus({ complete: completed[key] && Boolean(plan), blockers: unique(stageBlockers[key]), overdue: overdueDays > 0, pending, started: Boolean(state?.actualStarted?.[key]) || Boolean(progress[key]) }),
        progress: progress[key], plannedProgress: allocation && elapsed !== null ? Math.min(100, Math.round(elapsed / allocation.days * 1000) / 10) : null,
        overdueDays, blockers: unique(stageBlockers[key]), actualStartedAt: state?.actualStarted?.[key] ?? (key === "execution" ? actualStart : null),
        actualCompletedAt,
        completedChecks: relevant.filter(check => check.answer === "pass").length, requiredChecks: relevant.length };
    });
    const people = await readProjectSnagOwners(project, session);
    const vendorIds = await ProjectPurchaseOrderModel.distinct("vendorId", { projectId, approvedRevisionId: { $ne: null }, cancelledAt: null }).session(session);
    const vendors = await UserModel.find({ role: "vendor", vendorId: { $in: vendorIds }, active: true, deletedAt: null }).select({ _id: 1, name: 1, role: 1 }).session(session).lean();
    for (const vendor of vendors) people.push({ id: String(vendor._id), name: String(vendor.name), role: "vendor" });
    const deadlineWarnings: string[] = [];
    if (timing?.duration?.status === "tentative") deadlineWarnings.push("The saved execution duration is tentative.");
    if (plan && plan.requestedStartDate !== plan.effectiveStartDate) deadlineWarnings.push(`The requested start is excluded by the calendar. Working days begin ${plan.effectiveStartDate}.`);
    if (plan) for (const [label, value] of [["Original execution deadline", timing?.calculatedDueAt], ["Project commitment", verifiedProjectCommitment(project)]] as const) {
      const date = iso(value); if (date && localWorkingDate(new Date(date), plan.calendar.timezone) !== plan.stages.at(-1)?.endDate) deadlineWarnings.push(`${label} remains ${localWorkingDate(new Date(date), plan.calendar.timezone)}. This stage plan does not change that obligation.`);
    }
    const allowedActions = historical ? [] : ["save_checks", "create_query", "act_query", ...((timingValid || plan) && timingRead.deadline.calculation?.maximumExecutionWorkdays ? ["revise_schedule"] : []),
      ...(timingRead.recoverable ? ["recover_execution_timing"] : []),
      ...(plan && handover.available && !handover.blockers.length && !receipt ? ["acknowledge_handover"] : []),
      ...(plan && receipt && initialChecks.every(check => check.answer === "pass") && !readiness ? ["acknowledge_readiness"] : []),
      ...(plan && executionComplete && qualityChecks.length && qualityChecks.every(check => check.answer === "pass") && !qualityBlockers.length && !signoff ? ["sign_off"] : [])];
    const view: PMWorkflowView = { projectId, version: state?.version ?? 0, sourceToken, serverNow: at.toISOString(), availability: !state ? "unrecorded" : !source.source ? "source_unavailable" : "available", historical,
      plan, originalPlan: plans[0] ?? null, planHistory: plans, calendar, suggestedStartDate, suggestedTotalDays, executionDeadline: timingRead.deadline, ...(timingRead.durationEstimate ? { executionDurationEstimate: timingRead.durationEstimate } : {}), deadlineWarnings, stages, handover: { ...handover, acknowledgement: receipt }, checks, readiness, signoff, queries, people,
      allowedActions, approvals: [{ role: "site_manager", enabled: true, completed: Boolean(signoff) }, ...["procurement", "client", "super_admin"].map(role => ({ role, enabled: false, completed: false }))], history: await pmHistory(projectId, projectId, session) };
    return { view, state, qualityBasis, readinessBasis, signoffBasis, timingValid, source, completionSources, timingRead };
  }

  return {
    read(actor: PublicUser, projectId: string): Promise<PMWorkflowView> {
      return pmTransaction(async session => {
        const project = await requirePMProject(actor, projectId, session);
        if (project.status === "completed") {
          const state = await ProjectManagerWorkflowModel.findById(projectId).session(session).lean();
          const event = state ? await ProjectManagerEventModel.findOne({ projectId, entityId: projectId, family: "stage_workflow", version: state.version }).sort({ occurredAt: -1, _id: -1 }).session(session).lean() : null;
          const recorded = event?.result as PMWorkflowView | undefined;
          if (recorded?.projectId === projectId && recorded.version === state?.version && recorded.stages?.length === PM_STAGES.length) {
            // Project closure must not turn recorded signatures into missing data.
            // The last atomic command result is immutable approval history, not a
            // reconstruction from sources that may now be intentionally read-only.
            const { executionDurationEstimate: _estimate, ...historicalRecord } = recorded;
            return { ...historicalRecord, executionDeadline: (await readProjectExecutionTiming(project, "Asia/Kolkata", session, now())).deadline, historical: true, allowedActions: [], serverNow: now().toISOString(), history: await pmHistory(projectId, projectId, session) };
          }
        }
        return (await snapshot(actor, project, session)).view;
      });
    },
    command(actor: PublicUser, projectId: string, input: unknown): Promise<PMWorkflowView> {
      const parsed = pmWorkflowCommandSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
      const command = parsed.data;
      return pmTransaction(async session => {
        const project = await requirePMProject(actor, projectId, session, true);
        const replay = await pmReplay(projectId, actor, command.idempotencyKey, command, session);
        if (replay !== undefined) return replay as PMWorkflowView;
        const current = await snapshot(actor, project, session, true), { view } = current;
        if (view.historical) pmConflict("Completed projects retain their historical workflow records.");
        if (view.version !== command.expectedVersion || view.sourceToken !== command.sourceToken) pmConflict("The workflow or its source changed. Refresh before recording this decision.");
        if (!view.allowedActions.includes(command.action)) pmConflict("This action is blocked by the current stage prerequisites.");
        const at = now().toISOString(), version = view.version + 1;
        const next: PMRow = { projectId, version, planId: current.state?.planId ?? null, checks: [...(current.state?.checks ?? [])], acknowledgement: current.state?.acknowledgement ?? null,
          readiness: current.state?.readiness ?? null, signoff: current.state?.signoff ?? null, actualStarted: { ...(current.state?.actualStarted ?? {}) }, actualCompleted: { ...(current.state?.actualCompleted ?? {}) }, actualCompletedSources: { ...(current.state?.actualCompletedSources ?? {}) }, updatedAt: at };
        const decision = (sourceToken: string, comments: string, evidenceIds: string[] = []): PMWorkflowDecision => ({ actorId: actor.id, actorName: actor.name, at, sourceToken, comments, evidenceIds });
        let recipientIds: string[] = [], reason: string | null = null;
        if (command.action === "recover_execution_timing") {
          await recoverExecutionTiming(projectId, actor.id, new Date(at), session);
          const recovered = await ProjectModel.findById(projectId).session(session).lean();
          if (!recovered?.executionTiming) pmConflict("The original execution timing could not be recovered.");
          Object.assign(project, recovered);
          reason = command.reason;
        } else if (command.action === "revise_schedule") {
          const maximum = view.executionDeadline?.calculation?.maximumExecutionWorkdays;
          if (!maximum || command.totalDays > maximum) pmConflict("Stage duration cannot exceed the saved Execution 30% maximum. Review the original timing configuration.");
          if (!current.timingValid && !view.plan) pmConflict("Recover the authoritative execution timing before creating a stage plan.");
          if (command.calendarVersion !== view.calendar.version) pmConflict("The working calendar changed. Refresh and review it before saving.");
          if (!view.plan && (command.totalDays !== view.suggestedTotalDays || command.startDate !== view.suggestedStartDate)) pmConflict("The first plan must use the saved execution duration and start. Save a reasoned revision afterwards to change the plan.");
          let allocation;
          try { allocation = allocateStagePlan(command.totalDays, command.startDate, view.calendar); }
          catch (error) { throw new ApiError(400, "VALIDATION_ERROR", error instanceof Error ? error.message : "Invalid working-day schedule."); }
          const revision = (view.planHistory.at(-1)?.revision ?? 0) + 1, id = pmNewId("stage-plan");
          const plan: PMStagePlan = { id, revision, totalDays: command.totalDays, requestedStartDate: command.startDate, effectiveStartDate: allocation.effectiveStartDate,
            stages: allocation.stages, calendar: view.calendar, sourceToken: view.sourceToken, createdAt: at, createdById: actor.id, reason: command.reason };
          await ProjectManagerWorkflowPlanModel.create([{ _id: id, projectId, revision, plan }], { session });
          next.planId = id; reason = command.reason;
        } else if (command.action === "acknowledge_handover") {
          if (!view.handover.sourceToken || view.handover.blockers.length) pmConflict("The complete current handover is required.");
          if (!deps.verifyHandoverDocuments) pmConflict("Handover document verification is unavailable.");
          await deps.verifyHandoverDocuments(actor, projectId, session);
          next.acknowledgement = decision(view.handover.sourceToken, command.comments);
          next.actualStarted.handover ??= at; reason = command.comments;
        } else if (command.action === "save_checks") {
          for (const answer of command.answers) {
            const definition = view.checks.find(check => check.id === answer.id);
            if (!definition) pmConflict("This checklist item is not in the current project scope.");
            if (answer.answer === "fail" && answer.remarks.trim().length < 3) pmConflict("Explain each failed check.");
            const evidence = await assertPMEvidence(projectId, answer.id, answer.evidenceIds, session);
            if (answer.answer === "pass" && answer.id.endsWith("-photos") && !evidence.some(file => file.kind === "image")) pmConflict("Upload an inspection photograph before completing this check.");
            next.checks = next.checks.filter((row: PMRow) => row.id !== answer.id);
            next.checks.push({ ...answer, sourceToken: definition.section === "quality" ? current.qualityBasis : null, actorId: actor.id, recordedAt: at });
            next.actualStarted[definition.section === "quality" ? "quality" : "mobilization"] ??= at;
          }
        } else if (command.action === "acknowledge_readiness") {
          await assertPMEvidence(projectId, `${projectId}:readiness`, command.evidenceIds, session);
          next.readiness = decision(current.readinessBasis, command.comments, command.evidenceIds);
          next.actualStarted.mobilization ??= at; reason = command.comments;
        } else if (command.action === "sign_off") {
          if (!deps.verifyHandoverDocuments) pmConflict("Handover document verification is unavailable.");
          await deps.verifyHandoverDocuments(actor, projectId, session);
          await assertPMEvidence(projectId, `${projectId}:signoff`, command.evidenceIds, session);
          next.signoff = decision(current.signoffBasis, command.comments, command.evidenceIds);
          next.actualStarted.quality ??= at; reason = command.comments;
        } else if (command.action === "create_query") {
          if (!view.people.some(person => person.id === command.assignedToId)) pmConflict("Choose an active person assigned to this project.");
          if (command.dependencyIds.includes(command.recordId) || command.dependencyIds.some(id => !view.queries.some(query => query.id === id))) pmConflict("Dependencies must reference existing queries in this project.");
          if (command.sourceId && !current.source.source?.allLineItems.some(line => line.key === command.sourceId && line.included)) pmConflict("The query source must be an included approved project line.");
          if (await ProjectManagerWorkflowQueryModel.exists({ _id: command.recordId }).session(session)) pmConflict("This query ID is already used.");
          await assertPMEvidence(projectId, command.recordId, command.evidenceIds, session);
          await ProjectManagerWorkflowQueryModel.create([{ _id: command.recordId, projectId, version: 1, title: command.title, description: command.description,
            category: command.category, raisedById: actor.id, assignedToId: command.assignedToId, priority: command.priority, mandatory: command.mandatory,
            status: "open", evidenceIds: command.evidenceIds, dependencyIds: command.dependencyIds, sourceId: command.sourceId, resolutionRemarks: null, createdAt: at, resolvedAt: null }], { session });
          next.actualStarted.execution ??= at; recipientIds = [command.assignedToId]; reason = command.description;
        } else if (command.action === "act_query") {
          const query = view.queries.find(row => row.id === command.queryId);
          if (!query || query.version !== command.queryVersion) pmConflict("The query changed. Refresh it first.");
          if (query.status === command.status && !command.assignedToId && !command.evidenceIds.length) pmConflict("Choose a changed status, owner or additional evidence.");
          if (closedQuery(query) && command.status !== "open") pmConflict("Reopen a closed query before making another decision.");
          const owner = command.assignedToId ?? query.assignedToId;
          if (!view.people.some(person => person.id === owner)) pmConflict("Choose an active person assigned to this project.");
          const closing = command.status === "resolved" || command.status === "closed";
          if (closing && query.dependencyIds.some(id => !view.queries.some(dependency => dependency.id === id && queryClosureSatisfied(dependency, view.queries)))) pmConflict("Resolve this query's dependencies before closing it.");
          await assertPMEvidence(projectId, query.id, command.evidenceIds, session);
          const changed = await ProjectManagerWorkflowQueryModel.updateOne({ _id: query.id, projectId, version: command.queryVersion }, { $inc: { version: 1 }, $set: { status: command.status, assignedToId: owner,
            evidenceIds: unique([...query.evidenceIds, ...command.evidenceIds]), resolutionRemarks: closing ? command.remarks : null, resolvedAt: closing ? at : null } }, { session });
          if (changed.matchedCount !== 1) pmConflict();
          recipientIds = [owner, query.raisedById]; reason = command.remarks;
        }
        if (current.state) {
          const updated = await ProjectManagerWorkflowModel.updateOne({ _id: projectId, version: view.version }, { $set: next }, { session });
          if (updated.matchedCount !== 1) pmConflict();
        } else await ProjectManagerWorkflowModel.create([{ _id: projectId, ...next }], { session });
        const after = await snapshot(actor, project, session);
        // Current estimates belong to reads, never immutable decisions or replay history.
        const { executionDurationEstimate: _estimate, ...result } = after.view;
        // Observe completion only during explicit commands. A new completion basis
        // gets a new actual date; prior dates remain in immutable command history.
        for (const stage of result.stages) if (stage.status === "completed" && next.actualCompletedSources[stage.key] !== after.completionSources[stage.key]) {
          next.actualCompleted[stage.key] = stage.actualCompletedAt ?? at;
          next.actualCompletedSources[stage.key] = after.completionSources[stage.key];
        }
        await ProjectManagerWorkflowModel.updateOne({ _id: projectId, version }, { $set: { actualCompleted: next.actualCompleted, actualCompletedSources: next.actualCompletedSources } }, { session });
        for (const stage of result.stages) stage.actualCompletedAt = next.actualCompleted[stage.key] ?? stage.actualCompletedAt;
        await pmRecord(deps, { projectId, entityId: projectId, notificationEntityId: command.action === "create_query" ? command.recordId : command.action === "act_query" ? command.queryId : undefined, family: "stage_workflow", actor, key: command.idempotencyKey, payload: command, action: command.action, version, reason, result, recipientIds }, session);
        return result;
      });
    }
  };
}
