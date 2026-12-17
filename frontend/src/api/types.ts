import type { CustomCostApprovalReference } from "../../../shared/estimation/estimateCustomCosting";
import type { DesignSignoffView } from "../../../shared/projects/designSignoff";
import type { EstimatePmcPaymentSplit, EstimatePmcPaymentSummary } from "../../../shared/estimation/estimatePmcPaymentSplit";
import type { DesignLayoutRequirements, DesignLayoutType } from "../../../shared/projects/designLayoutRequirements";
import type { LeadFloorPlanSummary, ProjectInitiationMetadata, ProjectLanguage } from "../../../shared/projects/projectInitiation";
import type { LeadActivityTypeKey, LeadFollowUpOutcome, LeadLostReason, LeadNextActionSource, LeadNextActionType, LeadStageHistoryEntry, LeadStageKey } from "../../../shared/leads/leadFollowUp";
import type { LeadBenchmarkComparison, LeadHealth } from "../../../shared/leads/leadHealth";
import type { EstimateProposalMetadata } from "../../../shared/estimation/estimateProposal";
import type { EstimateComponentPricing, ESTIMATE_COMPONENT_PRICING_BASIS } from "../../../shared/estimation/estimateComponentPricing";
import type { EstimateAggregatePricing } from "../../../shared/estimation/estimateAggregatePricing";
import type { EstimateDimensions, EstimateDimensionRule } from "../../../shared/estimation/estimateDimensions";
import type { KnowledgeModeTier } from "../../../shared/knowledge/knowledgeModeTiers";
import type {
  ProjectModule,
  RequestableProjectModule,
  Role,
  WorkerRole
} from "./authorization-contract";

export type { Role } from "./authorization-contract";
export type {
  AssignmentPagination, AssignmentPerson, DesignerAssignmentRequestStatus, DesignerAssignmentClosureReason,
  DesignerSuggestion, DesignerSuggestionsPage, DesignerAssignmentRequestSummary,
  DesignerAssignmentRequestPage, DesignerAssignmentInboxItem, DesignerAssignmentInboxPage,
  CreateDesignerAssignmentRequestInput, CancelDesignerAssignmentRequestInput,
  DecideDesignerAssignmentRequestInput, KeyCollectionAppointmentMode,
  KeyCollectionScheduleData, KeyCollectionAppointmentView, DesignerHandoffView
} from "../../../shared/projects/designerAssignment";

export type WorkflowAssignmentRole = WorkerRole | "procurement" | "site_manager";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  vendorId?: string;
  avatar?: string;
}

export interface AuthPayload {
  token: string;
  user: PublicUser;
}

/** Follows the backend stage list, so a new stage cannot be missed here. */
export type LeadStage = LeadStageKey;
export type LeadActivityType = LeadActivityTypeKey;
export interface Lead extends ProjectInitiationMetadata { estimationWorkflowVersion?: 2 | 3; readonly projectNumber?: string | null; id: string; projectId: string | null; ownerId: string | null; clientName: string; clientEmail: string; clientMobile: string; projectName: string; location: string; cityName?: string | null; cityKey?: string | null; propertyType: string; budgetMin: number | null; budgetMax: number | null; source: string; stage: LeadStage; nextAction: string; nextActionAt: string; builder: string | null; areaSqft: number | null; targetHandoverAt: string | null; notes: string | null; latestActivityAt: string | null; createdAt: string; updatedAt: string;
  /** When the lead entered its current stage; null for leads last moved before stage dates were recorded. */
  stageEnteredAt: string | null; lostReason: LeadLostReason | null; competitorName: string | null; nextActionSource: LeadNextActionSource | null;
  /** Detail responses only, oldest first. */
  stageHistory?: LeadStageHistoryEntry[];
  /** Calculated by the backend. Null or absent when the lead has no score: Won, Lost, Nurture, or nothing recorded yet. */
  health?: LeadHealth | null;
  /** Sales list and detail responses. Null or absent for Won, Lost and Nurture leads, and for a designer. */
  benchmark?: LeadBenchmarkComparison | null;
  /** The stored floor plan, without its storage reference; absent or null when none is stored. */
  floorPlan?: LeadFloorPlanSummary | null; }
/** Fields added with the follow-up log are absent or null on rows recorded before it. */
export interface LeadActivity { id: string; leadId: string; actorId: string; actorName?: string | null; type: LeadActivityType; note: string | null; occurredAt: string; createdAt: string;
  outcome?: LeadFollowUpOutcome | null; nextActionType?: LeadNextActionType | null; nextActionAt?: string | null; stageBefore?: LeadStage | null; stageAfter?: LeadStage | null; lostReason?: LeadLostReason | null; competitorName?: string | null; }

export interface ClientSignupInput {
  name: string;
  email: string;
  mobile: string;
  address?: string;
  password: string;
  passwordConfirmation: string;
}

export type TaskStatus =
  | "not_started"
  | "in_progress"
  | "in_review"
  | "blocked"
  | "completed";

export type RiskLevel = "gray" | "green" | "yellow" | "red";

export interface TaskRisk {
  level: RiskLevel;
  reason: string;
  elapsedRatio: number;
  progressRatio: number;
  forecastCompletion?: string;
}

interface KpiTaskBase {
  id: string;
  plannedStartAt: string;
  currentDeadlineAt: string;
  plannedEffort?: number | null;
  progress: number;
  wasYellow?: boolean;
  approvalVersion?: number | null;
  approvalStatus?: "approved" | "rejected" | "unapproved" | null;
  revisionCount?: number | null;
  hasReview?: boolean;
  updateEvents?: Array<{ occurredAt: string }>;
}

export type KpiTask =
  | (KpiTaskBase & {
      status: "completed";
      completedAt: string;
    })
  | (KpiTaskBase & {
      status: Exclude<TaskStatus, "completed">;
      completedAt?: null;
    });

export interface KpiInput {
  tasks: KpiTask[];
  periodStartAt: string;
  periodEndAt: string;
  now: Date;
}

export type KpiComponentKey =
  | "onTime"
  | "quality"
  | "revisionEfficiency"
  | "updateDiscipline"
  | "workloadCompletion";

export interface KpiComponent {
  key: KpiComponentKey;
  label: string;
  score: number | null;
  configuredWeight: number;
  effectiveWeight: number;
  eligibleCount: number;
  explanation: string;
}

export interface KpiResult {
  score: number;
  components: KpiComponent[];
}

export type ProjectStatus = "planning" | "active" | "on_hold" | "completed";

export type DesignStageType =
  | "internal_kickoff"
  | "client_kickoff"
  | "key_collection"
  | "site_measurement"
  | "existing_furniture_dimensions"
  | "space_planning_tentative_look_feel"
  | "concept_mood_board"
  | "floor_plan"
  | "client_revisions"
  | "final_approval"
  | "design_handoff";

export type TaskEventType =
  | "status_changed"
  | "progress_changed"
  | "note_added"
  | "deadline_revised";

export interface Project {
  readonly projectNumber?: string | null;

  estimationWorkflowVersion?: 2 | 3;
  id: string;
  name: string;
  clientId: string | null;
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  clientAddress: string;
  initiatingDesignerId: string | null;
  assignedEstimatorId: string | null;
  assignedDesignerIds: string[];
  managerId: string | null;
  status: ProjectStatus;
  location: string;
  plannedStartAt: string;
  plannedEndAt: string | null;
  actualStartAt: string | null;
  actualEndAt: string | null;
  createdAt: string;
  updatedAt: string;
  progress?: number;
  designWorkflowStages?: Array<{
    id: string;
    name: string;
    type: DesignStageType;
    order: number;
  }>;
}

export interface Floor {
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

export interface DesignStage {
  id: string;
  projectId: string;
  floorId: string;
  workflowStageId?: string | null;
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

export type ProjectTask = TaskRecord & { risk: TaskRisk };

export interface ProjectHierarchy extends Project {
  floors: Array<
    Floor & {
      stages: Array<
        DesignStage & {
          tasks: ProjectTask[];
        }
      >;
    }
  >;
}

export interface TaskEvent {
  id: string;
  taskId: string;
  actorId: string;
  type: TaskEventType;
  occurredAt: string;
  from: Record<string, unknown>;
  to: Record<string, unknown>;
  note: string | null;
  createdAt: string;
}

export interface PageMetadata {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
}

export interface PageData<T> {
  items: T[];
  pagination: PageMetadata;
}

export interface EstimatorOption {
  id: string;
  name: string;
  email: string;
  title: string | null;
}

export type SalesManagerOption = EstimatorOption;

export interface EstimateClientReviewSummary {
  portalAvailableAt?: string | null;
  id: string;
  sendGeneration: number;
  estimateVersion: number;
  version: number;
  deliveryStatus: "queued" | "sending" | "sent" | "failed" | "disabled";
  deliveryAttemptCount: number;
  deliveredAt: string | null;
  status: "pending" | "approved" | "changes_requested" | "superseded";
}

export interface EstimateClientReviewSnapshot {
  pmcPaymentSummary?: EstimatePmcPaymentSummary;
  proposal?: EstimateProposalMetadata;
  rooms?: readonly Record<string, unknown>[];
  bedroomCount?: number | null;
  scopes?: readonly string[];
  clientName: string;
  projectName: string;
  location: string;
  propertyType: string;
  lineItems: Array<{
    id?: string | null;
    source?: "legacy" | "configuration";
    catalogueId: string;
    roomId?: string;
    roomName: string;
    specification: string | null;
    estimateNotes?: string[];
    clientVisible?: boolean;
    unit: string;
    rate: number | null;
    ratePaise?: number | null;
    taxInclusiveRatePaise?: number | null;
    quantity: number;
    included: boolean;
    amount: number | null;
    amountPaise?: number | null;
    taxInclusiveAmountPaise?: number | null;
    mainBasketId?: string;
    itemType?: "main_line" | "temporary";
    classification?: "standard" | "special";
    customizationType?: "standard" | "custom";
    pricingMode?: "pmc" | "sub_vendor" | "in_house";
    pmcPaymentSplit?: EstimatePmcPaymentSplit;
    pmcVendorPayable?: true;
    modeTier?: KnowledgeModeTier;
    dimensionsMandatory?: boolean;
    dimensionRule?: EstimateDimensionRule | null;
    dimensions?: EstimateDimensions;
    rateSource?: "configuration" | "manual" | "designer_approved";
    customCostApproval?: CustomCostApprovalReference;
    pricingBasis?: typeof ESTIMATE_COMPONENT_PRICING_BASIS;
    componentPricing?: EstimateComponentPricing;
    aggregatePricing?: EstimateAggregatePricing;
    inHouseUsage?: "estimator" | "execution" | null;
    inHousePricingState?: "ready" | "incomplete" | "invalid";
    subBasketId?: string | null;
    mainLineId?: string;
    revisionId?: string;
    uomId?: string;
    uomCode?: string;
    uomDecimalScale?: number;
    mainBasketName?: string;
    subBasketName?: string | null;
    mainLineName?: string;
    uomName?: string;
  }>;
  subtotal: number;
  gst: number;
  total: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number;
  roundOffPaise?: number;
  selectedMainBasketIds?: string[];
  selectedMainBasketClassifications?: Array<{ mainBasketId: string; classification: "standard" | "special" }>;
}

export interface ClientPublishedEstimateReview {
  workflowVersion?: 2 | 3;
  requirementsVersion?: number;
  phase?: "pre" | "post";
  id: string;
  version: number;
  estimateVersion: number;
  sendGeneration: number;
  status: EstimateClientReviewSummary["status"];
  submittedAt: string;
  snapshot: EstimateClientReviewSnapshot;
  requestedItemChange?: { lineId: string; kind: "add" | "edit" };
  decisionNote: string | null;
  decidedAt: string | null;
  canDecide: boolean;
}

export interface EstimateClientFeedback {
  note: string;
  occurredAt: string;
  reviewRoundId: string | null;
}

export interface EstimateClientResponseTaskListItem {
  id: string;
  version: number;
  sendGeneration: number;
  project: { id: string; name: string } | null;
  client: { name: string; email: string };
  estimate: { id: string; version: number; total: number };
  assignedAdmin: { id: string; name: string } | null;
  deliveryStatus: EstimateClientReviewSummary["deliveryStatus"];
  deliveryAttemptCount: number;
  deliveryAttemptedAt: string | null;
  deliveredAt: string | null;
  status: EstimateClientReviewSummary["status"];
  decision: "approve" | "request_changes" | null;
  proofAvailable: boolean;
  createdAt: string;
}

export interface EstimateClientResponseTaskDetail
  extends EstimateClientResponseTaskListItem {
  estimateSnapshot: EstimateClientReviewSnapshot;
  pdf: {
    filename: string;
    mimeType: "application/pdf";
    byteSize: number;
    sha256: string;
  };
  decisionSource: "client_portal" | "admin_proof" | null;
  decisionNote: string | null;
  decidedAt: string | null;
}

export interface EstimateClientResponseDecisionResult {
  estimate: {
    id: string;
    status: string;
    version: number;
    projectId: string | null;
  };
  clientReview: EstimateClientReviewSummary;
}

export type QuotationApprovalState =
  | "initial_current"
  | "revision_draft"
  | "revision_pending_client"
  | "revision_changes_requested"
  | "revision_current"
  | "source_issue";

export type QuotationApprovalSource =
  | "initial_unchanged"
  | "designer_revision";

export interface CurrentQuotationApproval {
  kind: QuotationApprovalSource;
  reviewRoundId: string;
  estimateVersion: number;
  approvedAt: string;
}

export interface CurrentQuotationApprovalStatus {
  quotationApprovalState?: QuotationApprovalState;
  currentQuotationApproved?: boolean;
  requiresClientReapproval?: boolean;
  quotationApprovalSource?: QuotationApprovalSource | null;
  currentQuotationApproval?: CurrentQuotationApproval | null;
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
  estimator: { id: string; name: string; email: string } | null;
  /** Site values captured on the lead; absent on responses from before they were recorded. */
  builder?: string | null;
  areaSqft?: number | null;
  floorPlan?: LeadFloorPlanSummary | null;
  lead: {
    id: string;
    stage: LeadStage;
    nextAction: string;
    nextActionAt: string;
  } | null;
  estimate: {
    estimationPhase?: "pre" | "post";
    finalEstimateApproved?: boolean;
    designApproved?: boolean;
    initialEstimateApproval?: {
      reviewRoundId: string;
      estimateVersion: number;
      approvedAt: string;
    } | null;
    canAssignDesigner?: boolean;
    designerAssignmentBlockedReason?: string | null;
    quotationApprovalState?: QuotationApprovalState;
    currentQuotationApproved?: boolean;
    requiresClientReapproval?: boolean;
    quotationApprovalSource?: QuotationApprovalSource | null;
    currentQuotationApproval?: CurrentQuotationApproval | null;
    id: string;
    leadId: string;
    projectId: string | null;
    resolvedProjectId: string;
    projectLinkSource: "estimate" | "lead" | "estimate_and_lead";
    version: number;
    status: string;
    subtotal: number;
    gst: number;
    total: number;
    clientDecisionAt: string | null;
    clientDecisionSource: "client_portal" | "admin_proof" | null;
    approvedBaseline: {
      estimateVersion: number;
      reviewRoundId: string | null;
      subtotal: number;
      gst: number;
      total: number;
      decisionAt: string | null;
      decisionSource: "client_portal" | "admin_proof" | null;
    } | null;
    designPlanStatus?: DesignPlanStatus | null;
    designPlanVersion?: number;
    designPlanDesigner?: { id: string; name: string; email: string } | null;
    clientReview?: EstimateClientReviewSummary | null;
    hasPendingClientResponseTask?: boolean;
  } | null;
  createdAt: string;
}

export type DesignPlanStatus =
  | "pending_assignment"
  | "assigned"
  | "in_progress"
  | "ready_for_client"
  | "changes_requested"
  | "approved";

export interface DesignPlanTask {
  estimateChangeRequestNote?: string;
  designSignoff?: DesignSignoffView;
  readonly projectNumber?: string | null;

  leadId?: string;
  estimationWorkflowVersion?: 2 | 3;
  quotationApproved?: boolean;
  quotationApprovalState?: QuotationApprovalState;
  currentQuotationApproved?: boolean;
  requiresClientReapproval?: boolean;
  quotationApprovalSource?: QuotationApprovalSource | null;
  currentQuotationApproval?: CurrentQuotationApproval | null;
  canEditQuotation?: boolean;
  scopeReconciliation?: { required: boolean; designScopeRevision: number; approvedDesignScopeRevision: number | null };
  id: string;
  estimateId: string;
  projectId: string;
  projectName: string;
  clientName: string;
  status: DesignPlanStatus;
  designPlanVersion: number;
  rooms: Array<Record<string, unknown>>;
  scopes: string[];
  selectedMainBasketIds?: string[];
  lineItems: Array<{
    source?: "legacy" | "configuration";
    catalogueId: string;
    roomId?: string;
    roomName: string;
    specification: string | null;
    estimateNotes?: string[];
    unit: string;
    quantity: number;
    included: boolean;
    mainBasketId?: string;
    itemType?: "main_line" | "temporary";
    subBasketId?: string | null;
    mainLineId?: string;
    mainBasketName?: string;
    subBasketName?: string | null;
    mainLineName?: string;
    uomName?: string;
  }>;
}

export interface DesignPlanReviewTask {
  id: string;
  estimateId: string;
  projectId: string;
  projectName: string;
  clientName: string;
  designPlanVersion: number;
  status: "pending" | "approved" | "changes_requested" | "withdrawn";
  deliveryStatus: "queued" | "sending" | "sent" | "failed" | "disabled";
  submittedAt: string;
  version: number;
  attachmentNames: string[];
  canDecide?: boolean;
  decision?: {
    action: "approve" | "request_changes";
    source: "client_portal" | "admin_proof" | null;
    performedById: string | null;
    performedByName: string | null;
    performedByRole: Role | null;
    performedAt: string;
    note: string | null;
    onBehalfOfClient: boolean;
    proof: {
      filename: string;
      mimeType: string;
      byteSize: number;
      uploadedAt: string;
    } | null;
  } | null;
}

export interface ProjectWorkflowTask {
  inspection?: { dueDate: string; originalDueDate: string; scopeId?: string; scheduleId?: string; itemName?: string; roomName?: string };
  preparationOnly?: boolean;
  id: string;
  projectId: string;
  projectName: string;
  completionAuthority?: "legacy_staff" | "vendor_client";
  estimateId: string;
  kind:
    | "design_plan_upload"
    | "procurement"
    | "finance"
    | "site_execution"
    | "scheduled_inspection"
    | "trade_execution";
  title: string;
  description: string;
  assigneeRole: Role;
  assignedWorker: {
    id: string;
    name: string;
    email: string;
    role: WorkflowAssignmentRole | "designer";
    active: boolean;
  } | null;
  sourceSectionId: string | null;
  roomName: string | null;
  status: "open" | "in_progress" | "completed";
  progress: number;
  version: number;
  openedAt: string;
  updatedAt: string;
}

export interface ProjectWorkflowSectionAssignment {
  id: string;
  projectId: string;
  projectName: string;
  estimateId: string;
  designPlanVersion: number;
  sourceSectionId: string;
  sectionLabel: string;
  assigneeRole: WorkerRole;
  assignedWorker: {
    id: string;
    name: string;
    email: string;
    role: WorkerRole;
    active: boolean;
  } | null;
  assignmentState: "unassigned" | "assigned" | "mixed";
  status: "open" | "in_progress" | "completed";
  progress: number;
  taskCount: number;
  unfinishedTaskCount: number;
  revision: string;
  updatedAt: string;
}

export interface WorkerAssignmentOption {
  id: string;
  name: string;
  email: string;
  role: WorkflowAssignmentRole;
}

export type FinanceCommitmentReason = "unlinked_procurement_expense" | "invalid_order_source" | "invalid_expense_linkage";
export interface FinanceCommitmentAmounts {
  status: "ready" | "needs_reconciliation";
  reasonCodes: FinanceCommitmentReason[];
  approvedVendorNetPaise: number | null;
  outstandingVendorCommitmentPaise: number | null;
  budgetUsedPaise: number | null;
  availableBudgetPaise: number | null;
}
export interface ProjectFinanceCommitmentBudget extends FinanceCommitmentAmounts {
  clientDirectAssignmentNetPaise?: number;
  utilizationBps: number | null;
  budgetStatus: "over_budget" | "at_risk" | "within_budget" | "no_budget" | null;
  overBudget: boolean | null;
}
export interface PortfolioFinanceCommitmentBudget extends FinanceCommitmentAmounts {
  unresolvedProjectCount: number;
  overBudgetProjectCount: number | null;
}

export interface ProjectFinanceBucket {
  /** Scheduled payments already included in procurement cost, excluding ledger duplicates. */
  vendorExpenses?: {
    amountPaise: number;
    unresolved: boolean;
    payments?: Array<{ transactionId: string; orderId: string; paidAt: string; amountPaise: number }>;
  };
  commitmentBudget?: ProjectFinanceCommitmentBudget;
  quotationReplacementPending?: boolean;
  readonly projectNumber?: string | null;

  baselinePhase?: "pre" | "post";
  originalApprovedContractTotalPaise?: number;
  id: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
  clientId?: string | null;
  clientName?: string | null;
  budgetApprovedAt?: string;
  budgetStatus?: "over_budget" | "at_risk" | "within_budget" | "no_budget";
  budgetUtilizationBps?: number | null;
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  designPlanVersion: number;
  currency: "INR";
  approvedSubtotalPaise: number;
  approvedGstPaise: number;
  approvedContractTotalPaise: number;
  approvedRoundOffPaise?: number;
  targetMarginBps: 2000;
  targetProfitPaise: number;
  costBudgetPaise: number;
  procurementCostPaise: number;
  employeePaymentPaise: number;
  otherExpensePaise: number;
  directSpendPaise: number;
  overheadPaise: number;
  recordedCostPaise: number;
  remainingBudgetPaise: number;
  currentProfitPaise: number;
  currentMarginBps: number | null;
  overBudget: boolean;
  deadlineAt: string | null;
  overdueDays: number;
  deadlineStatus:
    | "unavailable"
    | "on_track"
    | "overdue"
    | "completed_on_time"
    | "completed_late"
    | "completed_date_unknown";
  overdueTaskCount: number;
  status: "pending_design" | "open" | "closed";
  version: number;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFinancePortfolioSummary {
  vendorExpensesUnresolved?: boolean;
  commitmentBudget?: PortfolioFinanceCommitmentBudget;
  projectCount: number;
  approvedContractTotalPaise: number;
  approvedGstPaise: number;
  approvedSubtotalPaise: number;
  targetProfitPaise: number;
  costBudgetPaise: number;
  procurementCostPaise: number;
  employeePaymentPaise: number;
  otherExpensePaise: number;
  directSpendPaise: number;
  overheadPaise: number;
  recordedCostPaise: number;
  remainingBudgetPaise: number;
  currentProfitPaise: number;
  currentMarginBps: number | null;
  overBudgetProjectCount: number;
  overdueProjectCount: number;
  lateCompletedProjectCount: number;
  overdueTaskCount: number;
}

export interface FinanceLedgerEntry {
  id: string;
  bucketId: string;
  projectId: string;
  type: "direct_spend" | "overhead";
  expenseClass: "procurement" | "employee_payment" | "other" | null;
  category: string;
  amountPaise: number;
  incurredAt: string;
  description: string;
  vendor: string | null;
  reference: string | null;
  sourceSectionId: string | null;
  sourceLineItemKey: string | null;
  /* Display names for the two identifiers above; render these, never the ids. */
  sourceSectionLabel: string | null;
  sourceLineItemLabel: string | null;
  supportingDocument: SupportingDocumentSummary | null;
  idempotencyKey: string;
  status: "posted" | "voided";
  version: number;
  createdById: string;
  voidedAt: string | null;
  voidedById: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportingDocumentSummary {
  id: string;
  originalFilename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  createdAt: string;
}

export interface ProcurementEstimateItem {
  key: string;
  source?: "legacy" | "configuration";
  catalogueId: string;
  mainBasketId?: string;
  mainBasketName?: string;
  itemType?: "main_line" | "temporary";
  subBasketId?: string | null;
  mainLineId?: string;
  mainLineName?: string;
  subBasketName?: string | null;
  roomName: string;
  specification: string;
  unit: string;
  quantity: number;
  estimatedAmountPaise: number;
  actualSpendPaise: number;
  expenses: FinanceLedgerEntry[];
}

export interface ProcurementEstimateSection {
  id: string;
  label: string;
  estimatedAmountPaise: number;
  actualSpendPaise: number;
  items: ProcurementEstimateItem[];
}

export interface EstimationPreparationSource {
  workflowVersion: 2 | 3;
  phase: "pre" | "post";
  kind: "approved_pre" | "released_post" | "approved_final";
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  sourceSnapshotId: string;
  sourceDigest: string;
}

export interface WorkOrderIssueReadiness {
  required: boolean;
  canIssue: boolean;
  blockers: string[];
  finalSource: { estimateId: string; estimateVersion: number; estimateReviewRoundId: string } | null;
}

export interface ProcurementProject {
  designSignoff?: DesignSignoffView;
  readonly projectNumber?: string | null;

  preparationSource?: EstimationPreparationSource;
  issueReadiness?: WorkOrderIssueReadiness;
  taskId: string;
  taskVersion: number;
  taskStatus: "open" | "in_progress" | "completed";
  taskProgress: number;
  openedAt: string;
  updatedAt: string;
  projectId: string;
  projectName: string;
  clientName?: string | null;
  estimateId: string;
  estimateVersion: number;
  sections: ProcurementEstimateSection[];
}

export interface ProcurementUomOption {
  id: string;
  code: string;
  name: string;
  decimalScale?: number;
}

export interface ProcurementEstimateSource {
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  sourceSectionId: string;
  sourceLineItemKey: string;
}

export interface ProjectProcurementItem {
  id: string;
  materialSignoffItemKey?: string;
  projectId: string;
  itemName: string;
  brand: string;
  uom: ProcurementUomOption & {
    status: "active" | "inactive" | "archived" | "unavailable";
  };
  vendor: ProcurementVendorReference | null;
  pricePaise: number;
  plannedOrderQuantityMilliUnits?: number | null;
  plannedLineNetPaise?: number | null;
  allocatedWorkPaise?: number | null;
  estimateSource: ProcurementEstimateSource | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectProcurementItemsPage {
  items: ProjectProcurementItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProcurementVendorReference {
  id: string;
  code: string;
  name: string;
  status: "active" | "under_review" | "inactive" | "archived" | "unavailable";
}

export interface ProcurementVendorOption extends ProcurementVendorReference {
  status: "active" | "under_review" | "inactive";
  assignable?: boolean;
  readiness?: {
    inductionApproved: boolean;
    vendorSelfKpiComplete: boolean;
    procurementKpiComplete: boolean;
    profileComplete: boolean;
    physicalAddressVerified: boolean;
  };
}

export interface ProcurementVendorPage {
  items: ProcurementVendorOption[];
  total: number;
  limit: number;
  offset: number;
}

export interface PostFinanceEntryResult {
  entry: FinanceLedgerEntry;
  bucket: ProjectFinanceBucket;
  replayed: boolean;
}

export interface DesignerAssignmentOption {
  id: string;
  name: string;
  email: string;
}

export interface AdminProjectListInput extends PaginationInput {
  status?: ProjectStatus;
  search?: string;
  sort?: "newest" | "name_asc" | "name_desc";
}

export type AdminProjectStatusCounts = Record<ProjectStatus | "all", number>;

export type AdminProjectPage = PageData<AdminProjectSummary> & {
  /** Older API deployments may omit counts; do not infer them from one page. */
  statusCounts?: AdminProjectStatusCounts;
};

export type InitiatedAdminProjectSummary = AdminProjectSummary & {
  lead: NonNullable<AdminProjectSummary["lead"]>;
};

interface InitiateProjectFields extends ProjectInitiationMetadata {
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  projectName: string;
  location?: string;
  cityName?: string | null;
  propertyType: string;
  source?: string;
  budgetMin?: number;
  budgetMax?: number;
  nextAction?: string;
  nextActionAt: string;
}

export type ProjectInitiationDefaults =
  | { version: number; status: "ready"; projectManager: { id: string; name: string } }
  | { version: number; status: "unconfigured" | "unavailable"; projectManager: null };

export type InitiateAdminProjectInput = InitiateProjectFields & { projectManagerDefaultVersion?: number } & (
  | { estimatorId: string; salesManagerId?: never }
  | { salesManagerId?: string; estimatorId?: never }
);

export interface UserDirectoryFilters {
  search?: string;
  role?: Role;
  active?: boolean;
}

export interface PaginationInput {
  limit: number;
  offset: number;
}

export type InvitableRole = Exclude<Role, "client">;

export type UserInvitationPresentationStatus =
  | "pending"
  | "delivery_failed"
  | "expired"
  | "accepted"
  | "revoked"
  | "superseded";

export type UserInvitationDeliveryStatus = "queued" | "sent" | "failed";
export type UserInvitationAction = "resend" | "revoke";

export interface UserInvitationFilters {
  search?: string;
  role?: InvitableRole;
  status?: UserInvitationPresentationStatus;
  deliveryStatus?: UserInvitationDeliveryStatus;
}

export interface CreateUserInvitationInput {
  name: string;
  email: string;
  role: InvitableRole;
  mobile: string;
  location?: string | null;
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
}

export interface UserInvitationInspection {
  name: string;
  email: string;
  role: InvitableRole;
  expiresAt: string;
}

export interface UserInvitationItem {
  id: string;
  name: string;
  email: string;
  role: InvitableRole;
  mobile: string;
  location?: string | null;
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  status: UserInvitationPresentationStatus;
  currentLinkAvailable: boolean;
  availableActions: UserInvitationAction[];
  invitedBy: Pick<PublicUser, "id" | "name" | "email" | "role">;
  issuedAt: string;
  expiresAt: string;
  deliveryStatus: UserInvitationDeliveryStatus;
  deliveryAttemptedAt: string | null;
  sentAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserInvitationPage extends PageData<UserInvitationItem> {
  invitableRoles: InvitableRole[];
  superAdminSeats?: { active: number; reserved: number; limit: 3 };
}

export interface InvitationVersionInput {
  version: number;
}

export interface AcceptUserInvitationInput {
  token: string;
  password: string;
  passwordConfirmation: string;
}

export interface AcceptUserInvitationResult {
  accepted: true;
}

export interface UserDirectoryItem {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  version: number;
  avatar?: string;
  title?: string;
  location?: string | null;
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserDirectorySummary {
  total: number;
  active: number;
  inactive: number;
  roleCount: number;
}

export interface UserDirectoryPage extends PageData<UserDirectoryItem> {
  filterRoles: Role[];
  manageableRoles: Role[];
  summary: UserDirectorySummary;
}

export type UpdateManagedUserInput =
  | { version: number; role: Role; active?: never; location?: never; languagesKnown?: never; preferredLanguage?: never }
  | { version: number; active: boolean; role?: never; location?: never; languagesKnown?: never; preferredLanguage?: never }
  | { version: number; location: string | null; role?: never; active?: never; languagesKnown?: never; preferredLanguage?: never }
  | { version: number; languagesKnown: ProjectLanguage[]; preferredLanguage: ProjectLanguage | null; role?: never; active?: never; location?: never };

export interface DeleteManagedUserInput {
  version: number;
}

export interface ManagedUserDeletionResult {
  userId: string;
  deletedAt: string;
  version: number;
}

export interface UserResponsibilityCounts {
  ownedActiveLeads: number;
  ownedActiveEstimates: number;
  initiatedActiveProjects: number;
  assignedActiveProjects: number;
  managedActiveProjects: number;
  assignedExecutionProjects: number;
  assignedWorkflowTasks: number;
  ownedActiveTasks: number;
  directReports: number;
  linkedClientProjects: number;
  adminInitiatorGrants: number;
}

export interface ManagedUserMutationResult {
  user: UserDirectoryItem;
  revokedGrantCount: number;
  responsibilities: UserResponsibilityCounts;
}

export type UserResponsibilityCategory = keyof UserResponsibilityCounts;
export interface UserResponsibilityQuery {
  destinationRole?: Role;
  limit: number;
  offset: number;
}
export interface UserResponsibilityProject {
  id: string;
  projectNumber: string | null;
  name: string;
  status: string;
  currentStage: { key: string; label: string } | null;
  stageState: "available" | "unavailable";
}
export interface UserResponsibilityRow {
  id: string;
  category: UserResponsibilityCategory;
  sourceType: "lead" | "estimate" | "project" | "task" | "user" | "project_access_grant" | "workflow_task";
  sourceId: string;
  label: string;
  workStatus: string | null;
  workStage: { key: string; label: string } | null;
  projectId: string | null;
  project: UserResponsibilityProject | null;
  contextState: "available" | "unlinked" | "unavailable" | "not_applicable";
  relatedUser: { id: string; name: string } | null;
  blocksRoleChange: boolean;
}
export interface UserResponsibilitiesPage {
  user: { id: string; role: Role; version: number };
  destinationRole: Role | null;
  readAt: string;
  counts: UserResponsibilityCounts;
  blockingCount: number;
  items: UserResponsibilityRow[];
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
}

export interface OwnAccessRequest {
  id: string;
  projectId: string;
  module: RequestableProjectModule;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  decisionReason: string | null;
  reviewedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewAccessRequest extends OwnAccessRequest {
  requester: {
    id: string;
    name: string;
    email: string;
    role: Role;
    active: boolean;
  };
  project: { id: string; resolved: boolean; name: string | null };
  reviewerId: string | null;
  activeGrant: { id: string; version: number; grantedAt: string } | null;
}

export interface ProjectAccessGrant {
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

export interface AccessRequestDecisionResult {
  request: ReviewAccessRequest;
  grant: ProjectAccessGrant | null;
}

export interface AccessRequestListFilters {
  status?: OwnAccessRequest["status"];
  module?: RequestableProjectModule;
}

export interface LinkedPageData<T> extends PageData<T> {
  href: string;
}

export interface KpiTaskRead {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  progress: number;
  currentDeadlineAt: string;
  plannedEffort: number | null;
  risk: TaskRisk;
}

export type RiskCounts = Record<RiskLevel, number>;

export interface KpiProjectAggregate {
  projectId: string;
  totalTasks: number;
  completedTasks: number;
  progress: number;
  riskCounts: RiskCounts;
}

export interface KpiAggregates {
  taskCounts: {
    total: number;
    completed: number;
    active: number;
  };
  riskCounts: RiskCounts;
  effort: {
    planned: number;
    completed: number;
    remaining: number;
    workloadPercentage: number;
  };
  projects: KpiProjectAggregate[];
  recentActivity: Array<{
    taskId: string;
    projectId: string;
    taskTitle: string;
    event: TaskEvent;
  }>;
}

export interface KpiTaskWithEvents extends KpiTaskRead {
  events: LinkedPageData<TaskEvent>;
}

export interface KpiRead {
  userId: string;
  periodStartAt: string;
  periodEndAt: string;
  score: number;
  components: KpiComponent[];
  aggregates: KpiAggregates;
  tasks: PageData<KpiTaskWithEvents>;
}

export interface DesignerSummary {
  user: PublicUser;
  activeProjectCount: number;
  kpi: KpiResult;
  workload: number;
  overdueCount: number;
  yellowRiskCount: number;
  pendingEvaluation: boolean;
  projects: Project[];
  tasks: ProjectTask[];
}

export interface OrganizationDesigner {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  title?: string;
  summary: Omit<DesignerSummary, "user">;
}

export interface OrganizationManager {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  title?: string;
  designers: OrganizationDesigner[];
  summary: {
    teamKpi: KpiResult;
    workload: number;
    redCount: number;
    yellowCount: number;
    evaluationCoverage: number;
  };
}

export interface OrganizationManagerPage
  extends Omit<OrganizationManager, "designers"> {
  designers: PageData<OrganizationDesigner>;
}

export interface Evaluation {
  id: string;
  subjectUserId: string;
  evaluatorUserId: string;
  evaluatorRole: "design_manager" | "design_head" | "super_admin";
  periodStartAt: string;
  periodEndAt: string;
  score: number;
  comments: string;
  revisionOf: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  occurredAt: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
}

export interface UpdateTaskInput {
  version: number;
  status?: TaskStatus;
  progress?: number;
  description?: string;
  note?: string;
}

export interface CreateProjectInput {
  name: string;
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  clientAddress: string;
  assignedDesignerIds: string[];
  managerId: string;
  location: string;
  plannedStartAt: string;
  plannedEndAt: string;
}

export interface ManagerOption {
  id: string;
  name: string;
  email: string;
  mobile?: string;
}

export interface CreateFloorInput {
  name: string;
  number: string;
  order: number;
  plannedStartAt: string;
  plannedEndAt: string;
}

export interface CreateStageInput {
  name: string;
  type: DesignStageType;
  order: number;
}

export interface CreateTaskInput {
  title: string;
  order: number;
  ownerId: string;
  plannedStartAt: string;
  originalDeadlineAt: string;
  plannedEffort?: number;
}

export interface ClientProjectSummary {
  readonly projectNumber?: string | null;

  id: string;
  name: string;
  status: ProjectStatus;
  location: string;
  plannedStartAt: string;
  plannedEndAt: string | null;
  actualStartAt: string | null;
  actualEndAt: string | null;
  createdAt: string;
  updatedAt: string;
  progress: number;
  floorCount: number;
}

export type ApprovalStatus = "draft" | "in_review" | "approved" | "rejected";

export interface DesignVersion {
  id: string;
  projectId: string;
  floorId: string;
  stageId: string;
  taskId: string | null;
  versionNumber: number;
  originalFilename: string;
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
  extractionStatus?: ExtractionStatus | null;
}

export type ClientDesignVersion = Omit<
  DesignVersion,
  "uploaderId" | "reviewerId"
>;

export type ExtractionStatus =
  | "queued"
  | "processing"
  | "designer_review"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "processing_failed";

export type SectionReviewStatus = "draft" | "submitted" | "approved" | "rejected";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesignExtraction {
  extractionStatus: ExtractionStatus;
  pages: DesignSourcePage[];
  sections: DesignSection[];
}

export interface DesignSourcePage {
  id: string;
  designVersionId: string;
  pageNumber: number;
  width: number;
  height: number;
  imageUrl: string;
  createdAt: string;
}

export interface DesignSectionRevision {
  id: string;
  sectionId: string;
  revisionNumber: number;
  sourcePageId: string;
  crop: CropRect;
  label: string;
  reviewStatus: SectionReviewStatus;
  submittedAt: string | null;
  reviewerId: string | null;
  reviewedAt: string | null;
  rejectionComment: string | null;
  createdAt: string;
  imageReference: string;
}

export interface DesignSection {
  id: string;
  designVersionId: string;
  sourcePageId: string;
  label: string;
  active: boolean;
  source: "ocr" | "manual";
  ocrConfidence: number | null;
  createdAt: string;
  updatedAt: string;
  revision: DesignSectionRevision;
  history?: DesignSectionRevision[];
}

export interface DesignSectionReviewItem extends DesignSection {
  versionNumber: number;
  sourcePageUrl: string;
  history: DesignSectionRevision[];
}

export interface DesignSectionReviewProgress {
  approved: number;
  rejected: number;
  awaitingReview: number;
  total: number;
}

export interface DesignSectionReviewData {
  projectId: string;
  progress: DesignSectionReviewProgress;
  sections: DesignSectionReviewItem[];
}

export interface DesignSectionDecisionResult {
  revision: DesignSectionRevision;
  extractionStatus: ExtractionStatus;
  progress: DesignSectionReviewProgress;
}

export type EstimateDesignExtractionStatus =
  | "queued"
  | "processing"
  | "estimator_review"
  | "processing_failed"
  | "submitted"
  | "changes_requested"
  | "approved";

export type EstimateDrawingReviewStatus = "draft" | "submitted" | "approved" | "changes_requested";

export interface AnnotationElementBase {
  id: string;
  color: string;
  strokeWidth: number;
}

export interface AnnotationPoint {
  x: number;
  y: number;
}

export type AnnotationElement =
  | (AnnotationElementBase & {
      type: "ellipse";
      x: number;
      y: number;
      width: number;
      height: number;
    })
  | (AnnotationElementBase & {
      type: "rectangle";
      x: number;
      y: number;
      width: number;
      height: number;
    })
  | (AnnotationElementBase & {
      type: "arrow";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    })
  | (AnnotationElementBase & {
      type: "freehand";
      points: AnnotationPoint[];
    })
  | (AnnotationElementBase & {
      type: "text";
      x: number;
      y: number;
      text: string;
    });

export interface AnnotationDocumentV1 {
  schemaVersion: 1;
  imageWidth: number;
  imageHeight: number;
  elements: AnnotationElement[];
}

export interface EstimateDesignUpload {
  id: string;
  estimateId: string;
  leadId: string;
  originalFilename: string;
  mimeType: "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | "image/tiff" | "image/heic";
  sizeBytes: number;
  uploaderId: string;
  uploadedAt: string;
  extractionStatus: EstimateDesignExtractionStatus;
  failureCode: string | null;
  failureMessage: string | null;
  canRetry: boolean;
  canDelete: boolean;
  deleteBlockedReason?: string;
  purpose: "ordinary" | "drawing_replacement" | "plan_request_replacement";
  requestReplacement: EstimateDesignRequestReplacementSummary | null;
  layoutType?: DesignLayoutType | null;
  originalRenderPdf?: boolean;
  canClassifyLayoutType?: boolean;
  classificationBlockedReason?: string | null;
}

export interface EstimateDesignRequestReplacementSummary {
  requestId: string;
  requestVersion: number;
  sourcePageId: string;
  targetCount: number;
  matches: Array<{
    drawingId: string;
    requestedRevisionId: string;
    detectedTitle: string;
    resultRevisionId: string | null;
    matchReason: "normalized_title" | "mapping_tuple" | null;
    pageNumber: number | null;
  }>;
  ignoredPageNumbers: number[];
  ignoredPageCount: number;
}

export interface EstimateDesignSourcePage {
  id: string;
  uploadId: string;
  pageNumber: number;
  width: number;
  height: number;
}

export type EstimateDesignMappingStatus =
  | "auto_mapped"
  | "estimator_assigned"
  | "misc";

export interface EstimateDesignMappingFields {
  roomId: string | null;
  scopeSectionId: string | null;
  catalogueId: string | null;
  mappingStatus: EstimateDesignMappingStatus;
}

export interface EstimateDesignDrawing extends EstimateDesignMappingFields {
  id: string;
  uploadId: string;
  sourcePageId: string;
  estimateId: string;
  active: boolean;
  verified: boolean;
  detectedTitle: string;
  displayTitle: string;
  source: "ocr" | "manual";
  roomConfidence: number | null;
  scopeConfidence: number | null;
  ocrConfidence: number | null;
  roomEvidence: Array<{ value: string }>;
  scopeEvidence: Array<{ value: string }>;
}

export interface EstimateDesignRevision extends EstimateDesignMappingFields {
  id: string;
  drawingId: string;
  revisionNumber: number;
  sourcePageId: string;
  crop: CropRect;
  label: string;
  reviewStatus: EstimateDrawingReviewStatus;
  submittedAt: string | null;
  reviewerId: string | null;
  reviewedAt: string | null;
  changeSummary: string | null;
  annotationLayerId: string | null;
  annotations: AnnotationDocumentV1 | null;
  replacementUploadId: string | null;
  replacesRevisionId: string | null;
}

export interface EstimateDesignAnnotationDraft {
  id: string;
  revisionId: string;
  version: number;
  annotations: AnnotationDocumentV1;
}

export interface EstimateDesignClientRevision extends EstimateDesignRevision {
  annotationDraft: EstimateDesignAnnotationDraft | null;
}

export interface EstimateDesignApprovalReadiness {
  ready: boolean;
  total: number;
  approved: number;
  awaitingReview: number;
  changesRequested: number;
}

export interface OriginalRenderReview {
  roundId: string;
  designPlanVersion: number;
  filename: string;
  status: "pending" | "approved" | "changes_requested" | "resend_required";
  decisionNote: string | null;
  renderRevisionIds?: string[];
  renderDrawingIds?: string[];
  renderUploadIds?: string[];
  layoutReviewPending?: boolean;
  canStartRenderRecovery?: boolean;
}

export interface EstimateDesignWorkspace {
  uploads: EstimateDesignUpload[];
  pages: EstimateDesignSourcePage[];
  drawings: EstimateDesignDrawing[];
  revisions: EstimateDesignRevision[];
  layoutRequirements?: DesignLayoutRequirements;
  currentRenderDraftUploadId?: string | null;
  originalRenderReview?: OriginalRenderReview | null;
}

export interface EstimateDesignClientWorkspace
  extends Omit<EstimateDesignWorkspace, "revisions"> {
  revisions: EstimateDesignClientRevision[];
  readiness: EstimateDesignApprovalReadiness;
}

export type EstimatePlanPageStatus = "awaiting_review" | "changes_requested" | "revised" | "approved";

export interface EstimatePlanAnnotationDraft {
  id: string;
  sourcePageId: string;
  version: number;
  annotations: AnnotationDocumentV1;
}

export interface EstimatePlanPage {
  id: string;
  uploadId: string;
  pageNumber: number;
  width: number;
  height: number;
  currentRevisionId: string;
  status: EstimatePlanPageStatus;
  thumbnailUrl: string;
  currentImageUrl: string;
  annotationDraft: EstimatePlanAnnotationDraft | null;
  reviewRoundId?: string;
  document?: PlanDocument;
}

export interface PlanDocument {
  sourceUploadId: string;
  originalFilename: string;
  documentId: string | null;
  manifestHash: string;
  status: "not_prepared" | "preparing" | "ready" | "failed" | "blocked";
  pageCount: number;
  pdfUrl: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  layoutType?: DesignLayoutType | null;
}

export interface PlanDocumentWorkspace {
  manifestHash: string;
  readyForSubmission: boolean;
  documents: PlanDocument[];
  reviewRoundId: string | null;
}

export interface EstimatePlanChangeRequest {
  id: string;
  sourcePageId: string;
  version: number;
  summary: string;
  annotations: AnnotationDocumentV1;
  targets: Array<{ drawingId: string; requestedRevisionId: string; status: "open" | "replacement_submitted" | "approved" | "resolved" | "withdrawn"; resolvedByRevisionId: string | null }>;
  unassigned: boolean;
  status: "open" | "resolved" | "withdrawn";
}

export interface EstimatePlanClientWorkspace {
  uploads: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    pageCount: number;
    pages: EstimatePlanPage[];
    layoutType?: DesignLayoutType | null;
  }>;
  pages: EstimatePlanPage[];
  openRequests: EstimatePlanChangeRequest[];
}

export interface EstimatePlanChangeRequestQueueItem {
  id: string;
  estimateId: string;
  uploadId: string;
  sourcePageId: string;
  clientId: string;
  version: number;
  summary: string;
  status: "open" | "resolved" | "withdrawn";
  unassigned: boolean;
  targetCount: number;
  targets: Array<{ drawingId: string; status: "open" | "replacement_submitted" | "approved" | "resolved" | "withdrawn" }>;
  createdAt: string;
}

export interface EstimatePlanChangeRequestDetail extends EstimatePlanChangeRequest {
  currentImageUrl: string;
  resolutionNote: string | null;
  drawingTargets: Array<{ drawingId: string; title: string; latestRevisionId: string; latestRevisionNumber: number; status: "open" | "replacement_submitted" | "approved" | "resolved" | "withdrawn" }>;
  drawingCandidates: Array<{ drawingId: string; title: string; latestRevisionId: string; latestRevisionNumber: number; status: "open" | "replacement_submitted" | "approved" | "resolved" | "withdrawn" | null }>;
}

export interface EstimateDesignDrawingUpdate extends EstimateDesignDrawing {
  revision: EstimateDesignRevision;
}

export interface EstimateDesignQueuedReplacement {
  queued: true;
  upload: EstimateDesignUpload;
}

export type EstimateDesignReplacementResult = EstimateDesignDrawingUpdate | EstimateDesignQueuedReplacement;
export interface ProjectStatusPerson {
  id: string;
  name: string;
  role: Role;
}

export interface ProjectPendingAction {
  id: string;
  stageKey: string;
  stageLabel: string;
  action: string;
  state: "pending" | "scheduled" | "blocked" | "unassigned";
  responsibleRole: Role;
  people: ProjectStatusPerson[];
  scheduledAt: string | null;
  deadlineAt: string | null;
  blocker: string | null;
}

export interface ProjectStatusSummary {
  designSignoff?: DesignSignoffView;
  readonly projectNumber?: string | null;

  projectId: string;
  projectName: string;
  projectStatus: string;
  serverNow: string;
  state: "active" | "scheduled" | "paused" | "completed" | "no_pending" | "unavailable";
  currentStage: { key: string; label: string } | null;
  pendingActions: ProjectPendingAction[];
  issue: string | null;
}
