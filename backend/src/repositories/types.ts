import type { HistoricalDeal, LeadHealth } from "../contracts/lead-health.js";
import type { LeadFloorPlanMimeType, LeadFloorPlanSummary } from "../contracts/project-initiation.js";
import type { LeadStageKey, LeadActivityTypeKey, LeadFollowUpOutcome, LeadLostReason, LeadNextActionSource, LeadNextActionType, LeadStageTransitionSource } from "../contracts/lead-follow-up.js";
import type { ProjectCommitmentProvenance } from "../contracts/project-deadlines.js";
import type { DashboardHeadlineObservation } from "../contracts/super-admin-dashboard.js";
import type { ExecutionTimingSnapshot } from "../contracts/execution-timing.js";
import type { HandoffEstimate, SalesDesignHandoff, SalesDesignHandoffTask } from "../domain/sales-design-handoff.js";
import type { MaterialSelectionSource, MaterialSelectionState } from "../domain/material-selections.js";
import type { DesignSignoffView } from "../contracts/design-signoff.js";
import type { WorkflowTimelineConfigurationRecord } from "../contracts/workflow-timelines.js";
import type { ProjectLanguage } from "../contracts/project-initiation.js";
import type { DesignerAssignmentEvidence } from "../contracts/designer-assignment.js";
import type { ProjectInitiationMetadata } from "../contracts/project-initiation.js";
import type { ProjectInitiationDefaultsRecord } from "../contracts/project-initiation-defaults.js";
import type { UserResponsibilityQuery, UserResponsibilityRow } from "../contracts/user-responsibilities.js";
import type { ProjectClientInvitationRecord, ProjectInitiationReceipt } from "../domain/project-client-invitations.js";
import type { DesignRequirementsSource, DesignRequirementsState } from "../domain/design-requirements.js";
import type { WorkflowDesignPlanData, WorkflowSpacePlanningSource } from "../domain/workflow-space-planning.js";
import type { ProjectStatusEstimateEvidence } from "./project-status.js";
import type { FurnitureUomOption, FurnitureUomRecord, NewFurnitureUom } from "../domain/workflow-uoms.js";
import type { WorkflowEstimateApproval, WorkflowEstimateLine, WorkflowEstimateRoom, WorkflowEstimateRoomContext } from "../domain/workflow-estimate-items.js";
import type { DesignWorkflowState } from "../domain/design-workflow-state.js";
import type { EstimationLifecycle, FinalEstimationApprovalReference } from "../domain/estimation-lifecycle.js";
import type { DesignStageType, ProjectDesignWorkflowStage } from "../domain/design-workflow.js";
export type { DesignStageType } from "../domain/design-workflow.js";
import type { Role, TaskStatus } from "../contracts/domain.js";
import type { AccountKind } from "../domain/demo-identities.js";
import type {
  EstimateClientDecisionSource,
  EstimateClientReviewSummary
} from "../domain/estimate-client-review.js";
import type {
  InvitableRole,
  UserInvitationAction,
  UserInvitationDeliveryStatus,
  UserInvitationPresentationStatus,
  UserInvitationStoredStatus,
  UserInvitationTokenValidity
} from "../domain/user-invitations.js";
import type {
  PasswordResetDeliveryStatus,
  PasswordResetStoredStatus
} from "../domain/password-resets.js";
import type {
  ProjectModule,
  RequestableProjectModule
} from "../domain/authorization.js";
import type {
  DashboardDataQuality,
  DashboardProjectFilters,
  DashboardProjectRow,
  DashboardWorkforceFilters,
  DashboardWorkforceRow,
  SuperAdminDashboardOverview,
  SuperAdminDashboardPeriodDays
} from "../contracts/super-admin-dashboard.js";

export type ProjectStatus = "planning" | "active" | "on_hold" | "completed";

export type LeadStage = LeadStageKey;

export type LeadActivityType = LeadActivityTypeKey;


export type TaskEventType =
  | "status_changed"
  | "progress_changed"
  | "note_added"
  | "deadline_revised";

export type ApprovalStatus = "draft" | "in_review" | "approved" | "rejected";

export type ExtractionStatus =
  | "queued"
  | "processing"
  | "designer_review"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "processing_failed";

export type SectionReviewStatus = "draft" | "submitted" | "approved" | "rejected";

export type JsonObject = Record<string, unknown>;

export interface UserRecord {
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  location?: string | null;
  id: string;
  name: string;
  email: string;
  emailNormalized: string;
  /** Internal lineage for a deleted identity whose login email was released by vendor invitation acceptance. */
  archivedEmail?: string;
  archivedEmailNormalized?: string;
  emailReleasedAt?: string;
  emailReleasedForInvitationId?: string;
  mobile: string | null;
  address: string | null;
  passwordHash: string;
  role: Role;
  superAdminSeat?: number | null;
  /** Stable vendor directory identity; only Vendor users may have one. */
  vendorId?: string | null;
  active: boolean;
  accountKind: AccountKind;
  /** Logical deletion retains this identity for historical attribution. */
  deletedAt?: string | null;
  deletedById?: string | null;
  version: number;
  sessionVersion: number;
  /** Internal count of profile-only CAS increments, excluded from invitation/reset authority versions. */
  profileVersionOffset?: number;
  managerId: string | null;
  authorizedClientIds: string[];
  avatar?: string;
  title?: string;
  /** Present only while a processed profile photo exists. The storage key is internal and never public. */
  profilePhoto?: UserProfilePhotoRecord;
  /** Internal monotonic compare-and-set counter for profile photo writes; absent means 0. */
  profilePhotoRevision?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfilePhotoRecord {
  storageKey: string;
  version: number;
  updatedAt: string;
}

export interface UserProfilePhotoState {
  revision: number;
  photo: UserProfilePhotoRecord | null;
}

export interface PasswordResetRequestRecord {
  id: string;
  userId: string;
  userVersion: number;
  sessionVersion: number;
  tokenHash: string | null;
  tokenGeneration: number;
  issuedAt: string;
  expiresAt: string;
  status: PasswordResetStoredStatus;
  supersededByResetId: string | null;
  supersededAt: string | null;
  completedAt: string | null;
  deliveryStatus: PasswordResetDeliveryStatus;
  deliveryAttemptedAt: string | null;
  sentAt: string | null;
  deliveryFailureCode: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupersedePasswordResetChange {
  supersededByResetId: string;
  supersededAt: string;
  updatedAt: string;
}

export interface CompletePasswordResetChange {
  completedAt: string;
  updatedAt: string;
}

export type PasswordResetDeliveryChange =
  | {
      status: "sent";
      attemptedAt: string;
      sentAt: string;
      updatedAt: string;
    }
  | {
      status: "failed";
      attemptedAt: string;
      failureCode: string;
      updatedAt: string;
    };

export interface UserInvitationRecord {
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  location?: string | null;
  generationReceipt?: import("../domain/user-invitations.js").VendorInvitationGenerationReceipt | null;
  authority?: import("../domain/user-invitations.js").VendorInvitationAuthority | null;
  id: string;
  name: string;
  email: string;
  emailNormalized: string;
  role: InvitableRole;
  vendorId?: string | null;
  mobile: string;
  tokenHash: string | null;
  tokenGeneration: number;
  issuedAt: string;
  expiresAt: string;
  status: UserInvitationStoredStatus;
  invitedById: string;
  tokenIssuedById: string;
  tokenIssuerVersion: number;
  acceptedUserId: string | null;
  acceptedAt: string | null;
  revokedById: string | null;
  revokedAt: string | null;
  supersededByInvitationId: string | null;
  supersededAt: string | null;
  deliveryStatus: UserInvitationDeliveryStatus;
  deliveryAttemptedAt: string | null;
  sentAt: string | null;
  deliveryFailureCode: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserInvitationFilters {
  search?: string;
  role?: InvitableRole;
  status?: UserInvitationPresentationStatus;
  deliveryStatus?: UserInvitationDeliveryStatus;
}

export interface UserInvitationAdminRecord {
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  location?: string | null;
  id: string;
  name: string;
  email: string;
  role: InvitableRole;
  vendorId?: string | null;
  mobile: string;
  tokenValidity: UserInvitationTokenValidity;
  presentationStatus: UserInvitationPresentationStatus;
  currentLinkAvailable: boolean;
  availableActions: readonly UserInvitationAction[];
  invitedBy: Pick<UserRecord, "id" | "name" | "email" | "role">;
  issuedAt: string;
  expiresAt: string;
  deliveryStatus: UserInvitationDeliveryStatus;
  deliveryAttemptedAt: string | null;
  sentAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type NewUserInvitation = UserInvitationRecord;

export interface SupersedeUserInvitationChange {
  supersededByInvitationId: string;
  supersededAt: string;
  updatedAt: string;
}

export interface ResendUserInvitationChange {
  generationReceipt?: import("../domain/user-invitations.js").VendorInvitationGenerationReceipt | null;
  tokenHash: string;
  tokenGeneration: number;
  issuedAt: string;
  expiresAt: string;
  tokenIssuedById: string;
  tokenIssuerVersion: number;
  updatedAt: string;
}

export interface RevokeUserInvitationChange {
  revokedById: string;
  revokedAt: string;
  updatedAt: string;
}

export interface AcceptUserInvitationChange {
  acceptedUserId: string;
  acceptedAt: string;
  updatedAt: string;
}

export type InvitationDeliveryChange =
  | {
      status: "sent";
      attemptedAt: string;
      sentAt: string;
      updatedAt: string;
    }
  | {
      status: "failed";
      attemptedAt: string;
      failureCode: string;
      updatedAt: string;
    };

export interface UserDirectoryFilters {
  search?: string;
  role?: Role;
  active?: boolean;
}

export interface UserDirectorySummary {
  total: number;
  active: number;
  inactive: number;
  roleCount: number;
}

export interface UserResponsibilityCounts {
  ownedActiveLeads: number;
  ownedActiveEstimates: number;
  initiatedActiveProjects: number;
  assignedActiveProjects: number;
  managedActiveProjects: number;
  ownedActiveTasks: number;
  directReports: number;
  linkedClientProjects: number;
  adminInitiatorGrants: number;
  assignedExecutionProjects: number;
  assignedWorkflowTasks: number;
}

export interface ProjectRecord {
  executionTiming?: ExecutionTimingSnapshot;
  /** Absent means the historical single-estimate lifecycle. */
  estimationWorkflowVersion?: 2 | 3;
  estimateRequirementsVersion?: number;
  estimationFenceEpoch?: number;
  designWorkflowStages?: ProjectDesignWorkflowStage[];
  /** Missing on historical projects until the audited execution cutover. */
  completionAuthority?: "legacy_staff" | "vendor_client";
  completionAuthorityVersion?: number;
  completionDecisionId?: string | null;
  id: string;
  name: string;
  nameVersion?: number;
  clientId: string | null;
  clientName: string;
  clientEmail: string;
  clientEmailNormalized: string;
  clientMobile: string;
  clientAddress: string;
  initiatingDesignerId: string | null;
  assignedEstimatorId: string | null;
  assignedDesignerIds: string[];
  primaryDesignerId?: string | null;
  secondaryDesignerIds?: string[];
  designTeamVersion?: number;
  managerId: string | null;
  programManagerId?: string | null;
  procurementIdentityVersion?: number;
  status: ProjectStatus;
  location: string;
  cityName?: string | null;
  cityKey?: string | null;
  plannedStartAt: string;
  plannedEndAt: string | null;
  plannedEndProvenance?: ProjectCommitmentProvenance;
  actualStartAt: string | null;
  actualEndAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadRecord extends ProjectInitiationMetadata {
  id: string;
  projectId: string | null;
  readonly projectNumber?: string | null;
  ownerId: string | null;
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  projectName: string;
  location: string;
  cityName?: string | null;
  cityKey?: string | null;
  propertyType: string;
  budgetMin: number | null;
  budgetMax: number | null;
  source: string;
  stage: LeadStage;
  nextAction: string;
  nextActionAt: string;
  builder: string | null;
  areaSqft: number | null;
  targetHandoverAt: string | null;
  notes: string | null;
  latestActivityAt: string | null;
  /** Derived health; null when the lead carries no score. Written only by the lead-health service. */
  health?: LeadHealth | null;
  /** Stored floor plan; `storageKey` is internal and must never be returned by the API. */
  floorPlan?: LeadFloorPlanRecord | null;
  /** When the lead entered its current stage; null when it predates stage history. */
  stageEnteredAt?: string | null;
  /** Current lost reason; cleared when the lead leaves Lost. */
  lostReason?: LeadLostReason | null;
  competitorName?: string | null;
  /** Who chose the current next action; null on leads that predate follow-ups. */
  nextActionSource?: LeadNextActionSource | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadActivityRecord {
  id: string;
  leadId: string;
  actorId: string;
  type: LeadActivityType;
  /** "Client said"; required on rows that predate follow-ups, optional since. */
  note: string | null;
  occurredAt: string;
  createdAt: string;
  outcome?: LeadFollowUpOutcome | null;
  nextActionType?: LeadNextActionType | null;
  nextActionAt?: string | null;
  stageBefore?: LeadStage | null;
  stageAfter?: LeadStage | null;
  lostReason?: LeadLostReason | null;
  competitorName?: string | null;
}

export interface LeadFloorPlanRecord {
  storageKey: string;
  fileName: string;
  mimeType: LeadFloorPlanMimeType;
  sizeBytes: number;
  uploadedById: string;
  uploadedAt: string;
}

/** Immutable record of one lead stage change, manual or system. */
export interface LeadStageTransitionRecord {
  id: string;
  leadId: string;
  fromStage: LeadStage | null;
  toStage: LeadStage;
  occurredAt: string;
  actorId: string;
  source: LeadStageTransitionSource;
  activityId: string | null;
  createdAt: string;
}

export type EstimateResponsibilityStatus =
  | "draft"
  | "pending_manager_assignment"
  | "pending_designer_approval"
  | "designer_changes_requested"
  | "ready_for_client"
  | "sent_to_client"
  | "client_changes_requested"
  | "client_approved";

export interface EstimateResponsibilityRecord {
  id: string;
  ownerId: string;
  status: EstimateResponsibilityStatus;
  projectId?: string | null;
  leadId?: string | null;
}

export interface LeadFilters {
  search?: string;
  stage?: LeadStage;
  /** "health": lowest score first, then unscored, Nurture and closed leads. Default "updated". */
  sort?: "health" | "updated";
}

export type HistoricalDealRecord = HistoricalDeal;
export type HistoricalDealChange = Partial<Omit<HistoricalDeal, "id" | "enteredById" | "createdAt">>;
/** A closed lead with its stage history, oldest transition first. */
export interface ClosedLeadWithTransitions { lead: LeadRecord; transitions: LeadStageTransitionRecord[]; }

export type NewLead = Omit<LeadRecord, "projectNumber">;
export type LeadChange = Partial<
  Omit<LeadRecord, "id" | "projectId" | "projectNumber" | "ownerId" | "createdAt">
>;

export interface EstimatorOption {
  id: string;
  name: string;
  email: string;
  title: string | null;
}

export interface EstimateSummaryRecord {
  ownerId?: string;
  furnitureVisitFeePricedRevision?: number;
  clientFurnitureVisitFee?: import("../contracts/furniture-visit-fee.js").ClientFurnitureVisitFee;
  salesDesignHandoff?: SalesDesignHandoff;
  pmcPaymentSummary?: import("../domain/estimate-pmc-payment-split.js").EstimatePmcPaymentSummary;
  estimation?: EstimationLifecycle | null;
  quotationApproval?: import("../services/quotation-approval-state.service.js").QuotationApprovalResolution;
  lineItems?: WorkflowEstimateLine[];
  rooms?: Array<{ id: string; label: string; length?: unknown; width?: unknown }>;
  propertyType?: string;
  bedroomCount?: number | null;
  scopes?: string[];
  selectedMainBasketIds?: string[];
  selectedMainBasketClassifications?: Array<{ mainBasketId: string; classification: "standard" | "special" }>;
  id: string;
  leadId: string;
  projectId: string | null;
  version: number;
  status: string;
  subtotal: number;
  gst: number;
  total: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number;
  roundOffPaise?: number;
  clientDecisionAt: string | null;
  clientDecisionSource: EstimateClientDecisionSource | null;
  approvedBaseline: AdminProjectApprovedEstimateBaseline | null;
  clientReview: EstimateClientReviewSummary | null;
  assignedAdminId: string | null;
  designPlanStatus?: string | null;
  designPlanVersion?: number;
  designPlanDesignerId?: string | null;
  designPlanAssignedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProjectApprovedEstimateBaseline {
  estimateVersion: number;
  reviewRoundId: string | null;
  subtotal: number;
  gst: number;
  total: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number;
  roundOffPaise?: number;
  decisionAt: string | null;
  decisionSource: EstimateClientDecisionSource | null;
}

export type AdminProjectEstimateLinkSource =
  | "estimate"
  | "lead"
  | "estimate_and_lead";

export interface AdminProjectEstimateSummary {
  estimationPhase?: "pre" | "post";
  finalEstimateApproved?: boolean;
  designApproved?: boolean;
  quotationApprovalState?: import("../services/quotation-approval-state.service.js").QuotationApprovalState;
  currentQuotationApproved?: boolean;
  requiresClientReapproval?: boolean;
  quotationApprovalSource?: import("../services/quotation-approval-state.service.js").QuotationApprovalSource | null;
  currentQuotationApproval?: Pick<import("../services/quotation-approval-state.service.js").CurrentQuotationApproval,
    "kind" | "reviewRoundId" | "estimateVersion" | "approvedAt"> | null;
  initialEstimateApproval: {
    reviewRoundId: string;
    estimateVersion: number;
    approvedAt: string;
  } | null;
  canAssignDesigner: boolean;
  designerAssignmentBlockedReason: string | null;
  id: string;
  leadId: string;
  projectId: string | null;
  resolvedProjectId: string;
  projectLinkSource: AdminProjectEstimateLinkSource;
  version: number;
  status: string;
  subtotal: number;
  gst: number;
  total: number;
  clientDecisionAt: string | null;
  clientDecisionSource: EstimateClientDecisionSource | null;
  approvedBaseline: AdminProjectApprovedEstimateBaseline | null;
  clientReview: EstimateClientReviewSummary | null;
  hasPendingClientResponseTask: boolean;
  designPlanStatus: string | null;
  designPlanVersion: number;
  designPlanDesigner: { id: string; name: string; email: string } | null;
}

export interface AdminProjectSummary extends ProjectInitiationMetadata {
  estimationWorkflowVersion?: 2 | 3;
  readonly projectNumber?: string | null;
  id: string;
  name: string;
  status: ProjectStatus;
  location: string;
  client: { name: string; email: string; mobile: string };
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  /** Builder / project name captured with the lead. */
  builder: string | null;
  /** Carpet area in square feet. */
  areaSqft: number | null;
  /** Floor plan summary; the file itself is read through the lead's floor plan endpoint using `lead.id`. */
  floorPlan: LeadFloorPlanSummary | null;
  estimator: { id: string; name: string; email: string } | null;
  lead: {
    id: string;
    stage: LeadStage;
    nextAction: string;
    nextActionAt: string;
  } | null;
  estimate: AdminProjectEstimateSummary | null;
  createdAt: string;
}

export interface AdminProjectListInput extends PaginationInput {
  status?: ProjectStatus;
  search?: string;
  sort?: "newest" | "name_asc" | "name_desc";
}

export type AdminProjectStatusCounts = Record<"all" | ProjectStatus, number>;

export interface AdminProjectPage extends PageResult<AdminProjectSummary> {
  statusCounts: AdminProjectStatusCounts;
}
export type NewLeadActivity = LeadActivityRecord;
export type NewLeadStageTransition = LeadStageTransitionRecord;

export interface FloorRecord {
  id: string;
  projectId: string;
  name: string;
  number: string;
  order: number;
  progress: number;
  plannedStartAt: string;
  plannedEndAt: string;
  actualStartAt: string | null;
  actualEndAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DesignStageRecord {
  workflowStageId?: string | null;
  id: string;
  projectId: string;
  floorId: string;
  name: string;
  type: DesignStageType;
  order: number;
  dependencyStageIds: string[];
  createdAt: string;
  updatedAt: string;
}

interface TaskRecordBase {
  id: string;
  projectId: string;
  floorId: string;
  stageId: string;
  title: string;
  description: string;
  order: number;
  ownerId: string;
  plannedStartAt: string;
  originalDeadlineAt: string;
  currentDeadlineAt: string;
  plannedEffort: number | null;
  progress: number;
  dependencyTaskIds: string[];
  latestUpdateAt: string | null;
  wasYellow?: boolean;
  approvalVersion?: number | null;
  approvalStatus?: "approved" | "rejected" | "unapproved" | null;
  revisionCount?: number | null;
  hasReview?: boolean;
  updateEvents?: Array<{ occurredAt: string }>;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type TaskRecord =
  | (TaskRecordBase & { status: "completed"; completedAt: string })
  | (TaskRecordBase & {
      status: Exclude<TaskStatus, "completed">;
      completedAt: null;
    });

export interface TaskChange {
  status?: TaskStatus;
  progress?: number;
  wasYellow?: boolean;
  currentDeadlineAt?: string;
  completedAt?: string | null;
  latestUpdateAt?: string | null;
  description?: string;
}

export interface TaskEventRecord {
  id: string;
  taskId: string;
  actorId: string;
  type: TaskEventType;
  occurredAt: string;
  from: JsonObject;
  to: JsonObject;
  note: string | null;
  createdAt: string;
}

export type NewTaskEvent = Omit<TaskEventRecord, "id" | "createdAt"> & {
  id?: string;
  createdAt?: string;
};

export interface DesignVersionRecord {
  id: string;
  projectId: string;
  floorId: string;
  stageId: string;
  taskId: string | null;
  versionNumber: number;
  originalFilename: string;
  storedFileReference: string;
  mimeType: string;
  sizeBytes: number;
  uploaderId: string;
  uploadedAt: string;
  approvalStatus: ApprovalStatus;
  reviewerId: string | null;
  approvedAt: string | null;
  clientVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export type NewDesignVersion = Omit<
  DesignVersionRecord,
  "id" | "createdAt" | "updatedAt"
> & {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type NewDesignVersionWithAllocatedNumber = Omit<
  NewDesignVersion,
  "versionNumber"
>;

export interface DesignVersionChange {
  approvalStatus?: ApprovalStatus;
  reviewerId?: string | null;
  approvedAt?: string | null;
  clientVisible?: boolean;
}

export interface DesignVersionFilters {
  projectId: string;
  approvalStatus?: ApprovalStatus;
  clientVisible?: boolean;
}

export interface DesignExtractionJobRecord {
  id: string;
  designVersionId: string;
  status: ExtractionStatus;
  attemptCount: number;
  queuedAt: string;
  nextAttemptAt: string | null;
  claimGeneration: number;
  startedAt: string | null;
  completedAt: string | null;
  leaseExpiresAt: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  claimId: string | null;
  workerResultId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewDesignExtractionJob = Omit<
  DesignExtractionJobRecord,
  "nextAttemptAt" | "claimId" | "workerResultId" | "createdAt" | "updatedAt"
> & {
  nextAttemptAt?: string | null;
  claimId?: string | null;
  workerResultId?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export interface DesignSourcePageRecord {
  id: string;
  designVersionId: string;
  pageNumber: number;
  renderedFileReference: string;
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
}

export interface DesignSectionRecord {
  id: string;
  designVersionId: string;
  sourcePageId: string;
  label: string;
  active: boolean;
  source: "ocr" | "manual";
  ocrConfidence: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesignSectionRevisionRecord {
  id: string;
  sectionId: string;
  revisionNumber: number;
  sourcePageId: string;
  crop: CropRect;
  croppedFileReference: string;
  label: string;
  reviewStatus: SectionReviewStatus;
  submittedAt: string | null;
  reviewerId: string | null;
  reviewedAt: string | null;
  rejectionComment: string | null;
  createdAt: string;
}

export interface DesignSectionReviewProgress {
  approved: number;
  rejected: number;
  awaitingReview: number;
  total: number;
}

export interface SectionDecisionResult {
  revision: DesignSectionRevisionRecord;
  extractionStatus: Extract<ExtractionStatus, "submitted" | "changes_requested" | "approved">;
  progress: DesignSectionReviewProgress;
}

export interface ExtractionDraftReplacement {
  jobId: string;
  claimId: string;
  processedAt: string;
  designVersionId: string;
  workerResultId: string;
  sourcePages: DesignSourcePageRecord[];
  sections: Array<{
    section: DesignSectionRecord;
    revision: DesignSectionRevisionRecord;
  }>;
}

export interface EvaluationRecord {
  id: string;
  subjectUserId: string;
  evaluatorUserId: string;
  evaluatorRole: Extract<Role, "super_admin" | "design_manager" | "design_head">;
  periodStartAt: string;
  periodEndAt: string;
  score: number;
  comments: string;
  revisionOf: string | null;
  createdAt: string;
}

export type NewEvaluation = Omit<EvaluationRecord, "id" | "revisionOf" | "createdAt"> & {
  id?: string;
  revisionOf?: string | null;
  createdAt?: string;
};

export interface AuditEventRecord {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  occurredAt: string;
  oldValues: JsonObject;
  newValues: JsonObject;
  reason: string | null;
  createdAt: string;
}

export type NewAuditEvent = Omit<AuditEventRecord, "id" | "reason" | "createdAt"> & {
  id?: string;
  reason?: string | null;
  createdAt?: string;
};

export interface ManagerTreeDesigner {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  title?: string;
}

export interface ManagerTreeNode {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  title?: string;
  designerTotal: number;
  designers: ManagerTreeDesigner[];
}

export interface ProjectHierarchy extends ProjectRecord {
  floors: Array<
    FloorRecord & {
      stages: Array<
        DesignStageRecord & {
          tasks: TaskRecord[];
        }
      >;
    }
  >;
}

export interface TaskFilters {
  projectId?: string;
  floorId?: string;
  stageId?: string;
  ownerId?: string;
}

export interface AuditFilters {
  actorId?: string;
  entityType?: string;
  entityId?: string;
  entityIds?: string[];
  visibleActorIds?: string[];
  visibleTaskIds?: string[];
  sort?: TaskEventSort;
}

export interface PaginationInput {
  limit: number;
  offset: number;
}

export type TaskEventSort = "asc" | "desc";

export interface PageResult<T> {
  items: T[];
  total: number;
}

export interface DashboardPageResult<T> extends PageResult<T> {
  dataQuality: DashboardDataQuality;
}

export type AccessRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

export interface AccessRequestRecord {
  id: string;
  requesterId: string;
  projectId: string;
  module: RequestableProjectModule;
  reason: string;
  status: AccessRequestStatus;
  reviewerId: string | null;
  decisionReason: string | null;
  decisionFingerprint: string | null;
  approvedGrantId: string | null;
  reviewedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectAccessGrantRecord {
  id: string;
  projectId: string;
  userId: string;
  module: ProjectModule;
  source: "access_request" | "direct_assignment" | "admin_initiator";
  accessRequestId: string | null;
  grantedById: string;
  active: boolean;
  grantedAt: string;
  revokedAt: string | null;
  revokedById: string | null;
  revocationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type NewAccessRequest = Pick<
  AccessRequestRecord,
  "requesterId" | "projectId" | "module" | "reason"
> & { id?: string; createdAt: string; updatedAt: string };

export type AccessRequestTransition =
  | {
      status: "approved";
      reviewerId: string;
      decisionReason: null;
      decisionFingerprint: string;
      approvedGrantId: string;
      reviewedAt: string;
      updatedAt: string;
    }
  | {
      status: "rejected";
      reviewerId: string;
      decisionReason: string;
      decisionFingerprint: string;
      approvedGrantId: null;
      reviewedAt: string;
      updatedAt: string;
    }
  | {
      status: "cancelled";
      reviewerId: null;
      decisionReason: null;
      decisionFingerprint: null;
      approvedGrantId: null;
      reviewedAt: null;
      updatedAt: string;
    };

export interface AccessRequestFilters {
  status?: AccessRequestStatus;
  module?: RequestableProjectModule;
}

export type AccessRequestReviewScope =
  | { kind: "global" }
  | { kind: "admin_initiator"; adminId: string };

export type NewProjectAccessGrant = Pick<
  ProjectAccessGrantRecord,
  | "projectId"
  | "userId"
  | "module"
  | "source"
  | "accessRequestId"
  | "grantedById"
> & { id?: string; grantedAt: string; createdAt: string; updatedAt: string };

export interface GrantRevocation {
  revokedAt: string;
  revokedById: string;
  revocationReason: string;
  updatedAt: string;
}

export interface SeedData {
  materialSelectionSources?: MaterialSelectionSource[];
  materialSelectionStates?: MaterialSelectionState[];
  designerAssignmentEvidence?: Array<DesignerAssignmentEvidence & { projectId: string }>;
  designRequirementsSources?: DesignRequirementsSource[];
  designRequirementsStates?: DesignRequirementsState[];
  /** Current assignment projection; production reads the canonical workflow task collection. */
  projectWorkflowAssignments?: Array<{
    id?: string;
    title?: string;
    estimateId?: string;
    version?: number;
    designPlanVersion?: number;
    preparationOnly?: boolean;
    projectId: string;
    kind: import("../domain/project-workflow.js").ProjectWorkflowTaskKind;
    assigneeRole: Role;
    assigneeUserId: string | null;
    supersededAt?: string | null;
    status?: string;
    openedAt?: string;
    dueAt?: string | null;
  }>;
  projectClientInvitations?: ProjectClientInvitationRecord[];
  projectInitiationReceipts?: ProjectInitiationReceipt[];
  projectInitiationDefaults?: ProjectInitiationDefaultsRecord;
  workflowTimelineConfiguration?: WorkflowTimelineConfigurationRecord;
  procurementVendorInvitationSources?: import("../domain/user-invitations.js").ProcurementVendorInvitationSource[];
  vendorWorkInvitationSources?: import("../domain/user-invitations.js").VendorWorkInvitationSource[];
  projectStatusEstimateEvidence?: ProjectStatusEstimateEvidence[];
  projectDesignSignoffs?: DesignSignoffView[];
  designWorkflowStates?: DesignWorkflowState[];
  users: UserRecord[];
  vendorInvitationTargets?: { id: string; status: "active" | "inactive" | "archived" }[];
  userInvitations: UserInvitationRecord[];
  passwordResetRequests?: PasswordResetRequestRecord[];
  leads: LeadRecord[];
  estimateResponsibilities: EstimateResponsibilityRecord[];
  estimateSummaries?: EstimateSummaryRecord[];
  estimateReviewRounds?: WorkflowEstimateApproval[];
  designPlanReviewSources?: WorkflowDesignPlanData[];
  knowledgeUoms?: FurnitureUomRecord[];
  leadActivities: LeadActivityRecord[];
  leadStageTransitions?: LeadStageTransitionRecord[];
  historicalDeals?: HistoricalDealRecord[];
  projects: ProjectRecord[];
  floors: FloorRecord[];
  stages: DesignStageRecord[];
  tasks: TaskRecord[];
  taskEvents: TaskEventRecord[];
  designVersions: DesignVersionRecord[];
  extractionJobs: DesignExtractionJobRecord[];
  sourcePages: DesignSourcePageRecord[];
  designSections: DesignSectionRecord[];
  designSectionRevisions: DesignSectionRevisionRecord[];
  evaluations: EvaluationRecord[];
  auditEvents: AuditEventRecord[];
  accessRequests: AccessRequestRecord[];
  projectAccessGrants: ProjectAccessGrantRecord[];
}

export type NewProject = ProjectRecord;
export type NewUser = Pick<UserRecord, "name" | "email" | "passwordHash" | "role"> &
  Partial<
    Pick<
      UserRecord,
      | "id"
      | "emailNormalized"
      | "mobile"
      | "address"
      | "location"
      | "languagesKnown"
      | "preferredLanguage"
      | "active"
      | "accountKind"
      | "sessionVersion"
      | "managerId"
      | "authorizedClientIds"
      | "vendorId"
      | "avatar"
      | "title"
      | "createdAt"
      | "updatedAt"
    >
  >;
export type NewFloor = FloorRecord;
export type NewDesignStage = DesignStageRecord;
export type NewTask = TaskRecord;

export interface AppRepository {
  findWorkflowTimelineConfiguration(): Promise<WorkflowTimelineConfigurationRecord | null>;
  saveWorkflowTimelineConfiguration(record: WorkflowTimelineConfigurationRecord, expectedVersion: number): Promise<WorkflowTimelineConfigurationRecord>;
  findProjectInitiationDefaults(): Promise<ProjectInitiationDefaultsRecord | null>;
  saveProjectInitiationDefaults(record: ProjectInitiationDefaultsRecord, expectedVersion: number): Promise<ProjectInitiationDefaultsRecord>;
  findSalesInitiatedProject(actor: UserRecord, projectId: string): Promise<AdminProjectSummary | null>;
  findMaterialSelectionSource(projectId: string, lock?: boolean): Promise<MaterialSelectionSource | null>;
  listMaterialSelections(projectId: string): Promise<MaterialSelectionState[]>;
  saveMaterialSelection(state: MaterialSelectionState, expectedVersion: number): Promise<MaterialSelectionState>;
  findDesignRequirementsSource(projectId: string, lock?: boolean): Promise<DesignRequirementsSource | null>;
  findDesignRequirementsState(projectId: string, lock?: boolean): Promise<DesignRequirementsState | null>;
  saveDesignRequirementsState(projectId: string, expectedVersion: number, state: DesignRequirementsState): Promise<DesignRequirementsState>;
  findProjectClientInvitation(projectId: string): Promise<ProjectClientInvitationRecord | null>;
  findProjectClientInvitationByTokenHash(tokenHash: string): Promise<ProjectClientInvitationRecord | null>;
  findLatestProjectClientInvitationIssuedAt(emailNormalized: string): Promise<string | null>;
  saveProjectClientInvitation(record: ProjectClientInvitationRecord, expectedVersion: number): Promise<ProjectClientInvitationRecord>;
  linkProjectClient(projectId: string, emailNormalized: string, clientId: string, updatedAt: string): Promise<void>;
  findProjectInitiationReceipt(id: string): Promise<ProjectInitiationReceipt | null>;
  createProjectInitiationReceipt(receipt: ProjectInitiationReceipt): Promise<void>;
  findVendorInvitationTarget(vendorId: string): Promise<{ id: string; status: "active" | "inactive" | "archived" } | null>;
  findProjectStatusEstimateEvidence(projectId: string): Promise<ProjectStatusEstimateEvidence>;
  findProjectDesignSignoff(projectId: string): Promise<DesignSignoffView>;
  findDesignerAssignmentEvidence(projectId: string, lock?: boolean): Promise<DesignerAssignmentEvidence>;
  findDesignWorkflowSpacePlanningSource(projectId: string, lock?: boolean): Promise<WorkflowSpacePlanningSource | null>;
  findDesignTimezoneAt(projectId: string, at: Date): Promise<string>;
  findProjectEstimationContext(projectId: string, lock?: boolean): Promise<{
    estimateId: string;
    workflowVersion: 2 | 3;
    preApprovedAt: string | null;
    preApproval?: import("../domain/estimation-lifecycle.js").EstimationApprovalReference | null;
    quotationApprovedAt: string | null;
    designStartedAt: string | null;
    designApproval: import("../domain/estimation-lifecycle.js").QuotationDesignApproval | null;
    quotationLocked: boolean;
    furnitureVisitFeeRevision?: boolean;
    furnitureVisitFeeAccepted?: boolean;
    designScopeRevision: number;
    approvedDesignScopeRevision: number | null;
    finalApproval: FinalEstimationApprovalReference | null;
    quotationApprovalState?: import("../services/quotation-approval-state.service.js").QuotationApprovalState;
    currentQuotationApproved?: boolean;
    requiresClientReapproval?: boolean;
    quotationApprovalSource?: import("../services/quotation-approval-state.service.js").QuotationApprovalSource | null;
    currentQuotationApproval?: import("../services/quotation-approval-state.service.js").CurrentQuotationApproval | null;
  } | null>;
  listActiveWorkflowUoms(): Promise<FurnitureUomOption[]>;
  findWorkflowUomsByIdentity(codeNormalized: string, nameNormalized: string): Promise<Array<FurnitureUomOption & { status: "active" | "inactive" }>>;
  createWorkflowUom(input: NewFurnitureUom): Promise<FurnitureUomOption>;
  referenceWorkflowUoms(ids: string[]): Promise<FurnitureUomOption[]>;
  pageSalesDesignHandoffs(ownerId: string, pagination: PaginationInput): Promise<PageResult<SalesDesignHandoffTask>>;
  findHandoffEstimate(scope: { estimateId: string } | { projectId: string }): Promise<HandoffEstimate | null>;
  saveSalesDesignHandoff(estimate: HandoffEstimate, handoff: SalesDesignHandoff): Promise<void>;
  findDesignWorkflowState(projectId: string): Promise<DesignWorkflowState | null>;
  saveDesignWorkflowState(projectId: string, expectedVersion: number, state: DesignWorkflowState, options?: { purpose: "execution_choice" }): Promise<DesignWorkflowState>;
  listDesignWorkflowPaymentProjects(): Promise<ProjectRecord[]>;
  activateCollaborativeExecution(projectId: string, actorId: string, occurredAt: string): Promise<void>;
  acceptFurnitureVisitFee(projectId: string, estimateId: string, actorId: string, eventId: string, at: string): Promise<void>;
  findDesignWorkflowRoomContext(projectId: string, includeEstimateItems?: boolean, includeZeroValueItems?: boolean): Promise<WorkflowEstimateRoomContext | null>;
  findDesignWorkflowRoomOptions(projectId: string): Promise<WorkflowEstimateRoom[]>;
  runInTransaction<T>(
    operation: (repository: AppRepository) => Promise<T>
  ): Promise<T>;
  coordinateClientEmail(emailNormalized: string): Promise<void>;
  findPasswordResetById(id: string): Promise<PasswordResetRequestRecord | null>;
  findPendingPasswordResetByUserId(
    userId: string
  ): Promise<PasswordResetRequestRecord | null>;
  findPendingPasswordResetByTokenHash(
    tokenHash: string
  ): Promise<PasswordResetRequestRecord | null>;
  findLatestPasswordResetIssuedAt(userId: string): Promise<string | null>;
  countPasswordResetsIssuedSince(userId: string, since: string): Promise<number>;
  createPasswordReset(
    input: PasswordResetRequestRecord
  ): Promise<PasswordResetRequestRecord>;
  supersedePasswordReset(
    id: string,
    expectedVersion: number,
    change: SupersedePasswordResetChange
  ): Promise<PasswordResetRequestRecord>;
  completePasswordReset(
    id: string,
    expectedVersion: number,
    expectedGeneration: number,
    expectedTokenHash: string,
    change: CompletePasswordResetChange
  ): Promise<PasswordResetRequestRecord>;
  updatePasswordResetDelivery(
    id: string,
    tokenGeneration: number,
    change: PasswordResetDeliveryChange
  ): Promise<PasswordResetRequestRecord | null>;
  findUserInvitationById(id: string): Promise<UserInvitationRecord | null>;
  findVendorBoundUsers(vendorId: string): Promise<UserRecord[]>;
  findProcurementVendorInvitationSource(sourceIntentId: string, lock?: boolean): Promise<import("../domain/user-invitations.js").ProcurementVendorInvitationSource | null>;
  findVendorWorkInvitationSource(sourceIntentId: string, lock?: boolean): Promise<import("../domain/user-invitations.js").VendorWorkInvitationSource | null>;
  findPendingUserInvitationByEmail(
    emailNormalized: string
  ): Promise<UserInvitationRecord | null>;
  findLatestUserInvitationIssuedAtByEmail(
    emailNormalized: string
  ): Promise<string | null>;
  findPendingUserInvitationByTokenHash(
    tokenHash: string
  ): Promise<UserInvitationRecord | null>;
  pageUserInvitations(
    filters: UserInvitationFilters,
    pagination: PaginationInput,
    now: string
  ): Promise<PageResult<UserInvitationAdminRecord>>;
  hasUnclaimedClientProjectByEmail(emailNormalized: string): Promise<boolean>;
  createUserInvitation(input: NewUserInvitation): Promise<UserInvitationRecord>;
  supersedeUserInvitation(
    id: string,
    expectedVersion: number,
    change: SupersedeUserInvitationChange
  ): Promise<UserInvitationRecord>;
  resendUserInvitation(
    id: string,
    expectedVersion: number,
    change: ResendUserInvitationChange
  ): Promise<UserInvitationRecord>;
  revokeUserInvitation(
    id: string,
    expectedVersion: number,
    change: RevokeUserInvitationChange
  ): Promise<UserInvitationRecord>;
  acceptUserInvitation(
    id: string,
    expectedVersion: number,
    expectedGeneration: number,
    expectedTokenHash: string,
    change: AcceptUserInvitationChange
  ): Promise<UserInvitationRecord>;
  updateUserInvitationDelivery(
    id: string,
    tokenGeneration: number,
    change: InvitationDeliveryChange
  ): Promise<UserInvitationRecord | null>;
  coordinateAuthorizationMutation(): Promise<void>;
  findAccessRequestById(id: string): Promise<AccessRequestRecord | null>;
  findPendingAccessRequest(
    requesterId: string,
    projectId: string,
    module: RequestableProjectModule
  ): Promise<AccessRequestRecord | null>;
  createAccessRequest(input: NewAccessRequest): Promise<AccessRequestRecord>;
  findOrCreatePendingAccessRequest(
    input: NewAccessRequest
  ): Promise<{ record: AccessRequestRecord; created: boolean }>;
  transitionAccessRequest(
    id: string,
    expectedVersion: number,
    change: AccessRequestTransition
  ): Promise<AccessRequestRecord>;
  pageAccessRequestsForRequester(
    requesterId: string,
    filters: AccessRequestFilters,
    pagination: PaginationInput
  ): Promise<PageResult<AccessRequestRecord>>;
  pageAccessRequestsForReview(
    scope: AccessRequestReviewScope,
    filters: AccessRequestFilters,
    pagination: PaginationInput
  ): Promise<PageResult<AccessRequestRecord>>;
  findProjectAccessGrantById(id: string): Promise<ProjectAccessGrantRecord | null>;
  findProjectAccessGrantByAccessRequestId(
    accessRequestId: string
  ): Promise<ProjectAccessGrantRecord | null>;
  findActiveProjectAccessGrant(
    userId: string,
    projectId: string,
    module: ProjectModule
  ): Promise<ProjectAccessGrantRecord | null>;
  listActiveProjectAccessGrants(
    userId: string,
    module: ProjectModule
  ): Promise<ProjectAccessGrantRecord[]>;
  createProjectAccessGrant(
    input: NewProjectAccessGrant
  ): Promise<ProjectAccessGrantRecord>;
  findOrCreateActiveProjectAccessGrant(
    input: NewProjectAccessGrant
  ): Promise<{ record: ProjectAccessGrantRecord; created: boolean }>;
  revokeProjectAccessGrant(
    id: string,
    expectedVersion: number,
    change: GrantRevocation
  ): Promise<ProjectAccessGrantRecord>;
  revokeActiveProjectAccessGrantsForUser(
    userId: string,
    change: GrantRevocation
  ): Promise<ProjectAccessGrantRecord[]>;
  findUserById(id: string): Promise<UserRecord | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  /** Only inside vendor invitation acceptance transaction; never used by ordinary registration. */
  releaseDeletedUserEmailForVendorInvitation(input: {
    invitationId: string;
    expectedInvitationVersion: number;
    emailNormalized: string;
    releasedAt: string;
  }): Promise<{ deletedUserId: string } | null>;
  collectDashboardHeadlineObservation(observedAt: string): Promise<void>;
  listDashboardHeadlineObservations(startAt: string, endAt: string): Promise<DashboardHeadlineObservation[]>;
  readSuperAdminDashboardOverview(input: {
    observedAt: string;
    startAt: string;
    endAt: string;
    previousStartAt: string;
    previousEndAt: string;
    periodDays: SuperAdminDashboardPeriodDays;
  }): Promise<SuperAdminDashboardOverview>;
  pageSuperAdminDashboardProjects(
    observedAt: string,
    filters: DashboardProjectFilters
  ): Promise<DashboardPageResult<DashboardProjectRow>>;
  pageSuperAdminDashboardWorkforce(input: {
    observedAt: string;
    startAt: string;
    endAt: string;
    periodDays: SuperAdminDashboardPeriodDays;
    filters: DashboardWorkforceFilters;
  }): Promise<DashboardPageResult<DashboardWorkforceRow>>;
  readSuperAdminSeatLedger(asOf: string, excludingInvitationId?: string): Promise<import("../domain/super-admin-seats.js").SuperAdminSeatLedger>;
  createUser(input: NewUser, reservationId?: string): Promise<UserRecord>;
  listUsers(): Promise<UserRecord[]>;
  listUsersByIds(ids: string[]): Promise<UserRecord[]>;
  pageUsers(
    filters: UserDirectoryFilters & { visibleRoles: readonly Role[] },
    pagination: PaginationInput
  ): Promise<PageResult<UserRecord>>;
  countActiveUsersByRole(role: Role): Promise<number>;
  summarizeUsers(visibleRoles: readonly Role[]): Promise<UserDirectorySummary>;
  countUserResponsibilities(userId: string): Promise<UserResponsibilityCounts>;
  pageUserResponsibilities(userId: string, query: UserResponsibilityQuery & { currentRole: Role }): Promise<{
    items: UserResponsibilityRow[];
    total: number;
    counts: UserResponsibilityCounts;
    blockingCount: number;
  }>;
  deleteUser(
    userId: string,
    expectedVersion: number,
    change: { deletedAt: string; deletedById: string }
  ): Promise<UserRecord>;
  updateUser(
    userId: string,
    expectedVersion: number,
    change: { role?: Role; active?: boolean; location?: string | null; languagesKnown?: ProjectLanguage[]; preferredLanguage?: ProjectLanguage | null; updatedAt: string }
  ): Promise<UserRecord>;
  updateUserCredentials(
    userId: string,
    expectedVersion: number,
    expectedSessionVersion: number,
    change: { passwordHash: string; updatedAt: string }
  ): Promise<UserRecord>;
  findUserProfilePhotoState(userId: string): Promise<UserProfilePhotoState | null>;
  /** CAS on the profile photo revision; the new photo version equals expectedRevision + 1. */
  setUserProfilePhoto(
    userId: string,
    expectedRevision: number,
    change: { storageKey: string; updatedAt: string }
  ): Promise<UserRecord>;
  /** CAS on the profile photo revision; removes the photo and advances the revision. */
  clearUserProfilePhoto(
    userId: string,
    expectedRevision: number
  ): Promise<UserRecord>;
  pageAllLeads(filters: LeadFilters, pagination: PaginationInput): Promise<PageResult<LeadRecord>>;
  pageLeadsForOwner(ownerId: string, filters: LeadFilters, pagination: PaginationInput): Promise<PageResult<LeadRecord>>;
  findLeadById(id: string): Promise<LeadRecord | null>;
  /**
   * Leads not Won or Lost whose next action was chosen by Sales (initiation or follow-up).
   * Unpaged candidate read for the daily critical list; the overdue rule stays in the domain.
   */
  listOpenLeadsWithSalesNextAction(filter: { ownerId?: string }): Promise<LeadRecord[]>;
  /** Read-only metadata lookup; caller must first authorize each requested project ID. */
  findProjectNumbers(projectIds: readonly string[]): Promise<Map<string, string | null>>;
  createLead(input: NewLead): Promise<LeadRecord>;
  updateLead(id: string, change: LeadChange): Promise<LeadRecord>;
  appendLeadActivity(input: NewLeadActivity): Promise<LeadActivityRecord>;
  listLastLeadReplies(leadIds: string[], through: Date): Promise<Map<string, { occurredAt: string; outcome: "reached" | "asked_for_time" }>>;
  listLeadActivities(leadId: string): Promise<LeadActivityRecord[]>;
  actionEvidence(leadId: string, now: Date): Promise<import("../domain/action-evidence.js").ActionEvidence>;
  appendLeadStageTransition(input: NewLeadStageTransition, evidence?: { salesOwnerId: string | null; initialDueAt?: string; initialActionType?: string; intakeVersion?: number; intakeComplete?: boolean }): Promise<LeadStageTransitionRecord>;
  /** Oldest first. */
  listLeadStageTransitions(leadId: string): Promise<LeadStageTransitionRecord[]>;
  /** Won and Lost leads that have recorded stage history, for benchmarks. */
  listClosedLeadsWithTransitions(): Promise<ClosedLeadWithTransitions[]>;
  /**
   * Current approved contract total, in integer paise, for each project that has a finance bucket.
   * A project without one is absent from the map; no value is inferred.
   */
  listApprovedContractTotalPaiseByProject(projectIds: readonly string[]): Promise<Map<string, number>>;
  /** IDs of every lead in a scored stage, for the daily health recalculation. */
  listScoredStageLeadIds(): Promise<string[]>;
  /** Leads whose stored health band is Red, optionally for one owner. */
  listRedHealthLeads(filter: { ownerId?: string }): Promise<LeadRecord[]>;
  listHistoricalDeals(): Promise<HistoricalDealRecord[]>;
  findHistoricalDealById(id: string): Promise<HistoricalDealRecord | null>;
  createHistoricalDeal(input: HistoricalDealRecord): Promise<HistoricalDealRecord>;
  updateHistoricalDeal(id: string, change: HistoricalDealChange): Promise<HistoricalDealRecord>;
  deleteHistoricalDeal(id: string): Promise<void>;
  listProjectsForUserInModule(
    user: UserRecord,
    module: ProjectModule
  ): Promise<ProjectRecord[]>;
  /** Metadata/progress visibility only; must not supply mutation or priced module scope. */
  pageProjectsForUserRead(user: UserRecord, pagination: PaginationInput): Promise<PageResult<ProjectRecord>>;
  findProjectForUserRead(user: UserRecord, projectId: string): Promise<ProjectRecord | null>;
  listProjectsForDesignerIds(
    designerIds: string[],
    limit?: number
  ): Promise<ProjectRecord[]>;
  pageProjectsForUserInModule(
    user: UserRecord,
    module: ProjectModule,
    pagination: PaginationInput
  ): Promise<PageResult<ProjectRecord>>;
  pageAdminProjects(
    actor: UserRecord,
    input: AdminProjectListInput
  ): Promise<AdminProjectPage>;
  findAdminProject(
    actor: UserRecord,
    projectId: string
  ): Promise<AdminProjectSummary | null>;
  pageActiveEstimatorOptions(
    search: string,
    pagination: PaginationInput
  ): Promise<PageResult<EstimatorOption>>;
  findProjectById(id: string): Promise<ProjectRecord | null>;
  renameProjectName(id: string, name: string, expectedVersion: number, updatedAt: string): Promise<ProjectRecord | null>;
  linkUnclaimedProjectsToClient(
    emailNormalized: string,
    clientId: string,
    updatedAt: string
  ): Promise<ProjectRecord[]>;
  createProject(input: NewProject): Promise<ProjectRecord>;
  createFloor(input: NewFloor): Promise<FloorRecord>;
  createDesignStage(input: NewDesignStage): Promise<DesignStageRecord>;
  createTask(input: NewTask): Promise<TaskRecord>;
  getProjectHierarchy(projectId: string): Promise<ProjectHierarchy | null>;
  getOrganizationTree(): Promise<ManagerTreeNode[]>;
  pageOrganizationManagers(
    pagination: PaginationInput
  ): Promise<PageResult<ManagerTreeNode>>;
  pageActiveManagers(
    search: string,
    pagination: PaginationInput
  ): Promise<PageResult<UserRecord>>;
  pageActiveDesigners(
    pagination: PaginationInput
  ): Promise<PageResult<UserRecord>>;
  pageDesignersForManager(
    managerId: string,
    pagination: PaginationInput
  ): Promise<PageResult<UserRecord>>;
  findTaskById(id: string): Promise<TaskRecord | null>;
  listTasks(filters: TaskFilters): Promise<TaskRecord[]>;
  listTasksForProjectIds(projectIds: string[], limit?: number): Promise<TaskRecord[]>;
  listTasksForOwnerIds(ownerIds: string[], limit?: number): Promise<TaskRecord[]>;
  listFloorsForProjectIds(projectIds: string[]): Promise<FloorRecord[]>;
  listKpiTasksForPeriod(
    ownerIds: string[],
    periodStartAt: string,
    periodEndAt: string,
    limit?: number
  ): Promise<TaskRecord[]>;
  pageKpiTasksForPeriod(
    ownerIds: string[],
    periodStartAt: string,
    periodEndAt: string,
    pagination: PaginationInput
  ): Promise<PageResult<TaskRecord>>;
  /*
   * Operational and worker roles own no design Task rows; their work is
   * ProjectWorkflowTask. These are returned in TaskRecord shape so the KPI
   * scores both task systems through one path. The design-only fields stay
   * absent, which makes those KPI components report "not available" and
   * redistributes their weight rather than scoring a worker at zero.
   */
  listWorkflowKpiTasksForPeriod(
    assigneeUserIds: string[],
    periodStartAt: string,
    periodEndAt: string,
    limit?: number
  ): Promise<TaskRecord[]>;
  updateTask(id: string, expectedVersion: number, change: TaskChange): Promise<TaskRecord>;
  appendTaskEvent(input: NewTaskEvent): Promise<TaskEventRecord>;
  listTaskEvents(taskId: string): Promise<TaskEventRecord[]>;
  listRecentTaskEvents(
    taskIds: string[],
    limit: number
  ): Promise<TaskEventRecord[]>;
  pageTaskEvents(
    taskId: string,
    pagination: PaginationInput,
    sort?: TaskEventSort
  ): Promise<PageResult<TaskEventRecord>>;
  listKpiTaskEventsForPeriod(
    taskId: string,
    actorId: string,
    periodStartAt: string,
    periodEndAt: string
  ): Promise<TaskEventRecord[]>;
  listKpiTaskEventsForTasks(
    taskOwners: Array<Pick<TaskRecord, "id" | "ownerId">>,
    periodStartAt: string,
    periodEndAt: string,
    limit: number
  ): Promise<TaskEventRecord[]>;
  pageKpiTaskEventsForPeriod(
    taskId: string,
    actorId: string,
    periodStartAt: string,
    periodEndAt: string,
    pagination: PaginationInput
  ): Promise<PageResult<TaskEventRecord>>;
  createDesignVersion(input: NewDesignVersion): Promise<DesignVersionRecord>;
  createNextDesignVersion(
    input: NewDesignVersionWithAllocatedNumber
  ): Promise<DesignVersionRecord>;
  findDesignVersionById(id: string): Promise<DesignVersionRecord | null>;
  listDesignVersions(
    projectId: string,
    limit?: number
  ): Promise<DesignVersionRecord[]>;
  listDesignVersionsForTaskIds(
    taskIds: string[],
    limit?: number
  ): Promise<DesignVersionRecord[]>;
  listLatestClientVisibleDesignVersions(projectIds: string[]): Promise<DesignVersionRecord[]>;
  pageDesignVersions(
    filters: DesignVersionFilters,
    pagination: PaginationInput
  ): Promise<PageResult<DesignVersionRecord>>;
  updateDesignVersion(
    id: string,
    change: DesignVersionChange
  ): Promise<DesignVersionRecord>;
  enqueueExtractionJob(input: NewDesignExtractionJob): Promise<DesignExtractionJobRecord>;
  claimExtractionJob(
    now: string,
    leaseExpiresAt: string
  ): Promise<DesignExtractionJobRecord | null>;
  findOldestClaimableExtractionJob(
    now: string
  ): Promise<DesignExtractionJobRecord | null>;
  claimExtractionJobById(
    id: string,
    now: string,
    leaseExpiresAt: string
  ): Promise<DesignExtractionJobRecord | null>;
  renewExtractionJobLease(
    id: string,
    claimId: string,
    now: string,
    leaseExpiresAt: string
  ): Promise<DesignExtractionJobRecord>;
  completeExtractionJob(
    id: string,
    claimId: string,
    completedAt: string
  ): Promise<DesignExtractionJobRecord>;
  failExtractionJob(
    id: string,
    claimId: string,
    failureCode: string,
    failureMessage: string,
    completedAt: string
  ): Promise<DesignExtractionJobRecord>;
  findExtractionJobById(id: string): Promise<DesignExtractionJobRecord | null>;
  findExtractionJobByVersionId(
    designVersionId: string
  ): Promise<DesignExtractionJobRecord | null>;
  listSourcePages(designVersionId: string): Promise<DesignSourcePageRecord[]>;
  findSourcePageById(id: string): Promise<DesignSourcePageRecord | null>;
  replaceExtractionDraft(input: ExtractionDraftReplacement): Promise<void>;
  listDesignSections(designVersionId: string): Promise<DesignSectionRecord[]>;
  findDesignSectionById(id: string): Promise<DesignSectionRecord | null>;
  listSectionRevisions(sectionId: string): Promise<DesignSectionRevisionRecord[]>;
  findSectionRevisionById(id: string): Promise<DesignSectionRevisionRecord | null>;
  createManualSection(input: DesignSectionRecord): Promise<DesignSectionRecord>;
  updateDraftSection(
    id: string,
    change: Partial<
      Pick<DesignSectionRecord, "sourcePageId" | "label" | "active" | "ocrConfidence">
    >,
    expected?: {
      revisionNumber: number;
      statuses: SectionReviewStatus[];
      active?: boolean;
    }
  ): Promise<DesignSectionRecord>;
  createSectionRevision(
    input: DesignSectionRevisionRecord
  ): Promise<DesignSectionRevisionRecord>;
  retryExtractionJob(id: string, queuedAt: string): Promise<DesignExtractionJobRecord>;
  recoverFailedExtractionJob(
    id: string,
    recoveredAt: string
  ): Promise<DesignExtractionJobRecord>;
  submitDesignSectionDrafts(
    designVersionId: string,
    submittedAt: string
  ): Promise<number>;
  decideSubmittedSectionRevision(
    revisionId: string,
    expectedRevisionNumber: number,
    decision: Extract<SectionReviewStatus, "approved" | "rejected">,
    reviewerId: string,
    comment: string | null,
    reviewedAt: string
  ): Promise<SectionDecisionResult>;
  createEvaluation(input: NewEvaluation): Promise<EvaluationRecord>;
  listEvaluationsForSubject(subjectUserId: string): Promise<EvaluationRecord[]>;
  listEvaluationsForSubjectIds(
    subjectUserIds: string[],
    limit?: number
  ): Promise<EvaluationRecord[]>;
  pageEvaluationsForSubject(
    subjectUserId: string,
    pagination: PaginationInput
  ): Promise<PageResult<EvaluationRecord>>;
  appendAuditEvent(input: NewAuditEvent): Promise<AuditEventRecord>;
  listAuditEvents(filters: AuditFilters): Promise<AuditEventRecord[]>;
  pageAuditEvents(
    filters: AuditFilters,
    pagination: PaginationInput
  ): Promise<PageResult<AuditEventRecord>>;
}

export class RepositoryConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryConflictError";
  }
}

export class RepositoryNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryNotFoundError";
  }
}
