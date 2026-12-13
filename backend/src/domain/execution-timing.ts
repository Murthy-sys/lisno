import type { ExecutionProjectCalculation } from "../contracts/vendor-execution.js";
import { WORKFLOW_TIMELINE_PERCENTAGES, calculateWorkflowTimelines } from "../contracts/workflow-timelines.js";
import type { ExecutionTimingSnapshot, ExecutionScheduleConstraints } from "../contracts/execution-timing.js";
import type { WorkflowTimelineConfiguration } from "../contracts/workflow-timelines.js";
import { calculateWorkflowCostingDuration, type DurationLine } from "./designer-custom-costing-duration.js";
import { designWorkdayCalendar } from "./designer-workday-countdown.js";
import { executionDigest, executionLocalDate } from "./vendor-execution.js";

export function createExecutionTimingSnapshot(input: {
  estimateId: string; estimateVersion: number; estimateReviewRoundId: string | null;
  lineItems: readonly DurationLine[]; configuration: WorkflowTimelineConfiguration;
  timezone: string; policyVersion: number; startedAt: string; createdAt: string; createdById: string;
  provenance?: ExecutionTimingSnapshot["provenance"]; evidenceIds?: string[];
}): ExecutionTimingSnapshot {
  const lines = input.lineItems.filter(line => line.included !== false).map(line => ({ ...line, included: true }));
  const result = calculateWorkflowCostingDuration({ lineItems: lines }, input.configuration, { phase: "execution", capCustomPercentage: true });
  const calendar = designWorkdayCalendar(input.timezone);
  const start = Date.parse(input.startedAt);
  const valid = calendar && Number.isFinite(start) && result.workdays !== null && Number.isSafeInteger(result.workdays * 86_400_000);
  const duration = valid ? { status: result.status, workdays: result.workdays } : { status: "unavailable" as const, workdays: null };
  return { schemaVersion: 1, revision: 1, estimateId: input.estimateId, estimateVersion: input.estimateVersion,
    estimateReviewRoundId: input.estimateReviewRoundId, sourceDigest: executionDigest(lines),
    configurationVersion: input.configuration.version, configurationBases: input.configuration.bases.map(row => ({ ...row })),
    band: result.band ?? null, column: result.column ?? null, projectValuePaise: result.projectValuePaise ?? null,
    customValuePaise: result.customValuePaise ?? null, duration, timezone: input.timezone, policyVersion: input.policyVersion,
    startedAt: input.startedAt, calculatedDueAt: valid ? new Date(calendar.advance(start, result.workdays! * 86_400_000)).toISOString() : null,
    createdAt: input.createdAt, createdById: input.createdById, provenance: input.provenance ?? "activation", evidenceIds: input.evidenceIds ?? [] };
}

/** Calendar dates use each obligation's timezone; timestamps remain unchanged for KPI. */
export function executionScheduleConstraints(input: {
  timing: ExecutionTimingSnapshot | null; actualStartAt: string | null; plannedEndAt: string | null;
  priority: { startedAt: string; originalDueAt: string; timezone: string; priority: string } | null;
  sourceAvailable: boolean; sourceIdentity: unknown; policyVersion: number; timezone: string; now: Date;
}): ExecutionScheduleConstraints {
  const { timing, priority } = input;
  const timezone = timing?.timezone ?? input.timezone;
  const date = (value: string | null | undefined, zone = timezone): string | null => {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    try { return executionLocalDate(new Date(value), zone); } catch { return null; }
  };
  const today = date(input.now.toISOString());
  const start = date(input.actualStartAt);
  const calculatedProjectDueDate = date(timing?.calculatedDueAt);
  const plannedProjectDueDate = date(input.plannedEndAt);
  const priorityDueDate = date(priority?.originalDueAt);
  const earliestStartDate = today && start ? [today, start].sort().at(-1)! : null;
  const deadlines = [calculatedProjectDueDate, plannedProjectDueDate, priorityDueDate].filter((v): v is string => v !== null);
  const latestFinishDate = deadlines.sort()[0] ?? null;
  const blockers: string[] = [];
  if (!input.sourceAvailable) blockers.push("The approved issued scope is unavailable. Ask Procurement to review the source.");
  if (!timing) blockers.push("Project execution timing needs setup. Ask the Project Manager to recover the approved timeline.");
  else if (timing.duration.status === "unavailable" || !calculatedProjectDueDate || !start || Date.parse(timing.startedAt) !== Date.parse(input.actualStartAt ?? ""))
    blockers.push("The approved execution duration is unavailable. Project timing requires review.");
  if (!priorityDueDate) blockers.push("The Main Line priority deadline is unavailable. Ask the Project Manager to review it.");
  if (!today || !start) blockers.push("Project start is unavailable. Project timing requires review.");
  if (earliestStartDate && latestFinishDate && earliestStartDate > latestFinishDate) blockers.push("The permitted execution window has expired. The original deadline requires an authorized review.");
  return { version: executionDigest({ timing, actualStartAt: input.actualStartAt, plannedEndAt: input.plannedEndAt,
      priority: priority ? { priority: priority.priority, startedAt: priority.startedAt, originalDueAt: priority.originalDueAt, timezone: priority.timezone } : null, source: input.sourceIdentity, policyVersion: input.policyVersion, timezone: input.timezone }),
    status: blockers.length ? "unavailable" : timing?.duration.status === "tentative" ? "tentative" : "ready",
    timezone, earliestStartDate, priorityDueDate, calculatedProjectDueDate, plannedProjectDueDate, latestFinishDate,
    workdays: timing?.duration.workdays ?? null, blockers };
}

export function scheduleBoundsError(constraints: ExecutionScheduleConstraints, startDate: string, finishDate: string): string | null {
  if (constraints.status === "unavailable") return constraints.blockers[0] ?? "Execution timing requires review.";
  if (!constraints.earliestStartDate || !constraints.latestFinishDate) return "Execution timing requires review.";
  if (startDate < constraints.earliestStartDate) return `Start date must be on or after ${constraints.earliestStartDate}.`;
  if (finishDate < startDate) return "Tentative completion must be on or after the start date.";
  if (finishDate > constraints.latestFinishDate) return `Completion must be on or before ${constraints.latestFinishDate}.`;
  return null;
}

/** Snapshot metadata is disclosed only when its saved row reproduces its duration. */
export function executionCalculation(timing: Record<string, any> | null | undefined): ExecutionProjectCalculation | null {
  if (!timing || !Array.isArray(timing.configurationBases) || !Number.isSafeInteger(timing.configurationVersion) || timing.configurationVersion < 0 ||
    typeof timing.estimateId !== "string" || !timing.estimateId || !Number.isSafeInteger(timing.estimateVersion) ||
    !WORKFLOW_TIMELINE_PERCENTAGES.includes(timing.column)) return null;
  try {
    const matrices = calculateWorkflowTimelines(timing.configurationBases);
    const row = timing.configurationBases.find((base: Record<string, any>) => base.bandId === timing.band);
    const index = WORKFLOW_TIMELINE_PERCENTAGES.indexOf(timing.column);
    const days = matrices.execution.find(base => base.bandId === timing.band)?.workdays[index];
    const maximum = matrices.execution.find(base => base.bandId === timing.band)?.workdays.at(-1);
    if (!row || !maximum || days !== timing.duration?.workdays || !["calculated", "tentative"].includes(timing.duration?.status)) return null;
    return { state: "scheduled", provenance: timing.provenance === "historical_recovery" ? "historical_recovery" : "activation",
      estimateId: timing.estimateId, estimateVersion: timing.estimateVersion, estimateReviewRoundId: timing.estimateReviewRoundId ?? null,
      configurationVersion: timing.configurationVersion, band: timing.band, column: timing.column,
      executionBaseWorkdays: row.executionWorkdays, maximumExecutionWorkdays: maximum,
      designWorkdays: matrices.design.find(base => base.bandId === timing.band)?.workdays[index] ?? null, startedAt: timing.startedAt };
  } catch { return null; }
}
