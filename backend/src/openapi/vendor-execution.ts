import { PROJECT_NUMBER_SCHEMA } from "./project-number.js";
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const text = { type: "string" };
const integer = { type: "integer", minimum: 0 };
const nullableText = { ...text, nullable: true };
const dateTime = { type: "string", format: "date-time" };
const date = { type: "string", format: "date" };
const ids = { type: "array", items: text };
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, required, properties });
const optionalMaterialRequirements = (schema: ReturnType<typeof object>) => ({
  ...schema, properties: { ...schema.properties, materialRequirements: { type: "array", items: ref("VendorMaterialRequirement") } }
});
const json = (name: string) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
const page = (name: string, extra: Record<string, unknown> = {}, optional: Record<string, unknown> = {}) => {
  const required = { items: { type: "array", items: ref(name) }, total: integer, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: integer, ...extra };
  return object({ ...required, ...optional }, Object.keys(required));
};
const actions = ["setup", "acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision", "report", "submit", "verify", "request_changes", "hold", "resume", "approve_report", "query_report", "reply_report"];
const updateType = { ...text, enum: ["started", "progress", "hold", "completed"] };
const checklist = object({ version: { type: "integer", enum: [1] }, scopeReviewed: { type: "boolean", enum: [true] }, requirementsReviewed: { type: "boolean", enum: [true] }, resourcesPlanned: { type: "boolean", enum: [true] } });
const checklistEvidence = object({ ...checklist.properties, actorId: text, acknowledgedAt: dateTime, orderId: text, orderRevision: integer, sourceLineItemKey: text, constraintsVersion: text });
const constraints = object({ version: text, status: { ...text, enum: ["ready", "tentative", "unavailable"] }, timezone: text,
  earliestStartDate: { ...date, nullable: true }, priorityDueDate: { ...date, nullable: true }, calculatedProjectDueDate: { ...date, nullable: true },
  plannedProjectDueDate: { ...date, nullable: true }, latestFinishDate: { ...date, nullable: true }, workdays: { ...integer, nullable: true }, blockers: ids });
const proposal = object({ startDate: date, finishDate: date, reason: nullableText, revision: integer, submittedAt: dateTime,
  submittedById: text, constraintsVersion: text, status: { ...text, enum: ["pending", "revision_requested"] },
  revisionRequest: { ...object({ actorId: text, requestedAt: dateTime, reason: text }), nullable: true } }, ["startDate", "finishDate", "reason"]);
const dateMode = { ...text, enum: ["reference", "schedule", "unavailable"] };
const referenceDates = object({ startDate: { ...date, nullable: true }, finishDate: { ...date, nullable: true }, updatedAt: dateTime, updatedById: text });
const command = object({ reportId: text, expectedReportRevision: integer, checklist, constraintsVersion: text, proposalRevision: { ...integer, minimum: 1 }, updateType, action: { ...text, enum: actions }, expectedVersion: integer, idempotencyKey: { ...text, minLength: 8, maxLength: 128 },
  note: { ...text, minLength: 1, maxLength: 2000 }, reason: { ...text, minLength: 1, maxLength: 2000 }, nextAction: { ...text, minLength: 1, maxLength: 2000 },
  progress: { type: "integer", minimum: 0, maximum: 100 }, status: { ...text, enum: ["not_started", "in_progress", "blocked"] }, startDate: { ...date, nullable: true }, finishDate: { ...date, nullable: true }, reviewDate: date, submissionId: text, imageIds: { ...ids, maxItems: 20, uniqueItems: true }
}, ["action", "expectedVersion", "idempotencyKey"]);
const policyFields = { timezone: text, reminderTime: { ...text, pattern: "^[0-2][0-9]:[0-5][0-9]$" }, deadlineTime: text, escalationTime: text, effectiveDate: date };
const priorityDeadline = object({ priority: { ...text, enum: ["p1", "p2", "p3"] }, startedAt: dateTime, originalDueAt: dateTime, timezone: text, completedAt: { ...dateTime, nullable: true }, status: { ...text, enum: ["on_track", "overdue", "completed_on_time", "completed_late"] } });
const counts = object(Object.fromEntries(["total", "open", "reported", "verified", "clientAccepted", "missing", "blocked", "overdue", "awaitingVerification", "setupRequired"].map(key => [key, integer])));
const reportReview = object({ state: { ...text, enum: ["pending", "approved", "queried", "reply_pending", "unreviewed"] }, revision: integer, history: { type: "array", items: object({ action: text, actorId: text, occurredAt: dateTime, note: text, imageIds: ids, revision: integer }) } });
const projectDeadline = object({ date: { ...date, nullable: true }, status: { ...text, enum: ["ready", "tentative", "unavailable"] }, timezone: text, workdays: { ...integer, nullable: true }, reason: nullableText });
const calculation = object({ state: { ...text, enum: ["scheduled", "awaiting_start", "review_required"] }, provenance: { ...text, enum: ["activation", "historical_recovery", "approved_preview"] }, estimateId: text, estimateVersion: integer, estimateReviewRoundId: nullableText, configurationVersion: integer, band: { ...text, enum: ["below_10_lakh", "10_to_15_lakh", "15_to_20_lakh", "20_to_25_lakh"] }, column: { ...integer, maximum: 30 }, executionBaseWorkdays: integer, maximumExecutionWorkdays: integer, designWorkdays: { ...integer, nullable: true }, startedAt: { ...dateTime, nullable: true } });
const disclosedProjectDeadline = { ...projectDeadline, properties: { ...projectDeadline.properties, calculation: { ...calculation, nullable: true } } };
const estimateCalculation = object(Object.fromEntries(Object.entries(calculation.properties).filter(([key]) => !["state", "provenance", "startedAt"].includes(key))));
export const EXECUTION_SCHEMAS = {
  ExecutionDurationEstimate: object({ status: { ...text, enum: ["ready", "tentative", "unavailable"] }, workdays: { ...integer, nullable: true }, reason: nullableText, calculation: { ...estimateCalculation, nullable: true } }),
  ExecutionCommand: { ...command, description: "Validated per action: acknowledgement requires all checklist declarations. Schedule-mode acknowledgement and proposal require dates and constraintsVersion atomically. Reference-mode dates are independently optional: omitted values preserve existing references and explicit null clears them; they never change deadlines or scheduling. Unavailable mode cannot acknowledge or edit dates; missing legacy checklist evidence must be collected. Confirmation and request_schedule_revision require exact proposalRevision and current constraintsVersion. Confirmation revalidates both dates against priority/project bounds; revision request requires a reason; reports require status, progress and note. Optional report updateType accepts started (in_progress at 0%, only before work starts), progress (in_progress with current photos), hold (blocked at unchanged progress with a reason), or completed (in_progress at 100% with current photos, atomically submitted for Project Manager verification). Typed progress may keep the same percentage; downward corrections require a reason. Legacy blocked reports require reason and nextAction; typed hold and ongoing reports require nextAction. Generic default report notes are rejected. Report approval/query/reply requires reportId and expectedReportRevision; query/reply requires note. Progress review never changes completion or deadlines. Typed progress requires explicit current-round imageIds. All completion submissions and verification require current-round photos; stored photo exemptions do not satisfy this requirement. The obsolete exempt_evidence action is rejected, including retries. Reviews require the exact submissionId. Every mutation checks current identity, source, role, scope and expectedVersion." },
  ExecutionPolicy: object({ projectId: text, version: integer, ...policyFields }),
  ExecutionPolicyUpdate: object({ ...policyFields, expectedVersion: integer, idempotencyKey: { ...text, minLength: 8, maxLength: 128 }, reason: { ...text, minLength: 1, maxLength: 2000 } }),
  ExecutionCounts: counts,
  VendorExecutionSummary: { ...object({ total: integer, inProgress: integer, acknowledged: integer, scheduled: integer }), description: "Vendor-scoped totals before search/status/attention filters and pagination. In Progress counts current in_progress status; Acknowledged counts recorded acknowledgedAt; Scheduled counts confirmed schedules only. Milestone counts may overlap." },
  ExecutionProjectMetadata: object({ executionDeadline: disclosedProjectDeadline, projectNumber: PROJECT_NUMBER_SCHEMA, id: text, name: text, status: { ...text, enum: ["planning", "active", "on_hold", "completed"] }, completionAuthority: { ...text, enum: ["legacy_staff", "vendor_client"] } }),
  ExecutionVendorReport: object({ imageIds: ids, review: reportReview, allowedActions: ids, updateType, eventId: text, executionRound: integer, reportedAt: dateTime, note: text, reason: nullableText, nextAction: nullableText, progress: { type: "integer", minimum: 0, maximum: 100 }, status: { ...text, enum: ["not_started", "in_progress", "blocked"] } }, ["eventId", "executionRound", "reportedAt", "note", "reason", "nextAction", "progress", "status"]),
  ExecutionDailyStatus: object({ localDate: date, dueAt: { ...dateTime, nullable: true }, state: { ...text, enum: ["not_due", "due", "on_time", "late", "missing", "exempt"] }, reportedAt: { ...dateTime, nullable: true } }),
  ExecutionWork: optionalMaterialRequirements(object({ dateMode, referenceDates: { ...referenceDates, nullable: true }, executionDeadline: disclosedProjectDeadline, reportReviewCounts: object({ pending: integer, queried: integer, replyPending: integer }), acknowledgementChecklist: { ...checklistEvidence, nullable: true }, scheduleConstraints: constraints, projectNumber: PROJECT_NUMBER_SCHEMA,
    ...Object.fromEntries(["id", "projectId", "projectName", "vendorId", "vendorName", "orderId", "orderNumber", "lineId", "sourceLineItemKey", "itemName", "roomName", "description", "legacyStatus", "latestNote"].map(key => [key, text])),
    ...Object.fromEntries(["scopeType", "mainBasketId", "mainBasketName", "subBasketId", "subBasketName", "mainLineId", "uomCode"].map(key => [key, nullableText])),
    orderRevision: integer, sourceAvailable: { type: "boolean" }, quantityMilliUnits: { ...integer, nullable: true }, originalTargetDate: { ...date, nullable: true }, timezone: text,
    priorityDeadline: { ...priorityDeadline, nullable: true },
    tracking: { ...text, enum: ["setup_required", "tracked", "legacy_review"] }, version: integer, executionRound: integer,
    status: { ...text, enum: ["assigned", "awaiting_schedule", "not_started", "in_progress", "blocked", "awaiting_verification", "site_verified", "awaiting_client", "changes_requested", "client_approved", "superseded"] }, progress: { type: "integer", minimum: 0, maximum: 100 },
    latestVendorReport: { allOf: [ref("ExecutionVendorReport")], nullable: true },
    latestReportAt: { ...dateTime, nullable: true }, acknowledgedAt: { ...dateTime, nullable: true },
    proposedSchedule: { ...proposal, nullable: true },
    schedule: { ...object({ startDate: date, finishDate: date, revision: integer, confirmedAt: dateTime, confirmedById: text }), nullable: true },
    reportingStartsOn: { ...date, nullable: true }, hold: { ...object({ reason: text, startedAt: dateTime, reviewDate: date }), nullable: true },
    submission: { ...object({ id: text, submittedAt: dateTime, note: text, imageIds: ids, version: integer }), nullable: true },
    verification: { ...object({ id: text, verifiedAt: dateTime, verifiedById: text, executionRound: integer }), nullable: true },
    evidenceExemption: { ...object({ reason: text, grantedById: text }), nullable: true, deprecated: true, description: "Always null. Photo exemptions are disabled; historical records remain available in audit history." }, imageIds: ids, daily: ref("ExecutionDailyStatus"), flags: ids,
    nextOwner: { ...text, enum: ["vendor", "site_manager", "program_manager", "client", "super_admin", "none"] }, allowedActions: { type: "array", items: { ...text, enum: actions } }, canSubmitToClient: { type: "boolean" }
  })),
  VendorProjectSummary: object({ projectId: text, projectName: text, projectNumber: PROJECT_NUMBER_SCHEMA, workCount: integer, counts: ref("ExecutionCounts") }),
  VendorProjectsPage: page("VendorProjectSummary"),
  VendorProjectDetail: page("ExecutionWork", { project: ref("VendorProjectSummary") }),
  ExecutionPage: page("ExecutionWork", { project: { allOf: [ref("ExecutionProjectMetadata")], nullable: true }, projectCounts: { allOf: [ref("ExecutionCounts")], nullable: true }, counts: ref("ExecutionCounts"), policy: { allOf: [ref("ExecutionPolicy")], nullable: true }, canManagePolicy: { type: "boolean" } }, { vendorSummary: ref("VendorExecutionSummary"), unissuedPriorityDeadlines: { type: "array", items: object({ id: text, mainLineId: text, sourceLineItemKey: text, itemName: text, roomName: text, priorityDeadline }) } }),
  ExecutionProject: object({ projectNumber: PROJECT_NUMBER_SCHEMA, id: text, name: text, status: text, counts: ref("ExecutionCounts") }),
  ExecutionDeliveryHealth: object({ schedulerEnabled: { type: "boolean" }, accessDeliveryEnabled: { type: "boolean" }, lastSchedulerSuccessAt: { ...dateTime, nullable: true }, lastSchedulerFailureCode: nullableText, pendingEmails: integer, failedEmails: integer }),
  ExecutionPortfolio: page("ExecutionProject", { deliveryHealth: { allOf: [ref("ExecutionDeliveryHealth")], nullable: true, description: "Super Admin only. Other roles receive null." } }),
  ExecutionHistoryEvent: object({ dateMode, referenceDates: { ...referenceDates, nullable: true }, acknowledgementChecklist: { ...checklistEvidence, nullable: true }, proposalRevision: { ...integer, nullable: true }, constraintsVersion: nullableText, updateType, id: text, assignmentId: text, action: text, actorId: text, occurredAt: dateTime, executionRound: integer, localDate: date, note: text, reason: nullableText, nextAction: nullableText, startDate: { ...date, nullable: true }, finishDate: { ...date, nullable: true }, reviewDate: { ...date, nullable: true }, progress: { ...integer, nullable: true }, status: nullableText }, ["id", "assignmentId", "action", "actorId", "occurredAt", "executionRound", "localDate", "note", "reason", "nextAction", "startDate", "finishDate", "reviewDate", "progress", "status"]),
  ExecutionReport: { allOf: [ref("ExecutionVendorReport")] },
  ExecutionReportPage: page("ExecutionReport"),
  ExecutionHistoryPage: page("ExecutionHistoryEvent"),
  ExecutionNotification: object({ reportTargets: { type: "array", items: object({ assignmentId: text, reportId: text }) }, id: text, projectId: text, projectName: text, kind: { ...text, enum: ["daily_reminder", "daily_escalation", "access_blocked", "verification_pending", "schedule_proposed", "schedule_approved", "schedule_revision_requested", "report_pending", "report_approved", "report_queried", "report_replied"] }, title: text, assignmentIds: ids, createdAt: dateTime, readAt: { ...dateTime, nullable: true }, deliveryStatus: text }),
  ExecutionNotificationPage: page("ExecutionNotification", { unreadCount: integer }),
  ExecutionNotificationRead: object({ readAt: dateTime }),
  VendorAccessRetry: object({ expectedVersion: { type: "integer", minimum: 1 }, idempotencyKey: { ...text, minLength: 8, maxLength: 128 } }),
};
export const EXECUTION_REQUESTS = {
  "POST /vendor/work/:assignmentId/execution": json("ExecutionCommand"),
  "POST /projects/:projectId/execution/:assignmentId": json("ExecutionCommand"),
  "PUT /projects/:projectId/execution-policy": json("ExecutionPolicyUpdate"),
  "POST /projects/:projectId/vendor-access/:intentId/retry": json("VendorAccessRetry")
};
export const EXECUTION_RESPONSES = {
  "GET /vendor/projects": "VendorProjectsPage", "GET /vendor/projects/:projectId": "VendorProjectDetail",
  "GET /vendor/work/execution": "ExecutionPage", "GET /execution/projects": "ExecutionPortfolio", "GET /projects/:projectId/execution": "ExecutionPage",
  "GET /execution/work/:assignmentId": "ExecutionWork", "GET /execution/work/:assignmentId/history": "ExecutionHistoryPage", "GET /execution/work/:assignmentId/reports": "ExecutionReportPage",
  "POST /vendor/work/:assignmentId/execution": "ExecutionWork", "POST /projects/:projectId/execution/:assignmentId": "ExecutionWork",
  "GET /projects/:projectId/execution-policy": "ExecutionPolicy", "PUT /projects/:projectId/execution-policy": "ExecutionPolicy",
  "GET /execution/notifications": "ExecutionNotificationPage", "POST /execution/notifications/:notificationId/read": "ExecutionNotificationRead",
  "GET /projects/:projectId/vendor-access": "VendorAccessPage", "POST /projects/:projectId/vendor-access/:intentId/retry": "VendorAccessPage"
};
const queries = [
  { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
  { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 } },
  ...["q", "vendorId", "status", "flag"].map(name => ({ name, in: "query", required: false, schema: text }))
];
export const EXECUTION_QUERIES: Record<string, Array<{ name: string; in: string; required: boolean; schema: Record<string, unknown>; description?: string }>> = Object.fromEntries(["GET /vendor/work/execution", "GET /execution/projects", "GET /projects/:projectId/execution", "GET /execution/work/:assignmentId/history", "GET /execution/notifications"].map(key => [key, key === "GET /execution/projects" ? [...queries, { name: "projectScope", in: "query", required: false, schema: { type: "string", enum: ["current", "all"], default: "all" } }] : key === "GET /vendor/work/execution" ? [...queries, { name: "sort", in: "query", required: false, description: "Optional global ordering before pagination. Due date uses confirmed finish, otherwise schedule-mode proposed finish; reference dates never affect ordering; unknown dates sort last in either direction, ties use assignment ID. Omitted sort retains existing ordering.", schema: { type: "string", enum: ["due_asc", "due_desc", "work_name_asc"] } }] : queries]));

EXECUTION_QUERIES["GET /vendor/projects"] = [
  { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
  { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: 1000000, default: 0 } },
  { name: "q", in: "query", required: false, schema: { type: "string", maxLength: 200 } },
  { name: "activity", in: "query", required: false, schema: { type: "string", enum: ["all", "active"], default: "all" } }
];
EXECUTION_QUERIES["GET /vendor/projects/:projectId"] = EXECUTION_QUERIES["GET /vendor/work/execution"]!.filter(query => query.name !== "vendorId");
EXECUTION_QUERIES["GET /execution/work/:assignmentId"] = [{ name: "projectId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 500 } }];

EXECUTION_QUERIES["GET /execution/work/:assignmentId/reports"] = [...queries.slice(0, 2), { name: "state", in: "query", required: false, schema: { ...text, enum: ["open", "pending", "approved", "queried", "reply_pending", "unreviewed"] } }, { name: "reportId", in: "query", required: false, schema: text }];
