import { EXPECTED_CUSTOM_COSTING_OPERATIONS } from "./fixtures/estimate-custom-costing-route-operations.js";
import { EXPECTED_PROCUREMENT_LIFECYCLE_OPERATIONS } from "./fixtures/procurement-lifecycle-route-operations.js";
import { EXPECTED_PROJECT_MANAGER_OPERATIONS } from "./fixtures/project-manager-route-operations.js";
import { EXPECTED_ESTIMATE_COLLABORATION_OPERATIONS } from "./fixtures/estimate-collaboration-route-operations.js";
import { EXPECTED_VENDOR_BASKET_PROPOSAL_OPERATIONS } from "./fixtures/vendor-basket-proposal-route-operations.js";
import { EXPECTED_VENDOR_EXECUTION_OPERATIONS } from "./fixtures/vendor-execution-route-operations.js";
import { EXPECTED_PROJECT_PROCUREMENT_OPERATIONS } from "./fixtures/project-procurement-route-operations.js";
import { EXPECTED_PROJECT_PROCUREMENT_FULFILLMENT_OPERATIONS } from "./fixtures/project-procurement-fulfillment-route-operations.js";
import { EXPECTED_PROCUREMENT_BASKET_OPERATIONS } from "./fixtures/procurement-basket-route-operations.js";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { PERMISSION_CODES } from "../src/domain/authorization.js";
import { currentHumanOperation } from "../src/domain/operation-context.js";
import {
  HUMAN_JWT_OPERATION_LIST,
  HUMAN_JWT_OPERATIONS,
  isHumanOperationHandler,
  operationKeyForHandler,
  splitHumanOperationKey
} from "../src/domain/route-operations.js";
import { requireOperation } from "../src/middleware/authorization.js";
import { authenticate, isAuthenticationHandler } from "../src/middleware/auth.js";
import { errorHandler } from "../src/middleware/errors.js";
import type { AuthService } from "../src/services/auth.service.js";
import {
  EXPECTED_HUMAN_JWT_OPERATIONS,
  EXPECTED_HUMAN_JWT_OPERATIONS_1_23,
  EXPECTED_HUMAN_JWT_OPERATIONS_24_39,
  EXPECTED_HUMAN_JWT_OPERATIONS_40_65,
  EXPECTED_HUMAN_JWT_OPERATIONS_66_84,
  EXPECTED_HUMAN_JWT_OPERATIONS_85_93
} from "./fixtures/prompt-1-route-operations.js";
import { EXPECTED_PROMPT_2_HUMAN_JWT_OPERATIONS } from "./fixtures/prompt-2-route-operations.js";
import { EXPECTED_STAFF_INVITATION_HUMAN_JWT_OPERATIONS } from "./fixtures/staff-invitation-route-operations.js";
import { EXPECTED_ESTIMATE_CLIENT_RESPONSE_HUMAN_JWT_OPERATIONS } from "./fixtures/estimate-client-response-route-operations.js";
import { EXPECTED_PROJECT_WORKFLOW_HUMAN_JWT_OPERATIONS } from "./fixtures/project-workflow-route-operations.js";
import { EXPECTED_PROJECT_FINANCE_HUMAN_JWT_OPERATIONS } from "./fixtures/project-finance-route-operations.js";
import { EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS } from "./fixtures/ai-estimator-knowledge-route-operations.js";
import { EXPECTED_SUPER_ADMIN_DASHBOARD_OPERATIONS } from "./fixtures/super-admin-dashboard-route-operations.js";
import { EXPECTED_PROJECT_CHAT_OPERATIONS } from "./fixtures/project-chat-route-operations.js";
import { EXPECTED_PROFILE_PHOTO_OPERATIONS } from "./fixtures/profile-photo-route-operations.js";
import { EXPECTED_LEAD_FLOOR_PLAN_OPERATIONS } from "./fixtures/lead-floor-plan-route-operations.js";
import { EXPECTED_SALES_WORKSPACE_OPERATIONS, EXPECTED_SALES_BENCHMARK_OPERATIONS } from "./fixtures/sales-benchmarks-route-operations.js";

const ORIGINAL_RENDER_OPERATIONS = [
  { key: "POST /estimates/:estimateId/design-renders/send", permission: "estimation.drawing.submit", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimate-design-uploads/:uploadId/render-pdf", permission: "estimation.design_upload.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /design-render-rounds/:roundId/pdf", permission: "estimation.design_upload.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /client/estimates/:estimateId/design-render", permission: "estimation.client_drawings.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /client/design-render-rounds/:roundId/pdf", permission: "estimation.client_drawings.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /client/design-render-rounds/:roundId/decision", permission: "estimation.client_drawing_decision", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
] as const;

const EXPECTED_ESTIMATE_REVISION_OPERATIONS = [
  { key: "GET /estimate-revision-approvals", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /estimate-revision-approvals/:requestId/decision", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" }
] as const;

const EXPECTED_PRIVATE_DESIGNER_DRAFT_OPERATIONS = [
  { key: "GET /leads/:leadId/estimate/designer-draft", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /leads/:leadId/estimate/designer-draft", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "DELETE /leads/:leadId/estimate/designer-draft", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" }
] as const;

const EXPECTED_MATERIAL_SIGNOFF_OPERATIONS = [
  { key: "GET /projects/:projectId/material-signoff", permission: "material_signoff.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/material-signoff/items/:itemKey/history", permission: "material_signoff.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-signoff/actions", permission: "material_signoff.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-signoff/attachments", permission: "material_signoff.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/material-signoff/attachments/:attachmentId", permission: "material_signoff.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /procurement/material-signoffs", permission: "material_signoff.queue", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /material-signoff/templates", permission: "material_signoff.templates.manage", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "PUT /material-signoff/templates", permission: "material_signoff.templates.manage", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "POST /material-signoff/templates/publish", permission: "material_signoff.templates.manage", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
] as const;

const EXPECTED_SALES_REVISION_REQUEST_OPERATIONS = [
  { key: "POST /leads/:leadId/estimate/sales-revision-request", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "DELETE /leads/:leadId/estimate/sales-revision-request", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
] as const;

const EXPECTED_PMC_PAYMENT_OPERATIONS = [
  { key: "GET /client/projects/:projectId/pmc-awards", permission: "pmc.awards.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /client/projects/:projectId/pmc-awards/:awardId", permission: "pmc.awards.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /client/projects/:projectId/pmc-awards/:awardId/decision", permission: "pmc.awards.approve", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /client/projects/:projectId/pmc-payments/requests/:requestId/decision", permission: "pmc.payments.approve", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /procurement/projects/:projectId/pmc-payments", permission: "pmc.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /procurement/projects/:projectId/pmc-payments/requests", permission: "pmc.payments.request", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /client/projects/:projectId/pmc-payments", permission: "pmc.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /client/projects/:projectId/pmc-payments/requests/:requestId/receipts", permission: "pmc.payments.submit", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts", permission: "pmc.payments.submit", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /vendor/payment-requests", permission: "vendor.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /vendor/projects/:projectId/payment-requests", permission: "vendor.payments.request", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /finance/projects/:projectId/vendor-payment-requests", permission: "finance.procurement_payments.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /procurement/projects/:projectId/vendor-payment-requests", permission: "procurement.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /finance/projects/:projectId/vendor-payment-requests/:requestId/decision", permission: "finance.procurement_payments.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /vendor/payment-checks", permission: "vendor.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /vendor/payment-checks/:transactionId/acknowledge", permission: "vendor.payments.acknowledge", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /vendor/payment-checks/:transactionId/evidence/:evidenceId/file", permission: "vendor.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /vendor/pmc-payments", permission: "pmc.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "POST /vendor/pmc-payments/receipts/:receiptId/acknowledge", permission: "pmc.payments.acknowledge", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "project_workflow" },
  { key: "GET /projects/:projectId/pmc-payments/receipts/:receiptId/file", permission: "pmc.payments.read", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "read", superAdminBehavior: "global_read", availability: "project_workflow" },
] as const;

const EXPECTED_ESTIMATE_WORKFLOW_OPERATIONS = [
  { key: "GET /estimate-item-reviews/estimates/:estimateId", permission: "estimation.item_reviews.manage", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimate-item-reviews/estimates/:estimateId/requests", permission: "estimation.item_reviews.manage", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimate-item-reviews/requests/:requestId/withdraw", permission: "estimation.item_reviews.manage", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimate-item-reviews/inbox", permission: "estimation.item_reviews.decide", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /estimate-item-reviews/requests/:requestId/decision", permission: "estimation.item_reviews.decide", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "PUT /estimates/:estimateId/proposal-scope", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/brief", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /estimates/:estimateId/brief", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/draft-eligibility", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/claude-drafts/preview", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimates/:estimateId/claude-drafts", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/claude-drafts/:jobId", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimates/:estimateId/claude-drafts/:jobId/cancel", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimates/:estimateId/claude-drafts/:jobId/validate", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
] as const;

const EXPECTED_ALL_HUMAN_JWT_OPERATIONS = [
  { key: "GET /admin/working-calendar", permission: "workflow_timelines.read", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /admin/working-calendar", permission: "workflow_timelines.update", scope: { kind: "non_project", namespace: "organization" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  ...EXPECTED_PMC_PAYMENT_OPERATIONS,
  ...EXPECTED_MATERIAL_SIGNOFF_OPERATIONS,
  ...EXPECTED_SALES_REVISION_REQUEST_OPERATIONS,
  ...EXPECTED_ESTIMATE_WORKFLOW_OPERATIONS,
  { key: "GET /sales-design-handoffs", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/sales-design-handoff", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /estimates/:estimateId/sales-design-handoff", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/sales-design-handoff", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/sales-design-handoff", permission: "projects.design_workflow.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  ...ORIGINAL_RENDER_OPERATIONS,
  ...EXPECTED_ESTIMATE_REVISION_OPERATIONS,
  ...EXPECTED_PRIVATE_DESIGNER_DRAFT_OPERATIONS,
  ...EXPECTED_CUSTOM_COSTING_OPERATIONS,
  ...EXPECTED_PROCUREMENT_LIFECYCLE_OPERATIONS,
  { key: "PATCH /estimate-design-uploads/:uploadId/layout-type", permission: "estimation.design_upload.create", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimates/:estimateId/design-renders/start", permission: "estimation.design_upload.create", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /admin/workflow-timelines", permission: "workflow_timelines.read", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /admin/workflow-timelines", permission: "workflow_timelines.update", scope: { kind: "non_project", namespace: "organization" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "GET /estimates/:estimateId/revisions", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /estimates/:estimateId/revisions/:revisionId", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /estimates/:estimateId/revisions/:revisionId/pdf", permission: "estimation.estimate.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /estimates/:estimateId/collaboration-preview", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/design-team", permission: "projects.design_team.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /projects/:projectId/secondary-designers", permission: "projects.design_team.manage", scope: { kind: "project", module: "projects" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "GET /projects/:projectId/quotation", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/quotation/draft/pdf", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/quotation/items", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /projects/:projectId/quotation/recommendations/query", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/quotation/setup", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/quotation/revision", permission: "estimation.quotation.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PATCH /projects/:projectId/quotation", permission: "estimation.quotation.edit", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimates/:estimateId/unlock", permission: "estimation.quotation.unlock", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /admin/project-initiation-defaults", permission: "projects.initiation_defaults.read", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /admin/projects/:projectId/sales-owner", permission: "sales.assignment.manage", scope: { kind: "project", module: "projects" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "PUT /admin/project-initiation-defaults", permission: "projects.initiation_defaults.manage", scope: { kind: "non_project", namespace: "organization" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  ...EXPECTED_PROJECT_MANAGER_OPERATIONS,
  { key: "POST /leads/:leadId/estimate/in-house-preview", permission: "estimation.estimate.save", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/draft", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/actions", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "DELETE /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/material-selections", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/material-selections/available-main-lines", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections/:selectionId/image-draft", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/material-selections/:selectionId", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /projects/:projectId/material-selections/:selectionId/images/:imageId", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /projects/:projectId/material-selections/:selectionId/draft", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /projects/:projectId/material-selections/:selectionId/configured-draft", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/actions", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "DELETE /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/design-requirements", permission: "projects.design_workflow.read", scope: { kind: "project", module: "projects" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /projects/:projectId/design-requirements/actions", permission: "projects.design_requirements.act", scope: { kind: "project", module: "projects" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  ...EXPECTED_ESTIMATE_COLLABORATION_OPERATIONS,
  ...EXPECTED_VENDOR_BASKET_PROPOSAL_OPERATIONS,
  { key: "POST /client/ask-lisno", permission: "ask_lisno.request", scope: { kind: "non_project", namespace: "identity" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  ...EXPECTED_VENDOR_EXECUTION_OPERATIONS,
  { key: "GET /estimation/catalogue", permission: "estimation.catalogue.read", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /estimation/catalogue/recommendations", permission: "estimation.catalogue.read", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /estimates/:estimateId/design-plan-documents", permission: "estimation.plan_page_image.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /estimates/:estimateId/design-plan-documents/prepare", permission: "estimation.drawing.replace", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /estimates/:estimateId/design-plan-documents/:documentId/pdf", permission: "estimation.plan_page_image.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /client/estimates/:estimateId/design-plan-documents", permission: "estimation.client_plan_review.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /client/estimates/:estimateId/design-plan-documents/:documentId/pdf", permission: "estimation.client_plan_review.read", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  ...EXPECTED_PROJECT_PROCUREMENT_OPERATIONS,
  ...EXPECTED_PROJECT_PROCUREMENT_FULFILLMENT_OPERATIONS,
  ...EXPECTED_PROJECT_CHAT_OPERATIONS,
  ...EXPECTED_HUMAN_JWT_OPERATIONS,
  ...EXPECTED_PROJECT_FINANCE_HUMAN_JWT_OPERATIONS,
  ...EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS,
  ...EXPECTED_SUPER_ADMIN_DASHBOARD_OPERATIONS,
  ...EXPECTED_PROFILE_PHOTO_OPERATIONS,
  ...EXPECTED_LEAD_FLOOR_PLAN_OPERATIONS,
  ...EXPECTED_SALES_WORKSPACE_OPERATIONS,
  ...EXPECTED_SALES_BENCHMARK_OPERATIONS,
  ...EXPECTED_PROCUREMENT_BASKET_OPERATIONS,
  { key: "DELETE /estimate-design-uploads/:uploadId", permission: "estimation.design_upload.delete", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /estimate-plan-change-requests/:requestId/replacement-upload", permission: "estimation.drawing.replace", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /procurement/vendor-kpis/:vendorId", permission: "procurement.vendor_kpi.read", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "ai_estimator_knowledge" },
  { key: "PUT /procurement/vendor-kpis/:vendorId/procurement", permission: "procurement.vendor_kpi.rate", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-kpis/:vendorId/requests", permission: "procurement.vendor_kpi.request", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "GET /procurement/vendor-inductions/:vendorId/attachments/:attachmentId", permission: "procurement.vendor_induction.read", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-inductions/:vendorId/submissions/:submissionId/banking", permission: "procurement.vendor_induction.review", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "ai_estimator_knowledge" },
  { key: "GET /procurement/vendor-inductions/:vendorId", permission: "procurement.vendor_induction.read", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "read", superAdminBehavior: "global_read", availability: "ai_estimator_knowledge" },
  { key: "PUT /procurement/vendor-inductions/:vendorId/draft", permission: "procurement.vendor_induction.manage", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-inductions/:vendorId/publish", permission: "procurement.vendor_induction.manage", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-inductions/:vendorId/requests", permission: "procurement.vendor_induction.request", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-inductions/:vendorId/reviews", permission: "procurement.vendor_induction.review", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" },
  { key: "POST /procurement/vendor-inductions/:vendorId/reopen", permission: "procurement.vendor_induction.review", scope: { kind: "non_project", namespace: "ai_estimator_knowledge" }, operationClass: "admin", superAdminBehavior: "admin_override", availability: "ai_estimator_knowledge" }
] as const;
const EXPECTED_VENDOR_OPERATIONS = EXPECTED_ALL_HUMAN_JWT_OPERATIONS.filter(operation =>
  operation.key.includes("/vendor-kpis/") || operation.key.includes("/vendor-inductions/"));
const EXPECTED_STAFF_INVITATION_OPERATIONS =
  EXPECTED_STAFF_INVITATION_HUMAN_JWT_OPERATIONS.slice(
    EXPECTED_PROMPT_2_HUMAN_JWT_OPERATIONS.length
  );
const STAFF_INVITATION_PROTECTED_KEYS = EXPECTED_STAFF_INVITATION_OPERATIONS.map(
  ({ key }) => key
);
const STAFF_INVITATION_PUBLIC_KEYS = [
  "POST /auth/user-invitations/inspect",
  "POST /auth/user-invitations/accept"
] as const;
const EXPECTED_ESTIMATE_CLIENT_RESPONSE_OPERATIONS =
  EXPECTED_ESTIMATE_CLIENT_RESPONSE_HUMAN_JWT_OPERATIONS.slice(
    EXPECTED_STAFF_INVITATION_HUMAN_JWT_OPERATIONS.length
  );
const EXPECTED_PROJECT_WORKFLOW_OPERATIONS =
  EXPECTED_PROJECT_WORKFLOW_HUMAN_JWT_OPERATIONS.slice(
    EXPECTED_ESTIMATE_CLIENT_RESPONSE_HUMAN_JWT_OPERATIONS.length
  );
const EXPECTED_PROJECT_FINANCE_OPERATIONS =
  EXPECTED_PROJECT_FINANCE_HUMAN_JWT_OPERATIONS.slice(
    EXPECTED_PROJECT_WORKFLOW_HUMAN_JWT_OPERATIONS.length
  );

const slices = [
  ["matches manifest rows 1 through 23", 0, 23, EXPECTED_HUMAN_JWT_OPERATIONS_1_23],
  ["matches manifest rows 24 through 39", 23, 39, EXPECTED_HUMAN_JWT_OPERATIONS_24_39],
  ["matches manifest rows 40 through 65", 39, 65, EXPECTED_HUMAN_JWT_OPERATIONS_40_65],
  ["matches manifest rows 66 through 84", 65, 84, EXPECTED_HUMAN_JWT_OPERATIONS_66_84],
  ["matches manifest rows 85 through 93", 84, 93, EXPECTED_HUMAN_JWT_OPERATIONS_85_93]
] as const;

type RouterLayer = {
  handle?: { stack?: RouterLayer[] } | RequestHandler;
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: RequestHandler }>;
  };
};

type MountedRoute = {
  key: string;
  authenticationIndices: number[];
  operationMarkers: Array<{ index: number; key: string | undefined }>;
};

type MountedRouter = { routes: MountedRoute[] };

const TASK_SIX_EXPECTED_ROUTE_GROUPS = [
  [...EXPECTED_HUMAN_JWT_OPERATIONS.slice(1, 8).map(({ key }) => key), "GET /projects/:projectId/design-workflow"],
  EXPECTED_HUMAN_JWT_OPERATIONS.slice(8, 11).map(({ key }) => key),
  EXPECTED_HUMAN_JWT_OPERATIONS.slice(11, 16).map(({ key }) => key),
  EXPECTED_HUMAN_JWT_OPERATIONS.slice(16, 18).map(({ key }) => key),
  EXPECTED_HUMAN_JWT_OPERATIONS.slice(18, 20).map(({ key }) => key),
  EXPECTED_HUMAN_JWT_OPERATIONS.slice(20, 23).map(({ key }) => key)
] as const;

const DESIGN_VERSION_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(23, 29)
  .map(({ key }) => key);
const DESIGN_SECTION_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(29, 39)
  .map(({ key }) => key);
const ESTIMATE_DESIGN_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(39, 53)
  .map(({ key }) => key);
const ESTIMATE_PLAN_REVIEW_EXPECTED_ROUTES = [
  ...EXPECTED_HUMAN_JWT_OPERATIONS.slice(53, 65).map(({ key }) => key),
  "POST /estimate-plan-change-requests/:requestId/replacement-upload"
] as const;
const LEAD_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(65, 71)
  .map(({ key }) => key);
const ESTIMATE_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(71, 84)
  .map(({ key }) => key);
const ADMIN_USER_EXPECTED_ROUTES = [
  ...EXPECTED_HUMAN_JWT_OPERATIONS.slice(85, 87).map(({ key }) => key),
  "GET /admin/users/:userId/responsibilities",
  "DELETE /admin/users/:userId"
];
const ACCESS_REQUEST_EXPECTED_ROUTES = EXPECTED_HUMAN_JWT_OPERATIONS
  .slice(87, 93)
  .map(({ key }) => key);

function mountedHumanRouters(includeExtractionWorker = false): MountedRouter[] {
  const app = createApp({
    auth: {
      jwtSecret: "route-registry-test-secret-with-enough-entropy",
      jwtExpiresInSeconds: 900
    },
    ...(includeExtractionWorker
      ? { ocrWorkerToken: "route-registry-worker-token" }
      : {})
  });
  const stack = (app as unknown as { router: { stack: RouterLayer[] } }).router.stack;
  return stack.flatMap((outer) => {
    const routes = ((typeof outer.handle === "object" || typeof outer.handle === "function")
      ? outer.handle.stack ?? []
      : []).flatMap((layer) => {
      if (!layer.route) return [];
      const method = Object.keys(layer.route.methods)[0]?.toUpperCase();
      if (!method) return [];
      return [{
        key: `${method} ${layer.route.path}`,
        authenticationIndices: layer.route.stack.flatMap(({ handle }, index) =>
          isAuthenticationHandler(handle) ? [index] : []
        ),
        operationMarkers: layer.route.stack.flatMap(({ handle }, index) =>
          isHumanOperationHandler(handle)
            ? [{ index, key: operationKeyForHandler(handle) }]
            : []
        )
      }];
    });
    return routes.length === 0 ? [] : [{ routes }];
  });
}

function assertTaskSixRouteMounts(routers: MountedRouter[]): void {
  const allRoutes = routers.flatMap(({ routes }) => routes);
  const expectedKeys = TASK_SIX_EXPECTED_ROUTE_GROUPS.flat();

  expect(allRoutes.filter(({ key }) => expectedKeys.includes(key as never))).toHaveLength(23);
  for (const expectedKey of expectedKeys) {
    expect(
      allRoutes.filter(({ key }) => key === expectedKey),
      `${expectedKey} mounted route count`
    ).toHaveLength(1);
  }

  const matchedRouterIndices: number[] = [];
  for (const expectedGroup of TASK_SIX_EXPECTED_ROUTE_GROUPS) {
    const matches = routers.flatMap((router, index) =>
      router.routes.some(({ key }) => expectedGroup.includes(key as never))
        ? [{ index, router }]
        : []
    );
    expect(matches, `${expectedGroup[0]} router group`).toHaveLength(1);
    const match = matches[0]!;
    matchedRouterIndices.push(match.index);
    expect(
      match.router.routes.map(({ key }) => key).sort(),
      `${expectedGroup[0]} exact route multiset`
    ).toEqual([...expectedGroup].sort());

    for (const route of match.router.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  }
  expect(new Set(matchedRouterIndices).size).toBe(TASK_SIX_EXPECTED_ROUTE_GROUPS.length);
}

function validTaskSixRouterFixture(): MountedRouter[] {
  return TASK_SIX_EXPECTED_ROUTE_GROUPS.map((expectedGroup) => ({
    routes: expectedGroup.map((key) => ({
      key,
      authenticationIndices: [0],
      operationMarkers: [{ index: 1, key }]
    }))
  }));
}

describe("human JWT operation registry", () => {
  it.each(slices)("%s", (_name, start, end, expected) => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => expected.some((row) => row.key === key))).toEqual(expected);
  });

  it("matches the normative operation rows", () => {
    expect(Object.values(HUMAN_JWT_OPERATIONS).sort((a, b) => a.key.localeCompare(b.key))).toEqual([...EXPECTED_ALL_HUMAN_JWT_OPERATIONS].sort((a, b) => a.key.localeCompare(b.key)));
    expect(Object.keys(HUMAN_JWT_OPERATIONS)).toHaveLength(EXPECTED_ALL_HUMAN_JWT_OPERATIONS.length);
  });

  it("mounts rows 2 through 23 as exact router groups with one ordered marker pair", () => {
    assertTaskSixRouteMounts(mountedHumanRouters());
  });

  it("classifies rows 24 through 29 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => DESIGN_VERSION_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...DESIGN_VERSION_EXPECTED_ROUTES].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("classifies rows 30 through 39 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => DESIGN_SECTION_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...DESIGN_SECTION_EXPECTED_ROUTES].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("classifies Estimate Design rows 40 through 53 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => ESTIMATE_DESIGN_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...ESTIMATE_DESIGN_EXPECTED_ROUTES, "DELETE /estimate-design-uploads/:uploadId", "PATCH /estimate-design-uploads/:uploadId/layout-type", "POST /estimates/:estimateId/design-renders/start", ...ORIGINAL_RENDER_OPERATIONS.map(operation => operation.key)].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("classifies Estimate Plan Review rows 54 through 65 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => ESTIMATE_PLAN_REVIEW_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...ESTIMATE_PLAN_REVIEW_EXPECTED_ROUTES].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("classifies Lead operations rows 66 through 71 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => LEAD_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual([...LEAD_EXPECTED_ROUTES].sort());
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(route.authenticationIndices[0]!);
    }
  });

  it("classifies Estimate operations rows 72 through 84 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => ESTIMATE_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual([...ESTIMATE_EXPECTED_ROUTES, ...EXPECTED_ESTIMATE_REVISION_OPERATIONS.map(({ key }) => key), ...EXPECTED_SALES_REVISION_REQUEST_OPERATIONS.map(({ key }) => key), ...EXPECTED_PRIVATE_DESIGNER_DRAFT_OPERATIONS.map(({ key }) => key), "POST /leads/:leadId/estimate/tier-comparison", "POST /leads/:leadId/estimate/tier-comparison/pdf", "POST /leads/:leadId/estimate/in-house-preview", "GET /estimates/:estimateId/revisions", "GET /estimates/:estimateId/revisions/:revisionId", "GET /estimates/:estimateId/revisions/:revisionId/pdf", "PUT /estimates/:estimateId/proposal-scope", "GET /estimates/:estimateId/draft-eligibility"].sort());
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(route.authenticationIndices[0]!);
    }
  });

  it("authorizes estimate reviews, proposal scope, briefs and generation once per operation", () => {
    const routes = mountedHumanRouters().flatMap(router => router.routes);
    for (const expected of EXPECTED_ESTIMATE_WORKFLOW_OPERATIONS) {
      const matching = routes.filter(route => route.key === expected.key);
      expect(matching, expected.key).toHaveLength(1);
      expect(HUMAN_JWT_OPERATION_LIST.find(row => row.key === expected.key)).toEqual(expected);
      const { authenticationIndices, operationMarkers } = matching[0]!;
      expect(authenticationIndices, expected.key).toHaveLength(1);
      expect(operationMarkers, expected.key).toHaveLength(1);
      expect(operationMarkers[0]!.key).toBe(expected.key);
      expect(operationMarkers[0]!.index).toBeGreaterThan(authenticationIndices[0]!);
    }
  });

  it("mounts both estimate revision review operations after authentication", () => {
    const allRoutes = mountedHumanRouters().flatMap(({ routes }) => routes);
    for (const operation of EXPECTED_ESTIMATE_REVISION_OPERATIONS) {
      expect(HUMAN_JWT_OPERATIONS[operation.key]).toEqual(operation);
      const routes = allRoutes.filter(({ key }) => key === operation.key);
      expect(routes).toHaveLength(1);
      expect(routes[0]!.authenticationIndices).toHaveLength(1);
      expect(routes[0]!.operationMarkers).toHaveLength(1);
      expect(routes[0]!.operationMarkers[0]!.key).toBe(operation.key);
      expect(routes[0]!.operationMarkers[0]!.index).toBeGreaterThan(routes[0]!.authenticationIndices[0]!);
    }
  });

  it("mounts private Designer draft operations after authentication with no Super Admin override", () => {
    const allRoutes = mountedHumanRouters().flatMap(({ routes }) => routes);
    for (const operation of EXPECTED_PRIVATE_DESIGNER_DRAFT_OPERATIONS) {
      expect(HUMAN_JWT_OPERATIONS[operation.key]).toEqual(operation);
      const routes = allRoutes.filter(({ key }) => key === operation.key);
      expect(routes).toHaveLength(1);
      const [route] = routes;
      expect(route!.authenticationIndices).toHaveLength(1);
      expect(route!.operationMarkers).toEqual([{ index: route!.authenticationIndices[0]! + 1, key: operation.key }]);
    }
  });

  it("classifies Access Request rows 88 through 93 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => ACCESS_REQUEST_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...ACCESS_REQUEST_EXPECTED_ROUTES].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("classifies Admin User rows 86 through 87 with one ordered marker pair", () => {
    const routers = mountedHumanRouters();
    const matches = routers.filter((router) =>
      router.routes.some(({ key }) => ADMIN_USER_EXPECTED_ROUTES.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...ADMIN_USER_EXPECTED_ROUTES].sort()
    );
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it("mounts Admin project and Sales assignment operations in one authenticated router", () => {
    const expected = [...EXPECTED_PROMPT_2_HUMAN_JWT_OPERATIONS.map(({ key }) => key), "PUT /admin/projects/:projectId/sales-owner"];
    const matches = mountedHumanRouters().filter((router) =>
      router.routes.some(({ key }) => expected.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual([...expected].sort());
    for (const route of matches[0]!.routes) {
      expect(route.authenticationIndices).toHaveLength(1);
      expect(route.operationMarkers).toEqual([{ index: 1, key: route.key }]);
    }
  });

  it("appends exactly four identity-provisioning operations with the approved scope and access metadata", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_STAFF_INVITATION_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_STAFF_INVITATION_OPERATIONS);
    expect(
      HUMAN_JWT_OPERATION_LIST.filter(
        ({ availability }) => availability === "identity_provisioning"
      )
    ).toEqual(EXPECTED_STAFF_INVITATION_OPERATIONS);
  });

  it("composes exactly six estimate-client-response operations after the staff-invitation layer", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_ESTIMATE_CLIENT_RESPONSE_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_ESTIMATE_CLIENT_RESPONSE_OPERATIONS);
    expect(
      HUMAN_JWT_OPERATION_LIST.filter(
        ({ availability }) => availability === "estimate_client_response"
      )
    ).toEqual(EXPECTED_ESTIMATE_CLIENT_RESPONSE_OPERATIONS);
    for (const operation of EXPECTED_ESTIMATE_CLIENT_RESPONSE_OPERATIONS) {
      expect(operation.scope).toEqual({
        kind: "non_project",
        namespace: "estimate_client_response"
      });
      expect(operation.availability).toBe("estimate_client_response");
    }
  });

  it("registers project-workflow operations with explicit scope and access metadata", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_PROJECT_WORKFLOW_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_PROJECT_WORKFLOW_OPERATIONS);
    expect(
      HUMAN_JWT_OPERATION_LIST.filter(
        ({ availability, key, permission }) => availability === "project_workflow" && !EXPECTED_PMC_PAYMENT_OPERATIONS.some(row => row.key === key) && !permission.startsWith("vendor.payments.") && !permission.startsWith("pmc.") && !EXPECTED_PROCUREMENT_LIFECYCLE_OPERATIONS.some(row => row.key === key) && !permission.startsWith("pm.") && !EXPECTED_ESTIMATE_COLLABORATION_OPERATIONS.some(row => row.key === key) && !EXPECTED_VENDOR_EXECUTION_OPERATIONS.some((row) => row.key === key) && !permission.startsWith("procurement.items.") && !permission.startsWith("procurement.vendors.") && !permission.startsWith("procurement.vendor_suggestions.") && !EXPECTED_PROJECT_PROCUREMENT_FULFILLMENT_OPERATIONS.some((row) => row.key === key) && !EXPECTED_PROCUREMENT_BASKET_OPERATIONS.some((row) => row.key === key)
      )
    ).toEqual(EXPECTED_PROJECT_WORKFLOW_OPERATIONS);
  });

  it("classifies and mounts project item and saved vendor operations with personal access", () => {
    const expectedKeys = EXPECTED_PROJECT_PROCUREMENT_OPERATIONS.map(({ key }) => key);
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ permission }) => (permission.startsWith("procurement.items.") || permission.startsWith("procurement.vendors.") || permission.startsWith("procurement.vendor_suggestions.")))).toEqual(EXPECTED_PROJECT_PROCUREMENT_OPERATIONS);
    const matches = mountedHumanRouters().filter((router) => router.routes.some(({ key }) => expectedKeys.includes(key as never)));
    expect(matches).toHaveLength(2);
    expect(matches.flatMap((router) => router.routes.map(({ key }) => key)).sort()).toEqual([...expectedKeys].sort());
  });

  it("registers and mounts the exact purchase-order, vendor work, Client review and completion operations", () => {
    const expected = EXPECTED_PROJECT_PROCUREMENT_FULFILLMENT_OPERATIONS;
    const expectedKeys = expected.map(({ key }) => key);
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => expectedKeys.some((value) => value === key))).toEqual(expected);
    const mounted = mountedHumanRouters().flatMap(({ routes }) => routes).filter(({ key }) => expectedKeys.some((value) => value === key));
    expect(mounted.map(({ key }) => key).sort()).toEqual([...expectedKeys].sort());
    for (const route of mounted) {
      expect(route.authenticationIndices).toHaveLength(1);
      expect(route.operationMarkers).toEqual([{ index: route.authenticationIndices[0]! + 1, key: route.key }]);
    }
  });

  it("mounts project-workflow operations across authenticated workflow routers", () => {
    const expectedKeys = [...EXPECTED_PROJECT_WORKFLOW_OPERATIONS.map(({ key }) => key), "POST /projects/:projectId/design-plan/reconcile-scope"];
    const matches = mountedHumanRouters().filter((router) =>
      router.routes.some(({ key }) => expectedKeys.includes(key as never))
    );
    expect(matches).toHaveLength(8);
    expect(matches.flatMap(({ routes }) => routes.map(({ key }) => key)).sort()).toEqual(
      [...expectedKeys].sort()
    );
    for (const route of matches.flatMap(({ routes }) => routes)) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toEqual([
        { index: 1, key: route.key }
      ]);
    }
  });

  it("appends and mounts five project-finance operations in one authenticated router", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_PROJECT_FINANCE_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_PROJECT_FINANCE_OPERATIONS);
    expect(HUMAN_JWT_OPERATION_LIST.filter(
      ({ availability, key }) => availability === "project_finance" && !EXPECTED_PROCUREMENT_BASKET_OPERATIONS.some((row) => row.key === key)
    )).toEqual(EXPECTED_PROJECT_FINANCE_OPERATIONS);
    const expectedKeys = EXPECTED_PROJECT_FINANCE_OPERATIONS.map(({ key }) => key);
    const matches = mountedHumanRouters().filter((router) =>
      router.routes.some(({ key }) => expectedKeys.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...expectedKeys].sort()
    );
  });

  it("appends AI Estimator Knowledge, Vendor KPI and induction operations with one closed namespace", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS);
    expect(EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS).toHaveLength(115);
    expect(HUMAN_JWT_OPERATION_LIST.filter(
      ({ availability, key }) => availability === "ai_estimator_knowledge" && !EXPECTED_VENDOR_BASKET_PROPOSAL_OPERATIONS.some(row => row.key === key)
    )).toEqual([...EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS, ...EXPECTED_VENDOR_OPERATIONS]);
    for (const operation of EXPECTED_AI_ESTIMATOR_KNOWLEDGE_OPERATIONS) {
      expect(operation.scope).toEqual({
        kind: "non_project",
        namespace: "ai_estimator_knowledge"
      });
      expect(operation.availability).toBe("ai_estimator_knowledge");
    }
    for (const key of [
      "GET /admin/ai-estimator-knowledge/baskets/:basketId/deletion-impact"
    ]) {
      expect(HUMAN_JWT_OPERATIONS[key as keyof typeof HUMAN_JWT_OPERATIONS]).toMatchObject({
        permission: "ai_estimator_knowledge.configuration.lifecycle",
        scope: { kind: "non_project", namespace: "ai_estimator_knowledge" },
        operationClass: "admin",
        superAdminBehavior: "admin_override"
      });
    }
  });

  it("registers exactly three self-scoped profile photo operations", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_PROFILE_PHOTO_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_PROFILE_PHOTO_OPERATIONS);
  });

  it("appends exactly three Super Admin dashboard reads", () => {
    expect(HUMAN_JWT_OPERATION_LIST.filter(({ key }) => EXPECTED_SUPER_ADMIN_DASHBOARD_OPERATIONS.some((row) => row.key === key))).toEqual(EXPECTED_SUPER_ADMIN_DASHBOARD_OPERATIONS);
  });

  it("mounts four protected invitation operations and two explicit public non-human routes in one router", () => {
    const matches = mountedHumanRouters().filter((router) =>
      router.routes.some(({ key }) => STAFF_INVITATION_PROTECTED_KEYS.includes(key as never))
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.routes.map(({ key }) => key).sort()).toEqual(
      [...STAFF_INVITATION_PROTECTED_KEYS, ...STAFF_INVITATION_PUBLIC_KEYS].sort()
    );
    for (const route of matches[0]!.routes) {
      if (STAFF_INVITATION_PUBLIC_KEYS.includes(route.key as never)) {
        expect(route.authenticationIndices, `${route.key} authentication markers`).toEqual([]);
        expect(route.operationMarkers, `${route.key} operation markers`).toEqual([]);
        continue;
      }
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toEqual([
        { index: 1, key: route.key }
      ]);
    }
  });

  it("mounts the exact operation manifest with one ordered marker pair each", () => {
    const expectedKeys = EXPECTED_ALL_HUMAN_JWT_OPERATIONS.map(
      ({ key }) => key
    ).sort();
    const mountedRoutes = mountedHumanRouters()
      .flatMap(({ routes }) => routes)
      .filter(({ operationMarkers }) => operationMarkers.length > 0);
    const mountedOperations = mountedRoutes.map(({ key }) => key);

    expect([...mountedOperations].sort()).toEqual(expectedKeys);
    expect(expectedKeys).toHaveLength(EXPECTED_ALL_HUMAN_JWT_OPERATIONS.length);
    expect(new Set(expectedKeys).size).toBe(expectedKeys.length);
    expect(mountedOperations).toContain(
      "POST /execution/worker-assignments/override"
    );
    for (const route of mountedRoutes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toHaveLength(1);
      expect(route.operationMarkers, `${route.key} operation markers`).toHaveLength(1);
      expect(route.operationMarkers[0]?.key, `${route.key} operation key`).toBe(route.key);
      expect(route.operationMarkers[0]!.index, `${route.key} middleware order`).toBeGreaterThan(
        route.authenticationIndices[0]!
      );
    }
  });

  it.each([
    ["a duplicate route", (routers: MountedRouter[]) => {
      routers[0]!.routes.push(structuredClone(routers[0]!.routes[0]!));
    }],
    ["an extra unclassified route", (routers: MountedRouter[]) => {
      routers[0]!.routes.push({
        key: "GET /projects/unclassified",
        authenticationIndices: [0],
        operationMarkers: [{ index: 1, key: "GET /projects/unclassified" }]
      });
    }],
    ["duplicate authentication markers", (routers: MountedRouter[]) => {
      routers[0]!.routes[0]!.authenticationIndices.push(2);
    }],
    ["duplicate operation markers", (routers: MountedRouter[]) => {
      routers[0]!.routes[0]!.operationMarkers.push({
        index: 2,
        key: routers[0]!.routes[0]!.key
      });
    }],
    ["a mismatched operation key", (routers: MountedRouter[]) => {
      routers[0]!.routes[0]!.operationMarkers[0]!.key = "GET /projects/:projectId";
    }],
    ["operation middleware before authentication", (routers: MountedRouter[]) => {
      routers[0]!.routes[0]!.authenticationIndices[0] = 2;
    }]
  ] as const)("rejects %s in the Task 6 mount assertion", (_label, mutate) => {
    const routers = validTaskSixRouterFixture();
    mutate(routers);

    expect(() => assertTaskSixRouteMounts(routers)).toThrow();
  });

  it("has unique operation keys and exactly 299 routed permissions", () => {
    expect(new Set(HUMAN_JWT_OPERATION_LIST.map(({ key }) => key)).size).toBe(HUMAN_JWT_OPERATION_LIST.length);
    expect(new Set(HUMAN_JWT_OPERATION_LIST.map(({ permission }) => permission)).size).toBe(299);
    expect(HUMAN_JWT_OPERATION_LIST.every(({ permission }) =>
      (PERMISSION_CODES as readonly string[]).includes(permission)
    )).toBe(true);
  });

  it("keeps public auth, health, and extraction-worker routes outside the human registry", () => {
    const nonHumanKeys = [
      "GET /health",
      "POST /auth/login",
      "POST /auth/client-signup",
      ...STAFF_INVITATION_PUBLIC_KEYS,
      "POST /internal/extraction-jobs/:jobId/complete"
    ];
    for (const key of nonHumanKeys) {
      expect(HUMAN_JWT_OPERATIONS).not.toHaveProperty(key);
    }

    const mountedRoutes = mountedHumanRouters(true).flatMap(({ routes }) => routes);
    const publicRoutes = mountedRoutes.filter(
      ({ key }) =>
        key === "GET /health" ||
        key === "POST /auth/login" ||
        key === "POST /auth/client-signup" ||
        STAFF_INVITATION_PUBLIC_KEYS.includes(key as never) ||
        key.startsWith("POST /internal/extraction-jobs") ||
        key.startsWith("GET /internal/extraction-jobs")
    );
    expect(publicRoutes.length).toBeGreaterThanOrEqual(8);
    for (const key of STAFF_INVITATION_PUBLIC_KEYS) {
      expect(publicRoutes.filter((route) => route.key === key), `${key} mount count`).toHaveLength(1);
    }
    for (const route of publicRoutes) {
      expect(route.authenticationIndices, `${route.key} authentication markers`).toEqual([]);
      expect(route.operationMarkers, `${route.key} operation markers`).toEqual([]);
    }
  });

  it("classifies project and estimation scopes without wildcard inference", () => {
    for (const operation of HUMAN_JWT_OPERATION_LIST) {
      if (operation.scope.kind === "project") {
        expect(["projects", "design", "finance"]).toContain(operation.scope.module);
      }
      if (operation.permission.startsWith("estimation.") && operation.scope.kind === "non_project") {
        expect(["estimation_ownership", "organization", "estimate_client_response", "ai_estimator_knowledge"]).toContain(
          operation.scope.namespace
        );
        expect(operation.scope).not.toHaveProperty("module");
      }
    }
  });

  it("uses the shared key parser and read-only operation marker", () => {
    const key = "GET /auth/me" as const;
    expect(splitHumanOperationKey(key)).toEqual({ method: "GET", path: "/auth/me" });
    const handler = requireOperation(key);
    expect(isHumanOperationHandler(handler)).toBe(true);
    expect(operationKeyForHandler(handler)).toBe(key);
  });

  it("does not inherit a human-operation marker through a wrapper prototype", () => {
    const markedHandler = requireOperation("GET /auth/me");
    const wrapper: RequestHandler = (_request, _response, next) => next();
    Object.setPrototypeOf(wrapper, markedHandler);

    expect(isHumanOperationHandler(wrapper)).toBe(false);
    expect(operationKeyForHandler(wrapper)).toBeUndefined();
  });

  it("marks authentication separately from human operations", () => {
    const authService = { authenticate: async () => ({}) } as AuthService;
    const handler = authenticate(authService);
    expect(isAuthenticationHandler(handler)).toBe(true);
    expect(isHumanOperationHandler(handler)).toBe(false);
  });

  it("does not inherit an authentication marker through a wrapper prototype", () => {
    const authService = { authenticate: async () => ({}) } as AuthService;
    const markedHandler = authenticate(authService);
    const wrapper: RequestHandler = (_request, _response, next) => next();
    Object.setPrototypeOf(wrapper, markedHandler);

    expect(isAuthenticationHandler(wrapper)).toBe(false);
  });

  it("rejects unregistered operation configuration", () => {
    expect(() => requireOperation("GET /health" as never)).toThrow(
      "Unregistered human operation: GET /health"
    );
  });

  it("denies non-Super-Admin knowledge mutations before validation", async () => {
    const app = express();
    let validationReached = false;
    app.post(
      "/knowledge-baskets",
      (incoming, _response, next) => {
        incoming.authenticatedUser = {
          id: "user-admin",
          name: "Admin",
          email: "admin@example.test",
          role: "admin"
        };
        next();
      },
      requireOperation("POST /admin/ai-estimator-knowledge/baskets"),
      (_incoming, _response, next) => {
        validationReached = true;
        next(new Error("validation should not run"));
      }
    );
    app.use(errorHandler);

    await request(app)
      .post("/knowledge-baskets")
      .send({ malformed: true })
      .expect(403, {
        error: {
          code: "FORBIDDEN",
          message: "You are not authorized to perform this action."
        }
      });
    expect(validationReached).toBe(false);
  });

  it("propagates registered operation context across await", async () => {
    const app = express();
    const authenticateDesigner: RequestHandler = (req, _res, next) => {
      req.authenticatedUser = {
        id: "designer-1", name: "Designer", email: "designer@example.com", role: "designer"
      };
      next();
    };
    app.get(
      "/context",
      authenticateDesigner,
      requireOperation("GET /auth/me"),
      async (_req, res) => {
        await Promise.resolve();
        res.json({ key: currentHumanOperation().key });
      }
    );
    app.use(errorHandler);
    await request(app).get("/context").expect(200, { key: "GET /auth/me" });
  });
});


it("keeps Design requirement review readable but denies Super Admin personal signoff", () => {
  expect(HUMAN_JWT_OPERATIONS["GET /projects/:projectId/design-requirements"])
    .toMatchObject({ permission: "projects.design_workflow.read", superAdminBehavior: "global_read", operationClass: "read" });
  expect(HUMAN_JWT_OPERATIONS["POST /projects/:projectId/design-requirements/actions"])
    .toMatchObject({ permission: "projects.design_requirements.act", superAdminBehavior: "deny_personal", operationClass: "personal" });
});
