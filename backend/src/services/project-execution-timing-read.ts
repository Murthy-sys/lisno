import { executionCalculation } from "../domain/execution-timing.js";
import type { ClientSession } from "mongoose";
import type { ExecutionDurationEstimate, ExecutionProjectDeadline } from "../contracts/vendor-execution.js";
import { WORKFLOW_TIMELINES_ID, calculateWorkflowTimelines, defaultWorkflowTimelines, type WorkflowTimelineConfiguration } from "../contracts/workflow-timelines.js";
import { calculateWorkflowCostingDuration } from "../domain/designer-custom-costing-duration.js";
import type { PMProject } from "../contracts/project-manager.js";
import { designWorkdayCalendar } from "../domain/designer-workday-countdown.js";
import { executionDigest, executionLocalDate } from "../domain/vendor-execution.js";
import { WorkflowTimelineConfigurationModel } from "../models/WorkflowTimelineConfiguration.js";
import { readPMApprovedSource } from "./project-manager/approved-source.js";
import { projectExecutionDeadline } from "./execution-report-reviews.js";
import { readExecutionTimingRecovery } from "./execution-timing.service.js";

type Row = Record<string, any>;

async function currentConfiguration(session: ClientSession, allowDefault = true, detail = false): Promise<WorkflowTimelineConfiguration | null> {
  const row = await WorkflowTimelineConfigurationModel.findById(WORKFLOW_TIMELINES_ID).session(session).lean();
  if (!row) return allowDefault ? defaultWorkflowTimelines() : null;
  if (detail && (!Number.isSafeInteger(row.version) || row.version < 1 || !Array.isArray(row.bases) ||
      row.bases.some((base: unknown) => !base || typeof base !== "object") || !row.createdAt || !row.updatedAt)) {
    throw new RangeError("Invalid saved timeline configuration.");
  }
  return { version: row.version, bases: row.bases, matrices: calculateWorkflowTimelines(row.bases),
    createdAt: new Date(row.createdAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString(), updatedById: row.updatedById };
}

const unavailableEstimate = (reason: string): ExecutionDurationEstimate => ({ status: "unavailable", workdays: null, reason, calculation: null });

/** A current estimate has no start/date and cannot replace historical timing evidence. */
async function legacyDurationEstimate(projectId: string, session: ClientSession, allowDefault: boolean): Promise<ExecutionDurationEstimate> {
  const approved = await readPMApprovedSource(projectId, session);
  const lines = approved.round?.estimateSnapshot?.lineItems;
  if (!approved.source || !Array.isArray(lines)) return unavailableEstimate("An approved estimate is required to calculate project duration.");
  const configuration = await currentConfiguration(session, allowDefault, allowDefault);
  if (!configuration) return unavailableEstimate("Save the Execution workdays configuration before calculating project duration.");
  const included = lines.filter((line: Row) => line.included !== false).map((line: Row) => ({ ...line, included: true }));
  const duration = calculateWorkflowCostingDuration({ lineItems: included }, configuration, { phase: "execution", capCustomPercentage: true });
  if (duration.workdays === null || !duration.band || duration.column === undefined)
    return unavailableEstimate("The approved estimate does not provide a supported project duration. Review its inputs and configured value band.");
  const metadata = executionCalculation({ ...approved.source, configurationVersion: configuration.version, configurationBases: configuration.bases,
    band: duration.band, column: duration.column, duration, startedAt: null });
  if (!metadata) return unavailableEstimate("The saved configuration cannot support a project duration calculation. Review the Execution workdays settings.");
  const { state: _state, provenance: _provenance, startedAt: _startedAt, ...calculation } = metadata;
  return { status: duration.status === "tentative" ? "tentative" : "ready", workdays: duration.workdays,
    reason: configuration.version === 0 ? null : "Current saved-configuration estimate from approved scope; this is not the original execution timeline.", calculation };
}

interface ProjectExecutionTimingRead {
  deadline: ExecutionProjectDeadline;
  durationEstimate?: ExecutionDurationEstimate;
  preview?: PMProject["executionPreview"];
  fingerprint: string;
  recoverable: boolean;
}

function previewDates(project: Row, timezone: string, at: Date, estimate: ExecutionDurationEstimate | null): PMProject["executionPreview"] {
  const start = project.actualStartAt;
  if (!(start instanceof Date) || !Number.isFinite(start.getTime()) || start > at) {
    return { estimate, startDate: null, finishDate: null, reason: "A verified execution start is required to estimate the finish." };
  }
  const calendar = designWorkdayCalendar(timezone);
  if (!calendar) return { estimate, startDate: null, finishDate: null, reason: "The execution timezone needs review." };
  const startDate = executionLocalDate(start, timezone);
  if (estimate?.workdays == null) return { estimate, startDate, finishDate: null, reason: null };
  const finish = calendar.advance(start.getTime(), estimate.workdays * 86_400_000);
  return { estimate, startDate, finishDate: executionLocalDate(new Date(finish), timezone), reason: null };
}

/** Only the PM overview may display a projected finish. No preview enters scheduling or recovery. */
export async function readProjectExecutionTiming(project: Row, timezone: string, session: ClientSession, at: Date, detail = false): Promise<ProjectExecutionTimingRead> {
  const saved = projectExecutionDeadline(project, timezone);
  const invalidReason = "The saved Execution workdays configuration is invalid and needs review.";
  const invalidSettings = (): ProjectExecutionTimingRead => {
    return { deadline: { ...saved, reason: invalidReason }, fingerprint: executionDigest({ invalidConfiguration: true }), recoverable: false,
      preview: previewDates(project, timezone, at, unavailableEstimate(invalidReason)) };
  };
  if (project.executionTiming || project.actualStartAt) {
    const id = String(project._id ?? project.id);
    const legacy = saved.status === "unavailable" && project.status !== "completed";
    let invalidConfiguration = false;
    const estimate = legacy ? await legacyDurationEstimate(id, session, detail).catch(error => {
      if (!detail || !(error instanceof RangeError)) throw error;
      invalidConfiguration = true;
      return unavailableEstimate(invalidReason);
    }) : undefined;
    // Read historical evidence independently, even if the current settings are malformed.
    const recovery = project.executionTiming ? null : await readExecutionTimingRecovery(id, at, session).catch(error => {
      if (!invalidConfiguration || !(error instanceof RangeError || error instanceof TypeError)) throw error;
      return { available: false, reason: invalidReason, fingerprint: executionDigest({ id, invalidConfiguration: true }) };
    });
    const deadline = recovery ? { ...saved, reason: recovery.available ? "The original execution timeline can be recovered from saved approval and configuration history." : recovery.reason } : saved;
    return { deadline, fingerprint: recovery?.fingerprint ?? executionDigest(project.executionTiming), recoverable: recovery?.available ?? false,
      ...(estimate && estimate.calculation?.configurationVersion !== 0 ? { durationEstimate: estimate } : {}),
      ...(detail && project.status !== "completed" ? { preview: previewDates(project, legacy ? timezone : saved.timezone, at, estimate ?? null) } : {}) };
  }
  if (project.status === "completed") return { deadline: saved, fingerprint: executionDigest({ status: project.status }), recoverable: false };
  const approved = await readPMApprovedSource(String(project._id ?? project.id), session);
  const configuration = await currentConfiguration(session, true, detail).catch(error => {
    if (!detail || !(error instanceof RangeError)) throw error;
    return null;
  });
  if (!configuration) return invalidSettings();
  const lines = approved.round?.estimateSnapshot?.lineItems;
  const fingerprint = executionDigest({ source: approved.source, lines: lines ?? null, configuration });
  if (!approved.source || !Array.isArray(lines)) return { deadline: { ...saved, reason: "An approved estimate is required to calculate execution duration. No deadline has been scheduled." }, fingerprint, recoverable: false };
  const included = lines.filter((line: Row) => line.included !== false).map((line: Row) => ({ ...line, included: true }));
  const result = calculateWorkflowCostingDuration({ lineItems: included }, configuration, { phase: "execution", capCustomPercentage: true });
  if (result.workdays === null || !result.band || result.column === undefined) return { deadline: { ...saved, reason: "The approved estimate does not provide a supported execution duration. Review the source and configured value band." }, fingerprint, recoverable: false };
  const metadata = executionCalculation({ ...approved.source, configurationVersion: configuration.version, configurationBases: configuration.bases,
    band: result.band, column: result.column, duration: result, startedAt: null });
  const deadline: ExecutionProjectDeadline = { date: null, status: result.status === "tentative" ? "tentative" : "ready", timezone,
    workdays: result.workdays, reason: "Estimated execution duration from the approved estimate. The deadline will be scheduled when execution starts.",
    calculation: metadata ? { ...metadata, state: "awaiting_start", provenance: "approved_preview", startedAt: null } : null };
  return { deadline, fingerprint, recoverable: false };
}
