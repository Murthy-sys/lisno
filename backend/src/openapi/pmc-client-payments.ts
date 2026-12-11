const id = { type: "string" };
const money = { type: "integer", minimum: 0 };
const flag = { type: "boolean" };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const nullableId = { type: ["string", "null"] };
export const PMC_PAYMENT_SCHEMAS = {
  PmcClientOrderPaymentSummary: object({
    status: { type: "string", enum: ["available", "unavailable"] },
    awardedAmountPaise: { type: ["integer", "null"], minimum: 0 },
    paidPaise: { type: ["integer", "null"], minimum: 0 },
    pendingAcknowledgementPaise: { type: ["integer", "null"], minimum: 0 },
    balancePaise: { type: ["integer", "null"], minimum: 0 },
    nextPayableDate: { type: ["string", "null"], format: "date" },
    nextPayableStatus: { type: "string", enum: ["scheduled", "not_scheduled", "fully_paid", "unavailable"] }
  }),
  PmcScopeLine: object({ sourceLineItemKey: id, mainLineId: nullableId, mainLineName: id }),
  PmcClientScope: object({ approvedLines: { type: "array", items: ref("PmcScopeLine") },
    orders: { type: "array", items: object({ orderId: id, orderNumber: id, vendorId: id, vendorName: id,
      awardId: nullableId, scopeLines: { type: "array", items: ref("PmcScopeLine") }, requestCount: money, paymentSummary: ref("PmcClientOrderPaymentSummary") }) }, sourceAvailable: flag }),
  PmcPaymentBlocker: object({ code: id, message: id }),
  PmcPaymentReceipt: object({ id, version: money, amountPaise: money, paidOn: { type: "string", format: "date" }, method: { type: "string", enum: ["online", "upi"] }, reference: id, fileName: id, mimeType: id, submittedAt: id, acknowledgedAt: nullableId, acknowledgedById: nullableId, canAcknowledge: flag }),
  PmcPaymentRequest: object({ id, version: money, sourceDigest: id, projectId: id, projectName: id, vendorId: id, vendorName: id, orderId: id, orderNumber: id, orderRevisionId: id, milestoneId: id, milestoneName: id, itemNames: { type: "array", items: id }, dueDate: { type: "string", format: "date" }, amountPaise: money, pendingPaise: money, paidPaise: money, remainingPaise: money, availableToSubmitPaise: money, status: { type: "string", enum: ["requested", "awaiting_acknowledgement", "partially_paid", "acknowledged", "rejected"] }, approvalStatus: {type: "string", enum: ["pending", "approved", "rejected"]}, clientDecision: {anyOf: [{type: "null"}, object({decision: {type: "string", enum: ["approve", "reject"]}, actorId: id, decidedAt: id, reason: nullableId})]}, canApprove: flag, canReject: flag, canSubmit: flag, blockers: { type: "array", items: ref("PmcPaymentBlocker") }, receipts: { type: "array", items: ref("PmcPaymentReceipt") } }),
  PmcPaymentOpportunity: object({ orderId: id, orderRevisionId: id, orderNumber: id, vendorId: id, vendorName: id, sourceDigest: id, milestoneId: id, milestoneName: id, itemNames: { type: "array", items: id }, amountPaise: money, availableToRequestPaise: money, canRequest: flag, blockers: { type: "array", items: ref("PmcPaymentBlocker") } }),
  PmcDirectPaymentOpportunity: object({ orderId: id, orderRevisionId: id, orderNumber: id, vendorId: id, vendorName: id,
    sourceDigest: id, milestoneId: id, milestoneName: id, itemNames: { type: "array", items: id }, amountPaise: money,
    availableToSubmitPaise: money, requestId: nullableId, expectedVersion: { type: ["integer", "null"], minimum: 1 },
    canSubmit: flag, blockers: { type: "array", items: ref("PmcPaymentBlocker") } }),
  PmcPaymentsPage: object({ items: { type: "array", items: ref("PmcPaymentRequest") }, opportunities: { type: "array", items: ref("PmcPaymentOpportunity") }, total: money, limit: money, offset: money, clientScope: ref("PmcClientScope"), directOpportunities: { type: "array", items: ref("PmcDirectPaymentOpportunity") } }, ["items", "opportunities", "total", "limit", "offset"]),
  CreatePmcPaymentRequest: object({ orderId: id, orderRevisionId: id, milestoneId: id, sourceDigest: id, amountPaise: { type: "integer", minimum: 1 }, dueDate: { type: "string", format: "date" }, idempotencyKey: id }),
  DecidePmcPaymentRequest: object({expectedVersion: {type: "integer", minimum: 1}, sourceDigest: id, decision: {type: "string", enum: ["approve", "reject"]}, reason: {type: "string", maxLength: 2000}, idempotencyKey: id}, ["expectedVersion", "sourceDigest", "decision", "idempotencyKey"]),
  AcknowledgePmcPaymentReceipt: object({ expectedVersion: money, expectedRequestVersion: money, idempotencyKey: id })
};
const json = (name: string) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
export const PMC_PAYMENT_REQUESTS = {
  "POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts": { required: true, content: { "multipart/form-data": { schema: object({ receipt: { type: "string", format: "binary" }, orderRevisionId: id, milestoneId: id, requestId: id, expectedVersion: id, sourceDigest: id, amountPaise: id, paidOn: { type: "string", format: "date" }, method: { type: "string", enum: ["online", "upi"] }, reference: id, idempotencyKey: id }, ["receipt", "orderRevisionId", "milestoneId", "sourceDigest", "amountPaise", "paidOn", "method", "reference", "idempotencyKey"]) } } },
  "POST /client/projects/:projectId/pmc-payments/requests/:requestId/decision": json("DecidePmcPaymentRequest"),
  "POST /procurement/projects/:projectId/pmc-payments/requests": json("CreatePmcPaymentRequest"),
  "POST /vendor/pmc-payments/receipts/:receiptId/acknowledge": json("AcknowledgePmcPaymentReceipt"),
  "POST /client/projects/:projectId/pmc-payments/requests/:requestId/receipts": { required: true, content: { "multipart/form-data": { schema: object({ receipt: { type: "string", format: "binary" }, expectedVersion: id, sourceDigest: id, amountPaise: id, paidOn: { type: "string", format: "date" }, method: { type: "string", enum: ["online", "upi"] }, reference: id, idempotencyKey: id }) } } }
};
export const PMC_PAYMENT_RESPONSES = {
  "POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts": "PmcPaymentRequest",
  "POST /client/projects/:projectId/pmc-payments/requests/:requestId/decision": "PmcPaymentRequest",
  "GET /procurement/projects/:projectId/pmc-payments": "PmcPaymentsPage",
  "GET /client/projects/:projectId/pmc-payments": "PmcPaymentsPage",
  "GET /vendor/pmc-payments": "PmcPaymentsPage",
  "POST /procurement/projects/:projectId/pmc-payments/requests": "PmcPaymentRequest",
  "POST /client/projects/:projectId/pmc-payments/requests/:requestId/receipts": "PmcPaymentRequest",
  "POST /vendor/pmc-payments/receipts/:receiptId/acknowledge": "PmcPaymentRequest"
};
const page = [{ name: "orderId", in: "query", schema: id }, { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } }, { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } }];
export const PMC_PAYMENT_QUERIES = {
  "GET /procurement/projects/:projectId/pmc-payments": page,
  "GET /client/projects/:projectId/pmc-payments": page,
  "GET /vendor/pmc-payments": [...page, { name: "projectId", in: "query", schema: id }]
};
