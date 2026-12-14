import type { WorkflowTimelineBandId } from "./workflow-timelines.js";
import type { ExecutionScheduleConstraints } from "./execution-timing.js";
import type { PmcExecutionPaymentReadiness } from "./pmc-client-payments.js";
import type { VendorMaterialRequirement } from "../domain/material-demand.js";
import type { ExecutionPriority } from "../domain/execution-priority-targets.js";
/** Execution status is separate from the existing immutable Client review lifecycle. */
export type ExecutionStatus = "assigned" | "awaiting_schedule" | "not_started" | "in_progress" | "blocked" | "awaiting_verification" | "site_verified" | "awaiting_client" | "changes_requested" | "client_approved" | "superseded";
export type ExecutionAction = "setup" | "acknowledge" | "propose_schedule" | "confirm_schedule" | "request_schedule_revision" | "report" | "submit" | "verify" | "request_changes" | "hold" | "resume" | "exempt_evidence" | ExecutionReportAction;
export type ExecutionDateMode = "reference" | "schedule" | "unavailable";
export interface ExecutionReferenceDates { startDate: string | null; finishDate: string | null; updatedAt: string; updatedById: string }
export type ExecutionUpdateType = "started" | "progress" | "hold" | "completed";
export interface ExecutionAcknowledgementChecklist {
  version: 1;
  scopeReviewed: true;
  requirementsReviewed: true;
  resourcesPlanned: true;
}
export interface ExecutionAcknowledgementEvidence extends ExecutionAcknowledgementChecklist {
  actorId: string; acknowledgedAt: string; orderId: string; orderRevision: number;
  sourceLineItemKey: string; constraintsVersion: string;
}
export interface ExecutionScheduleProposal {
  startDate: string; finishDate: string; reason: string | null;
  revision?: number; submittedAt?: string; submittedById?: string; constraintsVersion?: string;
  status?: "pending" | "revision_requested";
  revisionRequest?: { actorId: string; requestedAt: string; reason: string } | null;
}
export interface ExecutionCommand {
  action: ExecutionAction;
  checklist?: ExecutionAcknowledgementChecklist;
  constraintsVersion?: string;
  proposalRevision?: number;
  updateType?: ExecutionUpdateType;
  reportId?: string;
  expectedReportRevision?: number;
  expectedVersion: number;
  idempotencyKey: string;
  note?: string;
  reason?: string;
  nextAction?: string;
  progress?: number;
  status?: "not_started" | "in_progress" | "blocked";
  startDate?: string | null;
  finishDate?: string | null;
  reviewDate?: string;
  submissionId?: string;
  imageIds?: string[];
}
export interface ExecutionPolicy {
  projectId: string;
  version: number;
  timezone: string;
  reminderTime: string;
  deadlineTime: string;
  escalationTime: string;
  effectiveDate: string;
}
export interface ExecutionDailyStatus {
  localDate: string;
  dueAt: string | null;
  state: "not_due" | "due" | "on_time" | "late" | "missing" | "exempt";
  reportedAt: string | null;
}
export type ExecutionReportAction = "approve_report" | "query_report" | "reply_report";
export type ExecutionReportReviewState = "pending" | "approved" | "queried" | "reply_pending" | "unreviewed";
export interface ExecutionReportReviewEntry {
  action: ExecutionReportAction;
  actorId: string;
  occurredAt: string;
  note: string;
  imageIds: string[];
  revision: number;
}
export interface ExecutionReportReview {
  state: ExecutionReportReviewState;
  revision: number;
  history: ExecutionReportReviewEntry[];
}
export interface ExecutionReport extends ExecutionVendorReport {
  imageIds: string[];
  review: ExecutionReportReview;
  allowedActions: ExecutionReportAction[];
}
export interface ExecutionReportQuery {
  limit?: number;
  offset?: number;
  state?: ExecutionReportReviewState | "open";
  reportId?: string;
}
export interface ExecutionReportPage { items: ExecutionReport[]; total: number; limit: number; offset: number }
export interface ExecutionProjectCalculation {
  state: "scheduled" | "awaiting_start" | "review_required";
  provenance: "activation" | "historical_recovery" | "approved_preview";
  estimateId: string; estimateVersion: number; estimateReviewRoundId: string | null;
  configurationVersion: number; band: WorkflowTimelineBandId; column: number;
  executionBaseWorkdays: number; maximumExecutionWorkdays: number; designWorkdays: number | null; startedAt: string | null;
}
/** Current saved-configuration estimate only; never scheduling authority. */
export interface ExecutionDurationEstimate {
  status: "ready" | "tentative" | "unavailable";
  workdays: number | null;
  reason: string | null;
  calculation: Omit<ExecutionProjectCalculation, "state" | "provenance" | "startedAt"> | null;
}
export interface ExecutionProjectDeadline {
  calculation?: ExecutionProjectCalculation | null;
  date: string | null;
  status: "ready" | "tentative" | "unavailable";
  timezone: string;
  workdays: number | null;
  reason: string | null;
}
export interface ExecutionVendorReport {
  imageIds?: string[];
  review?: ExecutionReportReview;
  allowedActions?: ExecutionReportAction[];
  updateType?: ExecutionUpdateType;
  eventId: string;
  executionRound: number;
  reportedAt: string;
  note: string;
  reason: string | null;
  nextAction: string | null;
  progress: number;
  status: "not_started" | "in_progress" | "blocked";
}
export interface ExecutionProjectMetadata {
  executionDeadline?: ExecutionProjectDeadline;
  readonly projectNumber?: string | null;

  id: string;
  name: string;
  status: "planning" | "active" | "on_hold" | "completed";
  completionAuthority: "legacy_staff" | "vendor_client";
}
export interface ExecutionWork {
  dateMode: ExecutionDateMode;
  referenceDates: ExecutionReferenceDates | null;
  reportReviewCounts?: { pending: number; queried: number; replyPending: number };
  executionDeadline?: ExecutionProjectDeadline;
  paymentReadiness?: PmcExecutionPaymentReadiness;
  materialRequirements?: readonly VendorMaterialRequirement[];
  readonly projectNumber?: string | null;

  id: string;
  projectId: string;
  projectName: string;
  vendorId: string;
  vendorName: string;
  orderId: string;
  orderNumber: string;
  orderRevision: number;
  lineId: string;
  sourceLineItemKey: string;
  itemName: string;
  roomName: string;
  description: string;
  scopeType: string | null;
  mainBasketId: string | null;
  mainBasketName: string | null;
  subBasketId: string | null;
  subBasketName: string | null;
  mainLineId: string | null;
  sourceAvailable: boolean;
  quantityMilliUnits: number | null;
  uomCode: string | null;
  originalTargetDate: string | null;
  priorityDeadline?: { priority: ExecutionPriority; startedAt: string; originalDueAt: string; timezone: string; completedAt: string | null;
    status: "on_track" | "overdue" | "completed_on_time" | "completed_late" } | null;
  timezone: string;
  tracking: "setup_required" | "tracked" | "legacy_review";
  legacyStatus: string;
  version: number;
  executionRound: number;
  status: ExecutionStatus;
  progress: number;
  latestNote: string;
  latestReportAt: string | null;
  latestVendorReport: ExecutionVendorReport | null;
  acknowledgedAt: string | null;
  acknowledgementChecklist?: ExecutionAcknowledgementEvidence | null;
  scheduleConstraints?: ExecutionScheduleConstraints;
  proposedSchedule: ExecutionScheduleProposal | null;
  schedule: { startDate: string; finishDate: string; revision: number; confirmedAt: string; confirmedById: string } | null;
  reportingStartsOn: string | null;
  hold: { reason: string; startedAt: string; reviewDate: string } | null;
  submission: { id: string; submittedAt: string; note: string; imageIds: string[]; version: number } | null;
  verification: { id: string; verifiedAt: string; verifiedById: string; executionRound: number } | null;
  evidenceExemption: { reason: string; grantedById: string } | null;
  imageIds: string[];
  daily: ExecutionDailyStatus;
  flags: string[];
  nextOwner: "vendor" | "site_manager" | "program_manager" | "client" | "super_admin" | "none";
  allowedActions: ExecutionAction[];
  canSubmitToClient: boolean;
}
export interface ExecutionHistoryEvent {
  dateMode?: ExecutionDateMode;
  referenceDates?: ExecutionReferenceDates | null;
  updateType?: ExecutionUpdateType;
  id: string;
  assignmentId: string;
  action: string;
  actorId: string;
  acknowledgementChecklist?: ExecutionAcknowledgementEvidence | null;
  proposalRevision?: number | null;
  constraintsVersion?: string | null;
  occurredAt: string;
  executionRound: number;
  localDate: string;
  note: string;
  reason: string | null;
  nextAction: string | null;
  startDate: string | null;
  finishDate: string | null;
  reviewDate: string | null;
  progress: number | null;
  status: string | null;
}
export interface ExecutionCounts {
  total: number;
  open: number;
  reported: number;
  verified: number;
  clientAccepted: number;
  missing: number;
  blocked: number;
  overdue: number;
  awaitingVerification: number;
  setupRequired: number;
}
export type VendorExecutionSort = "due_asc" | "due_desc" | "work_name_asc";
export interface VendorExecutionSummary { total: number; inProgress: number; acknowledged: number; scheduled: number }
export interface ExecutionQuery { sort?: VendorExecutionSort; limit?: number; offset?: number; q?: string; vendorId?: string; status?: string; flag?: string }
export interface ExecutionPortfolioQuery extends ExecutionQuery { projectScope?: "current" | "all" }
export interface ExecutionPage { vendorSummary?: VendorExecutionSummary; unissuedPriorityDeadlines?: Array<{ id: string; mainLineId: string; sourceLineItemKey: string; itemName: string; roomName: string; priorityDeadline: NonNullable<ExecutionWork["priorityDeadline"]> }>; project: ExecutionProjectMetadata | null; projectCounts: ExecutionCounts | null; items: ExecutionWork[]; total: number; limit: number; offset: number; counts: ExecutionCounts; policy: ExecutionPolicy | null; canManagePolicy: boolean }
export interface ExecutionHistoryPage { items: ExecutionHistoryEvent[]; total: number; limit: number; offset: number }
export interface ExecutionProjectSummary {
  readonly projectNumber?: string | null;
 id: string; name: string; status: string; counts: ExecutionCounts }
export interface ExecutionDeliveryHealth {
  schedulerEnabled: boolean; accessDeliveryEnabled: boolean; lastSchedulerSuccessAt: string | null;
  lastSchedulerFailureCode: string | null; pendingEmails: number; failedEmails: number;
}
export interface ExecutionPortfolio { items: ExecutionProjectSummary[]; total: number; limit: number; offset: number; deliveryHealth?: ExecutionDeliveryHealth | null }
export interface ExecutionNotificationDto {
  reportTargets?: Array<{ assignmentId: string; reportId: string }>;
  id: string;
  projectId: string;
  projectName: string;
  kind: "daily_reminder" | "daily_escalation" | "access_blocked" | "verification_pending" | "schedule_proposed" | "schedule_approved" | "schedule_revision_requested" | "report_pending" | "report_approved" | "report_queried" | "report_replied";
  title: string;
  assignmentIds: string[];
  createdAt: string;
  readAt: string | null;
  deliveryStatus: string;
}
export interface ExecutionNotificationPage { items: ExecutionNotificationDto[]; total: number; unreadCount: number; limit: number; offset: number }

export interface VendorProjectsQuery { q?: string; activity?: "all" | "active"; limit?: number; offset?: number }
export interface VendorProjectSummary { projectId: string; projectName: string; projectNumber: string | null; workCount: number; counts: ExecutionCounts }
export interface VendorProjectsPage { items: VendorProjectSummary[]; total: number; limit: number; offset: number }
export interface VendorProjectDetail { project: VendorProjectSummary; items: ExecutionWork[]; total: number; limit: number; offset: number }
