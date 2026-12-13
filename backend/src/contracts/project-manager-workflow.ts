import type { ExecutionProjectDeadline, ExecutionDurationEstimate } from "./vendor-execution.js";
/** Stage planning is independent of immutable execution deadlines and financial progress. */
export const PM_STAGES = ["handover", "mobilization", "execution", "quality"] as const;
export type PMStageKey = typeof PM_STAGES[number];
export const PM_STAGE_LABELS: Record<PMStageKey, string> = {
  handover: "Design Handover & Acknowledgement", mobilization: "Site Inspection & Mobilization",
  execution: "Execution, Procurement & Queries", quality: "Quality Inspection & Sign-off"
};
export type PMStageStatus = "not_started" | "in_progress" | "pending_acknowledgement" | "pending_review" | "blocked" | "completed" | "delayed";
export interface PMWorkingCalendar {
  version: number; timezone: string; excludedWeekdays: number[]; holidays: string[];
  updatedAt: string | null; updatedById: string | null;
}
export interface PMStageAllocation { key: PMStageKey; days: number; percentage: number; startDate: string; endDate: string; }
export interface PMStagePlan {
  id: string; revision: number; totalDays: number; requestedStartDate: string; effectiveStartDate: string;
  calendar: PMWorkingCalendar; stages: PMStageAllocation[]; createdAt: string; createdById: string; reason: string;
  sourceToken: string;
}
export interface PMWorkflowCheck {
  id: string; section: "inspection" | "mobilization" | "quality"; label: string; required: boolean;
  sourceLineItemKey?: string; answer: "pass" | "fail" | null; remarks: string; evidenceIds: string[];
  actorId: string | null; recordedAt: string | null;
}
export interface PMWorkflowDecision { actorId: string; actorName: string; at: string; sourceToken: string; comments: string; evidenceIds: string[]; }
export interface PMHandoverDocument { id: string; label: string; kind: string; href: string; }
export interface PMWorkflowHandover {
  available: boolean; submittedVersion: number | null; sourceToken: string | null;
  submittedBy: string | null; submittedAt: string | null; procurementAcknowledgedBy: string | null; procurementAcknowledgedAt: string | null;
  checks: Array<{ id: string; label: string; value: string }>;
  documents: PMHandoverDocument[]; scope: Array<{ id: string; label: string; detail: string }>;
  blockers: string[]; acknowledgement: PMWorkflowDecision | null;
}
export const PM_QUERY_CATEGORIES = ["vendor", "design_clarification", "site_technical", "shortage", "blocker", "dependency"] as const;
export interface PMWorkflowQuery {
  id: string; version: number; title: string; description: string; category: typeof PM_QUERY_CATEGORIES[number];
  raisedById: string; assignedToId: string; priority: "low" | "normal" | "high" | "critical";
  mandatory: boolean; status: "open" | "in_progress" | "resolved" | "closed";
  evidenceIds: string[]; dependencyIds: string[]; sourceId: string | null;
  resolutionRemarks: string | null; createdAt: string; resolvedAt: string | null;
}
export interface PMWorkflowStage {
  key: PMStageKey; label: string; status: PMStageStatus; progress: number | null;
  plannedProgress: number | null; overdueDays: number; blockers: string[];
  actualStartedAt: string | null; actualCompletedAt: string | null;
  completedChecks: number; requiredChecks: number;
}
export interface PMWorkflowView {
  projectId: string; version: number; sourceToken: string; serverNow: string;
  availability: "available" | "unrecorded" | "source_unavailable"; historical: boolean;
  plan: PMStagePlan | null; originalPlan: PMStagePlan | null; planHistory: PMStagePlan[];
  calendar: PMWorkingCalendar; suggestedStartDate: string | null; suggestedTotalDays: number | null;
  executionDeadline?: ExecutionProjectDeadline;
  executionDurationEstimate?: ExecutionDurationEstimate;
  deadlineWarnings: string[]; stages: PMWorkflowStage[]; handover: PMWorkflowHandover;
  checks: PMWorkflowCheck[]; readiness: PMWorkflowDecision | null; signoff: PMWorkflowDecision | null;
  queries: PMWorkflowQuery[]; people: Array<{ id: string; name: string; role: string }>;
  allowedActions: string[];
  approvals: Array<{ role: string; enabled: boolean; completed: boolean }>;
  history: Array<{ id: string; action: string; actorName: string; at: string; reason: string | null }>;
}
export interface PMWorkflowCommandBase { expectedVersion: number; idempotencyKey: string; sourceToken: string; }
export type PMWorkflowCommand = PMWorkflowCommandBase & (
  { action: "recover_execution_timing"; reason: string } |
  { action: "revise_schedule"; startDate: string; totalDays: number; calendarVersion: number; reason: string } |
  { action: "acknowledge_handover"; comments: string } |
  { action: "save_checks"; answers: Array<{ id: string; answer: "pass" | "fail"; remarks: string; evidenceIds: string[] }> } |
  { action: "acknowledge_readiness" | "sign_off"; comments: string; evidenceIds: string[] } |
  { action: "create_query"; recordId: string; title: string; description: string; category: typeof PM_QUERY_CATEGORIES[number]; assignedToId: string;
    priority: PMWorkflowQuery["priority"]; mandatory: boolean; evidenceIds: string[]; dependencyIds: string[]; sourceId: string | null } |
  { action: "act_query"; queryId: string; queryVersion: number; status: PMWorkflowQuery["status"]; remarks: string; assignedToId?: string; evidenceIds: string[] }
);
