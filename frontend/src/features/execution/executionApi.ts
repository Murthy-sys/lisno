import type { PmcExecutionPaymentReadiness } from "../pmc-payments/pmcPaymentTypes";
import type { VendorMaterialRequirement } from "../../../../shared/knowledge/materialConfigurationEngine";
import { apiClient } from "../../api/client";

/** Execution status is separate from the existing immutable Client review lifecycle. */
export type ExecutionStatus = "assigned" | "awaiting_schedule" | "not_started" | "in_progress" | "blocked" | "awaiting_verification" | "site_verified" | "awaiting_client" | "changes_requested" | "client_approved" | "superseded";
export type ExecutionAction = "setup" | "acknowledge" | "propose_schedule" | "confirm_schedule" | "request_schedule_revision" | "report" | "submit" | "verify" | "request_changes" | "hold" | "resume" | "exempt_evidence" | ExecutionReportAction;
export type VendorUpdateType = "started" | "progress" | "hold" | "completed";
export interface ExecutionChecklist {
  version: 1;
  scopeReviewed: true;
  requirementsReviewed: true;
  resourcesPlanned: true;
}
export interface ExecutionScheduleConstraints {
  version: string;
  status: "ready" | "tentative" | "unavailable";
  timezone: string;
  earliestStartDate: string | null;
  priorityDueDate: string | null;
  calculatedProjectDueDate: string | null;
  plannedProjectDueDate: string | null;
  latestFinishDate: string | null;
  workdays: number | null;
  blockers: string[];
}
export interface ExecutionAcknowledgementEvidence extends ExecutionChecklist {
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
  checklist?: ExecutionChecklist;
  constraintsVersion?: string;
  proposalRevision?: number;
  updateType?: VendorUpdateType;
  action: ExecutionAction;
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
export type { ExecutionProjectDeadline, ExecutionDurationEstimate } from "../../../../shared/projects/executionDeadline";
import type { ExecutionProjectDeadline } from "../../../../shared/projects/executionDeadline";
export interface ExecutionVendorReport {
  imageIds?: string[];
  review?: ExecutionReportReview;
  allowedActions?: ExecutionReportAction[];
  updateType?: VendorUpdateType | null;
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
export interface ExecutionPriorityDeadline {
  priority: "p1" | "p2" | "p3";
  originalDueAt: string;
  timezone: string;
  startedAt: string;
  completedAt: string | null;
  status: "on_track" | "overdue" | "completed_on_time" | "completed_late";
}

export interface UnissuedPriorityDeadline {
  id: string;
  mainLineId: string;
  sourceLineItemKey: string;
  itemName: string;
  roomName: string;
  priorityDeadline: ExecutionPriorityDeadline;
}

export interface ExecutionReferenceDates {
  startDate: string | null; finishDate: string | null; updatedAt: string; updatedById: string;
}
export interface ExecutionWork {
  dateMode: "reference" | "schedule" | "unavailable";
  referenceDates: ExecutionReferenceDates | null;
  reportReviewCounts?: { pending: number; queried: number; replyPending: number };
  executionDeadline?: ExecutionProjectDeadline;
  materialRequirements?: readonly VendorMaterialRequirement[];
  priorityDeadline?: ExecutionPriorityDeadline | null;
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
  proposedSchedule: ExecutionScheduleProposal | null;
  acknowledgementChecklist?: ExecutionAcknowledgementEvidence | null;
  scheduleConstraints?: ExecutionScheduleConstraints | null;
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
  paymentReadiness?: PmcExecutionPaymentReadiness;
  allowedActions: ExecutionAction[];
  canSubmitToClient: boolean;
}
export interface ExecutionHistoryEvent {
  dateMode?: "reference" | "schedule" | "unavailable";
  referenceDates?: ExecutionReferenceDates | null;
  updateType?: VendorUpdateType | null;
  id: string;
  assignmentId: string;
  action: string;
  actorId: string;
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
export interface VendorExecutionSummary { total: number; inProgress: number; acknowledged: number; scheduled: number }
export interface ExecutionQuery { sort?: "due_asc" | "due_desc" | "work_name_asc"; limit?: number; offset?: number; q?: string; vendorId?: string; status?: string; flag?: string }
export interface ExecutionPortfolioQuery extends ExecutionQuery { projectScope?: "current" | "all" }
export interface ExecutionPage { vendorSummary?: VendorExecutionSummary; project: ExecutionProjectMetadata | null; projectCounts: ExecutionCounts | null; items: ExecutionWork[]; total: number; limit: number; offset: number; counts: ExecutionCounts; policy: ExecutionPolicy | null; canManagePolicy: boolean; unissuedPriorityDeadlines?: UnissuedPriorityDeadline[] }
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


export interface VendorProjectsQuery { q?: string; activity?: "all" | "active"; limit?: number; offset?: number; }
export interface VendorProjectSummary { projectId: string; projectName: string; projectNumber: string | null; workCount: number; counts: ExecutionCounts; }
export interface VendorProjectsPage { items: VendorProjectSummary[]; total: number; limit: number; offset: number; }
export interface VendorProjectPage { project: VendorProjectSummary; items: ExecutionWork[]; total: number; limit: number; offset: number; }

export const executionKeys = {
  all: ["execution"] as const,
  vendorProjects: (identity: string, query: VendorProjectsQuery = {}) => ["execution", "vendor-projects", identity, query] as const,
  vendorProject: (identity: string, id: string, query: ExecutionQuery = {}) => ["execution", "vendor-project", identity, id, query] as const,
  vendorDetail: (identity: string, projectId: string, id: string) => ["execution", "vendor-detail", identity, projectId, id] as const,
  mine: (query: ExecutionQuery = {}, signal?: AbortSignal) => ["execution", "mine", query] as const,
  project: (id: string, query: ExecutionQuery = {}, signal?: AbortSignal) => ["execution", "project", id, query] as const,
  projects: (query: ExecutionPortfolioQuery = {}, signal?: AbortSignal) => ["execution", "projects", query] as const,
  detail: (id: string, signal?: AbortSignal) => ["execution", "detail", id] as const,
  history: (id: string, query: ExecutionQuery = {}, signal?: AbortSignal) => ["execution", "history", id, query] as const,
  reports: (id: string, query: ExecutionReportQuery = {}, identity = "") => ["execution", "reports", id, identity, query] as const,
  policy: (id: string, signal?: AbortSignal) => ["execution", "policy", id] as const,
  notifications: ["execution", "notifications"] as const
};
const idPath = (id: string) => encodeURIComponent(id);
const queryString = (query: ExecutionQuery | ExecutionReportQuery = {}) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value));
  return params.size ? `?${params.toString()}` : "";
};
export type ExecutionPolicyInput = Omit<ExecutionPolicy, "projectId" | "version"> & {expectedVersion:number;idempotencyKey:string;reason:string};
export const executionApi = {
  vendorProjects: (query: VendorProjectsQuery = {}, signal?: AbortSignal) => apiClient.get<VendorProjectsPage>(`/vendor/projects${queryString(query)}`, { showGlobalLoader: false, signal }),
  vendorProject: (id: string, query: ExecutionQuery = {}, signal?: AbortSignal) => apiClient.get<VendorProjectPage>(`/vendor/projects/${idPath(id)}${queryString(query)}`, { showGlobalLoader: false, signal }),
  mine: (query: ExecutionQuery = {}, signal?: AbortSignal) => apiClient.get<ExecutionPage>(`/vendor/work/execution${queryString(query)}`, { showGlobalLoader: false, signal }),
  project: (id: string, query: ExecutionQuery = {}, signal?: AbortSignal) => apiClient.get<ExecutionPage>(`/projects/${idPath(id)}/execution${queryString(query)}`, { showGlobalLoader: false, signal }),
  projects: (query: ExecutionPortfolioQuery = {}, signal?: AbortSignal) => apiClient.get<ExecutionPortfolio>(`/execution/projects${queryString(query)}`, { showGlobalLoader: false, signal }),
  detail: (id: string, signal?: AbortSignal, projectId?: string) => apiClient.get<ExecutionWork>(`/execution/work/${idPath(id)}${projectId ? `?projectId=${idPath(projectId)}` : ""}`, { showGlobalLoader: false, signal }),
  history: (id: string, query: ExecutionQuery = {}, signal?: AbortSignal) => apiClient.get<ExecutionHistoryPage>(`/execution/work/${idPath(id)}/history${queryString(query)}`, { showGlobalLoader: false, signal }),
  reports: (id: string, query: ExecutionReportQuery = {}, signal?: AbortSignal) => apiClient.get<ExecutionReportPage>(`/execution/work/${idPath(id)}/reports${queryString(query)}`, { showGlobalLoader: false, signal }),
  vendorCommand: (id: string, input: ExecutionCommand) => apiClient.post<ExecutionWork>(`/vendor/work/${idPath(id)}/execution`, input),
  staffCommand: (projectId: string, id: string, input: ExecutionCommand) => apiClient.post<ExecutionWork>(`/projects/${idPath(projectId)}/execution/${idPath(id)}`, input),
  policy: (id: string, signal?: AbortSignal) => apiClient.get<ExecutionPolicy>(`/projects/${idPath(id)}/execution-policy`, { showGlobalLoader: false, signal }),
  savePolicy: (id: string, input: ExecutionPolicyInput) => apiClient.put<ExecutionPolicy>(`/projects/${idPath(id)}/execution-policy`, input),
  notifications: (query: Pick<ExecutionQuery, "limit" | "offset"> = {}, signal?: AbortSignal) => apiClient.get<ExecutionNotificationPage>(`/execution/notifications${queryString(query)}`, { showGlobalLoader: false, signal }),
  readNotification: (id: string, signal?: AbortSignal) => apiClient.post<{readAt:string}>(`/execution/notifications/${idPath(id)}/read`, {}, { signal })
};
