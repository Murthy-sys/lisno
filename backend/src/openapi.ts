import { MILESTONE_REQUEST_SCHEMAS, MILESTONE_REQUEST_RESPONSES, MILESTONE_REQUEST_BODIES, MILESTONE_REQUEST_QUERIES } from "./openapi/procurement-milestone-payment-requests.js";
import { VENDOR_PAYMENT_REQUEST_SCHEMAS, VENDOR_PAYMENT_REQUEST_BODIES, VENDOR_PAYMENT_REQUEST_RESPONSES } from "./openapi/vendor-payment-requests.js";
import { SIGNOFF_PAYMENT_SCHEMAS } from "./openapi/signoff-payments.js";
import { VENDOR_PAYMENT_CHECK_SCHEMAS, VENDOR_PAYMENT_CHECK_REQUESTS, VENDOR_PAYMENT_CHECK_RESPONSES, VENDOR_PAYMENT_CHECK_QUERIES } from "./openapi/vendor-payment-checks.js";
import { PMC_AWARD_SCHEMAS, PMC_AWARD_REQUESTS, PMC_AWARD_RESPONSES } from "./openapi/pmc-awards.js";
import { PMC_PAYMENT_SCHEMAS, PMC_PAYMENT_REQUESTS, PMC_PAYMENT_RESPONSES, PMC_PAYMENT_QUERIES } from "./openapi/pmc-client-payments.js";
import { PROPOSAL_SCOPE_REQUESTS, PROPOSAL_SCOPE_RESPONSES, PROPOSAL_SCOPE_SUMMARIES, PROPOSAL_SCOPE_SCHEMAS } from "./openapi/proposal-scope.js";
import { ESTIMATE_BRIEF_REQUESTS, ESTIMATE_BRIEF_RESPONSES, ESTIMATE_BRIEF_SUMMARIES, ESTIMATE_BRIEF_SCHEMAS } from "./openapi/estimate-brief.js";
import { ESTIMATE_CLAUDE_REQUESTS, ESTIMATE_CLAUDE_RESPONSES, ESTIMATE_CLAUDE_SUMMARIES, ESTIMATE_CLAUDE_SCHEMAS } from "./openapi/estimate-claude.js";
import { ITEM_REVIEW_SCHEMAS, ITEM_REVIEW_REQUESTS, ITEM_REVIEW_RESPONSES, ITEM_REVIEW_QUERIES, ITEM_REVIEW_SUMMARIES } from "./openapi/estimate-item-reviews.js";
import { CUSTOM_COSTING_SCHEMAS, CUSTOM_COSTING_REQUESTS, CUSTOM_COSTING_RESPONSES, CUSTOM_COSTING_QUERIES } from "./openapi/estimate-custom-costing.js";
import { PROCUREMENT_LIFECYCLE_SCHEMAS, PROCUREMENT_LIFECYCLE_REQUESTS, PROCUREMENT_LIFECYCLE_RESPONSES, PROCUREMENT_LIFECYCLE_QUERIES } from "./openapi/procurement-lifecycle.js";
import { EXECUTION_CHOICE_SCHEMAS } from "./openapi/project-execution-choice.js";
import { LEAD_FOLLOW_UP_LEAD_PROPERTIES, LEAD_FOLLOW_UP_RESPONSES, LEAD_FOLLOW_UP_SCHEMAS, LEAD_LIST_QUERY_PARAMETERS } from "./openapi/lead-follow-up.js";
import { LEAD_FLOOR_PLAN_READ_PROPERTY, LEAD_INITIATION_REQUEST_PROPERTIES, LEAD_INTAKE_METADATA_PROPERTIES, LEAD_SITE_COLUMN_PROPERTIES } from "./openapi/lead-intake.js";
import { LEAD_FLOOR_PLAN_OPERATIONS_WITHOUT_BODIES, LEAD_FLOOR_PLAN_REQUESTS, LEAD_FLOOR_PLAN_SCHEMAS, LEAD_FLOOR_PLAN_SUMMARIES, leadFloorPlanResponsesFor } from "./openapi/lead-floor-plan.js";
import { SALES_PERFORMANCE_SCHEMAS, SALES_PERFORMANCE_SUMMARIES, salesPerformanceResponsesFor } from "./openapi/sales-performance.js";
import { SHARE_SCHEMAS, SHARE_REQUESTS, SHARE_SUMMARIES, shareResponses, shareOpenRequest } from "./openapi/case-shares.js";
import { CASE_STUDY_SCHEMAS, CASE_STUDY_REQUESTS, CASE_STUDY_SUMMARIES, caseStudyResponsesFor, caseStudyParametersFor } from "./openapi/case-studies.js";
import { SALES_FEEDBACK_SCHEMAS, SALES_FEEDBACK_REQUESTS, SALES_FEEDBACK_SUMMARIES, salesFeedbackResponsesFor } from "./openapi/sales-feedback.js";
import { SALES_BENCHMARK_OPERATIONS_WITHOUT_BODIES, SALES_BENCHMARK_REQUESTS, SALES_BENCHMARK_SCHEMAS, SALES_BENCHMARK_SUMMARIES, salesBenchmarkResponsesFor } from "./openapi/sales-benchmarks.js";
import { WORKFLOW_TIMELINE_SCHEMAS } from "./openapi/workflow-timelines.js";
import { PM_WORKFLOW_SCHEMAS, PM_WORKFLOW_REQUESTS, PM_WORKFLOW_RESPONSES } from "./openapi/project-manager-workflow.js";
import { USER_LOCATION_MAX_LENGTH } from "./domain/user-location.js";
import { DESIGNER_ASSIGNMENT_SCHEMAS, DESIGNER_ASSIGNMENT_REQUESTS, DESIGNER_ASSIGNMENT_RESPONSES, DESIGNER_ASSIGNMENT_QUERIES } from "./openapi/designer-assignment.js";
import { ROOM_CATEGORIES } from "./domain/estimate-room-options.js";
import { PROJECT_NUMBER_SCHEMA } from "./openapi/project-number.js";
import { USER_RESPONSIBILITY_SCHEMAS } from "./openapi/user-responsibilities.js";
import { NATIVE_PLACE_MAX_LENGTH, TENTATIVE_BUDGET_MAX_LENGTH, PROJECT_LANGUAGES, PROJECT_CATEGORIES } from "./contracts/project-initiation.js";
import { PM_ESTIMATE_SCHEMAS, PM_ESTIMATE_REQUESTS, PM_ESTIMATE_RESPONSES, PM_ESTIMATE_QUERIES, PM_ESTIMATE_SUMMARIES } from "./openapi/project-manager-estimates.js";
import { ESTIMATE_DIMENSION_INPUT_UNITS, ESTIMATE_DIMENSION_QUANTITY_UNITS } from "./domain/estimate-dimensions.js";
import { ESTIMATE_TIER_SCHEMAS, ESTIMATE_TIER_REQUESTS, ESTIMATE_TIER_RESPONSES } from "./openapi/estimate-tiers.js";
import { ESTIMATE_COMPONENT_PRICING_SCHEMAS, ESTIMATE_COMPONENT_PRICING_REQUESTS, ESTIMATE_COMPONENT_PRICING_RESPONSES } from "./openapi/estimate-component-pricing.js";
import { KNOWLEDGE_MODE_TIERS, KNOWLEDGE_MODE_CONFIGURATION_SCOPES } from "./domain/ai-estimator-knowledge-mode-tiers.js";
import { MATERIAL_SELECTION_SCHEMAS } from "./openapi/material-selections.js";
import { DESIGN_REQUIREMENTS_SCHEMAS } from "./openapi/design-requirements.js";
import { VENDOR_BASKET_REQUEST_NOTIFICATION_SCHEMAS, VENDOR_BASKET_REQUEST_NOTIFICATION_RESPONSES, VENDOR_BASKET_REQUEST_NOTIFICATION_QUERIES, VENDOR_BASKET_REQUEST_NOTIFICATION_BODIES } from "./openapi/vendor-basket-request-notifications.js";
import { ESTIMATE_COLLABORATION_SCHEMAS, ESTIMATE_COLLABORATION_REQUESTS, ESTIMATE_COLLABORATION_RESPONSES } from "./openapi/estimate-collaboration.js";
import { QUOTATION_APPROVAL_PROPERTIES, QUOTATION_SCHEMAS, QUOTATION_REQUESTS, QUOTATION_RESPONSES } from "./openapi/quotation.js";
import { ESTIMATE_REVISION_SCHEMAS, ESTIMATE_REVISION_RESPONSES, ESTIMATE_REVISION_QUERIES } from "./openapi/estimate-revisions.js";
import { ESTIMATE_PROPOSAL_SCHEMAS } from "./openapi/estimate-proposal.js";
import { VENDOR_BASKET_PROPOSAL_SCHEMAS, VENDOR_BASKET_PROPOSAL_BODIES, VENDOR_BASKET_PROPOSAL_RESPONSES, VENDOR_BASKET_PROPOSAL_QUERIES } from "./openapi/vendor-basket-proposals.js";
import { ASK_LISNO_SCHEMAS } from "./openapi/ask-lisno.js";
import { VENDOR_ACCESS_SCHEMAS, VENDOR_ACCESS_REQUESTS, VENDOR_ACCESS_RESPONSES } from "./openapi/vendor-access.js";
import { EXECUTION_SCHEMAS, EXECUTION_REQUESTS, EXECUTION_RESPONSES, EXECUTION_QUERIES } from "./openapi/vendor-execution.js";
import { PROJECT_MANAGER_SCHEMAS, PROJECT_MANAGER_REQUESTS, PROJECT_MANAGER_RESPONSES, PROJECT_MANAGER_QUERIES, PROJECT_MANAGER_SUMMARIES, PROJECT_MANAGER_DESCRIPTIONS } from "./openapi/project-manager.js";
import { PROCUREMENT_VENDOR_SCHEMAS, PROCUREMENT_VENDOR_REQUESTS, PROCUREMENT_VENDOR_RESPONSES, PROCUREMENT_VENDOR_QUERIES } from "./openapi/procurement-vendor.js";
import { VENDOR_KPI_SCHEMAS, VENDOR_KPI_REQUESTS, VENDOR_KPI_RESPONSES } from "./openapi/vendor-kpi.js";
import { VENDOR_INDUCTION_SCHEMAS, VENDOR_INDUCTION_REQUESTS, VENDOR_INDUCTION_RESPONSES } from "./openapi/vendor-induction.js";
import { VENDOR_SUGGESTION_SCHEMAS, VENDOR_SUGGESTION_REQUESTS, VENDOR_SUGGESTION_RESPONSES } from "./openapi/project-vendor-suggestions.js";
import { PROJECT_PROCUREMENT_SCHEMAS, PROJECT_PROCUREMENT_REQUESTS, PROJECT_PROCUREMENT_RESPONSES, PROJECT_PROCUREMENT_ITEM_QUERY_PARAMETERS } from "./openapi/project-procurement.js";
import { PROJECT_PURCHASE_ORDER_SCHEMAS, PROJECT_PURCHASE_ORDER_REQUESTS, PROJECT_PURCHASE_ORDER_RESPONSES, PROJECT_PURCHASE_ORDER_QUERY_PARAMETERS } from "./openapi/project-purchase-orders.js";
import { PROJECT_PURCHASE_ORDER_REQUEST_SCHEMAS, PROJECT_PURCHASE_ORDER_REQUEST_REQUESTS, PROJECT_PURCHASE_ORDER_REQUEST_RESPONSES, PROJECT_PURCHASE_ORDER_REQUEST_QUERY_PARAMETERS } from "./openapi/project-purchase-order-requests.js";
import { PROCUREMENT_BASKET_TENDER_SCHEMAS, PROCUREMENT_BASKET_TENDER_REQUESTS, PROCUREMENT_BASKET_TENDER_RESPONSES } from "./openapi/procurement-basket-tender.js";
import { PROCUREMENT_BASKET_OPERATION_SCHEMAS, PROCUREMENT_BASKET_OPERATION_REQUESTS, PROCUREMENT_BASKET_OPERATION_RESPONSES,
  PROCUREMENT_BASKET_OPERATION_QUERIES } from "./openapi/procurement-basket-operations.js";
import { VENDOR_BASKET_REQUEST_SCHEMAS, VENDOR_BASKET_REQUEST_BODIES, VENDOR_BASKET_REQUEST_RESPONSES,
  VENDOR_BASKET_REQUEST_QUERIES } from "./openapi/vendor-basket-requests.js";
import { VENDOR_WORK_SCHEMAS, VENDOR_WORK_REQUESTS, VENDOR_WORK_RESPONSES, VENDOR_WORK_QUERY_PARAMETERS } from "./openapi/vendor-work.js";
import { PROJECT_COMPLETION_SCHEMAS, PROJECT_COMPLETION_REQUESTS, PROJECT_COMPLETION_RESPONSES, PROJECT_COMPLETION_QUERY_PARAMETERS } from "./openapi/project-completion.js";
import { SITE_COMPLETION_SCHEMAS, SITE_COMPLETION_REQUESTS, SITE_COMPLETION_RESPONSES } from "./openapi/site-completion.js";
import { DESIGN_WORKFLOW_ACTIONS } from "./domain/design-workflow-state.js";
import { CHAT_COMPONENT_SCHEMAS, CHAT_REQUEST_BODIES, CHAT_RESPONSE_SCHEMAS, CHAT_QUERY_PARAMETERS } from "./openapi/project-chat.js";
import {
  PERMISSION_CODES,
  REQUESTABLE_PROJECT_MODULES
} from "./domain/authorization.js";
import {
  DESIGN_PLAN_STATUSES,
  PROJECT_WORKFLOW_TASK_KINDS,
  PROJECT_WORKFLOW_TASK_STATUSES
} from "./domain/project-workflow.js";
import {
  FINANCE_EXPENSE_CLASSES,
  FINANCE_LEDGER_ENTRY_TYPES,
  MAX_FINANCE_AMOUNT_PAISE,
  PROJECT_DEADLINE_STATUSES,
  PROJECT_FINANCE_BUCKET_STATUSES,
  PROJECT_FINANCE_CURRENCY,
  PROJECT_FINANCE_TARGET_MARGIN_BPS
} from "./domain/project-finance.js";
import { ROLE_CODES, WORKER_ROLES } from "./domain/roles.js";
import {
  DASHBOARD_COMPARISON_METRIC_KEYS,
  DASHBOARD_KPI_AVAILABILITY,
  DASHBOARD_PROJECT_MODULES,
  DASHBOARD_PROJECT_MODULE_STATUSES,
  DASHBOARD_PROJECT_SORTS,
  DASHBOARD_RISK_REASON_CODES,
  DASHBOARD_RISK_FACTORS,
  DASHBOARD_RISK_LEVELS,
  DASHBOARD_WORKFORCE_ASSIGNMENT_STATES,
  DASHBOARD_WORKFORCE_CAPACITY_STATES,
  DASHBOARD_WORKFORCE_SORTS,
  SUPER_ADMIN_DASHBOARD_PERIOD_DAYS
} from "./contracts/super-admin-dashboard.js";
import { INVITABLE_ROLE_CODES } from "./domain/user-invitations.js";
import {
  HUMAN_JWT_OPERATION_LIST,
  splitHumanOperationKey,
  type HumanJwtMethod,
  type HumanJwtOperation,
  type HumanJwtOperationKeyShape
} from "./domain/route-operations.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_COMPONENT_SCHEMAS,
  AI_ESTIMATOR_KNOWLEDGE_OPERATION_SUMMARIES,
  AI_ESTIMATOR_KNOWLEDGE_PAGINATION_OPERATIONS,
  AI_ESTIMATOR_KNOWLEDGE_QUERY_PARAMETERS,
  AI_ESTIMATOR_KNOWLEDGE_REQUEST_BODIES,
  AI_ESTIMATOR_KNOWLEDGE_RESPONSE_SCHEMAS
} from "./openapi/ai-estimator-knowledge.js";
import { workerFailureCodes } from "./services/extraction-worker.service.js";

type OpenApiSchema = Readonly<Record<string, unknown>>;
type OpenApiParameter = Readonly<Record<string, unknown>>;
type OpenApiRequestBody = Readonly<Record<string, unknown>>;
type OpenApiResponse = Readonly<Record<string, unknown>>;

interface OpenApiOperation extends Record<string, unknown> {
  readonly tags: readonly string[];
  readonly summary: string;
  readonly operationId: string;
  readonly responses: Readonly<Record<string, OpenApiResponse>>;
}

type OpenApiPathItem = Record<string, OpenApiOperation>;

export interface LisnoOpenApiDocument {
  readonly openapi: "3.0.3";
  readonly info: Readonly<Record<string, unknown>>;
  readonly servers: readonly Readonly<Record<string, unknown>>[];
  readonly tags: readonly Readonly<Record<string, unknown>>[];
  readonly paths: Readonly<Record<string, OpenApiPathItem>>;
  readonly components: Readonly<Record<string, unknown>>;
}

const successEnvelopeSchema: OpenApiSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: { description: "Endpoint-specific response payload." }
  }
};

const jsonSuccessResponse: OpenApiResponse = {
  description: "Successful response.",
  content: {
    "application/json": { schema: successEnvelopeSchema }
  }
};

const standardProtectedErrors = {
  "400": { $ref: "#/components/responses/BadRequest" },
  "401": { $ref: "#/components/responses/AuthenticationRequired" },
  "403": { $ref: "#/components/responses/Forbidden" },
  "404": { $ref: "#/components/responses/NotFound" },
  "409": { $ref: "#/components/responses/Conflict" },
  "429": { $ref: "#/components/responses/TooManyRequests" },
  "500": { $ref: "#/components/responses/InternalError" }
} as const satisfies Readonly<Record<string, OpenApiResponse>>;

const genericJsonRequestBody: OpenApiRequestBody = {
  required: true,
  description:
    "This route validates a JSON object. Its exact legacy schema is not yet exported to OpenAPI; consult the route-specific validation errors when integrating.",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/GenericJsonObject" }
    }
  },
  "x-lisno-schema-completeness": "generic"
};

const requestBodiesByOperation: Readonly<Record<string, OpenApiRequestBody>> = {
  "POST /projects/:projectId/signoff-agreement/generate": { required: true, content: { "application/json": { schema: {
    type: "object", additionalProperties: false, required: ["sourceDigest"],
    properties: { sourceDigest: { type: "string", pattern: "^[a-f0-9]{64}$" } }
  } } } },
  "PUT /projects/:projectId/signoff-agreement": { required: true, content: { "multipart/form-data": { schema: {
    type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } }
  } } } },
  "POST /projects/:projectId/signoff-payments/:receiptId/decision": { required: true, content: { "application/json": { schema: {
    oneOf: [
      { type: "object", additionalProperties: false, required: ["decision"], properties: {
        decision: { type: "string", enum: ["verify"] }, purpose: { type: "string", enum: ["booking_advance", "other"], description: "Booking requires the linked client's current accepted agreement. Omission leaves purpose unclassified." }, reason: { type: "string", maxLength: 1000 }
      } },
      { type: "object", additionalProperties: false, required: ["decision", "reason"], properties: {
        decision: { type: "string", enum: ["reject"] }, reason: { type: "string", maxLength: 1000 }
      } }
    ]
  } } } },
  "POST /projects/:projectId/signoff-payments": { required: true, content: { "multipart/form-data": { schema: {
    type: "object", required: ["receipt", "amountPaise", "method", "paidOn", "reference", "sourceDigest"],
    properties: { receipt: { type: "string", format: "binary" }, amountPaise: { type: "string" },
      method: { type: "string", enum: ["online", "upi"] }, paidOn: { type: "string", format: "date" },
      reference: { type: "string" }, sourceDigest: { type: "string" },
      allocation: { type: "string", description: "JSON-encoded ReceiptAllocation containing estimateId, estimateVersion, estimateReviewRoundId and sourceLineItemKey. Required for new receipts; omission is accepted only for exact replay of a previously accepted unallocated receipt." } }
  } } } },
  "POST /projects/:projectId/design-plan/client-signoff": jsonRequest("ClientDesignSignoffCommand"),
  "POST /projects/:projectId/design-plan/signoff": jsonRequest("DesignSignoffCommand"),
  ...ESTIMATE_COLLABORATION_REQUESTS,
  ...QUOTATION_REQUESTS,
  ...ESTIMATE_TIER_REQUESTS,
  ...ESTIMATE_COMPONENT_PRICING_REQUESTS,
  "POST /client/ask-lisno": jsonRequest("AskLisnoRequest"),
  "POST /estimates/:estimateId/design-plan-documents/prepare": jsonRequest("PlanDocumentPrepare"),
  ...CHAT_REQUEST_BODIES,
  ...PROJECT_PROCUREMENT_REQUESTS,
  ...PROJECT_PURCHASE_ORDER_REQUESTS,
  ...PROJECT_PURCHASE_ORDER_REQUEST_REQUESTS,
  ...PROCUREMENT_BASKET_TENDER_REQUESTS,
  ...PROCUREMENT_BASKET_OPERATION_REQUESTS,
  ...VENDOR_BASKET_REQUEST_BODIES,
  ...VENDOR_BASKET_REQUEST_NOTIFICATION_BODIES,
  ...VENDOR_BASKET_PROPOSAL_BODIES,
  ...VENDOR_WORK_REQUESTS,
  ...EXECUTION_REQUESTS,
  ...PM_ESTIMATE_REQUESTS,
  ...PROJECT_MANAGER_REQUESTS,
  ...PM_WORKFLOW_REQUESTS,
  ...VENDOR_ACCESS_REQUESTS,
  ...PROJECT_COMPLETION_REQUESTS,
  ...PROCUREMENT_LIFECYCLE_REQUESTS,
  ...VENDOR_PAYMENT_REQUEST_BODIES,
  ...MILESTONE_REQUEST_BODIES,
  ...VENDOR_PAYMENT_CHECK_REQUESTS,
  ...PMC_PAYMENT_REQUESTS,
  ...PMC_AWARD_REQUESTS,
  ...SITE_COMPLETION_REQUESTS,
  ...VENDOR_SUGGESTION_REQUESTS,
  ...VENDOR_KPI_REQUESTS,
  ...VENDOR_INDUCTION_REQUESTS,
  ...PROPOSAL_SCOPE_REQUESTS,
  ...ESTIMATE_BRIEF_REQUESTS,
  ...ESTIMATE_CLAUDE_REQUESTS,
  ...ITEM_REVIEW_REQUESTS,
  ...CUSTOM_COSTING_REQUESTS,
  ...DESIGNER_ASSIGNMENT_REQUESTS,
  "PUT /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/draft": jsonRequest("MaterialSelectionRowPrepare"),
  "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/actions": jsonRequest("MaterialSelectionRowAction"),
  "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image": multipartRequest("MaterialSelectionRowImageUpload"),
  "DELETE /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image": jsonRequest("MaterialSelectionRowCommand"),
  "POST /projects/:projectId/material-selections": jsonRequest("MaterialSelectionAdd"),
  "POST /projects/:projectId/material-selections/:selectionId/image-draft": jsonRequest("MaterialSelectionCommand"),
  "PUT /projects/:projectId/material-selections/:selectionId/configured-draft": jsonRequest("MaterialSelectionConfigure"),
  "PUT /projects/:projectId/material-selections/:selectionId/draft": jsonRequest("MaterialSelectionDraft"),
  "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/actions": jsonRequest("MaterialSelectionAction"),
  "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image": multipartRequest("MaterialSelectionImageUpload"),
  "DELETE /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image": jsonRequest("MaterialSelectionCommand"),
  "POST /projects/:projectId/material-signoff/actions": jsonRequest("MaterialSignoffAction"),
  "POST /projects/:projectId/material-signoff/attachments": { required: true, content: { "multipart/form-data": { schema: {
    type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } }
  } } } },
  "PUT /material-signoff/templates": genericJsonRequestBody,
  "POST /material-signoff/templates/publish": genericJsonRequestBody,
  "POST /projects/:projectId/design-requirements/actions": jsonRequest("DesignRequirementAction"),
  "PATCH /leads/:leadId": jsonRequest("LeadUpdateInput"),
  "POST /leads/:leadId/activities": jsonRequest("LeadFollowUpInput"),
  "POST /leads/:leadId/estimate/submit": jsonRequest("EstimateSubmitInput"),
  "POST /leads/:leadId/estimate/sales-revision-request": jsonRequest("SalesEstimateRevisionRequest"),
  "DELETE /leads/:leadId/estimate/sales-revision-request": jsonRequest("SalesEstimateRevisionWithdrawal"),
  "PUT /leads/:leadId/estimate/designer-draft": jsonRequest("PrivateDesignerEstimateDraftSave"),
  "DELETE /leads/:leadId/estimate/designer-draft": jsonRequest("PrivateDesignerEstimateDraftDiscard"),
  "POST /estimate-revision-approvals/:requestId/decision": jsonRequest("EstimateExistingItemRevisionDecision"),
  "PUT /estimates/:estimateId/sales-design-handoff": jsonRequest("GenericJsonObject"),
  "POST /projects/:projectId/sales-design-handoff": jsonRequest("GenericJsonObject"),
  "POST /projects/:projectId/design-workflow/furniture-uoms": jsonRequest("FurnitureUomCreate"),
  "POST /projects/:projectId/design-workflow/actions": { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/DesignWorkflowActionRequest" } }, "multipart/form-data": { schema: { $ref: "#/components/schemas/DesignWorkflowActionRequest" } } } },
  "POST /auth/login": jsonRequest("LoginRequest"),
  "DELETE /admin/users/:userId": jsonRequest("ManagedUserDeletionRequest"),
  "PATCH /admin/users/:userId": jsonRequest("ManagedUserUpdateRequest"),
  "POST /admin/user-invitations": jsonRequest("CreateUserInvitationRequest"),
  "POST /auth/client-signup": jsonRequest("ClientSignupRequest"),
  "POST /auth/password-reset/request": jsonRequest("PasswordResetRequest"),
  "POST /auth/password-reset/inspect": jsonRequest("PasswordResetInspectRequest"),
  "POST /auth/password-reset/complete": jsonRequest("PasswordResetCompleteRequest"),
  "POST /auth/user-invitations/inspect": jsonRequest("InvitationInspectRequest"),
  "POST /auth/user-invitations/accept": jsonRequest("InvitationAcceptRequest"),
  "PUT /admin/workflow-timelines": jsonRequest("UpdateWorkflowTimelines"),
  "PUT /admin/project-initiation-defaults": jsonRequest("ProjectInitiationDefaultsUpdate"),
  "PUT /admin/projects/:projectId/sales-owner": jsonRequest("SalesAssignmentCommand"),
  "POST /admin/projects": jsonRequest("AdminProjectInitiationRequest"),
  "POST /admin/projects/:projectId/design-assignment": jsonRequest(
    "DesignerAssignmentRequest"
  ),
  "POST /estimates/:estimateId/assign": jsonRequest(
    "DesignerAssignmentRequest"
  ),
  "POST /estimates/:estimateId/designer-decision": jsonRequest(
    "EstimateDecisionRequest"
  ),
  "POST /client/estimates/:estimateId/decision": jsonRequest(
    "ClientEstimateDecisionRequest"
  ),
  "PUT /leads/:leadId/estimate": jsonRequest("EstimateInput"),
  "PUT /auth/me/profile-photo": multipartRequest("ProfilePhotoUploadRequest"),
  ...LEAD_FLOOR_PLAN_REQUESTS,
  ...SHARE_REQUESTS,
  ...CASE_STUDY_REQUESTS,
  ...SALES_FEEDBACK_REQUESTS,
  ...SALES_BENCHMARK_REQUESTS,
  "POST /estimates/:estimateId/design-uploads": multipartRequest("DesignLayoutUploadRequest"),
  "POST /estimates/:estimateId/design-renders/start": jsonRequest("StartDesignRendersRequest"),
  "POST /estimates/:estimateId/design-renders/send": jsonRequest("SendDesignRenderRequest"),
  "POST /client/design-render-rounds/:roundId/decision": jsonRequest("DesignRenderDecisionRequest"),
  "PATCH /estimate-design-uploads/:uploadId/layout-type": jsonRequest("DesignLayoutClassificationRequest"),
  "POST /tasks/:taskId/design-versions": multipartRequest(
    "FileUploadRequest"
  ),
  "POST /estimate-design-drawings/:drawingId/replacement": multipartRequest(
    "DrawingReplacementRequest"
  ),
  "POST /estimate-plan-change-requests/:requestId/replacement-upload": multipartRequest(
    "PlanRequestReplacementUploadRequest"
  ),
  "POST /admin/estimate-client-response-tasks/:roundId/decision":
    multipartRequest("EstimateProxyDecisionRequest"),
  "POST /admin/design-plan-response-tasks/:roundId/decision":
    multipartRequest("DesignPlanProxyDecisionRequest"),
  "POST /admin/design-plan-response-tasks/:roundId/email/retry": jsonRequest(
    "DesignPlanEmailRetryRequest"
  ),
  "PATCH /workflow-tasks/:taskId": jsonRequest(
    "WorkflowTaskProgressRequest"
  ),
  "POST /execution/worker-assignments/override": jsonRequest(
    "WorkerAssignmentOverrideRequest"
  ),
  "POST /execution/section-worker-assignments/override": jsonRequest(
    "SectionWorkerAssignmentOverrideRequest"
  ),
  "POST /finance/projects/:projectId/entries": jsonRequest(
    "FinanceLedgerEntryRequest"
  ),
  "POST /procurement/projects/:projectId/expenses": multipartRequest(
    "ProcurementExpenseRequest"
  ),
  "POST /estimates/:estimateId/client-email/retry": jsonRequest(
    "EstimateEmailRetryRequest"
  ),
  "POST /internal/extraction-jobs/:jobId/complete": jsonRequest(
    "ExtractionCompletionRequest"
  ),
  "POST /internal/extraction-jobs/:jobId/fail": jsonRequest(
    "ExtractionFailureRequest"
  ),
  ...AI_ESTIMATOR_KNOWLEDGE_REQUEST_BODIES,
  ...PROCUREMENT_VENDOR_REQUESTS
};

const operationsWithoutBodies = new Set<string>([
  "POST /project-manager/notifications/:notificationId/read",
  "PUT /daily-critical-tasks/:localDate/acknowledgment",
  "DELETE /auth/me/profile-photo",
  "PUT /notifications/:notificationId/read",
  ...LEAD_FLOOR_PLAN_OPERATIONS_WITHOUT_BODIES,
  ...SALES_BENCHMARK_OPERATIONS_WITHOUT_BODIES,
  "POST /estimate-design-uploads/:uploadId/retry",
  "POST /estimates/:estimateId/design-drawings/submit",
  "POST /design-versions/:versionId/retry-extraction",
  "POST /design-versions/:versionId/submit-sections",
  "POST /internal/extraction-jobs/claim",
  "POST /internal/extraction-jobs/:jobId/heartbeat",
  "POST /procurement/projects/:projectId/baskets/:basketId/awards/:awardId/share-intent"
]);

const responseSchemaByOperation: Readonly<Record<string, string>> = {
  "GET /projects/:projectId/signoff-payments": "SignoffPaymentsRead",
  "GET /projects/:projectId/material-signoff": "MaterialSignoffProjectView",
  "POST /projects/:projectId/material-signoff/actions": "MaterialSignoffProjectView",
  ...ESTIMATE_REVISION_RESPONSES,
  ...ESTIMATE_COLLABORATION_RESPONSES,
  ...QUOTATION_RESPONSES,
  ...ESTIMATE_TIER_RESPONSES,
  ...ESTIMATE_COMPONENT_PRICING_RESPONSES,
  "POST /client/ask-lisno": "AskLisnoResponse",
  "GET /estimation/catalogue": "EstimatorCataloguePage",
  "GET /estimation/catalogue/recommendations": "EstimatorCatalogueRecommendationRead",
  "GET /client/estimates": "ClientEstimateReviewList",
  "POST /client/estimates/:estimateId/decision": "ClientEstimateReviewItem",
  ...CHAT_RESPONSE_SCHEMAS,
  ...PROJECT_PROCUREMENT_RESPONSES,
  ...PROJECT_PURCHASE_ORDER_RESPONSES,
  ...PROJECT_PURCHASE_ORDER_REQUEST_RESPONSES,
  ...PROCUREMENT_BASKET_TENDER_RESPONSES,
  ...PROCUREMENT_BASKET_OPERATION_RESPONSES,
  ...VENDOR_BASKET_REQUEST_RESPONSES,
  ...VENDOR_BASKET_REQUEST_NOTIFICATION_RESPONSES,
  ...VENDOR_BASKET_PROPOSAL_RESPONSES,
  ...VENDOR_WORK_RESPONSES,
  ...EXECUTION_RESPONSES,
  ...PM_ESTIMATE_RESPONSES,
  ...PROJECT_MANAGER_RESPONSES,
  ...PM_WORKFLOW_RESPONSES,
  ...VENDOR_ACCESS_RESPONSES,
  ...PROJECT_COMPLETION_RESPONSES,
  ...PROCUREMENT_LIFECYCLE_RESPONSES,
  ...VENDOR_PAYMENT_REQUEST_RESPONSES,
  ...MILESTONE_REQUEST_RESPONSES,
  ...VENDOR_PAYMENT_CHECK_RESPONSES,
  ...PMC_PAYMENT_RESPONSES,
  ...PMC_AWARD_RESPONSES,
  "GET /procurement/dashboard": "ProcurementProjectsDashboard",
  ...SITE_COMPLETION_RESPONSES,
  ...VENDOR_SUGGESTION_RESPONSES,
  ...VENDOR_KPI_RESPONSES,
  ...VENDOR_INDUCTION_RESPONSES,
  "POST /auth/login": "AuthPayload",
  "POST /auth/client-signup": "AuthPayload",
  "POST /auth/password-reset/request": "PasswordResetAccepted",
  "POST /auth/password-reset/inspect": "PasswordResetAvailable",
  "POST /auth/password-reset/complete": "PasswordResetCompleted",
  "GET /auth/me": "PublicUser",
  "GET /projects": "NumberedProjectPage",
  "GET /client/project-summaries": "NumberedProjectPage",
  "GET /projects/:projectId": "NumberedProjectRead",
  "PUT /auth/me/profile-photo": "ProfilePhotoUserResult",
  "DELETE /auth/me/profile-photo": "ProfilePhotoUserResult",
  "DELETE /estimate-design-uploads/:uploadId": "EstimateDesignUploadDeleted",
  "POST /estimates/:estimateId/design-uploads": "EstimateDesignUpload",
  "POST /estimates/:estimateId/design-renders/start": "StartDesignRendersResponse",
  "POST /estimates/:estimateId/design-renders/send": "SendDesignRenderResponse",
  "GET /client/estimates/:estimateId/design-render": "OriginalDesignRenderReview",
  "POST /client/design-render-rounds/:roundId/decision": "OriginalDesignRenderReview",
  "PATCH /estimate-design-uploads/:uploadId/layout-type": "EstimateDesignUpload",
  "POST /estimate-plan-change-requests/:requestId/replacement-upload": "EstimateDesignUpload",
  "POST /estimate-design-uploads/:uploadId/retry": "EstimateDesignUpload",
  "GET /estimates/:estimateId/design-uploads": "EstimateDesignWorkspace",
  "GET /estimates/:estimateId/design-plan-documents": "PlanDocumentWorkspace",
  "POST /estimates/:estimateId/design-plan-documents/prepare": "PlanDocumentWorkspace",
  "GET /client/estimates/:estimateId/design-plan-documents": "PlanDocumentWorkspace",
  "GET /auth/authorization": "AuthorizationSnapshot",
  "GET /admin/sales-managers": "SalesManagerOptionPage",
  "GET /admin/users": "UserDirectoryPage",
  "GET /admin/users/:userId/responsibilities": "UserResponsibilitiesPage",
  "DELETE /admin/users/:userId": "ManagedUserDeletionResult",
  "PATCH /admin/users/:userId": "ManagedUserMutationResult",
  "GET /admin/user-invitations": "UserInvitationPage",
  "POST /admin/user-invitations": "UserInvitationItem",
  "POST /admin/user-invitations/:invitationId/resend": "UserInvitationItem",
  "POST /admin/user-invitations/:invitationId/revoke": "UserInvitationItem",
  "GET /admin/workflow-timelines": "WorkflowTimelineConfiguration",
  "PUT /admin/workflow-timelines": "WorkflowTimelineConfiguration",
  "GET /admin/project-initiation-defaults": "ProjectInitiationDefaults",
  "PUT /admin/project-initiation-defaults": "ProjectInitiationDefaults",
  "GET /admin/projects": "AdminProjectPage",
  "PUT /admin/projects/:projectId/sales-owner": "SalesAssignmentResult",
  "POST /admin/projects": "ProjectIntakeRecord",
  "GET /admin/projects/:projectId": "AdminProjectSummary",
  ...LEAD_FOLLOW_UP_RESPONSES,
  "GET /leads": "ProjectLeadPage",
  "POST /leads": "ProjectIntakeRecord",
  "PATCH /leads/:leadId": "ProjectIntakeRecord",
  "PUT /leads/:leadId/estimate": "NumberedEstimateRecord",
  "GET /leads/:leadId/estimate": "NullableNumberedEstimateRecord",
  "GET /leads/:leadId/estimate/designer-draft": "PrivateDesignerEstimateDraftView",
  "PUT /leads/:leadId/estimate/designer-draft": "PrivateDesignerEstimateDraftView",
  "DELETE /leads/:leadId/estimate/designer-draft": "PrivateDesignerEstimateDraftDiscardResult",
  "GET /estimates": "NumberedEstimateList",
  "GET /admin/designers": "DesignerOptionList",
  ...PROPOSAL_SCOPE_RESPONSES,
  ...ESTIMATE_BRIEF_RESPONSES,
  ...ESTIMATE_CLAUDE_RESPONSES,
  ...ITEM_REVIEW_RESPONSES,
  ...CUSTOM_COSTING_RESPONSES,
  ...DESIGNER_ASSIGNMENT_RESPONSES,
  "POST /admin/projects/:projectId/design-assignment": "DesignPlanTask",
  "GET /designer/design-plan-tasks": "DesignPlanTaskList",
  "GET /projects/:projectId/design-plan/client-signoff": "ClientDesignSignoffView",
  "POST /projects/:projectId/design-plan/client-signoff": "ClientDesignSignoffView",
  "POST /projects/:projectId/design-plan/signoff": "DesignSignoffView",
  "PUT /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/draft": "MaterialSelectionDetail",
  "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/actions": "MaterialSelectionDetail",
  "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image": "MaterialSelectionDetail",
  "DELETE /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image": "MaterialSelectionDetail",
  "GET /projects/:projectId/material-selections": "MaterialSelections",
  "GET /projects/:projectId/material-selections/available-main-lines": "MaterialSelectionCandidates",
  "POST /projects/:projectId/material-selections": "MaterialSelectionDetail",
  "POST /projects/:projectId/material-selections/:selectionId/image-draft": "MaterialSelectionDetail",
  "GET /projects/:projectId/material-selections/:selectionId": "MaterialSelectionDetail",
  "PUT /projects/:projectId/material-selections/:selectionId/configured-draft": "MaterialSelectionDetail",
  "PUT /projects/:projectId/material-selections/:selectionId/draft": "MaterialSelectionDetail",
  "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/actions": "MaterialSelectionDetail",
  "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image": "MaterialSelectionDetail",
  "DELETE /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image": "MaterialSelectionDetail",
  "GET /projects/:projectId/design-requirements": "DesignRequirements",
  "POST /projects/:projectId/design-requirements/actions": "DesignRequirements",
  "GET /projects/:projectId/design-workflow": "DesignWorkflow",
  "GET /projects/:projectId/status": "ProjectStatusSummary",
  "POST /leads/:leadId/estimate/sales-revision-request": "NumberedEstimateRecord",
  "DELETE /leads/:leadId/estimate/sales-revision-request": "NumberedEstimateRecord",
  "GET /estimate-revision-approvals": "EstimateExistingItemRevisionList",
  "POST /estimate-revision-approvals/:requestId/decision": "EstimateExistingItemRevision",
  "GET /sales-design-handoffs": "SalesDesignHandoffTaskPage",
  "GET /estimates/:estimateId/sales-design-handoff": "GenericJsonObject",
  "PUT /estimates/:estimateId/sales-design-handoff": "GenericJsonObject",
  "GET /projects/:projectId/sales-design-handoff": "GenericJsonObject",
  "POST /projects/:projectId/sales-design-handoff": "GenericJsonObject",
  "GET /projects/:projectId/design-workflow/furniture-uoms": "FurnitureUomOptions",
  "POST /projects/:projectId/design-workflow/furniture-uoms": "FurnitureUomCreateResult",
  "POST /projects/:projectId/design-workflow/actions": "DesignWorkflowActionResult",
  "GET /design-workflow/payment-confirmations": "DesignWorkflowPaymentConfirmations",
  "GET /admin/design-plan-response-tasks": "DesignPlanReviewTaskList",
  "POST /admin/design-plan-response-tasks/:roundId/decision":
    "DesignPlanReviewTask",
  "POST /admin/design-plan-response-tasks/:roundId/email/retry":
    "DesignPlanReviewTask",
  "GET /admin/workers": "WorkerAssignmentOptionList",
  "GET /admin/projects/:projectId/workflow-tasks": "ProjectWorkflowTaskList",
  "GET /admin/projects/:projectId/section-assignments":
    "ProjectWorkflowSectionAssignmentList",
  "POST /execution/worker-assignments/override": "ProjectWorkflowTask",
  "POST /execution/section-worker-assignments/override":
    "ProjectWorkflowSectionAssignment",
  "GET /finance/projects": "ProjectFinanceBucketPage",
  "GET /finance/projects/:projectId": "ProjectFinanceBucket",
  "GET /finance/projects/:projectId/entries": "FinanceLedgerEntryPage",
  "POST /finance/projects/:projectId/entries": "PostFinanceEntryResult",
  "GET /procurement/projects": "ProcurementProjectList",
  "POST /procurement/projects/:projectId/expenses": "PostFinanceEntryResult",
  "GET /workflow-tasks": "ProjectWorkflowTaskList",
  "PATCH /workflow-tasks/:taskId": "ProjectWorkflowTask",
  "GET /admin/dashboard/overview": "SuperAdminDashboardOverview",
  "GET /admin/dashboard/projects": "SuperAdminDashboardProjectPage",
  "GET /admin/dashboard/workforce": "SuperAdminDashboardWorkforcePage",
  ...AI_ESTIMATOR_KNOWLEDGE_RESPONSE_SCHEMAS,
  ...PROCUREMENT_VENDOR_RESPONSES
};

const pdfOperations = new Set<string>([
  "GET /projects/:projectId/quotation/draft/pdf",
  "POST /projects/:projectId/estimate-tier-comparison/pdf",
  "POST /leads/:leadId/estimate/tier-comparison/pdf",
  "GET /estimates/:estimateId/revisions/:revisionId/pdf",
  "GET /estimates/:estimateId/pdf",
  "GET /client/estimates/:estimateId/pdf",
  "GET /admin/estimate-client-response-tasks/:roundId/pdf",
  "GET /procurement/projects/:projectId/baskets/:basketId/awards/:awardId/work-order.pdf"
]);

const imageOperations = new Set<string>([
  "GET /design-source-pages/:pageId/image",
  "GET /design-section-revisions/:revisionId/image",
  "GET /estimate-design-source-pages/:pageId/image",
  "GET /estimate-design-revisions/:revisionId/image",
  "GET /client/estimate-plan-pages/:pageId/thumbnail",
  "GET /client/estimate-plan-pages/:pageId/current-image",
  "GET /estimate-plan-pages/:pageId/current-image"
]);

const attachmentOperations = new Set<string>([
  "GET /estimates/:estimateId/design-plan-documents/:documentId/pdf",
  "GET /client/estimates/:estimateId/design-plan-documents/:documentId/pdf",
  "GET /design-versions/:versionId/download",
  "GET /admin/estimate-client-response-tasks/:roundId/proof",
  "GET /admin/design-plan-response-tasks/:roundId/attachments/:attachmentIndex",
  "GET /admin/design-plan-response-tasks/:roundId/proof",
  "GET /projects/:projectId/design-workflow/history/:eventId/proof",
  "GET /projects/:projectId/design-workflow/history/:eventId/media/:mediaId",
  "GET /procurement/projects/:projectId/entries/:entryId/document",
  "GET /finance/projects/:projectId/entries/:entryId/document",
  "GET /internal/extraction-jobs/:jobId/source"
]);

const multipartOperations = new Set<string>([
  "POST /client/projects/:projectId/pmc-payments/requests/:requestId/receipts",
  "PUT /projects/:projectId/signoff-agreement",
  "POST /projects/:projectId/signoff-payments",
  "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image",
  "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image",
  "POST /projects/:projectId/pm/evidence/:entityId",
  "POST /admin/ai-estimator-knowledge/vendors/msme-certificate-uploads",
  "POST /admin/ai-estimator-knowledge/vendors/:id/msme-certificate-uploads",
  "PUT /admin/ai-estimator-knowledge/vendors/:id/photo",
  "PUT /auth/me/profile-photo",
  "POST /projects/:projectId/chat/attachments",
  "POST /estimates/:estimateId/design-uploads",
  "POST /tasks/:taskId/design-versions",
  "POST /estimate-design-drawings/:drawingId/replacement",
  "POST /estimate-plan-change-requests/:requestId/replacement-upload",
  "POST /admin/estimate-client-response-tasks/:roundId/decision",
  "POST /admin/design-plan-response-tasks/:roundId/decision",
  "POST /procurement/projects/:projectId/expenses"
]);

const storedAttachmentContentTypes = [
  "application/octet-stream",
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/tiff",
  "image/heic"
] as const;

const operationSummaries: Readonly<Record<string, string>> = {
  "GET /estimates/:estimateId/revisions": "List immutable estimate publications available to the current staff workspace reader",
  "GET /estimates/:estimateId/revisions/:revisionId": "Read a saved estimate revision without applying current Configuration",
  "GET /estimates/:estimateId/revisions/:revisionId/pdf": "Download the selected revision's original stored PDF",
  ...PM_ESTIMATE_SUMMARIES,
  ...PROJECT_MANAGER_SUMMARIES,
  "GET /estimation/catalogue": "Read the estimator Main Basket catalogue",
  "GET /estimation/catalogue/recommendations": "Read selected catalogue Main Line recommendations",
  "GET /health": "Check API health",
  "GET /procurement/vendor-kpis/:vendorId": "Read vendor profile and KPI assessments",
  "PUT /procurement/vendor-kpis/:vendorId/procurement": "Save Procurement's official vendor assessment",
  "POST /procurement/vendor-kpis/:vendorId/requests": "Email the outstanding vendor KPI and induction forms together",
  "POST /vendor-kpi/inspect": "Inspect a vendor self-assessment link",
  "POST /vendor-kpi/submit": "Submit a vendor self-assessment",
  "GET /procurement/vendor-inductions/:vendorId": "Read vendor induction, activation gates, and review history",
  "PUT /procurement/vendor-inductions/:vendorId/draft": "Save a versioned vendor induction draft",
  "POST /procurement/vendor-inductions/:vendorId/publish": "Publish a vendor induction questionnaire",
  "POST /procurement/vendor-inductions/:vendorId/requests": "Email a one-time vendor induction request",
  "POST /procurement/vendor-inductions/:vendorId/reviews": "Approve vendor induction or request changes",
  "POST /procurement/vendor-inductions/:vendorId/reopen": "Reopen an approved vendor induction",
  "POST /vendor-induction/inspect": "Inspect a vendor induction link",
  "POST /vendor-induction/submit": "Submit vendor induction answers",
  "POST /auth/login": "Sign in and issue a JWT",
  "POST /auth/client-signup": "Retired public Client signup",
  "POST /auth/password-reset/request": "Request password-reset instructions",
  "POST /auth/password-reset/inspect": "Inspect a password-reset link",
  "POST /auth/password-reset/complete": "Choose a new password",
  "GET /auth/me": "Read the current user",
  "PUT /auth/me/profile-photo": "Upload or replace the current user's profile photo",
  "DELETE /auth/me/profile-photo": "Remove the current user's profile photo",
  ...LEAD_FLOOR_PLAN_SUMMARIES,
  ...PROPOSAL_SCOPE_SUMMARIES,
  ...ESTIMATE_BRIEF_SUMMARIES,
  ...ESTIMATE_CLAUDE_SUMMARIES,
  ...ITEM_REVIEW_SUMMARIES,
  ...SALES_PERFORMANCE_SUMMARIES,
  ...SHARE_SUMMARIES,
  ...CASE_STUDY_SUMMARIES,
  ...SALES_FEEDBACK_SUMMARIES,
  ...SALES_BENCHMARK_SUMMARIES,
  "GET /users/:userId/profile-photo": "Read a visible user's profile photo",
  "GET /auth/authorization": "Read the current authorization snapshot",
  "POST /auth/user-invitations/inspect": "Inspect a staff invitation",
  "POST /auth/user-invitations/accept": "Accept a staff invitation",
  "GET /admin/projects": "List projects for Admin or Super Admin",
  "GET /admin/workflow-timelines": "Read Super Admin Design and Execution workday scenarios",
  "PUT /admin/workflow-timelines": "Save timeline base workdays with version checking",
  "GET /admin/project-initiation-defaults": "Read the configured default Project Manager",
  "PUT /admin/project-initiation-defaults": "Set the global Project Manager default as Super Admin",
  "POST /admin/projects": "Initiate a project with its Sales owner and configured Project Manager",
  "GET /admin/sales-managers": "List active Sales Managers available for project initiation",
  "PUT /admin/projects/:projectId/sales-owner": "Assign Sales responsibility as Super Admin without changing historical attribution",
  "GET /admin/projects/:projectId": "Read Admin project details",
  "GET /admin/designers": "List assignable Designers",
  "POST /admin/projects/:projectId/design-assignment":
    "Retired immediate assignment: returns 409 DESIGNER_ACCEPTANCE_REQUIRED",
  "GET /designer/design-plan-tasks": "List the current Designer's plan work",
  "GET /projects/:projectId/signoff-agreement": "Read the current and accepted project agreements",
  "PUT /projects/:projectId/signoff-agreement": "Publish an approved project agreement PDF",
  "POST /projects/:projectId/signoff-agreement/generate": "Generate or reuse the current project agreement",
  "POST /projects/:projectId/signoff-agreement/accept": "Record Client acceptance of the current agreement",
  "GET /projects/:projectId/signoff-agreement/:documentId/pdf": "Download an authorized agreement PDF",
  "GET /projects/:projectId/signoff-payments": "Read the project payment status and authorized receipt history",
  "POST /projects/:projectId/signoff-payments": "Submit proof of a Client payment",
  "GET /projects/:projectId/signoff-payments/:receiptId/file": "Download authorized payment evidence",
  "POST /projects/:projectId/signoff-payments/:receiptId/decision": "Verify or reject a submitted payment",
  "GET /projects/:projectId/design-plan/client-signoff": "Read Client design signoff",
  "POST /projects/:projectId/design-plan/client-signoff": "Sign off the current approved design as the linked Client",
  "POST /projects/:projectId/design-plan/signoff": "Sign off the current Client-approved design as its responsible Designer",
  "GET /admin/estimate-client-response-tasks/:roundId":
    "Read the estimate response task. A null assignedAdmin indicates shared Super Admin ownership.",
  "GET /admin/design-plan-response-tasks":
    "List design-plan Client response tasks",
  "GET /admin/design-plan-response-tasks/:roundId/attachments/:attachmentIndex":
    "Download a submitted design-plan attachment",
  "POST /admin/design-plan-response-tasks/:roundId/decision":
    "Record a Client-proxy design-plan decision with proof",
  "POST /admin/design-plan-response-tasks/:roundId/email/retry":
    "Retry failed design-plan email delivery",
  "GET /workflow-tasks": "List role-specific execution tasks",
  "PATCH /workflow-tasks/:taskId": "Update execution-task progress",
  "GET /admin/workers": "List active Procurement and trade assignees",
  "GET /admin/projects/:projectId/workflow-tasks":
    "Monitor a project's workflow tasks",
  "POST /execution/worker-assignments/override":
    "Assign, reassign, or unassign Procurement and trade execution work",
  "GET /finance/projects": "List authorized project finance buckets",
  "GET /finance/projects/:projectId": "Read project budget and margin position",
  "GET /finance/projects/:projectId/entries": "List project spending and overheads",
  "POST /finance/projects/:projectId/entries": "Record project spending or overhead",
  "GET /procurement/projects/:projectId/items": "List project procurement items",
  "GET /procurement/uoms": "List active procurement UOM options",
  "GET /procurement/vendors": "List current saved Configuration vendors and readiness",
  "GET /procurement/suggestion-projects": "List authorized Design-approved vendor suggestion projects",
  "GET /procurement/projects/:projectId/vendor-suggestions": "List current-source vendor suggestions",
  "POST /procurement/projects/:projectId/vendor-suggestions": "Suggest a vendor as the assigned Sales Manager",
  "PATCH /procurement/projects/:projectId/vendor-suggestions/:suggestionId": "Edit, withdraw or reinstate a vendor suggestion",
  "POST /procurement/vendors": "Create or reuse a saved Configuration vendor",
  "GET /procurement/projects/:projectId/items/:itemId": "Read a project procurement item",
  "POST /procurement/projects/:projectId/items": "Create a project procurement item",
  "PATCH /procurement/projects/:projectId/items/:itemId": "Update a project procurement item with version checking",
  "DELETE /procurement/projects/:projectId/items/:itemId": "Remove an uncommitted project procurement item with an audit reason",
  "GET /procurement/projects/:projectId/purchase-order-preparation": "Review current procurement item quantities and backend-derived section totals before GST",
  "GET /procurement/projects/:projectId/purchase-order-requests": "List project-wide purchase order approval requests",
  "GET /procurement/projects/:projectId/purchase-order-requests/:requestId": "Read immutable project-wide purchase order request history",
  "POST /procurement/projects/:projectId/purchase-order-requests/quote": "Calculate a read-only section, vendor, and project quote before submission",
  "POST /procurement/projects/:projectId/purchase-order-requests": "Submit all eligible project procurement items for one Super Admin decision",
  "GET /admin/purchase-order-requests/pending": "List pending project-wide purchase order requests",
  "POST /admin/purchase-order-requests/:requestId/decision": "Approve all vendor orders atomically, request changes, or reject a project purchase order request",
  "GET /procurement/projects/:projectId/purchase-orders": "List project purchase orders",
  "GET /procurement/projects/:projectId/purchase-orders/:orderId": "Read a project purchase order and revisions",
  "POST /procurement/projects/:projectId/purchase-orders": "Create a purchase order draft",
  "PATCH /procurement/projects/:projectId/purchase-orders/:orderId": "Revise a purchase order draft",
  "POST /procurement/projects/:projectId/purchase-orders/:orderId/submit": "Submit a purchase order revision to Super Admin",
  "POST /procurement/projects/:projectId/purchase-orders/:orderId/decision": "Decide a submitted purchase order as Super Admin",
  "POST /procurement/projects/:projectId/purchase-orders/:orderId/amend": "Start a new purchase order amendment",
  "POST /procurement/projects/:projectId/purchase-orders/:orderId/cancel": "Cancel an unapproved purchase order with reason",
  "GET /procurement/projects/:projectId/purchase-order-commitments": "Read approved purchase order commitments separately from actual spend",
  "GET /admin/purchase-orders/pending": "List pending purchase orders for Super Admin approval",
  "GET /vendor/purchase-orders/:orderId": "Read the vendor's own approved purchase order",
  "GET /vendor/work": "List the vendor's own assigned work",
  "GET /vendor/work/:assignmentId": "Read one vendor work assignment",
  "PATCH /vendor/work/:assignmentId/progress": "Update vendor work progress",
  "POST /vendor/work/:assignmentId/images": "Attach a validated work image to the current round",
  "POST /vendor/work/:assignmentId/submit": "Submit a vendor work section to the Client",
  "GET /clients/projects/:projectId/vendor-work-reviews": "List Client review tasks for submitted vendor work",
  "POST /clients/projects/:projectId/vendor-work-reviews/:reviewId/decision": "Approve vendor work or request section changes",
  "GET /projects/:projectId/vendor-work-progress": "Read project vendor work progress",
  "GET /projects/:projectId/vendor-work/:assignmentId/images/:imageId": "View an authorized vendor work image",
  "GET /admin/project-completion-tasks": "List final project completion tasks",
  "GET /admin/projects/:projectId/completion": "Read project scope and completion blockers",
  "POST /admin/projects/:projectId/scope-exceptions": "Record a reasoned approved-scope exception",
  "POST /admin/projects/:projectId/complete": "Mark a fully accepted project completed",
  "GET /projects/:projectId/site-completion": "Read the assigned Site Manager's project completion state",
  "GET /admin/projects/:projectId/site-completion": "Read project completion evidence as Super Admin",
  "PATCH /projects/:projectId/site-completion/progress": "Record Site Manager project execution progress",
  "POST /projects/:projectId/site-completion/submit": "Send Site Manager completion to the Client",
  "GET /clients/projects/:projectId/site-completion": "Read the Client's project completion review",
  "POST /clients/projects/:projectId/site-completion/decision": "Accept project completion or request changes",
  "GET /procurement/projects": "List approved Estimate items for Procurement",
  "POST /procurement/projects/:projectId/expenses":
    "Record Procurement spending with a supporting receipt",
  "GET /procurement/projects/:projectId/entries/:entryId/document":
    "Download a Procurement supporting document",
  "GET /admin/dashboard/overview": "Read the organization dashboard overview",
  "GET /admin/dashboard/projects": "List global project dashboard metrics",
  "GET /admin/dashboard/workforce": "List global workforce dashboard metrics",
  "GET /finance/projects/:projectId/entries/:entryId/document":
    "Download a Finance ledger supporting document",
  "POST /estimates/:estimateId/design-uploads":
    "Upload a design plan for extraction",
  "POST /estimate-plan-change-requests/:requestId/replacement-upload":
    "Upload revised pages for an open Client plan-change request",
  "GET /estimates/:estimateId/design-uploads":
    "Read design uploads and extracted drawings",
  "DELETE /estimate-design-uploads/:uploadId": "Delete an uploaded design before Client approval (assigned Designer uploader only)",
  "POST /estimate-design-uploads/:uploadId/retry":
    "Retry failed design-plan extraction",
  "POST /internal/extraction-jobs/claim": "Claim the next extraction job",
  "GET /internal/extraction-jobs/:jobId/source":
    "Download an extraction job source",
  "POST /internal/extraction-jobs/:jobId/heartbeat":
    "Renew an extraction job lease",
  "POST /internal/extraction-jobs/:jobId/complete":
    "Complete an extraction job",
  "POST /internal/extraction-jobs/:jobId/fail": "Fail an extraction job",
  ...AI_ESTIMATOR_KNOWLEDGE_OPERATION_SUMMARIES
};

const paginationOperationKeys = new Set<string>([
  "GET /estimation/catalogue",
  "GET /procurement/suggestion-projects",
  "GET /procurement/projects/:projectId/vendor-suggestions",
  "GET /procurement/vendors",
  "GET /procurement/projects/:projectId/items",
  "GET /projects",
  "GET /client/project-summaries",
  "GET /admin/projects",
  "GET /admin/users",
  "GET /admin/users/:userId/responsibilities",
  "GET /admin/user-invitations",
  "GET /access-requests/mine",
  "GET /access-requests/review",
  "GET /leads",
  "GET /leads/:leadId/activities",
  "GET /tasks/:taskId/events",
  "GET /organization/team",
  "GET /organization/tree",
  "GET /organization/managers/:managerId/designers",
  "GET /kpis/users/:userId/tasks",
  "GET /kpis/users/:userId",
  "GET /evaluations/:subjectId",
  "GET /projects/:projectId/activity",
  "GET /designers/:designerId/audit",
  "GET /audit",
  "GET /projects/:projectId/design-versions",
  "GET /admin/estimate-client-response-tasks",
  "GET /finance/projects",
  "GET /finance/projects/:projectId/entries",
  ...AI_ESTIMATOR_KNOWLEDGE_PAGINATION_OPERATIONS
]);

const statusFilterOperationKeys = new Set<string>([
  "GET /admin/estimate-client-response-tasks",
  "GET /admin/design-plan-response-tasks"
]);

const paginationParameters: readonly OpenApiParameter[] = [
  {
    name: "limit",
    in: "query",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: 100, default: 20 }
  },
  {
    name: "offset",
    in: "query",
    required: false,
    schema: { type: "integer", minimum: 0, default: 0 }
  }
];

const statusFilterParameter: OpenApiParameter = {
  name: "status",
  in: "query",
  required: false,
  schema: {
    type: "string",
    enum: ["pending", "approved", "changes_requested", "withdrawn"]
  }
};

function dashboardPeriodParameter(): OpenApiParameter {
  return {
    name: "periodDays",
    in: "query",
    required: false,
    schema: { type: "integer", enum: [...SUPER_ADMIN_DASHBOARD_PERIOD_DAYS], default: 30 }
  };
}

function dashboardEnumParameter(
  name: string,
  values: readonly string[],
  defaultValue?: string
): OpenApiParameter {
  return {
    name,
    in: "query",
    required: false,
    schema: { type: "string", enum: [...values], ...(defaultValue ? { default: defaultValue } : {}) }
  };
}

function dashboardSearchParameter(): OpenApiParameter {
  return {
    name: "search",
    in: "query",
    required: false,
    schema: { type: "string", maxLength: 100 }
  };
}

function dashboardPaginationParameters(): readonly OpenApiParameter[] {
  return [
    { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
    { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, default: 0 } }
  ];
}

const queryParametersByOperation: Readonly<
  Record<string, readonly OpenApiParameter[]>
> = {
  "GET /sales-performance": [
    { name: "from", in: "query", schema: { type: "string", format: "date" }, description: "First India-local reporting date." },
    { name: "to", in: "query", schema: { type: "string", format: "date" }, description: "Last India-local date, up to 366 days inclusive." },
    { name: "employeeId", in: "query", schema: { type: "string", maxLength: 200 }, description: "Super Admin only. Omit for the whole team." }
  ],
  ...MILESTONE_REQUEST_QUERIES,
  ...ESTIMATE_REVISION_QUERIES,
  ...ITEM_REVIEW_QUERIES,
  ...CUSTOM_COSTING_QUERIES,
  ...DESIGNER_ASSIGNMENT_QUERIES,
  "GET /sales-design-handoffs": paginationParameters.map(parameter => parameter.name === "limit"
    ? { ...parameter, schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } } : parameter),
  ...CHAT_QUERY_PARAMETERS,
  ...EXECUTION_QUERIES,
  ...PM_ESTIMATE_QUERIES,
  ...PROJECT_MANAGER_QUERIES,
  "GET /leads/:leadId/estimate/designer-draft": [
    { name: "mode", in: "query", required: false, schema: { type: "string", enum: ["add", "edit"] },
      description: "Read one private draft mode. Omission returns the most recently updated active draft." }
  ],
  "GET /finance/projects": [
    { name: "search", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 200 }, description: "Case-insensitive literal search across project and client names." },
    { name: "projectId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 200 }, description: "Stable project ID within the authorized approved-project population." },
    { name: "clientId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 200 }, description: "Stable linked client ID; mutually exclusive with unlinkedClient." },
    { name: "unlinkedClient", in: "query", required: false, schema: { type: "string", enum: ["true"] }, description: "Select projects with no linked client ID; mutually exclusive with clientId." },
    { name: "budgetBasis", in: "query", required: false, schema: { type: "string", enum: ["recorded", "including_commitments"], default: "recorded" }, description: "Select the basis of the budgetStatus filter. Omission uses recorded costs; including_commitments uses commitmentBudget.budgetStatus and excludes unresolved projections from known-status matches. Existing recorded-cost response fields retain their meanings." },
    { name: "budgetStatus", in: "query", required: false, schema: { type: "string", enum: ["over_budget", "at_risk", "within_budget", "no_budget"] }, description: "Authoritative budget risk using the existing 90% usable-budget threshold for unfinished projects." },
    { name: "financeStage", in: "query", required: false, schema: { type: "string", enum: [...PROJECT_FINANCE_BUCKET_STATUSES] } },
    { name: "projectStatus", in: "query", required: false, schema: { type: "string", enum: ["planning", "active", "on_hold", "completed"] } },
    { name: "sortBy", in: "query", required: false, schema: { type: "string", enum: ["project", "client"] }, description: "Sort all matching authorized projects before pagination. Omit to retain default order." },
    { name: "sortDirection", in: "query", required: false, schema: { type: "string", enum: ["asc", "desc"] }, description: "Defaults to ascending when sortBy is supplied. Unnamed clients remain last; project ID breaks ties." },
    { name: "approvedFrom", in: "query", required: false, schema: { type: "string", format: "date" }, description: "Inclusive UTC approval day for the applicable canonical budget baseline. Filters the approval cohort; amounts remain current lifetime values." },
    { name: "approvedTo", in: "query", required: false, schema: { type: "string", format: "date" }, description: "Inclusive UTC approval day through 23:59:59.999Z; must not precede approvedFrom. Invalid calendar dates are rejected." }
  ],
  "GET /estimation/catalogue": [
    { name: "includeReadyNonActive", in: "query", required: false,
      schema: { type: "string", enum: ["true", "false"], default: "false" },
      description: "Opt in to Draft and Inactive items with complete Overview and Mode tabs. Omit for the Active-only catalogue." }
  ],
  "GET /estimation/catalogue/recommendations": [
    { name: "mainLineIds", in: "query", required: true, style: "form", explode: false,
      schema: { type: "array", minItems: 1, maxItems: 50, uniqueItems: true,
        items: { type: "string", minLength: 1, maxLength: 240, pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,239}$" } },
      description: "Comma-separated distinct Main Line IDs selected in the active estimator room." },
    { name: "includeReadyNonActive", in: "query", required: false,
      schema: { type: "string", enum: ["true", "false"], default: "false" },
      description: "Use the same Draft and Inactive readiness policy as the opted-in estimator catalogue." }
  ],
  "GET /estimates/:estimateId/pdf": [
    { name: "audience", in: "query", required: false, schema: { type: "string", enum: ["client"] }, description: "With expectedVersion, preview only the saved customer-visible draft." },
    { name: "expectedVersion", in: "query", required: false, schema: { type: "integer", minimum: 1 }, description: "Required with audience=client." },
    { name: "stage", in: "query", required: false, schema: { type: "string", enum: ["internal-review"] }, description: "Preview a legacy quotation pending internal review. Omit for a draft." }
  ],
  "GET /projects/:projectId/quotation/draft/pdf": [
    { name: "estimateId", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: 500 } },
    { name: "expectedVersion", in: "query", required: true, schema: { type: "integer", minimum: 1 }, description: "Persisted working quotation version to preview. A stale or closed draft returns a conflict." }
  ],
  "GET /estimates/:estimateId/revisions/:revisionId/pdf": [
    { name: "audience", in: "query", required: false, schema: { type: "string", enum: ["client"] }, description: "Use client to read the customer-visible PDF for this revision. Omission returns the staff archive." }
  ],
  "GET /projects/:projectId/quotation/items": [
    { name: "roomId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 500 } },
    { name: "search", in: "query", required: false, schema: { type: "string", maxLength: 200 } },
    { name: "mainBasketId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 500 } },
    { name: "subBasketId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 500 } },
    { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
    { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: 100_000, default: 0 } }
  ],
  "GET /client/estimates/:estimateId/design-plan-documents": [{
    name: "roundId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 200 },
    description: "A submitted Design review round; defaults to the latest visible round."
  }],
  "GET /client/estimates/:estimateId/design-plan-documents/:documentId/pdf": [{
    name: "roundId", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: 200 },
    description: "The exact submitted review round containing this PDF."
  }],
  "GET /client/estimates/:estimateId/pdf": [{
    name: "roundId", in: "query", required: false, schema: { type: "string", minLength: 1 },
    description: "The submitted review round displayed by the Client. Omit only to download the current approved quotation with the acknowledged furniture visit fee."
  }],
  "GET /admin/projects": [
    {
      name: "status", in: "query", required: false,
      schema: { type: "string", enum: ["planning", "active", "on_hold", "completed"] },
      description: "Optional project status. Applied before pagination; statusCounts remain independent of this selection."
    },
    {
      name: "search", in: "query", required: false,
      schema: { type: "string", maxLength: 120, default: "" },
      description: "Trimmed, literal case-insensitive search across project name, client name and city/location, within the actor's authorized project scope."
    },
    {
      name: "sort", in: "query", required: false,
      schema: { type: "string", enum: ["newest", "name_asc", "name_desc"], default: "newest" },
      description: "Newest sorts by creation time then ID descending. Name sorts use case-insensitive English collation (accents significant, non-numeric), with exact binary ID ascending for ties."
    }
  ],
  "GET /users/:userId/profile-photo": [{ name: "v", in: "query", required: false, schema: { type: "string", pattern: "^[1-9][0-9]{0,15}$" }, description: "Optional profilePhotoVersion used only to vary the client cache key." }],
  "GET /procurement/suggestion-projects": [{ name: "q", in: "query", required: false, schema: { type: "string", maxLength: 100 } }],
  "GET /procurement/projects/:projectId/vendor-suggestions": [{ name: "q", in: "query", required: false, schema: { type: "string", maxLength: 100 } }],
  "GET /procurement/vendors": [
    { name: "q", in: "query", required: false, schema: { type: "string", maxLength: 100 }, description: "Literal normalized search across current Configuration vendor codes and names, including onboarding candidates when no effectiveStatus filter is supplied." },
    { name: "effectiveStatus", in: "query", required: false, schema: { type: "string", enum: ["active"] }, description: "When active, return only vendors eligible for new procurement assignment, filtering before total and pagination." }
  ],
  "GET /procurement/projects/:projectId/items": PROJECT_PROCUREMENT_ITEM_QUERY_PARAMETERS,
  ...PROCUREMENT_BASKET_OPERATION_QUERIES,
  ...VENDOR_BASKET_REQUEST_QUERIES,
  ...VENDOR_BASKET_REQUEST_NOTIFICATION_QUERIES,
  ...VENDOR_BASKET_PROPOSAL_QUERIES,
  "GET /procurement/projects/:projectId/purchase-orders": PROJECT_PURCHASE_ORDER_QUERY_PARAMETERS,
  "GET /procurement/projects/:projectId/purchase-order-requests": PROJECT_PURCHASE_ORDER_REQUEST_QUERY_PARAMETERS,
  "GET /admin/purchase-orders/pending": PROJECT_PURCHASE_ORDER_QUERY_PARAMETERS,
  "GET /admin/purchase-order-requests/pending": PROJECT_PURCHASE_ORDER_REQUEST_QUERY_PARAMETERS,
  "GET /admin/project-completion-tasks": PROJECT_COMPLETION_QUERY_PARAMETERS,
  ...PROCUREMENT_LIFECYCLE_QUERIES,
  ...VENDOR_PAYMENT_CHECK_QUERIES,
  ...PMC_PAYMENT_QUERIES,
  "GET /vendor/work": VENDOR_WORK_QUERY_PARAMETERS,
  "GET /clients/projects/:projectId/vendor-work-reviews": VENDOR_WORK_QUERY_PARAMETERS,
  "GET /admin/dashboard/overview": [dashboardPeriodParameter()],
  "GET /admin/dashboard/projects": [
    dashboardPeriodParameter(),
    dashboardEnumParameter("module", DASHBOARD_PROJECT_MODULES),
    dashboardEnumParameter("projectStatus", ["planning", "active", "on_hold", "completed"]),
    dashboardEnumParameter("moduleStatus", DASHBOARD_PROJECT_MODULE_STATUSES),
    dashboardEnumParameter("riskLevel", DASHBOARD_RISK_LEVELS),
    dashboardEnumParameter("riskFactor", DASHBOARD_RISK_FACTORS),
    dashboardSearchParameter(),
    dashboardEnumParameter("sort", DASHBOARD_PROJECT_SORTS, "risk_desc"),
    ...dashboardPaginationParameters()
  ],
  "GET /admin/dashboard/workforce": [
    dashboardPeriodParameter(),
    dashboardEnumParameter("role", WORKER_ROLES),
    dashboardEnumParameter("assignmentState", DASHBOARD_WORKFORCE_ASSIGNMENT_STATES),
    dashboardEnumParameter("capacityState", DASHBOARD_WORKFORCE_CAPACITY_STATES),
    dashboardEnumParameter("kpiAvailability", DASHBOARD_KPI_AVAILABILITY),
    dashboardSearchParameter(),
    dashboardEnumParameter("sort", DASHBOARD_WORKFORCE_SORTS, "workload_desc"),
    ...dashboardPaginationParameters()
  ],
  "GET /admin/estimators": [
    {
      name: "search",
      in: "query",
      required: false,
      schema: { type: "string", maxLength: 100, default: "" }
    },
    {
      name: "limit",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 50, default: 20 }
    },
    {
      name: "offset",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 0, default: 0 }
    }
  ],
  "GET /admin/sales-managers": [
    {
      name: "search",
      in: "query",
      required: false,
      schema: { type: "string", maxLength: 100, default: "" }
    },
    {
      name: "limit",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 50, default: 20 }
    },
    {
      name: "offset",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 0, default: 0 }
    }
  ],
  "GET /admin/design-plan-response-tasks": [
    { name: "projectId", in: "query", required: false, schema: { type: "string", minLength: 1 }, description: "Required for Client and Designer readers. Filters to the scoped project before the global inbox limit." }
  ],
  "GET /organization/managers": [
    {
      name: "search",
      in: "query",
      required: false,
      schema: { type: "string", maxLength: 100, default: "" }
    },
    {
      name: "limit",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 50, default: 20 }
    },
    {
      name: "offset",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 0, default: 0 }
    }
  ],
  "GET /admin/users/:userId/responsibilities": [
    { name: "destinationRole", in: "query", required: false, schema: { $ref: "#/components/schemas/Role" } }
  ],
  "GET /admin/users": [
    {
      name: "search",
      in: "query",
      required: false,
      schema: { type: "string", minLength: 1, maxLength: 200 }
    },
    {
      name: "role",
      in: "query",
      required: false,
      schema: { $ref: "#/components/schemas/Role" }
    },
    {
      name: "active",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["true", "false"] }
    }
  ],
  "GET /access-requests/mine": accessRequestFilterParameters(),
  "GET /access-requests/review": accessRequestFilterParameters(),
  "GET /admin/user-invitations": [
    {
      name: "search",
      in: "query",
      required: false,
      schema: { type: "string", minLength: 1, maxLength: 200 }
    },
    {
      name: "role",
      in: "query",
      required: false,
      schema: {
        type: "string",
        enum: [...INVITABLE_ROLE_CODES]
      }
    },
    {
      name: "status",
      in: "query",
      required: false,
      schema: {
        type: "string",
        enum: ["pending", "delivery_failed", "expired", "revoked", "superseded", "accepted"]
      }
    },
    {
      name: "deliveryStatus",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["queued", "sent", "failed"] }
    }
  ],
  "GET /leads": LEAD_LIST_QUERY_PARAMETERS,
  "GET /estimate-plan-change-requests": [
    {
      name: "estimateId",
      in: "query",
      required: false,
      schema: { type: "string", minLength: 1 }
    },
    {
      name: "status",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["open", "resolved"] }
    }
  ],
  "GET /designers/:designerId/audit": [
    {
      name: "sort",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["asc", "desc"] }
    }
  ],
  "GET /audit": [
    ...auditFilterParameters(),
    {
      name: "sort",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["asc", "desc"] }
    }
  ],
  "GET /kpis/users/:userId/tasks": kpiPeriodParameters(),
  "GET /kpis/users/:userId": kpiPeriodParameters(),
  ...AI_ESTIMATOR_KNOWLEDGE_QUERY_PARAMETERS,
  ...PROCUREMENT_VENDOR_QUERIES,
  "GET /admin/ai-estimator-knowledge/vendors": [
    ...(AI_ESTIMATOR_KNOWLEDGE_QUERY_PARAMETERS["GET /admin/ai-estimator-knowledge/vendors"] ?? []),
    { name: "vendorType", in: "query", required: false, schema: { type: "string", enum: ["execution", "supplier"] } },
    ...["mainBasketId", "subBasketId"].map((name) => ({ name, in: "query", required: false, schema: { type: "string" } }))
  ]
};

function kpiPeriodParameters(): readonly OpenApiParameter[] {
  return [
    {
      name: "from",
      in: "query",
      required: true,
      schema: { type: "string", format: "date-time" }
    },
    {
      name: "to",
      in: "query",
      required: true,
      schema: { type: "string", format: "date-time" }
    }
  ];
}

function auditFilterParameters(): readonly OpenApiParameter[] {
  return ["actorId", "entityType", "entityId"].map((name) => ({
    name,
    in: "query",
    required: false,
    schema: { type: "string", minLength: 1 }
  }));
}

function accessRequestFilterParameters(): readonly OpenApiParameter[] {
  return [
    {
      name: "status",
      in: "query",
      required: false,
      schema: {
        type: "string",
        enum: ["pending", "approved", "rejected", "cancelled"]
      }
    },
    {
      name: "module",
      in: "query",
      required: false,
      schema: { type: "string", enum: [...REQUESTABLE_PROJECT_MODULES] }
    }
  ];
}

const paths: Record<string, OpenApiPathItem> = {};

for (const operation of HUMAN_JWT_OPERATION_LIST) {
  const { method, path } = splitHumanOperationKey(operation.key);
  addOperation(paths, path, method, humanOperation(operation));
}

addOperation(paths, "/health", "GET", publicOperation("GET /health", {
  responses: {
    "200": {
      description: "API is healthy.",
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["data"],
            properties: {
              data: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["ok"] },
                  runtimeIdentity: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Opaque process configuration identity for administrative release verification." },
                  release: {
                    type: "object", additionalProperties: false,
                    required: ["schemaVersion", "component", "releaseId", "artifactId"],
                    properties: {
                      schemaVersion: { type: "integer", enum: [1] },
                      component: { type: "string", enum: ["backend"] },
                      releaseId: { type: "string", pattern: "^[a-f0-9]{64}$" },
                      artifactId: { type: "string", pattern: "^[a-f0-9]{64}$" }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}));

addOperation(paths, "/shared-studies/open", "POST", publicOperation("POST /shared-studies/open", {
  tags: ["Sales"], summary: "Open reviewed project examples using a revocable token and record a deduplicated link view",
  requestBody: shareOpenRequest, responses: publicJsonResponses("CasePresentation", ["400","404","429","500"])
}));

addOperation(paths, "/auth/login", "POST", publicOperation("POST /auth/login", {
  requestBody: requestBodiesByOperation["POST /auth/login"],
  responses: publicJsonResponses("AuthPayload", ["400", "401", "429", "500"])
}));

addOperation(
  paths,
  "/auth/client-signup",
  "POST",
  publicOperation("POST /auth/client-signup", {
    requestBody: requestBodiesByOperation["POST /auth/client-signup"],
    description: "Client access now requires a project email invitation and verified acceptance. This compatibility endpoint rejects public signup without creating an account or linking projects.",
    responses: { "403": { $ref: "#/components/responses/Forbidden" }, "429": { $ref: "#/components/responses/TooManyRequests" } }
  })
);

addOperation(
  paths,
  "/auth/password-reset/request",
  "POST",
  publicOperation("POST /auth/password-reset/request", {
    requestBody: requestBodiesByOperation["POST /auth/password-reset/request"],
    responses: publicJsonResponses(
      "PasswordResetAccepted",
      ["400", "429", "500", "503"],
      "202"
    )
  })
);

addOperation(
  paths,
  "/auth/password-reset/inspect",
  "POST",
  publicOperation("POST /auth/password-reset/inspect", {
    requestBody: requestBodiesByOperation["POST /auth/password-reset/inspect"],
    responses: publicJsonResponses(
      "PasswordResetAvailable",
      ["400", "410", "429", "500"]
    )
  })
);

addOperation(
  paths,
  "/auth/password-reset/complete",
  "POST",
  publicOperation("POST /auth/password-reset/complete", {
    requestBody: requestBodiesByOperation["POST /auth/password-reset/complete"],
    responses: publicJsonResponses(
      "PasswordResetCompleted",
      ["400", "410", "429", "500"]
    )
  })
);

addOperation(
  paths,
  "/auth/user-invitations/inspect",
  "POST",
  publicOperation("POST /auth/user-invitations/inspect", {
    tags: ["Invitations"],
    requestBody: requestBodiesByOperation["POST /auth/user-invitations/inspect"],
    responses: publicJsonResponses(undefined, ["400", "404", "410", "429", "500"])
  })
);

addOperation(
  paths,
  "/auth/user-invitations/accept",
  "POST",
  publicOperation("POST /auth/user-invitations/accept", {
    tags: ["Invitations"],
    requestBody: requestBodiesByOperation["POST /auth/user-invitations/accept"],
    responses: publicJsonResponses(undefined, ["400", "404", "409", "410", "429", "500"], "201")
  })
);

addOperation(paths, "/auth/project-invitations/inspect", "POST", publicOperation("POST /auth/project-invitations/inspect", {
  tags: ["Invitations"], requestBody: requestBodiesByOperation["POST /auth/project-invitations/inspect"],
  responses: publicJsonResponses(undefined, ["400", "404", "410", "429", "500"])
}));
addOperation(paths, "/auth/project-invitations/accept", "POST", publicOperation("POST /auth/project-invitations/accept", {
  tags: ["Invitations"], requestBody: requestBodiesByOperation["POST /auth/project-invitations/accept"],
  responses: publicJsonResponses(undefined, ["400", "403", "404", "409", "410", "429", "500"], "201")
}));

addOperation(paths, "/vendor-kpi/inspect", "POST", publicOperation("POST /vendor-kpi/inspect", {
  tags: ["Vendor KPI"],
  requestBody: requestBodiesByOperation["POST /vendor-kpi/inspect"],
  responses: publicJsonResponses("VendorKpiPublicInspection", ["400", "404", "410", "429", "500"])
}));

addOperation(paths, "/vendor-kpi/submit", "POST", publicOperation("POST /vendor-kpi/submit", {
  tags: ["Vendor KPI"],
  requestBody: requestBodiesByOperation["POST /vendor-kpi/submit"],
  responses: publicJsonResponses("VendorKpiSubmissionReceipt", ["400", "404", "409", "410", "429", "500"])
}));

addOperation(paths, "/vendor-induction/attachments", "POST", publicOperation("POST /vendor-induction/attachments", {
  tags: ["Vendor induction"], requestBody: requestBodiesByOperation["POST /vendor-induction/attachments"],
  responses: publicJsonResponses("VendorInductionAttachment", ["400", "404", "409", "410", "413", "415", "429", "500"])
}));
addOperation(paths, "/vendor-induction/attachments/{attachmentId}/download", "POST", publicOperation("POST /vendor-induction/attachments/:attachmentId/download", {
  tags: ["Vendor induction"], parameters: pathParameters("/vendor-induction/attachments/{attachmentId}/download"),
  requestBody: requestBodiesByOperation["POST /vendor-induction/attachments/:attachmentId/download"],
  responses: binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp"], "Request-scoped vendor induction document.")
}));

addOperation(paths, "/vendor-induction/inspect", "POST", publicOperation("POST /vendor-induction/inspect", {
  tags: ["Vendor induction"],
  requestBody: requestBodiesByOperation["POST /vendor-induction/inspect"],
  responses: publicJsonResponses("VendorInductionPublicInspection", ["400", "404", "410", "429", "500"])
}));

addOperation(paths, "/vendor-induction/submit", "POST", publicOperation("POST /vendor-induction/submit", {
  tags: ["Vendor induction"],
  requestBody: requestBodiesByOperation["POST /vendor-induction/submit"],
  responses: publicJsonResponses("VendorInductionSubmissionReceipt", ["400", "404", "409", "410", "429", "500"])
}));

addOperation(paths, "/vendor-boq/inspect", "POST", publicOperation("POST /vendor-boq/inspect", {
  tags: ["Procurement"],
  requestBody: requestBodiesByOperation["POST /vendor-boq/inspect"],
  responses: publicJsonResponses("ProcurementBasketPublicBoq", ["400", "404", "409", "410", "429", "500"])
}));

addOperation(paths, "/vendor-boq/submit", "POST", publicOperation("POST /vendor-boq/submit", {
  tags: ["Procurement"],
  requestBody: requestBodiesByOperation["POST /vendor-boq/submit"],
  responses: publicJsonResponses("ProcurementBasketBidReceipt", ["400", "404", "409", "410", "429", "500"])
}));

addWorkerOperations(paths);

export const openApiDocument: LisnoOpenApiDocument = Object.freeze({
  openapi: "3.0.3",
  info: {
    title: "Lisno API",
    version: "1.0.0",
    description:
      "Interactive documentation for the Lisno role-based design operations API. Use POST /auth/login, copy the returned raw JWT, then select Authorize; Swagger UI adds the Bearer prefix. Protected paths are generated from the canonical authorization registry and expose their required permission through x-lisno-permission. Core workflow schemas are exact; routes marked x-lisno-schema-completeness=generic still enforce their source Zod schema at runtime."
  },
  servers: [{ url: "/api/v1", description: "Current Lisno API host" }],
  tags: [
    tag("Project Manager", "Assigned project operations, source-backed progress, versioned requests, inspections and self-only policy availability."),
    tag("Project messages", "Shared project conversations, selected participants, mentions, and live discussion priorities."),
    tag("Health", "API liveness."),
    tag("Authentication", "Sign-in, verified project invitation acceptance, and current-session identity."),
    tag("Invitations", "Staff invitation administration and public acceptance."),
    tag("Vendor KPI", "Staff vendor assessments and one-time vendor self-assessment links."),
    tag("Administration", "User and access administration."),
    tag("Projects", "Project initiation, hierarchy, and project reads."),
    tag("Project workflow", "Design assignment, Designer upload work, approvals, and execution handoff."),
    tag(
      "Project finance",
      "Client-approved project values, GST-exclusive revenue, fixed 20% target profit, live recorded costs, and deadline risk. Monetary overhead is ledger-posted only."
    ),
    tag("Leads", "Sales lead management."),
    tag("Estimates", "Estimate drafting, publication, and Client decisions."),
    tag("Estimate design", "Estimate plan uploads, extraction, drawings, and annotations."),
    tag("Design delivery", "Task design versions, sections, approvals, and downloads."),
    tag("Tasks", "Delivery tasks, deadlines, and task events."),
    tag("Organization", "Teams, hierarchy, KPIs, and evaluations."),
    tag("Audit", "Authorized audit and project activity feeds."),
    tag(
      "AI Estimator Knowledge",
      "Super Admin-managed Interior Estimation knowledge and read-only future-AI context. Scoped Procurement vendor-directory and inline classification operations are also available. This does not alter the existing estimator."
    ),
    tag("OCR worker", "Internal extraction-worker protocol. These routes are mounted only when OCR worker authentication is configured.")
  ],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Human-user JWT returned by POST /auth/login. Paste only the raw token."
      },
      workerBearerAuth: {
        type: "http",
        scheme: "bearer",
        description: "Private OCR worker token. This is separate from human-user JWTs."
      },
      extractionClaimToken: {
        type: "apiKey",
        in: "header",
        name: "X-Extraction-Claim-Token",
        description: "Per-job claim token returned when an extraction job is leased."
      }
    },
    schemas: componentSchemas(),
    responses: componentResponses()
  }
});

export function openApiPathForRoute(path: string): string {
  return path.replace(/:([A-Za-z][A-Za-z0-9_]*)/gu, "{$1}");
}

function humanOperation(operation: HumanJwtOperation): OpenApiOperation {
  const { method, path } = splitHumanOperationKey(operation.key);
  const parameters = [
    ...pathParameters(path),
    ...(paginationOperationKeys.has(operation.key)
      ? paginationParameters
      : []),
    ...(statusFilterOperationKeys.has(operation.key)
      ? [statusFilterParameter]
      : []),
    ...caseStudyParametersFor(operation.key),
    ...(queryParametersByOperation[operation.key] ?? [])
  ];
  const requestBody = requestBodyFor(operation.key, method);
  return {
    tags: [tagFor(operation)],
    summary: operationSummaries[operation.key] ?? fallbackSummary(method, path),
    description: [protectedDescription(operation), PROJECT_MANAGER_DESCRIPTIONS[operation.key]].filter(Boolean).join(" "),
    operationId: operationId(method, path),
    security: [{ bearerAuth: [] }],
    ...(parameters.length ? { parameters } : {}),
    ...(requestBody ? { requestBody } : {}),
    ...(operation.key === "POST /admin/projects/:projectId/design-assignment"
      ? { deprecated: true, responses: { ...standardProtectedErrors } }
      : { responses: responsesFor(operation.key) }),
    "x-lisno-permission": operation.permission,
    "x-lisno-operation-class": operation.operationClass,
    "x-lisno-super-admin-behavior": operation.superAdminBehavior,
    "x-lisno-availability": operation.availability
  };
}

function publicOperation(
  key: HumanJwtOperationKeyShape,
  overrides: Partial<OpenApiOperation> = {}
): OpenApiOperation {
  const { method, path } = splitHumanOperationKey(key);
  return {
    tags: [path.startsWith("/auth/user-invitations") ? "Invitations" : path === "/health" ? "Health" : "Authentication"],
    summary: operationSummaries[key] ?? fallbackSummary(method, path),
    operationId: operationId(method, path),
    security: [],
    ...(pathParameters(path).length ? { parameters: pathParameters(path) } : {}),
    responses: { "2XX": jsonSuccessResponse },
    ...overrides
  };
}

function addWorkerOperations(target: Record<string, OpenApiPathItem>) {
  const workerOperations: ReadonlyArray<{
    method: HumanJwtMethod;
    path: string;
    requestBody?: OpenApiRequestBody;
    response?: "json" | "source" | "claim";
    claimToken?: boolean;
  }> = [
    { method: "POST", path: "/internal/extraction-jobs/claim", response: "claim" },
    { method: "GET", path: "/internal/extraction-jobs/:jobId/source", response: "source", claimToken: true },
    { method: "POST", path: "/internal/extraction-jobs/:jobId/heartbeat", claimToken: true },
    {
      method: "POST",
      path: "/internal/extraction-jobs/:jobId/complete",
      requestBody: requestBodiesByOperation["POST /internal/extraction-jobs/:jobId/complete"],
      claimToken: true
    },
    {
      method: "POST",
      path: "/internal/extraction-jobs/:jobId/fail",
      requestBody: requestBodiesByOperation["POST /internal/extraction-jobs/:jobId/fail"],
      claimToken: true
    }
  ];

  for (const operation of workerOperations) {
    const key = `${operation.method} ${operation.path}`;
    let responses: Record<string, OpenApiResponse>;
    if (operation.response === "source") {
      responses = {
        ...binaryResponses(storedAttachmentContentTypes, "Stored extraction source file."),
        "503": { $ref: "#/components/responses/ServiceUnavailable" }
      };
    } else if (operation.response === "claim") {
      responses = {
        "200": jsonSuccessResponse,
        "204": { description: "No extraction job is currently available." },
        "401": { $ref: "#/components/responses/AuthenticationRequired" },
        "503": { $ref: "#/components/responses/ServiceUnavailable" },
        "500": { $ref: "#/components/responses/InternalError" }
      };
    } else {
      responses = {
        "200": jsonSuccessResponse,
        "400": { $ref: "#/components/responses/BadRequest" },
        "401": { $ref: "#/components/responses/AuthenticationRequired" },
        "404": { $ref: "#/components/responses/NotFound" },
        "409": { $ref: "#/components/responses/Conflict" },
        "500": { $ref: "#/components/responses/InternalError" }
      };
    }
    addOperation(target, operation.path, operation.method, {
      tags: ["OCR worker"],
      summary: operationSummaries[key] ?? fallbackSummary(operation.method, operation.path),
      description:
        "Internal OCR worker operation. It is available only when OCR worker authentication is configured and must never be called with a human JWT.",
      operationId: operationId(operation.method, operation.path),
      security: [operation.claimToken
        ? { workerBearerAuth: [], extractionClaimToken: [] }
        : { workerBearerAuth: [] }],
      ...(pathParameters(operation.path).length
        ? { parameters: pathParameters(operation.path) }
        : {}),
      ...(operation.requestBody ? { requestBody: operation.requestBody } : {}),
      responses
    });
  }
}

function requestBodyFor(
  key: HumanJwtOperationKeyShape,
  method: HumanJwtMethod
): OpenApiRequestBody | undefined {
  const exact = requestBodiesByOperation[key];
  if (exact) return exact;
  if (
    operationsWithoutBodies.has(key) ||
    method === "GET"
  ) {
    return undefined;
  }
  return genericJsonRequestBody;
}

function responsesFor(key: HumanJwtOperationKeyShape): Readonly<Record<string, OpenApiResponse>> {
  const leadFloorPlanResponses = leadFloorPlanResponsesFor(key);
  if (leadFloorPlanResponses) return leadFloorPlanResponses;
  const workspaceResponses = shareResponses(key) ?? salesPerformanceResponsesFor(key) ?? caseStudyResponsesFor(key) ?? salesFeedbackResponsesFor(key);
  if (workspaceResponses) return workspaceResponses;
  const salesBenchmarkResponses = salesBenchmarkResponsesFor(key);
  if (salesBenchmarkResponses) return salesBenchmarkResponses;
  if (key === "GET /projects/:projectId/pm/workflow/queries/:queryId/evidence/:evidenceId") return binaryResponses(storedAttachmentContentTypes, "Query evidence available only to its current recipient, raiser or assigned Project Manager.");
  if (key === "GET /projects/:projectId/pm/workflow/handover/documents/:documentId") return binaryResponses(storedAttachmentContentTypes, "Authenticated submitted handover or approved design document. Draft evidence is excluded.");
  if (key === "GET /procurement/material-configuration/workbook/reference.pdf")
    return binaryResponses("application/pdf", "Material workbook operator guide.");
  if (key === "POST /procurement/material-configuration/master-options")
    return { "201": dataResponse("MaterialMasterOption", "Material category or type created."), ...standardProtectedErrors };
  if (key === "POST /procurement/material-configuration/units")
    return { "201": dataResponse("KnowledgeMaster", "Material or packaging unit created."), ...standardProtectedErrors };
  if (key === "GET /vendor/payment-checks/:transactionId/evidence/:evidenceId/file")
    return binaryResponses(["application/octet-stream", "application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"], "Payment evidence belonging to the authenticated vendor and transaction. Private, no-store and nosniff.");
  if (key === "GET /procurement/vendor-inductions/:vendorId/attachments/:attachmentId")
    return binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp"], "Authorized submitted vendor induction document.");
  if (key === "GET /projects/:projectId/signoff-agreement/:documentId/pdf")
    return binaryResponses("application/pdf", "Authorized project agreement PDF.");
  if (key === "GET /projects/:projectId/pmc-payments/receipts/:receiptId/file")
    return binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp"], "Authorized client-to-vendor payment receipt.");
  if (key === "GET /projects/:projectId/signoff-payments/:receiptId/file")
    return binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp"], "Authorized Client payment receipt.");

  if (key === "GET /estimate-design-uploads/:uploadId/render-pdf" || key === "GET /design-render-rounds/:roundId/pdf" ||
    key === "GET /client/design-render-rounds/:roundId/pdf")
    return binaryResponses("application/pdf", "Original render PDF bytes.");
  if (key === "GET /admin/ai-estimator-knowledge/main-lines/:mainLineId/specification-datasheets/:attachmentId")
    return binaryResponses("application/pdf", "Authenticated Main Line specification datasheet.");
  if (key === "GET /procurement/material-configuration/main-lines/:mainLineId/attachments/:attachmentId" ||
    key === "GET /projects/:projectId/procurement-lifecycle/material-verifications/:checkId/evidence/:evidenceId")
    return binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"],
      "Validated attachment in the authorized material or project check scope.");
  if (key === "POST /procurement/material-configuration/material-names")
    return { "201": dataResponse("MaterialName", "Material Name registered or reused."), ...standardProtectedErrors };
  if (key === "POST /procurement/material-configuration/main-lines/:mainLineId/attachments")
    return { "201": dataResponse("MaterialConfigurationAttachment", "Protected material attachment uploaded."), ...standardProtectedErrors };
  if (key === "POST /projects/:projectId/procurement-lifecycle/material-verifications/:checkId/evidence")
    return { "201": dataResponse("MaterialVerificationEvidence", "Verification evidence uploaded."), ...standardProtectedErrors };
  if (key === "GET /projects/:projectId/material-selections/:selectionId/images/:imageId") return binaryResponses(["image/jpeg", "image/png", "image/webp"], "Authorized immutable material option image. Private, no-store and nosniff; Client drafts are inaccessible.");
  if (key === "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image" || key === "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image") return { "201": dataResponse("MaterialSelectionDetail", "Option image saved."), ...standardProtectedErrors, "413": { $ref: "#/components/responses/PayloadTooLarge" }, "415": { $ref: "#/components/responses/UnsupportedMediaType" } };
  if (key === "GET /pm/projects/:projectId/procurement-lifecycle/evidence/:evidenceId") {
    return binaryResponses(["application/octet-stream", "application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"], "Inspection evidence for the current assigned Project Manager. Private, no-store and attachment disposition.");
  }
  if (key === "POST /pm/projects/:projectId/procurement-lifecycle/evidence") {
    return { "201": dataResponse("ProcurementLifecycleView", "Inspection evidence saved with opaque record-bound IDs."), ...standardProtectedErrors };
  }
  if (key === "GET /projects/:projectId/pm/evidence/:evidenceId" || key === "GET /projects/:projectId/pm/snags/:snagId/procurement-evidence/:evidenceId") {
    return binaryResponses(["application/octet-stream", "application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/tiff", "video/mp4", "video/quicktime", "video/webm"], "Validated project-record evidence with its original media type. Current authorized project/record access is required; opaque references only, private no-store, nosniff and attachment disposition.");
  }
  if (key === "POST /projects/:projectId/pm/evidence/:entityId") {
    return { "201": dataResponse("PMEvidenceFiles", "Evidence saved with opaque IDs bound to this project record."), ...standardProtectedErrors,
      "413": { $ref: "#/components/responses/PayloadTooLarge" }, "415": { $ref: "#/components/responses/UnsupportedMediaType" } };
  }
  if (key === "GET /projects/:projectId/vendor-work/:assignmentId/images/:imageId") {
    return binaryResponses(["image/jpeg", "image/png", "image/webp"], "Authorized vendor work image from the requested assignment and round. Private, no-store and nosniff.");
  }
  if (key === "POST /procurement/projects/:projectId/vendor-suggestions") return { "200": dataResponse("ProjectVendorSuggestion", "Same request replayed without another write."), "201": dataResponse("ProjectVendorSuggestion", "Vendor suggestion created."), ...standardProtectedErrors };
  if (key === "POST /projects/:projectId/design-workflow/furniture-uoms") {
    return { "200": dataResponse("FurnitureUomCreateResult", "Existing active UOM reused; its settings are unchanged."), "201": dataResponse("FurnitureUomCreateResult", "Reusable Configuration UOM created."), ...standardProtectedErrors };
  }
  if (key === "GET /projects/:projectId/chat/attachments/:attachmentId/content") {
    return binaryResponses("application/octet-stream", "Original attachment with its validated media type; current project membership required. Private, no-store and nosniff.");
  }
  if (key === "GET /projects/:projectId/chat/attachments/:attachmentId/preview") {
    return binaryResponses("image/webp", "Bounded image preview; private, current-membership-gated.");
  }
  if (key === "GET /execution/events") {
    return {
      "200": { description: "Authenticated scoped execution SSE. Event execution contains only a revision marker; authorized snapshots are fetched separately. Event state signals denied or unavailable. Heartbeats carry no business content. No credentials in the URL.", content: { "text/event-stream": { schema: { type: "string" } } } },
      ...standardProtectedErrors,
      "503": { $ref: "#/components/responses/ServiceUnavailable" }
    };
  }
  if (key === "GET /notifications/events") {
    return {
      "200": {description: "Recipient-only authenticated SSE. Event notifications carries the authorized first-page NotificationPage snapshot; event daily-critical-tasks carries only an India-local date or null to refresh the authenticated task-list endpoint. Event state reports denied or unavailable. Heartbeat comments carry no content. No credentials in the URL.", content: {"text/event-stream": {schema: {type: "string"}}}},
      ...standardProtectedErrors,
      "503": { $ref: "#/components/responses/ServiceUnavailable" }
    };
  }
  if (key === "GET /projects/:projectId/chat/events") {
    return {
      "200": { description: "Authenticated SSE. Event chat carries ChatEventBatch JSON; event state carries connection status. Event typing carries a transient ChatTypingSnapshot with authorized participant names and lease expiries; it has no event ID and never advances the replay cursor. Heartbeat comments and cursor-only batches are valid. Reconnect with the last acknowledged chat cursor; typing starts with a fresh snapshot.", content: { "text/event-stream": { schema: { type: "string" } } } },
      ...standardProtectedErrors,
      "503": { $ref: "#/components/responses/ServiceUnavailable" }
    };
  }
  if (key === "GET /users/:userId/profile-photo") {
    return {
      ...binaryResponses("image/jpeg", "Processed 512 x 512 JPEG without metadata. Served only to the user or an actor who can already read users; otherwise 404 without disclosing existence. Cache-Control private, max-age=86400, with a version-derived ETag."),
      "304": { description: "The If-None-Match ETag matches the current photo version." }
    };
  }
  if (key === "GET /admin/ai-estimator-knowledge/vendors/:id/msme-certificate") {
    return {
      ...binaryResponses(["application/pdf", "image/jpeg", "image/png", "image/webp"], "Current MSME certificate attachment for an authorized Super Admin or Procurement user. Private, no-store and nosniff; an optional v must match the attached certificate identity. Stale or unavailable certificates return 404."),
      "422": { $ref: "#/components/responses/UnprocessableKnowledge" },
      "503": { $ref: "#/components/responses/ServiceUnavailable" }
    };
  }
  if (key === "GET /admin/ai-estimator-knowledge/vendors/:id/photo") {
    return {
      ...binaryResponses(["image/jpeg", "image/png", "image/webp"], "Original vendor photograph for an authorized Super Admin or Procurement user. Private, no-store; embedded geotags are preserved."),
      "422": { $ref: "#/components/responses/UnprocessableKnowledge" },
      "503": { $ref: "#/components/responses/ServiceUnavailable" }
    };
  }
  if (key === "GET /admin/projects/:projectId/milestone-payment-requests/:requestId/purchase-order.pdf" || key === "GET /finance/projects/:projectId/milestone-payment-requests/:requestId/purchase-order.pdf") return binaryResponses("application/pdf", "Private purchase-order PDF for the selected request revision.");
  if (pdfOperations.has(key)) {
    return { ...binaryResponses("application/pdf", "PDF attachment."),
      ...(key === "GET /estimates/:estimateId/revisions/:revisionId/pdf" ? { "503": { $ref: "#/components/responses/ServiceUnavailable" } } : {}) };
  }
  if (imageOperations.has(key)) {
    return binaryResponses("image/png", "PNG image.");
  }
  if (attachmentOperations.has(key)) {
    return binaryResponses(storedAttachmentContentTypes, "Stored attachment using its original content type.");
  }
  const responseSchema = responseSchemaByOperation[key];
  return {
    "2XX": responseSchema
      ? dataResponse(responseSchema, "Successful response.")
      : jsonSuccessResponse,
    ...standardProtectedErrors,
    ...(key ===
      "PUT /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey"
      ? { "503": { $ref: "#/components/responses/ServiceUnavailable" } }
      : {}),
    ...(HUMAN_JWT_OPERATION_LIST.find((operation) => operation.key === key)
      ?.availability === "ai_estimator_knowledge"
      ? { "422": { $ref: "#/components/responses/UnprocessableKnowledge" } }
      : {}),
    ...(multipartOperations.has(key)
      ? {
          "413": { $ref: "#/components/responses/PayloadTooLarge" },
          "415": { $ref: "#/components/responses/UnsupportedMediaType" }
        }
      : {})
  };
}

function binaryResponses(
  contentType: string | readonly string[],
  description: string
): Readonly<Record<string, OpenApiResponse>> {
  const contentTypes = typeof contentType === "string" ? [contentType] : contentType;
  return {
    "200": {
      description,
      content: Object.fromEntries(contentTypes.map((type) => [
        type,
        { schema: { type: "string", format: "binary" } }
      ]))
    },
    ...standardProtectedErrors
  };
}

function publicJsonResponses(
  schemaName: string | undefined,
  errorCodes: readonly string[],
  successCode = "200"
): Readonly<Record<string, OpenApiResponse>> {
  const responses: Record<string, OpenApiResponse> = {
    [successCode]: schemaName
      ? dataResponse(schemaName, "Successful response.")
      : jsonSuccessResponse
  };
  for (const code of errorCodes) {
    responses[code] = publicErrorResponse(code);
  }
  return responses;
}

function publicErrorResponse(code: string): OpenApiResponse {
  const names: Readonly<Record<string, string>> = {
    "400": "BadRequest",
    "401": "AuthenticationRequired",
    "404": "NotFound",
    "409": "Conflict",
    "410": "Gone",
    "429": "TooManyRequests",
    "503": "ServiceUnavailable",
    "500": "InternalError"
  };
  return { $ref: `#/components/responses/${names[code] ?? "InternalError"}` };
}

function dataResponse(schemaName: string, description: string): OpenApiResponse {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["data"],
          properties: { data: { $ref: `#/components/schemas/${schemaName}` } }
        }
      }
    }
  };
}

function jsonRequest(schemaName: string): OpenApiRequestBody {
  return {
    required: true,
    content: {
      "application/json": {
        schema: { $ref: `#/components/schemas/${schemaName}` }
      }
    },
    "x-lisno-schema-completeness": "exact"
  };
}

function multipartRequest(schemaName: string): OpenApiRequestBody {
  return {
    required: true,
    content: {
      "multipart/form-data": {
        schema: { $ref: `#/components/schemas/${schemaName}` }
      }
    },
    "x-lisno-schema-completeness": "exact"
  };
}

function financeLedgerRequestSchema(
  type: "direct_spend" | "overhead",
  requiresExpenseClass: boolean
): OpenApiSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "type",
      ...(requiresExpenseClass ? ["expenseClass"] : []),
      "category",
      "amountPaise",
      "incurredAt",
      "description",
      "idempotencyKey"
    ],
    properties: {
      type: { type: "string", enum: [type] },
      expenseClass: requiresExpenseClass
        ? { type: "string", enum: ["employee_payment", "other"] }
        : { type: "string", nullable: true, enum: [null] },
      category: { type: "string", minLength: 1, maxLength: 100 },
      amountPaise: { type: "integer", minimum: 1 },
      incurredAt: { type: "string", format: "date-time" },
      description: { type: "string", minLength: 1, maxLength: 1000 },
      vendor: { type: "string", minLength: 1, maxLength: 200, nullable: true },
      reference: { type: "string", minLength: 1, maxLength: 200, nullable: true },
      sourceSectionId: { type: "string", minLength: 1, maxLength: 64, nullable: true },
      idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
    }
  };
}

function addOperation(
  target: Record<string, OpenApiPathItem>,
  path: string,
  method: HumanJwtMethod,
  operation: OpenApiOperation
) {
  const openApiPath = openApiPathForRoute(path);
  const item = target[openApiPath] ?? {};
  item[method.toLowerCase()] = operation;
  target[openApiPath] = item;
}

function pathParameters(path: string): OpenApiParameter[] {
  return Array.from(path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/gu), (match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: match[1] === "attachmentIndex"
      ? { type: "integer", minimum: 0 }
      : match[1] === "sectionKey"
        ? { $ref: "#/components/schemas/KnowledgeSectionKey" }
      : match[1] === "masterKind" && /\/basket-proposals\/|\/vendor-basket-proposals\//u.test(path)
        ? { type: "string", enum: ["uoms", "surfaces"] }
      : { type: "string", minLength: 1 }
  }));
}

function protectedDescription(operation: HumanJwtOperation): string {
  const superAdminNote = operation.superAdminBehavior === "deny_personal"
    ? " Super Admin is intentionally denied because this is a personal workflow operation."
    : operation.superAdminBehavior === "admin_override"
      ? " Super Admin may use the audited administrative override path."
      : operation.superAdminBehavior === "global_read"
        ? " Super Admin receives the authorized global-read view."
        : "";
  const onboardingNote = operation.key === "POST /procurement/vendor-kpis/:vendorId/requests"
    ? " Also requires the `procurement.vendor_induction.request` permission for combined onboarding delivery." : "";
  return `Requires the \`${operation.permission}\` permission.${superAdminNote}${onboardingNote}`;
}

function tagFor(operation: HumanJwtOperation): string {
  if (operation.availability === "project_chat") return "Project messages";
  const { path } = splitHumanOperationKey(operation.key);
  if (path.startsWith("/project-manager/") || path.includes("/pm/")) return "Project Manager";
  if (path.startsWith("/procurement/vendor-kpis")) return "Vendor KPI";
  if (path.startsWith("/procurement/vendor-inductions")) return "Vendor induction";
  if (operation.availability === "ai_estimator_knowledge") return "AI Estimator Knowledge";
  if (operation.availability === "project_workflow") return "Project workflow";
  if (operation.availability === "project_finance") return "Project finance";
  if (operation.availability === "identity_provisioning") return "Invitations";
  if (path.startsWith("/auth")) return "Authentication";
  if (path.startsWith("/access-requests") || path.startsWith("/project-access-grants") || path.startsWith("/admin/users")) return "Administration";
  if (path.startsWith("/leads") || path.startsWith("/sales-benchmarks") || path.startsWith("/historical-deals")) return "Leads";
  if (path.includes("estimate-design") || path.includes("estimate-plan") || path.includes("design-drawings")) return "Estimate design";
  if (path.startsWith("/estimates") || path.startsWith("/client/estimates") || operation.availability === "estimate_client_response") return "Estimates";
  if (path.includes("design-version") || path.includes("design-section") || path.includes("design-source")) return "Design delivery";
  if (path.startsWith("/tasks") || path.startsWith("/floors") || path.startsWith("/stages")) return "Tasks";
  if (path.startsWith("/organization") || path.startsWith("/kpis") || path.startsWith("/evaluations") || path.startsWith("/designers")) return "Organization";
  if (path.startsWith("/audit") || path.endsWith("/activity")) return "Audit";
  return "Projects";
}

function fallbackSummary(method: HumanJwtMethod, path: string): string {
  const resource = path
    .split("/")
    .filter(Boolean)
    .filter((segment) => !segment.startsWith(":"))
    .at(-1)
    ?.replace(/-/gu, " ") ?? "resource";
  const verb: Readonly<Record<HumanJwtMethod, string>> = {
    GET: "Read",
    POST: "Create or run",
    PUT: "Replace",
    PATCH: "Update",
    DELETE: "Delete"
  };
  return `${verb[method]} ${resource}`;
}

function operationId(method: HumanJwtMethod, path: string): string {
  const words = path
    .split("/")
    .filter(Boolean)
    .flatMap((segment) => segment.replace(/^:/u, "").split(/[-_]/u));
  return method.toLowerCase() + words.map(capitalize).join("");
}

function capitalize(value: string): string {
  return value.length ? value[0]!.toUpperCase() + value.slice(1) : value;
}

function tag(name: string, description: string) {
  return { name, description } as const;
}

function dashboardPageSchema(itemSchema: string): OpenApiSchema {
  return {
    type: "object",
    required: ["observedAt", "period", "items", "pagination", "dataQuality"],
    properties: {
      observedAt: { type: "string", format: "date-time" },
      period: { $ref: "#/components/schemas/DashboardPeriod" },
      items: { type: "array", items: { $ref: `#/components/schemas/${itemSchema}` } },
      pagination: { $ref: "#/components/schemas/Pagination" },
      dataQuality: { $ref: "#/components/schemas/DashboardDataQuality" }
    }
  };
}

function componentSchemas(): Readonly<Record<string, OpenApiSchema>> {
  const id = { type: "string", minLength: 1 } as const;
  const dateTime = { type: "string", format: "date-time" } as const;
  const dashboardCount = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
  const dashboardCoverage = { verifiedProjectCount: dashboardCount, excludedProjectCount: dashboardCount };
  const commitmentBudgetRequired = ["status", "reasonCodes", "approvedVendorNetPaise", "outstandingVendorCommitmentPaise", "budgetUsedPaise", "availableBudgetPaise"];
  const commitmentBudgetProperties: Record<string, OpenApiSchema> = {
    status: { type: "string", enum: ["ready", "needs_reconciliation"], description: "Ready projections have complete combined amounts. Unresolved projections retain recorded finance separately and never substitute zero for unavailable combined amounts." },
    reasonCodes: { type: "array", uniqueItems: true, items: { type: "string", enum: ["unlinked_procurement_expense", "invalid_order_source", "invalid_expense_linkage"] }, description: "Empty when ready; safe reason codes without vendor identity or private bid content." },
    approvedVendorNetPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true, description: "Approved uncancelled vendor order commitments excluding GST, counted once by order ID using each immutable approved revision. Null if an approved source is invalid; never a partial total." },
    outstandingVendorCommitmentPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true, description: "Sum of max(approved order net - posted procurement costs linked to that same project and order, 0). Null when reconciliation is required. Pending amendments retain the prior approved commitment; voided costs do not offset it." },
    budgetUsedPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true, description: "recordedCostPaise + outstandingVendorCommitmentPaise. Includes overheads once; a combined budget-use measure, not proof of payment. Null when reconciliation is required." },
    availableBudgetPaise: { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER, nullable: true, description: "costBudgetPaise - budgetUsedPaise. Negative balances preserve overruns; null when reconciliation is required." }
  };
  const modeTier = { type: "string", enum: [...KNOWLEDGE_MODE_TIERS], default: "signature" };
  const tierBaseRates = { type: "object", additionalProperties: false, required: ["pmc", "sub_vendor", "in_house"],
    properties: Object.fromEntries(["pmc", "sub_vendor", "in_house"].map(mode => [mode, { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true }])) };
  const tierComponents = { type: "array", maxItems: 50, items: { type: "object", additionalProperties: false,
    required: ["id", "basketId", "basketName", "subBasketId", "subBasketName", "baseRatePaise"],
    properties: { id, basketId: id, basketName: { type: "string" }, subBasketId: { ...id, nullable: true },
      subBasketName: { type: "string", nullable: true }, baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
      unavailableReason: { type: "string", nullable: true } } } };
  const projectNumber: OpenApiSchema = PROJECT_NUMBER_SCHEMA;
  const projectIntakeProperties: Record<string, OpenApiSchema> = {
    nativePlace: { type: "string", nullable: true, maxLength: NATIVE_PLACE_MAX_LENGTH, description: "Optional native place; trimmed, empty or absent values become null." },
    tentativeBudget: { type: "string", nullable: true, maxLength: TENTATIVE_BUDGET_MAX_LENGTH, description: "Optional descriptive budget, not a financial amount; trimmed, empty or absent values become null." },
    closureTentativeDate: { type: "string", format: "date", nullable: true, description: "Valid YYYY-MM-DD calendar date, stored without a timezone." },
    category: { type: "string", enum: [...PROJECT_CATEGORIES, null], nullable: true },
    languagesKnown: { type: "array", items: { type: "string", enum: [...PROJECT_LANGUAGES] }, uniqueItems: true, maxItems: PROJECT_LANGUAGES.length, description: "Supported known languages; omission reads back as an empty array." },
    preferredLanguage: { type: "string", enum: [...PROJECT_LANGUAGES, null], nullable: true, description: "Independent most preferred language." },
    ...LEAD_INTAKE_METADATA_PROPERTIES
  };
  return {
    ...ESTIMATE_COLLABORATION_SCHEMAS,
    ...PROPOSAL_SCOPE_SCHEMAS,
    ...ESTIMATE_BRIEF_SCHEMAS,
    ...ESTIMATE_CLAUDE_SCHEMAS,
    ...ITEM_REVIEW_SCHEMAS,
    ...CUSTOM_COSTING_SCHEMAS,
  ...DESIGNER_ASSIGNMENT_SCHEMAS,
    ...QUOTATION_SCHEMAS,
    ...USER_RESPONSIBILITY_SCHEMAS,
    ...ESTIMATE_REVISION_SCHEMAS,
    ...ESTIMATE_PROPOSAL_SCHEMAS,
    ...ESTIMATE_TIER_SCHEMAS,
    ...ESTIMATE_COMPONENT_PRICING_SCHEMAS,
    EstimateDimensions: { type: "object", additionalProperties: false, required: ["length", "width", "height"],
      description: "Positive decimal measurements in the configured UOM's linear unit. All three are recorded; quantity is Length × Width, never multiplied by Height.",
      properties: Object.fromEntries(["length", "width", "height"].map(key => [key, { type: "string", maxLength: 32, pattern: "^(0|[1-9][0-9]*)(\\.[0-9]{1,6})?$" }])) },
    EstimateDimensionRule: { type: "object", additionalProperties: false, required: ["formula", "inputUnit", "quantityUnit", "uomId", "decimalScale"],
      properties: { formula: { type: "string", enum: ["length_width"] }, inputUnit: { type: "string", enum: [...ESTIMATE_DIMENSION_INPUT_UNITS] },
        quantityUnit: { type: "string", enum: [...ESTIMATE_DIMENSION_QUANTITY_UNITS] }, uomId: id, decimalScale: { type: "integer", minimum: 0, maximum: 3 } } },
    ...AI_ESTIMATOR_KNOWLEDGE_COMPONENT_SCHEMAS,
    ...PROCUREMENT_VENDOR_SCHEMAS,
    ...VENDOR_KPI_SCHEMAS,
    ...VENDOR_INDUCTION_SCHEMAS,
    ...CHAT_COMPONENT_SCHEMAS,
    ...ASK_LISNO_SCHEMAS,
    ...PROJECT_PROCUREMENT_SCHEMAS,
    ...PROJECT_PURCHASE_ORDER_SCHEMAS,
    ...PROJECT_PURCHASE_ORDER_REQUEST_SCHEMAS,
    ...PROCUREMENT_BASKET_TENDER_SCHEMAS,
    ...PROCUREMENT_BASKET_OPERATION_SCHEMAS,
    ...VENDOR_BASKET_REQUEST_SCHEMAS,
  ...VENDOR_BASKET_REQUEST_NOTIFICATION_SCHEMAS,
    ...VENDOR_BASKET_PROPOSAL_SCHEMAS,
    ...VENDOR_WORK_SCHEMAS,
  ...EXECUTION_SCHEMAS,
  ...PM_ESTIMATE_SCHEMAS,
  ...PROJECT_MANAGER_SCHEMAS,
  ...PM_WORKFLOW_SCHEMAS,
  ...VENDOR_ACCESS_SCHEMAS,
    ...PROJECT_COMPLETION_SCHEMAS,
    ...PROCUREMENT_LIFECYCLE_SCHEMAS,
  ...VENDOR_PAYMENT_REQUEST_SCHEMAS,
  ...MILESTONE_REQUEST_SCHEMAS,
  ...VENDOR_PAYMENT_CHECK_SCHEMAS,
  ...SIGNOFF_PAYMENT_SCHEMAS,
  ...PMC_PAYMENT_SCHEMAS,
  ...PMC_AWARD_SCHEMAS,
    ProcurementProjectsDashboard: {
      type: "object",
      required: ["serverNow", "timezone", "projects", "summary", "stageDistribution", "weeks", "pipeline", "needsReviewProjectIds"],
      properties: {
        serverNow: { type: "string", format: "date-time" },
        timezone: { type: "string" },
        projects: { type: "array", items: { type: "object",
          required: ["id", "projectNumber", "name", "status", "stageKey", "latestActivityAt", "canOpen"],
          properties: {
            id: { type: "string" }, projectNumber: { type: "string", nullable: true },
            name: { type: "string" }, status: { type: "string" }, latestActivityAt: { type: "string", format: "date-time", nullable: true },
            stageKey: { type: "string", enum: ["estimation", "estimation_approval", "design_approval", "initial_payment", "procurement_ready", "procurement_in_progress", "procurement_complete", "purchase_order", "completed", "needs_review", "other"] },
            canOpen: { type: "boolean" }
          }
        } },
        summary: { type: "object", required: ["totalProjects", "procurementReady", "purchaseOrders", "preProcurement", "completed"],
          properties: {
            totalProjects: { type: "integer", minimum: 0 }, procurementReady: { type: "integer", minimum: 0 },
            purchaseOrders: { type: "integer", minimum: 0, description: "Projects currently at the purchase-order stage, not order documents." },
            preProcurement: { type: "integer", minimum: 0, description: "Distinct projects across the upstream pipeline buckets." },
            completed: { type: "integer", minimum: 0, description: "Completed projects, excluding completion of procurement tasks alone." }
          }
        },
        stageDistribution: { type: "array", items: { type: "object", required: ["stageKey", "label", "projectIds"],
          properties: {
            stageKey: { type: "string", enum: ["estimation", "estimation_approval", "design_approval", "initial_payment", "procurement_ready", "procurement_in_progress", "procurement_complete", "purchase_order", "completed", "needs_review", "other"] }, label: { type: "string" },
            projectIds: { type: "array", uniqueItems: true, items: { type: "string" } }
          }
        } },
        weeks: { type: "array", minItems: 4, maxItems: 4, items: { type: "object", required: ["startsOn", "endsOn", "projectIds"],
          properties: { startsOn: { type: "string", format: "date" }, endsOn: { type: "string", format: "date" },
            projectIds: { type: "array", uniqueItems: true, items: { type: "string" } } }
        } },
        pipeline: { type: "array", minItems: 4, maxItems: 4, items: { type: "object", required: ["stage", "projectIds"],
          properties: { stage: { type: "string", enum: ["estimation", "estimation_approval", "design_approval", "initial_payment"] },
            projectIds: { type: "array", uniqueItems: true, items: { type: "string" } } }
        } },
        needsReviewProjectIds: { type: "array", uniqueItems: true, items: { type: "string" } }
      }
    },
    ...SITE_COMPLETION_SCHEMAS,
    ...VENDOR_SUGGESTION_SCHEMAS,
    DashboardRatio: {
      type: "object",
      additionalProperties: false,
      required: ["numerator", "denominator", "rateBps"],
      properties: {
        numerator: { type: "integer", minimum: 0 },
        denominator: { type: "integer", minimum: 0 },
        rateBps: { type: "integer", nullable: true, description: "Integer basis points; null when denominator is zero." }
      }
    },
    DashboardRiskFactor: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "level", "reasonCode", "reason", "source", "observedValue", "threshold", "drillDownTarget"],
      properties: {
        kind: { type: "string", enum: [...DASHBOARD_RISK_FACTORS] },
        level: { type: "string", enum: ["yellow", "red"] },
        reasonCode: { type: "string", enum: [...DASHBOARD_RISK_REASON_CODES] },
        reason: { type: "string" },
        source: {
          type: "object",
          required: ["entityType", "entityId"],
          additionalProperties: false,
          properties: {
            entityType: { type: "string", enum: ["project", "task", "estimate", "design_plan", "lead", "delivery"] },
            entityId: id
          }
        },
        observedValue: { nullable: true },
        threshold: { nullable: true },
        drillDownTarget: { type: "string", pattern: "^/" }
      }
    },
    DashboardDataQuality: {
      type: "object",
      additionalProperties: false,
      required: ["status", "totalIssueCount", "issues", "unavailableMetricKeys"],
      properties: {
        status: { type: "string", enum: ["complete", "partial"] },
        totalIssueCount: { type: "integer", minimum: 0 },
        issues: { type: "array", maxItems: 50, items: { $ref: "#/components/schemas/DashboardDataQualityIssue" } },
        unavailableMetricKeys: { type: "array", items: { type: "string" } }
      }
    },
    DashboardDataQualityIssue: {
      type: "object",
      additionalProperties: false,
      required: ["code", "metricKey", "message", "entityType", "entityId"],
      properties: {
        code: { type: "string", enum: ["project_identity_mismatch", "estimate_project_lineage_mismatch", "finance_project_lineage_mismatch", "task_project_lineage_mismatch", "assignee_identity_mismatch", "module_aggregate_unavailable"] },
        metricKey: { type: "string", minLength: 1 },
        message: { type: "string", minLength: 1 },
        entityType: { type: "string", enum: ["project", "estimate", "finance_bucket", "task", "user"], nullable: true },
        entityId: { type: "string", nullable: true }
      }
    },
    DashboardPeriod: {
      type: "object",
      required: ["days", "startAt", "endAt"],
      properties: {
        days: { type: "integer", enum: [...SUPER_ADMIN_DASHBOARD_PERIOD_DAYS] },
        startAt: dateTime,
        endAt: dateTime
      }
    },
    DashboardComparisonWindow: {
      type: "object", additionalProperties: false,
      required: ["timezone", "current", "previous", "partialFinalDay"],
      properties: {
        timezone: { type: "string", enum: ["UTC"] },
        current: { $ref: "#/components/schemas/DashboardPeriod" },
        previous: { $ref: "#/components/schemas/DashboardPeriod" },
        partialFinalDay: { type: "boolean" }
      }
    },
    DashboardComparisonMetric: {
      type: "object", additionalProperties: false,
      required: ["unit", "timeBasis", "current", "previous", "delta", "changeBps", "changeKind", "currentStatus", "previousStatus", "currentUnavailableReason", "previousUnavailableReason"],
      properties: {
        unit: { type: "string", enum: ["count", "paise"] },
        timeBasis: { type: "string", enum: ["event_window"] },
        current: { type: "integer", minimum: 0, nullable: true },
        previous: { type: "integer", minimum: 0, nullable: true },
        delta: { type: "integer", nullable: true },
        changeBps: { type: "integer", nullable: true },
        changeKind: { type: "string", enum: ["percentage", "new", "no_change", "unavailable"] },
        currentStatus: { type: "string", enum: ["available", "unavailable"] },
        previousStatus: { type: "string", enum: ["available", "unavailable"] },
        currentUnavailableReason: { type: "string", nullable: true },
        previousUnavailableReason: { type: "string", nullable: true }
      }
    },
    DashboardComparisonBucket: {
      type: "object", additionalProperties: false,
      required: ["dayIndex", "date", "projectsCreated", "clientsCreated", "projectsCompleted", "executionTasksCompleted", "estimatesApproved", "designPlansApproved", "recordedExpensesPaise"],
      properties: {
        dayIndex: { type: "integer", minimum: 0, maximum: 89 },
        date: { type: "string", format: "date" },
        projectsCreated: { type: "integer", minimum: 0, nullable: true },
        clientsCreated: { type: "integer", minimum: 0, nullable: true },
        projectsCompleted: { type: "integer", minimum: 0, nullable: true },
        executionTasksCompleted: { type: "integer", minimum: 0, nullable: true },
        estimatesApproved: { type: "integer", minimum: 0, nullable: true },
        designPlansApproved: { type: "integer", minimum: 0, nullable: true },
        recordedExpensesPaise: { type: "integer", minimum: 0, nullable: true }
      }
    },
    DashboardComparison: {
      type: "object", additionalProperties: false,
      required: ["window", "metrics", "currentBuckets", "previousBuckets"],
      properties: {
        window: { $ref: "#/components/schemas/DashboardComparisonWindow" },
        metrics: {
          type: "object", additionalProperties: false,
          required: [...DASHBOARD_COMPARISON_METRIC_KEYS],
          properties: Object.fromEntries(DASHBOARD_COMPARISON_METRIC_KEYS.map((key) => [key, { $ref: "#/components/schemas/DashboardComparisonMetric" }]))
        },
        currentBuckets: { type: "array", maxItems: 90, items: { $ref: "#/components/schemas/DashboardComparisonBucket" } },
        previousBuckets: { type: "array", maxItems: 90, items: { $ref: "#/components/schemas/DashboardComparisonBucket" } }
      }
    },
    DashboardProjectsMetrics: {
      type: "object", additionalProperties: false,
      required: ["total", "createdInPeriod", "completedInPeriod", "planning", "active", "onHold", "completed", "liveOverdue", "completedLate", "completionRate", "atRisk"],
      properties: {
        total: { type: "integer", minimum: 0 }, createdInPeriod: { type: "integer", minimum: 0 }, completedInPeriod: { type: "integer", minimum: 0 },
        planning: { type: "integer", minimum: 0 }, active: { type: "integer", minimum: 0 },
        onHold: { type: "integer", minimum: 0 }, completed: { type: "integer", minimum: 0 },
        liveOverdue: { type: "integer", minimum: 0 }, completedLate: { type: "integer", minimum: 0 },
        completionRate: { $ref: "#/components/schemas/DashboardRatio" }, atRisk: { type: "integer", minimum: 0 }
      }
    },
    DashboardClientMetrics: {
      type: "object", additionalProperties: false,
      required: ["accountsStatus", "relationshipsStatus", "accountsUnavailableReason", "relationshipsUnavailableReason", "registeredAccounts", "activeAccounts", "inactiveAccounts", "accountsCreatedInPeriod", "clientsWithProjects", "clientsWithActiveProjects", "unlinkedProjects", "invalidProjectClientLinks"],
      properties: {
        accountsStatus: { type: "string", enum: ["available", "unavailable"] },
        relationshipsStatus: { type: "string", enum: ["available", "unavailable"] },
        accountsUnavailableReason: { type: "string", nullable: true },
        relationshipsUnavailableReason: { type: "string", nullable: true },
        ...Object.fromEntries([
          "registeredAccounts", "activeAccounts", "inactiveAccounts", "accountsCreatedInPeriod",
          "clientsWithProjects", "clientsWithActiveProjects", "unlinkedProjects", "invalidProjectClientLinks"
        ].map((key) => [key, { type: "integer", minimum: 0, nullable: true }]))
      }
    },
    DashboardEstimationMetrics: {
      type: "object", additionalProperties: false,
      required: ["eligibleProjects", "trackedProjects", "unavailableProjects", "noEstimate", "draftInternal", "readyToSend", "awaitingClient", "changesRequested", "clientApproved", "approvedSubtotalPaise", "approvedGstPaise", "approvedContractTotalPaise", "medianWaitingAgeDays", "oldestWaitingAgeDays"],
      properties: {
        eligibleProjects: { type: "integer", minimum: 0 }, trackedProjects: { type: "integer", minimum: 0 }, unavailableProjects: { type: "integer", minimum: 0 },
        noEstimate: { type: "integer", minimum: 0 }, draftInternal: { type: "integer", minimum: 0 }, readyToSend: { type: "integer", minimum: 0 }, awaitingClient: { type: "integer", minimum: 0 }, changesRequested: { type: "integer", minimum: 0 }, clientApproved: { type: "integer", minimum: 0 },
        approvedSubtotalPaise: { type: "integer", minimum: 0 }, approvedGstPaise: { type: "integer", minimum: 0 }, approvedContractTotalPaise: { type: "integer", minimum: 0 },
        medianWaitingAgeDays: { type: "integer", minimum: 0, nullable: true }, oldestWaitingAgeDays: { type: "integer", minimum: 0, nullable: true }
      }
    },
    DashboardDesignMetrics: {
      type: "object", additionalProperties: false,
      required: ["eligibleProjects", "trackedProjects", "unavailableProjects", "pendingAssignment", "assigned", "inProgress", "readyForClient", "changesRequested", "approved", "approvalRate", "oldestPendingReviewAgeDays", "failedDeliveryCount", "disabledDeliveryCount"],
      properties: {
        eligibleProjects: { type: "integer", minimum: 0 }, trackedProjects: { type: "integer", minimum: 0 }, unavailableProjects: { type: "integer", minimum: 0 },
        pendingAssignment: { type: "integer", minimum: 0 }, assigned: { type: "integer", minimum: 0 }, inProgress: { type: "integer", minimum: 0 }, readyForClient: { type: "integer", minimum: 0 }, changesRequested: { type: "integer", minimum: 0 }, approved: { type: "integer", minimum: 0 },
        approvalRate: { $ref: "#/components/schemas/DashboardRatio" }, oldestPendingReviewAgeDays: { type: "integer", minimum: 0, nullable: true }, failedDeliveryCount: { type: "integer", minimum: 0 }, disabledDeliveryCount: { type: "integer", minimum: 0 }
      }
    },
    DashboardProcurementMetrics: {
      type: "object", additionalProperties: false,
      required: ["eligibleProjects", "trackedProjects", "unavailableProjects", "notStarted", "open", "inProgress", "completed", "plannedAmountPaise", "postedSpendPaise", "variancePaise", "averageProgress"],
      properties: {
        eligibleProjects: { type: "integer", minimum: 0 }, trackedProjects: { type: "integer", minimum: 0 }, unavailableProjects: { type: "integer", minimum: 0 }, notStarted: { type: "integer", minimum: 0 }, open: { type: "integer", minimum: 0 }, inProgress: { type: "integer", minimum: 0 }, completed: { type: "integer", minimum: 0 },
        plannedAmountPaise: { type: "integer", minimum: 0, nullable: true }, postedSpendPaise: { type: "integer", minimum: 0 }, variancePaise: { type: "integer", nullable: true }, averageProgress: { $ref: "#/components/schemas/DashboardRatio" }
      }
    },
    DashboardBudgetPoint: {
      type: "object", additionalProperties: false,
      required: ["date", "budgetUsedPaise", "vendorPaymentsPaise"],
      description: "Cumulative amounts at UTC day close or observation time. Null indicates missing history.",
      properties: {
        date: { type: "string", format: "date" },
        budgetUsedPaise: { ...dashboardCount, nullable: true },
        vendorPaymentsPaise: { ...dashboardCount, nullable: true }
      }
    },
    DashboardBudgetHistory: {
      type: "object", additionalProperties: false,
      required: ["opening", "days", "verifiedProjectCount", "excludedProjectCount"],
      properties: {
        ...dashboardCoverage,
        opening: { $ref: "#/components/schemas/DashboardBudgetPoint" },
        days: { type: "array", maxItems: 90, items: { $ref: "#/components/schemas/DashboardBudgetPoint" } }
      }
    },
    DashboardOverruns: {
      type: "object", additionalProperties: false,
      description: "Current deficits summed per verified project. The two thresholds overlap. Projects are ordered by usable excess descending, then ID.",
      required: ["verifiedProjectCount", "excludedProjectCount", "overBudgetCount", "overApprovedCount", "usableExcessPaise", "approvedExcessPaise", "projects"],
      properties: {
        ...dashboardCoverage, overBudgetCount: dashboardCount, overApprovedCount: dashboardCount,
        usableExcessPaise: dashboardCount, approvedExcessPaise: dashboardCount,
        projects: { type: "array", maxItems: 50, items: {
          type: "object", additionalProperties: false,
          required: ["projectId", "projectName", "approvedSubtotalPaise", "costBudgetPaise", "budgetUsedPaise", "recordedCostPaise", "overheadPaise", "usableExcessPaise", "approvedExcessPaise"],
          properties: {
            projectId: id, projectName: { type: "string" }, approvedSubtotalPaise: dashboardCount,
            costBudgetPaise: dashboardCount, budgetUsedPaise: dashboardCount, recordedCostPaise: dashboardCount,
            overheadPaise: dashboardCount, usableExcessPaise: dashboardCount, approvedExcessPaise: dashboardCount
          }
        } }
      }
    },
    DashboardFinanceMetrics: {
      type: "object", additionalProperties: false,
      required: ["projectCount", "approvedContractTotalPaise", "approvedGstPaise", "approvedSubtotalPaise", "targetProfitPaise", "costBudgetPaise", "procurementCostPaise", "employeePaymentPaise", "otherExpensePaise", "directSpendPaise", "overheadPaise", "recordedCostPaise", "remainingBudgetPaise", "currentProfitPaise", "currentMarginBps", "overBudgetProjectCount", "overdueProjectCount", "lateCompletedProjectCount", "overdueTaskCount"],
      properties: {
        budgetHistory: { $ref: "#/components/schemas/DashboardBudgetHistory" },
        overruns: { $ref: "#/components/schemas/DashboardOverruns" },
        commitmentBudget: { $ref: "#/components/schemas/ProjectFinanceCommitmentPortfolioSummary" },
        approvedRoundOffPaise: { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER, description: "Sum of approved project final-total rounding adjustments; absent for historical unrounded baselines." },
        projectCount: { type: "integer", minimum: 0 }, approvedContractTotalPaise: { type: "integer", minimum: 0 }, approvedGstPaise: { type: "integer", minimum: 0 }, approvedSubtotalPaise: { type: "integer", minimum: 0 }, targetProfitPaise: { type: "integer", minimum: 0 }, costBudgetPaise: { type: "integer", minimum: 0 }, procurementCostPaise: { type: "integer", minimum: 0 }, employeePaymentPaise: { type: "integer", minimum: 0 }, otherExpensePaise: { type: "integer", minimum: 0 }, directSpendPaise: { type: "integer", minimum: 0 }, overheadPaise: { type: "integer", minimum: 0 }, recordedCostPaise: { type: "integer", minimum: 0 }, remainingBudgetPaise: { type: "integer" }, currentProfitPaise: { type: "integer" }, currentMarginBps: { type: "integer", nullable: true }, overBudgetProjectCount: { type: "integer", minimum: 0 }, overdueProjectCount: { type: "integer", minimum: 0 }, lateCompletedProjectCount: { type: "integer", minimum: 0 }, overdueTaskCount: { type: "integer", minimum: 0 }
      }
    },
    DashboardExecutionMetrics: {
      type: "object", additionalProperties: false,
      required: ["total", "open", "inProgress", "completed", "completedInPeriod", "overdue", "unassigned", "overdueUnassigned", "weightedProgress", "projectDistribution", "roleDistribution"],
      properties: {
        total: { type: "integer", minimum: 0 }, open: { type: "integer", minimum: 0 }, inProgress: { type: "integer", minimum: 0 }, completed: { type: "integer", minimum: 0 }, completedInPeriod: { type: "integer", minimum: 0 }, overdue: { type: "integer", minimum: 0 }, unassigned: { type: "integer", minimum: 0 }, overdueUnassigned: { type: "integer", minimum: 0 },
        weightedProgress: { allOf: [{ $ref: "#/components/schemas/DashboardRatio" }, { type: "object", required: ["fallbackTaskCount"], properties: { fallbackTaskCount: { type: "integer", minimum: 0 } } }] },
        projectDistribution: { type: "array", maxItems: 50, items: { type: "object", additionalProperties: false, required: ["projectId", "taskCount"], properties: { projectId: id, taskCount: { type: "integer", minimum: 0 } } } },
        roleDistribution: { type: "array", items: { type: "object", additionalProperties: false, required: ["role", "taskCount"], properties: { role: { type: "string" }, taskCount: { type: "integer", minimum: 0 } } } }
      }
    },
    DashboardWorkforceMetrics: {
      type: "object", additionalProperties: false,
      required: ["activeWorkers", "assignedWorkers", "unassignedWorkers", "activeAssignedTaskCount", "activeUnassignedTaskCount", "completedInPeriodTaskCount", "overCapacityWorkers", "capacityAvailable", "inactiveAssigneeTaskCount", "kpiEligibleWorkers", "kpiUnavailableWorkers", "averageKpi", "roleDistribution"],
      properties: {
        activeWorkers: { type: "integer", minimum: 0 }, assignedWorkers: { type: "integer", minimum: 0 }, unassignedWorkers: { type: "integer", minimum: 0 }, activeAssignedTaskCount: { type: "integer", minimum: 0 }, activeUnassignedTaskCount: { type: "integer", minimum: 0 }, completedInPeriodTaskCount: { type: "integer", minimum: 0 }, overCapacityWorkers: { type: "integer", minimum: 0, nullable: true }, capacityAvailable: { type: "boolean" }, inactiveAssigneeTaskCount: { type: "integer", minimum: 0 }, kpiEligibleWorkers: { type: "integer", minimum: 0 }, kpiUnavailableWorkers: { type: "integer", minimum: 0 }, averageKpi: { $ref: "#/components/schemas/DashboardRatio" },
        roleDistribution: { type: "array", items: { type: "object", additionalProperties: false, required: ["role", "workerCount"], properties: { role: { type: "string", enum: [...WORKER_ROLES] }, workerCount: { type: "integer", minimum: 0 } } } }
      }
    },
    DashboardGovernanceMetrics: {
      type: "object", additionalProperties: false,
      required: ["pendingInvitations", "expiredInvitations", "failedInvitationDeliveries", "pendingAccessRequests", "pendingClientResponses", "pendingDesignResponses", "failedClientDeliveries", "disabledClientDeliveries", "failedDesignDeliveries", "disabledDesignDeliveries"],
      properties: Object.fromEntries(["pendingInvitations", "expiredInvitations", "failedInvitationDeliveries", "pendingAccessRequests", "pendingClientResponses", "pendingDesignResponses", "failedClientDeliveries", "disabledClientDeliveries", "failedDesignDeliveries", "disabledDesignDeliveries"].map((key) => [key, { type: "integer", minimum: 0 }]))
    },
    DashboardRiskMetrics: {
      type: "object", additionalProperties: false,
      required: ["projectDistribution", "factorDistribution", "topProjects"],
      properties: {
        projectDistribution: { type: "object", additionalProperties: false, required: ["gray", "green", "yellow", "red"], properties: Object.fromEntries(DASHBOARD_RISK_LEVELS.map((level) => [level, { type: "integer", minimum: 0 }])) },
        factorDistribution: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "level", "reasonCode", "occurrenceCount", "projectCount"], properties: { kind: { type: "string", enum: [...DASHBOARD_RISK_FACTORS] }, level: { type: "string", enum: ["yellow", "red"] }, reasonCode: { type: "string", enum: [...DASHBOARD_RISK_REASON_CODES] }, occurrenceCount: { type: "integer", minimum: 0 }, projectCount: { type: "integer", minimum: 0 } } } },
        topProjects: { type: "array", maxItems: 10, items: { type: "object", additionalProperties: false, required: ["projectId", "projectName", "projectStatus", "risk"], properties: { projectNumber, projectId: id, projectName: { type: "string" }, projectStatus: { type: "string", enum: ["planning", "active", "on_hold", "completed"] }, risk: { $ref: "#/components/schemas/DashboardProjectRisk" } } } }
      }
    },
    DashboardProjectRisk: {
      type: "object", additionalProperties: false, required: ["level", "factors"],
      properties: { level: { type: "string", enum: [...DASHBOARD_RISK_LEVELS] }, factors: { type: "array", maxItems: 50, items: { $ref: "#/components/schemas/DashboardRiskFactor" } } }
    },
    DashboardTrendBucket: {
      type: "object", additionalProperties: false,
      required: ["date", "projectsCreated", "projectsCompleted", "estimatesApproved", "designPlansApproved", "workflowTasksCompleted", "ledgerExpensesPostedPaise"],
      properties: { date: { type: "string", format: "date" }, projectsCreated: { type: "integer", minimum: 0 }, projectsCompleted: { type: "integer", minimum: 0 }, estimatesApproved: { type: "integer", minimum: 0 }, designPlansApproved: { type: "integer", minimum: 0 }, workflowTasksCompleted: { type: "integer", minimum: 0 }, ledgerExpensesPostedPaise: { type: "integer", minimum: 0 } }
    },
    DashboardProjectRow: {
      type: "object", additionalProperties: false,
      required: ["projectId", "projectName", "projectStatus", "location", "plannedStartAt", "plannedEndAt", "actualEndAt", "manager", "estimate", "designPlan", "procurement", "execution", "finance", "risk"],
      properties: {
        projectNumber,
        projectId: id, projectName: { type: "string" }, projectStatus: { type: "string", enum: ["planning", "active", "on_hold", "completed"] }, location: { type: "string" }, plannedStartAt: dateTime, plannedEndAt: { ...dateTime, nullable: true }, actualEndAt: { ...dateTime, nullable: true },
        manager: { type: "object", nullable: true, additionalProperties: false, required: ["id", "name"], properties: { id, name: { type: "string" } } },
        estimate: { type: "object", nullable: true, additionalProperties: false, required: ["id", "projectId", "resolvedProjectId", "projectLinkSource", "version", "reviewRoundId", "status"], properties: { id, projectId: { type: "string", nullable: true }, resolvedProjectId: id, projectLinkSource: { type: "string", enum: ["estimate", "lead", "estimate_and_lead"] }, version: { type: "integer", minimum: 1 }, reviewRoundId: { type: "string", nullable: true }, status: { type: "string" } } },
        designPlan: { type: "object", nullable: true, additionalProperties: false, required: ["estimateId", "version", "status", "reviewRoundId"], properties: { estimateId: id, version: { type: "integer", minimum: 0 }, status: { type: "string", enum: [...DESIGN_PLAN_STATUSES] }, reviewRoundId: { type: "string", nullable: true } } },
        procurement: { type: "object", nullable: true, additionalProperties: false, required: ["taskId", "estimateId", "designPlanVersion", "status", "progress", "approvedAmountPaise", "postedSpendPaise", "variancePaise", "sourceSectionIds", "sourceLineItemKeys"], properties: { taskId: id, estimateId: id, designPlanVersion: { type: "integer", minimum: 0 }, status: { type: "string", enum: [...PROJECT_WORKFLOW_TASK_STATUSES] }, progress: { type: "integer", minimum: 0, maximum: 100 }, approvedAmountPaise: { type: "integer", minimum: 0, nullable: true }, postedSpendPaise: { type: "integer", minimum: 0 }, variancePaise: { type: "integer", nullable: true }, sourceSectionIds: { type: "array", maxItems: 50, items: id }, sourceLineItemKeys: { type: "array", maxItems: 50, items: id } } },
        execution: { type: "object", additionalProperties: false, required: ["taskIds", "assigneeWorkerIds", "sourceSectionIds", "sourceLineItemKeys", "taskCount", "overdueTaskCount", "unassignedTaskCount", "progress"], properties: { taskIds: { type: "array", maxItems: 50, items: id }, assigneeWorkerIds: { type: "array", maxItems: 50, items: id }, sourceSectionIds: { type: "array", maxItems: 50, items: id }, sourceLineItemKeys: { type: "array", maxItems: 50, items: id }, taskCount: { type: "integer", minimum: 0 }, overdueTaskCount: { type: "integer", minimum: 0 }, unassignedTaskCount: { type: "integer", minimum: 0 }, progress: { allOf: [{ $ref: "#/components/schemas/DashboardRatio" }, { type: "object", required: ["fallbackTaskCount"], properties: { fallbackTaskCount: { type: "integer", minimum: 0 } } }] } } },
        finance: { type: "object", nullable: true, additionalProperties: false, required: ["bucketId", "version", "estimateId", "estimateVersion", "estimateReviewRoundId", "designPlanVersion", "approvedSubtotalPaise", "recordedCostPaise", "currentProfitPaise", "currentMarginBps"], properties: { bucketId: id, version: { type: "integer", minimum: 1 }, estimateId: id, estimateVersion: { type: "integer", minimum: 1 }, estimateReviewRoundId: { type: "string", nullable: true }, designPlanVersion: { type: "integer", minimum: 0 }, approvedSubtotalPaise: { type: "integer", minimum: 0 }, recordedCostPaise: { type: "integer", minimum: 0 }, currentProfitPaise: { type: "integer" }, currentMarginBps: { type: "integer", nullable: true } } },
        risk: { $ref: "#/components/schemas/DashboardProjectRisk" }
      }
    },
    DashboardWorkforceRow: {
      type: "object", additionalProperties: false,
      required: ["workerId", "workerName", "role", "assignmentState", "activeTaskCount", "completedInPeriod", "plannedEffort", "completedEffort", "remainingEffort", "remainingWorkloadPercentage", "capacityEffort", "capacityAvailable", "capacityState", "kpi"],
      properties: { workerId: id, workerName: { type: "string" }, role: { type: "string", enum: [...WORKER_ROLES] }, assignmentState: { type: "string", enum: [...DASHBOARD_WORKFORCE_ASSIGNMENT_STATES] }, activeTaskCount: { type: "integer", minimum: 0 }, completedInPeriod: { type: "integer", minimum: 0 }, plannedEffort: { type: "integer", minimum: 0 }, completedEffort: { type: "integer", minimum: 0 }, remainingEffort: { type: "integer", minimum: 0 }, remainingWorkloadPercentage: { type: "integer", minimum: 0, maximum: 100 }, capacityEffort: { type: "integer", minimum: 0, nullable: true }, capacityAvailable: { type: "boolean" }, capacityState: { type: "string", enum: [...DASHBOARD_WORKFORCE_CAPACITY_STATES] }, kpi: { type: "object", additionalProperties: false, required: ["availability", "scoreBps", "eligibleComponentCount"], properties: { availability: { type: "string", enum: [...DASHBOARD_KPI_AVAILABILITY] }, scoreBps: { type: "integer", minimum: 0, maximum: 10000, nullable: true }, eligibleComponentCount: { type: "integer", minimum: 0 } } } }
    },
    SuperAdminDashboardOverview: {
      type: "object",
      additionalProperties: false,
      required: ["observedAt", "period", "projects", "clients", "estimation", "design", "procurement", "finance", "execution", "workforce", "governance", "risk", "trends", "comparison", "dataQuality"],
      properties: {
        observedAt: dateTime,
        period: { $ref: "#/components/schemas/DashboardPeriod" },
        projects: { $ref: "#/components/schemas/DashboardProjectsMetrics" },
        clients: { $ref: "#/components/schemas/DashboardClientMetrics" },
        estimation: { $ref: "#/components/schemas/DashboardEstimationMetrics" },
        design: { $ref: "#/components/schemas/DashboardDesignMetrics" },
        procurement: { $ref: "#/components/schemas/DashboardProcurementMetrics" },
        finance: { $ref: "#/components/schemas/DashboardFinanceMetrics" },
        execution: { $ref: "#/components/schemas/DashboardExecutionMetrics" },
        workforce: { $ref: "#/components/schemas/DashboardWorkforceMetrics" },
        governance: { $ref: "#/components/schemas/DashboardGovernanceMetrics" },
        risk: { $ref: "#/components/schemas/DashboardRiskMetrics" },
        trends: { type: "array", maxItems: 90, items: { $ref: "#/components/schemas/DashboardTrendBucket" } },
        comparison: { $ref: "#/components/schemas/DashboardComparison" },
        dataQuality: { $ref: "#/components/schemas/DashboardDataQuality" }
      }
    },
    SuperAdminDashboardProjectPage: dashboardPageSchema("DashboardProjectRow"),
    SuperAdminDashboardWorkforcePage: dashboardPageSchema("DashboardWorkforceRow"),
    MaterialSignoffAction: {
      type: "object", additionalProperties: false,
      required: ["action", "sourceDigest", "expectedVersion", "idempotencyKey"],
      properties: {
        action: { type: "string", enum: ["save_checklist", "submit_checklist", "save_draft", "submit_requirements", "acknowledge_checklist", "request_clarification", "submit_review", "decide", "withdraw"] },
        sourceDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
        expectedVersion: { type: "integer", minimum: 0 },
        idempotencyKey: { type: "string", minLength: 8, maxLength: 120 },
        submittedVersion: { type: "integer", minimum: 1, description: "Required for acknowledge_checklist. Identifies the exact Designer submission." },
        items: { type: "array", minItems: 1, maxItems: 100, items: {
          type: "object", additionalProperties: false, required: ["key", "answers"],
          properties: { key: id, answers: { $ref: "#/components/schemas/GenericJsonObject" },
            manualQuantity: { type: "string", description: "Designer-verified purchase quantity for a manually selected material." },
            manualUnit: { type: "string" } }
        } },
        itemKey: id,
        answers: { type: "object", additionalProperties: true, description: "Designer checklist answers for save_checklist or submit_checklist, or the answers for an individual material review or decision." },
        decision: { type: "string", enum: ["approve", "reject", "clarify"] },
        remarks: { type: "string", maxLength: 2000 }
      }
    },
    MaterialSignoffProjectView: {
      type: "object", additionalProperties: true, required: ["projectId", "source", "items", "handover"],
      properties: {
        projectId: id, source: { $ref: "#/components/schemas/GenericJsonObject" },
        items: { type: "array", items: { $ref: "#/components/schemas/GenericJsonObject" } },
        projectChecklist: { type: "object", description: "Project Designer handover. Procurement receives submitted evidence, never the Designer draft.",
          required: ["template", "answers", "canEdit"], properties: {
            template: { $ref: "#/components/schemas/GenericJsonObject" },
            answers: { $ref: "#/components/schemas/GenericJsonObject" }, canEdit: { type: "boolean" }, hasDraft: { type: "boolean" },
            blockingMaterialKeys: { type: "array", items: id, description: "Material reviews that need separate follow-up." },
            submitted: { type: "object", required: ["template", "answers"], properties: {
              template: { $ref: "#/components/schemas/GenericJsonObject" }, answers: { $ref: "#/components/schemas/GenericJsonObject" }
            } }
          } },
        handover: { type: "object", nullable: true,
          required: ["submittedVersion", "submittedBy", "submittedAt", "itemKeys"], properties: {
            submittedVersion: { type: "integer", minimum: 1 }, submittedBy: { type: "string" },
            submittedAt: { type: "string", format: "date-time" },
            itemKeys: { type: "array", items: id, description: "Exact material keys retained in this submitted checklist version." },
            acknowledgedBy: { type: "string" }, acknowledgedAt: { type: "string", format: "date-time" }
          } }
      }
    },
    SalesDesignHandoffTaskPage: { type: "object", required: ["items", "total", "limit", "offset"], properties: {
      total: { type: "integer" }, limit: { type: "integer" }, offset: { type: "integer" },
      items: { type: "array", items: { type: "object", additionalProperties: false,
        required: ["estimateId", "leadId", "projectId", "projectName", "clientName", "version", "status", "readOnly"], properties: {
          estimateId: { type: "string" }, leadId: { type: "string" }, projectId: { type: "string", nullable: true },
          projectName: { type: "string" }, clientName: { type: "string" }, version: { type: "integer" },
          status: { type: "string", enum: ["not_started", "draft", "awaiting_designer", "acknowledged"] }, readOnly: { type: "boolean" }
        } } }
    } },
    GenericJsonObject: {
      type: "object",
      additionalProperties: true,
      description: "Generic placeholder for a route whose private Zod schema has not yet been exported to OpenAPI."
    },
    ApiErrorResponse: {
      type: "object",
      required: ["error"],
      properties: {
        error: {
          type: "object",
          required: ["code", "message"],
          properties: {
            code: { type: "string" },
            message: { type: "string" },
            fields: {
              type: "object",
              additionalProperties: { type: "string" }
            }
          }
        }
      }
    },
    Pagination: {
      type: "object",
      required: ["limit", "offset", "total", "hasMore"],
      properties: {
        limit: { type: "integer", minimum: 1 },
        offset: { type: "integer", minimum: 0 },
        total: { type: "integer", minimum: 0 },
        hasMore: { type: "boolean" }
      }
    },
    Role: { type: "string", enum: [...ROLE_CODES] },
    WorkerRole: { type: "string", enum: [...WORKER_ROLES] },
    PermissionCode: { type: "string", enum: [...PERMISSION_CODES] },
    PublicUser: {
      type: "object",
      required: ["id", "name", "email", "role"],
      properties: {
        id,
        name: { type: "string", minLength: 1 },
        email: { type: "string", format: "email" },
        role: { $ref: "#/components/schemas/Role" },
        avatar: { type: "string" },
        profilePhotoVersion: {
          type: "integer",
          minimum: 1,
          description: "Present only while a profile photo exists; omitted otherwise. Storage keys and URLs are never exposed."
        }
      }
    },
    ProfilePhotoUserResult: {
      type: "object",
      additionalProperties: false,
      required: ["user"],
      properties: { user: { $ref: "#/components/schemas/PublicUser" } }
    },
    ProfilePhotoUploadRequest: {
      type: "object",
      additionalProperties: false,
      required: ["photo"],
      properties: {
        photo: {
          type: "string",
          format: "binary",
          description: "Exactly one JPEG, PNG, or WebP image of at most 5 MB and 4096 x 4096 pixels, verified by file signature. It is re-encoded as a 512 x 512 JPEG without metadata. Errors: 400 PROFILE_PHOTO_INVALID, 413 PROFILE_PHOTO_TOO_LARGE, 409 PROFILE_PHOTO_CONFLICT."
        }
      }
    },
    AuthPayload: {
      type: "object",
      required: ["token", "user"],
      properties: {
        token: {
          type: "string",
          description: "Raw JWT. Paste this value into Swagger Authorize without adding Bearer."
        },
        user: { $ref: "#/components/schemas/PublicUser" }
      }
    },
    AuthorizationSnapshot: {
      type: "object",
      required: ["role", "policyVersion", "permissions"],
      properties: {
        role: { $ref: "#/components/schemas/Role" },
        policyVersion: { type: "string" },
        permissions: {
          type: "array",
          uniqueItems: true,
          items: { $ref: "#/components/schemas/PermissionCode" }
        }
      }
    },
    LoginRequest: {
      type: "object",
      required: ["email", "password"],
      properties: {
        email: { type: "string", format: "email" },
        password: { type: "string", format: "password", minLength: 1 }
      }
    },
    ClientSignupRequest: {
      type: "object",
      additionalProperties: false,
      required: ["name", "email", "mobile", "password", "passwordConfirmation"],
      properties: {
        name: { type: "string", minLength: 1 },
        email: { type: "string", format: "email" },
        mobile: { type: "string", minLength: 1 },
        address: { type: "string", description: "Optional. Omitted or blank addresses are stored as null." },
        password: { type: "string", format: "password", minLength: 12, maxLength: 128 },
        passwordConfirmation: {
          type: "string",
          format: "password",
          description: "Must exactly match password."
        }
      }
    },
    PasswordResetRequest: {
      type: "object",
      additionalProperties: false,
      required: ["email"],
      properties: {
        email: { type: "string", format: "email" }
      }
    },
    PasswordResetInspectRequest: {
      type: "object",
      additionalProperties: false,
      required: ["token"],
      properties: {
        token: {
          type: "string",
          minLength: 43,
          maxLength: 43,
          pattern: "^[A-Za-z0-9_-]{43}$"
        }
      }
    },
    PasswordResetCompleteRequest: {
      type: "object",
      additionalProperties: false,
      required: ["token", "password", "passwordConfirmation"],
      properties: {
        token: {
          type: "string",
          minLength: 43,
          maxLength: 43,
          pattern: "^[A-Za-z0-9_-]{43}$"
        },
        password: {
          type: "string",
          format: "password",
          minLength: 12,
          maxLength: 128
        },
        passwordConfirmation: {
          type: "string",
          format: "password",
          description: "Must exactly match password."
        }
      }
    },
    PasswordResetAccepted: {
      type: "object",
      additionalProperties: false,
      required: ["accepted"],
      properties: { accepted: { type: "boolean", enum: [true] } }
    },
    PasswordResetAvailable: {
      type: "object",
      additionalProperties: false,
      required: ["available"],
      properties: { available: { type: "boolean", enum: [true] } }
    },
    PasswordResetCompleted: {
      type: "object",
      additionalProperties: false,
      required: ["reset"],
      properties: { reset: { type: "boolean", enum: [true] } }
    },
    InvitationInspectRequest: {
      type: "object",
      additionalProperties: false,
      required: ["token"],
      properties: { token: { type: "string" } }
    },
    InvitationAcceptRequest: {
      type: "object",
      additionalProperties: false,
      required: ["token", "password", "passwordConfirmation"],
      properties: {
        token: { type: "string" },
        password: { type: "string", format: "password", minLength: 12, maxLength: 128 },
        passwordConfirmation: {
          type: "string",
          format: "password",
          description: "Must exactly match password."
        }
      }
    },
    NumberedProjectRead: { type: "object", additionalProperties: true,
      required: ["id", "name", "projectNumber"], properties: { id, name: { type: "string" }, projectNumber },
      description: "Existing role-scoped Project projection. Additional fields depend on the caller; generated Project ID is live read-only metadata." },
    NumberedProjectPage: { type: "object", required: ["items", "pagination"], properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/NumberedProjectRead" } },
      pagination: { $ref: "#/components/schemas/Pagination" }
    } },
    ProjectIntakeRecord: { type: "object", additionalProperties: true, properties: { ...projectIntakeProperties, ...LEAD_SITE_COLUMN_PROPERTIES, ...LEAD_FLOOR_PLAN_READ_PROPERTY, ...LEAD_FOLLOW_UP_LEAD_PROPERTIES, benchmark: { allOf: [{ $ref: "#/components/schemas/LeadBenchmarkComparison" }], nullable: true, readOnly: true }, projectNumber, ownerId: { ...id, nullable: true, description: "Sales owner of a Lead; null for an unassigned Admin-initiated Lead." } }, description: "Existing authorized Lead or Admin project record with additive intake metadata. Historical missing scalar metadata reads as null and known languages as an empty array; other record fields retain their existing contracts." },
    ProjectLeadPage: { type: "object", required: ["items", "pagination"], properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/ProjectIntakeRecord" } },
      pagination: { $ref: "#/components/schemas/Pagination" }
    } },
    DesignerDraftContext: {
      type: "object", additionalProperties: false, required: ["mode", "reason", "lineId"],
      description: "Saved working-copy context returned only to the assigned primary Designer while the matching draft is editable.",
      properties: {
        mode: { type: "string", enum: ["add", "edit"] },
        reason: { type: "string", minLength: 1, maxLength: 2000 },
        lineId: { type: "string", minLength: 1, maxLength: 128 }
      }
    },
    PrivateDesignerEstimateDraftSave: { type: "object", additionalProperties: false,
      required: ["expectedDraftVersion", "sourceVersion", "mode", "reason", "input"], properties: {
        expectedDraftVersion: { type: "integer", minimum: 1, nullable: true },
        sourceVersion: { type: "integer", minimum: 1 },
        mode: { type: "string", enum: ["add", "edit"] },
        reason: { type: "string", minLength: 1, maxLength: 2000 },
        input: { $ref: "#/components/schemas/PrivateDesignerEstimateDraftInput" }
      } },
    PrivateDesignerEstimateDraftInput: { allOf: [{ $ref: "#/components/schemas/EstimateInput" }],
      not: { anyOf: [{ required: ["existingItemRevision"] }, { required: ["designerDraftSubmission"] },
        { required: ["designerAdditionPreview"] }, { required: ["designerAdditionProposalDigest"] }] } },
    PrivateDesignerEstimateDraftDiscard: { type: "object", additionalProperties: false, required: ["expectedDraftVersion"],
      properties: { expectedDraftVersion: { type: "integer", minimum: 1 },
        mode: { type: "string", enum: ["add", "edit"], description: "Required when both draft modes have saved records, including discarded drafts." } } },
    PrivateDesignerEstimateDraftDiscardResult: { type: "object", nullable: true, enum: [null] },
    PrivateDesignerEstimateDraftView: { type: "object", nullable: true, additionalProperties: false,
      required: ["id", "projectId", "estimateId", "version", "sourceVersion", "mode", "reason", "input", "stale", "updatedAt"],
      properties: {
        id, projectId: id, estimateId: id, version: { type: "integer", minimum: 1 }, sourceVersion: { type: "integer", minimum: 1 },
        mode: { type: "string", enum: ["add", "edit"] }, reason: { type: "string" },
        input: { type: "object", nullable: true, allOf: [{ $ref: "#/components/schemas/PrivateDesignerEstimateDraftInput" }] },
        stale: { type: "boolean" }, updatedAt: { type: "string", format: "date-time" }, legacyRecoveryRequired: { type: "boolean" },
        legacyRecoveryItem: { type: "object", additionalProperties: false, required: ["lineId", "name", "quantity", "unit"],
          properties: { lineId: id, name: { type: "string" }, quantity: { type: "number", minimum: 0 }, unit: { type: "string" } } }
      } },
    EstimateSubmitInput: { type: "object", properties: {
      expectedVersion: { type: "integer", minimum: 1, description: "Required for collaborative estimates." },
      approveSales: { type: "boolean", description: "Initial Sales quotation approval." },
      revisionReason: { type: "string", minLength: 1, maxLength: 2000 },
      designerAdditionPreview: { type: "boolean", enum: [true], description: "Preview a saved Designer addition after required costing." },
      designerAdditionProposalDigest: { type: "string", pattern: "^[a-f0-9]{64}$",
        description: "Request internal approval using the exact previewed saved addition." }
    } },
    EstimateExistingItemRevisionDecision: { type: "object", additionalProperties: false, required: ["expectedVersion", "decision", "note"], properties: {
      expectedVersion: { type: "integer", minimum: 1 }, decision: { type: "string", enum: ["approve", "return"] },
      note: { type: "string", minLength: 1, maxLength: 2000 }
    } },
    EstimateExistingItemRevision: { type: "object", additionalProperties: true, properties: {
      id: { type: "string" }, estimateId: { type: "string" }, projectId: { type: "string" }, lineId: { type: "string" },
      changeKind: { type: "string", enum: ["add", "edit"], description: "Existing records without a change kind are edits." },
      status: { type: "string", enum: ["preview", "pending", "returned", "approved", "awaiting_client", "client_approved", "client_changes_requested", "stale"] },
      expectedVersion: { type: "integer", minimum: 0 }, proposalDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
      originalLinePaise: { type: "integer", minimum: 0 }, proposedLinePaise: { type: "integer", minimum: 0 },
      originalSubtotalPaise: { type: "integer", minimum: 0 }, proposedSubtotalPaise: { type: "integer", minimum: 0 },
      originalTotalPaise: { type: "integer", minimum: 0 }, proposedTotalPaise: { type: "integer", minimum: 0 },
      approverRole: { type: "string", enum: ["estimator_sales", "super_admin"] }, reason: { type: "string" }, reviewerNote: { type: "string" },
      changes: { type: "array", items: { type: "object", properties: {
        label: { type: "string" }, approved: { type: "string" }, proposed: { type: "string" }
      } } }
    } },
    EstimateExistingItemRevisionList: { type: "array", items: { $ref: "#/components/schemas/EstimateExistingItemRevision" } },
    EstimateExistingItemRevisionBaseline: { type: "object", required: ["lineItems"], additionalProperties: false,
      properties: { lineItems: { type: "array", items: { type: "object", additionalProperties: true } } },
      description: "Included estimate lines from the verified Client-approved snapshot, scoped to the assigned primary Designer and presented under the estimate component visibility rules." },
    EstimateExistingItemRevisionInventory: { type: "object", required: ["lineItems"], additionalProperties: false,
      properties: { lineItems: { type: "array", items: { type: "object", additionalProperties: true } } },
      description: "Shared estimate lines with their saved values and stable line IDs, including saved exclusions. Scoped to the assigned primary Designer. Omits private drafts, the system-managed furniture visit fee, and internal PMC margin snapshots." },
    SalesEstimateRevisionRequest: { type: "object", additionalProperties: false, required: ["expectedVersion", "lineId", "reason"], properties: {
      expectedVersion: { type: "integer", minimum: 1 }, lineId: id, reason: { type: "string", minLength: 1, maxLength: 2000 }
    } },
    SalesEstimateRevisionWithdrawal: { type: "object", additionalProperties: false, required: ["expectedVersion"], properties: {
      expectedVersion: { type: "integer", minimum: 1 }
    } },
    ActiveSalesEstimateRevision: { type: "object", additionalProperties: false, required: ["lineId", "reason"], properties: {
      lineId: id, reason: { type: "string", minLength: 1, maxLength: 2000 }
    } },
    NumberedEstimateRecord: { type: "object", additionalProperties: true, properties: { projectNumber, ...QUOTATION_APPROVAL_PROPERTIES,
      designerDraftContext: { $ref: "#/components/schemas/DesignerDraftContext" },
      salesRevisionRequest: { $ref: "#/components/schemas/ActiveSalesEstimateRevision" },
      existingItemRevision: { $ref: "#/components/schemas/EstimateExistingItemRevision" },
      existingItemRevisionBaseline: { $ref: "#/components/schemas/EstimateExistingItemRevisionBaseline" },
      existingItemRevisionInventory: { $ref: "#/components/schemas/EstimateExistingItemRevisionInventory" },
      designerRemovableLineIds: { type: "array", uniqueItems: true, items: id,
        description: "Working-copy lines absent from the last approved scope, including excluded draft lines that can be re-added. Scoped to the assigned Designer's editable detail and save responses. Empty when identity cannot be verified." } },
      description: "Existing authorized estimate response with its canonical Lead project number. V3 staff GET/save responses include actor-scoped capabilities: canChangePricingMode permits assigned Sales initially or the assigned primary Designer after initial Client approval, subject to edit locks and item eligibility; canPrepareQuotationSubmission permits the assigned primary Designer or the assigned Sales estimator with an active Designer request to begin saving and submitting an editable post-approval revision, including unsaved changes; canPublishQuotation applies only to publication of the already-saved quotation. canSaveEstimateDraft and canRequestSalesEstimateRevision are the Sales save and Designer request controls. Preparation never bypasses save or publication validation. Other estimate fields retain their existing contracts." },
    NullableNumberedEstimateRecord: { type: "object", nullable: true, additionalProperties: true, properties: { projectNumber, ...QUOTATION_APPROVAL_PROPERTIES,
      designerDraftContext: { $ref: "#/components/schemas/DesignerDraftContext" },
      salesRevisionRequest: { $ref: "#/components/schemas/ActiveSalesEstimateRevision" },
      existingItemRevision: { $ref: "#/components/schemas/EstimateExistingItemRevision" },
      existingItemRevisionBaseline: { $ref: "#/components/schemas/EstimateExistingItemRevisionBaseline" },
      existingItemRevisionInventory: { $ref: "#/components/schemas/EstimateExistingItemRevisionInventory" },
      designerRemovableLineIds: { type: "array", uniqueItems: true, items: id,
        description: "Working-copy lines absent from the last approved scope, including excluded draft lines that can be re-added. Scoped to the assigned Designer's editable detail and save responses. Empty when identity cannot be verified." } },
      description: "The existing estimate with its canonical Lead project number, or null before an estimate exists. V3 staff reads include actor-scoped capabilities.canChangePricingMode for assigned Sales initially or the primary Designer after initial Client approval, and capabilities.canPrepareQuotationSubmission for the assigned primary Designer or the assigned Sales estimator with an active Designer request; capabilities.canPublishQuotation remains the authority to publish the already-saved quotation. Capabilities are revalidated by their respective mutation paths." },
    NumberedEstimateList: { type: "array", items: { $ref: "#/components/schemas/NumberedEstimateRecord" } },
    AdminProjectStatusCounts: {
      type: "object",
      additionalProperties: false,
      required: ["all", "planning", "active", "on_hold", "completed"],
      description: "Totals over all authorized search matches before the selected status filter or pagination. No inaccessible projects are included.",
      properties: {
        all: { type: "integer", minimum: 0 },
        planning: { type: "integer", minimum: 0 },
        active: { type: "integer", minimum: 0 },
        on_hold: { type: "integer", minimum: 0 },
        completed: { type: "integer", minimum: 0 }
      }
    },
    AdminProjectEstimateSummary: {
      type: "object", nullable: true, additionalProperties: true,
      required: ["id", "status", "initialEstimateApproval", "canAssignDesigner", "designerAssignmentBlockedReason"],
      description: "Current commercial status is separate from immutable initial approval. Assignment eligibility is scoped to the requesting actor and rechecked by the mutation.",
      properties: {
        id, status: { type: "string", description: "Current working quotation status; may be draft after initial Client approval." },
        ...QUOTATION_APPROVAL_PROPERTIES,
        initialEstimateApproval: { type: "object", nullable: true, additionalProperties: false,
          required: ["reviewRoundId", "estimateVersion", "approvedAt"],
          properties: { reviewRoundId: id, estimateVersion: { type: "integer", minimum: 1 }, approvedAt: dateTime },
          description: "Verified immutable initial Client approval, or null when unavailable or invalid." },
        canAssignDesigner: { type: "boolean", readOnly: true },
        designerAssignmentBlockedReason: { type: "string", nullable: true, readOnly: true }
      }
    },
    SalesAssignmentCommand: {
      type: "object", additionalProperties: false,
      required: ["ownerId","expectedOwnerId","leadId","commandId","reason","confirmed"],
      properties: { ownerId: { type:"string" }, expectedOwnerId:{ type:"string", nullable:true },
        leadId:{ type:"string" }, commandId:{ type:"string", format:"uuid" },
        reason:{ type:"string", minLength:1, maxLength:500 }, confirmed:{ type:"boolean", enum:[true] } }
    },
    SalesAssignmentResult: {
      type:"object", required:["ownerId","projectId","leadId","commandId"],
      properties:{ ownerId:{ type:"string" }, projectId:{ type:"string" }, leadId:{ type:"string" }, commandId:{ type:"string" } }
    },
    AdminProjectSummary: {
      type: "object", additionalProperties: true, required: ["id", "estimate"],
      properties: { ...projectIntakeProperties, ...LEAD_SITE_COLUMN_PROPERTIES, ...LEAD_FLOOR_PLAN_READ_PROPERTY, id, projectNumber,
        estimate: { $ref: "#/components/schemas/AdminProjectEstimateSummary" } }
    },
    AdminProjectPage: {
      type: "object",
      additionalProperties: false,
      required: ["items", "pagination", "statusCounts"],
      properties: {
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/AdminProjectSummary" }
        },
        pagination: { $ref: "#/components/schemas/Pagination", description: "Total includes both search and selected status filters." },
        statusCounts: { $ref: "#/components/schemas/AdminProjectStatusCounts" }
      }
    },
    ...WORKFLOW_TIMELINE_SCHEMAS,
    ProjectInitiationDefaultsUpdate: {
      type: "object", additionalProperties: false, required: ["expectedVersion", "projectManagerId"],
      properties: { expectedVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, projectManagerId: { ...id, maxLength: 160 } },
      description: "Active Super Admin only. Select an active nondeleted site_manager. Version 0 creates the default; stale versions conflict. Current-version same-person saves are no-ops. Existing projects are unchanged."
    },
    ProjectInitiationDefaults: {
      oneOf: [
        { type: "object", additionalProperties: false, required: ["version", "status", "projectManager"], properties: {
          version: { type: "integer", minimum: 1 }, status: { type: "string", enum: ["ready"] },
          projectManager: { type: "object", additionalProperties: false, required: ["id", "name"], properties: { id, name: { type: "string" } } }
        } },
        { type: "object", additionalProperties: false, required: ["version", "status", "projectManager"], properties: {
          version: { type: "integer", minimum: 0 }, status: { type: "string", enum: ["unconfigured", "unavailable"] },
          projectManager: { type: "object", nullable: true, enum: [null] }
        } }
      ], description: "Project creation assigns a ready default Project Manager automatically. An unconfigured (version 0) or unavailable default leaves the project unassigned. Unavailable defaults hide account details. A stale supplied version returns PROJECT_INITIATION_DEFAULT_VERSION_CONFLICT."
    },
    AdminProjectInitiationRequest: {
      type: "object",
      additionalProperties: false,
      required: ["clientName", "clientEmail", "clientMobile", "projectName", "propertyType", "leadTemperature", "nextActionType", "nextActionAt"],
      description: "All newly created projects receive the configured active Project Manager. Sales owns its lead; optional legacy salesManagerId retains Sales Manager oversight. Sales Manager and Super Admin must select estimatorId and cannot supply salesManagerId. Unconfigured/unavailable defaults and stale observed versions return 409 without writes. Idempotent replay retains the original project: every accepted value is part of the request fingerprint, so the same initiationKey with any changed value returns 409 INITIATION_KEY_REUSED. The floor plan is uploaded separately after creation.",
      properties: {
        ...projectIntakeProperties,
        clientName: { type: "string", minLength: 1 },
        clientEmail: { type: "string", format: "email" },
        clientMobile: { type: "string", minLength: 1 },
        projectName: { type: "string", minLength: 1 },
        location: { type: "string", minLength: 1, description: "Optional legacy location. When omitted, project location and client address are stored as empty strings." },
        propertyType: { type: "string", minLength: 1 },
        budgetMin: { type: "number", minimum: 0, description: "Optional legacy budget bound. Stored as null when omitted." },
        budgetMax: { type: "number", minimum: 0, description: "Optional legacy budget bound. Stored as null when omitted. Must be greater than or equal to budgetMin when both are supplied." },
        source: { type: "string", minLength: 1, maxLength: 200, description: "Optional free-text channel or referral describing how the client heard about Lisno. Trimmed before storage on the linked Lead; omission retains admin_project. Does not affect access-grant provenance." },
        ...LEAD_INITIATION_REQUEST_PROPERTIES,
        projectManagerDefaultVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: "Legacy compatibility field accepted but not used for assignment or default-version validation. All initiation roles leave the Project Manager unassigned for later authorized assignment. Callers cannot supply a Project Manager override." },
        estimatorId: { ...id, description: "Optional for Sales Manager and Super Admin; omission creates an unassigned project and Lead. For Sales, omit or supply only your own ID." },
        salesManagerId: { ...id, description: "Optional legacy Sales Manager oversight for Sales callers. Must identify an active Sales Manager (admin); not accepted for Sales Manager or Super Admin initiation. This is not the Project Manager assignment." }
      }
    },
    SalesManagerOptionPage: {
      type: "object",
      additionalProperties: false,
      required: ["items", "pagination"],
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "email"],
            properties: {
              id,
              name: { type: "string" },
              email: { type: "string", format: "email" },
              title: { type: "string" }
            }
          }
        },
        pagination: { $ref: "#/components/schemas/Pagination" }
      }
    },
    UserLocation: {
      type: "string", nullable: true, maxLength: USER_LOCATION_MAX_LENGTH,
      description: "Optional city or area. Trimmed; blank, absent historical values and explicit null mean unset. Control characters are rejected. Independent of project location and address."
    },
    UserKnownLanguages: {
      type: "array", items: { type: "string", enum: [...PROJECT_LANGUAGES] }, uniqueItems: true,
      maxItems: PROJECT_LANGUAGES.length, description: "Known languages in catalog order. Missing historical values read as an empty array."
    },
    UserPreferredLanguage: {
      type: "string", enum: [...PROJECT_LANGUAGES, null], nullable: true,
      description: "Optional preferred language, independent of known languages. Missing historical values read as null."
    },
    ManagedUserUpdateRequest: {
      oneOf: [
        { type: "object", additionalProperties: false, required: ["version", "role"], properties: { version: { type: "integer", minimum: 1 }, role: { $ref: "#/components/schemas/Role" } } },
        { type: "object", additionalProperties: false, required: ["version", "active"], properties: { version: { type: "integer", minimum: 1 }, active: { type: "boolean" } } },
        { type: "object", additionalProperties: false, required: ["version", "location"], properties: { version: { type: "integer", minimum: 1 }, location: { $ref: "#/components/schemas/UserLocation" } } },
        { type: "object", additionalProperties: false, required: ["version", "languagesKnown", "preferredLanguage"], properties: { version: { type: "integer", minimum: 1 }, languagesKnown: { $ref: "#/components/schemas/UserKnownLanguages" }, preferredLanguage: { $ref: "#/components/schemas/UserPreferredLanguage" } } }
      ],
      description: "Change one setting at a time. Location-only and language-only changes retain sessions, grants, assignments and previously issued invitation/reset authority. A changed value increments the user version; a stale version returns 409. The last active Super Admin cannot be removed."
    },
    ManagedUserMutationResult: {
      type: "object", additionalProperties: false, required: ["user", "revokedGrantCount", "responsibilities"],
      properties: {
        user: { $ref: "#/components/schemas/UserDirectoryItem" },
        revokedGrantCount: { type: "integer", minimum: 0 },
        responsibilities: USER_RESPONSIBILITY_SCHEMAS.UserResponsibilitiesPage.properties.counts
      }
    },
    CreateUserInvitationRequest: {
      type: "object", additionalProperties: false, required: ["name", "email", "role", "mobile"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120 },
        email: { type: "string", format: "email", maxLength: 254 },
        role: { type: "string", enum: INVITABLE_ROLE_CODES.filter(role => role !== "program_manager") },
        vendorId: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$", description: "Required only for Vendor invitations; forbidden for other roles." },
        mobile: { type: "string", minLength: 1, maxLength: 30 },
        location: { $ref: "#/components/schemas/UserLocation" },
        languagesKnown: { $ref: "#/components/schemas/UserKnownLanguages" },
        preferredLanguage: { $ref: "#/components/schemas/UserPreferredLanguage" }
      },
      description: "Super Admin invitation. Optional location and language metadata are retained on resend and copied to the user on acceptance. Existing mail preflight and invitation eligibility rules apply."
    },
    UserInvitationItem: {
      type: "object", additionalProperties: false,
      required: ["id", "name", "email", "role", "mobile", "location", "languagesKnown", "preferredLanguage", "status", "currentLinkAvailable", "availableActions", "invitedBy", "issuedAt", "expiresAt", "deliveryStatus", "deliveryAttemptedAt", "sentAt", "version", "createdAt", "updatedAt"],
      properties: {
        id, name: { type: "string" }, email: { type: "string", format: "email" },
        role: { type: "string", enum: [...INVITABLE_ROLE_CODES] }, vendorId: id,
        mobile: { type: "string" }, location: { $ref: "#/components/schemas/UserLocation" },
        languagesKnown: { $ref: "#/components/schemas/UserKnownLanguages" },
        preferredLanguage: { $ref: "#/components/schemas/UserPreferredLanguage" },
        status: { type: "string", enum: ["pending", "delivery_failed", "expired", "accepted", "revoked", "superseded"] },
        currentLinkAvailable: { type: "boolean" }, availableActions: { type: "array", items: { type: "string", enum: ["resend", "revoke"] } },
        invitedBy: { type: "object", additionalProperties: false, required: ["id", "name", "email", "role"], properties: { id, name: { type: "string" }, email: { type: "string", format: "email" }, role: { $ref: "#/components/schemas/Role" } } },
        issuedAt: dateTime, expiresAt: dateTime,
        deliveryStatus: { type: "string", enum: ["queued", "sent", "failed"] },
        deliveryAttemptedAt: { ...dateTime, nullable: true }, sentAt: { ...dateTime, nullable: true },
        version: { type: "integer", minimum: 1 }, createdAt: dateTime, updatedAt: dateTime
      }
    },
    UserInvitationPage: {
      type: "object", additionalProperties: false, required: ["items", "pagination", "invitableRoles", "superAdminSeats"],
      properties: {
        items: { type: "array", items: { $ref: "#/components/schemas/UserInvitationItem" } },
        pagination: { $ref: "#/components/schemas/Pagination" },
        superAdminSeats: {
          type: "object", additionalProperties: false, required: ["active", "reserved", "limit"],
          properties: { active: { type: "integer", minimum: 0, maximum: 3 }, reserved: { type: "integer", minimum: 0, maximum: 3 }, limit: { type: "integer", enum: [3] } }
        },
        invitableRoles: { type: "array", items: { type: "string", enum: INVITABLE_ROLE_CODES.filter(role => role !== "program_manager") } }
      }
    },
    ManagedUserDeletionRequest: {
      type: "object",
      additionalProperties: false,
      required: ["version"],
      properties: { version: { type: "integer", minimum: 1 } }
    },
    ManagedUserDeletionResult: {
      type: "object",
      additionalProperties: false,
      required: ["userId", "deletedAt", "version"],
      description: "Logical deletion revokes account access while retaining historical identity. Repeating deletion returns the stored result without another deletion event.",
      properties: {
        userId: id,
        deletedAt: dateTime,
        version: { type: "integer", minimum: 1 }
      }
    },
    UserDirectorySummary: {
      type: "object",
      additionalProperties: false,
      required: ["total", "active", "inactive", "roleCount"],
      description:
        "Aggregate counts for the whole role-visible directory. Independent of the search, role and active query filters; total always equals active plus inactive.",
      properties: {
        total: { type: "integer", minimum: 0 },
        active: { type: "integer", minimum: 0 },
        inactive: { type: "integer", minimum: 0 },
        roleCount: {
          type: "integer",
          minimum: 0,
          description: "Number of distinct roles actually present among visible users, not the number of roles defined in the system."
        }
      }
    },
    UserDirectoryItem: {
      type: "object",
      additionalProperties: false,
      required: ["id", "name", "email", "role", "active", "version", "location", "languagesKnown", "preferredLanguage", "createdAt", "updatedAt"],
      properties: {
        id,
        name: { type: "string" },
        email: { type: "string", format: "email" },
        role: { $ref: "#/components/schemas/Role" },
        active: { type: "boolean" },
        version: { type: "integer", minimum: 1 },
        avatar: { type: "string" },
        title: { type: "string" },
        location: { $ref: "#/components/schemas/UserLocation" },
        languagesKnown: { $ref: "#/components/schemas/UserKnownLanguages" },
        preferredLanguage: { $ref: "#/components/schemas/UserPreferredLanguage" },
        createdAt: dateTime,
        updatedAt: dateTime
      }
    },
    UserDirectoryPage: {
      type: "object",
      additionalProperties: false,
      required: ["items", "pagination", "summary", "filterRoles", "manageableRoles"],
      properties: {
        items: { type: "array", items: { $ref: "#/components/schemas/UserDirectoryItem" } },
        pagination: { $ref: "#/components/schemas/Pagination" },
        summary: { $ref: "#/components/schemas/UserDirectorySummary" },
        filterRoles: { type: "array", items: { $ref: "#/components/schemas/Role" } },
        manageableRoles: {
          type: "array",
          items: { $ref: "#/components/schemas/Role" },
          description: "Roles the authenticated actor may assign. Super Admin membership changes are subject to workspace capacity and last-admin protection."
        }
      }
    },
    DesignerAssignmentRequest: {
      type: "object",
      additionalProperties: false,
      required: ["designerId"],
      properties: { designerId: id }
    },
    EstimateDecisionRequest: {
      type: "object",
      additionalProperties: false,
      required: ["decision"],
      properties: {
        decision: { type: "string", enum: ["approve", "request_changes"] },
        note: { type: "string", maxLength: 1000, default: "" }
      }
    },
    ClientEstimateDecisionRequest: {
      type: "object", additionalProperties: false,
      required: ["decision", "reviewRoundId", "reviewRoundVersion"],
      description: "Approval requires the current pending round. A nonblank change request applies to the displayed shared revision. Before initial approval it goes to Sales; afterwards it goes to the assigned Designer or waits for assignment. A request outside an active review preserves the recorded decision.",
      properties: {
        decision: { type: "string", enum: ["approve", "request_changes"] },
        note: { type: "string", maxLength: 1000, default: "" },
        reviewRoundId: { type: "string", minLength: 1 },
        reviewRoundVersion: { type: "integer", minimum: 1 }
      }
    },
    EstimatePmcPaymentSplit: {
      type: "object", additionalProperties: false, readOnly: true,
      description: "Frozen PMC recipient amounts. Version 2 records the direct vendor price without GST and uses the Lisno fee as the estimate line amount. Version 1 retains its original vendor-based line amount and tax allocation.",
      required: ["version", "marginBps", "vendorAmountPaise", "lisnoAmountPaise", "estimatedValuePaise", "vendorPayablePaise", "lisnoPayablePaise", "totalPayablePaise", "taxBasis"],
      properties: {
        version: { type: "integer", enum: [1, 2] }, marginBps: { type: "integer", minimum: 1000, maximum: 2000 },
        discountAmountPaise: { type: "integer", minimum: 0, description: "Recorded fee discount on version 2 splits, when applicable." },
        ...Object.fromEntries(["vendorAmountPaise", "lisnoAmountPaise", "estimatedValuePaise", "vendorPayablePaise", "lisnoPayablePaise", "totalPayablePaise"].map(key => [key, { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }])),
        taxBasis: { type: "object", additionalProperties: false, required: ["subtotalPaise", "gstPaise"], properties: {
          subtotalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, gstPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
        } }
      }
    },
    EstimatePmcPaymentSummary: {
      type: "object", additionalProperties: false, readOnly: true,
      description: "Full-estimate payment evidence including hidden rows. Version 2 quotation totals contain Lisno fees and other work. Direct vendor prices are separate. customerTotalPayablePaise includes both recipients.",
      required: ["version", "vendorPayablePaise", "lisnoPayablePaise", "pmcTotalPayablePaise", "otherWorkPayablePaise", "roundOffPaise", "customerTotalPayablePaise", "nonPmcMilestoneBasisPaise"],
      properties: {
        version: { type: "integer", enum: [1, 2] },
        ...Object.fromEntries(["vendorPayablePaise", "lisnoPayablePaise", "pmcTotalPayablePaise", "otherWorkPayablePaise", "customerTotalPayablePaise", "nonPmcMilestoneBasisPaise"].map(key => [key, { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }])),
        roundOffPaise: { type: "integer", minimum: -50, maximum: 49 }
      }
    },
    ClientEstimateSnapshot: {
      type: "object", additionalProperties: false,
      description: "Immutable submitted commercial proposal. Configured lines retain exact integer-paise rates and amounts alongside rupee display values; historical lines retain their whole-rupee boundary.",
      required: ["clientName", "projectName", "location", "propertyType", "lineItems", "subtotal", "gst", "total"],
      properties: {
        pmcPaymentSummary: { $ref: "#/components/schemas/EstimatePmcPaymentSummary" },
        proposal: { $ref: "#/components/schemas/EstimateProposalMetadata" },
        clientName: { type: "string" }, projectName: { type: "string" }, location: { type: "string" }, propertyType: { type: "string" },
        rooms: { type: "array", items: { type: "object", additionalProperties: true }, description: "Optional frozen room metadata; historical staff reads expose only saved identity, label and dimensions." },
        bedroomCount: { type: "integer", minimum: 0, nullable: true }, scopes: { type: "array", items: { type: "string" } },
        lineItems: { type: "array", items: {
          type: "object", additionalProperties: false,
          required: ["catalogueId", "roomName", "specification", "unit", "rate", "quantity", "included", "amount"],
          properties: {
            id: { type: "string", nullable: true }, source: { type: "string", enum: ["legacy", "configuration"] },
            catalogueId: { type: "string" }, roomId: { type: "string" }, roomName: { type: "string" },
            specification: { type: "string", nullable: true }, unit: { type: "string" },
            rate: { type: "number", minimum: 0, nullable: true }, ratePaise: { type: "integer", minimum: 0, nullable: true },
            pricingBasis: { type: "string", enum: ["in_house_components_v1"] },
            componentPricing: { $ref: "#/components/schemas/EstimateComponentPricing" },
            quantity: { type: "number", minimum: 0 }, included: { type: "boolean" },
            amount: { type: "number", minimum: 0, nullable: true }, amountPaise: { type: "integer", minimum: 0, nullable: true },
            taxInclusiveAmountPaise: { type: "integer", minimum: 0, readOnly: true, description: "Included line amount with its GST share allocated over the full saved estimate before visibility filtering." },
            taxInclusiveRatePaise: { type: "integer", minimum: 0, readOnly: true, description: "Saved unit rate including GST on the recorded estimate tax basis." },
            mainBasketId: { type: "string" }, subBasketId: { type: "string", nullable: true }, mainLineId: { type: "string" },
            itemType: { type: "string", enum: ["main_line", "temporary"], description: "Absent on historical configured lines, which are Main Lines." },
            dimensionsMandatory: { type: "boolean", default: false },
            dimensions: { $ref: "#/components/schemas/EstimateDimensions" },
            dimensionRule: { allOf: [{ $ref: "#/components/schemas/EstimateDimensionRule" }], nullable: true, description: "Frozen server-owned measurement rule. Inactive retained dimensions do not determine quantity." },
            clientVisible: { type: "boolean", default: true, description: "Frozen client quotation visibility, additionally restricted by current Configuration. Client screens, PDFs and email attachments omit hidden lines while approved totals and internal originals remain unchanged." },
            classification: { type: "string", enum: ["standard", "special"], description: "Frozen item classification. Standard uses Sub-Vendor when an explicit pricing mode is present. Historical missing classifications display as Standard without repricing." },
            customizationType: { type: "string", enum: ["standard", "custom"], description: "Saved Main Line customization. New publications of Custom lines require a current Designer cost approval; historical published amounts remain frozen. Absent historical labels display as Standard." },
            pricingMode: { type: "string", enum: ["pmc", "sub_vendor", "in_house"], description: "Frozen selected pricing mode. Absent historical modes remain unknown." },
            modeTier: { ...modeTier, description: "Frozen selected Mode tier. Absent historical values mean Signature; amounts do not follow later Configuration edits." },
            selectedInHouseComponentIds: { type: "array", maxItems: 50, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 128 }, description: "Frozen component selection for this estimate line. Newly configured components are not added to this selection." },
            pmcPaymentSplit: { $ref: "#/components/schemas/EstimatePmcPaymentSplit" },
            pmcVendorPayable: { type: "boolean", enum: [true], readOnly: true, description: "Present for recorded PMC vendor payable pricing. Unmarked historical prices retain their original basis." },
            rateSource: { type: "string", enum: ["configuration", "manual", "designer_approved"], description: "Frozen origin of the saved selling rate. Published amounts never follow later Configuration changes." },
            customCostApproval: { type: "object", additionalProperties: false, required: ["decisionId", "sourceFingerprint"], properties: { decisionId: { type: "string", minLength: 1 }, sourceFingerprint: { type: "string", pattern: "^[a-f0-9]{64}$" } }, description: "Server-owned selling provenance; never contains private base cost. Echoing this reference does not grant approval authority." },
            revisionId: { type: "string" }, uomId: { type: "string" }, mainBasketName: { type: "string" },
            sourceItemStatus: { type: "string", enum: ["draft", "active", "inactive"] },
            sourceRevisionStatus: { type: "string", enum: ["draft", "active", "superseded"] },
            sourceItemVersion: { type: "integer", minimum: 1 }, sourceRevisionVersion: { type: "integer", minimum: 1 },
            subBasketName: { type: "string", nullable: true }, mainLineName: { type: "string" }, uomName: { type: "string" },
            uomCode: { type: "string" }, uomDecimalScale: { type: "integer", minimum: 0 }, estimateNotes: { type: "array", items: { type: "string" } }
          }
        } },
        subtotal: { type: "number", minimum: 0 }, gst: { type: "number", minimum: 0 }, total: { type: "number", minimum: 0 },
        subtotalPaise: { type: "integer", minimum: 0 }, gstPaise: { type: "integer", minimum: 0 },
        roundOffPaise: { type: "integer", minimum: -50, maximum: 49, description: "Signed final-total adjustment in paise, applied after GST. More than 50 paise rounds up; exactly 50 rounds down. Absent on historical unrounded estimates." },
        totalPaise: { type: "integer", minimum: 0 }, selectedMainBasketIds: { type: "array", items: { type: "string" } },
        selectedMainBasketClassifications: { type: "array", items: { type: "object", additionalProperties: false,
          required: ["mainBasketId", "classification"], properties: {
            mainBasketId: { type: "string" }, classification: { type: "string", enum: ["standard", "special"] }
          } }, description: "Estimator-selected classification for each selected Main Basket. Absent historical values display as Standard." }
      }
    },
    ClientPublishedEstimateReview: {
      type: "object", additionalProperties: false,
      required: ["id", "version", "estimateVersion", "sendGeneration", "status", "submittedAt", "snapshot", "decisionNote", "decidedAt", "canDecide"],
      properties: {
        id, version: { type: "integer", minimum: 1 }, estimateVersion: { type: "integer", minimum: 1 },
        sendGeneration: { type: "integer", minimum: 1 }, status: { type: "string", enum: ["pending", "approved", "changes_requested"] },
        submittedAt: dateTime, snapshot: { $ref: "#/components/schemas/ClientEstimateSnapshot" },
        decisionNote: { type: "string", nullable: true }, decidedAt: { type: "string", format: "date-time", nullable: true },
        requestedItemChange: { type: "object", additionalProperties: false, required: ["lineId", "kind"],
          properties: { lineId: id, kind: { type: "string", enum: ["add", "edit"] } },
          description: "Visible estimate item linked to this pending Client Add or Edit approval." },
        canDecide: { type: "boolean", description: "True only for the current pending round with a consistent, still-submitted estimate. Backend authorization and version checks remain authoritative." }
      }
    },
    ClientEstimateReviewItem: {
      type: "object", additionalProperties: true,
      required: ["id", "projectId", "status", "publishedReview", "reviewSourceIssue"],
      description: "Authorized Client proposal. Commercial fields are projected from the published snapshot; live Sales drafts are never exposed. Room and scope context comes from the shared revision when available.",
      properties: {
        id, projectNumber, projectId: { type: "string", nullable: true }, status: { type: "string" }, version: { type: "integer", minimum: 1 },
        ...QUOTATION_APPROVAL_PROPERTIES,
        changeRequest: { type: "object", additionalProperties: false, required: ["recipientRole", "status", "note"],
          properties: { recipientRole: { type: "string", enum: ["estimator_sales", "designer"] },
            status: { type: "string", enum: ["available", "sent", "awaiting_designer"] }, note: { type: "string", nullable: true } } },
        publishedReview: { allOf: [{ $ref: "#/components/schemas/ClientPublishedEstimateReview" }], nullable: true },
        reviewSourceIssue: { type: "string", nullable: true, enum: ["missing_snapshot", "source_conflict", null] }
      }
    },
    ProjectStatusSummary: {
      type: "object", additionalProperties: false,
      required: ["projectId", "projectName", "projectStatus", "serverNow", "state", "currentStage", "pendingActions", "issue"],
      description: "Read-only status for current project participants. Contains no commercial values, proof files, or internal notes.",
      properties: {
        designSignoff: { $ref: "#/components/schemas/DesignSignoffView" },
        projectNumber,
        projectId: id, projectName: { type: "string" }, projectStatus: { type: "string" }, serverNow: dateTime,
        state: { type: "string", enum: ["active", "scheduled", "paused", "completed", "no_pending", "unavailable"] },
        currentStage: { type: "object", nullable: true, additionalProperties: false, required: ["key", "label"], properties: { key: id, label: { type: "string" } } },
        issue: { type: "string", nullable: true },
        pendingActions: { type: "array", items: { $ref: "#/components/schemas/ProjectPendingAction" } }
      }
    },
    ProjectPendingAction: {
      type: "object", additionalProperties: false,
      required: ["id", "stageKey", "stageLabel", "action", "state", "responsibleRole", "people", "scheduledAt", "deadlineAt", "blocker"],
      properties: {
        id, stageKey: id, stageLabel: { type: "string" }, action: { type: "string" },
        state: { type: "string", enum: ["pending", "scheduled", "blocked", "unassigned"] },
        responsibleRole: { type: "string", enum: [...ROLE_CODES] },
        people: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "name", "role"], properties: { id, name: { type: "string" }, role: { type: "string", enum: [...ROLE_CODES] } } } },
        scheduledAt: { type: "string", format: "date-time", nullable: true }, deadlineAt: { type: "string", format: "date-time", nullable: true }, blocker: { type: "string", nullable: true }
      }
    },
    ClientEstimateReviewList: {
      type: "array", items: { $ref: "#/components/schemas/ClientEstimateReviewItem" }
    },
    EstimatorCatalogueUom: {
      type: "object", additionalProperties: false, required: ["id", "code", "name", "decimalScale"],
      properties: { id: { type: "string" }, code: { type: "string" }, name: { type: "string" },
        decimalScale: { type: "integer", minimum: 0, maximum: 3 } }
    },
    EstimatorCatalogueTierDetails: {
      type: "object", nullable: true, additionalProperties: false, required: ["specifications"],
      description: "Safe specification names and associated brand names from the selected applicable tier, or Mode (default) when that tier has no specifications, within the same current saved revision. Malformed selected-tier data cannot trigger fallback. Null means unavailable; an empty specifications list means no configured specifications or usable fallback. No descriptions, private costs, or Configuration payloads are included.",
      properties: {
        specifications: { type: "array", maxItems: 50, items: {
          type: "object", additionalProperties: false, required: ["id", "name", "brands"],
          properties: {
            id: { type: "string", minLength: 1, maxLength: 240 },
            name: { type: "string", minLength: 1, maxLength: 240 },
            brands: { type: "array", maxItems: 200, items: {
              type: "object", additionalProperties: false, required: ["id", "name"],
              properties: {
                id: { type: "string", minLength: 1, maxLength: 240 },
                name: { type: "string", nullable: true, minLength: 1, maxLength: 240,
                  description: "Null when the selected specification scope's brand reference cannot be resolved unambiguously. Brands are never borrowed from another scope." }
              }
            } }
          }
        } }
      }
    },
    EstimateProfitPricing: {
      type: "object", additionalProperties: false, readOnly: true,
      properties: Object.fromEntries(["sub_vendor", "in_house"].map(mode => [mode, { type: "array", maxItems: 2,
        items: { type: "object", additionalProperties: false, required: ["baseRatePaise", "profitBps"],
          properties: { baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            profitBps: { type: "integer", minimum: 0, maximum: 9999 }, lowQuantity: { type: "object", additionalProperties: false, required: ["limit", "impactBps"], properties: { limit: { type: "string" }, impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10000 } } } } } }])),
      description: "Internal estimate inputs used to calculate the pre-tax profit for a configured quantity."
    },
    EstimatePmcPricing: {
      type: "object", additionalProperties: false, readOnly: true,
      required: ["baseRatePaise", "lowQuantityLimit", "impactBps", "pmcMarginBps"],
      properties: { baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        lowQuantityLimit: { type: "string" }, impactBps: { type: "integer", minimum: 0 },
        pmcMarginBps: { type: "integer", minimum: 1000, maximum: 2000 } },
      description: "Internal Sales-only inputs for the configured vendor base and maximum pre-tax Lisno margin."
    },
    EstimatorCatalogueLine: {
      type: "object", additionalProperties: false,
      required: ["id", "mainLineId", "basketId", "subBasketId", "itemType", "clientVisible", "showByDefault", "hasConfiguredBasePrice", "basePriceAvailability", "name", "displayOrder", "revisionId", "itemStatus", "revisionStatus", "itemVersion", "revisionVersion", "inHouseBaseRatePaise", "modeBaseRatesPaise", "applicableTiers", "tierPricing", "dimensionsMandatory", "dimensionRule", "uom"],
      properties: {
        id: { type: "string" }, mainLineId: { type: "string" }, basketId: { type: "string" },
        subBasketId: { type: "string", nullable: true }, itemType: { type: "string", enum: ["main_line", "temporary"] },
        dimensionsMandatory: { type: "boolean", default: false, readOnly: true },
        dimensionRule: { allOf: [{ $ref: "#/components/schemas/EstimateDimensionRule" }], nullable: true, readOnly: true, description: "Derived from the configured supported area UOM. Null when not required or unsupported; never inferred from unrelated unit names." },
        clientVisible: { type: "boolean", default: true, readOnly: true, description: "Current saved Overview visibility for all client quotation screens and documents. Internal estimating and approved totals are unchanged." },
        applicableRoomCategories: { type: "array", uniqueItems: true, maxItems: ROOM_CATEGORIES.length, items: { type: "string", enum: ROOM_CATEGORIES.map(category => category.id) }, description: "Room and place categories in which this Main Line can be newly assigned. Missing or empty means all rooms." },
        showByDefault: { type: "boolean", default: false, readOnly: true, description: "Current saved Overview default-display setting. Only true adds eligible unused previews to default estimation browsing. False retains sources for explicit additions, recommendations and saved estimates." },
        hasConfiguredBasePrice: { type: "boolean", readOnly: true, description: "At least one valid saved base price greater than zero in default, Signature, Premium, or Functional Configuration. Zero-only bases do not qualify; selected source records remain available when false. Discovery metadata only, without a tier or selling-rate fallback." },
        basePriceAvailability: {
          type: "object", additionalProperties: false, readOnly: true, required: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES],
          properties: Object.fromEntries(KNOWLEDGE_MODE_CONFIGURATION_SCOPES.map(scope => [scope, {
            type: "object", additionalProperties: false, required: ["pmc", "sub_vendor", "in_house"],
            properties: { pmc: { type: "boolean" }, sub_vendor: { type: "boolean" }, in_house: { type: "boolean" } }
          }])),
          description: "Positive raw-base availability for each current Configuration scope and pricing method. Standard requires Sub-vendor; another method cannot establish its eligibility. Default may establish discovery but is not a financial estimation tier. No raw private costs or price fallback are exposed."
        },
        pmcPricing: { $ref: "#/components/schemas/EstimatePmcPricing" },
        profitPricing: { $ref: "#/components/schemas/EstimateProfitPricing" },
        name: { type: "string" },
        displayOrder: { type: "integer" }, revisionId: { type: "string" },
        itemStatus: { type: "string", enum: ["draft", "active", "inactive"] },
        revisionStatus: { type: "string", enum: ["draft", "active"] },
        itemVersion: { type: "integer", minimum: 1 }, revisionVersion: { type: "integer", minimum: 1 },
        applicableTiers: { type: "array", maxItems: 3, uniqueItems: true, items: modeTier, description: "Current Overview applicability. Missing legacy configuration means Signature; an explicit empty selection remains empty." },
        tierDetails: {
          type: "object", readOnly: true, additionalProperties: false,
          properties: Object.fromEntries(KNOWLEDGE_MODE_TIERS.map(tier => [tier, { $ref: "#/components/schemas/EstimatorCatalogueTierDetails" }])),
          description: "Optional resolved display metadata for applicable tiers only. A nonempty configured tier list takes priority; an absent or valid empty list can use configured Mode (default) specifications from the same Main Line and current revision. No list merging or cross-scope brand lookup. A missing map or null/missing tier means details unavailable. This display fallback does not affect prices, estimate mutations, or publication snapshots."
        },
        tierDescriptions: {
          type: "object", readOnly: true, additionalProperties: false,
          properties: Object.fromEntries(KNOWLEDGE_MODE_TIERS.map(tier => [tier, {
            type: "string", nullable: true, minLength: 1, maxLength: 4000
          }])),
          description: "Optional saved Description for each applicable tier from the same Main Line and current saved revision. Uses only the selected tier's wording, without default Mode fallback, generated text, or appended configuration clauses. Missing, cleared, malformed, or disabled selected-tier content is null. Independent of specification fallback for internal details. No raw Configuration, private inputs, pricing changes, or estimate writes."
        },
        tierPricing: { type: "object", additionalProperties: false, properties: Object.fromEntries(KNOWLEDGE_MODE_TIERS.map(tier => [tier, {
          type: "object", additionalProperties: false, required: ["modeBaseRatesPaise"],
          properties: { modeBaseRatesPaise: tierBaseRates, inHouseComponents: tierComponents, profitPricing: { $ref: "#/components/schemas/EstimateProfitPricing" }, pmcPricing: { $ref: "#/components/schemas/EstimatePmcPricing" } }
        }])), description: "Pricing and component selection belong to this tier only. Missing entries cannot fall back to Signature. Root pricing fields retain legacy Signature values." },
        inHouseBaseRatePaise: { type: "integer", minimum: 0, nullable: true,
          description: "Legacy field name: In-house maximum profit per unit for the selected source revision, in paise; null when unavailable or priced through components." },
        modeBaseRatesPaise: {
          type: "object", additionalProperties: false, required: ["pmc", "sub_vendor", "in_house"],
          description: "Current pre-tax unit rates in paise. PMC contains the configured vendor base. Sub-Vendor and legacy In-house contain the maximum profit per unit. Unavailable rates are null.",
          properties: {
            pmc: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
            sub_vendor: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
            in_house: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true }
          }
        },
        inHouseComponents: { type: "array", maxItems: 50, description: "Present for component-based In-house configuration. Estimates must explicitly select component IDs; no selection never means all.", items: {
          type: "object", additionalProperties: false, required: ["id", "basketId", "basketName", "subBasketId", "subBasketName", "baseRatePaise"],
          properties: { id: { type: "string" }, basketId: { type: "string" }, basketName: { type: "string" },
            subBasketId: { type: "string", nullable: true }, subBasketName: { type: "string", nullable: true },
            baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
            unavailableReason: { type: "string", nullable: true, description: "A non-null reason prevents selection. Estimation rates are Configuration-owned; unavailable components cannot be rescued by a manual price." } }
        } },
        uom: { $ref: "#/components/schemas/EstimatorCatalogueUom" }
      }
    },
    EstimatorCatalogueSubBasket: {
      type: "object", additionalProperties: false,
      required: ["id", "basketId", "name", "displayOrder", "mainLines", "temporaryItems"],
      properties: {
        id: { type: "string" }, basketId: { type: "string" }, name: { type: "string" },
        displayOrder: { type: "integer" }, mainLines: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueLine" } },
        temporaryItems: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueLine" } }
      }
    },
    EstimatorCatalogueBasket: {
      type: "object", additionalProperties: false,
      required: ["id", "name", "description", "displayOrder", "subBaskets", "directTemporaryItems"],
      properties: {
        id: { type: "string" }, name: { type: "string" }, displayOrder: { type: "integer" },
        description: { type: "string", nullable: true, description: "Current saved Main Basket description; null when none is stored." },
        subBaskets: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueSubBasket" } },
        directTemporaryItems: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueLine" } }
      }
    },
    EstimatorCataloguePage: {
      type: "object", additionalProperties: false,
      required: ["items", "pagination", "ineligibleLineCount"],
      properties: {
        items: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueBasket" } },
        pagination: { $ref: "#/components/schemas/Pagination" },
        ineligibleLineCount: { type: "integer", minimum: 0, description: "Queried Main Lines or temporary items omitted from this page because they lack eligible hierarchy, source revision, readiness where required, or UOM." }
      }
    },
    EstimatorCatalogueRecommendationChild: {
      type: "object", additionalProperties: false,
      required: ["mainLineId", "available", "completionRequired", "revisionId", "revisionVersion", "itemVersion"],
      properties: { mainLineId: { type: "string" }, available: { type: "boolean", enum: [true] },
        completionRequired: { type: "boolean" }, revisionId: { type: "string" },
        revisionVersion: { type: "integer", minimum: 1 }, itemVersion: { type: "integer", minimum: 1 } }
    },
    EstimatorCatalogueRecommendationRule: {
      type: "object", additionalProperties: false,
      required: ["id", "requirement", "reason", "targetKind", "targetBasketId", "targetSubBasketId",
        "targetMainLineId", "available", "completionRequired", "targetRevisionId",
        "targetRevisionVersion", "targetItemVersion"],
      properties: {
        id: { type: "string" }, requirement: { type: "string", enum: ["must", "can"] },
        reason: { type: "string" }, targetKind: { type: "string", enum: ["main_line", "sub_basket"] },
        targetBasketId: { type: "string" }, targetSubBasketId: { type: "string", nullable: true },
        targetMainLineId: { type: "string", nullable: true }, available: { type: "boolean" },
        completionRequired: { type: "boolean" },
        targetRevisionId: { type: "string", nullable: true },
        targetRevisionVersion: { type: "integer", minimum: 1, nullable: true },
        targetItemVersion: { type: "integer", minimum: 1, nullable: true },
        children: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueRecommendationChild" },
          description: "Eligible child identities for a whole Sub-Basket target only. No unavailable child identities or names are returned." },
        unavailableChildCount: { type: "integer", minimum: 0,
          description: "Whole Sub-Basket children omitted by current catalogue eligibility, without their identities." },
        targetDisplay: {
          type: "object", additionalProperties: false, required: ["name"],
          description: "Optional verified target or Sub-Basket display information. It does not grant Add eligibility or disclose unavailable child identities.",
          properties: {
            name: { type: "string", minLength: 1 },
            unavailableReason: { type: "string", enum: ["price_not_configured", "configuration_incomplete"] }
          }
        }
      }
    },
    EstimatorCatalogueRecommendationGuidance: {
      type: "object", additionalProperties: false, required: ["id", "name", "reason"],
      properties: { id: { type: "string" }, name: { type: "string" }, reason: { type: "string" } }
    },
    EstimatorCatalogueRecommendationSource: {
      type: "object", additionalProperties: false,
      required: ["mainLineId", "available", "revisionId", "revisionVersion", "itemVersion", "rules", "guidance"],
      properties: {
        mainLineId: { type: "string" }, available: { type: "boolean" },
        revisionId: { type: "string", nullable: true }, revisionVersion: { type: "integer", minimum: 1, nullable: true },
        itemVersion: { type: "integer", minimum: 1, nullable: true },
        rules: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueRecommendationRule" } },
        guidance: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueRecommendationGuidance" } }
      }
    },
    EstimatorCatalogueRecommendationRead: {
      type: "object", additionalProperties: false, required: ["sources"],
      properties: { sources: { type: "array", items: { $ref: "#/components/schemas/EstimatorCatalogueRecommendationSource" },
        description: "One result per requested Main Line ID, in request order; unavailable sources reveal no Configuration content." } }
    },
    LegacyEstimateLineInput: {
      type: "object",
      additionalProperties: false,
      required: ["catalogueId", "roomName", "specification", "unit", "rate", "quantity", "included"],
      properties: {
        source: { type: "string", enum: ["legacy"] },
        catalogueId: { type: "string", minLength: 1 },
        roomName: { type: "string", minLength: 1 },
        specification: { type: "string", minLength: 1 },
        unit: { type: "string", minLength: 1 },
        rate: { type: "number", minimum: 0 },
        quantity: { type: "number", minimum: 0 },
        included: { type: "boolean" }
      }
    },
    ConfiguredEstimateLineInput: {
      type: "object", additionalProperties: false,
      required: ["source", "catalogueId", "roomId", "roomName", "mainBasketId", "subBasketId", "mainLineId", "revisionId", "uomId", "quantity", "included", "ratePaise"],
      properties: {
        quantityBasis: { type: "string", enum: ["manual", "floor", "ceiling", "walls", "perimeter", "parent"],
          description: "Omit to retain the saved basis. Use manual to override an automatic value. New lines using this field require an explicit eligible tier." },
        quantityParentId: { type: "string", minLength: 1, maxLength: 128, description: "Only for parent basis. The selected same-room Main Line must be a current recommendation origin with compatible units." },
        recommendationSourceMainLineIds: { type: "array", uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 128 } },
        pricingBasis: { type: "string", enum: ["in_house_components_v1"], description: "Explicit Configuration-owned In-house component calculation basis. Other modes retain their configured unit-rate behavior; unchanged genuine saved manual snapshots remain readable." },
        componentPricingFingerprint: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Expected server preview fingerprint. The server recomputes exact component amounts; client totals are never accepted." },
        dimensions: { $ref: "#/components/schemas/EstimateDimensions" },
        expectedDimensionRule: { allOf: [{ $ref: "#/components/schemas/EstimateDimensionRule" }], description: "Required with explicit measurements when dimensions are mandatory. Must exactly match the current server rule so stale unit or precision changes cannot reinterpret inputs. It is an expectation, not persisted authority." },
        source: { type: "string", enum: ["configuration"] }, id: { type: "string" },
        catalogueId: { type: "string" }, roomId: { type: "string" }, roomName: { type: "string" },
        mainBasketId: { type: "string" }, subBasketId: { type: "string", nullable: true }, mainLineId: { type: "string" },
        itemType: { type: "string", enum: ["main_line", "temporary"], default: "main_line", description: "Optional for older clients; Main Lines require a real Sub Basket. Only temporary items may have null Sub Basket." },
        classification: { type: "string", enum: ["standard", "special"], description: "Estimator-selected type. Omission preserves a saved value or defaults a new line to Standard." },
        customizationType: { type: "string", enum: ["standard", "custom"], description: "Custom Main Lines require Designer base-cost approval before new Client publication. Omission preserves the saved choice or defaults a new Main Line to Standard." },
        pricingMode: { type: "string", enum: ["pmc", "sub_vendor", "in_house"], description: "Selected pricing mode. Standard with an explicit mode requires sub_vendor; Special permits all three. Omission preserves a saved mode and does not infer one for historical prices." },
        modeTier: { ...modeTier, description: "Selected tier for this Main Line in this room. Omission preserves a saved tier or defaults a new line to Signature. New selections require this tier's usable positive Configuration price for the selected method. A changed tier requires an explicit new In-house component selection." },
        selectedInHouseComponentIds: { type: "array", maxItems: 50, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 128 }, description: "Component IDs selected for this In-house estimate line. Included component-based lines require a nonempty valid selection; new selections need a positive selected base total. Missing or empty does not select all components, and a manual rate cannot replace the calculation." },
        rateSource: { type: "string", enum: ["configuration", "manual", "designer_approved"], description: "Standard pricing uses current Configuration. Custom pricing is resolved from the server-owned Designer approval and current policy; designer_approved never authorizes an arbitrary supplied rate. Manual is accepted only for an unchanged genuine saved snapshot. Stale sources conflict." },
        customCostApproval: { type: "object", additionalProperties: false, required: ["decisionId", "sourceFingerprint"], properties: { decisionId: { type: "string", minLength: 1 }, sourceFingerprint: { type: "string", pattern: "^[a-f0-9]{64}$" } }, description: "Server-owned selling provenance; never contains private base cost. Echoing this reference does not grant approval authority." },
        revisionId: { type: "string" }, uomId: { type: "string" },
        itemVersion: { type: "integer", minimum: 1, description: "Required with revisionVersion for explicit configuration-derived pricing and new Draft or Inactive items. Older callers preserving an unchanged configuration-derived rate may use its prior saved source version; stale versions conflict." },
        revisionVersion: { type: "integer", minimum: 1, description: "Required with itemVersion for explicit configuration-derived pricing and new Draft or Inactive items. Must identify the current saved Configuration revision for configuration-derived rates." },
        quantity: { type: "number", minimum: 0, description: "When dimensions are mandatory, the server calculates quantity from Length × Width and ignores this supplied quantity. Omitted measurements may reuse unchanged saved dimensions only when this value is unchanged." }, included: { type: "boolean" },
        ratePaise: { type: "integer", minimum: 0, nullable: true,
          description: "Customer selling unit rate in integer paise. The server resolves current Configuration or a valid custom-cost approval; this is not an editable override. Pending Custom costs remain incomplete with null rate. Historical amounts remain frozen." }
      }
    },
    EstimateLineInput: {
      oneOf: [
        { $ref: "#/components/schemas/LegacyEstimateLineInput" },
        { $ref: "#/components/schemas/ConfiguredEstimateLineInput" }
      ]
    },
    EstimateInput: {
      type: "object",
      additionalProperties: false,
      required: ["propertyType", "rooms", "scopes", "lineItems"],
      properties: {
        propertyType: { type: "string", minLength: 1 },
        bedroomCount: { type: "integer", minimum: 1, maximum: 50, nullable: true,
          description: "Optional explicit bedroom count for Villa, Duplex, or Penthouse. Strings and fractions are rejected. Null clears the count. Omission preserves a saved count only for an unchanged variable property type; changing type without a supplied count clears it. Supported BHK types and Studio always store null. Legacy drafts may omit this field; counts are never inferred from selected rooms." },
        rooms: { type: "array", items: { type: "object", additionalProperties: true, properties: {
          length: { type: "number", nullable: true, description: "Positive length in feet." },
          width: { type: "number", nullable: true, description: "Positive width in feet." },
          height: { type: "number", nullable: true, description: "Positive height in feet." },
          openings: { type: "array", maxItems: 200, items: { type: "object", additionalProperties: false,
            required: ["id", "kind", "width", "height", "count"], properties: {
              id: { type: "string", minLength: 1, maxLength: 128 }, kind: { type: "string", enum: ["door", "window"] },
              width: { type: "number", description: "Positive opening width in feet." },
              height: { type: "number", description: "Positive opening height in feet." }, count: { type: "integer", minimum: 1 }
            } } }
        } } },
        scopes: { type: "array", items: { type: "string" } },
        selectedMainBasketIds: { type: "array", uniqueItems: true, items: { type: "string" } },
        selectedMainBasketClassifications: { type: "array", items: { type: "object", additionalProperties: false,
          required: ["mainBasketId", "classification"], properties: {
            mainBasketId: { type: "string", minLength: 1 }, classification: { type: "string", enum: ["standard", "special"] }
          } }, description: "When supplied, contains exactly one classification for every selected Main Basket. Omission preserves saved classifications or defaults new baskets to Standard." },
        expectedVersion: { type: "integer", minimum: 1, description: "Required when updating an existing configured estimate or selected Main Baskets. Rejects stale draft saves." },
        designerDraftSubmission: { type: "object", additionalProperties: false, required: ["id", "expectedDraftVersion", "requestId"],
          properties: { id, expectedDraftVersion: { type: "integer", minimum: 1 }, requestId: { type: "string", pattern: "^[A-Za-z0-9_-]{8,120}$" } },
          description: "Explicit author-only release of the exact saved private Designer draft, bound to a stable retry ID." },
        designerAdditionPreview: { type: "boolean", enum: [true], description: "Preview the selected priced Add item without releasing the draft." },
        designerAdditionProposalDigest: { type: "string", pattern: "^[a-f0-9]{64}$",
          description: "Bind the selected Add item submission to the exact priced preview." },
        existingItemRevision: { type: "object", additionalProperties: false, required: ["action", "lineId", "reason"], properties: {
          action: { type: "string", enum: ["preview", "submit"] }, lineId: { type: "string" }, reason: { type: "string", minLength: 1, maxLength: 2000 },
          proposedCustomUnitRatePaise: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER,
            description: "Required when converting an approved item to Custom or repricing a Custom item. Pre-GST selling unit rate, or vendor base unit rate for PMC." },
          proposalDigest: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Required on submit. Use the digest returned by the priced preview." }
        } },
        designerDraftContext: {
          type: "object", additionalProperties: false, required: ["mode", "reason", "line"],
          description: "Optional resume context for the assigned primary Designer's editable version-3 post-approval draft.",
          properties: {
            mode: { type: "string", enum: ["add", "edit"] },
            reason: { type: "string", minLength: 1, maxLength: 2000 },
            line: { oneOf: [
              { type: "object", additionalProperties: false, required: ["lineId"], properties: { lineId: { type: "string", minLength: 1, maxLength: 128 } } },
              { type: "object", additionalProperties: false, required: ["roomId", "mainLineId"],
                properties: { roomId: { type: "string", minLength: 1, maxLength: 128 }, mainLineId: { type: "string", minLength: 1, maxLength: 128 } } }
            ] }
          }
        },
        lineItems: { type: "array", items: { $ref: "#/components/schemas/EstimateLineInput" } }
      }
    },
    FileUploadRequest: {
      type: "object",
      additionalProperties: false,
      required: ["file"],
      properties: {
        file: {
          type: "string",
          format: "binary",
          description: "PDF, PNG, JPEG, WebP, TIFF, or HEIC/HEIF. File signatures are verified. Default maximum size is 25 MiB."
        }
      }
    },
    DrawingReplacementRequest: {
      type: "object",
      additionalProperties: false,
      required: ["file", "version"],
      properties: {
        file: { type: "string", format: "binary" },
        version: { type: "integer", minimum: 1 }
      }
    },
    PlanRequestReplacementUploadRequest: {
      type: "object",
      additionalProperties: false,
      required: ["file", "version", "idempotencyKey"],
      properties: {
        file: { type: "string", format: "binary" },
        version: { type: "integer", minimum: 1 },
        idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
      }
    },
    EstimateProxyDecisionRequest: proofDecisionSchema("version"),
    DesignPlanProxyDecisionRequest: proofDecisionSchema("expectedVersion"),
    DesignPlanEmailRetryRequest: {
      type: "object",
      additionalProperties: false,
      required: ["expectedVersion"],
      properties: {
        expectedVersion: { type: "integer", minimum: 1 }
      }
    },
    WorkflowTaskProgressRequest: {
      type: "object",
      additionalProperties: false,
      required: ["version", "progress"],
      properties: {
        version: { type: "integer", minimum: 1 },
        progress: { type: "integer", minimum: 0, maximum: 100 }
      }
    },
    WorkerAssignmentOverrideRequest: {
      type: "object",
      additionalProperties: false,
      required: ["projectId", "taskId", "expectedVersion", "workerId"],
      properties: {
        projectId: id,
        taskId: id,
        expectedVersion: { type: "integer", minimum: 1 },
        workerId: { type: "string", minLength: 1, nullable: true }
      }
    },
    SectionWorkerAssignmentOverrideRequest: {
      type: "object",
      additionalProperties: false,
      required: [
        "projectId",
        "estimateId",
        "designPlanVersion",
        "sourceSectionId",
        "expectedRevision",
        "workerId"
      ],
      properties: {
        projectId: id,
        estimateId: id,
        designPlanVersion: { type: "integer", minimum: 1 },
        sourceSectionId: { type: "string", minLength: 1 },
        expectedRevision: {
          type: "string",
          pattern: "^[a-f0-9]{64}$"
        },
        workerId: { type: "string", minLength: 1, nullable: true }
      }
    },
    FinanceLedgerEntryRequest: {
      oneOf: [
        financeLedgerRequestSchema("direct_spend", true),
        financeLedgerRequestSchema("overhead", false)
      ],
      discriminator: { propertyName: "type" }
    },
    ProcurementExpenseRequest: {
      type: "object",
      additionalProperties: false,
      required: [
        "receipt",
        "sourceLineItemKey",
        "amountPaise",
        "incurredAt",
        "description",
        "idempotencyKey"
      ],
      properties: {
        receipt: {
          type: "string",
          format: "binary",
          description: "PDF, JPEG, PNG, or WebP. File signatures are verified."
        },
        sourceLineItemKey: { type: "string", minLength: 1, maxLength: 500 },
        amountPaise: {
          type: "integer",
          minimum: 1,
          maximum: MAX_FINANCE_AMOUNT_PAISE
        },
        incurredAt: { type: "string", format: "date-time" },
        description: { type: "string", minLength: 1, maxLength: 1000 },
        vendor: { type: "string", minLength: 1, maxLength: 200 },
        reference: { type: "string", minLength: 1, maxLength: 200 },
        idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
      }
    },
    EstimateEmailRetryRequest: {
      type: "object",
      additionalProperties: false,
      required: ["roundId", "version"],
      properties: {
        roundId: id,
        version: { type: "integer", minimum: 1 }
      }
    },
    DesignPlanStatus: { type: "string", enum: [...DESIGN_PLAN_STATUSES] },
    ProjectWorkflowTaskKind: { type: "string", enum: [...PROJECT_WORKFLOW_TASK_KINDS] },
    ProjectWorkflowTaskStatus: { type: "string", enum: [...PROJECT_WORKFLOW_TASK_STATUSES] },
    DesignerOption: {
      type: "object",
      required: ["id", "name", "email"],
      properties: {
        id,
        name: { type: "string", minLength: 1 },
        email: { type: "string", format: "email" }
      }
    },
    DesignerOptionList: {
      type: "array",
      items: { $ref: "#/components/schemas/DesignerOption" }
    },
    WorkerAssignmentOption: {
      type: "object",
      required: ["id", "name", "email", "role"],
      properties: {
        id,
        name: { type: "string", minLength: 1 },
        email: { type: "string", format: "email" },
        role: { $ref: "#/components/schemas/Role" }
      }
    },
    WorkerAssignmentOptionList: {
      type: "array",
      items: { $ref: "#/components/schemas/WorkerAssignmentOption" }
    },
    DesignSignoffCommand: {
      type: "object", additionalProperties: false,
      required: ["expectedReviewRoundId", "expectedDesignPlanVersion", "expectedDesignLifecycleVersion", "expectedSourceDigest", "expectedAssignmentDigest", "confirmation", "note", "idempotencyKey"],
      properties: { expectedReviewRoundId: id, expectedDesignPlanVersion: { type: "integer", minimum: 1 }, expectedDesignLifecycleVersion: { type: "integer", minimum: 0 },
        expectedSourceDigest: { type: "string", pattern: "^[a-f0-9]{64}$" }, expectedAssignmentDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
        confirmation: { type: "boolean", enum: [true] }, note: { type: "string", nullable: true, maxLength: 2000 }, idempotencyKey: { type: "string", minLength: 8, maxLength: 128 } }
    },
    ClientDesignSignoffCommand: {
      type: "object", additionalProperties: false,
      required: ["expectedReviewRoundId", "expectedDesignPlanVersion", "expectedDesignLifecycleVersion", "expectedSourceDigest", "confirmation", "idempotencyKey"],
      properties: { expectedReviewRoundId: id, expectedDesignPlanVersion: { type: "integer", minimum: 1 }, expectedDesignLifecycleVersion: { type: "integer", minimum: 0 },
        expectedSourceDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
        confirmation: { type: "boolean", enum: [true] }, idempotencyKey: { type: "string", minLength: 8, maxLength: 128 } }
    },
    ClientDesignSignoffView: {
      type: "object", required: ["projectId", "estimateId", "state", "source", "clientSignoff", "canClientSignOff", "blockers"],
      properties: { projectId: id, estimateId: { type: "string", nullable: true }, state: { type: "string", enum: ["awaiting_client_approval", "awaiting_designer_renders", "awaiting_client_signoff", "awaiting_designer_signoff", "signed_off", "stale", "source_issue"] },
        source: { type: "object", nullable: true, additionalProperties: true }, clientSignoff: { type: "object", nullable: true, additionalProperties: true },
        canClientSignOff: { type: "boolean" }, previousClientSignoff: { type: "object", nullable: true, additionalProperties: true }, blockers: { type: "array", items: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" } } } } }
    },
    DesignSignoffView: {
      type: "object", required: ["projectId", "estimateId", "state", "responsibleDesigner", "source", "clientApproval", "signoff", "canSignOff", "procurementAllowed", "blockers"],
      properties: { projectId: id, estimateId: { type: "string", nullable: true }, state: { type: "string", enum: ["awaiting_client_approval", "awaiting_designer_renders", "awaiting_client_signoff", "awaiting_designer_signoff", "signed_off", "stale", "source_issue"] },
        responsibleDesigner: { type: "object", nullable: true, additionalProperties: true }, source: { type: "object", nullable: true, additionalProperties: true }, clientApproval: { type: "object", nullable: true, additionalProperties: true },
        signoff: { type: "object", nullable: true, additionalProperties: true }, clientSignoff: { type: "object", nullable: true, additionalProperties: true },
        canSignOff: { type: "boolean" }, procurementAllowed: { type: "boolean" },
        blockers: { type: "array", items: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" } } } } }
    },
    DesignPlanTask: {
      type: "object",
      required: ["id", "estimateId", "projectId", "projectName", "clientName", "status", "designPlanVersion", "rooms", "scopes", "lineItems"],
      properties: {
        designSignoff: { $ref: "#/components/schemas/DesignSignoffView" },
        projectNumber,
        id,
        estimateId: id,
        leadId: id,
        estimationWorkflowVersion: { type: "integer", enum: [2, 3] },
        ...QUOTATION_APPROVAL_PROPERTIES,
        scopeReconciliation: { type: "object", required: ["required", "designScopeRevision", "approvedDesignScopeRevision"], properties: { required: { type: "boolean" }, designScopeRevision: { type: "integer", minimum: 1 }, approvedDesignScopeRevision: { type: "integer", minimum: 1, nullable: true } } },
        projectId: id,
        projectName: { type: "string" },
        clientName: { type: "string" },
        status: { $ref: "#/components/schemas/DesignPlanStatus" },
        designPlanVersion: { type: "integer", minimum: 0 },
        rooms: { type: "array", items: { type: "object", additionalProperties: true } },
        scopes: { type: "array", items: { type: "string" } },
        lineItems: { type: "array", items: { type: "object", additionalProperties: true } }
      }
    },
    DesignPlanTaskList: {
      type: "array",
      items: { $ref: "#/components/schemas/DesignPlanTask" }
    },
    EstimateDesignUploadDeleted: {
      type: "object", additionalProperties: false, required: ["id", "deleted"],
      properties: { id, deleted: { type: "boolean", enum: [true] } }
    },
    DesignLayoutUploadRequest: { type: "object", additionalProperties: false, required: ["file"], properties: {
      file: { type: "string", format: "binary" }, layoutType: { type: "string", enum: ["layout_2d", "layout_3d", "renders"], description: "Required after commercial approval; must match the Client's permanent execution choice. Pre-approval uploads retain existing behavior." }
    } },
    SendDesignRenderRequest: { type: "object", required: ["uploadId", "expectedDesignPlanVersion"], additionalProperties: false,
      properties: { uploadId: id, expectedDesignPlanVersion: { type: "integer", minimum: 1 } } },
    SendDesignRenderResponse: { type: "object", required: ["roundId", "designPlanVersion"],
      properties: { roundId: id, designPlanVersion: { type: "integer", minimum: 1 }, deliveryStatus: { type: "string" } } },
    DesignRenderDecisionRequest: { oneOf: [
      { type: "object", required: ["decision"], additionalProperties: false, properties: { decision: { type: "string", enum: ["approve"] } } },
      { type: "object", required: ["decision", "note"], additionalProperties: false,
        properties: { decision: { type: "string", enum: ["request_changes"] }, note: { type: "string", minLength: 1, maxLength: 1000 } } }
    ] },
    OriginalDesignRenderReview: { type: "object", nullable: true, required: ["roundId", "designPlanVersion", "filename", "status", "decisionNote"],
      properties: { roundId: id, designPlanVersion: { type: "integer", minimum: 1 }, filename: { type: "string" },
        status: { type: "string", enum: ["pending", "approved", "changes_requested", "resend_required"] }, decisionNote: { type: "string", nullable: true },
        renderRevisionIds: { type: "array", items: id }, renderDrawingIds: { type: "array", items: id }, renderUploadIds: { type: "array", items: id },
        layoutReviewPending: { type: "boolean" }, canStartRenderRecovery: { type: "boolean" } } },
    StartDesignRendersRequest: { type: "object", required: ["expectedDesignPlanVersion"], additionalProperties: false,
      properties: { expectedDesignPlanVersion: { type: "integer", minimum: 1 } } },
    StartDesignRendersResponse: { type: "object", required: ["designPlanVersion"],
      properties: { designPlanVersion: { type: "integer", minimum: 1 } } },
    DesignLayoutClassificationRequest: { type: "object", additionalProperties: false, required: ["layoutType", "expectedDesignPlanVersion", "idempotencyKey"], properties: {
      layoutType: { type: "string", enum: ["layout_2d", "layout_3d", "renders"] }, expectedDesignPlanVersion: { type: "integer", minimum: 0 }, idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
    }, description: "Assigned active Designer may label an eligible original draft once. Same authorized command replays; reassignment conflicts. Approved, frozen, deleted and currently submitted content is protected." },
    DesignLayoutRequirements: { type: "object", additionalProperties: false, required: ["status", "choice", "designPlanVersion", "allowedTypes", "requiredTypes", "coverage", "unclassifiedUploadIds", "missingTypes", "coverageComplete", "blockingReasons", "revisionKey"], properties: {
      status: { type: "string", enum: ["not_applicable", "waiting_for_choice", "unavailable", "selected"] }, choice: { type: "object", nullable: true, additionalProperties: true }, designPlanVersion: { type: "integer", minimum: 0 },
      allowedTypes: { type: "array", items: { type: "string", enum: ["layout_2d", "layout_3d", "renders"] } }, requiredTypes: { type: "array", items: { type: "string", enum: ["layout_2d", "layout_3d", "renders"] } },
      coverage: { type: "array", items: { type: "object", additionalProperties: false, required: ["layoutType", "uploadIds", "qualifyingUploadIds", "state"], properties: {
        layoutType: { type: "string", enum: ["layout_2d", "layout_3d", "renders"] }, uploadIds: { type: "array", items: id }, qualifyingUploadIds: { type: "array", items: id }, state: { type: "string", enum: ["missing", "processing", "review_pending", "ready"] }
      } } }, unclassifiedUploadIds: { type: "array", items: id }, missingTypes: { type: "array", items: { type: "string", enum: ["layout_2d", "layout_3d", "renders"] } }, coverageComplete: { type: "boolean", description: "Layout coverage only; drawing verification, mapping and prepared-PDF gates still apply." }, blockingReasons: { type: "array", items: { type: "string" } }, revisionKey: { type: "string" }
    } },
    EstimateDesignUpload: {
      type: "object",
      required: ["id", "estimateId", "leadId", "originalFilename", "mimeType", "sizeBytes", "uploaderId", "uploadedAt", "extractionStatus", "purpose", "requestReplacement", "failureCode", "failureMessage", "canRetry", "canDelete", "layoutType", "canClassifyLayoutType", "classificationBlockedReason"],
      properties: {
        id, estimateId: id, leadId: id, uploaderId: id,
        originalFilename: { type: "string" }, mimeType: { type: "string" },
        originalRenderPdf: { type: "boolean" },
        sizeBytes: { type: "integer", minimum: 0 }, uploadedAt: dateTime,
        extractionStatus: { type: "string" },
        purpose: { type: "string", enum: ["ordinary", "drawing_replacement", "plan_request_replacement"] },
        layoutType: { type: "string", enum: ["layout_2d", "layout_3d", "renders"], nullable: true }, canClassifyLayoutType: { type: "boolean" }, classificationBlockedReason: { type: "string", nullable: true },
        requestReplacement: {
          type: "object",
          nullable: true,
          additionalProperties: false,
          required: ["requestId", "requestVersion", "sourcePageId", "targetCount", "matches", "ignoredPageNumbers", "ignoredPageCount"],
          properties: {
            requestId: id,
            requestVersion: { type: "integer", minimum: 1 },
            sourcePageId: id,
            targetCount: { type: "integer", minimum: 1 },
            matches: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["drawingId", "requestedRevisionId", "detectedTitle", "resultRevisionId", "matchReason", "pageNumber"],
                properties: {
                  drawingId: id,
                  requestedRevisionId: id,
                  detectedTitle: { type: "string" },
                  resultRevisionId: { ...id, nullable: true },
                  matchReason: { type: "string", enum: ["normalized_title", "mapping_tuple"], nullable: true },
                  pageNumber: { type: "integer", minimum: 1, nullable: true }
                }
              }
            },
            ignoredPageNumbers: { type: "array", items: { type: "integer", minimum: 1 } },
            ignoredPageCount: { type: "integer", minimum: 0 }
          }
        },
        failureCode: { type: "string", nullable: true }, failureMessage: { type: "string", nullable: true },
        canRetry: { type: "boolean" },
        canDelete: { type: "boolean", description: "True only for the assigned Designer uploader before this source or the final Design plan is approved." },
        deleteBlockedReason: { type: "string", description: "Human-readable explanation when deletion is unavailable." }
      }
    },
    PlanDocumentPrepare: { type: "object", additionalProperties: false, required: ["expectedManifestHash"], properties: { expectedManifestHash: { type: "string", pattern: "^[a-f0-9]{64}$" } } },
    PlanDocumentWorkspace: { type: "object", additionalProperties: false, required: ["manifestHash", "readyForSubmission", "documents", "reviewRoundId"], properties: {
      manifestHash: { type: "string" }, readyForSubmission: { type: "boolean" }, reviewRoundId: { type: "string", nullable: true },
      documents: { type: "array", items: { type: "object", required: ["sourceUploadId", "originalFilename", "documentId", "manifestHash", "status", "pageCount", "pdfUrl", "failureCode", "failureMessage"], properties: {
        layoutType: { type: "string", enum: ["layout_2d", "layout_3d", "renders"], nullable: true }, sourceUploadId: id, originalFilename: { type: "string" }, documentId: { type: "string", nullable: true }, manifestHash: { type: "string" },
        status: { type: "string", enum: ["not_prepared", "preparing", "ready", "failed", "blocked"] }, pageCount: { type: "integer", minimum: 0 },
        pdfUrl: { type: "string", nullable: true }, failureCode: { type: "string", nullable: true }, failureMessage: { type: "string", nullable: true }
      } } }
    } },
    EstimateDesignWorkspace: {
      type: "object", required: ["uploads", "pages", "drawings", "revisions", "layoutRequirements"],
      properties: {
        layoutRequirements: { $ref: "#/components/schemas/DesignLayoutRequirements" },
        currentRenderDraftUploadId: { type: "string", nullable: true },
        originalRenderReview: { $ref: "#/components/schemas/OriginalDesignRenderReview" },
        uploads: { type: "array", items: { $ref: "#/components/schemas/EstimateDesignUpload" } },
        pages: { type: "array", items: { type: "object", additionalProperties: true } },
        drawings: { type: "array", items: { type: "object", additionalProperties: true } },
        revisions: { type: "array", items: { type: "object", additionalProperties: true } }
      }
    },
    ...DESIGN_REQUIREMENTS_SCHEMAS,
    ...MATERIAL_SELECTION_SCHEMAS,
    ...EXECUTION_CHOICE_SCHEMAS,
    ...LEAD_FOLLOW_UP_SCHEMAS,
    ...LEAD_FLOOR_PLAN_SCHEMAS,
    ...SALES_PERFORMANCE_SCHEMAS,
    ...SHARE_SCHEMAS,
    ...CASE_STUDY_SCHEMAS,
    ...SALES_FEEDBACK_SCHEMAS,
    ...SALES_BENCHMARK_SCHEMAS,
    DesignWorkflowActionRequest: {
      type: "object", additionalProperties: false, required: ["expectedVersion", "action", "idempotencyKey"],
      description: "execution_path_select is personal to the active linked Client only, without representative or Super Admin override. It requires the saved key-collection stageId, initial estimate approval, expectedVersion, idempotencyKey, and exact ExecutionChoiceData. Client kickoff request, scheduling and completion require a saved execution choice. In workflow version 3 the linked Client records furniture_choice during kickoff with hasFurniture and, for Yes, needsAssistance and applicable approved roomIds. Confirmed Lisno assistance records one server-priced furniture measurement visit of 300000 paise before GST as an immediate adjustment to the approved quote. The same transaction records the choice and fee acceptance. An existing assisted request with no recorded fee may use furniture_fee_confirm with empty data. Existing review rounds remain immutable and unrelated working quotation changes require their ordinary approval. New furniture_request writes are retired. Kickoff completion requires a recorded No or confirmed measurements for every selected room. Choice/history/audit commit atomically; same-command retries replay, new saves after selection conflict, and unrelated workflow writes preserve the choice. Evidence uploads are rejected. It does not advance stages, synchronize design tasks, activate Production, or change deadlines. key_collection_schedule is personal to the linked Client; data must match KeyCollectionScheduleData. Confirmation creates an immutable project appointment; actual keys actions still require both kickoffs. For estimation workflow version 3, On Site Actual Measurement is one shared task owned by the current active, non-deleted Secondary Designers. Any eligible secondary may perform measurement_complete once its existing prerequisites permit it; the Primary Designer and administrative roles gain no completion override. New measurement_assign writes are rejected for version 3. Earlier workflows retain their separate measurement-assignee behavior. Team changes affect pending ownership, never historical completion actors or evidence. New space_planning_complete commands are retired. The current submitted Design review round records Designer completion of space planning. Prior exact completion retries are supported. operational.spacePlanning exposes the current reviewStatus and the submitted completion time. Client render approval and Client signoff remain separate. For internal_kickoff_complete, data must contain designHandoverAcknowledged: true and meetingAt. The assigned Designer acknowledges receiving the design flow after initial-payment confirmation. Both Sales-to-Design handoff acknowledgements are required. A proofless completion records the acknowledged handoff version. Previously uploaded checklists remain available. The server records the acknowledging Designer and receipt time; manager handover and supplied acknowledgement identities are not accepted. After Internal Kick off is completed, its submitted document is available to the linked Client through the authenticated workflow proof endpoint. Client Kick off is mandatory. client_kickoff_not_required is retired and rejected for new requests, including retries of historical exemptions. Historical exemption records remain readable; normal document-bound completion clears the active exemption without resetting established deadlines. For client_kickoff_checklist_save, the assigned primary Designer submits data {answers, acknowledge} for the current digital Internal Kick off. Acknowledgement validates and locks the saved checklist answers. For client_kickoff_complete, the linked Client supplies confirmedHandoffEventId matching operational.digitalHandoff.eventId and checklistVersion matching the Designer-signed checklist for a handoff-backed completion, or reviewedDocumentEventId matching operational.submittedDocument.eventId for a document-backed completion to acknowledge reviewing that document, close Client Kick off and open Key Collection. Missing or mismatched completion confirmations are rejected. For legacy document-backed completion an authorized Sales Manager or Super Admin acting on behalf of the Client must also attach representation proof. The existing Client Kick off countdown starts at Internal Kick off completion.",
      properties: { expectedVersion: { type: "integer", minimum: 0 }, action: { type: "string", enum: DESIGN_WORKFLOW_ACTIONS }, stageId: id, idempotencyKey: { type: "string", minLength: 8, maxLength: 120 }, note: { type: "string", maxLength: 2000 }, data: { description: "furniture_scope accepts rooms: [{id, required}], optional notApplicable, and dimensions: [{roomId, items: [{estimateItemId, length, width, dimensionUnit}]}]. For both furniture_scope and furniture_upload, an approved estimate item with measurementType count instead requires {estimateItemId, measurementType: count, quantity, uomId}: quantity is a positive safe integer, without length/width/height. Dimensional rows may include measurementType: dimensions. The server derives the required mode solely from the frozen estimate unit (pt/pts/point/points after normalization), not the selected Configuration UOM or item name. Mixed-mode fields are rejected. Legacy pending points with dimensions must be sent back and corrected before approval; completed history remains unchanged. Combined scope submissions require every required room and its selected items plus a supporting proof; they create pending dimensions without approval. Their safe projection exposes requirementsSubmissionEventId. Combined furniture_accept and furniture_scope_return require {submissionEventId} matching that current token; Client approval atomically accepts scope and approves all its dimensions, while return retains values with a mandatory reason. Scope edits replace the token and preserve history; combined required-room submissions cannot be replaced by scope-only input. Legacy scope-only flows remain supported. furniture_upload requires rooms: [{roomId, items: [{estimateItemId, length, width, dimensionUnit}]}] and a proof file; Positive finite dimensions require dimensionUnit mm, cm or ft, without a Configuration UOM; older submissions may supply a configured uomId whose code is mm, cm or ft. In workflow version 3 personal rows use id and name in place of estimateItemId. Count rows still require an active configured uomId. A Designer may instead resolve accepted, returned, zero-value-only legacy rooms with {resolveReturnedZeroValueRoomIds: [roomId]} and no file; the server validates the pinned approved source and original returned submission, retains its evidence, marks only those rooms optional, and audits the change. The selected unit code is snapshotted in the submission, with the catalogue name when applicable. Quantity decimalScale does not round measurements. Existing submitted unit snapshots remain valid after catalog changes. Every positive-value approved-estimate item in each submitted room is required; exact zero-value items are excluded from new submissions, while historical pending reviews retain their original item set. Names and saved IDs are canonicalized by the server. Upload creates pending revisions, never approval. Pending legacy rows without estimateItemId must be returned and resubmitted before approval. furniture_dimensions_approve and furniture_dimensions_return require submissions: [{roomId, submissionEventId}] matching current pending revisions. Legacy scope-only furniture_accept and furniture_scope_return take empty data. Both return actions require a note. Assigned Designers and Clients may upload; only Client-capable actors may review, with proof for representatives. In workflow version 3, furniture_scope_review is for the linked Client on a revised approved estimate. Both modes require expectedScopeRevision. Mode confirm_saved retains verified details when the room scope matches. Mode update_details takes hasFurniture, optional needsAssistance and roomIds, and optional measurementRoomIds for selected rooms needing new measurements. furniture_proceed is retired and rejected. Draft design preparation is unchanged; final submissions require approved current dimensions, except valid already-completed legacy stages.", oneOf: [{ type: "object", additionalProperties: true }, { type: "string", description: "JSON encoded action fields for multipart requests." }] }, file: { type: "string", format: "binary", description: "Required checklist, dimensions evidence or Client representation proof, depending on the action. The measurement sketch is optional." }, mediaFiles: { type: "array", items: { type: "string", format: "binary" }, description: "Repeated multipart parts; one or more site photos/videos required for measurement_complete, with no application media count or size cap. The optional sketch retains the configured document upload limit (25 MiB by default). New measurement data is an empty object; folder URLs are not accepted." } }
    },
    FurnitureUomOption: { type: "object", additionalProperties: false, required: ["id", "code", "name", "decimalScale"], properties: { id, code: { type: "string", minLength: 1, maxLength: 64 }, name: { type: "string", minLength: 1, maxLength: 240 }, decimalScale: { type: "integer", minimum: 0, maximum: 3, description: "Estimate quantity precision; does not round furniture measurements." } } },
    FurnitureUomOptions: { type: "array", items: { $ref: "#/components/schemas/FurnitureUomOption" }, description: "Active reusable Configuration UOMs, in display order. Requires current project furniture-uploader capability." },
    FurnitureUomCreate: { type: "object", additionalProperties: false, required: ["code", "name"], properties: { code: { type: "string", minLength: 1, maxLength: 64 }, name: { type: "string", minLength: 1, maxLength: 240 }, decimalScale: { type: "integer", minimum: 0, maximum: 3, default: 3 } }, description: "Create a reusable Configuration UOM during an available furniture upload action, or an eligible Designer furniture scope declaration/edit action. An exact normalized active code/name match is reused without changing its settings. Partial conflicts and inactive identities are rejected. Saving persists independently of the furniture draft; no general Configuration mutation access is granted." },
    FurnitureUomCreateResult: { type: "object", additionalProperties: false, required: ["uom", "reused"], properties: { uom: { $ref: "#/components/schemas/FurnitureUomOption" }, reused: { type: "boolean" } } },
    FurniturePhysicalDimensionItem: { type: "object", additionalProperties: false, required: ["id", "name", "length", "width", "unit"], properties: { measurementType: { type: "string", enum: ["dimensions"] }, id: { type: "string", minLength: 1, maxLength: 500 }, estimateItemId: { type: "string", minLength: 1, maxLength: 500 }, name: { type: "string", minLength: 1 }, length: { type: "number", minimum: 0, exclusiveMinimum: true }, width: { type: "number", minimum: 0, exclusiveMinimum: true }, height: { type: "number", minimum: 0, exclusiveMinimum: true, description: "Optional height measurement." }, unit: { type: "string", description: "Unit code captured at submission; historic values are preserved." }, uomId: id, uomName: { type: "string", description: "UOM name captured at submission; absent on legacy rows." } } },
    FurnitureCountItem: { type: "object", additionalProperties: false, required: ["id", "name", "measurementType", "quantity", "unit"], properties: { id: { type: "string", minLength: 1, maxLength: 500 }, estimateItemId: { type: "string", minLength: 1, maxLength: 500 }, name: { type: "string", minLength: 1 }, measurementType: { type: "string", enum: ["count"] }, quantity: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER, description: "Actual measured number of points, independent of estimate quantity and prices." }, unit: { type: "string", description: "Unit code captured at submission." }, uomId: id, uomName: { type: "string" } } },
    FurnitureDimensionItem: { oneOf: [{ $ref: "#/components/schemas/FurniturePhysicalDimensionItem" }, { $ref: "#/components/schemas/FurnitureCountItem" }], description: "Immutable dimensional or point-count measurements; historic dimensions may omit measurementType." },
    FurnitureDimensions: { type: "object", additionalProperties: false, required: ["submissionEventId", "revision", "status", "items", "submittedAt"], properties: { submissionEventId: id, revision: { type: "integer", minimum: 1 }, status: { type: "string", enum: ["pending", "changes_requested", "approved"] }, items: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/FurnitureDimensionItem" } }, submittedAt: dateTime, reviewedAt: dateTime, returnReason: { type: "string" } } },
    DesignWorkflowActionResult: { type: "object", additionalProperties: false, required: ["version"], properties: { version: { type: "integer", minimum: 1 } } },
    DesignWorkflowPaymentConfirmations: { type: "array", items: { type: "object", additionalProperties: false, required: ["projectId", "projectName", "confirmedAt", "version", "status", "canConfirm"], properties: { workflowVersion: { type: "integer", enum: [2] }, designStartedAt: { ...dateTime, nullable: true }, existingReceiptAt: { ...dateTime, nullable: true }, requiresAttestation: { type: "boolean" }, projectId: id, projectName: { type: "string" }, confirmedAt: { type: "string", format: "date-time", nullable: true }, version: { type: "integer", minimum: 0 }, status: { type: "string", enum: ["awaiting_estimate_approval", "awaiting_payment", "received"] }, canConfirm: { type: "boolean" }, issue: { type: "string" } } } },
    DesignWorkflow: {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "projectId",
    "projectName",
    "serverNow",
    "floors"
  ],
  "properties": {
    "projectId": {
      "type": "string"
    },
    "projectName": {
      "type": "string"
    },
    "serverNow": {
      "type": "string",
      "format": "date-time"
    },
    "estimateApprovalStatus": {
      "type": "string",
      "enum": ["approved", "awaiting_approval", "source_issue"],
      "description": "Visibility status from the project-linked approved Estimate source. A source issue must not reveal the design workflow."
    },
    "designerHandoff": { "$ref": "#/components/schemas/DesignerHandoffView" },
    "executionChoice": { "$ref": "#/components/schemas/ExecutionChoiceView" },
    "floors": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "name",
          "number",
          "order",
          "stages"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "number": {
            "type": "string"
          },
          "order": {
            "type": "integer"
          },
          "stages": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/DesignWorkflowStage"
            }
          }
        }
      }
    },
    "projectStages": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/DesignWorkflowStage"
      }
    },
    "initialPayment": {
      "type": "object",
      "required": [
        "confirmedAt",
        "canConfirm",
        "version",
        "status"
      ],
      "properties": {
        workflowVersion: { type: "integer", enum: [2] },
        designStartedAt: { ...dateTime, nullable: true },
        existingReceiptAt: { ...dateTime, nullable: true },
        requiresAttestation: { type: "boolean" },
        "confirmedAt": {
          "type": "string",
          "format": "date-time",
          "nullable": true
        },
        "canConfirm": {
          "type": "boolean"
        },
        "version": {
          "type": "integer",
          "minimum": 0
        },
        "status": { "type": "string", "enum": ["awaiting_estimate_approval", "awaiting_payment", "received"] },
        "issue": { "type": "string" }
      }
    },
    "measurementDesigners": {
      "description": "Eligible manual measurement-assignment candidates for legacy workflows. Omitted for estimation workflow version 3, whose current Secondary Designers own the shared measurement task.",
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "name"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        }
      }
    },
    "furnitureRooms": {
      type: "array", items: { type: "object", required: ["id", "name", "estimateItems"], properties: {
        id, name: { type: "string" }, estimateDimensions: { type: "object", additionalProperties: false, required: ["lengthFt", "widthFt"], description: "Read-only room dimensions in feet from the linked Client-approved Estimate. Omitted when either dimension is missing or invalid.", properties: {
          lengthFt: { type: "number", minimum: 0, exclusiveMinimum: true }, widthFt: { type: "number", minimum: 0, exclusiveMinimum: true }
        } }, estimateItems: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "name", "catalogueId", "specification", "quantity", "uom", "measurementType"], properties: {
          id: { type: "string", minLength: 1, maxLength: 500 }, name: { type: "string" }, catalogueId: { type: "string" }, specification: { type: "string" }, quantity: { type: "number", minimum: 0, description: "Approved estimate reference quantity. Positive-value items remain available for measurements when this quantity is zero; exact zero-value items are excluded." }, uom: { type: "string" }, measurementType: { type: "string", enum: ["count", "dimensions"], description: "Derived only from the approved estimate unit: pt/pts/point/points use count; all other units use dimensions." }
        } } }
      } }
    },
    "notices": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "stageId",
          "message"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "stageId": {
            "type": "string"
          },
          "message": {
            "type": "string"
          }
        }
      }
    },
    "furnitureScopeIssue": {
      "type": "string"
    }
  }
},
    DesignWorkflowStage: {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "name",
    "type",
    "order",
    "dependencyStageIds",
    "status",
    "progress",
    "deadlineAt",
    "deadlineTaskId",
    "tasks"
  ],
  "properties": {
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "type": {
      "type": "string",
      "enum": [
        "internal_kickoff",
        "client_kickoff",
        "key_collection",
        "site_measurement",
        "concept_mood_board",
        "floor_plan",
        "client_revisions",
        "final_approval",
        "design_handoff",
        "existing_furniture_dimensions",
        "space_planning_tentative_look_feel"
      ]
    },
    "order": {
      "type": "integer"
    },
    "dependencyStageIds": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "status": {
      "type": "string",
      "enum": [
        "not_started",
        "in_progress",
        "in_review",
        "blocked",
        "completed",
        null
      ],
      "nullable": true
    },
    "progress": {
      "type": "number",
      "minimum": 0,
      "maximum": 100,
      "nullable": true
    },
    "deadlineAt": {
      "type": "string",
      "format": "date-time",
      "nullable": true
    },
    "deadlineTaskId": {
      "type": "string",
      "nullable": true
    },
    "tasks": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "title",
          "description",
          "status",
          "progress",
          "order",
          "ownerName",
          "plannedStartAt",
          "originalDeadlineAt",
          "currentDeadlineAt",
          "completedAt",
          "dependencyTaskIds",
          "blockedByTaskIds",
          "risk"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string",
            "description": "Empty for Client readers."
          },
          "status": {
            "type": "string",
            "enum": [
              "not_started",
              "in_progress",
              "in_review",
              "blocked",
              "completed"
            ]
          },
          "progress": {
            "type": "number",
            "minimum": 0,
            "maximum": 100
          },
          "order": {
            "type": "integer"
          },
          "ownerName": {
            "type": "string",
            "nullable": true
          },
          "plannedStartAt": {
            "type": "string",
            "format": "date-time"
          },
          "originalDeadlineAt": {
            "type": "string",
            "format": "date-time"
          },
          "currentDeadlineAt": {
            "type": "string",
            "format": "date-time"
          },
          "completedAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "dependencyTaskIds": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "blockedByTaskIds": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "risk": {
            "type": "object",
            "required": [
              "level",
              "reason",
              "elapsedRatio",
              "progressRatio"
            ],
            "properties": {
              "level": {
                "type": "string",
                "enum": [
                  "gray",
                  "green",
                  "yellow",
                  "red"
                ]
              },
              "reason": {
                "type": "string"
              },
              "elapsedRatio": {
                "type": "number"
              },
              "progressRatio": {
                "type": "number"
              },
              "forecastCompletion": {
                "type": "string",
                "format": "date-time"
              }
            }
          },
          "floorName": {
            "type": "string"
          }
        }
      }
    },
    "sourceStages": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "name",
          "floorName"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "floorName": {
            "type": "string"
          }
        }
      }
    },
    "instructions": {
      "type": "object",
      "additionalProperties": true
    },
    "operational": {
      "type": "object",
      "required": [
        "status",
        "version",
        "availableActions",
        "timing",
        "blockingReasons",
        "facts",
        "history"
      ],
      "properties": {
        "spacePlanning": {
          "type": "object", "additionalProperties": false,
          "description": "Canonical Design plan review readiness and separate Client stage acknowledgement. Present for review-backed space-planning stages; final approval is permitted only through availableActions.",
          "required": ["estimateId", "designPlanVersion", "reviewRoundId", "totalImages", "approvedImages", "readyForCompletion", "completedAt"],
          "properties": {
            "estimateId": { "type": "string" },
            "designPlanVersion": { "type": "integer", "minimum": 0 },
            "reviewRoundId": { "type": "string", "nullable": true },
            "totalImages": { "type": "integer", "minimum": 0 },
            "approvedImages": { "type": "integer", "minimum": 0 },
            "readyForCompletion": { "type": "boolean" },
            "reviewStatus": { "type": "string", "enum": ["draft", "draft_renders", "awaiting_designer_renders", "awaiting_client_layout_review", "awaiting_client_render_approval", "changes_requested", "approved"] },
            "completedAt": { "type": "string", "format": "date-time", "nullable": true }
          }
        },
        "furniture": {
          "type": "object",
          "description": "Present only for existing furniture. Counts and room readiness require approval of current dimensions, with completed legacy history preserved.",
          "properties": {
            "phase": { "type": "string", "enum": ["requirements_pending", "requirements_changes_requested", "awaiting_client_acceptance", "awaiting_dimensions", "awaiting_dimension_approval", "dimension_changes_requested", "completed"] },
            "notApplicable": { "type": "boolean" },
            "requiredRoomCount": { "type": "integer" },
            "readyRoomCount": { "type": "integer" },
            "pendingRoomCount": { "type": "integer" },
            "requirementsSubmissionEventId": { "type": "string", "description": "Exact current combined requirements/dimensions submission token required for Client acceptance or return." },
            "scopeReturn": { "type": "object", "properties": { "reason": { "type": "string" }, "at": { "type": "string", "format": "date-time" } } },
            "evidence": { "type": "array", "items": { "type": "object", "properties": { "eventId": { "type": "string" }, "mediaId": { "type": "string" }, "filename": { "type": "string" }, "mimeType": { "type": "string" }, "byteSize": { "type": "integer" }, "source": { "type": "string", "enum": ["site_measurement", "furniture_requirements", "furniture_dimensions"] } } } }
          }
        },
        "clientKickoffChecklist": {
          "type": "object",
          "additionalProperties": false,
          "description": "The assigned Designer sees the draft or signed checklist and its form answers. The linked Client sees only version and acknowledgement timestamps after Designer sign-off.",
          "required": ["version", "designerSignedAt", "clientAcknowledgedAt"],
          "properties": {
            "version": { "type": "integer", "minimum": 0 },
            "designerSignedAt": { "type": ["string", "null"], "format": "date-time" },
            "clientAcknowledgedAt": { "type": ["string", "null"], "format": "date-time" },
            "header": {
              "type": "object",
              "properties": {
                "projectId": { "type": "string" },
                "clientName": { "type": "string" },
                "designer": { "type": "string" },
                "handoffSignedAt": { "type": ["string", "null"], "format": "date-time" },
                "kickoffAt": { "type": ["string", "null"], "format": "date-time" }
              }
            },
            "answers": { "type": "object", "additionalProperties": { "oneOf": [{ "type": "string" }, { "type": "boolean" }, { "type": "array", "items": { "type": "string" } }] } },
            "canEdit": { "type": "boolean" }
          }
        },
        "digitalHandoff": {
          "type": "object",
          "additionalProperties": false,
          "description": "On Client Kick off, the current Internal Kick off completion backed by the digitally acknowledged handoff. Contains no handoff answers.",
          "required": ["eventId"],
          "properties": { "eventId": { "type": "string" } }
        },
        "submittedDocument": {
          "type": "object",
          "additionalProperties": false,
          "description": "On Client Kick off, the committed Internal Kick off document available for review. Download through the authenticated project workflow history proof endpoint using eventId. Internal notes and storage references are not exposed.",
          "required": ["eventId", "filename", "mimeType", "uploadedAt"],
          "properties": {
            "eventId": { "type": "string" },
            "filename": { "type": "string" },
            "mimeType": { "type": "string", "enum": ["application/pdf", "image/jpeg", "image/png", "image/webp"] },
            "uploadedAt": { "type": "string", "format": "date-time" }
          }
        },
        "status": {
          "type": "string",
          "enum": [
            "not_started",
            "in_progress",
            "in_review",
            "blocked",
            "completed"
          ]
        },
        "version": {
          "type": "integer",
          "minimum": 0
        },
        "availableActions": {
          "type": "array",
          "items": {
            "type": "object",
            "required": [
              "id",
              "label",
              "actor",
              "requiresProof"
            ],
            "properties": {
              "id": {
                "type": "string"
              },
              "label": {
                "type": "string"
              },
              "actor": {
                "type": "string",
                "enum": [
                  "designer",
                  "client",
                  "sales",
                  "finance"
                ]
              },
              "requiresProof": {
                "type": "boolean"
              },
              "disabledReason": {
                "type": "string",
                "description": "When present, keep this action visible but disabled and show this prerequisite explanation. Absence does not replace server-side authorization or validation."
              }
            }
          }
        },
        "timing": {
          "type": "object",
          "description": "Server-anchored stage timers reflect the accepted Design Workdays, predecessor milestones, and the saved Key Collection appointment. Future stages with an allowance have a waiting state. Historical completed stages retain their recognized timing basis.",
          "additionalProperties": true,
          "properties": {
            "slaAllowanceMs": { "type": "integer", "minimum": 0, "nullable": true },
            "nextTransitionAt": { ...dateTime, description: "Next local weekday boundary. Absent during a site access pause." },
            "tentative": { "type": "boolean", "description": "The accepted Design Workdays allowance is tentative." },
            "unavailableReason": { "type": "string", "description": "The timing source is missing, invalid, or leaves no allowance for the stage." }
          }
        },
        "blockingReasons": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "facts": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": true
          }
        },
        "history": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": true
          }
        },
        "rooms": {
          "type": "array",
          "items": {
            "type": "object",
            "required": [
              "id",
              "name"
            ],
            "properties": {
              "required": { "type": "boolean" },
              "hasDimensions": { "type": "boolean" },
              "canProceed": { "type": "boolean" },
              "dimensions": { "$ref": "#/components/schemas/FurnitureDimensions" },
              "id": {
                "type": "string"
              },
              "name": {
                "type": "string"
              }
            }
          }
        },
        "reminders": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": true
          }
        }
      }
    }
  }
},
    DesignPlanReviewTask: {
      type: "object",
      required: ["id", "estimateId", "projectId", "projectName", "clientName", "designPlanVersion", "status", "deliveryStatus", "submittedAt", "version", "attachmentNames", "canDecide", "decision"],
      properties: {
        id,
        estimateId: id,
        projectId: id,
        projectName: { type: "string" },
        clientName: { type: "string" },
        designPlanVersion: { type: "integer", minimum: 1 },
        status: {
          type: "string",
          enum: ["pending", "approved", "changes_requested", "withdrawn"]
        },
        deliveryStatus: {
          type: "string",
          enum: ["queued", "sending", "sent", "failed", "disabled"]
        },
        submittedAt: dateTime,
        version: { type: "integer", minimum: 1 },
        attachmentNames: { type: "array", items: { type: "string" } },
        canDecide: { type: "boolean" },
        decision: {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "action",
    "source",
    "performedById",
    "performedByName",
    "performedByRole",
    "performedAt",
    "note",
    "onBehalfOfClient",
    "proof"
  ],
  "properties": {
    "action": {
      "type": "string",
      "enum": [
        "approve",
        "request_changes"
      ]
    },
    "source": {
      "type": "string",
      "enum": [
        "client_portal",
        "admin_proof",
        null
      ],
      "nullable": true
    },
    "performedById": {
      "type": "string",
      "nullable": true
    },
    "performedByName": {
      "type": "string",
      "nullable": true
    },
    "performedByRole": {
      "type": "string",
      "nullable": true
    },
    "performedAt": {
      "type": "string",
      "format": "date-time"
    },
    "note": {
      "type": "string",
      "nullable": true
    },
    "onBehalfOfClient": {
      "type": "boolean"
    },
    "proof": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "filename",
        "mimeType",
        "byteSize",
        "uploadedAt"
      ],
      "properties": {
        "filename": {
          "type": "string"
        },
        "mimeType": {
          "type": "string"
        },
        "byteSize": {
          "type": "integer",
          "minimum": 1
        },
        "uploadedAt": {
          "type": "string",
          "format": "date-time"
        }
      },
      "nullable": true
    }
  },
  "nullable": true
}
      }
    },
    DesignPlanReviewTaskList: {
      type: "array",
      items: { $ref: "#/components/schemas/DesignPlanReviewTask" }
    },
    ProjectWorkflowTask: {
      type: "object",
      required: ["id", "projectId", "projectName", "estimateId", "kind", "title", "description", "assigneeRole", "assignedWorker", "sourceSectionId", "roomName", "status", "progress", "version", "openedAt", "updatedAt"],
      properties: {
        preparationOnly: { type: "boolean", default: false, description: "Site assignment preparation; excluded from execution timing until current quotation and design approval activate execution." },
        id,
        projectId: id,
        projectName: { type: "string" },
        estimateId: id,
        kind: { $ref: "#/components/schemas/ProjectWorkflowTaskKind" },
        status: { $ref: "#/components/schemas/ProjectWorkflowTaskStatus" },
        title: { type: "string" },
        description: { type: "string" },
        assigneeRole: { $ref: "#/components/schemas/Role" },
        assignedWorker: {
          type: "object",
          nullable: true,
          required: ["id", "name", "email", "role", "active"],
          properties: {
            id,
            name: { type: "string", minLength: 1 },
            email: { type: "string" },
            role: { $ref: "#/components/schemas/Role" },
            active: { type: "boolean" }
          }
        },
        sourceSectionId: { type: "string", nullable: true },
        roomName: { type: "string", nullable: true },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        version: { type: "integer", minimum: 1 },
        openedAt: dateTime,
        updatedAt: dateTime
      }
    },
    ProjectWorkflowTaskList: {
      type: "array",
      items: { $ref: "#/components/schemas/ProjectWorkflowTask" }
    },
    ProjectWorkflowSectionAssignment: {
      type: "object",
      additionalProperties: false,
      required: [
        "id", "projectId", "projectName", "estimateId", "designPlanVersion",
        "sourceSectionId", "sectionLabel", "assigneeRole", "assignedWorker",
        "assignmentState", "status", "progress", "taskCount",
        "unfinishedTaskCount", "revision", "updatedAt"
      ],
      properties: {
        id,
        projectId: id,
        projectName: { type: "string", minLength: 1 },
        estimateId: id,
        designPlanVersion: { type: "integer", minimum: 1 },
        sourceSectionId: { type: "string", minLength: 1 },
        sectionLabel: { type: "string", minLength: 1 },
        assigneeRole: { $ref: "#/components/schemas/WorkerRole" },
        assignedWorker: {
          type: "object",
          nullable: true,
          additionalProperties: false,
          required: ["id", "name", "email", "role", "active"],
          properties: {
            id,
            name: { type: "string", minLength: 1 },
            email: { type: "string", format: "email" },
            role: { $ref: "#/components/schemas/WorkerRole" },
            active: { type: "boolean" }
          }
        },
        assignmentState: {
          type: "string",
          enum: ["unassigned", "assigned", "mixed"]
        },
        status: { $ref: "#/components/schemas/ProjectWorkflowTaskStatus" },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        taskCount: { type: "integer", minimum: 1 },
        unfinishedTaskCount: { type: "integer", minimum: 0 },
        revision: { type: "string", pattern: "^[a-f0-9]{64}$" },
        updatedAt: dateTime
      }
    },
    ProjectWorkflowSectionAssignmentList: {
      type: "array",
      items: { $ref: "#/components/schemas/ProjectWorkflowSectionAssignment" }
    },
    ProcurementProject: {
      type: "object",
      required: [
        "taskId", "taskVersion", "taskStatus", "taskProgress", "openedAt",
        "updatedAt", "projectId", "projectName", "clientName", "estimateId",
        "estimateVersion", "sections"
      ],
      properties: {
        projectNumber,
        taskId: id,
        taskVersion: { type: "integer", minimum: 1 },
        taskStatus: { type: "string", enum: [...PROJECT_WORKFLOW_TASK_STATUSES] },
        taskProgress: { type: "integer", minimum: 0, maximum: 100 },
        openedAt: dateTime,
        updatedAt: dateTime,
        projectId: id,
        projectName: { type: "string", minLength: 1 },
        clientName: {
          type: "string", nullable: true,
          description: "Current saved client name for this project; null when no name is recorded."
        },
        estimateId: id,
        estimateVersion: { type: "integer", minimum: 1 },
        sections: {
          type: "array",
          items: { $ref: "#/components/schemas/ProcurementSection" }
        }
      }
    },
    ProcurementProjectList: {
      type: "array",
      items: { $ref: "#/components/schemas/ProcurementProject" }
    },
    ProcurementSection: {
      type: "object",
      required: [
        "id", "label", "estimatedAmountPaise", "actualSpendPaise", "items"
      ],
      properties: {
        id: { type: "string", minLength: 1 },
        label: { type: "string", minLength: 1 },
        estimatedAmountPaise: { type: "integer", minimum: 0 },
        actualSpendPaise: { type: "integer", minimum: 0 },
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/ProcurementItem" }
        }
      }
    },
    ProcurementItem: {
      type: "object",
      required: [
        "key", "catalogueId", "roomName", "specification", "unit",
        "quantity", "estimatedAmountPaise", "actualSpendPaise", "expenses"
      ],
      properties: {
        key: { type: "string", minLength: 1 },
        catalogueId: { type: "string", minLength: 1 },
        roomName: { type: "string", minLength: 1 },
        specification: { type: "string", minLength: 1 },
        unit: { type: "string", minLength: 1 },
        quantity: { type: "number", minimum: 0 },
        estimatedAmountPaise: { type: "integer", minimum: 0 },
        actualSpendPaise: { type: "integer", minimum: 0 },
        expenses: {
          type: "array",
          items: { $ref: "#/components/schemas/FinanceLedgerEntry" }
        }
      }
    },
    ProjectFinanceCommitmentBudget: {
      type: "object", readOnly: true, additionalProperties: false,
      description: "Read-only project budget usage including approved vendor commitments, calculated in the same snapshot as recorded finance. This creates no expense or payment and leaves every existing recorded-cost field unchanged.",
      required: [...commitmentBudgetRequired, "utilizationBps", "budgetStatus", "overBudget"],
      properties: {
        ...commitmentBudgetProperties,
        clientDirectAssignmentNetPaise: { type: "integer", minimum: 1, description: "Net assigned PMC work payable directly by the client, excluded from budget usage." },
        utilizationBps: { type: "integer", minimum: 0, nullable: true, description: "Combined budget usage divided by usable cost budget, rounded to basis points. May exceed 10000; null when the denominator is zero or reconciliation is required." },
        budgetStatus: { type: "string", nullable: true, enum: ["over_budget", "at_risk", "within_budget", "no_budget"], description: "Existing backend budget-risk policy applied to combined usage, including completed-project behavior; null when unresolved." },
        overBudget: { type: "boolean", nullable: true, description: "Whether the commitment-aware available balance is negative; null when unresolved." }
      }
    },
    ProjectFinanceCommitmentPortfolioSummary: {
      type: "object", readOnly: true, additionalProperties: false,
      description: "Commitment-aware totals for the same full authorized and filtered project set as the finance portfolio, independent of pagination. With unresolved projects, all four amounts cover only verified projects and are null if none are verified. Over-budget count remains null until fully reconciled.",
      required: [...commitmentBudgetRequired, "unresolvedProjectCount", "overBudgetProjectCount"],
      properties: {
        ...commitmentBudgetProperties,
        unresolvedProjectCount: { type: "integer", minimum: 0, description: "Matching projects requiring commitment reconciliation; zero when ready." },
        overBudgetProjectCount: { type: "integer", minimum: 0, nullable: true, description: "Matching projects with a negative commitment-aware available balance; null if any matching project is unresolved." }
      }
    },
    ProjectFinanceBucket: {
      type: "object",
      description: "Project-wise finance view sourced from the Client-approved Estimate. Before a durable bucket is opened, approved value remains visible while spending stays locked. Amounts are integer paise. Current profit reflects posted costs and eligible non-PMC vendor payments and is not finalized actual profit until the project is closed and all costs are posted.",
      required: [
        "id", "projectId", "projectName", "projectStatus", "estimateId",
        "estimateVersion", "estimateReviewRoundId", "designPlanVersion", "currency",
        "approvedSubtotalPaise", "approvedGstPaise", "approvedContractTotalPaise",
        "targetMarginBps", "targetProfitPaise", "costBudgetPaise",
        "procurementCostPaise", "employeePaymentPaise", "otherExpensePaise", "directSpendPaise",
        "overheadPaise", "recordedCostPaise", "remainingBudgetPaise", "currentProfitPaise",
        "currentMarginBps", "overBudget", "deadlineAt", "overdueDays", "deadlineStatus",
        "overdueTaskCount", "status", "version", "openedAt", "closedAt",
        "createdAt", "updatedAt", "commitmentBudget"
      ],
      properties: {
        vendorExpenses: {
          type: "object",
          description: "Non-PMC disbursements included in procurement costs beyond the ledger. When unresolved is true, expense-dependent figures are incomplete and must not be presented as confirmed.",
          required: ["amountPaise", "unresolved"],
          properties: {
            amountPaise: { type: "integer", minimum: 0 },
            unresolved: { type: "boolean" },
            payments: {
              type: "array", description: "Incremental payment sources for the authorized project detail only.",
              items: {
                type: "object", required: ["transactionId", "orderId", "paidAt", "amountPaise"],
                properties: {
                  transactionId: id, orderId: id, paidAt: { type: "string", format: "date-time" },
                  amountPaise: { type: "integer", minimum: 1 }
                }
              }
            }
          }
        },
        commitmentBudget: { $ref: "#/components/schemas/ProjectFinanceCommitmentBudget" },
        projectNumber,
        id,
        projectId: id,
        projectName: { type: "string", minLength: 1 },
        projectStatus: { type: "string" },
        clientId: { type: "string", nullable: true, description: "Stable linked client ID, or null when unlinked." },
        clientName: { type: "string", nullable: true, description: "Project client presentation name; never an identity join key." },
        budgetApprovedAt: { ...dateTime, description: "Applicable canonical baseline approval decision time, including the effective final approval when present. Never the bucket materialization time. Populated on list/detail reads." },
        budgetStatus: { type: "string", enum: ["over_budget", "at_risk", "within_budget", "no_budget"], description: "Over budget when costs exceed usable budget; at risk for unfinished projects consuming at least 90%; no budget when usable budget and cost are zero; otherwise within budget." },
        budgetUtilizationBps: { type: "integer", minimum: 0, nullable: true, description: "Recorded cost divided by usable cost budget, rounded to basis points. May exceed 10000; null when usable budget is zero." },
        estimateId: id,
        estimateVersion: { type: "integer", minimum: 1 },
        estimateReviewRoundId: { type: "string", nullable: true },
        designPlanVersion: { type: "integer", minimum: 0 },
        currency: { type: "string", enum: [PROJECT_FINANCE_CURRENCY] },
        baselinePhase: { type: "string", enum: ["pre", "post"] },
        originalApprovedContractTotalPaise: { type: "integer", minimum: 0, description: "Original immutable pre-estimate approval total, retained when the effective final baseline changes." },
        approvedSubtotalPaise: {
          type: "integer",
          minimum: 0,
          title: "Net approved revenue (excluding GST)",
          description: "Exact approved pre-GST subtotal, excluding any final-total rounding adjustment. This is the base for target and current margin calculations."
        },
        approvedRoundOffPaise: { type: "integer", minimum: -50, maximum: 49, description: "Signed final-total adjustment in paise, applied after GST. More than 50 paise rounds up; exactly 50 rounds down. Absent on historical unrounded estimates." },
        approvedGstPaise: {
          type: "integer",
          minimum: 0,
          title: "Approved GST (18%)",
          description: "GST captured in the approved Estimate. It is included in the Client-approved amount but excluded from revenue, profit, and cost budget calculations."
        },
        approvedContractTotalPaise: {
          type: "integer",
          minimum: 0,
          title: "Client-approved amount (including GST)",
          description: "approvedSubtotalPaise + approvedGstPaise + (approvedRoundOffPaise or 0). This is the amount shown as Client Approved in the Projects list."
        },
        targetMarginBps: {
          type: "integer",
          enum: [PROJECT_FINANCE_TARGET_MARGIN_BPS],
          title: "Target margin",
          description: "Fixed at 2,000 basis points (20%)."
        },
        targetProfitPaise: {
          type: "integer",
          minimum: 0,
          title: "Target profit (20%)",
          description: "approvedSubtotalPaise x 20%, rounded to the nearest paise."
        },
        costBudgetPaise: {
          type: "integer",
          minimum: 0,
          title: "Cost budget (80%)",
          description: "approvedSubtotalPaise - targetProfitPaise."
        },
        procurementCostPaise: {
          type: "integer",
          minimum: 0,
          title: "Procurement costs",
          description: "Posted procurement expenses plus eligible non-PMC payments not already covered by those entries."
        },
        employeePaymentPaise: {
          type: "integer",
          minimum: 0,
          title: "Employee payments",
          description: "Sum of posted direct-spend entries classified as employee_payment."
        },
        otherExpensePaise: {
          type: "integer",
          minimum: 0,
          title: "Other direct expenses",
          description: "Remaining posted direct spend after Procurement costs and Employee payments, including explicit other and legacy unclassified entries."
        },
        directSpendPaise: {
          type: "integer",
          minimum: 0,
          title: "Total direct expenses",
          description: "procurementCostPaise + employeePaymentPaise + otherExpensePaise."
        },
        overheadPaise: {
          type: "integer",
          minimum: 0,
          title: "Recorded overheads",
          description: "Sum of explicitly posted overhead ledger entries. Deadline risk never fabricates or estimates a monetary overhead."
        },
        recordedCostPaise: {
          type: "integer",
          minimum: 0,
          title: "Total recorded costs",
          description: "directSpendPaise + overheadPaise."
        },
        remainingBudgetPaise: {
          type: "integer",
          title: "Remaining cost budget",
          description: "costBudgetPaise - recordedCostPaise. A negative value is a budget overrun."
        },
        currentProfitPaise: {
          type: "integer",
          title: "Current profit (live)",
          description: "approvedSubtotalPaise - recordedCostPaise. This is a live position based only on costs posted so far; label it Final actual profit only after the project is closed and cost posting is complete."
        },
        currentMarginBps: {
          type: "integer",
          nullable: true,
          title: "Current margin (live)",
          description: "currentProfitPaise / approvedSubtotalPaise, expressed in basis points and rounded to the nearest basis point; null when approvedSubtotalPaise is zero."
        },
        overBudget: {
          type: "boolean",
          description: "True when remainingBudgetPaise is below zero."
        },
        deadlineAt: {
          ...dateTime,
          nullable: true,
          title: "Verified project deadline"
        },
        overdueDays: {
          type: "integer",
          minimum: 0,
          title: "Project overdue days",
          description: "Calendar days beyond the planned deadline for an active overdue or completed-late project. This is a risk signal, not a monetary cost."
        },
        deadlineStatus: {
          type: "string",
          enum: [...PROJECT_DEADLINE_STATUSES],
          title: "Deadline risk status",
          description: "Derived at response time: on_track or overdue for active projects; completed_on_time or completed_late when actualEndAt is known; completed_date_unknown when a completed project has no actualEndAt. It does not change overheadPaise."
        },
        overdueTaskCount: {
          type: "integer",
          minimum: 0,
          title: "Overdue workflow tasks",
          description: "Open or in-progress workflow tasks whose due time has passed. This is a risk count, not a monetary cost."
        },
        status: { type: "string", enum: [...PROJECT_FINANCE_BUCKET_STATUSES] },
        version: { type: "integer", minimum: 1 },
        openedAt: { ...dateTime, nullable: true },
        closedAt: { ...dateTime, nullable: true },
        createdAt: dateTime,
        updatedAt: dateTime
      }
    },
    ProjectFinanceBucketPage: {
      type: "object",
      description: "Paginated project budgets plus a portfolio summary calculated across every matching authorized Client-approved project, not only the current page. Filters apply before summary, count and pagination; choices cover the authorized eligible population before filtering.",
      required: ["items", "summary", "pagination", "filterOptions", "observedAt"],
      properties: {
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/ProjectFinanceBucket" }
        },
        summary: { $ref: "#/components/schemas/ProjectFinancePortfolioSummary" },
        observedAt: dateTime,
        filterOptions: {
          type: "object", required: ["projects", "clients", "hasUnlinkedClients"],
          properties: {
            projects: { type: "array", items: { type: "object", required: ["id", "name"], properties: { projectNumber, id, name: { type: "string" } } } },
            clients: { type: "array", items: { type: "object", required: ["id", "name"], properties: { id, name: { type: "string" } } } },
            hasUnlinkedClients: { type: "boolean" }
          }
        },
        pagination: { $ref: "#/components/schemas/Pagination" }
      }
    },
    ProjectFinancePortfolioSummary: {
      type: "object",
      description: "Live accumulated portfolio across all authorized projects with a Client-approved Estimate that match the requested filters. Every amount is the sum of its project-level value across the full matching result set, independent of pagination. Approval-date filters select the baseline cohort; amounts remain current lifetime values. Current profit is not finalized actual profit while costs remain unposted or a project remains open.",
      required: [
        "projectCount", "approvedContractTotalPaise", "approvedGstPaise",
        "approvedSubtotalPaise", "targetProfitPaise", "costBudgetPaise",
        "procurementCostPaise", "employeePaymentPaise", "otherExpensePaise",
        "directSpendPaise", "overheadPaise", "recordedCostPaise",
        "remainingBudgetPaise", "currentProfitPaise", "currentMarginBps",
        "overBudgetProjectCount", "overdueProjectCount",
        "lateCompletedProjectCount", "overdueTaskCount", "commitmentBudget"
      ],
      properties: {
        vendorExpensesUnresolved: { type: "boolean", description: "At least one project requires vendor expense reconciliation. Expense-dependent totals are incomplete." },
        commitmentBudget: { $ref: "#/components/schemas/ProjectFinanceCommitmentPortfolioSummary" },
        projectCount: {
          type: "integer",
          minimum: 0,
          title: "Approved projects",
          description: "Distinct authorized projects with a Client-approved Estimate; not limited to the current page."
        },
        approvedContractTotalPaise: {
          type: "integer",
          minimum: 0,
          title: "Accumulated Client-approved amount",
          description: "Sum of approved project contract totals including GST."
        },
        approvedRoundOffPaise: { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER, description: "Sum of the signed final-total adjustments across matching approved projects; absent when all source baselines are historical unrounded estimates." },
        approvedGstPaise: {
          type: "integer",
          minimum: 0,
          title: "Accumulated approved GST (18%)",
          description: "Sum of approved project GST, excluded from portfolio revenue, profit, and cost budget."
        },
        approvedSubtotalPaise: {
          type: "integer",
          minimum: 0,
          title: "Net approved revenue (excluding GST)",
          description: "approvedContractTotalPaise - approvedGstPaise - (approvedRoundOffPaise or 0)."
        },
        targetProfitPaise: {
          type: "integer",
          minimum: 0,
          title: "Target profit (20%)",
          description: "Sum of each project's rounded 20% target profit on net approved revenue."
        },
        costBudgetPaise: {
          type: "integer",
          minimum: 0,
          title: "Cost budget (80%)",
          description: "approvedSubtotalPaise - targetProfitPaise."
        },
        procurementCostPaise: {
          type: "integer",
          minimum: 0,
          title: "Procurement costs",
          description: "Sum of posted procurement direct-spend entries across the portfolio."
        },
        employeePaymentPaise: {
          type: "integer",
          minimum: 0,
          title: "Employee payments",
          description: "Sum of posted employee-payment direct-spend entries across the portfolio."
        },
        otherExpensePaise: {
          type: "integer",
          minimum: 0,
          title: "Other direct expenses",
          description: "Sum of other and legacy unclassified direct spend across the portfolio."
        },
        directSpendPaise: {
          type: "integer",
          minimum: 0,
          title: "Total direct expenses",
          description: "procurementCostPaise + employeePaymentPaise + otherExpensePaise."
        },
        overheadPaise: {
          type: "integer",
          minimum: 0,
          title: "Recorded overheads",
          description: "Sum of explicitly posted overhead ledger entries. Deadline risk does not add money here."
        },
        recordedCostPaise: {
          type: "integer",
          minimum: 0,
          title: "Total recorded costs",
          description: "directSpendPaise + overheadPaise."
        },
        remainingBudgetPaise: {
          type: "integer",
          title: "Remaining cost budget",
          description: "costBudgetPaise - recordedCostPaise. A negative value is a portfolio cost-budget overrun."
        },
        currentProfitPaise: {
          type: "integer",
          title: "Current profit (live)",
          description: "approvedSubtotalPaise - recordedCostPaise. This is based on costs posted so far, not finalized actual profit while projects or cost capture remain open."
        },
        currentMarginBps: {
          type: "integer",
          nullable: true,
          title: "Current portfolio margin (live)",
          description: "currentProfitPaise / approvedSubtotalPaise in basis points; this is an aggregate ratio, not an average of project margins. Null when approvedSubtotalPaise is zero."
        },
        overBudgetProjectCount: {
          type: "integer",
          minimum: 0,
          description: "Projects whose remainingBudgetPaise is negative."
        },
        overdueProjectCount: {
          type: "integer",
          minimum: 0,
          description: "Active projects whose planned deadline has passed."
        },
        lateCompletedProjectCount: {
          type: "integer",
          minimum: 0,
          description: "Completed projects with an actual completion after the deadline."
        },
        overdueTaskCount: {
          type: "integer",
          minimum: 0,
          description: "Open or in-progress workflow tasks whose due time has passed; a risk count with no automatic monetary overhead."
        }
      }
    },
    FinanceLedgerEntry: {
      type: "object",
      required: [
        "id", "bucketId", "projectId", "type", "expenseClass", "category", "amountPaise",
        "incurredAt", "description", "vendor", "reference", "sourceSectionId",
        "sourceLineItemKey", "sourceSectionLabel", "sourceLineItemLabel",
        "supportingDocument", "idempotencyKey", "status", "version", "createdById", "voidedAt",
        "voidedById", "voidReason", "createdAt", "updatedAt"
      ],
      properties: {
        id,
        bucketId: id,
        projectId: id,
        type: { type: "string", enum: [...FINANCE_LEDGER_ENTRY_TYPES] },
        expenseClass: {
          type: "string",
          enum: [...FINANCE_EXPENSE_CLASSES],
          nullable: true
        },
        category: { type: "string" },
        amountPaise: { type: "integer", minimum: 1 },
        incurredAt: dateTime,
        description: { type: "string" },
        vendor: { type: "string", nullable: true },
        reference: { type: "string", nullable: true },
        sourceSectionId: { type: "string", nullable: true },
        sourceLineItemKey: { type: "string", nullable: true },
        sourceSectionLabel: {
          type: "string",
          nullable: true,
          description: "Display name of the approved Estimate section; clients render this instead of sourceSectionId."
        },
        sourceLineItemLabel: {
          type: "string",
          nullable: true,
          description: "Approved specification and room for the source line item; clients render this instead of sourceLineItemKey. Null when the key no longer resolves against the approved Estimate."
        },
        supportingDocument: {
          allOf: [{ $ref: "#/components/schemas/FinanceSupportingDocument" }],
          nullable: true
        },
        idempotencyKey: { type: "string" },
        status: { type: "string", enum: ["posted", "voided"] },
        version: { type: "integer", minimum: 1 },
        createdById: id,
        voidedAt: { ...dateTime, nullable: true },
        voidedById: { type: "string", nullable: true },
        voidReason: { type: "string", nullable: true },
        createdAt: dateTime,
        updatedAt: dateTime
      }
    },
    FinanceSupportingDocument: {
      type: "object",
      required: ["id", "originalFilename", "mimeType", "sizeBytes", "createdAt"],
      properties: {
        id,
        originalFilename: { type: "string", minLength: 1 },
        mimeType: {
          type: "string",
          enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"]
        },
        sizeBytes: { type: "integer", minimum: 1 },
        createdAt: dateTime
      }
    },
    FinanceLedgerEntryPage: {
      type: "object",
      required: ["items", "pagination"],
      properties: {
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/FinanceLedgerEntry" }
        },
        pagination: { $ref: "#/components/schemas/Pagination" }
      }
    },
    PostFinanceEntryResult: {
      type: "object",
      required: ["entry", "bucket", "replayed"],
      properties: {
        entry: { $ref: "#/components/schemas/FinanceLedgerEntry" },
        bucket: { $ref: "#/components/schemas/ProjectFinanceBucket" },
        replayed: { type: "boolean" }
      }
    },
    ExtractionCrop: {
      type: "object",
      additionalProperties: false,
      required: ["x", "y", "width", "height"],
      properties: {
        x: { type: "integer", minimum: 0 },
        y: { type: "integer", minimum: 0 },
        width: { type: "integer", minimum: 1 },
        height: { type: "integer", minimum: 1 }
      }
    },
    ProjectExtractionSection: {
      type: "object",
      additionalProperties: false,
      required: ["label", "confidence", "crop", "imageBase64"],
      properties: {
        label: { type: "string", minLength: 1, maxLength: 500 },
        confidence: { type: "number", minimum: 0, maximum: 1 },
        crop: { $ref: "#/components/schemas/ExtractionCrop" },
        imageBase64: { type: "string", format: "byte", minLength: 1 }
      }
    },
    ProjectExtractionPage: {
      type: "object",
      additionalProperties: false,
      required: ["pageNumber", "width", "height", "imageBase64", "sections"],
      properties: {
        pageNumber: { type: "integer", minimum: 1 },
        width: { type: "integer", minimum: 1, maximum: 100000 },
        height: { type: "integer", minimum: 1, maximum: 100000 },
        imageBase64: { type: "string", format: "byte", minLength: 1 },
        sections: {
          type: "array",
          maxItems: 500,
          items: { $ref: "#/components/schemas/ProjectExtractionSection" }
        }
      }
    },
    CanonicalExtractionMatch: {
      type: "object",
      additionalProperties: false,
      required: ["id", "confidence", "evidence", "ambiguous"],
      properties: {
        id: { type: "string", nullable: true, maxLength: 128 },
        confidence: { type: "number", minimum: 0, maximum: 1 },
        evidence: {
          type: "array",
          maxItems: 20,
          items: { type: "string", minLength: 1, maxLength: 500 }
        },
        ambiguous: { type: "boolean" }
      }
    },
    EstimateExtractionSection: {
      type: "object",
      additionalProperties: false,
      required: ["label", "confidence", "crop", "imageBase64", "proposal"],
      properties: {
        label: { type: "string", minLength: 1, maxLength: 500 },
        confidence: { type: "number", minimum: 0, maximum: 1 },
        crop: { $ref: "#/components/schemas/ExtractionCrop" },
        imageBase64: { type: "string", format: "byte", minLength: 1 },
        proposal: {
          type: "object",
          additionalProperties: false,
          required: ["detectedTitle", "room", "scope"],
          properties: {
            detectedTitle: { type: "string", minLength: 1, maxLength: 500 },
            room: { $ref: "#/components/schemas/CanonicalExtractionMatch" },
            scope: { $ref: "#/components/schemas/CanonicalExtractionMatch" }
          }
        }
      }
    },
    EstimateExtractionPage: {
      type: "object",
      additionalProperties: false,
      required: ["pageNumber", "width", "height", "imageBase64", "sections"],
      properties: {
        pageNumber: { type: "integer", minimum: 1 },
        width: { type: "integer", minimum: 1, maximum: 100000 },
        height: { type: "integer", minimum: 1, maximum: 100000 },
        imageBase64: { type: "string", format: "byte", minLength: 1 },
        sections: {
          type: "array",
          maxItems: 500,
          items: { $ref: "#/components/schemas/EstimateExtractionSection" }
        }
      }
    },
    ProjectDesignCompletion: {
      type: "object",
      additionalProperties: false,
      required: ["resultId", "pages"],
      properties: {
        kind: { type: "string", enum: ["project_design"] },
        resultId: { type: "string", minLength: 1, maxLength: 200 },
        pages: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: { $ref: "#/components/schemas/ProjectExtractionPage" }
        }
      }
    },
    EstimateDesignCompletion: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "resultId", "pages"],
      properties: {
        kind: { type: "string", enum: ["estimate_design"] },
        resultId: { type: "string", minLength: 1, maxLength: 200 },
        pages: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: { $ref: "#/components/schemas/EstimateExtractionPage" }
        }
      }
    },
    ExtractionCompletionRequest: {
      description: "Strict worker extraction result. The route accepts JSON up to 64 MiB.",
      oneOf: [
        { $ref: "#/components/schemas/ProjectDesignCompletion" },
        { $ref: "#/components/schemas/EstimateDesignCompletion" }
      ]
    },
    ExtractionFailureRequest: {
      type: "object",
      additionalProperties: false,
      required: ["code", "message"],
      properties: {
        code: { type: "string", enum: [...workerFailureCodes] },
        message: { type: "string", minLength: 1, maxLength: 500 }
      }
    }
  };
}

function proofDecisionSchema(versionField: "version" | "expectedVersion"): OpenApiSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["proof", versionField, "decision"],
    properties: {
      proof: {
        type: "string",
        format: "binary",
        description: "Required PDF, JPEG, PNG, or WebP proof."
      },
      [versionField]: { type: "integer", minimum: 1 },
      decision: { type: "string", enum: ["approve", "request_changes"] },
      note: {
        type: "string",
        maxLength: 1000,
        default: "",
        description: "Required when decision is request_changes."
      }
    },
    oneOf: [
      {
        properties: {
          decision: { type: "string", enum: ["approve"] }
        }
      },
      {
        required: ["note"],
        properties: {
          decision: { type: "string", enum: ["request_changes"] },
          note: { type: "string", minLength: 1, maxLength: 1000 }
        }
      }
    ]
  };
}

function componentResponses(): Readonly<Record<string, OpenApiResponse>> {
  return {
    BadRequest: errorResponse("The request is malformed or fails validation."),
    AuthenticationRequired: errorResponse("Authentication is missing, invalid, or expired."),
    Forbidden: errorResponse("The authenticated identity is not authorized for this operation."),
    NotFound: errorResponse("The requested resource is unavailable or not visible to this identity."),
    Conflict: errorResponse("The request conflicts with the current version or workflow state."),
    UnprocessableKnowledge: errorResponse(
      "Required Active estimation knowledge is unavailable or cannot be resolved."
    ),
    Gone: errorResponse("The requested invitation is no longer available."),
    PayloadTooLarge: errorResponse("The uploaded file exceeds the configured size limit."),
    UnsupportedMediaType: errorResponse("The uploaded file type or signature is not supported."),
    ServiceUnavailable: errorResponse("The operation is temporarily unavailable and may be retried."),
    TooManyRequests: {
      ...errorResponse("The request rate limit has been reached."),
      headers: {
        "Retry-After": {
          description: "Whole seconds until another attempt is allowed.",
          schema: { type: "integer", minimum: 0 }
        }
      }
    },
    InternalError: errorResponse("An unexpected server error occurred.")
  };
}

function errorResponse(description: string): OpenApiResponse {
  return {
    description,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiErrorResponse" }
      }
    }
  };
}
