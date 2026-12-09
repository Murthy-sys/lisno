import type { DesignSignoffCommand, DesignSignoffView } from "../../../../shared/projects/designSignoff";
import { apiClient } from "../../api/client";
import type { ExecutionChoiceCommand, ExecutionChoiceView } from "../../../../shared/projects/executionChoice";
import type { DesignerHandoffView } from "../../api/types";
import type {
  DesignPlanReviewTask,
  DesignPlanTask,
  DesignerAssignmentOption,
  ProjectWorkflowSectionAssignment,
  ProjectWorkflowTask,
  DesignStageType,
  TaskStatus,
  TaskRisk,
  WorkerAssignmentOption
} from "../../api/types";

export const projectWorkflowKeys = {
  all: ["project-workflow"] as const,
  designerPlans: ["project-workflow", "designer-plans"] as const,
  designerOptions: ["project-workflow", "designer-options"] as const,
  designReviews: (status = "pending") =>
    ["project-workflow", "design-reviews", status] as const,
  projectReviews: (projectId: string) =>
    ["project-workflow", "design-reviews", "project", projectId] as const,
  designWorkflow: (projectId: string) =>
    ["project-workflow", "design-workflow", projectId] as const,
  allFurnitureUoms: () => ["project-workflow", "furniture-uoms"] as const,
  furnitureUoms: (projectId: string) => ["project-workflow", "furniture-uoms", projectId] as const,
  paymentConfirmations: ["project-workflow", "payment-confirmations"] as const,
  operational: ["project-workflow", "operational"] as const,
  workers: ["project-workflow", "workers"] as const,
  projectTasks: (projectId: string) =>
    ["project-workflow", "project-tasks", projectId] as const,
  sectionAssignments: (projectId: string) =>
    ["project-workflow", "section-assignments", projectId] as const
};

export const getDesignerPlanTasks = () =>
  apiClient.get<DesignPlanTask[]>("/designer/design-plan-tasks", { showGlobalLoader: false });

export const getDesignerAssignmentOptions = () =>
  apiClient.get<DesignerAssignmentOption[]>("/admin/designers");

export const assignProjectDesigner = (projectId: string, designerId: string) =>
  apiClient.post<DesignPlanTask>(
    `/admin/projects/${encodeURIComponent(projectId)}/design-assignment`,
    { designerId }
  );

export const getDesignPlanReviewTasks = (
  status: "pending" | "approved" | "changes_requested" | "all" = "pending",
  projectId?: string
) => {
  const query = new URLSearchParams();
  if (status !== "all") query.set("status", status);
  if (projectId) query.set("projectId", projectId);
  return apiClient.get<DesignPlanReviewTask[]>(
    `/admin/design-plan-response-tasks?${query.toString()}`,
    { showGlobalLoader: false }
  );
};

export interface DesignWorkflowTask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  progress: number;
  order: number;
  ownerName: string | null;
  floorName?: string;
  plannedStartAt: string;
  originalDeadlineAt: string;
  currentDeadlineAt: string;
  completedAt: string | null;
  dependencyTaskIds: string[];
  blockedByTaskIds: string[];
  risk: TaskRisk;
}

export interface DesignWorkflowStage {
  id: string;
  name: string;
  type: DesignStageType;
  order: number;
  dependencyStageIds: string[];
  status: TaskStatus | null;
  progress: number | null;
  deadlineAt: string | null;
  deadlineTaskId: string | null;
  tasks: DesignWorkflowTask[];
  sourceStages?: Array<{ id: string; name: string; floorName: string }>;
  instructions?: DesignStageInstructions;
  operational?: DesignStageOperational;
}

export interface DesignStageInstructions {
  objective: string | null;
  owner: string;
  trigger: string;
  start: string;
  completion: string[];
  sla: {
    enabled: boolean;
    bands: Array<{ label: string; description: string; tone: "success" | "warning" | "danger" | "neutral" }>;
    clockOwner: string | null;
    clockRule: string;
    pauseRule: string;
  };
  dependencies: string[];
  clientExperience: string[];
  clientMessage: string | null;
  managerReminders: string[];
  requirements: string[];
}

export type DesignWorkflowActionId =
  | "confirm_initial_payment" | "internal_kickoff_complete" | "sales_calendar_accept"
  | "client_kickoff_request" | "client_kickoff_schedule" | "client_kickoff_complete" | "client_kickoff_checklist_save"
  | "key_collection_schedule" | "keys_handed_over" | "keys_received" | "execution_path_select"
  | "measurement_assign" | "measurement_access_block" | "measurement_access_restore"
  | "measurement_complete" | "furniture_scope" | "furniture_accept"
  | "furniture_upload" | "furniture_proceed" | "furniture_scope_return"
  | "furniture_request" | "furniture_choice" | "furniture_fee_confirm" | "furniture_scope_review"
  | "furniture_dimensions_approve" | "furniture_dimensions_return" | "space_planning_complete";

export type DesignWorkflowHistoricalActionId = DesignWorkflowActionId | "client_kickoff_not_required";

export const isRetiredDesignWorkflowAction = (action: string) => action === "client_kickoff_not_required";

interface FurnitureMeasurementItemBase {
  id: string;
  estimateItemId?: string;
  name: string;
  /** Submitted labels remain unchanged when the Configuration record changes. */
  unit: string;
  uomId?: string;
  uomName?: string;
}

export type FurnitureDimensionItem = FurnitureMeasurementItemBase & (
  | { measurementType?: "dimensions"; length: number; width: number; /** Legacy submissions may include height. */ height?: number }
  | { measurementType: "count"; quantity: number }
);

export interface FurnitureUomOption {
  id: string;
  code: string;
  name: string;
  decimalScale: number;
}

export const getFurnitureUoms = (projectId: string, signal?: AbortSignal) =>
  apiClient.get<FurnitureUomOption[]>(`/projects/${encodeURIComponent(projectId)}/design-workflow/furniture-uoms`, { signal, showGlobalLoader: false });

export const createFurnitureUom = (projectId: string, input: { code: string; name: string; decimalScale: number }) =>
  apiClient.post<{ uom: FurnitureUomOption; reused: boolean }>(`/projects/${encodeURIComponent(projectId)}/design-workflow/furniture-uoms`, input, { showGlobalLoader: false });

export interface FurnitureEstimateItem {
  id: string;
  name: string;
  catalogueId: string;
  specification: string;
  quantity: number;
  uom: string;
  /** Canonical mode from the approved estimate; older responses use dimensions. */
  measurementType?: "count" | "dimensions";
}

export interface FurnitureEstimateRoom {
  id: string;
  name: string;
  /** Valid room length and width from the linked approved estimate, in feet. */
  estimateDimensions?: { lengthFt: number; widthFt: number };
  /** Only actionable approved-value items. Zero-only rooms are present with an empty list; older responses may omit it. */
  estimateItems?: FurnitureEstimateItem[];
}

export interface FurnitureDimensionsSubmission {
  provenance?: "client_self" | "designer_assisted";
  submissionEventId: string;
  revision: number;
  status: "pending" | "changes_requested" | "approved";
  items: FurnitureDimensionItem[];
  submittedAt: string;
  reviewedAt?: string;
  returnReason?: string;
}

export interface DesignWorkflowAction {
  id: DesignWorkflowActionId;
  label: string;
  actor: "designer" | "client" | "sales" | "finance";
  requiresProof: boolean;
  disabledReason?: string;
}

export interface ClientKickoffChecklistView {
  version: number;
  header?: {
    projectId: string;
    clientName: string | null;
    designer: string | null;
    handoffSignedAt: string | null;
    kickoffAt: string | null;
  };
  answers?: Record<string, string | boolean | string[]>;
  designerSignedAt: string | null;
  clientAcknowledgedAt: string | null;
  canEdit?: boolean;
}

export interface DesignStageOperational {
  workflowVersion?: 2 | 3;
  clientFurnitureRequest?: {
    requestEventId?: string;
    requestedById?: string;
    requestedAt?: string;
    roomIds: string[];
    hasFurniture: boolean | null;
    needsAssistance: boolean | null;
    assistanceFeePaise: number | null;
    respondedById?: string;
    respondedAt?: string;
    responseEventId?: string;
  };
  furnitureReview?: {
    status: "confirm_saved" | "update_details" | "source_issue";
    approvedScopeRevision?: number;
    affectedRoomIds: string[];
    currentRooms?: Array<{ id: string; name: string }>;
    reason?: string;
  };
  status: TaskStatus;
  version: number;
  availableActions: DesignWorkflowAction[];
  spacePlanning?: {
    estimateId: string;
    designPlanVersion: number;
    reviewRoundId: string | null;
    totalImages: number;
    approvedImages: number;
    reviewStatus?: "draft" | "awaiting_designer_renders" | "draft_renders" | "awaiting_client_layout_review" | "awaiting_client_render_approval" | "changes_requested" | "approved";
    readyForCompletion: boolean;
    completedAt: string | null;
    /** Legacy completion diagnostics, separate from stage entry/upload blockers. */
    completionBlockingReasons?: string[];
  };
  furniture?: {
    phase: "requirements_pending" | "awaiting_client_acceptance" | "awaiting_dimensions" | "completed"
      | "requirements_changes_requested" | "awaiting_dimension_approval" | "dimension_changes_requested";
    notApplicable: boolean;
    requiredRoomCount: number;
    readyRoomCount: number;
    pendingRoomCount: number;
    /** Exact combined room/dimension submission reviewed by Client acceptance or send-back. */
    requirementsSubmissionEventId?: string;
    evidence?: FurnitureReviewEvidence[];
    scopeReturn?: { reason: string; at: string };
  };
  digitalHandoff?: { eventId: string };
  clientKickoffChecklist?: ClientKickoffChecklistView;
  submittedDocument?: {
    eventId: string;
    filename: string;
    mimeType: string;
    uploadedAt: string;
  };
  timing: {
    state: "waiting" | "scheduled" | "running" | "paused" | "completed" | "not_applicable";
    startsAt: string | null;
    targetAt: string | null;
    originalTargetAt: string | null;
    endsAt: string | null;
    slaAllowanceMs?: number | null;
    nextTransitionAt?: string | null;
    tentative?: boolean;
    unavailableReason?: string;
    remainingMs: number | null;
    band: string | null;
    clockOwner: string | null;
    designerElapsedMs: number;
    clientElapsedMs: number;
  };
  blockingReasons: string[];
  facts: Array<{ label: string; value: string }>;
  rooms?: Array<{ id: string; name: string; required: boolean; hasDimensions: boolean; canProceed: boolean; dimensions?: FurnitureDimensionsSubmission }>;
  reminders?: Array<{ id: string; label: string; dueAt: string }>;
  history: Array<{
    id: string;
    action: string;
    actorName: string;
    actorRole: string;
    onBehalfOfClient: boolean;
    at: string;
    note: string;
    proofAvailable: boolean;
    mediaFiles?: Array<{ id: string; filename: string; mimeType: string; byteSize: number; kind: "image" | "video" }>;
  }>;
}

export interface FurnitureReviewEvidence {
  eventId: string;
  mediaId?: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  source: "site_measurement" | "furniture_requirements" | "furniture_dimensions";
}

export type InitialPaymentStatus = "awaiting_estimate_approval" | "awaiting_payment" | "received";
export interface InitialPaymentDetails {
  workflowVersion?: 2 | 3;
  designStartedAt?: string | null;
  existingReceiptAt?: string | null;
  requiresAttestation?: boolean;
  confirmedAt: string | null;
  canConfirm: boolean;
  version: number;
  status?: InitialPaymentStatus;
  issue?: string;
}

export interface DesignWorkflowView {
  projectId: string;
  projectName: string;
  serverNow: string;
  designerHandoff?: DesignerHandoffView;
  executionChoice?: ExecutionChoiceView;
  /** Canonical project-linked Client Estimate approval; older responses may omit this field. */
  estimateApprovalStatus?: "approved" | "awaiting_approval" | "source_issue";
  /** Client receipt time preserves the server clock when cached data remounts. */
  receivedAt?: number;
  projectStages?: DesignWorkflowStage[];
  initialPayment?: InitialPaymentDetails;
  measurementDesigners?: Array<{ id: string; name: string }>;
  furnitureRooms?: FurnitureEstimateRoom[];
  furnitureScopeIssue?: string;
  notices?: Array<{ id: string; stageId: string; message: string }>;
  floors: Array<{
    id: string;
    name: string;
    number: string;
    order: number;
    stages: DesignWorkflowStage[];
  }>;
}

export const getDesignWorkflow = (projectId: string) =>
  apiClient.get<DesignWorkflowView>(
    `/projects/${encodeURIComponent(projectId)}/design-workflow`,
    { showGlobalLoader: false }
  ).then((workflow) => ({ ...workflow, receivedAt: Date.now() }));

export interface DesignPaymentConfirmation {
  workflowVersion?: 2 | 3;
  existingReceiptAt?: string | null;
  requiresAttestation?: boolean;
  projectId: string;
  projectName: string;
  confirmedAt: string | null;
  version: number;
  status?: InitialPaymentStatus;
  canConfirm?: boolean;
}

export const getDesignPaymentConfirmations = () =>
  apiClient.get<DesignPaymentConfirmation[]>("/design-workflow/payment-confirmations", { showGlobalLoader: false });

export const reconcileDesignPlanScope = (projectId: string, input: { expectedDesignPlanVersion: number; expectedScopeRevision: number }) =>
  apiClient.post<{ designPlanVersion: number; designScopeRevision: number }>(`/projects/${encodeURIComponent(projectId)}/design-plan/reconcile-scope`, input);

export async function performDesignWorkflowAction(input: {
  projectId: string;
  expectedVersion: number;
  action: DesignWorkflowActionId;
  stageId?: string;
  data?: Record<string, unknown>;
  note?: string;
  idempotencyKey: string;
  file?: File | null;
  mediaFiles?: File[];
}, onProgress?: (percent: number) => void): Promise<{ version: number }> {
  if (isRetiredDesignWorkflowAction(input.action)) {
    throw new Error("Client Kick off is mandatory. Refresh the workflow to see the available actions.");
  }
  const { projectId, file, mediaFiles = [], ...payload } = input;
  const path = `/projects/${encodeURIComponent(projectId)}/design-workflow/actions`;
  if (!file && mediaFiles.length === 0) return apiClient.post<{ version: number }>(path, payload, { showGlobalLoader: false });
  const body = new FormData();
  body.set("expectedVersion", String(payload.expectedVersion));
  body.set("action", payload.action);
  body.set("idempotencyKey", payload.idempotencyKey);
  if (payload.stageId) body.set("stageId", payload.stageId);
  if (payload.note) body.set("note", payload.note);
  if (payload.data) body.set("data", JSON.stringify(payload.data));
  if (file) body.set("file", file);
  for (const mediaFile of mediaFiles) body.append("mediaFiles", mediaFile);
  return apiClient.postMultipartWithProgress<{ version: number }>(path, body, onProgress ?? (() => {}), { showGlobalLoader: false });
}

export const saveProjectExecutionChoice = (projectId: string, command: ExecutionChoiceCommand) =>
  performDesignWorkflowAction({ projectId, ...command, data: { ...command.data } });

const downloadWorkflowFile = (path: string, signal?: AbortSignal) => signal
  ? apiClient.getBlob(path, { signal, showGlobalLoader: false })
  : apiClient.getBlob(path);

export const downloadWorkflowActionProof = (projectId: string, eventId: string, signal?: AbortSignal) =>
  downloadWorkflowFile(`/projects/${encodeURIComponent(projectId)}/design-workflow/history/${encodeURIComponent(eventId)}/proof`, signal);

export const downloadWorkflowActionMedia = (projectId: string, eventId: string, mediaId: string, signal?: AbortSignal) =>
  downloadWorkflowFile(`/projects/${encodeURIComponent(projectId)}/design-workflow/history/${encodeURIComponent(eventId)}/media/${encodeURIComponent(mediaId)}`, signal);

export const downloadDesignPlanReviewProof = (roundId: string) =>
  apiClient.getBlob(
    `/admin/design-plan-response-tasks/${encodeURIComponent(roundId)}/proof`
  );

export const downloadDesignPlanReviewAttachment = (
  roundId: string,
  attachmentIndex: number
) => apiClient.getBlob(
  `/admin/design-plan-response-tasks/${encodeURIComponent(roundId)}/attachments/${attachmentIndex}`
);

export const retryDesignPlanReviewEmail = (
  roundId: string,
  expectedVersion: number
) => apiClient.post<DesignPlanReviewTask>(
  `/admin/design-plan-response-tasks/${encodeURIComponent(roundId)}/email/retry`,
  { expectedVersion }
);

export function decideDesignPlanReview(input: {
  roundId: string;
  expectedVersion: number;
  decision: "approve" | "request_changes";
  note: string;
  proof: File;
}, onProgress?: (percent: number) => void) {
  const body = new FormData();
  body.append("expectedVersion", String(input.expectedVersion));
  body.append("decision", input.decision);
  body.append("note", input.note);
  body.append("proof", input.proof);
  if (onProgress) return apiClient.postMultipartWithProgress<DesignPlanReviewTask>(
    `/admin/design-plan-response-tasks/${encodeURIComponent(input.roundId)}/decision`,
    body,
    onProgress,
    { showGlobalLoader: false }
  );
  return apiClient.postMultipart<DesignPlanReviewTask>(
    `/admin/design-plan-response-tasks/${encodeURIComponent(input.roundId)}/decision`,
    body
  );
}

export const getOperationalWorkflowTasks = () =>
  apiClient.get<ProjectWorkflowTask[]>("/workflow-tasks");

export const updateOperationalWorkflowTask = (
  taskId: string,
  version: number,
  progress: number
) => apiClient.patch<ProjectWorkflowTask>(
  `/workflow-tasks/${encodeURIComponent(taskId)}`,
  { version, progress }
);

export const getWorkerAssignmentOptions = () =>
  apiClient.get<WorkerAssignmentOption[]>("/admin/workers");

export const getAdminProjectWorkflowTasks = (projectId: string) =>
  apiClient.get<ProjectWorkflowTask[]>(
    `/admin/projects/${encodeURIComponent(projectId)}/workflow-tasks`
  );

export const getAdminProjectSectionAssignments = (projectId: string) =>
  apiClient.get<ProjectWorkflowSectionAssignment[]>(
    `/admin/projects/${encodeURIComponent(projectId)}/section-assignments`
  );

export const overrideWorkerAssignment = (input: {
  projectId: string;
  taskId: string;
  expectedVersion: number;
  workerId: string | null;
}) => apiClient.post<ProjectWorkflowTask>(
  "/execution/worker-assignments/override",
  input
);

export const overrideSectionWorkerAssignment = (input: {
  projectId: string;
  estimateId: string;
  designPlanVersion: number;
  sourceSectionId: string;
  expectedRevision: string;
  workerId: string | null;
}) => apiClient.post<ProjectWorkflowSectionAssignment>(
  "/execution/section-worker-assignments/override",
  input
);

/** Keep the exact command for recovery if the network result is uncertain. */
export async function signOffDesign(projectId: string, command: DesignSignoffCommand): Promise<DesignSignoffView> {
  const result = await apiClient.post<DesignSignoffView>(`/projects/${encodeURIComponent(projectId)}/design-plan/signoff`, command);
  if (result.projectId !== projectId || result.state !== "signed_off" || !result.signoff ||
    result.signoff.reviewRoundId !== command.expectedReviewRoundId || result.signoff.sourceDigest !== command.expectedSourceDigest) {
    throw new Error("The signoff response could not be verified. Refresh the project to confirm its state.");
  }
  return result;
}
