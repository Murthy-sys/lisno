const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const id = { type: "string", minLength: 1, maxLength: 500 };
const amount = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: "Integer paise. Cash settlement is distinct from expense recognition." };
const version = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 };
const digest = { type: "string", pattern: "^[a-f0-9]{64}$" };
const envelope = { expectedVersion: version, sourceDigest: digest, idempotencyKey: { type: "string", pattern: "^[A-Za-z0-9_-]{8,128}$" } };
const dateTime = { type: "string", format: "date-time" };
const nullableDateTime = { ...dateTime, nullable: true };
const verificationRole = { type: "string", enum: ["designer", "procurement", "site_manager", "super_admin"] };
const verificationStage = { type: "string", enum: ["before_delivery", "after_delivery"] };
const materialVerificationRoot = "/projects/:projectId/procurement-lifecycle/material-verifications";
const issuedMaterialCheck = {
  id, stage: verificationStage, orderId: id, orderRevisionId: id, orderNumber: id, lineId: id, materialItemId: id,
  materialRevisionId: id, description: { type: "string" }, brandName: { type: "string", nullable: true },
  roomName: { type: "string" }, issuedAt: dateTime, targetDate: { type: "string", nullable: true },
  eligibleRoles: { type: "array", items: verificationRole, uniqueItems: true }
};
export const PROCUREMENT_LIFECYCLE_SCHEMAS = {
  AssignedInspectionTasks: { type: "array", items: { type: "object", additionalProperties: true,
    required: ["id", "projectId", "kind", "inspection"], properties: { id, projectId: id,
      kind: { type: "string", enum: ["scheduled_inspection"] }, inspection: { type: "object", additionalProperties: true,
        required: ["dueDate", "originalDueDate"], properties: { scopeId: id, scheduleId: id,
          dueDate: { type: "string", format: "date" }, originalDueDate: { type: "string", format: "date" } } } } } },
  AssignedInspectionEvidenceUpload: { type: "object", additionalProperties: false,
    required: ["entityId", "purpose", "scopeId", "scheduleId", "taskId"],
    properties: { entityId:id, purpose:{type:"string",enum:["inspection"]}, scopeId:id, scheduleId:id, taskId:id,
      mediaFiles:{type:"array",maxItems:12,items:{type:"string",format:"binary"}}, file:{type:"string",format:"binary"} } },
  ProcurementInspectionFollowupCommand: { type: "object", additionalProperties: false,
    required: ["expectedVersion", "sourceDigest", "idempotencyKey", "scopeId", "taskId"],
    properties: { ...envelope, scopeId: id, taskId: id, reason: {type:"string",minLength:1,maxLength:2000}, ownerId:id },
    description: "Escalation and reassignment require reason; reassignment also requires ownerId. Runtime per-action validation is authoritative." },

  ProcurementLifecycleItemScope: { type: "object", additionalProperties: false,
    required: ["id", "projectId", "estimateId", "estimateVersion", "estimateReviewRoundId", "sourceLineItemKey", "mainLineId", "basketId", "itemName", "roomId", "roomName"],
    properties: { id, projectId: id, estimateId: id, estimateVersion: version, estimateReviewRoundId: { ...id, nullable: true },
      sourceLineItemKey: id, mainLineId: { ...id, nullable: true }, basketId: id, itemName: { type: "string" }, roomId: { ...id, nullable: true }, roomName: { type: "string" } } },
  MaterialVerificationCommand: { type: "object", additionalProperties: false,
    required: ["expectedVersion", "sourceDigest", "idempotencyKey", "performedAt", "result", "remarks", "evidenceIds"],
    properties: { ...envelope, scopeId: id, performedAt: dateTime, result: { type: "string", enum: ["pass", "fail"] },
      remarks: { type: "string" }, evidenceIds: { type: "array", items: id }, correctionReason: { type: "string" },
      finding: { type: "object", required: ["ownerId", "dueAt"], additionalProperties: false, properties: { ownerId: id, dueAt: dateTime } } } },
  MaterialVerificationResult: { type: "object", additionalProperties: false,
    required: ["id", "check", "version", "actorId", "actorName", "actorRole", "performedAt", "recordedAt",
      "result", "remarks", "evidenceIds", "deliveryRecordedAt", "late", "correctionOf", "correctionReason", "findingId"],
    properties: { id, check: { type: "object", additionalProperties: false, required: Object.keys(issuedMaterialCheck), properties: issuedMaterialCheck },
      version, actorId: id, actorName: { type: "string" }, actorRole: verificationRole, performedAt: dateTime, recordedAt: dateTime,
      result: { type: "string", enum: ["pass", "fail"] }, remarks: { type: "string" }, evidenceIds: { type: "array", items: id },
      deliveryRecordedAt: nullableDateTime, late: { type: "boolean" }, correctionOf: { ...id, nullable: true },
      correctionReason: { type: "string", nullable: true }, findingId: { ...id, nullable: true } } },
  MaterialVerificationPage: { type: "object", additionalProperties: false, required: ["projectId", "sourceDigest", "total", "limit", "offset", "items", "findingOwners"],
    properties: { scope: ref("ProcurementLifecycleItemScope"), projectId: id, sourceDigest: digest, total: version, limit: version, offset: version,
      findingOwners: { type: "array", items: { type: "object", required: ["id", "name", "role"], additionalProperties: false,
        properties: { id, name: { type: "string" }, role: { type: "string" } } } },
      items: { type: "array", items: { type: "object", additionalProperties: false,
        required: [...Object.keys(issuedMaterialCheck), "deliveryRecordedAt", "version", "status", "late", "canRecord", "results"],
        properties: { ...issuedMaterialCheck, deliveryRecordedAt: nullableDateTime, version,
          status: { type: "string", enum: ["owners_required", "awaiting_delivery", "pending", "passed", "failed", "historical"] },
          late: { type: "boolean" }, canRecord: { type: "boolean" }, results: { type: "array", items: ref("MaterialVerificationResult") } } } } } },
  MaterialVerificationEvidenceUpload: { type: "object", additionalProperties: false,
    properties: { mediaFiles: { type: "array", maxItems: 12, items: { type: "string", format: "binary" } },
      file: { type: "string", format: "binary" } } },
  MaterialVerificationEvidence: { type: "object", required: ["items"], additionalProperties: false,
    properties: { items: { type: "array", items: { type: "object", additionalProperties: true } } } },
  ProcurementLifecycleCommand: { type: "object", required: ["expectedVersion", "sourceDigest", "idempotencyKey"], properties: {
    ...envelope, scopeId: id, scheduleId: id, taskId: id, action: { type: "string" }, reason: { type: "string", minLength: 3, maxLength: 2000 },
    orderId: id, amountPaise: amount, transactionId: id, vendorPaymentRequestId: { ...id, description: "Optional Finance-only link to an approved vendor request. One matching milestone; bounded by request remaining and canonical payment controls." }, supersedesReconciliationId: { ...id, description: "For Finance/Admin append-only opening corrections, the current opening reconciliation ID. The original record remains immutable; correction evidence and reason are required." },
    policy: { type: "object", additionalProperties: false, required: ["timezone", "reviewIntervalDays", "inspectionCount"], properties: { timezone: { type: "string" }, reviewIntervalDays: { type: "integer", minimum: 1, maximum: 7 }, inspectionCount: { type: "integer", enum: [2,3] } } }
  }, additionalProperties: true, description: "Endpoint-specific discriminated command. Runtime Zod schemas reject unknown fields and enforce role, version, source, evidence, money and priority invariants. Retry the identical payload with the same key; altered reuse returns 409. No command executes a bank transfer." },
  ProcurementLifecycleView: { type: "object", additionalProperties: true, description: "Current authorized project projection with server-derived blockers, allowedActions, immutable lineage and version/sourceDigest. Missing historical payment coverage is null, never a fabricated zero. Reads do not create records." },
  ProcurementLifecycleBlocker: { type: "object", required: ["code","message","tab"], properties: { code: id, message: { type: "string" }, tab: { type: "string", enum: ["vendors","payments","progress","handover","signoff"] }, entityId: id } },
  ProcurementLifecycleEvidenceUpload: { type: "object", required: ["entityId","purpose"], properties: { entityId: id, scopeId: id, scheduleId: id, taskId: id, purpose: { type: "string", enum: ["payment","inspection","handover"] }, mediaFiles: { type: "array", maxItems: 12, items: { type: "string", format: "binary" } }, file: { type: "string", format: "binary" } }, description: "Authenticated project/record-bound evidence. File signatures and limits are checked; no public storage URL is returned." },
  ProcurementLifecycleNotificationRead: { type: "object", additionalProperties: false, properties: {} },
  ProcurementInspectionScheduleCommand: { type: "object", additionalProperties: false,
    required: ["expectedVersion", "sourceDigest", "idempotencyKey", "intervalDays", "ownerId", "reason"],
    properties: { ...envelope, scopeId: id, intervalDays: { type: "integer", enum: [2, 3] }, ownerId: id, reason: { type: "string", minLength: 3, maxLength: 2000 } } }
};
export const PROCUREMENT_LIFECYCLE_REQUESTS: Record<string, unknown> = {
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/remind": {required:true,content:{"application/json":{schema:ref("ProcurementInspectionFollowupCommand")}}},
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/escalate": {required:true,content:{"application/json":{schema:ref("ProcurementInspectionFollowupCommand")}}},
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/reassign": {required:true,content:{"application/json":{schema:ref("ProcurementInspectionFollowupCommand")}}},
  "POST /inspector/projects/:projectId/procurement-lifecycle/inspections": {required:true,content:{"application/json":{schema:ref("ProcurementLifecycleCommand")}}},
  "POST /inspector/projects/:projectId/procurement-lifecycle/evidence": {required:true,content:{"multipart/form-data":{schema:ref("AssignedInspectionEvidenceUpload")}}},
  [`POST ${materialVerificationRoot}/:checkId/results`]: { required: true, content: { "application/json": { schema: ref("MaterialVerificationCommand") } } },
  [`POST ${materialVerificationRoot}/:checkId/evidence`]: { required: true, content: { "multipart/form-data": { schema: ref("MaterialVerificationEvidenceUpload") } } },
  "POST /procurement/projects/:projectId/lifecycle/setup": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/policy": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/reviews/actions": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/inspection-plan": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule": { required: true, content: { "application/json": { schema: ref("ProcurementInspectionScheduleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/inspections": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/inspections/:inspectionId/corrections": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/findings": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/handover/actions": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/readiness/actions": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/correction-requests": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/payments": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/payment-dates": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/evidence": { required: true, content: { "multipart/form-data": { schema: ref("ProcurementLifecycleEvidenceUpload") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payments": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-dates": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/evidence": { required: true, content: { "multipart/form-data": { schema: ref("ProcurementLifecycleEvidenceUpload") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-authorizations": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-reversals": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-reconciliation": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/retention": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-corrections": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payments": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-dates": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/evidence": { required: true, content: { "multipart/form-data": { schema: ref("ProcurementLifecycleEvidenceUpload") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-authorizations": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-reversals": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-reconciliation": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/retention": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-corrections": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement/projects/:projectId/lifecycle/payment-correction-requests": { required: true, content: { "application/json": { schema: ref("ProcurementLifecycleCommand") } } },
  "POST /procurement-lifecycle/notifications/:notificationId/read": { required: false, content: { "application/json": { schema: ref("ProcurementLifecycleNotificationRead") } } },
};
export const PROCUREMENT_LIFECYCLE_RESPONSES: Record<string, string> = {
  "GET /inspector/inspection-tasks": "AssignedInspectionTasks",
  "GET /inspector/projects/:projectId/procurement-lifecycle": "ProcurementLifecycleView",
  "GET /inspector/projects/:projectId/procurement-lifecycle/inspections": "ProcurementLifecycleView",
  "POST /inspector/projects/:projectId/procurement-lifecycle/inspections": "ProcurementLifecycleView",
  "POST /inspector/projects/:projectId/procurement-lifecycle/evidence": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/remind": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/escalate": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule/reassign": "ProcurementLifecycleView",
  [`GET ${materialVerificationRoot}`]: "MaterialVerificationPage",
  [`POST ${materialVerificationRoot}/:checkId/results`]: "MaterialVerificationResult",
  [`POST ${materialVerificationRoot}/:checkId/evidence`]: "MaterialVerificationEvidence",
  "GET /procurement/projects/:projectId/lifecycle": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/reviews": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/reviews/:roundId": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/inspections": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/handover": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/readiness": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/reviews": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/reviews/:roundId": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/inspections": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/handover": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/readiness": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/setup": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/policy": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/reviews/actions": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspection-plan": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspection-schedule": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspections": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/inspections/:inspectionId/corrections": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/findings": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/handover/actions": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/readiness/actions": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/correction-requests": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/payments": "ProcurementLifecycleView",
  "GET /procurement/projects/:projectId/lifecycle/payments/history": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/payments": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/payment-dates": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/evidence": "ProcurementLifecycleView",
  "GET /finance/projects/:projectId/procurement-lifecycle/payments": "ProcurementLifecycleView",
  "GET /finance/projects/:projectId/procurement-lifecycle/payments/history": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payments": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-dates": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/evidence": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-authorizations": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-reversals": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-reconciliation": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/retention": "ProcurementLifecycleView",
  "POST /finance/projects/:projectId/procurement-lifecycle/payment-corrections": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/payments": "ProcurementLifecycleView",
  "GET /admin/projects/:projectId/procurement-lifecycle/payments/history": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payments": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-dates": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/evidence": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-authorizations": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-reversals": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-reconciliation": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/retention": "ProcurementLifecycleView",
  "POST /admin/projects/:projectId/procurement-lifecycle/payment-corrections": "ProcurementLifecycleView",
  "POST /procurement/projects/:projectId/lifecycle/payment-correction-requests": "ProcurementLifecycleView",
  "GET /procurement-lifecycle/notifications": "ProcurementLifecycleView",
  "POST /procurement-lifecycle/notifications/:notificationId/read": "ProcurementLifecycleView",
  "GET /admin/procurement-lifecycle/health": "ProcurementLifecycleView",
};
export const PROCUREMENT_LIFECYCLE_QUERIES: Record<string, unknown[]> = {
  [`GET ${materialVerificationRoot}`]: [
    { in: "query", name: "stage", schema: verificationStage },
    { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 30 } },
    { in: "query", name: "offset", schema: { type: "integer", minimum: 0, default: 0 } }
  ],
  "GET /procurement/projects/:projectId/lifecycle/reviews": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /procurement/projects/:projectId/lifecycle/inspections": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /procurement/projects/:projectId/lifecycle/handover": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /admin/projects/:projectId/procurement-lifecycle/reviews": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /admin/projects/:projectId/procurement-lifecycle/inspections": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /admin/projects/:projectId/procurement-lifecycle/handover": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
  "GET /procurement/projects/:projectId/lifecycle/payments": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /procurement/projects/:projectId/lifecycle/payments/history": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /finance/projects/:projectId/procurement-lifecycle/payments": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /finance/projects/:projectId/procurement-lifecycle/payments/history": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /admin/projects/:projectId/procurement-lifecycle/payments": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /admin/projects/:projectId/procurement-lifecycle/payments/history": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}, {"in": "query", "name": "vendorId", "schema": {"type": "string"}}, {"in": "query", "name": "orderId", "schema": {"type": "string"}}],
  "GET /procurement-lifecycle/notifications": [{"in": "query", "name": "limit", "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, {"in": "query", "name": "offset", "schema": {"type": "integer", "minimum": 0, "default": 0}}],
};

for (const prefix of ["/procurement/projects/:projectId/lifecycle", "/finance/projects/:projectId/procurement-lifecycle", "/admin/projects/:projectId/procurement-lifecycle"]) {
  PROCUREMENT_LIFECYCLE_QUERIES[`GET ${prefix}/payments`]!.push({ in: "query", name: "status", schema: { type: "string", enum: ["overdue", "due_today", "upcoming", "paid", "setup_required"] } });
  PROCUREMENT_LIFECYCLE_QUERIES[`GET ${prefix}/payments/history`]!.push({ in: "query", name: "transactionId", schema: id });
  if (PROCUREMENT_LIFECYCLE_QUERIES[`GET ${prefix}/handover`]) PROCUREMENT_LIFECYCLE_QUERIES[`GET ${prefix}/handover`]!.push({ in: "query", name: "revisionId", schema: id });
}
PROCUREMENT_LIFECYCLE_QUERIES["GET /procurement-lifecycle/notifications"]!.push({ in: "query", name: "projectId", schema: id }, { in: "query", name: "unreadOnly", schema: { type: "boolean", default: false } });

// Inspection-only PM surface; runtime validation and canonical project assignment remain authoritative.
for (const suffix of ["", "/inspections", "/evidence", "/evidence/:evidenceId"]) {
  const source = `/procurement/projects/:projectId/lifecycle${suffix}`;
  const target = `/pm/projects/:projectId/procurement-lifecycle${suffix}`;
  for (const method of ["GET", "POST"]) {
    if ((method === "POST" && !["/inspections", "/evidence"].includes(suffix)) ||
        (method === "GET" && suffix === "/evidence")) continue;
    if (PROCUREMENT_LIFECYCLE_REQUESTS[`${method} ${source}`]) PROCUREMENT_LIFECYCLE_REQUESTS[`${method} ${target}`] = PROCUREMENT_LIFECYCLE_REQUESTS[`${method} ${source}`];
    if (PROCUREMENT_LIFECYCLE_RESPONSES[`${method} ${source}`]) PROCUREMENT_LIFECYCLE_RESPONSES[`${method} ${target}`] = PROCUREMENT_LIFECYCLE_RESPONSES[`${method} ${source}`]!;
    if (PROCUREMENT_LIFECYCLE_QUERIES[`${method} ${source}`]) PROCUREMENT_LIFECYCLE_QUERIES[`${method} ${target}`] = PROCUREMENT_LIFECYCLE_QUERIES[`${method} ${source}`]!;
  }
}

// Item operational readers accept an opaque approved-source occurrence, never a display name.
for (const prefix of ["/procurement/projects/:projectId/lifecycle", "/admin/projects/:projectId/procurement-lifecycle"]) {
  for (const suffix of ["/reviews", "/reviews/:roundId", "/inspections", "/handover"]) {
    const key = `GET ${prefix}${suffix}`;
    PROCUREMENT_LIFECYCLE_QUERIES[key] = [...(PROCUREMENT_LIFECYCLE_QUERIES[key] ?? []),
      { in: "query", name: "scopeId", schema: id, description: "Approved Main Line occurrence ID. Omit only for the explicit project/legacy view." }];
  }
}
PROCUREMENT_LIFECYCLE_QUERIES[`GET ${materialVerificationRoot}`]!.push({ in: "query", name: "scopeId", schema: id });
PROCUREMENT_LIFECYCLE_QUERIES["GET /pm/projects/:projectId/procurement-lifecycle/inspections"] =
  PROCUREMENT_LIFECYCLE_QUERIES["GET /procurement/projects/:projectId/lifecycle/inspections"]!;

for (const operation of [`POST ${materialVerificationRoot}/:checkId/evidence`, `GET ${materialVerificationRoot}/:checkId/evidence/:evidenceId`]) {
  PROCUREMENT_LIFECYCLE_QUERIES[operation] = [{ in: "query", name: "scopeId", schema: id }];
}

for (const suffix of ["", "/inspections"]) {
  PROCUREMENT_LIFECYCLE_QUERIES[`GET /inspector/projects/:projectId/procurement-lifecycle${suffix}`] = [
    { in: "query", name: "scopeId", required: true, schema: id }
  ];
}
