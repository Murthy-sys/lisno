import { createProcurementMilestonePaymentRequestsRouter } from "./routes/procurement-milestone-payment-requests.js";
import { createVendorPaymentRequestsRouter } from "./routes/vendor-payment-requests.js";
import { createVendorPaymentChecksRouter } from "./routes/vendor-payment-checks.js";
import { createPmcClientPaymentsRouter } from "./routes/pmc-client-payments.js";
import { createMaterialVendorPricingService } from "./services/material-vendor-pricing.service.js";
import { createSalesDesignHandoffRouter } from "./routes/sales-design-handoff.js";
import { createSalesDesignHandoffService } from "./services/sales-design-handoff.service.js";
import { createMaterialSelectionsService } from "./services/material-selections.service.js";
import { createMaterialSelectionsRouter } from "./routes/material-selections.js";
import { createProcurementLifecycleRouter } from "./routes/procurement-lifecycle.js";
import { createProcurementLifecycleService } from "./services/procurement-lifecycle.service.js";
import { createProcurementPaymentsService } from "./services/procurement-payments.service.js";
import { createProcurementProgressService } from "./services/procurement-progress.service.js";
import { createMaterialVerificationService } from "./services/procurement-material-verification.service.js";
import { createProcurementInspectionFollowupService } from "./services/procurement-inspection-followup.service.js";
import { createProcurementInspectionsService } from "./services/procurement-inspections.service.js";
import { createProcurementHandoverService } from "./services/procurement-handover.service.js";
import { createProcurementFindingsService } from "./services/procurement-findings.service.js";
import { createProcurementReadinessService } from "./services/procurement-readiness.service.js";
import { createLifecycleEvidenceService } from "./services/procurement-lifecycle/evidence.js";
import { createLifecycleFindingBridge, createProcurementFindingEvidenceService } from "./services/procurement-lifecycle/findings-bridge.js";
import { createProcurementLifecycleScheduler } from "./services/procurement-lifecycle-scheduler.service.js";
import { createProcurementLifecycleNotificationsService } from "./services/procurement-lifecycle-notifications.service.js";
import { createPMEstimateReadService } from "./services/project-manager/estimates.js";
import { createPMVendorSuggestionCommandService } from "./services/project-manager/vendor-suggestion-commands.js";
import { createProcurementMainLineSuggestionService } from "./services/procurement-main-line-suggestions.service.js";
import { createProjectManagerEstimatesRouter } from "./routes/project-manager-estimates.js";
import { createProjectManagerWorkspace } from "./services/project-manager/workspace.js";
import { createPMEvidenceService } from "./services/project-manager/evidence.js";
import { createProjectManagerRequestsSupplyService } from "./services/project-manager/requests.js";
import { createProjectManagerClientService } from "./services/project-manager/client.js";
import { createProjectManagerVendorsService } from "./services/project-manager/vendors.js";
import { createProjectManagerQualityService } from "./services/project-manager/quality.js";
import { createProjectManagerRouter } from "./routes/project-manager.js";
import { createPMWorkflowRouter } from "./routes/project-manager-workflow.js";
import { createPMWorkflowService } from "./services/project-manager/workflow.js";
import { createWorkingCalendarService } from "./services/working-calendar.service.js";
import { createPMHandoverDocuments } from "./services/project-manager/handover.js";
import { createPMWorkflowQueryReader } from "./services/project-manager/workflow-query-read.js";
import { createProjectManagerRequestsRouter } from "./routes/project-manager-requests.js";
import { createProjectManagerClientRouter } from "./routes/project-manager-client.js";
import { createProjectManagerVendorsRouter } from "./routes/project-manager-vendors.js";
import { createVendorBasketRequestNotificationService } from "./services/vendor-basket-request-notifications.service.js";
import { createVendorBasketRequestNotificationsRouter } from "./routes/vendor-basket-request-notifications.js";
import { createProcurementVendorAccessRouter } from "./routes/procurement-vendor-access.js";
import { createVendorExecutionService, initializeIssuedExecution } from "./services/vendor-execution.service.js";
import { createVendorExecutionDeliveryService } from "./services/vendor-execution-delivery.service.js";
import type { ExecutionDigestMailer } from "./services/execution-digest-mailer.js";
import { createVendorWorkOnboardingService } from "./services/vendor-work-onboarding.service.js";
import type { VendorWorkMailer } from "./services/vendor-work-mailer.js";
import { requireExecutionProject } from "./services/vendor-execution-access.js";
import { createVendorExecutionRouter } from "./routes/vendor-execution.js";
import type { PurchaseOrderApproval } from "./services/project-purchase-order.service.js";
import type { ClientSession } from "mongoose";
import { createProjectChatAssistantService, type ProjectChatAssistantOptions } from "./services/project-chat-assistant.service.js";
import { createAskLisnoService } from "./services/ask-lisno.service.js";
import { createAskLisnoRouter } from "./routes/ask-lisno.js";
import type { AssistantProvider } from "./services/project-assistant-provider.js";
import { createPythonAssistantProvider } from "./services/project-assistant-python.js";
import { createProcurementVendorCertificateService } from "./services/procurement-vendor-certificate.service.js";
import { createProcurementVendorCertificateRouter } from "./routes/procurement-vendor-certificate.js";
import { createProjectVendorSuggestionRouter } from "./routes/project-vendor-suggestions.js";
import { createProjectVendorSuggestionService } from "./services/project-vendor-suggestions.service.js";
import { createProjectProcurementRouter } from "./routes/project-procurement.js";
import { createProjectProcurementService } from "./services/project-procurement.service.js";
import { createProjectPurchaseOrderRouter } from "./routes/project-purchase-orders.js";
import { createProjectPurchaseOrderService } from "./services/project-purchase-order.service.js";
import { createProjectPurchaseOrderPreparationRouter } from "./routes/project-purchase-order-preparation.js";
import { createProjectPurchaseOrderPreparationService } from "./services/project-purchase-order-preparation.service.js";
import { createProjectPurchaseOrderModeDecisionRouter } from "./routes/project-purchase-order-mode-decisions.js";
import { createProjectPurchaseOrderModeDecisionService } from "./services/project-purchase-order-mode.service.js";
import { createProjectPurchaseOrderRequestRouter } from "./routes/project-purchase-order-requests.js";
import { createProjectPurchaseOrderRequestService } from "./services/project-purchase-order-request.service.js";
import { createProcurementBasketTenderRouter } from "./routes/procurement-basket-tender.js";
import { createProcurementBasketService } from "./services/procurement-basket.service.js";
import { createProcurementBasketBaseRateService } from "./services/procurement-basket-base-rate.service.js";
import { createProcurementBasketBaseRateRouter } from "./routes/procurement-basket-base-rate.js";
import { createProcurementBasketEnquiryService } from "./services/procurement-basket-enquiry.service.js";
import { createProcurementBasketAwardService } from "./services/procurement-basket-award.service.js";
import { createProjectPurchaseOrderBasketIssueService } from "./services/project-purchase-order-basket-issue.service.js";
import type { ProcurementBasketBoqMailer } from "./services/procurement-basket-boq-mailer.js";
import { createProcurementProjectIdentityRouter } from "./routes/procurement-project-identity.js";
import { createProcurementProjectIdentityService } from "./services/procurement-project-identity.service.js";
import { createProjectPurchaseOrderInvoiceAssessmentRouter } from "./routes/project-purchase-order-invoice-assessment.js";
import { createProjectPurchaseOrderInvoiceAssessmentService } from "./services/project-purchase-order-invoice-assessment.service.js";
import { createProjectPurchaseOrderBasketMonitorRouter } from "./routes/project-purchase-order-basket-monitor.js";
import { createProjectPurchaseOrderBasketMonitorService } from "./services/project-purchase-order-basket-monitor.service.js";
import { createProjectCompletionRouter } from "./routes/project-completion.js";
import { createProjectCompletionService } from "./services/project-completion.service.js";
import { createSiteCompletionRouter } from "./routes/site-completion.js";
import { createSiteCompletionService } from "./services/site-completion.service.js";
import { createVendorWorkRouter } from "./routes/vendor-work.js";
import { createVendorWorkService, onPurchaseOrderApproved } from "./services/vendor-work.service.js";
import { createProcurementVendorBaselineService } from "./services/procurement-vendor-baseline.service.js";
import { createProcurementVendorBaselineRouter } from "./routes/procurement-vendor-baseline.js";
import { createProcurementVendorPhotoService } from "./services/procurement-vendor-photo.service.js";
import { createProcurementVendorPhotoRouter } from "./routes/procurement-vendor-photo.js";
import type { ChatMentionMailer } from "./services/chat-mention-mailer.js";
import { createNotificationService } from "./services/notifications.service.js";
import { createNotificationEventsHub } from "./services/notification-events.service.js";
import { createNotificationStreamService } from "./services/notification-stream.service.js";
import { createNotificationEmailDispatcher } from "./services/notification-email-dispatcher.js";
import { createNotificationsRouter } from "./routes/notifications.js";
import { createDesignRequirementsService } from "./services/design-requirements.service.js";
import { createDesignRequirementsRouter } from "./routes/design-requirements.js";
import { createMaterialSignoffRouter } from "./routes/material-signoff.js";
import { createMaterialSignoffService } from "./services/material-signoff.service.js";
import { createMaterialSignoffAttachments, validateMaterialSignoffUploads } from "./services/material-signoff-attachments.service.js";
import { fenceMaterialSignoffConfiguration } from "./services/material-signoff-order.service.js";
import { readMaterialSignoffSource } from "./services/material-signoff-source.service.js";
import { notifyMaterialSignoff } from "./services/material-signoff-notifications.service.js";
import { createDesignWorkflowStateService } from "./services/design-workflow-state.service.js";
import { createWorkflowEvidenceStorage } from "./services/workflow-evidence-storage.js";
import { createDesignWorkflowStateRouter } from "./routes/design-workflow-state.js";
import express, { type RequestHandler } from "express";
import type { ProjectChatRepository } from "./repositories/project-chat.js";
import { createMemoryProjectChatRepository } from "./repositories/project-chat-memory.js";
import { createProjectChatService } from "./services/project-chat.service.js";
import { createProjectChatEventsHub } from "./services/project-chat-events.service.js";
import { createProjectChatStreamService } from "./services/project-chat-stream.service.js";
import { createProjectChatTypingService } from "./services/project-chat-typing.service.js";
import { createProjectChatRouter } from "./routes/project-chat.js";
import { createDailyCriticalTasksRouter } from "./routes/daily-critical-tasks.js";
import { createDailyCriticalTasksService } from "./services/daily-critical-tasks.service.js";
import { createProjectChatAttachmentsRouter } from "./routes/project-chat-attachments.js";
import { createProjectChatAttachmentService } from "./services/project-chat-attachments.service.js";
import { createProjectChatAttachmentPolicy } from "./domain/project-chat-attachment-policy.js";
import type { ChatAttachmentPolicy } from "./contracts/project-chat.js";
import { hasManagedStorage } from "./storage/managed-storage.js";
import { createProjectChatEventsRouter } from "./routes/project-chat-events.js";
import mongoose from "mongoose";
import path from "node:path";

import {
  defaultExtractionRetryPolicy,
  type ExtractionRetryPolicy
} from "./domain/extraction-lifecycle.js";
import type { DevelopmentDemoAuthorization } from "./development/demo-account-authorization.js";
import { createAuthRateLimit } from "./middleware/auth-rate-limit.js";
import { createAccessRequestRateLimit } from "./middleware/access-request-rate-limit.js";
import {
  createPasswordResetRateLimit,
  type PasswordResetRateLimitOptions
} from "./middleware/password-reset-rate-limit.js";
import {
  createInvitationDeliveryRateLimit,
  createInvitationPublicRateLimit,
  type InvitationRateLimitOptions
} from "./middleware/invitation-rate-limit.js";
import { allowCors } from "./middleware/cors.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { createMemoryRepository } from "./repositories/memory.js";
import type { AppRepository } from "./repositories/types.js";
import { createAuditRouter } from "./routes/audit.js";
import { createAccessRequestsRouter } from "./routes/access-requests.js";
import { createAdminUsersRouter } from "./routes/admin-users.js";
import { createWorkflowTimelinesRouter } from "./routes/workflow-timelines.js";
import { createWorkflowTimelinesService } from "./services/workflow-timelines.service.js";
import { createProjectInitiationDefaultsRouter } from "./routes/project-initiation-defaults.js";
import { createProjectInitiationDefaultsService } from "./services/project-initiation-defaults.service.js";
import { createAdminProjectsRouter } from "./routes/admin-projects.js";
import { createSuperAdminDashboardRouter } from "./routes/super-admin-dashboard.js";
import { createMaterialConfigurationWorkbookService } from "./services/material-configuration-workbook.service.js";
import { createMaterialConfigurationAttachments } from "./services/material-configuration-attachments.service.js";
import { createAiEstimatorKnowledgeAdminRouter } from "./routes/ai-estimator-knowledge-admin.js";
import { createAiEstimatorKnowledgeContextRouter } from "./routes/ai-estimator-knowledge-context.js";
import { apiDocsRouter } from "./routes/api-docs.js";
import { createAuthRouter } from "./routes/auth.js";
import { createProfilePhotosRouter } from "./routes/profile-photos.js";
import { createProfilePhotoService } from "./services/profile-photo.service.js";
import { createPasswordResetsRouter } from "./routes/password-resets.js";
import { createEvaluationsRouter } from "./routes/evaluations.js";
import { createDesignVersionsRouter } from "./routes/design-versions.js";
import { createDesignSectionsRouter } from "./routes/design-sections.js";
import { createExtractionWorkerRouter } from "./routes/extraction-worker.js";
import { createEstimateDesignsRouter } from "./routes/estimate-designs.js";
import { createEstimatePlanReviewRouter } from "./routes/estimate-plan-review.js";
import { createEstimatePlanDocumentRouter } from "./routes/estimate-plan-documents.js";
import { createEstimatePlanDocumentService } from "./services/estimate-plan-document.service.js";
import { createEstimateClientResponsesRouter } from "./routes/estimate-client-responses.js";
import { createEstimatesRouter } from "./routes/estimates.js";
import { createEstimatorCatalogueRouter } from "./routes/estimator-catalogue.js";
import { createHealthRouter } from "./routes/health.js";
import { createKpisRouter } from "./routes/kpis.js";
import { createLeadsRouter } from "./routes/leads.js";
import { createLeadFloorPlanRouter } from "./routes/lead-floor-plan.js";
import { createLeadFloorPlanService } from "./services/lead-floor-plan.service.js";
import { createSalesPerformanceRouter } from "./routes/sales-performance.js";
import { createCaseSharesRouter } from "./routes/case-shares.js";
import { caseSuggestions, createCaseStudiesRouter } from "./routes/case-studies.js";
import { createSalesFeedbackRouter } from "./routes/sales-feedback.js";
import { createSalesBenchmarksRouter } from "./routes/sales-benchmarks.js";
import { createSalesBenchmarksService } from "./services/sales-benchmarks.service.js";
import { createOrganizationRouter } from "./routes/organization.js";
import { createProjectsRouter } from "./routes/projects.js";
import { createProjectWorkflowRouter } from "./routes/project-workflow.js";
import { createSignoffAgreementRouter } from "./routes/signoff-agreement.js";
import { createSignoffPaymentsRouter } from "./routes/signoff-payments.js";
import { createDesignerAssignmentRouter } from "./routes/designer-assignment.js";
import { createEstimateClaudeRouter } from "./routes/estimate-claude.js";
import { createClaudeJobs } from "./services/estimate-claude-jobs.js";
import { createEstimateBriefRouter } from "./routes/estimate-brief.js";
import { createEstimateItemReviewRouter } from "./routes/estimate-item-reviews.js";
import { createEstimateCustomCostingRouter } from "./routes/estimate-custom-costing.js";
import { createEstimateCustomCostingService } from "./services/estimate-custom-costing.service.js";
import { createProjectFinanceRouter } from "./routes/project-finance.js";
import { createProcurementRouter } from "./routes/procurement.js";
import { createProcurementDashboardRouter } from "./routes/procurement-dashboard.js";
import { createProcurementDashboardService } from "./services/procurement-dashboard.service.js";
import { createVendorKpiRouter } from "./routes/vendor-kpi.js";
import { createVendorKpiService } from "./services/vendor-kpi.service.js";
import type { VendorKpiMailer } from "./services/vendor-kpi-mailer.js";
import { createVendorInductionRouter } from "./routes/vendor-induction.js";
import { createVendorInductionService } from "./services/vendor-induction.service.js";
import type { VendorInductionMailer } from "./services/vendor-induction-mailer.js";
import { vendorActivation } from "./services/vendor-readiness.service.js";
import { createTasksRouter } from "./routes/tasks.js";
import { createUserInvitationsRouter } from "./routes/user-invitations.js";
import { createAuditService } from "./services/audit.service.js";
import { createAiEstimatorKnowledgeContextService } from "./services/ai-estimator-knowledge-context.service.js";
import { createAiEstimatorKnowledgeItemService } from "./services/ai-estimator-knowledge-item.service.js";
import { createAiEstimatorKnowledgeQualityControlOptionService } from "./services/ai-estimator-knowledge-quality-control-option.service.js";
import { createAiEstimatorKnowledgeSpecificationItemNameService } from "./services/ai-estimator-knowledge-specification-item-name.service.js";
import { createAiEstimatorKnowledgeReferenceService } from "./services/ai-estimator-knowledge-reference.service.js";
import { createVendorBasketRequestService } from "./services/vendor-basket-request.service.js";
import { createVendorBasketRequestRouter } from "./routes/vendor-basket-requests.js";
import { createVendorBasketProposalRouter } from "./routes/vendor-basket-proposals.js";
import { createVendorBasketProposalService } from "./services/vendor-basket-proposal.service.js";
import { createAccessRequestService } from "./services/access-request.service.js";
import { createAdminProjectService } from "./services/admin-project.service.js";
import { createDashboardHeadlineHistoryScheduler } from "./services/dashboard-history-scheduler.js";
import { createSuperAdminDashboardService } from "./services/super-admin-dashboard.service.js";
import { createUserAdministrationService } from "./services/user-administration.service.js";
import {
  createAuthService,
  type AuthConfig
} from "./services/auth.service.js";
import { createEvaluationService } from "./services/evaluation.service.js";
import { createDesignVersionService } from "./services/design-version.service.js";
import { createDesignSectionService } from "./services/design-section.service.js";
import { createExtractionWorkerService } from "./services/extraction-worker.service.js";
import { createEstimateDesignService } from "./services/estimate-design.service.js";
import { createEstimatePlanReviewService } from "./services/estimate-plan-review.service.js";
import { createEstimateClientReviewStorage } from "./services/estimate-client-review-storage.js";
import { createEstimateRevisionsService } from "./services/estimate-revisions.service.js";
import { createEstimateClientReviewService } from "./services/estimate-client-review.service.js";
import { createEstimateDecisionService } from "./services/estimate-decision.service.js";
import { createEstimateDeliveryService } from "./services/estimate-delivery.service.js";
import type { EstimateMailer } from "./services/estimate-mailer.js";
import type { DesignPlanMailer } from "./services/design-plan-mailer.js";
import { createEstimatePublicationService } from "./services/estimate-publication.service.js";
import { createHierarchyService } from "./services/hierarchy.service.js";
import { createKpiService } from "./services/kpi.service.js";
import { createLeadService } from "./services/lead.service.js";
import { createLeadHealthService } from "./services/lead-health.service.js";
import { createProjectActivityService } from "./services/project-activity.service.js";
import { createProjectService } from "./services/project.service.js";
import { createProjectStatusService } from "./services/project-status.service.js";
import { createProjectStatusRouter } from "./routes/project-status.js";
import { createProjectWorkflowService } from "./services/project-workflow.service.js";
import { createDesignerAssignmentService } from "./services/designer-assignment.service.js";
import { createKeyCollectionRemindersService } from "./services/key-collection-reminders.service.js";
import { createKeyCollectionRemindersRouter } from "./routes/key-collection-reminders.js";
import { createKeyCollectionReminderScheduler } from "./services/key-collection-reminder-scheduler.js";
import {
  createProjectFinanceService,
  ensurePendingProjectFinanceBucket,
  openProjectFinanceBucket
} from "./services/project-finance.service.js";
import { createProcurementService } from "./services/procurement.service.js";
import {
  createEstimatePdfService,
  type EstimatePdfService
} from "./services/estimate-pdf.service.js";
import { createTaskService } from "./services/task.service.js";
import type { InvitationMailer } from "./services/invitation-mailer.js";
import type { PasswordResetMailer } from "./services/password-reset-mailer.js";
import {
  createPasswordResetService,
  type PasswordResetAsyncFailure
} from "./services/password-reset.service.js";
import { createUserInvitationService } from "./services/user-invitation.service.js";
import { createProjectClientInvitationService } from "./services/project-client-invitation.service.js";
import { createProjectClientInvitationsRouter } from "./routes/project-client-invitations.js";
import { createEstimateTiersRouter } from "./routes/estimate-tiers.js";
import { createQuotationRouter } from "./routes/quotation.js";
import { createDesignTeamRouter } from "./routes/design-team.js";
import { createEstimateRequirementsRouter } from "./routes/estimate-requirements.js";
import { createEstimateCollaborationRouter } from "./routes/estimate-collaboration.js";
import { createClientQuotationProjectionService } from "./services/client-quotation-projection.service.js";
import { createClientQuotationRenditionService } from "./services/client-quotation-rendition.service.js";
import { systemClock, type Clock } from "./services/workflow.js";
import { createLocalStorage } from "./storage/local-storage.js";
import type { FileStorage } from "./storage/storage.js";

export interface AppDependencies {
  estimateClaude?: { apiKey?: string; model?: string };
  signoffAgreementTemplatePath?: string;
  signoffPaymentMethods?: Parameters<typeof createSignoffPaymentsRouter>[4];
  chatRepository?: ProjectChatRepository;
  chatMentionMailer?: ChatMentionMailer;
  chatAttachmentPolicy?: ChatAttachmentPolicy;
  chatEvents?: { watchChanges?: boolean; pollIntervalMs?: number; heartbeatMs?: number };
  projectChatAssistant?: {
    enabled: boolean;
    askLisnoEnabled?: boolean;
    provider?: AssistantProvider;
    tokensPerDay?: number;
    readSources?: ProjectChatAssistantOptions["readSources"];
  };
  repository?: AppRepository;
  auth: AuthConfig;
  clock?: Clock;
  storage?: FileStorage;
  maxUploadBytes?: number;
  ocrLeaseSeconds?: number;
  ocrRetryPolicy?: ExtractionRetryPolicy;
  ocrConfidenceFloor?: number;
  ocrWorkerToken?: string;
  enableEstimateDesignJobs?: boolean;
  corsOrigins?: readonly string[];
  authRateLimit?: { windowMs?: number; maxAttempts?: number; maxEntries?: number };
  accessRequestRateLimit?: {
    windowMs?: number;
    maxAttempts?: number;
    maxEntries?: number;
  };
  invitationMailer?: InvitationMailer;
  vendorKpiMailer?: VendorKpiMailer;
  vendorInductionMailer?: VendorInductionMailer;
  procurementBasketBoqMailer?: ProcurementBasketBoqMailer;
  vendorPortalUrl?: string;
  vendorWorkMailer?: VendorWorkMailer;
  executionDigestMailer?: ExecutionDigestMailer;
  enableVendorAccessDelivery?: boolean;
  enableExecutionReminders?: boolean;
  enableKeyCollectionReminders?: boolean;
  allowDemoAccountExternalEmail?: boolean;
  invitationPublicRateLimit?: InvitationRateLimitOptions;
  invitationDeliveryRateLimit?: InvitationRateLimitOptions;
  passwordResetMailer?: PasswordResetMailer;
  passwordResetRateLimit?: PasswordResetRateLimitOptions;
  passwordResetDispatch?: (operation: () => Promise<void>) => void;
  passwordResetAsyncFailureReporter?: (
    failure: PasswordResetAsyncFailure
  ) => void;
  estimatePdfService?: EstimatePdfService;
  estimateMailer?: EstimateMailer;
  designPlanMailer?: DesignPlanMailer;
  clientPortalUrl?: string;
  developmentDemoAuthorization?: DevelopmentDemoAuthorization;
  apiDocsEnabled?: boolean;
  runtimeIdentity?: string;
  /** Internal compatibility override; normal deployments enable material configuration. */
  materialEngineEnabled?: boolean;
}

export function createApp(dependencies: AppDependencies) {
  const app = express();
  const materialEngineEnabled = dependencies.materialEngineEnabled ?? true;
  const assistantProvider = dependencies.projectChatAssistant?.provider ?? createPythonAssistantProvider();
  const repository = dependencies.repository ?? createMemoryRepository();
  const clock = dependencies.clock ?? systemClock;
  const storage =
    dependencies.storage ??
    createLocalStorage(path.resolve(process.cwd(), "uploads"));
  const maxUploadBytes = dependencies.maxUploadBytes ?? 25 * 1024 * 1024;
  const ocrRetryPolicy =
    dependencies.ocrRetryPolicy ?? defaultExtractionRetryPolicy;
  const auditService = createAuditService(repository);
  const aiEstimatorKnowledgeSpecificationItemNameService = createAiEstimatorKnowledgeSpecificationItemNameService();
  const aiEstimatorKnowledgeQualityControlOptionService =
    createAiEstimatorKnowledgeQualityControlOptionService({
      audit: auditService,
      now: clock
    });
  const aiEstimatorKnowledgeReferenceService =
    createAiEstimatorKnowledgeReferenceService({
      audit: auditService,
      now: clock,
      qualityControlOptionValidator:
        aiEstimatorKnowledgeQualityControlOptionService
    });
  const vendorBasketRequestNotifications = createVendorBasketRequestNotificationService({ now: clock });
  const vendorBasketRequestService = createVendorBasketRequestService({ audit: auditService, now: clock });
  const vendorBasketProposalService = createVendorBasketProposalService({ audit: auditService, now: clock });
  const aiEstimatorKnowledgeItemService = createAiEstimatorKnowledgeItemService({
    audit: auditService,
    now: clock
  });
  const aiEstimatorKnowledgeContextService =
    createAiEstimatorKnowledgeContextService({
      now: clock,
      qualityControlOptionResolver:
        aiEstimatorKnowledgeQualityControlOptionService
    });
  const authService = createAuthService(repository, dependencies.auth, {
    auditService,
    clock,
    developmentDemoAuthorization: dependencies.developmentDemoAuthorization
  });
  const profilePhotoService = createProfilePhotoService({
    repository,
    audit: auditService,
    storage,
    clock
  });
  const authRateLimit = createAuthRateLimit({
    windowMs: dependencies.authRateLimit?.windowMs ?? 15 * 60_000,
    maxAttempts: dependencies.authRateLimit?.maxAttempts ?? 20,
    maxEntries: dependencies.authRateLimit?.maxEntries,
    clock: () => clock().getTime()
  });
  const accessRequestRateLimit = createAccessRequestRateLimit({
    windowMs: dependencies.accessRequestRateLimit?.windowMs ?? 15 * 60_000,
    maxAttempts: dependencies.accessRequestRateLimit?.maxAttempts ?? 10,
    maxEntries: dependencies.accessRequestRateLimit?.maxEntries ?? 10_000,
    clock: () => clock().getTime()
  });
  const invitationPublicRateLimit = createInvitationPublicRateLimit({
    ...dependencies.invitationPublicRateLimit,
    clock:
      dependencies.invitationPublicRateLimit?.clock ??
      (() => clock().getTime())
  });
  const invitationDeliveryRateLimit = createInvitationDeliveryRateLimit({
    ...dependencies.invitationDeliveryRateLimit,
    clock:
      dependencies.invitationDeliveryRateLimit?.clock ??
      (() => clock().getTime())
  });
  const vendorKpiPublicRateLimit = createInvitationPublicRateLimit({ maxAttempts: 30, clock: () => clock().getTime() });
  const vendorKpiDeliveryRateLimit = createInvitationDeliveryRateLimit({ maxAttempts: 10, clock: () => clock().getTime() });
  const vendorBoqPublicRateLimit = createInvitationPublicRateLimit({ maxAttempts: 30, clock: () => clock().getTime() });
  const vendorBoqDeliveryRateLimit = createInvitationDeliveryRateLimit({ maxAttempts: 10, clock: () => clock().getTime() });
  const vendorInductionPublicRateLimit = createInvitationPublicRateLimit({ maxAttempts: 30, clock: () => clock().getTime() });
  const vendorInductionDeliveryRateLimit = createInvitationDeliveryRateLimit({ maxAttempts: 10, clock: () => clock().getTime() });
  const passwordResetRateLimit = createPasswordResetRateLimit({
    ...dependencies.passwordResetRateLimit,
    clock:
      dependencies.passwordResetRateLimit?.clock ??
      (() => clock().getTime())
  });
  const accessRequestService = createAccessRequestService(
    repository,
    auditService,
    clock
  );
  const userInvitationService = createUserInvitationService({
    repository,
    audit: auditService,
    mailer: dependencies.invitationMailer ?? { deliveryKind: "disabled" },
    allowDemoAccountExternalEmail: dependencies.allowDemoAccountExternalEmail,
    clock
  });
  const passwordResetService = createPasswordResetService({
    repository,
    audit: auditService,
    mailer: dependencies.passwordResetMailer ?? { deliveryKind: "disabled" },
    clock,
    ...(dependencies.passwordResetDispatch
      ? { dispatch: dependencies.passwordResetDispatch }
      : {}),
    ...(dependencies.passwordResetAsyncFailureReporter
      ? { reportAsyncFailure: dependencies.passwordResetAsyncFailureReporter }
      : {})
  });
  const projectClientInvitations = createProjectClientInvitationService({ repository, audit: auditService,
    mailer: dependencies.invitationMailer ?? { deliveryKind: "disabled" }, clock, auth: authService,
    allowDemoAccountExternalEmail: dependencies.allowDemoAccountExternalEmail });
  const projectInitiationDefaultsService = createProjectInitiationDefaultsService(repository, auditService, clock);
  const workflowTimelinesService = createWorkflowTimelinesService(repository, auditService, clock);
  const adminProjectService = createAdminProjectService(
    repository,
    auditService,
    clock,
    projectClientInvitations
  );
  const superAdminDashboardService = createSuperAdminDashboardService(
    repository,
    clock
  );
  const dashboardHistory = createDashboardHeadlineHistoryScheduler({
    repository, now: clock,
    onError: () => process.stderr.write("Dashboard history observation failed; history may contain a gap.\n")
  });
  const projectActivityService = createProjectActivityService(repository);
  const chatRepository = dependencies.chatRepository ?? createMemoryProjectChatRepository(repository);
  const projectStatusService = createProjectStatusService({ repository, chatRepository, clock });
  const userAdministrationService = createUserAdministrationService(
    repository, auditService, clock, projectStatusService.readUserResponsibilities
  );
  const attachmentPolicy = dependencies.chatAttachmentPolicy ?? createProjectChatAttachmentPolicy({ enabled: true });
  const notificationHub = createNotificationEventsHub({watchChanges: chatRepository.kind === "mongo" && dependencies.chatEvents?.watchChanges !== false});
  const dailyCriticalTasks = createDailyCriticalTasksService({chatRepository, clock, audit: auditService, onDue: id => notificationHub.wake(id)});
  const notifications = createNotificationService({repository: chatRepository, clock, onChange: id => notificationHub.wake(id)});
  const notificationStream = createNotificationStreamService({auth: authService, service: notifications, hub: notificationHub, dailyCriticalSignal: actor => dailyCriticalTasks.signal(actor)});
  const notificationEmail = createNotificationEmailDispatcher({repository: chatRepository, clock, mailer: dependencies.chatMentionMailer ?? {deliveryKind: "disabled"}, allowDemoAccountExternalEmail: dependencies.allowDemoAccountExternalEmail});
  const projectChatAssistant = createProjectChatAssistantService({chatRepository, audit: auditService, clock,
    enabled: (dependencies.projectChatAssistant?.enabled ?? true),
    provider: assistantProvider,
    tokensPerDay: dependencies.projectChatAssistant?.tokensPerDay,
    readSources: dependencies.projectChatAssistant?.readSources,
    onNotificationsCommitted: ids => { for (const id of ids) notificationHub.wake(id); notificationEmail.wake(); }
  });
  const projectChatService = createProjectChatService({ repository, audit: auditService, clock, chatRepository, attachmentPolicy, assistant: projectChatAssistant,
    onNotificationsCommitted: ids => { for (const id of ids) notificationHub.wake(id); notificationEmail.wake(); }
  });
  const askLisno = createAskLisnoService({chatRepository, clock,
    enabled: (dependencies.projectChatAssistant?.askLisnoEnabled ?? true),
    provider: assistantProvider,
    tokensPerDay: dependencies.projectChatAssistant?.tokensPerDay,
    readSources: dependencies.projectChatAssistant?.readSources
  });
  const projectChatTyping = createProjectChatTypingService({ chatRepository, clock });
  const chatAttachments = createProjectChatAttachmentService({
    repository, audit: auditService, clock, chatRepository, policy: attachmentPolicy,
    storage: hasManagedStorage(storage) ? storage.managed : undefined
  });
  const projectChatHub = createProjectChatEventsHub({
    watchChanges: chatRepository.kind === "mongo" && dependencies.chatEvents?.watchChanges !== false,
    pollIntervalMs: dependencies.chatEvents?.pollIntervalMs
  });
  const projectChatStream = createProjectChatStreamService({
    auth: authService, chat: projectChatService, typing: projectChatTyping, hub: projectChatHub,
    heartbeatMs: dependencies.chatEvents?.heartbeatMs
  });
  const projectService = createProjectService(repository, auditService, clock);
  const leadService = createLeadService(repository, auditService, clock, caseSuggestions);
  const leadHealth = createLeadHealthService({ repository, audit: auditService, clock });
  const estimatePdfService =
    dependencies.estimatePdfService ?? createEstimatePdfService();
  const taskService = createTaskService(repository, auditService, clock);
  const hierarchyService = createHierarchyService(repository, clock);
  const kpiService = createKpiService(repository, clock);
  const evaluationService = createEvaluationService(repository, auditService, clock);
  const designVersionService = createDesignVersionService(
    repository,
    auditService,
    storage,
    clock
  );
  const designSectionService = createDesignSectionService(
    repository,
    auditService,
    storage,
    clock
  );
  const clientPortalUrl = dependencies.clientPortalUrl ?? "http://localhost:5173/client";
  const estimateClientReviewStorage = createEstimateClientReviewStorage(storage);
  const designRequirementsService = createDesignRequirementsService({ repository, audit: auditService, clock });
  const designWorkflowStateService = createDesignWorkflowStateService(repository, auditService, clock);
  const projectFinanceService = createProjectFinanceService({
    now: clock,
    storage
  });
  const projectVendorSuggestionService = createProjectVendorSuggestionService({ audit: auditService, now: clock });
  const vendorKpiService = createVendorKpiService({ audit: auditService, mailer: dependencies.vendorKpiMailer ?? { deliveryKind: "disabled" }, now: clock });
  const vendorInductionService = createVendorInductionService({ audit: auditService, storage,
    mailer: dependencies.vendorInductionMailer ?? { deliveryKind: "disabled" }, activationForVendor: vendorActivation, now: clock });
  const projectProcurementService = createProjectProcurementService({ audit: auditService, now: clock });
  const executionDelivery = createVendorExecutionDeliveryService({ audit: auditService, auth: authService,
    mailer: dependencies.executionDigestMailer ?? { deliveryKind: "disabled" }, now: clock,
    enabled: dependencies.enableExecutionReminders ?? true, allowDemoAccountExternalEmail: dependencies.allowDemoAccountExternalEmail });
  const executionService = createVendorExecutionService({ audit: auditService, now: clock,
    readPolicy: executionDelivery.policyForProject, readDaily: executionDelivery.dailyForAssignment,
    readDeliveryHealth: async () => {
      const health = await executionDelivery.health();
      return { schedulerEnabled: health.enabled, accessDeliveryEnabled: vendorOnboarding.readiness().state === "ready",
        lastSchedulerSuccessAt: health.lastSuccessAt, lastSchedulerFailureCode: health.failureCode,
        pendingEmails: health.pending, failedEmails: health.failed };
    } });
  const pmDependencies = { audit: auditService, now: clock };
  const pmRequests = createProjectManagerRequestsSupplyService(pmDependencies);
  const pmClient = createProjectManagerClientService(pmDependencies);
  const pmVendors = createProjectManagerVendorsService({ ...pmDependencies, execution: executionService });
  const pmQuality = createProjectManagerQualityService(pmDependencies);
  const pmWorkspace = createProjectManagerWorkspace({ ...pmDependencies, panels: {
    procurement: pmRequests.procurement, selections: pmRequests.selections, supply: pmRequests.supply,
    vendors: pmVendors.vendors, client: pmClient.client, snagging: pmClient.snagging, quality: pmQuality.quality
  } });
  const pmEstimateReads = createPMEstimateReadService();
  const pmSuggestionCommands = createPMVendorSuggestionCommandService(pmDependencies);
  const procurementMainLineSuggestions = createProcurementMainLineSuggestionService();
  const pmEvidence = createPMEvidenceService(storage);
  const vendorOnboarding = createVendorWorkOnboardingService({ repository, audit: auditService, clock,
    deliveryEnabled: dependencies.enableVendorAccessDelivery ?? true,
    invitationMailer: dependencies.invitationMailer ?? { deliveryKind: "disabled" },
    workMailer: dependencies.vendorWorkMailer ?? { deliveryKind: "disabled" },
    authorizeProject: requireExecutionProject, allowDemoAccountExternalEmail: dependencies.allowDemoAccountExternalEmail });
  const issuedVendorWork = async (approval: PurchaseOrderApproval, session: ClientSession) => {
    await onPurchaseOrderApproved(approval, session);
    await initializeIssuedExecution(approval, session);
    await vendorOnboarding.recordIssued(approval, session);
  };
  const vendorWorkService = createVendorWorkService({ audit: auditService, storage, maxUploadBytes, now: clock,
    readExecutionPolicy: executionDelivery.policyForProject });
  const projectPurchaseOrderService = createProjectPurchaseOrderService({
    audit: auditService,
    onApproved: issuedVendorWork,
    onIssuedCommitted: () => vendorOnboarding.wake(),
    now: clock
  });
  const projectPurchaseOrderPreparationService = createProjectPurchaseOrderPreparationService();
  const projectPurchaseOrderModeDecisionService = createProjectPurchaseOrderModeDecisionService({ audit: auditService, now: clock });
  const projectPurchaseOrderRequestService = createProjectPurchaseOrderRequestService({
    audit: auditService,
    onApproved: issuedVendorWork,
    onIssuedCommitted: () => vendorOnboarding.wake(),
    now: clock
  });
  const procurementBasketService = createProcurementBasketService(materialEngineEnabled);
  const procurementBasketBaseRateService = createProcurementBasketBaseRateService({ audit: auditService, now: clock });
  const procurementBasketEnquiryService = createProcurementBasketEnquiryService({ audit: auditService,
    mailer: dependencies.procurementBasketBoqMailer ?? { deliveryKind: "disabled" },
    vendorBoqPublicUrl: new URL("/vendor-boq", dependencies.vendorPortalUrl ?? "http://localhost:5173/vendor").toString(),
    materialEngineEnabled,
    now: clock });
  const projectPurchaseOrderBasketIssueService = createProjectPurchaseOrderBasketIssueService({
    audit: auditService, onApproved: issuedVendorWork, onIssuedCommitted: () => vendorOnboarding.wake(), now: clock });
  const procurementBasketAwardService = createProcurementBasketAwardService({ audit: auditService, now: clock,
    onReadyToIssue: input => projectPurchaseOrderBasketIssueService.issueAutomatically(input).then(() => undefined) });
  const procurementProjectIdentityService = createProcurementProjectIdentityService({ audit: auditService, now: clock });
  const projectPurchaseOrderInvoiceAssessmentService = createProjectPurchaseOrderInvoiceAssessmentService({ audit: auditService, now: clock });
  const projectPurchaseOrderBasketMonitorService = createProjectPurchaseOrderBasketMonitorService({ audit: auditService,
    vendorPortalUrl: dependencies.vendorPortalUrl ?? "http://localhost:5173/vendor", now: clock });
  const lifecycleDeps = { audit: auditService, now: clock };
  const findingDeps = { ...lifecycleDeps, createFindingInSession: createLifecycleFindingBridge(lifecycleDeps) };
  const lifecycleEvidence = createLifecycleEvidenceService(storage);
  const lifecycleScheduler = createProcurementLifecycleScheduler({ ...lifecycleDeps, cleanupEvidence: () => lifecycleEvidence.cleanupBatch() });
  const lifecycleServices = {
    lifecycle: createProcurementLifecycleService(lifecycleDeps),
    payments: createProcurementPaymentsService(lifecycleDeps),
    progress: createProcurementProgressService(lifecycleDeps),
    inspections: createProcurementInspectionsService(findingDeps),
    inspectionFollowup: createProcurementInspectionFollowupService(lifecycleDeps),
    materialVerification: createMaterialVerificationService(findingDeps),
    handover: createProcurementHandoverService(findingDeps),
    findings: createProcurementFindingsService(findingDeps),
    readiness: createProcurementReadinessService(lifecycleDeps),
    evidence: lifecycleEvidence,
    notifications: createProcurementLifecycleNotificationsService({ now: clock, readHealth: lifecycleScheduler.health })
  };
  const projectCompletionService = createProjectCompletionService({ audit: auditService, now: clock });
  const siteCompletionService = createSiteCompletionService({ audit: auditService, now: clock, readExecutionPolicy: executionDelivery.policyForProject });
  const procurementVendorBaselineService = createProcurementVendorBaselineService({ audit: auditService, now: clock });
  const procurementVendorCertificateService = createProcurementVendorCertificateService({ storage, maxUploadBytes, now: clock });
  const procurementVendorPhotoService = createProcurementVendorPhotoService({ audit: auditService, storage, maxUploadBytes, now: clock });
  const procurementService = createProcurementService({
    storage,
    audit: auditService,
    now: clock
  });
  // Production constructs the app only after Mongo is connected. Keeping the
  // lifecycle hook behind that boundary preserves the repository-backed test
  // and characterization app, whose Estimate models are deliberately mocked
  // without a finance database. The finance HTTP service remains registered;
  // its own routes still enforce their Mongo-backed contract.
  const projectFinanceLifecycle = mongoose.connection.readyState === 1
    ? {
        ensurePending: ensurePendingProjectFinanceBucket,
        open: openProjectFinanceBucket
      }
    : null;
  const projectWorkflowService = createProjectWorkflowService({
    storage,
    mailer: dependencies.designPlanMailer ?? { deliveryKind: "disabled" },
    portalUrl: clientPortalUrl,
    audit: auditService,
    ...(projectFinanceLifecycle
      ? { finance: { open: projectFinanceLifecycle.open } }
      : {}),
    now: clock
  });
  const designerAssignmentService = createDesignerAssignmentService({ audit: auditService, now: clock });
  const estimateCustomCostingService = createEstimateCustomCostingService({ audit: auditService, now: clock });
  const keyCollectionReminders = createKeyCollectionRemindersService(repository, clock);
  const keyCollectionScheduler = createKeyCollectionReminderScheduler({
    audit: auditService, now: clock,
    enabled: (dependencies.enableKeyCollectionReminders ?? true) && chatRepository.kind === "mongo",
    onReport: report => {
      // Reports contain only timestamps, counts, and safe failure codes.
      const summary = JSON.stringify({ event: "key_collection_reminder_tick", ...report });
      if (report.failed) console.warn(summary);
      else console.info(summary);
    }
  });
  const estimateDesignService = createEstimateDesignService({
    storage,
    audit: auditService,
    maxUploadBytes,
    ocrRetryPolicy,
    now: clock,
    projectWorkflow: projectWorkflowService
  });
  const estimatePlanDocumentService = createEstimatePlanDocumentService({ storage, now: clock });
  const estimatePlanReviewService = createEstimatePlanReviewService({
    estimateDesigns: estimateDesignService,
    storage,
    audit: auditService,
    now: clock,
    projectWorkflow: projectWorkflowService
  });
  const quotationProjection = createClientQuotationProjectionService();
  const quotationRenditions = createClientQuotationRenditionService({
    projection: quotationProjection, pdf: estimatePdfService, storage: estimateClientReviewStorage, now: clock
  });
  const estimateClientReviewService = createEstimateClientReviewService({
    storage: estimateClientReviewStorage, projection: quotationProjection, renditions: quotationRenditions
  });
  const estimateDeliveryService = createEstimateDeliveryService({
    renditions: quotationRenditions,
    reviews: estimateClientReviewService,
    storage: estimateClientReviewStorage,
    mailer: dependencies.estimateMailer ?? { deliveryKind: "disabled" },
    portalUrl: clientPortalUrl,
    audit: auditService,
    now: clock
  });
  const estimatePublicationService = createEstimatePublicationService({
    pdf: estimatePdfService,
    storage: estimateClientReviewStorage,
    reviews: estimateClientReviewService,
    audit: auditService,
    deliverInitial: estimateDeliveryService.deliverInitial,
    now: clock
  });
  const estimateDecisionService = createEstimateDecisionService({
    audit: auditService,
    estimateDesigns: estimateDesignService,
    reviews: estimateClientReviewService,
    ...(projectFinanceLifecycle
      ? { finance: { ensurePending: projectFinanceLifecycle.ensurePending } }
      : {}),
    now: clock
  });
  const extractionWorkerService = dependencies.ocrWorkerToken
    ? createExtractionWorkerService(
        repository,
        auditService,
        storage,
        clock,
        dependencies.ocrLeaseSeconds ?? 300,
        maxUploadBytes,
        dependencies.ocrConfidenceFloor ?? 0.2,
        dependencies.enableEstimateDesignJobs ?? mongoose.connection.readyState === 1
          ? estimateDesignService
          : undefined,
        ocrRetryPolicy
      )
    : null;

  app.use(allowCors(dependencies.corsOrigins ?? []));
  if (dependencies.apiDocsEnabled ?? true) {
    app.use(apiDocsRouter);
  }
  if (extractionWorkerService && dependencies.ocrWorkerToken) {
    app.use(
      "/api/v1",
      createExtractionWorkerRouter(
        dependencies.ocrWorkerToken,
        extractionWorkerService
      )
    );
  }
  app.post(publicInvitationPaths, noStore, invitationPublicRateLimit);
  app.post(publicPasswordResetPaths, noStore, passwordResetRateLimit);
  // Annotation documents are capped at 256 KiB by their domain schema.
  app.use(express.json({ limit: "300kb" }));
  app.use("/api/v1", createHealthRouter(dependencies.runtimeIdentity));
  app.use("/api/v1", createAuthRouter(authService, authRateLimit, profilePhotoService));
  app.use("/api/v1", createProjectClientInvitationsRouter(authService, projectClientInvitations, (_req, _res, next) => next(), invitationDeliveryRateLimit));
  app.use("/api/v1", createEstimateRequirementsRouter(authService, auditService));
  app.use("/api/v1", createEstimateTiersRouter(authService, auditService));
  app.use("/api/v1", createQuotationRouter(authService, auditService, estimatePdfService));
  app.use("/api/v1", createDesignTeamRouter(authService, auditService));
  app.use("/api/v1", createEstimateCollaborationRouter(authService, auditService));
  app.use("/api/v1", createProfilePhotosRouter(authService, profilePhotoService));
  app.use("/api/v1", createNotificationsRouter(authService, notifications, notificationStream));
  app.use("/api/v1", createDailyCriticalTasksRouter(authService, dailyCriticalTasks));
  app.use("/api/v1", createProjectChatRouter(authService, projectChatService, projectChatTyping, projectChatAssistant));
  app.use("/api/v1", createAskLisnoRouter(authService, askLisno));
  app.use("/api/v1", createProjectStatusRouter(projectStatusService, authService));
  app.use("/api/v1", createProjectChatAttachmentsRouter(authService, chatAttachments));
  app.use("/api/v1", createProjectChatEventsRouter(authService, projectChatStream));
  app.use("/api/v1", createPasswordResetsRouter(passwordResetService));
  app.use(
    "/api/v1",
    createUserInvitationsRouter(
      authService,
      userInvitationService,
      invitationDeliveryRateLimit
    )
  );
  app.use(
    "/api/v1",
    createAccessRequestsRouter(
      authService,
      accessRequestService,
      accessRequestRateLimit
    )
  );
  app.use(
    "/api/v1",
    createAdminUsersRouter(authService, userAdministrationService)
  );
  app.use("/api/v1", createProjectInitiationDefaultsRouter(authService, projectInitiationDefaultsService));
  app.use("/api/v1", createWorkflowTimelinesRouter(authService, workflowTimelinesService));
  app.use(
    "/api/v1",
    createAdminProjectsRouter(authService, adminProjectService)
  );
  app.use(
    "/api/v1",
    createSuperAdminDashboardRouter(authService, superAdminDashboardService)
  );
  app.use("/api/v1", createProcurementVendorCertificateRouter({ authService, certificateService: procurementVendorCertificateService, maxUploadBytes }));
  app.use("/api/v1", createVendorBasketRequestNotificationsRouter(authService, vendorBasketRequestNotifications));
  app.use("/api/v1", createVendorBasketRequestRouter(authService, vendorBasketRequestService));
  app.use("/api/v1", createVendorBasketProposalRouter(authService, vendorBasketProposalService));
  app.use(
    "/api/v1",
    createAiEstimatorKnowledgeAdminRouter(authService, {
      reference: aiEstimatorKnowledgeReferenceService,
      item: aiEstimatorKnowledgeItemService,
      context: aiEstimatorKnowledgeContextService,
      qualityControlOptions: aiEstimatorKnowledgeQualityControlOptionService,
      specificationItemNames: aiEstimatorKnowledgeSpecificationItemNameService,
      materialEngineEnabled,
      materialAttachments: createMaterialConfigurationAttachments(storage, maxUploadBytes),
      materialAudit: auditService,
      materialVendorPricing: createMaterialVendorPricingService({ audit: auditService, now: clock }),
      materialWorkbook: createMaterialConfigurationWorkbookService(
        aiEstimatorKnowledgeItemService, dependencies.auth.jwtSecret, clock
      )
    })
  );
  app.use(
    "/api/v1",
    createAiEstimatorKnowledgeContextRouter(
      authService,
      aiEstimatorKnowledgeContextService
    )
  );
  app.use("/api/v1", createDesignRequirementsRouter(authService, designRequirementsService));
  app.use("/api/v1", createMaterialSignoffRouter(authService,
    createMaterialSignoffService({ readSource: readMaterialSignoffSource, fenceSource: fenceMaterialSignoffConfiguration,
      validateUpload: validateMaterialSignoffUploads,
      audit: auditService, now: clock, notify: notifyMaterialSignoff }),
    createMaterialSignoffAttachments(storage), auditService, maxUploadBytes));
  app.use("/api/v1", createDesignerAssignmentRouter(authService, designerAssignmentService));
  app.use("/api/v1", createEstimateBriefRouter(authService));
  app.use("/api/v1", createEstimateItemReviewRouter(authService));
  app.use("/api/v1", createEstimateCustomCostingRouter(authService, estimateCustomCostingService));
  app.use("/api/v1", createKeyCollectionRemindersRouter(authService, keyCollectionReminders));
  app.use("/api/v1", createMaterialSelectionsRouter(authService, createMaterialSelectionsService({ repository, audit: auditService, storage, clock }), maxUploadBytes));
  app.use("/api/v1", createSignoffAgreementRouter(authService, estimateClientReviewStorage, auditService, maxUploadBytes, dependencies.signoffAgreementTemplatePath));
  app.use("/api/v1", createVendorPaymentRequestsRouter(authService, auditService));
  app.use("/api/v1", createProcurementMilestonePaymentRequestsRouter(authService, auditService));
  app.use("/api/v1", createVendorPaymentChecksRouter(authService, storage, auditService));
  app.use("/api/v1", createPmcClientPaymentsRouter(authService, storage, auditService, maxUploadBytes));
  app.use("/api/v1", createSignoffPaymentsRouter(authService, storage, auditService, maxUploadBytes, dependencies.signoffPaymentMethods));
  app.use("/api/v1", createSalesDesignHandoffRouter(authService, createSalesDesignHandoffService(repository, auditService, clock)));
  app.use("/api/v1", createDesignWorkflowStateRouter(authService, designWorkflowStateService, createWorkflowEvidenceStorage(storage), maxUploadBytes));
  app.use(
    "/api/v1",
    createProjectWorkflowRouter(
      authService,
      projectWorkflowService,
      estimateClientReviewStorage,
      maxUploadBytes
    )
  );
  app.use(
    "/api/v1",
    createProcurementRouter(authService, procurementService, maxUploadBytes)
  );
  app.use("/api/v1", createProcurementDashboardRouter(authService, createProcurementDashboardService({
    repository, procurement: procurementService, projectStatus: projectStatusService, now: clock
  })));
  app.use("/api/v1", createProjectVendorSuggestionRouter(authService, projectVendorSuggestionService));
  app.use("/api/v1", createVendorKpiRouter(authService, vendorKpiService, vendorKpiPublicRateLimit, vendorKpiDeliveryRateLimit));
  app.use("/api/v1", createVendorInductionRouter(authService, vendorInductionService, vendorInductionPublicRateLimit, vendorInductionDeliveryRateLimit, maxUploadBytes));
  app.use("/api/v1", createProcurementVendorBaselineRouter(authService, procurementVendorBaselineService));
  app.use("/api/v1", createProcurementVendorPhotoRouter({ authService, photoService: procurementVendorPhotoService, maxUploadBytes }));
  app.use("/api/v1", createProjectPurchaseOrderRouter(authService, projectPurchaseOrderService));
  app.use("/api/v1", createProjectPurchaseOrderPreparationRouter(authService, projectPurchaseOrderPreparationService));
  app.use("/api/v1", createProjectPurchaseOrderModeDecisionRouter(authService, projectPurchaseOrderModeDecisionService));
  app.use("/api/v1", createProjectPurchaseOrderRequestRouter(authService, projectPurchaseOrderRequestService));
  app.use("/api/v1", createProcurementBasketBaseRateRouter(authService, procurementBasketBaseRateService));
  app.use("/api/v1", createProcurementBasketTenderRouter(authService, procurementBasketService,
    procurementBasketEnquiryService, procurementBasketAwardService, projectPurchaseOrderBasketIssueService,
    vendorBoqPublicRateLimit, vendorBoqDeliveryRateLimit));
  app.use("/api/v1", createProcurementProjectIdentityRouter(authService, procurementProjectIdentityService));
  app.use("/api/v1", createProjectPurchaseOrderInvoiceAssessmentRouter(authService, projectPurchaseOrderInvoiceAssessmentService));
  app.use("/api/v1", createProjectPurchaseOrderBasketMonitorRouter(authService, projectPurchaseOrderBasketMonitorService));
  app.use("/api/v1", createProcurementLifecycleRouter(authService, lifecycleServices, maxUploadBytes));
  app.use("/api/v1", createProjectCompletionRouter(authService, projectCompletionService));
  app.use("/api/v1", createSiteCompletionRouter(authService, siteCompletionService));
  app.use("/api/v1", createProjectManagerEstimatesRouter(authService, pmEstimateReads, pmSuggestionCommands, procurementMainLineSuggestions));
  app.use("/api/v1", createProjectManagerRouter(authService, pmWorkspace, pmEvidence, maxUploadBytes, createProcurementFindingEvidenceService(storage)));
  const pmHandoverDocuments = createPMHandoverDocuments(storage);
  app.use("/api/v1", createPMWorkflowRouter(authService, createPMWorkflowService({ ...pmDependencies, verifyHandoverDocuments: pmHandoverDocuments.verify }), createWorkingCalendarService(pmDependencies), pmHandoverDocuments, createPMWorkflowQueryReader(storage)));
  app.use("/api/v1", createProjectManagerRequestsRouter(authService, pmRequests));
  app.use("/api/v1", createProjectManagerClientRouter(authService, pmClient));
  app.use("/api/v1", createProjectManagerVendorsRouter(authService, pmVendors, pmQuality));
  app.use("/api/v1", createVendorExecutionRouter(authService, executionService, executionDelivery, vendorOnboarding, invitationDeliveryRateLimit));
  app.use("/api/v1", createProcurementVendorAccessRouter(authService, vendorOnboarding, invitationDeliveryRateLimit));
  app.use("/api/v1", createVendorWorkRouter(authService, vendorWorkService, maxUploadBytes));
  app.use(
    "/api/v1",
    createProjectProcurementRouter(authService, projectProcurementService)
  );
  app.use(
    "/api/v1",
    createProjectFinanceRouter(authService, projectFinanceService)
  );
  app.use(
    "/api/v1",
    createEstimateDesignsRouter(authService, estimateDesignService, maxUploadBytes)
  );
  app.use("/api/v1", createEstimatePlanDocumentRouter(authService, estimatePlanDocumentService));
  app.use(
    "/api/v1",
    createEstimatePlanReviewRouter(
      authService,
      estimatePlanReviewService,
      estimateDesignService,
      maxUploadBytes
    )
  );
  app.use(
    "/api/v1",
    createEstimateClientResponsesRouter(
      authService,
      estimateClientReviewService,
      estimateClientReviewStorage,
      estimateDecisionService,
      estimateDeliveryService,
      maxUploadBytes
    )
  );
  app.use("/api/v1", createProjectsRouter(authService, projectService));
  app.use(
    "/api/v1",
    createLeadsRouter(
      authService,
      leadService
    )
  );
  const floorPlans = createLeadFloorPlanService({ repository, audit: auditService, storage, clock });
  app.use("/api/v1", createLeadFloorPlanRouter({ authService, floorPlans, maxUploadBytes }));
  app.use("/api/v1", createEstimateClaudeRouter(authService, createClaudeJobs(dependencies.estimateClaude ?? {}, floorPlans)));
  app.use("/api/v1", createSalesPerformanceRouter({ authService, repository, clock }));
  app.use("/api/v1", createCaseSharesRouter({ authService, storage, audit: auditService, clock, signingKey: dependencies.auth.jwtSecret }));
  app.use("/api/v1", createCaseStudiesRouter({ authService, storage, maxUploadBytes, audit: auditService }));
  app.use("/api/v1", createSalesFeedbackRouter(authService, auditService));
  app.use("/api/v1", createSalesBenchmarksRouter({ authService, salesBenchmarks: createSalesBenchmarksService({ repository, audit: auditService, clock }) }));
  app.use(
    "/api/v1",
    createEstimatesRouter(
      authService,
      leadService,
      estimatePdfService,
      estimateDesignService,
      auditService,
      estimatePublicationService,
      estimateDecisionService,
      estimateClientReviewService,
      createEstimateRevisionsService({ leads: leadService, storage: estimateClientReviewStorage, renditions: quotationRenditions }),
      materialEngineEnabled
    )
  );
  app.use("/api/v1", createEstimatorCatalogueRouter(authService));
  app.use("/api/v1", createTasksRouter(authService, taskService));
  app.use("/api/v1", createOrganizationRouter(authService, hierarchyService));
  app.use("/api/v1", createKpisRouter(authService, kpiService));
  app.use("/api/v1", createEvaluationsRouter(authService, evaluationService));
  app.use(
    "/api/v1",
    createDesignVersionsRouter(
      authService,
      designVersionService,
      maxUploadBytes
    )
  );
  app.use(
    "/api/v1",
    createDesignSectionsRouter(authService, designSectionService)
  );
  app.use(
    "/api/v1",
    createAuditRouter(authService, auditService, projectActivityService)
  );
  app.use(notFoundHandler);
  app.use(errorHandler);

  return Object.assign(app, {
    startDashboardHistory: () => dashboardHistory.start(),
    closeDashboardHistory: () => dashboardHistory.stop(),
    startExecutionDelivery: () => {
      vendorOnboarding.start();
      executionDelivery.start();
      lifecycleScheduler.start();
    },
    closeExecutionDelivery: async () => { await Promise.all([vendorOnboarding.stop(), executionDelivery.stop(), lifecycleScheduler.stop()]); },
    executionDeliveryHealth: () => executionDelivery.health(),
    procurementLifecycleHealth: () => lifecycleScheduler.health(),
    runProcurementLifecycleOnce: () => lifecycleScheduler.runOnce(),
    cleanupProcurementLifecycleEvidence: () => lifecycleEvidence.cleanupBatch(),
    startNotificationDelivery: () => { notificationEmail.start(); dailyCriticalTasks.start(); leadHealth.start(); projectChatAssistant.runtime.start(); keyCollectionScheduler.start(); },
    closeProjectChat: async () => { dailyCriticalTasks.stop(); leadHealth.stop(); await Promise.all([projectChatAssistant.runtime.stop(), projectChatStream.close(), notificationStream.close(), notificationEmail.stop(), keyCollectionScheduler.stop()]); },
    keyCollectionReminderHealth: () => keyCollectionScheduler.health(),
    projectChatAssistantHealth: () => projectChatAssistant.runtime.health(),
    runProjectChatAssistantOnce: () => projectChatAssistant.runtime.runOnce(),
    cleanupProjectChatAttachments: () => chatAttachments.cleanup(),
    cleanupProcurementVendorPhotos: () => procurementVendorPhotoService.cleanup(),
    cleanupProcurementVendorCertificates: () => procurementVendorCertificateService.cleanup(),
    cleanupVendorWorkImages: () => vendorWorkService.cleanupImages()
  });
}

const publicInvitationPaths = [
  "/api/v1/auth/project-invitations/inspect",
  "/api/v1/auth/project-invitations/accept",
  "/api/v1/auth/project-invitations/accept-existing",
  "/api/v1/auth/user-invitations/inspect",
  "/api/v1/auth/user-invitations/accept"
];

const publicPasswordResetPaths = [
  "/api/v1/auth/password-reset/request",
  "/api/v1/auth/password-reset/inspect",
  "/api/v1/auth/password-reset/complete"
];

const noStore: RequestHandler = (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer");
  next();
};
