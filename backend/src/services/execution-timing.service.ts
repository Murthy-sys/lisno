import { QuotationDesignHandoffModel } from "../models/QuotationDesignHandoff.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import type { ClientSession } from "mongoose";
import type { ExecutionTimingSnapshot } from "../contracts/execution-timing.js";
import { WORKFLOW_TIMELINES_ID, calculateWorkflowTimelines, defaultWorkflowTimelines, type WorkflowTimelineConfiguration } from "../contracts/workflow-timelines.js";
import { createExecutionTimingSnapshot } from "../domain/execution-timing.js";
import { executionDigest } from "../domain/vendor-execution.js";
import { ApiError } from "../middleware/errors.js";
import { AuditEventModel } from "../models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { ExecutionReportingPolicyModel } from "../models/ExecutionReportingPolicy.js";
import { ProjectModel } from "../models/Project.js";
import { WorkflowTimelineConfigurationModel } from "../models/WorkflowTimelineConfiguration.js";

type Row = Record<string, any>;
const iso = (value: string | Date) => new Date(value).toISOString();
const conflict = (): never => { throw new ApiError(409, "EXECUTION_TIMING_REVIEW_REQUIRED", "The original execution timeline cannot be proven from saved approval and configuration history. Ask an administrator to review the historical records; no deadline was changed."); };
const configuration = (row: Row): WorkflowTimelineConfiguration => ({ version: row.version, bases: row.bases,
  matrices: calculateWorkflowTimelines(row.bases), createdAt: row.createdAt ? iso(row.createdAt) : null,
  updatedAt: row.updatedAt ? iso(row.updatedAt) : null, updatedById: row.updatedById ?? null });

/** Same coordination record used by timeline configuration updates, including default-version creation. */
export async function fenceExecutionTiming(session: ClientSession, at: Date): Promise<void> {
  if (!session.inTransaction()) throw new Error("Execution timing requires a transaction.");
  await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: at } }, { upsert: true, session });
}

async function configurationAt(start: Date, session: ClientSession): Promise<{ value: WorkflowTimelineConfiguration; evidenceIds: string[] }> {
  const current = await WorkflowTimelineConfigurationModel.findById(WORKFLOW_TIMELINES_ID).session(session).lean() as Row | null;
  if (current && new Date(current.updatedAt) <= start) return { value: configuration(current), evidenceIds: [`workflow-timelines:${current.version}`] };
  const events = await AuditEventModel.find({ action: "workflow_timelines_updated", entityType: "workflow_timelines", entityId: WORKFLOW_TIMELINES_ID })
    .sort({ occurredAt: 1, _id: 1 }).session(session).lean() as Row[];
  if (!current || !events.length) return conflict();
  // Validate the complete version chain, not merely one plausible oldValues payload.
  let expected = { version: 0, bases: defaultWorkflowTimelines().bases };
  let historical = expected;
  let previousAt = -Infinity;
  for (const event of events) {
    const at = new Date(event.occurredAt).getTime();
    if (!Number.isFinite(at) || at < previousAt || executionDigest(event.oldValues) !== executionDigest(expected) ||
      event.newValues?.version !== expected.version + 1) return conflict();
    try { calculateWorkflowTimelines(event.newValues.bases); } catch { return conflict(); }
    expected = { version: event.newValues.version, bases: event.newValues.bases };
    if (at <= start.getTime()) historical = expected;
    previousAt = at;
  }
  if (executionDigest(expected) !== executionDigest({ version: current.version, bases: current.bases }) || previousAt !== new Date(current.updatedAt).getTime()) return conflict();
  return { value: configuration(historical), evidenceIds: events.map(event => String(event._id)) };
}

async function historicalApprovedRound(projectId: string, start: Date, session: ClientSession): Promise<Row> {
  const tasks = await ProjectWorkflowTaskModel.find({ projectId, kind: "site_execution", preparationOnly: { $ne: true }, openedAt: start }).session(session).lean() as Row[];
  if (tasks.length !== 1) return conflict();
  const handoffs = await QuotationDesignHandoffModel.find({ projectId, estimateId: tasks[0]!.estimateId,
    designPlanVersion: tasks[0]!.designPlanVersion, occurredAt: { $lte: start } }).session(session).lean() as Row[];
  // Multiple historical handoffs cannot be disambiguated from a task's design version.
  if (handoffs.length !== 1) return conflict();
  const handoff = handoffs[0]!;
  const round = await EstimateClientReviewRoundModel.findOne({ _id: handoff.estimateReviewRoundId,
    projectId, estimateId: handoff.estimateId, estimateVersion: handoff.estimateVersion,
    status: "approved", decision: "approve", decidedAt: { $lte: start } }).session(session).lean() as Row | null;
  if (!round?.decidedById || !Array.isArray(round.estimateSnapshot?.lineItems)) return conflict();
  return { ...round, timingEvidenceIds: [String(tasks[0]!._id), String(handoff._id), String(round._id)] };
}

export async function buildActivationExecutionTiming(input: {
  projectId: string; estimateId: string; estimateVersion: number; estimateReviewRoundId: string | null;
  lineItems: Row[]; startedAt: Date; at: Date; actorId: string;
}, session: ClientSession): Promise<ExecutionTimingSnapshot> {
  await fenceExecutionTiming(session, input.at);
  const saved = await WorkflowTimelineConfigurationModel.findById(WORKFLOW_TIMELINES_ID).session(session).lean() as Row | null;
  const policy = await ExecutionReportingPolicyModel.findOne({ projectId: input.projectId, effectiveAt: { $lte: input.startedAt } })
    .sort({ version: -1 }).session(session).lean() as Row | null;
  // A preexisting start is historical even if status is still planning.
  const historical = input.startedAt < input.at ? await configurationAt(input.startedAt, session) : null;
  if (historical) {
    const round = await historicalApprovedRound(input.projectId, input.startedAt, session);
    if (String(round._id) !== input.estimateReviewRoundId || executionDigest(round.estimateSnapshot.lineItems) !== executionDigest(input.lineItems)) return conflict();
    historical.evidenceIds.push(...round.timingEvidenceIds);
  }
  return createExecutionTimingSnapshot({ ...input, configuration: historical?.value ?? (saved ? configuration(saved) : defaultWorkflowTimelines()),
    timezone: policy?.timezone ?? "Asia/Kolkata", policyVersion: policy?.version ?? 0,
    startedAt: input.startedAt.toISOString(), createdAt: input.at.toISOString(), createdById: input.actorId,
    evidenceIds: historical?.evidenceIds ?? [], provenance: historical ? "historical_recovery" : "activation" });
}

/** Evidence-only recovery inspection. No source or timing is written by this read. */
export async function readExecutionTimingRecovery(projectId: string, at: Date, session: ClientSession): Promise<
  { available: true; snapshot: ExecutionTimingSnapshot; fingerprint: string; reason: null } |
  { available: false; fingerprint: string; reason: string }
> {
  const project = await ProjectModel.findById(projectId).session(session).lean() as Row | null;
  try {
    if (!project || project.executionTiming || project.status === "completed") return { available: false,
      fingerprint: executionDigest({ timing: project?.executionTiming ?? null, status: project?.status ?? null }), reason: "The recorded execution timeline cannot be recovered in this state." };
    const startedAt = new Date(project.actualStartAt);
    if (!project.actualStartAt || !Number.isFinite(startedAt.getTime()) || startedAt > at) return conflict();
    const saved = await configurationAt(startedAt, session);
    const round = await historicalApprovedRound(projectId, startedAt, session);
    const policy = await ExecutionReportingPolicyModel.findOne({ projectId, effectiveAt: { $lte: startedAt } }).sort({ version: -1 }).session(session).lean() as Row | null;
    const snapshot = createExecutionTimingSnapshot({ estimateId: round.estimateId, estimateVersion: round.estimateVersion,
      estimateReviewRoundId: String(round._id), lineItems: round.estimateSnapshot.lineItems, configuration: saved.value,
      timezone: policy?.timezone ?? "Asia/Kolkata", policyVersion: policy?.version ?? 0, startedAt: startedAt.toISOString(),
      createdAt: at.toISOString(), createdById: "", provenance: "historical_recovery", evidenceIds: [...saved.evidenceIds, ...round.timingEvidenceIds] });
    if (snapshot.duration.status === "unavailable" || !snapshot.calculatedDueAt) return conflict();
    const { createdAt: _createdAt, createdById: _createdById, ...evidence } = snapshot;
    return { available: true, snapshot, fingerprint: executionDigest(evidence), reason: null };
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "EXECUTION_TIMING_REVIEW_REQUIRED") throw error;
    return { available: false, fingerprint: executionDigest({ projectId, start: project?.actualStartAt ?? null, review: true }), reason: error.message };
  }
}

/** Explicit, authorized setup only. GET paths never create or revise a baseline. */
export async function recoverExecutionTiming(projectId: string, actorId: string, at: Date, session: ClientSession): Promise<void> {
  await fenceExecutionTiming(session, at);
  const project = await ProjectModel.findById(projectId).session(session).lean() as Row | null;
  if (!project) return conflict();
  if (project.executionTiming) return;
  const recovered = await readExecutionTimingRecovery(projectId, at, session);
  if (!recovered.available) return conflict();
  const snapshot = { ...recovered.snapshot, createdById: actorId };
  const result = await ProjectModel.updateOne({ _id: projectId, actualStartAt: project.actualStartAt, executionTiming: { $exists: false } },
    { $set: { executionTiming: snapshot }, $inc: { estimationFenceEpoch: 1 } }, { session });
  if (result.matchedCount !== 1) return conflict();
}
