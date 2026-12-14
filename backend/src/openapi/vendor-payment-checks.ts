const text = { type: "string" };
const money = { type: "integer", minimum: 0 };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

export const VENDOR_PAYMENT_CHECK_SCHEMAS = {
  VendorPaymentCheck: { ...object({
    id: text, source: { type: "string", enum: ["pmc", "lisno"] }, payer: { type: "string", enum: ["client", "lisno"] },
    projectId: text, projectName: text, orderId: text, orderNumber: text, vendorId: text,
    amountPaise: money, paidAt: text, recordedAt: text, method: text, reference: text,
    mainLineScope: { type: "array", items: object({ orderLineId: text, mainLineId: { type: ["string", "null"] }, mainLineName: { type: ["string", "null"] }, itemName: text }) },
    milestones: { type: "array", items: object({ id: text, name: text, amountPaise: money }) },
    status: { type: "string", enum: ["pending", "acknowledged", "reversed", "unavailable"] },
    acknowledgedAt: { type: ["string", "null"] }, canAcknowledge: { type: "boolean" },
    blockers: { type: "array", items: object({ code: text, message: text }) },
    evidence: { type: "array", items: object({ id: text, fileName: text, mimeType: text }) },
    pmc: { anyOf: [{ type: "null" }, object({ requestId: text, expectedVersion: money, expectedRequestVersion: money })] }
  }), required: ["id", "source", "payer", "projectId", "projectName", "orderId", "orderNumber", "vendorId", "amountPaise", "paidAt", "recordedAt", "method", "reference", "milestones", "status", "acknowledgedAt", "canAcknowledge", "blockers", "evidence", "pmc"] },
  VendorPaymentChecksSummary: object({ totalAmountPaise: money, acknowledged: money, pending: money }),
  VendorPaymentChecksPage: { ...object({ items: { type: "array", items: ref("VendorPaymentCheck") }, total: money, limit: money, offset: money, summary: ref("VendorPaymentChecksSummary") }), required: ["items", "total", "limit", "offset"] },
  AcknowledgeVendorPayment: object({ idempotencyKey: { type: "string", minLength: 8, maxLength: 128, pattern: "^[A-Za-z0-9_-]+$" } })
};
export const VENDOR_PAYMENT_CHECK_REQUESTS = {
  "POST /vendor/payment-checks/:transactionId/acknowledge": { required: true, content: { "application/json": { schema: ref("AcknowledgeVendorPayment") } } }
};
export const VENDOR_PAYMENT_CHECK_RESPONSES = {
  "GET /vendor/payment-checks": "VendorPaymentChecksPage",
  "POST /vendor/payment-checks/:transactionId/acknowledge": "VendorPaymentCheck"
};
export const VENDOR_PAYMENT_CHECK_QUERIES = {
  "GET /vendor/payment-checks": [
    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    { name: "offset", in: "query", schema: { type: "integer", minimum: 0, maximum: 1_000_000, default: 0 } },
    { name: "status", in: "query", schema: { type: "string", enum: ["all", "pending", "acknowledged"], default: "all" } },
    { name: "search", in: "query", required: false, description: "Literal case-insensitive project, order or payment reference search.", schema: { type: "string", maxLength: 200 } }
  ]
};
