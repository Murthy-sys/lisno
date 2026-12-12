import { PM_STAGES, PM_STAGE_LABELS, type PMWorkflowView } from "../../../../shared/projects/managerWorkflow";

/** Synthetic unrecorded workflow used by component regression tests. */
export function unrecordedWorkflow(projectId: string): PMWorkflowView {
  return { projectId, version: 0, sourceToken: "a".repeat(64), serverNow: "2026-12-12T10:00:00.000Z", availability: "unrecorded", historical: false,
    plan: null, originalPlan: null, planHistory: [], calendar: { version: 0, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [], updatedAt: null, updatedById: null },
    suggestedStartDate: null, suggestedTotalDays: null, deadlineWarnings: [],
    stages: PM_STAGES.map(key => ({ key, label: PM_STAGE_LABELS[key], status: "not_started", progress: null, plannedProgress: null, overdueDays: 0, blockers: [], actualStartedAt: null, actualCompletedAt: null, completedChecks: 0, requiredChecks: 0 })),
    handover: { available: false, submittedVersion: null, sourceToken: null, submittedBy: null, submittedAt: null, procurementAcknowledgedBy: null, procurementAcknowledgedAt: null, checks: [], documents: [], scope: [], blockers: [], acknowledgement: null },
    checks: [], readiness: null, signoff: null, queries: [], people: [], allowedActions: [], approvals: [], history: [] };
}
