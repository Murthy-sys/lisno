const str = { type: "string" };
const id = { ...str, minLength: 1, maxLength: 160 };
const integer = { type: "integer", minimum: 0 };
const reason = { ...str, minLength: 3, maxLength: 2000 };
const evidence = { type: "array", maxItems: 12, uniqueItems: true, items: id };
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, required, properties });
const base = { expectedVersion: { ...integer, maximum: Number.MAX_SAFE_INTEGER - 1 }, idempotencyKey: { ...str, minLength: 8, maxLength: 128 }, sourceToken: { ...str, pattern: "^[a-f0-9]{64}$" } };
const command = (action: string, fields: Record<string, unknown>, optional: string[] = []) => object({ ...base, action: { ...str, enum: [action] }, ...fields }, [...Object.keys(base), "action", ...Object.keys(fields).filter(key => !optional.includes(key))]);
const weekdays = { type: "array", minItems: 0, maxItems: 6, uniqueItems: true, items: { type: "integer", minimum: 0, maximum: 6 } };
const holidays = { type: "array", uniqueItems: true, items: { type: "string", format: "date" } };
export const PM_WORKFLOW_SCHEMAS = {
  PMWorkflowQueryNotice: { type: "object", required: ["query", "assignedToName", "raisedByName", "history"], properties: { query: { type: "object", additionalProperties: true }, assignedToName: str, raisedByName: str, history: { type: "array", items: { $ref: "#/components/schemas/PMHistory" } } }, description: "Read-only query for the current assigned recipient, raiser or assigned PM; project membership alone does not grant access." },
  PMWorkflowCommand: { oneOf: [
    command("recover_execution_timing", { reason }),
    command("revise_schedule", { startDate: { ...str, format: "date" }, totalDays: { type: "integer", minimum: 6, maximum: 5840 }, calendarVersion: integer, reason }),
    command("acknowledge_handover", { comments: { ...str, maxLength: 2000 } }),
    command("save_checks", { answers: { type: "array", minItems: 1, maxItems: 200, items: object({ id, answer: { ...str, enum: ["pass", "fail"] }, remarks: { ...str, maxLength: 2000 }, evidenceIds: evidence }) } }),
    command("acknowledge_readiness", { comments: reason, evidenceIds: evidence }),
    command("sign_off", { comments: reason, evidenceIds: evidence }),
    command("create_query", { recordId: { ...str, pattern: "^pm-query-[A-Za-z0-9-]{8,100}$" }, title: { ...str, minLength: 1, maxLength: 300 }, description: reason,
      category: { ...str, enum: ["vendor", "design_clarification", "site_technical", "shortage", "blocker", "dependency"] }, assignedToId: id, priority: { ...str, enum: ["low", "normal", "high", "critical"] }, mandatory: { type: "boolean" }, evidenceIds: evidence, dependencyIds: { type: "array", maxItems: 100, uniqueItems: true, items: id }, sourceId: { ...str, minLength: 1, maxLength: 500, nullable: true } }),
    command("act_query", { queryId: id, queryVersion: { type: "integer", minimum: 1 }, status: { ...str, enum: ["open", "in_progress", "resolved", "closed"] }, remarks: reason, assignedToId: id, evidenceIds: evidence }, ["assignedToId"])
  ], description: "Assigned PM only. Runtime validation enforces source/CAS, evidence ownership, stage dependencies and immutable decision history. A stage sign-off does not complete the project." },
  PMWorkingCalendarUpdate: object({ expectedVersion: integer, timezone: str, excludedWeekdays: weekdays, holidays, reason }),
  PMWorkingCalendar: object({ version: integer, timezone: str, excludedWeekdays: weekdays, holidays, updatedAt: { ...str, format: "date-time", nullable: true }, updatedById: { ...str, nullable: true } }),
  PMWorkflowView: { type: "object", properties: { executionDurationEstimate: { $ref: "#/components/schemas/ExecutionDurationEstimate" } }, description: "Source-backed four-stage projection. Includes immutable plan revisions, actual events, source blockers, current checks, queries and allowed actions. Unrecorded historical data is explicit; GET performs no writes.", additionalProperties: true }
};
const json = (name: string) => ({ required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${name}` } } }, "x-lisno-schema-completeness": "exact" as const });
export const PM_WORKFLOW_REQUESTS = { "POST /projects/:projectId/pm/workflow": json("PMWorkflowCommand"), "PUT /admin/working-calendar": json("PMWorkingCalendarUpdate") };
export const PM_WORKFLOW_RESPONSES = { "GET /projects/:projectId/pm/workflow/queries/:queryId": "PMWorkflowQueryNotice", "GET /projects/:projectId/pm/workflow": "PMWorkflowView", "POST /projects/:projectId/pm/workflow": "PMWorkflowView", "GET /admin/working-calendar": "PMWorkingCalendar", "PUT /admin/working-calendar": "PMWorkingCalendar" };
