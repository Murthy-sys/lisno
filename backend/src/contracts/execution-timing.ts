import type { WorkflowTimelineBase, WorkflowTimelineBandId } from "./workflow-timelines.js";
import type { CustomCostingProjectDuration } from "./estimate-custom-costing.js";

/** Immutable project baseline, never recalculated by read paths. */
export interface ExecutionTimingSnapshot {
  schemaVersion: 1;
  revision: 1;
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  sourceDigest: string;
  configurationVersion: number;
  configurationBases: WorkflowTimelineBase[];
  band: WorkflowTimelineBandId | null;
  column: number | null;
  projectValuePaise: number | null;
  customValuePaise: number | null;
  duration: CustomCostingProjectDuration;
  timezone: string;
  policyVersion: number;
  startedAt: string;
  calculatedDueAt: string | null;
  createdAt: string;
  createdById: string;
  provenance: "activation" | "historical_recovery";
  evidenceIds: string[];
}

export interface ExecutionScheduleConstraints {
  version: string;
  status: "ready" | "tentative" | "unavailable";
  timezone: string;
  earliestStartDate: string | null;
  priorityDueDate: string | null;
  calculatedProjectDueDate: string | null;
  plannedProjectDueDate: string | null;
  latestFinishDate: string | null;
  workdays: number | null;
  blockers: string[];
}
