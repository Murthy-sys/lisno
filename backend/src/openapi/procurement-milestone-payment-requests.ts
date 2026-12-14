import { milestoneRequestStatuses } from "../domain/procurement-milestone-payment-requests.js";
const schema = { type: "object", additionalProperties: true };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
export const MILESTONE_REQUEST_SCHEMAS = { AdminInvoiceAssessmentRead: { ...schema, required: ["canEdit", "readOnlyReason", "order", "assessment"], properties: { canEdit: { type: "boolean", description: "Whether this scoped Admin request currently permits invoice review." }, readOnlyReason: { type: "string", nullable: true }, order: schema, assessment: { ...schema, nullable: true } } }, AdminInvoiceAssessmentInput: schema, AdminInvoiceAssessment: schema, MilestoneRequestRecord: schema, MilestoneRequestApproveRecord: schema, MilestoneRequestApproveRecordResult: schema, MilestoneRequestPreparation: schema, MilestoneRequestDetail: schema, ProcurementMilestonePaymentRequest: schema, ProcurementMilestonePaymentRequestsPage: schema, ProcurementMilestonePaymentRequestCommand: schema, ProcurementMilestonePaymentRequestDecision: schema };
export const MILESTONE_REQUEST_RESPONSES = {
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/decision": "ProcurementMilestonePaymentRequest",
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record": "MilestoneRequestApproveRecordResult",
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/record-payment": "MilestoneRequestApproveRecordResult",
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/record-payment": "MilestoneRequestApproveRecordResult",
  "GET /admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment": "AdminInvoiceAssessmentRead",
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment": "AdminInvoiceAssessment",
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record": "MilestoneRequestApproveRecordResult",
  "GET /procurement/projects/:projectId/milestone-payment-requests/preparation": "MilestoneRequestPreparation",
  "GET /procurement/projects/:projectId/milestone-payment-requests/:requestId": "MilestoneRequestDetail",
  "GET /finance/projects/:projectId/milestone-payment-requests/preparation": "MilestoneRequestPreparation",
  "GET /finance/projects/:projectId/milestone-payment-requests/:requestId": "MilestoneRequestDetail",
  "GET /admin/projects/:projectId/milestone-payment-requests/preparation": "MilestoneRequestPreparation",
  "GET /admin/projects/:projectId/milestone-payment-requests/:requestId": "MilestoneRequestDetail",

  "GET /procurement/projects/:projectId/milestone-payment-requests": "ProcurementMilestonePaymentRequestsPage",
  "GET /finance/projects/:projectId/milestone-payment-requests": "ProcurementMilestonePaymentRequestsPage",
  "GET /admin/projects/:projectId/milestone-payment-requests": "ProcurementMilestonePaymentRequestsPage",
  "GET /admin/milestone-payment-requests": "ProcurementMilestonePaymentRequestsPage",
  "POST /procurement/projects/:projectId/milestone-payment-requests": "ProcurementMilestonePaymentRequest",
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/decision": "ProcurementMilestonePaymentRequest"
};
export const MILESTONE_REQUEST_BODIES = {
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/decision": { required: true, content: { "application/json": { schema: ref("ProcurementMilestonePaymentRequestDecision") } } },
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record": { required: true, content: { "application/json": { schema: ref("MilestoneRequestApproveRecord") } } },
  "POST /finance/projects/:projectId/milestone-payment-requests/:requestId/record-payment": { required: true, content: { "application/json": { schema: ref("MilestoneRequestRecord") } } },
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/record-payment": { required: true, content: { "application/json": { schema: ref("MilestoneRequestRecord") } } },
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment": { required: true, content: { "application/json": { schema: ref("AdminInvoiceAssessmentInput") } } },
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record": { required: true, content: { "application/json": { schema: ref("MilestoneRequestApproveRecord") } } },
  "POST /procurement/projects/:projectId/milestone-payment-requests": { required: true, content: { "application/json": { schema: ref("ProcurementMilestonePaymentRequestCommand") } } },
  "POST /admin/projects/:projectId/milestone-payment-requests/:requestId/decision": { required: true, content: { "application/json": { schema: ref("ProcurementMilestonePaymentRequestDecision") } } }
};

const listParameters = [
  { name: "projectId", in: "query", required: false, schema: { type: "string" } },
  { name: "orderId", in: "query", required: false, schema: { type: "string" } },
  { name: "search", in: "query", required: false, description: "Case-insensitive literal search across project name, request vendor name and PO number before pagination.", schema: { type: "string", maxLength: 200 } },
  { name: "status", in: "query", required: false, description: "Canonical approval/payment status. Omit for all statuses.", schema: { type: "string", enum: [...milestoneRequestStatuses] } },
  { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 30 } },
  { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 } }
];
const pdfParameters = [
  { name: "requestRevisionId", in: "query", required: true, schema: { type: "string" } },
  { name: "preparationDigest", in: "query", required: false, schema: { type: "string", pattern: "^[a-f0-9]{64}$" } },
  { name: "sourceDigest", in: "query", required: false, schema: { type: "string", pattern: "^[a-f0-9]{64}$" } }
];
export const MILESTONE_REQUEST_QUERIES = {
  "GET /admin/projects/:projectId/milestone-payment-requests/:requestId/purchase-order.pdf": pdfParameters,
  "GET /finance/projects/:projectId/milestone-payment-requests/:requestId/purchase-order.pdf": pdfParameters,
  "GET /admin/milestone-payment-requests": listParameters,
  "GET /admin/projects/:projectId/milestone-payment-requests": listParameters,
  "GET /finance/projects/:projectId/milestone-payment-requests": listParameters,
  "GET /procurement/projects/:projectId/milestone-payment-requests": listParameters
};
