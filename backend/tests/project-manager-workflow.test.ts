import { describe, expect, it } from "vitest";
import { INITIAL_WORKFLOW_CHECKS, pmWorkflowCommandSchema, workflowStatus } from "../src/domain/project-manager/workflow.js";

const base = { expectedVersion: 0, idempotencyKey: "workflow-test-key", sourceToken: "a".repeat(64) };
describe("Project Manager stage rules", () => {
  it("rejects short schedules, repeated answers and unsupported completion commands", () => {
    expect(pmWorkflowCommandSchema.safeParse({ ...base, action: "revise_schedule", startDate: "2026-12-14", totalDays: 5, calendarVersion: 0, reason: "Initial schedule" }).success).toBe(false);
    expect(pmWorkflowCommandSchema.safeParse({ ...base, action: "complete_stage", stage: "execution" }).success).toBe(false);
    const answer = { id: "inspection-physical", answer: "pass", remarks: "", evidenceIds: [] };
    expect(pmWorkflowCommandSchema.safeParse({ ...base, action: "save_checks", answers: [answer, answer] }).success).toBe(false);
  });
  it("uses stable mandatory checklist identities and explicit status precedence", () => {
    expect(new Set(INITIAL_WORKFLOW_CHECKS.map(check => check.id)).size).toBe(INITIAL_WORKFLOW_CHECKS.length);
    expect(INITIAL_WORKFLOW_CHECKS.filter(check => check.section === "inspection")).toHaveLength(10);
    expect(INITIAL_WORKFLOW_CHECKS.filter(check => check.section === "mobilization")).toHaveLength(8);
    expect(workflowStatus({ complete: true, blockers: ["Historical blocker"], overdue: true, started: true })).toBe("completed");
    expect(workflowStatus({ complete: false, blockers: ["Missing evidence"], overdue: true, started: true })).toBe("blocked");
    expect(workflowStatus({ complete: false, blockers: [], overdue: true, pending: "review", started: true })).toBe("delayed");
    expect(workflowStatus({ complete: false, blockers: [], overdue: false, pending: "acknowledgement", started: true })).toBe("pending_acknowledgement");
  });
});
