import { readDesignSignoff } from "./design-signoff.service.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { ProjectModel } from "../models/Project.js";
import { isDesignLayoutType, originalRenderPdfAttachment, submittedRenderScope, type ClassifyDesignLayoutCommand, type DesignLayoutRequirements, type DesignLayoutType } from "../contracts/design-layout-requirements.js";
import { assertDesignLayoutSubmission, classifyExistingDesignLayout, layoutClassificationAvailability, loadDesignLayoutState, projectDesignLayoutRequirements, requireReplacementLayout, uploadLayoutType, validateDesignLayoutUpload } from "./design-layout-requirements.service.js";
import { isCollaborativeEstimate } from "../domain/estimation-lifecycle.js";
import { fenceCollaborativeEstimate } from "./estimate-collaboration-policy.service.js";
import { requireEstimateClientMembership } from "./estimate-collaboration-policy.service.js";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

import mongoose from "mongoose";
import sharp, { type Metadata } from "sharp";
import type { PreparedPlanDocuments } from "../contracts/estimate-plan-document.js";
import { createEstimatePlanDocumentService, type EstimatePlanDocumentService } from "./estimate-plan-document.service.js";
import {
  deriveEstimateDesignUploadPurpose,
  isEstimateDesignEditable,
  matchPlanRequestReplacementPages,
  normalizeEstimateDesignTitle,
  PlanRequestReplacementMatchError,
  type AnnotationDocumentV1,
  type EstimateDesignExtractionStatus,
  type EstimateDesignUploadPurpose,
  type PlanRequestReplacementTargetSnapshot
} from "../domain/estimate-design.js";
import {
  assertEstimateDesignMapping,
  assignEstimateItem as resolveEstimateItemAssignment,
  autoMapDrawingTitle,
  InvalidEstimateDesignAssignmentError,
  mappingContextForEstimate
} from "../domain/estimate-design-mapping.js";
import { normalizeEmail } from "../domain/email.js";
import type { ExtractionRetryPolicy } from "../domain/extraction-lifecycle.js";
import { estimateScopeCatalogue } from "../domain/estimate-scope-catalogue.js";
import { projectAnnotationToCrop } from "../domain/estimate-plan-review.js";
import { planDocumentContentRect, resolveDrawingPlacement } from "../domain/estimate-plan-document.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import { EstimateDesignDrawingModel } from "../models/EstimateDesignDrawing.js";
import { EstimateDesignAnnotationDraftModel } from "../models/EstimateDesignAnnotationDraft.js";
import { EstimateDesignExtractionJobModel } from "../models/EstimateDesignExtractionJob.js";
import { EstimateDesignRevisionModel } from "../models/EstimateDesignRevision.js";
import { EstimateDesignSourcePageModel } from "../models/EstimateDesignSourcePage.js";
import { EstimateDesignUploadModel } from "../models/EstimateDesignUpload.js";
import { EstimatePlanChangeRequestModel } from "../models/EstimatePlanChangeRequest.js";
import { EstimateModel } from "../models/Estimate.js";
import { DesignPlanReviewRoundModel } from "../models/DesignPlanReviewRound.js";
import { LeadModel } from "../models/Lead.js";
import { UserModel } from "../models/User.js";
import type { PublicUser as AuthenticatedUser } from "./auth.service.js";
import type { AuditService, AuditWrite } from "./audit.service.js";
import type { Storage } from "../storage/storage.js";
import type { CropRect } from "../repositories/types.js";
import { createMongoRepository } from "../repositories/mongo.js";
import {
  advancePlanPageForDrawingRevision,
  advancePlanPageForDrawingRevisions,
  approvePlanTargetsForDrawingRevision,
  ensureEstimatePlanReviewCollections
} from "./estimate-plan-review.service.js";
import type { ProjectWorkflowService } from "./project-workflow.service.js";
import { synchronizeEstimateDesignReviewState } from "./estimate-design-review-state.js";
import { deleteEstimateDesignUpload, uploadDeleteAvailability } from "./estimate-design-upload-deletion.js";
import { deduplicateExtractionProposals } from "./extraction-worker.service.js";
import { assertDesignWorkflowSubmissionAllowed } from "./design-workflow-state.service.js";
import { resolveCurrentQuotationApproval } from "./quotation-approval-state.service.js";
import { ensureQuotationDesignTask } from "./project-workflow.service.js";

const mutableDesignEstimateStatuses = [
  "draft",
  "pending_manager_assignment",
  "pending_designer_approval",
  "designer_changes_requested",
  "ready_for_client",
  "sent_to_client",
  "client_changes_requested"
] as const;
const frozenEstimateJobFailure = {
  code: "ESTIMATE_DESIGN_FROZEN",
  message: "Estimate design was finalized before extraction completed."
} as const;

export interface CreateEstimateDesignServiceInput {
  storage: Storage;
  audit: AuditService;
  maxUploadBytes: number;
  ocrRetryPolicy?: ExtractionRetryPolicy;
  planDocuments?: Pick<EstimatePlanDocumentService, "prepareForSubmission">;
  now?: () => Date;
  projectWorkflow?: Pick<
    ProjectWorkflowService,
    | "prepareDesignReview"
    | "deliverDesignReview"
    | "recordClientDrawingDecision"
  > & Partial<Pick<ProjectWorkflowService, "recordClientRenderDecision">>;
}

export interface EstimateDesignUploadDto {
  id: string;
  estimateId: string;
  leadId: string;
  originalFilename: string;
  mimeType: ValidatedUpload["mimeType"];
  sizeBytes: number;
  uploaderId: string;
  uploadedAt: string;
  extractionStatus: EstimateDesignExtractionStatus;
  purpose: EstimateDesignUploadPurpose;
  layoutType: DesignLayoutType | null;
  originalRenderPdf?: boolean;
  canClassifyLayoutType: boolean;
  classificationBlockedReason: string | null;
  requestReplacement: null | {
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
  };
  failureCode: string | null;
  failureMessage: string | null;
  canRetry: boolean;
  canDelete: boolean;
  deleteBlockedReason?: string;
}

interface OriginalRenderReview {
  roundId: string;
  designPlanVersion: number;
  filename: string;
  status: "pending" | "approved" | "changes_requested" | "resend_required";
  renderRevisionIds?: string[];
  renderDrawingIds?: string[];
  renderUploadIds?: string[];
  layoutReviewPending?: boolean;
  canStartRenderRecovery?: boolean;
  decisionNote: string | null;
}
type RenderFile = { filename: string; bytes: Buffer };
type StoredRenderPdf = { uploadId: string; filename: string; storageReference: string; layoutType: string; mimeType: string; byteSize: number; sha256: string };

export interface EstimateDesignWorkspaceDto {
  currentRenderDraftUploadId?: string | null;
  originalRenderReview?: OriginalRenderReview | null;
  layoutRequirements: DesignLayoutRequirements;
  uploads: EstimateDesignUploadDto[];
  pages: Array<Record<string, unknown>>;
  drawings: Array<Record<string, unknown>>;
  revisions: Array<Record<string, unknown>>;
}

export interface EstimateTaxonomyDto {
  rooms: Array<{ id: string; label: string; aliases: string[] }>;
  scopes: Array<{ id: string; label: string; aliases: string[] }>;
}

export interface EstimateWorkerJobRecord {
  id: string;
  uploadId: string;
  status: EstimateDesignExtractionStatus;
  attemptCount: number;
  queuedAt: string;
  nextAttemptAt: string | null;
  claimGeneration: number;
  leaseExpiresAt: string | null;
  claimId: string | null;
}

export interface ClaimedEstimateWorkerJob extends EstimateWorkerJobRecord {
  claimId: string;
  upload: {
    id: string;
    storedFileReference: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
  };
  taxonomy: EstimateTaxonomyDto;
}

export interface CancelledEstimateWorkerJobClaim {
  cancelled: true;
}

export interface EstimateWorkerProposal {
  detectedTitle: string;
  room: { id: string | null; confidence: number; evidence: string[]; ambiguous: boolean };
  scope: { id: string | null; confidence: number; evidence: string[]; ambiguous: boolean };
}

export interface EstimateWorkerResult {
  resultId: string;
  pages: Array<{
    pageNumber: number;
    width: number;
    height: number;
    imageBase64: string;
    sections: Array<{
      label: string;
      confidence: number;
      crop: CropRect;
      imageBase64: string;
      proposal: EstimateWorkerProposal;
    }>;
  }>;
}

type EstimateResultMode = "ordinary" | "replacement" | "plan_request_replacement";

type EditEstimateDrawingBase = {
  version: number;
  displayTitle?: string;
  crop?: CropRect;
  verified?: boolean;
};

export type ExactMappingChange = {
  roomId: string;
  catalogueId: string;
};

export type LegacyMappingChange = {
  roomId: string;
  scopeSectionId: string;
};

export type DeprecatedMappingChange = ExactMappingChange | LegacyMappingChange;

export type EditEstimateDrawingInput = EditEstimateDrawingBase & (
  | DeprecatedMappingChange
  | { roomId?: never; catalogueId?: never; scopeSectionId?: never }
);

export interface AssignEstimateItemInput extends ExactMappingChange {
  version: number;
}

export type CreateManualEstimateDrawingInput = {
  displayTitle: string;
  crop: CropRect;
} & DeprecatedMappingChange;

export interface SaveAnnotationDraftInput {
  version: number;
  annotations: AnnotationDocumentV1;
}

export type DrawingDecisionInput =
  | { version: number; decision: "approve" }
  | {
      version: number;
      decision: "request_changes";
      summary: string;
      annotations: AnnotationDocumentV1;
    };

export interface ReplaceDrawingInput {
  version: number;
  file: ValidatedUpload;
}

export interface UploadPlanRequestReplacementInput {
  version: number;
  idempotencyKey: string;
  file: ValidatedUpload;
}

export interface EstimateDesignApprovalReadiness {
  ready: boolean;
  total: number;
  approved: number;
  awaitingReview: number;
  changesRequested: number;
}

export interface EstimateDesignService {
  sendRender(user: AuthenticatedUser, estimateId: string, uploadId: string, expectedVersion: number): Promise<{ roundId: string; designPlanVersion: number; deliveryStatus?: string }>;
  readClientRender(user: AuthenticatedUser, estimateId: string): Promise<OriginalRenderReview | null>;
  clientRenderPdf(user: AuthenticatedUser, roundId: string): Promise<RenderFile>;
  designerRenderPdf(user: AuthenticatedUser, uploadId: string): Promise<RenderFile>;
  designerSubmittedRenderPdf(user: AuthenticatedUser, roundId: string): Promise<RenderFile>;
  decideRender(user: AuthenticatedUser, roundId: string, decision: "approve" | "request_changes", note: string): Promise<OriginalRenderReview | null>;
  startRenders(user: AuthenticatedUser, estimateId: string, expectedDesignPlanVersion: number): Promise<{ designPlanVersion: number }>;
  upload(user: AuthenticatedUser, estimateId: string, file: ValidatedUpload, layoutType?: DesignLayoutType): Promise<EstimateDesignUploadDto>;
  uploadPlanRequestReplacement(
    user: AuthenticatedUser,
    requestId: string,
    input: UploadPlanRequestReplacementInput
  ): Promise<EstimateDesignUploadDto>;
  classifyLayoutType(user: AuthenticatedUser, uploadId: string, command: ClassifyDesignLayoutCommand): Promise<EstimateDesignUploadDto>;
  listEstimator(user: AuthenticatedUser, estimateId: string): Promise<EstimateDesignWorkspaceDto>;
  sourceImage(user: AuthenticatedUser, pageId: string): Promise<NodeJS.ReadableStream>;
  revisionImage(user: AuthenticatedUser, revisionId: string): Promise<NodeJS.ReadableStream>;
  findOldestClaimableWorkerJob(now: string): Promise<EstimateWorkerJobRecord | null>;
  claimWorkerJob(
    id: string,
    now: string,
    leaseExpiresAt: string
  ): Promise<ClaimedEstimateWorkerJob | CancelledEstimateWorkerJobClaim | null>;
  workerSource(jobId: string, claimToken: string, now: string): Promise<{
    reference: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  } | null>;
  renewWorkerLease(jobId: string, claimToken: string, now: string, leaseExpiresAt: string): Promise<EstimateWorkerJobRecord | null>;
  completeWorkerJob(jobId: string, claimToken: string, processedAt: string, result: EstimateWorkerResult): Promise<EstimateWorkerJobRecord>;
  failWorkerJob(jobId: string, claimToken: string, failedAt: string, code: string, message: string): Promise<EstimateWorkerJobRecord | null>;
  createManualDrawing(
    user: AuthenticatedUser,
    pageId: string,
    input: CreateManualEstimateDrawingInput
  ): Promise<Record<string, unknown>>;
  assignEstimateItem(
    user: AuthenticatedUser,
    drawingId: string,
    input: AssignEstimateItemInput
  ): Promise<Record<string, unknown>>;
  editDrawing(user: AuthenticatedUser, drawingId: string, change: EditEstimateDrawingInput): Promise<Record<string, unknown>>;
  retryUpload(user: AuthenticatedUser, uploadId: string): Promise<EstimateDesignUploadDto>;
  deleteUpload(user: AuthenticatedUser, uploadId: string): Promise<{ id: string; deleted: true }>;
  removeDrawing(user: AuthenticatedUser, drawingId: string, version: number): Promise<{ id: string; active: false }>;
  submitDrawings(user: AuthenticatedUser, estimateId: string): Promise<{
    submittedCount: number;
    reviewRoundId?: string | null;
    designPlanVersion?: number | null;
    deliveryStatus?: "queued" | "sending" | "sent" | "failed" | "disabled";
  }>;
  listClient(user: AuthenticatedUser, estimateId: string): Promise<EstimateDesignWorkspaceDto & {
    readiness: EstimateDesignApprovalReadiness;
  }>;
  saveAnnotationDraft(user: AuthenticatedUser, revisionId: string, input: SaveAnnotationDraftInput): Promise<Record<string, unknown>>;
  decideDrawing(user: AuthenticatedUser, revisionId: string, input: DrawingDecisionInput): Promise<Record<string, unknown>>;
  replaceDrawing(user: AuthenticatedUser, drawingId: string, input: ReplaceDrawingInput): Promise<Record<string, unknown>>;
  approvalReadiness(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ): Promise<EstimateDesignApprovalReadiness>;
  approvalReadinessForDecision(
    estimateId: string,
    session: mongoose.ClientSession
  ): Promise<EstimateDesignApprovalReadiness>;
}

export function createEstimateDesignService(input: CreateEstimateDesignServiceInput): EstimateDesignService {
  const now = input.now ?? (() => new Date());
  const planDocuments = input.planDocuments ?? createEstimatePlanDocumentService({ storage: input.storage, now });
  const calculateApprovalReadinessForDecision = async (
    estimateId: string,
    session?: mongoose.ClientSession
  ): Promise<EstimateDesignApprovalReadiness> => {
    const drawingQuery = EstimateDesignDrawingModel.find({
      estimateId,
      active: true
    }).sort({ _id: 1 });
    if (session) drawingQuery.session(session);
    const drawings = await drawingQuery.lean();
    let approved = 0;
    let awaitingReview = 0;
    let changesRequested = 0;
    for (const drawing of drawings) {
      const revisionQuery = EstimateDesignRevisionModel.findOne({
        drawingId: drawing._id
      }).sort({ revisionNumber: -1 });
      if (session) revisionQuery.session(session);
      const revision = await revisionQuery.lean();
      if (revision?.reviewStatus === "approved") approved += 1;
      else if (revision?.reviewStatus === "changes_requested") changesRequested += 1;
      else awaitingReview += 1;
    }
    const total = drawings.length;
    const unresolvedPlanFeedback = mongoose.connection.readyState === 1
      ? await (() => {
          const query = EstimatePlanChangeRequestModel.countDocuments({ estimateId, status: "open" });
          if (session) query.session(session);
          return query.exec();
        })()
      : 0;
    return {
      ready: (total === 0 || approved === total) && unresolvedPlanFeedback === 0,
      total,
      approved,
      awaitingReview,
      changesRequested
    };
  };

  async function readRenderBytes(reference: string, size: number, sha256: string) {
    try {
      const bytes = await input.storage.read(reference);
      if (bytes.byteLength === size && createHash("sha256").update(bytes).digest("hex") === sha256) return bytes;
    } catch {
      // Return the same public error for missing and mismatched immutable files.
    }
    throw new ApiError(409, "DESIGN_PLAN_ATTACHMENT_CONFLICT", "The submitted render PDF is unavailable.");
  }

  async function readRoundRender(round: Record<string, any>, session?: mongoose.ClientSession) {
    const pinned = originalRenderPdfAttachment<StoredRenderPdf>(round as { originalRenderPdfUploadId?: string; attachments: StoredRenderPdf[] });
    if (pinned) return { filename: pinned.filename, bytes: await readRenderBytes(pinned.storageReference, pinned.byteSize, pinned.sha256) };
    const { legacySourceId, revisionIds, drawingIds } = submittedRenderScope(round);
    if (!legacySourceId) return null;
    const upload = await EstimateDesignUploadModel.findOne({ _id: legacySourceId, estimateId: round.estimateId, leadId: round.leadId,
      deletedAt: null, layoutType: "renders", mimeType: "application/pdf", purpose: { $in: ["ordinary", null] } }).session(session ?? null).lean();
    if (!upload || upload.uploadedAt > round.submittedAt) return null;
    const revisions = await EstimateDesignRevisionModel.find({ _id: { $in: revisionIds } })
      .select("drawingId sourcePageId replacementUploadId").session(session ?? null).lean();
    if (revisions.length !== revisionIds.length || revisions.some(revision =>
      revision.replacementUploadId || !drawingIds.includes(String(revision.drawingId)))) return null;
    const sourcePageIds = [...new Set(revisions.map(revision => String(revision.sourcePageId)))];
    const originalPages = await EstimateDesignSourcePageModel.countDocuments({ _id: { $in: sourcePageIds }, uploadId: legacySourceId }).session(session ?? null);
    if (originalPages !== sourcePageIds.length) return null;
    try {
      const bytes = await input.storage.read(upload.storedFileReference);
      if (bytes.byteLength === upload.sizeBytes && bytes.subarray(0, 5).toString("ascii") === "%PDF-" &&
        (!round.legacyRenderDecisionSha256 || createHash("sha256").update(bytes).digest("hex") === round.legacyRenderDecisionSha256)) return { filename: upload.originalFilename, bytes };
    } catch {
      // The original source may no longer be present in storage.
    }
    return null;
  }

  async function renderReviewDto(round: Record<string, any> | null, session?: mongoose.ClientSession): Promise<OriginalRenderReview | null> {
    if (!round || !["pending", "approved", "changes_requested"].includes(round.status)) return null;
    const scope = await resolveRenderSheetScope(round, session);
    if (!scope.uploadIds.length) return null;
    let filename = originalRenderPdfAttachment<StoredRenderPdf>(round as { originalRenderPdfUploadId?: string; attachments: StoredRenderPdf[] })?.filename;
    if (!filename && scope.legacySourceId) filename = (await readRoundRender(round, session))?.filename;
    const reviewedBySheet = round.status === "approved" && !round.originalRenderPdfUploadId && !round.legacyRenderDecisionSha256 &&
      (await readDesignSignoff(String(round.projectId), session)).state === "awaiting_designer_renders";
    const approvedLayoutCount = scope.layoutRevisionIds.length ? await EstimateDesignRevisionModel.countDocuments({
      _id: { $in: scope.layoutRevisionIds }, reviewStatus: "approved"
    }).session(session ?? null) : 0;
    return { roundId: String(round._id), designPlanVersion: Number(round.designPlanVersion), filename: filename ?? "",
      status: filename && !reviewedBySheet ? round.status : "resend_required", decisionNote: round.decisionNote ?? null,
      renderRevisionIds: scope.revisionIds, renderDrawingIds: scope.drawingIds, renderUploadIds: scope.uploadIds,
      layoutReviewPending: approvedLayoutCount !== scope.layoutRevisionIds.length };
  }

  return {
    async startRenders(user, estimateId, expectedDesignPlanVersion) {
      await withMongoTransaction(async session => {
        await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: now() } }, { session, upsert: true });
        if (user.role !== "designer" || !await UserModel.exists({ _id: user.id, role: "designer", active: true, deletedAt: null }).session(session)) forbidden();
        const estimate = await EstimateModel.findOne({ _id: estimateId, status: "client_approved", designPlanDesignerId: user.id }).session(session).lean();
        if (!estimate) throw estimateNotFound();
        const project = await ProjectModel.findById(estimate.projectId).session(session).lean();
        if (!project || project.status === "completed" || project.actualStartAt ||
          project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== user.id) forbidden();
        if (estimate.designPlanVersion !== expectedDesignPlanVersion) designLifecycleConflict();
        if (estimate.designPlanStatus === "in_progress" && estimate.renderPreparationLayoutVersion === expectedDesignPlanVersion) return;
        const signoff = await readDesignSignoff(String(estimate.projectId), session);
        const currentRound = await DesignPlanReviewRoundModel.findOne({ estimateId, projectId: estimate.projectId,
          designPlanVersion: expectedDesignPlanVersion }).session(session).lean();
        const recoveryReview = currentRound?.status === "pending" && estimate.designPlanStatus === "ready_for_client"
          ? await renderReviewDto(currentRound, session) : null;
        const recovery = recoveryReview?.status === "resend_required" && !recoveryReview.layoutReviewPending;
        if (!recovery && (estimate.designPlanStatus !== "approved" || signoff.state !== "awaiting_designer_renders")) {
          throw new ApiError(409, "DESIGN_RENDER_PREPARATION_UNAVAILABLE", "Render preparation requires a current completed layout review.");
        }
        await assertEstimateDesignWorkflowAllowed(estimate, { phase: "upload" }, session);
        if (isCollaborativeEstimate(estimate)) {
          if (estimate.estimation.workflowVersion === 3 && !(await resolveCurrentQuotationApproval(estimate, session)).currentQuotationApproved)
            throw new ApiError(409, "QUOTATION_APPROVAL_REQUIRED", "Approve the current quotation before starting design work.");
          if (estimate.estimation.workflowVersion === 2 && (estimate.estimation.editClosedAt || estimate.estimation.finalApproval))
            throw new ApiError(409, "ESTIMATE_EDIT_WINDOW_CLOSED", "The final estimate is approved; design changes are locked.");
          await fenceCollaborativeEstimate(estimate, session);
        }
        const saved = await EstimateModel.updateOne({
          _id: estimateId, designPlanDesignerId: user.id, designPlanStatus: estimate.designPlanStatus,
          designPlanVersion: expectedDesignPlanVersion, designLifecycleVersion: lifecycleVersionFilter(Number(estimate.designLifecycleVersion ?? 0))
        }, {
          $set: {
            designPlanStatus: "in_progress", renderPreparationLayoutVersion: expectedDesignPlanVersion,
            designFrozenAt: null, designPlanApprovedAt: null, designPlanApprovedById: null,
            designPlanApprovalSource: null, designPlanSubmittedAt: null,
            ...(isCollaborativeEstimate(estimate) ? { "estimation.approvedDesignScopeRevision": null } : {}),
            ...(estimate.estimation?.workflowVersion === 3 ? { "estimation.designApproval": null } : {})
          },
          $inc: { designLifecycleVersion: 1 }, $currentDate: { designLifecycleUpdatedAt: true }
        }, { session, runValidators: true });
        requireMatchedTransition(saved, designLifecycleConflict);
        if (recovery) {
          const withdrawn = await DesignPlanReviewRoundModel.updateOne({ _id: currentRound._id, status: "pending", version: currentRound.version }, {
            $set: { status: "withdrawn", withdrawnAt: now(), withdrawnById: user.id, withdrawalReason: "Resend original render PDF" },
            $inc: { version: 1 }
          }, { session, runValidators: true });
          requireMatchedTransition(withdrawn, designLifecycleConflict);
        }
        await ProjectWorkflowTaskModel.updateOne({ dedupeKey: `${estimateId}:design-plan-upload`, assigneeUserId: user.id },
          { $set: { status: "open", progress: 0, completedAt: null, description: "Create and submit final renders for Client review." }, $inc: { version: 1 } }, { session });
        await input.audit.appendInMongoTransaction({
          actorId: user.id, action: "design_render_preparation_started", entityType: "estimate", entityId: estimateId,
          occurredAt: now().toISOString(), newValues: { designPlanVersion: expectedDesignPlanVersion }
        }, session);
      });
      return { designPlanVersion: expectedDesignPlanVersion };
    },
    async sendRender(user, estimateId, uploadId, expectedVersion) {
      if (user.role !== "designer") forbidden();
      const workflow = input.projectWorkflow;
      if (!workflow) throw new ApiError(503, "DESIGN_REVIEW_UNAVAILABLE", "Render review is unavailable.");
      const submittedAt = now();
      let result: Awaited<ReturnType<typeof workflow.prepareDesignReview>> | undefined;
      await withMongoTransaction(async session => {
        await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: submittedAt } }, { session, upsert: true });
        if (!await UserModel.exists({ _id: user.id, role: "designer", active: true, deletedAt: null }).session(session)) forbidden();
        const estimate = await requireOwnedEstimate(user, estimateId, session);
        const project = await ProjectModel.findById(estimate.projectId).session(session).lean();
        if (!project || project.status === "completed" || project.actualStartAt ||
          estimate.designPlanDesignerId !== user.id || project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== user.id) forbidden();
        if (Number(estimate.designPlanVersion) === expectedVersion + 1) {
          const replay = await DesignPlanReviewRoundModel.findOne({ estimateId, projectId: estimate.projectId,
            designPlanVersion: expectedVersion + 1, originalRenderPdfUploadId: uploadId, submittedById: user.id,
            status: { $ne: "withdrawn" } }).session(session).lean();
          if (!replay || !originalRenderPdfAttachment(replay)) designLifecycleConflict();
          result = { roundId: String(replay._id), designPlanVersion: Number(replay.designPlanVersion) };
          return;
        }
        if (Number(estimate.designPlanVersion) !== expectedVersion || !estimateDesignIsEditableForActor(estimate, user)) designLifecycleConflict();
        const draft = await EstimateDesignUploadModel.findOne({ estimateId, deletedAt: null, layoutType: "renders",
          renderDraftVersion: expectedVersion, renderPdfSha256: { $exists: true }, extractionStatus: "estimator_review" })
          .sort({ uploadedAt: -1, _id: -1 }).session(session).lean();
        if (!draft || String(draft._id) !== uploadId || draft.uploaderId !== user.id) designLifecycleConflict();
        await readRenderBytes(draft.storedFileReference, draft.sizeBytes, draft.renderPdfSha256!);
        await guardDesignLifecycle(estimate, session, { preservePlanStatus: true });
        result = await workflow.prepareDesignReview(user, estimateId, [], [uploadId], submittedAt, session, undefined, uploadId);
      });
      if (!result) designLifecycleConflict();
      const deliveryStatus = await workflow.deliverDesignReview(result.roundId, user.id) ??
        (await DesignPlanReviewRoundModel.findById(result.roundId).select("deliveryStatus").lean())?.deliveryStatus;
      return { ...result, deliveryStatus };
    },
    async readClientRender(user, estimateId) {
      const { estimate } = await requireClientEstimate(user, estimateId);
      if (!estimate.projectId) return null;
      if (!await ProjectModel.exists({ _id: estimate.projectId, clientId: user.id })) throw estimateNotFound();
      const round = await DesignPlanReviewRoundModel.findOne({ estimateId, projectId: estimate.projectId,
        designPlanVersion: estimate.designPlanVersion }).lean();
      return renderReviewDto(round);
    },
    async clientRenderPdf(user, roundId) {
      if (user.role !== "client") forbidden();
      const round = await DesignPlanReviewRoundModel.findById(roundId).select("+attachments.storageReference").lean();
      if (!round || !["pending", "approved", "changes_requested"].includes(round.status)) throw estimateNotFound();
      await requireClientEstimate(user, String(round.estimateId));
      if (!await ProjectModel.exists({ _id: round.projectId, clientId: user.id })) throw estimateNotFound();
      const file = await readRoundRender(round);
      if (!file) throw estimateNotFound();
      return file;
    },
    async designerRenderPdf(user, uploadId) {
      const upload = await EstimateDesignUploadModel.findOne({ _id: uploadId, deletedAt: null, layoutType: "renders",
        mimeType: "application/pdf", renderPdfSha256: { $exists: true } }).lean();
      if (!upload || user.role !== "designer") throw estimateNotFound();
      const estimate = await requireOwnedEstimate(user, upload.estimateId);
      if (estimate.designPlanDesignerId !== user.id) throw estimateNotFound();
      return { filename: upload.originalFilename, bytes: await readRenderBytes(upload.storedFileReference, upload.sizeBytes, upload.renderPdfSha256!) };
    },
    async designerSubmittedRenderPdf(user, roundId) {
      if (user.role !== "designer") throw estimateNotFound();
      const round = await DesignPlanReviewRoundModel.findOne({ _id: roundId,
        status: { $in: ["pending", "approved", "changes_requested"] } }).select("+attachments.storageReference").lean();
      if (!round) throw estimateNotFound();
      const estimate = await requireOwnedEstimate(user, String(round.estimateId));
      if (round.projectId !== estimate.projectId || round.leadId !== estimate.leadId) throw estimateNotFound();
      const project = await ProjectModel.findById(round.projectId).select({ estimationWorkflowVersion: 1, primaryDesignerId: 1 }).lean();
      if (!project || (project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== user.id)) throw estimateNotFound();
      const file = await readRoundRender(round);
      if (!file) throw estimateNotFound();
      return file;
    },
    async decideRender(user, roundId, decision, note) {
      if (user.role !== "client") forbidden();
      if (!input.projectWorkflow?.recordClientRenderDecision) throw new ApiError(503, "DESIGN_REVIEW_UNAVAILABLE", "Render review is unavailable.");
      await withMongoTransaction(async session => {
        const round = await DesignPlanReviewRoundModel.findById(roundId).select("+attachments.storageReference").session(session).lean();
        if (!round) throw estimateNotFound();
        await requireClientEstimate(user, String(round.estimateId), session);
        if (!await ProjectModel.exists({ _id: round.projectId, clientId: user.id }).session(session)) throw estimateNotFound();
        const file = await readRoundRender(round, session);
        if (!file) throw estimateNotFound();
        const legacyHash = round.originalRenderPdfUploadId ? undefined : createHash("sha256").update(file.bytes).digest("hex");
        await input.projectWorkflow!.recordClientRenderDecision!(roundId, user, decision, note, now(), session, legacyHash);
      });
      return renderReviewDto(await DesignPlanReviewRoundModel.findById(roundId).lean());
    },
    async upload(user, estimateId, file, layoutType) {
      const estimate = await requireOwnedEditableEstimate(user, estimateId);
      await assertEstimateDesignWorkflowAllowed(estimate, { phase: "upload" });
      if (file.sizeBytes > input.maxUploadBytes) {
        throw new ApiError(413, "FILE_TOO_LARGE", "The uploaded file exceeds the configured size limit.");
      }
      if (layoutType === "renders" && (estimate.status !== "client_approved" || file.mimeType !== "application/pdf")) {
        throw new ApiError(422, "DESIGN_RENDER_PDF_REQUIRED", "Upload the render as a PDF.");
      }
      const layoutMetadata = await validateDesignLayoutUpload(estimate, user, layoutType, now());
      const lead = await LeadModel.findById(estimate.leadId).lean();
      if (!lead) throw estimateNotFound();

      let stored: { reference: string };
      try {
        stored = await input.storage.save({ data: file.data, extension: file.extension });
      } catch {
        throw new ApiError(503, "FILE_STORAGE_ERROR", "The file could not be stored. Please try again.");
      }

      const uploadedAt = now();
      const uploadId = randomUUID();
      try {
        await persistUploadAndJob({
          uploadId,
          estimate,
          user,
          file,
          storedFileReference: stored.reference,
          uploadedAt,
          audit: input.audit,
          layoutType
        });
      } catch (error) {
        try {
          await input.storage.delete(stored.reference);
        } catch {
          throw new ApiError(500, "FILE_CLEANUP_ERROR", "File metadata could not be saved and the stored file could not be cleaned up.");
        }
        throw error;
      }

      return {
        id: uploadId,
        estimateId: estimate._id,
        leadId: estimate.leadId,
        originalFilename: file.originalFilename,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        uploaderId: user.id,
        uploadedAt: uploadedAt.toISOString(),
        extractionStatus: layoutType === "renders" ? "estimator_review" : "queued",
        ...(layoutType === "renders" ? { originalRenderPdf: true } : {}),
        purpose: "ordinary",
        layoutType: layoutMetadata.layoutType ?? null, canClassifyLayoutType: false, classificationBlockedReason: null,
        requestReplacement: null,
        failureCode: null,
        failureMessage: null,
        canRetry: false,
        canDelete: user.role === "designer"
      };
    },

    async uploadPlanRequestReplacement(user, requestId, requestInput) {
      if (requestInput.file.sizeBytes > input.maxUploadBytes) {
        throw new ApiError(413, "FILE_TOO_LARGE", "The uploaded file exceeds the configured size limit.");
      }
      const idempotencyKey = requestInput.idempotencyKey.trim();
      if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
        throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", {
          idempotencyKey: "Use an idempotency key between 8 and 128 characters."
        });
      }
      const request = await EstimatePlanChangeRequestModel.findById(requestId).lean();
      if (!request) throw new ApiError(404, "PLAN_REQUEST_NOT_FOUND", "The plan change request was not found.");
      const estimate = await EstimateModel.findOne({
        _id: request.estimateId,
        ...estimateActorOwnershipFilter(user)
      }).lean();
      if (!estimate) throw estimateNotFound();
      if (!estimateCanReplaceDrawingForActor(estimate, user)) drawingLocked();
      await requireReplacementLayout(estimate, (request.targets ?? []).map((target: Record<string, any>) => String(target.drawingId)));
      const replay = await EstimateDesignUploadModel.findOne({
        purpose: "plan_request_replacement",
        "planRequestReplacement.requestId": requestId,
        "planRequestReplacement.idempotencyKey": idempotencyKey
      }).lean();
      if (replay) {
        if (String(replay.uploaderId) !== user.id) {
          throw new ApiError(409, "PLAN_REPLACEMENT_IDEMPOTENCY_CONFLICT", "This idempotency key is already in use.");
        }
        return uploadDto(replay, await canRetryUpload(replay), user.role === "designer");
      }

      let stored: { reference: string };
      try {
        stored = await input.storage.save({
          data: requestInput.file.data,
          extension: requestInput.file.extension
        });
      } catch {
        throw new ApiError(503, "FILE_STORAGE_ERROR", "The replacement file could not be stored. Please try again.");
      }
      const uploadId = randomUUID();
      const uploadedAt = now();
      let persisted: Awaited<ReturnType<typeof persistPlanRequestReplacementUploadAndJob>>;
      try {
        persisted = await persistPlanRequestReplacementUploadAndJob({
          uploadId,
          requestId,
          requestVersion: requestInput.version,
          idempotencyKey,
          estimate,
          user,
          file: requestInput.file,
          storedFileReference: stored.reference,
          uploadedAt,
          audit: input.audit
        });
      } catch (error) {
        await cleanupUploadedReferenceOrThrow(input.storage, stored.reference);
        const concurrentReplay = await EstimateDesignUploadModel.findOne({
          purpose: "plan_request_replacement",
          "planRequestReplacement.requestId": requestId,
          "planRequestReplacement.idempotencyKey": idempotencyKey
        }).lean();
        if (concurrentReplay && String(concurrentReplay.uploaderId) === user.id) {
          return uploadDto(concurrentReplay, await canRetryUpload(concurrentReplay), user.role === "designer");
        }
        throw error;
      }
      if (!persisted.created) {
        await cleanupUploadedReferenceOrThrow(input.storage, stored.reference);
      }
      return uploadDto(persisted.upload, false, user.role === "designer");
    },

    async classifyLayoutType(user, uploadId, command) {
      const saved = await classifyExistingDesignLayout({ user, uploadId, command, audit: input.audit, occurredAt: now(), transaction: withMongoTransaction, guardLifecycle: guardDesignLifecycle });
      return uploadDto(saved, await canRetryUpload(saved));
    },

    async listEstimator(user, estimateId) {
      const estimate = await requireEstimateWorkspaceReader(user, estimateId);
      // Deleted sources remain part of retained replacement ancestry. Resolve that
      // complete history once, then filter only the public/current collections.
      const layoutState = await loadDesignLayoutState(estimate);
      const uploads = layoutState.lineage.uploads.filter(upload => !upload.deletedAt).sort((left, right) =>
        new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime() || String(right._id).localeCompare(String(left._id)));
      const uploadIds = new Set(uploads.map(upload => String(upload._id)));
      const pages = layoutState.lineage.pages.filter(page => uploadIds.has(String(page.uploadId))).sort((left, right) =>
        String(left.uploadId).localeCompare(String(right.uploadId)) || Number(left.pageNumber) - Number(right.pageNumber));
      const drawings = layoutState.lineage.drawings.filter(drawing => !drawing.deletedAt);
      const drawingIds = new Set(drawings.map(drawing => String(drawing._id)));
      const revisions = layoutState.lineage.revisions.filter(revision => drawingIds.has(String(revision.drawingId)));
      const revisionRows = revisions.map((revision) => ({ ...revision }));
      if (revisionRows.some((revision) => revision.reviewStatus === "changes_requested" && !revision.annotations)) {
        const requests = await EstimatePlanChangeRequestModel.find({ estimateId, status: "open" }).sort({ createdAt: 1, _id: 1 }).lean();
        const pageById = new Map(pages.map((page) => [String(page._id), page]));
        const drawingById = new Map(drawings.map((drawing) => [String(drawing._id), drawing]));
        const revisionById = new Map(revisionRows.map((revision) => [String(revision._id), revision]));
        const lineage = layoutState.lineage;
        for (const request of requests) {
          const page = pageById.get(String(request.sourcePageId));
          if (!page) continue;
          const requestAnnotations = request.annotations as AnnotationDocumentV1;
          for (const target of request.targets) {
            const revision = revisionById.get(String(target.requestedRevisionId));
            if (!revision || revision.annotations) continue;
            const drawing = drawingById.get(String(revision.drawingId));
            if (!drawing) continue;
            const placement = resolveDrawingPlacement(lineage, drawing, String(revision._id));
            if (String(placement.originPage._id) !== String(page._id)) continue;
            const annotationCrop = planDocumentContentRect(placement.patch);
            const elements = requestAnnotations.elements
              .map((element) => projectAnnotationToCrop(element, annotationCrop, { width: Number(page.width), height: Number(page.height) }))
              .filter((element): element is NonNullable<typeof element> => element !== null);
            revision.annotationLayerId = String(request._id);
            revision.annotations = {
              schemaVersion: 1,
              imageWidth: Number(revision.crop.width),
              imageHeight: Number(revision.crop.height),
              elements
            };
          }
        }
      }
      const renderReview = await renderReviewDto(await DesignPlanReviewRoundModel.findOne({ estimateId, projectId: estimate.projectId,
        designPlanVersion: estimate.designPlanVersion }).lean());
      return {
        layoutRequirements: layoutState.requirements,
        originalRenderReview: renderReview?.status === "resend_required" ? {
          ...renderReview,
          canStartRenderRecovery: user.role === "designer" && estimate.designPlanDesignerId === user.id &&
            layoutState.requirements.status === "selected" && !renderReview.layoutReviewPending &&
            ["approved", "ready_for_client"].includes(String(estimate.designPlanStatus))
        } : renderReview,
        currentRenderDraftUploadId: uploads.find(upload => upload.renderPdfSha256 &&
          upload.renderDraftVersion === Number(estimate.designPlanVersion ?? 0) && upload.extractionStatus === "estimator_review")?._id ?? null,
        uploads: await Promise.all(
          uploads.map(async (upload) =>
            ({ ...uploadDto(upload, await canRetryUpload(upload)), layoutType: uploadLayoutType(upload, layoutState.lineage),
              ...layoutClassificationAvailability(user, estimate, upload, layoutState.lineage, layoutState.context, layoutState.rounds),
              ...uploadDeleteAvailability(user, estimate, upload, pages, drawings, revisions) })
          )
        ),
        pages: pages.map(sourcePageDto),
        drawings: drawings.map(drawingDto),
        revisions: revisionRows.filter((revision) => pages.some((page) => String(page._id) === String(revision.sourcePageId))).map(revisionDto)
      };
    },

    async listClient(user, estimateId) {
      const { clientId, estimate } = await requireClientVisibleEstimateReader(user, estimateId);
      const publishedRound = estimate.status === "client_approved"
        ? await DesignPlanReviewRoundModel.findOne({ estimateId, status: { $in: ["pending", "approved", "changes_requested"] } }).sort({ designPlanVersion: -1 }).lean()
        : null;
      const publishedRevisionIds = publishedRound ? new Set(publishedRound.submittedRevisionIds.map(String)) : null;
      const deletedUploads = (await EstimateDesignUploadModel.find({ estimateId, deletedAt: { $ne: null } }).sort({ _id: 1 }).lean()).filter((upload) => upload.deletedAt);
      const deletedPages = deletedUploads.length
        ? await EstimateDesignSourcePageModel.find({ uploadId: { $in: deletedUploads.map((upload) => upload._id) } }).sort({ _id: 1 }).lean()
        : [];
      const deletedPageIds = new Set(deletedPages.map((page) => String(page._id)));
      const drawings = await EstimateDesignDrawingModel.find({
        estimateId,
        ...(publishedRevisionIds ? {} : { active: true })
      }).sort({ _id: 1 }).lean();
      const visibleDrawings: Array<Record<string, unknown>> = [];
      const revisions: Array<Record<string, unknown>> = [];
      const pages = new Map<string, Record<string, unknown>>();
      const uploadIds = new Set<string>();
      for (const drawing of drawings) {
        const history = await EstimateDesignRevisionModel.find({
          drawingId: drawing._id
        }).sort({ revisionNumber: 1 }).lean();
        const publishedRevision = publishedRevisionIds ? history.find((revision) => publishedRevisionIds.has(String(revision._id))) : null;
        if (publishedRevisionIds && !publishedRevision) continue;
        if (!publishedRevisionIds && estimate.status === "client_approved" && estimate.designPlanStatus === "in_progress" && history.at(-1)?.reviewStatus === "draft") continue;
        const visibleHistory = history.filter((revision) =>
          (publishedRevision ? Number(revision.revisionNumber) <= Number(publishedRevision.revisionNumber) : !deletedPageIds.has(String(revision.sourcePageId))) &&
          ["submitted", "approved", "changes_requested"].includes(
            String(revision.reviewStatus)
          )
        );
        const latest = visibleHistory.at(-1);
        if (!latest) {
          continue;
        }
        const draft = latest.reviewStatus === "submitted" && clientId
          ? await EstimateDesignAnnotationDraftModel.findOne({
              revisionId: latest._id,
              clientId
            }).lean()
          : null;
        revisions.push(...visibleHistory.map((revision) => ({
          ...revisionDto(revision),
          annotationDraft:
            String(revision._id) === String(latest._id) && draft
              ? annotationDraftDto(draft)
              : null
        })));
        const page = await EstimateDesignSourcePageModel.findById(latest.sourcePageId).lean();
        if (!page) throw estimateNotFound();
        visibleDrawings.push(clientDrawingDto(drawing, latest, page));
        uploadIds.add(String(page.uploadId));
        pages.set(String(page._id), sourcePageDto(page));
      }
      const uploads = await EstimateDesignUploadModel.find({
        _id: { $in: [...uploadIds] }, deletedAt: null
      }).sort({ uploadedAt: -1, _id: -1 }).lean();
      const historicalLayoutType = (uploadId: string): DesignLayoutType | null => {
        if (!publishedRound) return null;
        const attachment = publishedRound.attachments.find((item: Record<string, any>) => String(item.uploadId) === uploadId);
        if (isDesignLayoutType(attachment?.layoutType)) return attachment.layoutType;
        // A visible replacement file is classified by the submitted root's immutable evidence.
        const sourcePages = new Set([...pages.values()].filter(page => String(page.uploadId) === uploadId).map(page => String(page.id)));
        const visibleIds = new Set(revisions.filter(revision => sourcePages.has(String(revision.sourcePageId))).map(revision => String(revision.id)));
        const evidence = (publishedRound.designLayoutSnapshot?.layouts ?? []).filter((layout: Record<string, any>) =>
          (layout.revisionIds ?? []).some((id: string) => visibleIds.has(id)));
        const types = new Set(evidence.map((layout: Record<string, any>) => layout.layoutType));
        const type = [...types][0];
        return types.size === 1 && isDesignLayoutType(type) ? type : null;
      };
      return {
        layoutRequirements: projectDesignLayoutRequirements(estimate, { estimateId, uploads: [], pages: [], drawings: [], revisions: [] }, { status: "not_applicable", choice: null, record: null, reason: null }),
        uploads: uploads.map((upload) => ({ ...uploadDto(upload), layoutType: historicalLayoutType(String(upload._id)) })),
        pages: [...pages.values()],
        drawings: visibleDrawings,
        revisions,
        readiness: await calculateApprovalReadinessForDecision(estimateId)
      };
    },

    async saveAnnotationDraft(user, revisionId, draftInput) {
      const initial = await requireClientRevision(user, revisionId);
      await requireClientDesignReviewState(initial.estimate, revisionId);
      requireAnnotationDimensions(initial.revision, draftInput.annotations);
      let draft: Record<string, any> | null = null;
      try {
        await withMongoTransaction(async (session) => {
          const current = await requireClientRevision(user, revisionId, session);
          await requireClientDesignReviewState(current.estimate, revisionId, session);
          requireAnnotationDimensions(current.revision, draftInput.annotations);
          if (current.revision.reviewStatus !== "submitted") drawingLocked();
          await guardDesignLifecycle(current.estimate, session, { preservePlanStatus: true });
          const guarded = await EstimateDesignRevisionModel.updateOne(
            {
              _id: revisionId,
              drawingId: current.drawing._id,
              revisionNumber: current.revision.revisionNumber,
              reviewStatus: "submitted"
            },
            {
              $set: { reviewStatus: "submitted" },
              $currentDate: { updatedAt: true }
            },
            { session }
          );
          requireMatchedTransition(guarded, staleAnnotation);
          if (draftInput.version === 0) {
            const existing = await EstimateDesignAnnotationDraftModel.findOne({
              revisionId,
              clientId: user.id
            }).session(session).lean();
            if (existing) staleAnnotation();
          }
          draft = await EstimateDesignAnnotationDraftModel.findOneAndUpdate(
            {
              revisionId,
              clientId: user.id,
              version: draftInput.version
            },
            {
              $setOnInsert: { _id: randomUUID(), revisionId, clientId: user.id },
              $set: { annotations: draftInput.annotations },
              $inc: { version: 1 }
            },
            {
              new: true,
              upsert: draftInput.version === 0,
              runValidators: true,
              setDefaultsOnInsert: true,
              session
            }
          ).lean();
          if (!draft) staleAnnotation();
          await appendEstimateDesignAudit(input.audit, session, {
            actorId: user.id,
            action: "estimate_design_annotation_draft_saved",
            entityType: "estimate_design_revision",
            entityId: revisionId,
            occurredAt: now().toISOString(),
            newValues: {
              revisionNumber: Number(current.revision.revisionNumber),
              draftVersion: Number(draft.version),
              elementCount: draftInput.annotations.elements.length,
              imageWidth: draftInput.annotations.imageWidth,
              imageHeight: draftInput.annotations.imageHeight
            }
          });
        });
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === 11000
        ) {
          staleAnnotation();
        }
        throw error;
      }
      if (!draft) throw new Error("Annotation draft transaction did not complete.");
      return annotationDraftDto(draft);
    },

    async decideDrawing(user, revisionId, decision) {
      const initial = await requireClientRevision(user, revisionId);
      if (Number(initial.revision.revisionNumber) !== decision.version) staleDrawing();
      if (decision.decision === "request_changes") {
        requireAnnotationDimensions(initial.revision, decision.annotations);
      }
      if (
        decision.decision === "approve" &&
        initial.revision.reviewStatus === "approved" &&
        String(initial.revision.reviewerId) === user.id
      ) {
        return revisionDto(initial.revision);
      }
      if (
        decision.decision === "request_changes" &&
        equivalentChangeRequest(initial.revision, user.id, decision)
      ) {
        return revisionDto(initial.revision);
      }
      await requireClientDesignReviewState(initial.estimate, revisionId);
      if (initial.revision.reviewStatus !== "submitted") drawingLocked();
      if (
        decision.decision === "request_changes" &&
        (!decision.summary.trim() || decision.annotations.elements.length === 0)
      ) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "A change request needs a summary and at least one annotation.",
          { annotations: "Add a marking or text note." }
        );
      }
      let saved: Record<string, any> | null = null;
      await withMongoTransaction(async (session) => {
        await createMongoRepository(session).coordinateAuthorizationMutation();
        const current = await requireClientRevision(user, revisionId, session);
        if (Number(current.revision.revisionNumber) !== decision.version) staleDrawing();
        if (decision.decision === "request_changes") {
          requireAnnotationDimensions(current.revision, decision.annotations);
        }
        if (
          decision.decision === "approve" &&
          current.revision.reviewStatus === "approved" &&
          String(current.revision.reviewerId) === user.id
        ) {
          saved = current.revision;
          return;
        }
        if (
          decision.decision === "request_changes" &&
          equivalentChangeRequest(current.revision, user.id, decision)
        ) {
          saved = current.revision;
          return;
        }
        await requireClientDesignReviewState(current.estimate, revisionId, session);
        if (current.revision.reviewStatus !== "submitted") drawingLocked();
        await guardDesignLifecycle(current.estimate, session, { preservePlanStatus: true });
        const reviewedAt = now();
        const update = decision.decision === "approve"
          ? {
              reviewStatus: "approved",
              reviewerId: user.id,
              reviewedAt,
              changeSummary: null,
              annotations: null
            }
          : {
              reviewStatus: "changes_requested",
              reviewerId: user.id,
              reviewedAt,
              changeSummary: decision.summary,
              annotations: decision.annotations
            };
        const changed = await EstimateDesignRevisionModel.updateOne(
          {
            _id: revisionId,
            drawingId: current.drawing._id,
            revisionNumber: decision.version,
            reviewStatus: "submitted"
          },
          { $set: update },
          { session, runValidators: true }
        );
        requireMatchedTransition(changed, staleDrawing);
        if (decision.decision === "approve" && mongoose.connection.readyState === 1) {
          await approvePlanTargetsForDrawingRevision(revisionId, session);
        }
        const draftDeletion = EstimateDesignAnnotationDraftModel.deleteOne({
          revisionId,
          clientId: user.id
        });
        if ("session" in draftDeletion && typeof draftDeletion.session === "function") {
          draftDeletion.session(session);
        }
        await draftDeletion;
        const aggregate = await refreshUploadReviewStatus(
          String(current.drawing.uploadId),
          String(current.drawing.estimateId),
          session
        );
        const sourcePage = await EstimateDesignSourcePageModel.findById(
          current.revision.sourcePageId
        ).session(session).lean();
        if (
          sourcePage &&
          String(sourcePage.uploadId) !== String(current.drawing.uploadId)
        ) {
          await mirrorUploadReviewStatus(
            String(sourcePage.uploadId),
            String(current.drawing.estimateId),
            aggregate,
            session
          );
        }
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: user.id,
          action: decision.decision === "approve"
            ? "estimate_design_drawing_approved"
            : "estimate_design_changes_requested",
          entityType: "estimate_design_revision",
          entityId: revisionId,
          occurredAt: reviewedAt.toISOString(),
          oldValues: {
            reviewStatus: "submitted"
          },
          newValues: {
            reviewStatus: update.reviewStatus,
            revisionNumber: Number(current.revision.revisionNumber),
            ...(decision.decision === "request_changes"
              ? {
                  summaryLength: decision.summary.trim().length,
                  annotationCount: decision.annotations.elements.length
                }
              : {})
          }
        });
        if (input.projectWorkflow) {
          await input.projectWorkflow.recordClientDrawingDecision(
            String(current.drawing.estimateId),
            user,
            decision.decision,
            decision.decision === "request_changes" ? decision.summary.trim() : "",
            reviewedAt,
            session
          );
        }
        saved = { ...current.revision, ...update };
      });
      if (!saved) throw new Error("Estimate drawing decision did not complete.");
      return revisionDto(saved);
    },

    async replaceDrawing(user, drawingId, replacement) {
      const drawing = await EstimateDesignDrawingModel.findById(drawingId).lean();
      if (!drawing || drawing.deletedAt) throw estimateNotFound();
      const estimate = await requireOwnedEstimate(user, String(drawing.estimateId));
      if (!estimateCanReplaceDrawingForActor(estimate, user)) drawingLocked();
      await assertEstimateDesignWorkflowAllowed(estimate, { phase: "upload" });
      await requireReplacementLayout(estimate, [drawingId]);
      const latest = await EstimateDesignRevisionModel.findOne({ drawingId })
        .sort({ revisionNumber: -1 })
        .lean();
      if (
        !latest ||
        latest.reviewStatus !== "changes_requested" ||
        Number(latest.revisionNumber) !== replacement.version ||
        Boolean(latest.replacementUploadId)
      ) {
        staleReplacement();
      }
      if (replacement.file.sizeBytes > input.maxUploadBytes) {
        throw new ApiError(413, "FILE_TOO_LARGE", "The uploaded file exceeds the configured size limit.");
      }
      if (
        replacement.file.mimeType === "application/pdf" ||
        replacement.file.mimeType === "image/heic"
      ) {
        return queueReplacement(user, estimate, drawing, latest, replacement.file);
      }
      let normalized: Buffer;
      let metadata: Metadata;
      try {
        const image = sharp(replacement.file.data, {
          pages: 1,
          failOn: "error",
          limitInputPixels: 40_000_000
        });
        metadata = await image.metadata();
        if (
          (metadata.pages ?? 1) !== 1 ||
          !metadata.width ||
          !metadata.height ||
          metadata.width > 20_000 ||
          metadata.height > 20_000 ||
          metadata.width * metadata.height > 40_000_000
        ) {
          throw new ApiError(
            400,
            "INVALID_REPLACEMENT_IMAGE",
            "A replacement must contain exactly one drawing image."
          );
        }
        normalized = await image.png().toBuffer();
        if (normalized.length > input.maxUploadBytes) {
          throw new ApiError(
            400,
            "INVALID_REPLACEMENT_IMAGE",
            "The normalized replacement exceeds the configured image limit."
          );
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(
          400,
          "INVALID_REPLACEMENT_IMAGE",
          "The replacement image dimensions or decoded pixels exceed the safe limits."
        );
      }
      const references: string[] = [];
      try {
        const stored = await input.storage.saveGenerated({
          data: normalized,
          extension: ".png"
        });
        references.push(stored.reference);
        const pageId = randomUUID();
        let revision: Record<string, any> | null = null;
        const persistPlanRevision = mongoose.connection.readyState === 1;
        if (persistPlanRevision) await ensureEstimatePlanReviewCollections();
        await withMongoTransaction(async (session) => {
          const currentDrawing = await EstimateDesignDrawingModel.findById(drawingId)
            .session(session)
            .lean();
          if (!currentDrawing || currentDrawing.deletedAt) throw estimateNotFound();
          const currentEstimate = await requireOwnedEstimate(
            user,
            String(currentDrawing.estimateId),
            session
          );
          await assertEstimateDesignWorkflowAllowed(currentEstimate, { phase: "upload" }, session);
          await requireReplacementLayout(currentEstimate, [drawingId], session);
          const current = await EstimateDesignRevisionModel.findOne({ drawingId })
            .sort({ revisionNumber: -1 })
            .session(session)
            .lean();
          if (
            !current ||
            String(current._id) !== String(latest._id) ||
            Number(current.revisionNumber) !== replacement.version ||
            current.reviewStatus !== "changes_requested" ||
            Boolean(current.replacementUploadId)
          ) {
            staleReplacement();
          }
          revision = {
            _id: randomUUID(),
            drawingId,
            revisionNumber: replacement.version + 1,
            sourcePageId: pageId,
            crop: { x: 0, y: 0, width: metadata.width!, height: metadata.height! },
            croppedFileReference: stored.reference,
            ...mappingSnapshot(currentDrawing),
            label: String(current.label),
            reviewStatus: "draft",
            submittedAt: null,
            reviewerId: null,
            reviewedAt: null,
            changeSummary: null,
            annotationLayerId: null,
            annotations: null,
            replacesRevisionId: current._id
          };
          await advanceDesignLifecycle(currentEstimate, session);
          await EstimateDesignSourcePageModel.create([{
            _id: pageId,
            uploadId: currentDrawing.uploadId,
            pageNumber: await nextPageNumber(String(currentDrawing.uploadId), session),
            sourceKind: "replacement",
            normalizedFileReference: stored.reference,
            width: metadata.width,
            height: metadata.height
          }], { session });
          await EstimateDesignRevisionModel.create([revision], { session });
          if (persistPlanRevision) {
            await advancePlanPageForDrawingRevision(String(revision._id), user.id, session);
          }
          const drawingUpdated = await EstimateDesignDrawingModel.updateOne(
            { _id: drawingId, active: true, verified: Boolean(currentDrawing.verified) },
            { $set: { sourcePageId: pageId, verified: false } },
            { session }
          );
          requireMatchedTransition(drawingUpdated, staleReplacement);
          await transitionUploadForReplacement(
            String(currentDrawing.uploadId),
            String(currentDrawing.estimateId),
            session
          );
          await appendEstimateDesignAudit(input.audit, session, {
            actorId: user.id,
            action: "estimate_design_replacement_created",
            entityType: "estimate_design_drawing",
            entityId: drawingId,
            occurredAt: now().toISOString(),
            oldValues: {
              revisionNumber: Number(current.revisionNumber),
              reviewStatus: String(current.reviewStatus)
            },
            newValues: {
              revisionId: String(revision._id),
              revisionNumber: Number(revision.revisionNumber),
              width: Number(metadata.width),
              height: Number(metadata.height)
            }
          });
        });
        return {
          ...drawingDto({ ...drawing, sourcePageId: pageId, verified: false }),
          revision: revisionDto(revision!)
        };
      } catch (error) {
        await cleanupReferences(input.storage, references);
        throw error;
      }
    },

    approvalReadiness(user, estimateId, session) {
      return requireClientVisibleEstimateReader(user, estimateId, session).then(() =>
        calculateApprovalReadinessForDecision(estimateId, session)
      );
    },

    approvalReadinessForDecision(estimateId, session) {
      return calculateApprovalReadinessForDecision(estimateId, session);
    },

    async sourceImage(user, pageId) {
      const page = await EstimateDesignSourcePageModel.findById(pageId).lean();
      if (!page) throw estimateNotFound();
      const upload = await EstimateDesignUploadModel.findById(page.uploadId).lean();
      if (!upload || upload.deletedAt) throw estimateNotFound();
      await requireEstimateWorkspaceReader(user, upload.estimateId);
      return openStoredImage(input.storage, page.normalizedFileReference);
    },

    async revisionImage(user, revisionId) {
      const revision = await EstimateDesignRevisionModel.findById(revisionId).lean();
      if (!revision) throw estimateNotFound();
      const drawing = await EstimateDesignDrawingModel.findById(revision.drawingId).lean();
      if (!drawing || drawing.deletedAt) throw estimateNotFound();
      if (
        user.role === "estimator_sales" ||
        user.role === "designer" ||
        user.role === "super_admin"
      ) {
        await requireEstimateWorkspaceReader(user, String(drawing.estimateId));
      } else if (
        user.role === "client" &&
        ["submitted", "approved", "changes_requested"].includes(String(revision.reviewStatus))
      ) {
        await requireClientEstimate(user, String(drawing.estimateId));
      } else {
        throw estimateNotFound();
      }
      const page = await EstimateDesignSourcePageModel.findById(revision.sourcePageId).lean();
      const upload = page ? await EstimateDesignUploadModel.findById(page.uploadId).lean() : null;
      if (!upload || upload.deletedAt) throw estimateNotFound();
      return openStoredImage(input.storage, revision.croppedFileReference);
    },

    async findOldestClaimableWorkerJob(at) {
      const document = await EstimateDesignExtractionJobModel.findOne(claimableJobFilter(at))
        .sort({ queuedAt: 1, _id: 1 })
        .lean();
      return document ? workerJobDto(document) : null;
    },

    async claimWorkerJob(id, at, leaseExpiresAt) {
      const claimId = randomUUID();
      let outcome:
        | ClaimedEstimateWorkerJob
        | CancelledEstimateWorkerJobClaim
        | null = null;
      await withMongoTransaction(async (session) => {
        const job = await EstimateDesignExtractionJobModel.findOneAndUpdate(
          { _id: id, ...claimableJobFilter(at) },
          {
            $set: {
              status: "processing",
              startedAt: new Date(at),
              leaseExpiresAt: new Date(leaseExpiresAt),
              claimId,
              failureCode: null,
              failureMessage: null
            },
            $inc: { attemptCount: 1 }
          },
          { new: true, runValidators: true, session }
        ).lean();
        if (!job) return;
        const upload = await EstimateDesignUploadModel.findById(job.uploadId)
          .session(session)
          .lean();
        const estimate = upload
          ? await EstimateModel.findById(upload.estimateId)
              .session(session)
              .lean()
          : null;
        if (!upload || upload.deletedAt || !estimate) {
          throw new ApiError(
            500,
            "EXTRACTION_JOB_INVALID",
            "The extraction job source is unavailable."
          );
        }
        if (estimateDesignIsFrozen(estimate)) {
          await terminallyCancelFrozenWorkerJob(
            job,
            upload,
            claimId,
            at,
            session
          );
          outcome = { cancelled: true };
          return;
        }
        const uploadUpdated = await EstimateDesignUploadModel.updateOne(
          {
            _id: upload._id,
            estimateId: upload.estimateId,
            extractionStatus: { $in: ["queued", "processing"] }
          },
          {
            $set: {
              extractionStatus: "processing",
              failureCode: null,
              failureMessage: null
            }
          },
          { session }
        );
        requireMatchedTransition(uploadUpdated, extractionStateConflict);
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: "system-estimate-ocr-worker",
          action: "estimate_design_extraction_claimed",
          entityType: "estimate",
          entityId: String(upload.estimateId),
          occurredAt: new Date(at).toISOString(),
          newValues: {
            uploadId: String(upload._id),
            jobId: String(job._id),
            attemptCount: Number(job.attemptCount)
          }
        });
        outcome = {
          ...workerJobDto(job),
          claimId,
          upload: {
            id: String(upload._id),
            storedFileReference: String(upload.storedFileReference),
            originalFilename: String(upload.originalFilename),
            mimeType: String(upload.mimeType),
            sizeBytes: Number(upload.sizeBytes)
          },
          taxonomy: taxonomyForEstimate(estimate)
        };
      });
      return outcome;
    },

    async workerSource(jobId, claimToken, at) {
      const job = await EstimateDesignExtractionJobModel.findById(jobId).lean();
      if (!job) return null;
      requireEstimateClaim(job, claimToken, at);
      const upload = await EstimateDesignUploadModel.findById(job.uploadId).lean();
      if (!upload || upload.deletedAt) throw estimateNotFound();
      return {
        reference: String(upload.storedFileReference),
        filename: String(upload.originalFilename),
        mimeType: String(upload.mimeType),
        sizeBytes: Number(upload.sizeBytes)
      };
    },

    async renewWorkerLease(jobId, claimToken, at, leaseExpiresAt) {
      const job = await EstimateDesignExtractionJobModel.findById(jobId).lean();
      if (!job) return null;
      requireEstimateClaim(job, claimToken, at);
      const renewed = await EstimateDesignExtractionJobModel.findOneAndUpdate(
        {
          _id: jobId,
          status: "processing",
          claimId: claimToken,
          leaseExpiresAt: { $gt: new Date(at) }
        },
        { $set: { leaseExpiresAt: new Date(leaseExpiresAt) } },
        { new: true, runValidators: true }
      ).lean();
      if (!renewed) staleClaim();
      return workerJobDto(renewed);
    },

    async completeWorkerJob(jobId, claimToken, processedAt, result) {
      const job = await EstimateDesignExtractionJobModel.findById(jobId).lean();
      if (!job) throw estimateNotFound();
      const upload = await EstimateDesignUploadModel.findById(job.uploadId).lean();
      if (
        upload &&
        !upload.deletedAt &&
        deriveEstimateDesignUploadPurpose(upload) === "plan_request_replacement" &&
        job.status === "estimator_review" &&
        String(job.workerResultId) === result.resultId &&
        workerResultClaimMatches(job.workerResultClaimDigest, claimToken)
      ) {
        return workerJobDto(job);
      }
      requireEstimateClaim(job, claimToken, processedAt);
      if (!upload || upload.deletedAt) throw estimateNotFound();
      const purpose = deriveEstimateDesignUploadPurpose(upload);
      const estimate = upload
        ? await EstimateModel.findById(upload.estimateId).lean()
        : null;
      if (!estimate) throw estimateNotFound();
      const taxonomy = taxonomyForEstimate(estimate);
      const mappingContext = mappingContextForEstimate(estimate);
      const resultMode: EstimateResultMode = purpose === "plan_request_replacement"
        ? "plan_request_replacement"
        : purpose === "drawing_replacement"
          ? "replacement"
          : "ordinary";
      const normalized = await normalizeEstimateResult(
        result,
        input.maxUploadBytes,
        resultMode
      );
      if (upload.replacementDrawingId) {
        if (normalized.pages.length !== 1) {
          invalidWorkerResult("A replacement must contain exactly one drawing image.");
        }
        return completeQueuedReplacement(
          job,
          upload,
          claimToken,
          processedAt,
          result.resultId,
          normalized.pages[0]!
        );
      }
      if (purpose === "plan_request_replacement") {
        const snapshot = upload.planRequestReplacement as Record<string, any> | null;
        if (!snapshot || !Array.isArray(snapshot.targets) || snapshot.targets.length === 0) {
          extractionStateConflict();
        }
        try {
          const resolved = matchPlanRequestReplacementPages(
            snapshot.targets.map((target: Record<string, any>) => ({
              drawingId: String(target.drawingId),
              requestedRevisionId: String(target.requestedRevisionId),
              detectedTitle: String(target.detectedTitle),
              normalizedTitle: String(target.normalizedTitle),
              mapping: {
                roomId: target.mapping?.roomId == null ? null : String(target.mapping.roomId),
                scopeSectionId: target.mapping?.scopeSectionId == null ? null : String(target.mapping.scopeSectionId),
                catalogueId: target.mapping?.catalogueId == null ? null : String(target.mapping.catalogueId)
              }
            })),
            normalized.pages.map((page) => {
              const section = page.sections[0]!;
              const mapped = autoMapDrawingTitle(section.proposal.detectedTitle, mappingContext).mapping;
              return {
                pageNumber: page.pageNumber,
                detectedTitle: section.proposal.detectedTitle,
                normalizedTitle: normalizeEstimateDesignTitle(section.proposal.detectedTitle),
                mapping: {
                  roomId: mapped.roomId,
                  scopeSectionId: mapped.scopeSectionId,
                  catalogueId: mapped.catalogueId
                }
              };
            })
          );
          return completePlanRequestReplacement(
            job,
            upload,
            claimToken,
            processedAt,
            result.resultId,
            normalized.pages,
            resolved
          );
        } catch (error) {
          if (error instanceof PlanRequestReplacementMatchError) {
            return failPlanRequestReplacementMatch(
              job,
              upload,
              claimToken,
              processedAt,
              error.code,
              error.message
            );
          }
          throw error;
        }
      }
      const references: string[] = [];
      try {
        const pageDocuments: Array<Record<string, unknown>> = [];
        const drawingDocuments: Array<Record<string, unknown>> = [];
        const revisionDocuments: Array<Record<string, unknown>> = [];
        let completedJob: Record<string, any> | null = null;
        let cancelled = false;
        for (const page of normalized.pages) {
          const section = page.sections[0]!;
          const storedPage = await saveGeneratedImage(input.storage, page.image);
          references.push(storedPage.reference);
          const pageId = randomUUID();
          pageDocuments.push({
            _id: pageId,
            uploadId: upload._id,
            pageNumber: page.pageNumber,
            normalizedFileReference: storedPage.reference,
            width: page.width,
            height: page.height
          });
          const drawingId = randomUUID();
          const revisionId = randomUUID();
          const { mapping } = autoMapDrawingTitle(
            section.proposal.detectedTitle,
            mappingContext
          );
          drawingDocuments.push({
            _id: drawingId,
            uploadId: upload._id,
            sourcePageId: pageId,
            estimateId: upload.estimateId,
            active: true,
            verified: false,
            ...mapping,
            detectedTitle: section.proposal.detectedTitle,
            displayTitle: section.label,
            source: "ocr",
            roomConfidence: section.proposal.room.confidence,
            scopeConfidence: section.proposal.scope.confidence,
            ocrConfidence: section.confidence,
            roomEvidence: section.proposal.room.evidence.map((value) => ({ value })),
            scopeEvidence: section.proposal.scope.evidence.map((value) => ({ value }))
          });
          revisionDocuments.push({
            _id: revisionId,
            drawingId,
            revisionNumber: 1,
            sourcePageId: pageId,
            crop: { ...section.crop },
            croppedFileReference: storedPage.reference,
            ...mapping,
            label: section.label,
            reviewStatus: "draft",
            submittedAt: null,
            reviewerId: null,
            reviewedAt: null,
            changeSummary: null,
            annotationLayerId: null,
            replacesRevisionId: null
          });
        }
        await withMongoTransaction(async (session) => {
          const currentJob = await EstimateDesignExtractionJobModel.findById(jobId)
            .session(session)
            .lean();
          if (!currentJob) throw estimateNotFound();
          requireEstimateClaim(currentJob, claimToken, processedAt);
          const currentUpload = await EstimateDesignUploadModel.findById(currentJob.uploadId)
            .session(session)
            .lean();
          if (
            !currentUpload || currentUpload.deletedAt ||
            String(currentUpload._id) !== String(upload._id) ||
            String(currentUpload.extractionStatus) !== "processing"
          ) {
            extractionStateConflict();
          }
          const currentEstimate = await EstimateModel.findById(currentUpload.estimateId)
            .session(session)
            .lean();
          if (
            !currentEstimate ||
            JSON.stringify(taxonomyForEstimate(currentEstimate)) !== JSON.stringify(taxonomy) ||
            JSON.stringify(mappingContextForEstimate(currentEstimate)) !== JSON.stringify(mappingContext)
          ) {
            extractionStateConflict();
          }
          if (estimateDesignIsFrozen(currentEstimate)) {
            completedJob = await terminallyCancelFrozenWorkerJob(
              currentJob,
              currentUpload,
              claimToken,
              processedAt,
              session
            );
            cancelled = true;
            return;
          }
          await guardDesignLifecycle(currentEstimate, session);
          if (pageDocuments.length) await EstimateDesignSourcePageModel.create(pageDocuments, { session, ordered: true });
          if (drawingDocuments.length) await EstimateDesignDrawingModel.create(drawingDocuments, { session, ordered: true });
          if (revisionDocuments.length) await EstimateDesignRevisionModel.create(revisionDocuments, { session, ordered: true });
          const completed = await EstimateDesignExtractionJobModel.updateOne(
            {
              _id: jobId,
              status: "processing",
              claimId: claimToken,
              uploadId: currentUpload._id,
              leaseExpiresAt: { $gt: new Date(processedAt) }
            },
            {
              $set: {
                status: "estimator_review",
                completedAt: new Date(processedAt),
                leaseExpiresAt: null,
                claimId: null,
                failureCode: null,
                failureMessage: null,
                workerResultId: result.resultId
              }
            },
            { session }
          );
          requireTransition(completed, staleClaim);
          const uploadUpdated = await EstimateDesignUploadModel.updateOne(
            {
              _id: currentUpload._id,
              estimateId: currentUpload.estimateId,
              extractionStatus: "processing"
            },
            {
              $set: {
                extractionStatus: "estimator_review",
                failureCode: null,
                failureMessage: null
              }
            },
            { session }
          );
          requireTransition(uploadUpdated, extractionStateConflict);
          await appendEstimateDesignAudit(input.audit, session, {
            actorId: "system-estimate-ocr-worker",
            action: "estimate_design_extraction_completed",
            entityType: "estimate",
            entityId: String(currentUpload.estimateId),
            occurredAt: new Date(processedAt).toISOString(),
            newValues: {
              uploadId: String(currentUpload._id),
              workerResultId: result.resultId,
              pageCount: pageDocuments.length,
              drawingCount: drawingDocuments.length
            }
          });
          completedJob = {
            ...currentJob,
            status: "estimator_review",
            completedAt: new Date(processedAt),
            leaseExpiresAt: null,
            claimId: null,
            workerResultId: result.resultId
          };
        });
        if (!completedJob) {
          throw new Error("Estimate extraction completion transaction did not complete.");
        }
        if (cancelled) await cleanupReferences(input.storage, references);
        return workerJobDto(completedJob);
      } catch (error) {
        await cleanupReferences(input.storage, references);
        throw error;
      }
    },

    async failWorkerJob(jobId, claimToken, failedAt, code, message) {
      const job = await EstimateDesignExtractionJobModel.findById(jobId).lean();
      if (!job) return null;
      requireEstimateClaim(job, claimToken, failedAt);
      let failed: Record<string, any> | null = null;
      await withMongoTransaction(async (session) => {
        const currentJob = await EstimateDesignExtractionJobModel.findById(jobId)
          .session(session)
          .lean();
        if (!currentJob) throw estimateNotFound();
        requireEstimateClaim(currentJob, claimToken, failedAt);
        const currentUpload = await EstimateDesignUploadModel.findById(currentJob.uploadId)
          .session(session)
          .lean();
        if (!currentUpload || currentUpload.deletedAt || String(currentUpload.extractionStatus) !== "processing") {
          extractionStateConflict();
        }
        const currentEstimate = await EstimateModel.findById(
          currentUpload.estimateId
        ).session(session).lean();
        if (!currentEstimate) throw estimateNotFound();
        if (estimateDesignIsFrozen(currentEstimate)) {
          failed = await terminallyCancelFrozenWorkerJob(
            currentJob,
            currentUpload,
            claimToken,
            failedAt,
            session
          );
          if (deriveEstimateDesignUploadPurpose(currentUpload) === "plan_request_replacement") {
            await releasePlanRequestReplacementReservations(currentUpload, session);
          }
          return;
        }
        await guardDesignLifecycle(currentEstimate, session);
        failed = await EstimateDesignExtractionJobModel.findOneAndUpdate(
          {
            _id: jobId,
            uploadId: currentUpload._id,
            status: "processing",
            claimId: claimToken,
            leaseExpiresAt: { $gt: new Date(failedAt) }
          },
          {
            $set: {
              status: "processing_failed",
              completedAt: new Date(failedAt),
              leaseExpiresAt: null,
              claimId: null,
              failureCode: code,
              failureMessage: message
            }
          },
          { new: true, runValidators: true, session }
        ).lean();
        if (!failed) staleClaim();
        const uploadUpdated = await EstimateDesignUploadModel.updateOne(
          {
            _id: currentUpload._id,
            estimateId: currentUpload.estimateId,
            extractionStatus: "processing"
          },
          {
            $set: {
              extractionStatus: "processing_failed",
              failureCode: code,
              failureMessage: message
            }
          },
          { session }
        );
        requireTransition(uploadUpdated, extractionStateConflict);
        if (currentUpload.replacesRevisionId) {
          const released = await EstimateDesignRevisionModel.updateOne(
            {
              _id: currentUpload.replacesRevisionId,
              replacementUploadId: currentUpload._id,
              reviewStatus: "changes_requested"
            },
            { $set: { replacementUploadId: null } },
            { session }
          );
          requireMatchedTransition(released, extractionStateConflict);
        }
        if (deriveEstimateDesignUploadPurpose(currentUpload) === "plan_request_replacement") {
          await releasePlanRequestReplacementReservations(currentUpload, session);
        }
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: "system-estimate-ocr-worker",
          action: "estimate_design_extraction_failed",
          entityType: "estimate",
          entityId: String(currentUpload.estimateId),
          occurredAt: new Date(failedAt).toISOString(),
          newValues: {
            uploadId: String(currentUpload._id),
            failureCode: code
          }
        });
      });
      return workerJobDto(failed!);
    },

    async createManualDrawing(user, pageId, manualInput) {
      const page = await EstimateDesignSourcePageModel.findById(pageId).lean();
      if (!page) throw estimateNotFound();
      const upload = await EstimateDesignUploadModel.findById(page.uploadId).lean();
      if (!upload || upload.deletedAt) throw estimateNotFound();
      const estimate = await requireOwnedEditableEstimate(user, String(upload.estimateId));
      requireManualDrawingState(upload);
      resolveDeprecatedMapping(manualInput, estimate);
      if (
        !cropIsWithinPage(
          manualInput.crop,
          Number(page.width),
          Number(page.height)
        )
      ) {
        invalidManualCrop();
      }

      let generatedReference: string | null = null;
      let savedDrawing: Record<string, any> | null = null;
      let savedRevision: Record<string, any> | null = null;
      try {
        const source = await input.storage.read(String(page.normalizedFileReference));
        const image = await sharp(source)
          .extract({
            left: manualInput.crop.x,
            top: manualInput.crop.y,
            width: manualInput.crop.width,
            height: manualInput.crop.height
          })
          .png()
          .toBuffer();
        const stored = await input.storage.saveGenerated({
          data: image,
          extension: ".png"
        });
        generatedReference = stored.reference;

        await withMongoTransaction(async (session) => {
          const currentPage = await EstimateDesignSourcePageModel.findById(pageId)
            .session(session)
            .lean();
          if (!currentPage) throw estimateNotFound();
          const currentUpload = await EstimateDesignUploadModel.findById(
            currentPage.uploadId
          ).session(session).lean();
          if (
            !currentUpload || currentUpload.deletedAt ||
            String(currentUpload._id) !== String(upload._id) ||
            String(currentUpload.estimateId) !== String(upload.estimateId)
          ) {
            extractionStateConflict();
          }
          const currentEstimate = await requireOwnedEditableEstimate(
            user,
            String(currentUpload.estimateId),
            session
          );
          requireManualDrawingState(currentUpload);
          await guardDesignLifecycle(currentEstimate, session);
          const mapping = resolveDeprecatedMapping(manualInput, currentEstimate);
          if (
            !cropIsWithinPage(
              manualInput.crop,
              Number(currentPage.width),
              Number(currentPage.height)
            )
          ) {
            invalidManualCrop();
          }

          const drawingId = randomUUID();
          const revisionId = randomUUID();
          const displayTitle = manualInput.displayTitle
            .replace(/\s+/g, " ")
            .trim();
          savedDrawing = {
            _id: drawingId,
            uploadId: currentUpload._id,
            sourcePageId: currentPage._id,
            estimateId: currentUpload.estimateId,
            active: true,
            verified: true,
            ...mapping,
            detectedTitle: displayTitle,
            displayTitle,
            source: "manual",
            roomConfidence: null,
            scopeConfidence: null,
            ocrConfidence: null,
            roomEvidence: [],
            scopeEvidence: []
          };
          savedRevision = {
            _id: revisionId,
            drawingId,
            revisionNumber: 1,
            sourcePageId: currentPage._id,
            crop: { ...manualInput.crop },
            croppedFileReference: generatedReference,
            ...mapping,
            label: displayTitle,
            reviewStatus: "draft",
            submittedAt: null,
            reviewerId: null,
            reviewedAt: null,
            changeSummary: null,
            annotationLayerId: null,
            annotations: null,
            replacementUploadId: null,
            replacesRevisionId: null
          };
          await EstimateDesignDrawingModel.create([savedDrawing], { session });
          await EstimateDesignRevisionModel.create([savedRevision], { session });

          if (currentUpload.extractionStatus === "processing_failed") {
            const uploadRecovered = await EstimateDesignUploadModel.updateOne(
              {
                _id: currentUpload._id,
                estimateId: currentUpload.estimateId,
                extractionStatus: "processing_failed"
              },
              {
                $set: {
                  extractionStatus: "estimator_review",
                  failureCode: null,
                  failureMessage: null
                }
              },
              { session }
            );
            requireTransition(uploadRecovered, extractionStateConflict);
            const jobRecovered = await EstimateDesignExtractionJobModel.updateOne(
              {
                uploadId: currentUpload._id,
                status: "processing_failed"
              },
              {
                $set: {
                  status: "estimator_review",
                  failureCode: null,
                  failureMessage: null,
                  claimId: null,
                  leaseExpiresAt: null
                }
              },
              { session }
            );
            requireTransition(jobRecovered, extractionStateConflict);
          }
          await appendEstimateDesignAudit(input.audit, session, {
            actorId: user.id,
            action: "estimate_design_manual_drawing_created",
            entityType: "estimate_design_drawing",
            entityId: drawingId,
            occurredAt: now().toISOString(),
            newValues: {
              estimateId: String(currentUpload.estimateId),
              uploadId: String(currentUpload._id),
              sourcePageId: String(currentPage._id),
              revisionId,
              revisionNumber: 1,
              ...mapping,
              crop: { ...manualInput.crop }
            }
          });
        });
      } catch (error) {
        if (generatedReference) {
          await cleanupReferences(input.storage, [generatedReference]);
          throw error;
        }
        if (error instanceof ApiError) throw error;
        throw new ApiError(
          503,
          "FILE_STORAGE_ERROR",
          "The manual drawing crop could not be stored."
        );
      }
      if (!savedDrawing || !savedRevision) {
        throw new Error("Manual drawing transaction did not complete.");
      }
      return {
        ...drawingDto(savedDrawing),
        revision: revisionDto(savedRevision)
      };
    },

    async assignEstimateItem(user, drawingId, assignment) {
      const drawing = await EstimateDesignDrawingModel.findById(drawingId).lean();
      if (!drawing || drawing.deletedAt) throw estimateNotFound();
      const estimate = await requireOwnedEstimate(user, String(drawing.estimateId));
      const latest = await EstimateDesignRevisionModel.findOne({ drawingId })
        .sort({ revisionNumber: -1 })
        .lean();
      if (!latest) throw estimateNotFound();
      if (Number(latest.revisionNumber) !== assignment.version) staleDrawing();
      if (!estimateAllowsDrawingEdit(estimate, user, latest)) drawingLocked();
      if (!drawing.active || !["draft", "changes_requested"].includes(String(latest.reviewStatus))) drawingLocked();
      resolveExactMapping(assignment, estimate);

      let savedDrawing: Record<string, any> | null = null;
      let savedRevision: Record<string, any> | null = null;
      await withMongoTransaction(async (session) => {
        const currentDrawing = await EstimateDesignDrawingModel.findById(drawingId)
          .session(session)
          .lean();
        if (!currentDrawing || currentDrawing.deletedAt) throw estimateNotFound();
        const currentEstimate = await requireOwnedEstimate(user, String(currentDrawing.estimateId), session);
        const currentUpload = await EstimateDesignUploadModel.findById(currentDrawing.uploadId).session(session).lean();
        const currentJob = await EstimateDesignExtractionJobModel.findOne({ uploadId: currentDrawing.uploadId })
          .session(session)
          .lean();
        const current = await EstimateDesignRevisionModel.findOne({ drawingId })
          .sort({ revisionNumber: -1 })
          .session(session)
          .lean();
        if (!current || Number(current.revisionNumber) !== assignment.version) {
          staleDrawing();
        }
        if (
          !currentDrawing.active ||
          !currentUpload || currentUpload.deletedAt ||
          !currentJob ||
          String(currentUpload.estimateId) !== String(currentDrawing.estimateId) ||
          String(currentUpload.extractionStatus) !== "estimator_review" ||
          String(currentJob.status) !== "estimator_review" ||
          !estimateAllowsDrawingEdit(currentEstimate, user, current) ||
          !["draft", "changes_requested"].includes(String(current.reviewStatus))
        ) {
          drawingLocked();
        }
        await guardDesignLifecycle(currentEstimate, session);
        const mapping = resolveExactMapping(assignment, currentEstimate);
        const revision = {
          _id: randomUUID(),
          drawingId,
          revisionNumber: Number(current.revisionNumber) + 1,
          sourcePageId: current.sourcePageId,
          crop: { ...current.crop },
          croppedFileReference: current.croppedFileReference,
          ...mapping,
          label: String(currentDrawing.displayTitle),
          reviewStatus: "draft",
          submittedAt: null,
          reviewerId: null,
          reviewedAt: null,
          changeSummary: null,
          annotationLayerId: null,
          annotations: null,
          replacementUploadId: null,
          replacesRevisionId: current._id
        };
        const guarded = await EstimateDesignRevisionModel.updateOne(
          {
            _id: current._id,
            drawingId,
            revisionNumber: assignment.version,
            reviewStatus: { $in: ["draft", "changes_requested"] }
          },
          { $set: { reviewStatus: current.reviewStatus }, $currentDate: { updatedAt: true } },
          { session }
        );
        if (guarded.matchedCount !== 1) staleDrawing();
        await EstimateDesignRevisionModel.create([revision], { session });
        const updated = await EstimateDesignDrawingModel.updateOne(
          {
            _id: drawingId,
            active: true,
            roomId: currentDrawing.roomId ?? null,
            scopeSectionId: currentDrawing.scopeSectionId ?? null,
            catalogueId: currentDrawing.catalogueId ?? null,
            mappingStatus: currentDrawing.mappingStatus ?? "misc",
            verified: Boolean(currentDrawing.verified)
          },
          { $set: mapping },
          { session, runValidators: true }
        );
        if (updated.matchedCount !== 1) staleDrawing();
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: user.id,
          action: "estimate_design_item_assigned",
          entityType: "estimate_design_drawing",
          entityId: drawingId,
          occurredAt: now().toISOString(),
          oldValues: { ...mappingSnapshot(currentDrawing), revisionNumber: Number(current.revisionNumber) },
          newValues: { ...mapping, revisionNumber: Number(revision.revisionNumber) }
        });
        savedDrawing = { ...currentDrawing, ...mapping };
        savedRevision = revision;
      });
      if (!savedDrawing || !savedRevision) throw new Error("Estimate item assignment transaction did not complete.");
      return { ...drawingDto(savedDrawing), revision: revisionDto(savedRevision) };
    },

    async editDrawing(user, drawingId, change) {
      const drawing = await EstimateDesignDrawingModel.findById(drawingId).lean();
      if (!drawing || drawing.deletedAt) throw estimateNotFound();
      const estimate = await requireOwnedEstimate(user, drawing.estimateId);
      const latest = await EstimateDesignRevisionModel.findOne({ drawingId })
        .sort({ revisionNumber: -1 })
        .lean();
      if (!latest) throw estimateNotFound();
      if (!estimateAllowsDrawingEdit(estimate, user, latest)) {
        throw new ApiError(409, "ESTIMATE_DESIGN_LOCKED", "This estimate design is read-only.");
      }
      if (latest.reviewStatus === "approved" || latest.reviewStatus === "submitted") {
        throw new ApiError(409, "ESTIMATE_DRAWING_LOCKED", "This drawing revision is read-only.");
      }
      if (Number(latest.revisionNumber) !== change.version) {
        throw new ApiError(409, "STALE_ESTIMATE_DRAWING", "The drawing changed before this update.");
      }
      if (hasMappingChange(change)) {
        resolveDeprecatedMapping(change as DeprecatedMappingChange, estimate);
      }
      const verified = change.verified ?? Boolean(drawing.verified);
      const page = await EstimateDesignSourcePageModel.findById(drawing.sourcePageId).lean();
      if (!page) throw estimateNotFound();
      const crop = change.crop ? { ...change.crop } : { ...latest.crop };
      if (!cropIsWithinPage(crop, Number(page.width), Number(page.height))) {
        throw new ApiError(400, "INVALID_WORKER_RESULT", "Drawing crops must remain within their source page.");
      }
      const displayTitle = change.displayTitle?.replace(/\s+/g, " ").trim() ?? String(drawing.displayTitle);
      let croppedFileReference = String(latest.croppedFileReference);
      let generatedReference: string | null = null;
      if (change.crop) {
        try {
          const source = await input.storage.read(String(page.normalizedFileReference));
          const image = await sharp(source)
            .extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
            .png()
            .toBuffer();
          const stored = await input.storage.saveGenerated({ data: image, extension: ".png" });
          generatedReference = stored.reference;
          croppedFileReference = stored.reference;
        } catch (error) {
          if (error instanceof ApiError) throw error;
          throw new ApiError(503, "FILE_STORAGE_ERROR", "The corrected crop could not be stored.");
        }
      }
      let savedDrawing: Record<string, any> | null = null;
      let savedRevision: Record<string, any> | null = null;
      try {
        await withMongoTransaction(async (session) => {
          const currentDrawing = await EstimateDesignDrawingModel.findById(drawingId)
            .session(session)
            .lean();
          if (!currentDrawing || currentDrawing.deletedAt) throw estimateNotFound();
          const currentEstimate = await requireOwnedEstimate(
            user,
            String(currentDrawing.estimateId),
            session
          );
          if (!currentDrawing.active) {
            drawingLocked();
          }
          const currentUpload = await EstimateDesignUploadModel.findById(
            currentDrawing.uploadId
          )
            .session(session)
            .lean();
          const currentJob = await EstimateDesignExtractionJobModel.findOne({
            uploadId: currentDrawing.uploadId
          })
            .session(session)
            .lean();
          if (
            !currentUpload || currentUpload.deletedAt ||
            !currentJob ||
            String(currentUpload.estimateId) !== String(currentDrawing.estimateId) ||
            String(currentUpload.extractionStatus) !== "estimator_review" ||
            String(currentJob.status) !== "estimator_review"
          ) {
            drawingLocked();
          }
          const current = await EstimateDesignRevisionModel.findOne({ drawingId })
            .sort({ revisionNumber: -1 })
            .session(session)
            .lean();
          if (!current || Number(current.revisionNumber) !== change.version) {
            staleDrawing();
          }
          if (!estimateAllowsDrawingEdit(currentEstimate, user, current)) {
            drawingLocked();
          }
          if (!["draft", "changes_requested"].includes(String(current.reviewStatus))) {
            drawingLocked();
          }
          await guardDesignLifecycle(currentEstimate, session);
          const mapping = hasMappingChange(change)
            ? resolveDeprecatedMapping(change as DeprecatedMappingChange, currentEstimate)
            : mappingSnapshot(currentDrawing);
          assertEstimateDesignMapping(mapping);
          const currentVerified = change.verified ?? Boolean(currentDrawing.verified);
          const currentPage = await EstimateDesignSourcePageModel.findById(
            currentDrawing.sourcePageId
          )
            .session(session)
            .lean();
          if (!currentPage) throw estimateNotFound();
          const currentCrop = change.crop ? { ...change.crop } : { ...current.crop };
          if (
            !cropIsWithinPage(
              currentCrop,
              Number(currentPage.width),
              Number(currentPage.height)
            )
          ) {
            throw new ApiError(
              400,
              "INVALID_WORKER_RESULT",
              "Drawing crops must remain within their source page."
            );
          }
          const currentDisplayTitle =
            change.displayTitle?.replace(/\s+/g, " ").trim() ??
            String(currentDrawing.displayTitle);
          const revision = {
            _id: randomUUID(),
            drawingId,
            revisionNumber: change.version + 1,
            sourcePageId: currentDrawing.sourcePageId,
            crop: currentCrop,
            croppedFileReference,
            ...mapping,
            label: currentDisplayTitle,
            reviewStatus: "draft",
            submittedAt: null,
            reviewerId: null,
            reviewedAt: null,
            changeSummary: null,
            annotationLayerId: null,
            replacesRevisionId: current._id
          };
          const guarded = await EstimateDesignRevisionModel.updateOne(
            {
              _id: current._id,
              drawingId,
              revisionNumber: change.version,
              reviewStatus: { $in: ["draft", "changes_requested"] }
            },
            {
              $set: { reviewStatus: current.reviewStatus },
              $currentDate: { updatedAt: true }
            },
            { session }
          );
          if (guarded.matchedCount !== 1) staleDrawing();
          await EstimateDesignRevisionModel.create([revision], { session });
          const mappingCorrected =
            String(currentDrawing.displayTitle) !== currentDisplayTitle ||
            (currentDrawing.roomId ?? null) !== mapping.roomId ||
            (currentDrawing.scopeSectionId ?? null) !== mapping.scopeSectionId ||
            (currentDrawing.catalogueId ?? null) !== mapping.catalogueId ||
            (currentDrawing.mappingStatus ?? "misc") !== mapping.mappingStatus;
          const cropCorrected = !sameCrop(current.crop, currentCrop);
          const newlyVerified =
            !Boolean(currentDrawing.verified) && currentVerified;
          const updated = await EstimateDesignDrawingModel.updateOne(
            {
              _id: drawingId,
              active: true,
              uploadId: currentDrawing.uploadId,
              sourcePageId: currentDrawing.sourcePageId,
              displayTitle: currentDrawing.displayTitle,
              roomId: currentDrawing.roomId ?? null,
              scopeSectionId: currentDrawing.scopeSectionId ?? null,
              catalogueId: currentDrawing.catalogueId ?? null,
              mappingStatus: currentDrawing.mappingStatus ?? "misc",
              verified: Boolean(currentDrawing.verified)
            },
            {
              $set: {
                displayTitle: currentDisplayTitle,
                ...mapping,
                verified: currentVerified
              }
            },
            { session }
          );
          if (updated.matchedCount !== 1) staleDrawing();
          if (mappingCorrected) {
            await appendEstimateDesignAudit(input.audit, session, {
              actorId: user.id,
              action: "estimate_design_mapping_corrected",
              entityType: "estimate_design_drawing",
              entityId: drawingId,
              occurredAt: now().toISOString(),
              oldValues: {
                displayTitle: String(currentDrawing.displayTitle),
                ...mappingSnapshot(currentDrawing),
                revisionNumber: Number(current.revisionNumber)
              },
              newValues: {
                displayTitle: currentDisplayTitle,
                ...mapping,
                revisionNumber: Number(revision.revisionNumber)
              }
            });
          }
          if (cropCorrected) {
            await appendEstimateDesignAudit(input.audit, session, {
              actorId: user.id,
              action: "estimate_design_crop_corrected",
              entityType: "estimate_design_drawing",
              entityId: drawingId,
              occurredAt: now().toISOString(),
              oldValues: {
                crop: { ...current.crop },
                revisionNumber: Number(current.revisionNumber)
              },
              newValues: {
                crop: currentCrop,
                revisionNumber: Number(revision.revisionNumber)
              }
            });
          }
          if (newlyVerified) {
            await appendEstimateDesignAudit(input.audit, session, {
              actorId: user.id,
              action: "estimate_design_verified",
              entityType: "estimate_design_drawing",
              entityId: drawingId,
              occurredAt: now().toISOString(),
              oldValues: { verified: false },
              newValues: {
                verified: true,
                revisionNumber: Number(revision.revisionNumber),
                ...mapping
              }
            });
          }
          savedDrawing = {
            ...currentDrawing,
            displayTitle: currentDisplayTitle,
            ...mapping,
            verified: currentVerified
          };
          savedRevision = revision;
        });
      } catch (error) {
        if (generatedReference) await cleanupReferences(input.storage, [generatedReference]);
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === 11000
        ) {
          staleDrawing();
        }
        throw error;
      }
      if (!savedDrawing || !savedRevision) {
        throw new Error("Estimate drawing transaction did not complete.");
      }
      return {
        ...drawingDto(savedDrawing),
        revision: revisionDto(savedRevision)
      };
    },

    async deleteUpload(user, uploadId) {
      return deleteEstimateDesignUpload({ user, uploadId, audit: input.audit, occurredAt: now(), transaction: withMongoTransaction, guardLifecycle: guardDesignLifecycle });
    },

    async retryUpload(user, uploadId) {
      const upload = await EstimateDesignUploadModel.findById(uploadId).lean();
      if (!upload || upload.deletedAt) throw estimateNotFound();
      await requireOwnedEditableEstimate(user, String(upload.estimateId));
      const queuedAt = now();
      let saved: Record<string, any> | null = null;
      await withMongoTransaction(async (session) => {
        const currentUpload = await EstimateDesignUploadModel.findById(uploadId).session(session).lean();
        if (!currentUpload || currentUpload.deletedAt) throw estimateNotFound();
        const estimate = await requireOwnedEstimate(user, String(currentUpload.estimateId), session);
        if (!estimateDesignIsEditableForActor(estimate, user)) drawingLocked();
        const job = await EstimateDesignExtractionJobModel.findOne({ uploadId }).session(session).lean();
        if (currentUpload.failureCode === "ESTIMATE_DESIGN_UPLOAD_DELETED" || job?.failureCode === "ESTIMATE_DESIGN_UPLOAD_DELETED") {
          throw new ApiError(409, "ESTIMATE_DESIGN_UPLOAD_LOCKED", "A deleted design source cannot be retried.");
        }
        if (!job || currentUpload.extractionStatus !== "processing_failed" || job.status !== "processing_failed") {
          extractionStateConflict();
        }
        await guardDesignLifecycle(estimate, session);
        if (deriveEstimateDesignUploadPurpose(currentUpload) === "plan_request_replacement") {
          const snapshot = currentUpload.planRequestReplacement as Record<string, any> | null;
          const request = snapshot
            ? await EstimatePlanChangeRequestModel.findOne({
                _id: snapshot.requestId,
                estimateId: currentUpload.estimateId,
                sourcePageId: snapshot.sourcePageId,
                status: "open",
                version: snapshot.requestVersion
              }).session(session).lean()
            : null;
          if (!request || !Array.isArray(snapshot?.targets) || snapshot.targets.length === 0) {
            stalePlanRequestReplacement();
          }
          for (const target of snapshot.targets) {
            const currentTarget = request.targets.find((candidate: Record<string, any>) =>
              String(candidate.drawingId) === String(target.drawingId) &&
              String(candidate.requestedRevisionId) === String(target.requestedRevisionId) &&
              candidate.status === "open"
            );
            const drawing = currentTarget
              ? await EstimateDesignDrawingModel.findOne({
                  _id: target.drawingId,
                  estimateId: currentUpload.estimateId,
                  active: true
                }).session(session).lean()
              : null;
            const latest = drawing
              ? await EstimateDesignRevisionModel.findOne({ drawingId: drawing._id })
                  .sort({ revisionNumber: -1 }).session(session).lean()
              : null;
            if (
              !drawing ||
              !latest ||
              String(latest._id) !== String(target.requestedRevisionId) ||
              latest.reviewStatus !== "changes_requested" ||
              latest.replacementUploadId != null
            ) {
              stalePlanRequestReplacement();
            }
            const reserved = await EstimateDesignRevisionModel.updateOne({
              _id: latest._id,
              drawingId: drawing._id,
              reviewStatus: "changes_requested",
              replacementUploadId: null
            }, { $set: { replacementUploadId: currentUpload._id } }, { session });
            requireMatchedTransition(reserved, stalePlanRequestReplacement);
          }
        } else if (currentUpload.replacesRevisionId) {
          const drawing = await EstimateDesignDrawingModel.findById(currentUpload.replacementDrawingId).session(session).lean();
          if (!drawing || !drawing.active || drawing.deletedAt) drawingLocked();
          const reserved = await EstimateDesignRevisionModel.updateOne(
            {
              _id: currentUpload.replacesRevisionId,
              drawingId: currentUpload.replacementDrawingId,
              revisionNumber: currentUpload.replacementVersion,
              reviewStatus: "changes_requested",
              replacementUploadId: { $in: [null] }
            },
            { $set: { replacementUploadId: currentUpload._id } },
            { session }
          );
          requireMatchedTransition(reserved, staleReplacement);
        }
        const resetJob = await EstimateDesignExtractionJobModel.updateOne(
          { _id: job._id, uploadId, status: "processing_failed" },
          { $set: { status: "queued", queuedAt, startedAt: null, completedAt: null, leaseExpiresAt: null, claimId: null, failureCode: null, failureMessage: null, workerResultId: null, workerResultClaimDigest: null } },
          { session }
        );
        requireTransition(resetJob, extractionStateConflict);
        const resetUpload = await EstimateDesignUploadModel.updateOne(
          { _id: uploadId, estimateId: currentUpload.estimateId, extractionStatus: "processing_failed" },
          { $set: { extractionStatus: "queued", failureCode: null, failureMessage: null } },
          { session }
        );
        requireTransition(resetUpload, extractionStateConflict);
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: user.id,
          action: "estimate_design_upload_retried",
          entityType: "estimate",
          entityId: String(currentUpload.estimateId),
          occurredAt: queuedAt.toISOString(),
          oldValues: {
            extractionStatus: "processing_failed"
          },
          newValues: {
            extractionStatus: "queued",
            uploadId,
            jobId: String(job._id),
            replacement: deriveEstimateDesignUploadPurpose(currentUpload) !== "ordinary"
          }
        });
        saved = { ...currentUpload, extractionStatus: "queued", failureCode: null, failureMessage: null };
      });
      if (!saved) throw new Error("Estimate upload retry did not complete.");
      return uploadDto(saved, false, user.role === "designer");
    },

    async removeDrawing(user, drawingId, version) {
      const drawing = await EstimateDesignDrawingModel.findById(drawingId).lean();
      if (!drawing || drawing.deletedAt) throw estimateNotFound();
      await requireOwnedEditableEstimate(user, String(drawing.estimateId));
      const latest = await EstimateDesignRevisionModel.findOne({ drawingId }).sort({ revisionNumber: -1 }).lean();
      if (!latest || !drawing.active || drawing.verified || latest.reviewStatus !== "draft" || Number(latest.revisionNumber) !== version) {
        drawingLocked();
      }
      await withMongoTransaction(async (session) => {
        const currentDrawing = await EstimateDesignDrawingModel.findById(drawingId).session(session).lean();
        if (!currentDrawing || currentDrawing.deletedAt) throw estimateNotFound();
        const estimate = await requireOwnedEstimate(user, String(currentDrawing.estimateId), session);
        if (!estimateDesignIsEditableForActor(estimate, user)) drawingLocked();
        const currentRevision = await EstimateDesignRevisionModel.findOne({ drawingId }).sort({ revisionNumber: -1 }).session(session).lean();
        if (!currentRevision || !currentDrawing.active || currentDrawing.verified || currentRevision.reviewStatus !== "draft" || Number(currentRevision.revisionNumber) !== version) drawingLocked();
        await guardDesignLifecycle(estimate, session);
        const removed = await EstimateDesignDrawingModel.updateOne(
          { _id: drawingId, estimateId: currentDrawing.estimateId, active: true, verified: false },
          { $set: { active: false } },
          { session }
        );
        requireTransition(removed, staleDrawing);
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: user.id,
          action: "estimate_design_drawing_removed",
          entityType: "estimate_design_drawing",
          entityId: drawingId,
          occurredAt: now().toISOString(),
          oldValues: {
            active: true,
            revisionNumber: Number(currentRevision.revisionNumber)
          },
          newValues: { active: false }
        });
      });
      return { id: drawingId, active: false };
    },

    async submitDrawings(user, estimateId) {
      const submittedAt = now();
      const requestEstimate = await requireOwnedEstimate(user, estimateId);
      assertDrawingSubmissionIsLayout(requestEstimate);
      const requestDrawings = await EstimateDesignDrawingModel.find({
        estimateId,
        active: true
      })
        .sort({ _id: 1 })
        .lean();
      await assertEstimateDesignWorkflowAllowed(requestEstimate, {
        roomIds: designDrawingRoomIds(requestDrawings)
      });
      const requestRevisionIds = new Map<string, string | null>();
      let returnedDrawingPending = false;
      for (const drawing of requestDrawings) {
        const revision = await EstimateDesignRevisionModel.findOne({
          drawingId: drawing._id
        })
          .sort({ revisionNumber: -1 })
          .lean();
        requestRevisionIds.set(
          String(drawing._id),
          revision ? String(revision._id) : null
        );
        returnedDrawingPending ||= revision?.reviewStatus === "changes_requested";
      }
      // Preserve stale/readiness guard ordering inside the transaction. Render
      // only a potentially submittable plan, before opening that transaction.
      const preparedDocuments: PreparedPlanDocuments | undefined = requestEstimate.status === "client_approved" &&
        user.role === "designer" && requestDrawings.length > 0 && !returnedDrawingPending
        ? await planDocuments.prepareForSubmission(user, estimateId) : undefined;
      let submittedCount = 0;
      let preparedReview: {
        roundId: string;
        designPlanVersion: number;
      } | null = null;
      await withMongoTransaction(async (session) => {
        const estimate = await requireOwnedEstimate(user, estimateId, session);
        assertDrawingSubmissionIsLayout(estimate);
        if (!estimateCanSubmitForActor(estimate, user)) {
          throw new ApiError(
            409,
            "ESTIMATE_DESIGN_LOCKED",
            "This estimate design is read-only."
          );
        }
        const drawings = await EstimateDesignDrawingModel.find({
          estimateId,
          active: true
        })
          .sort({ _id: 1 })
          .session(session)
          .lean();
        if (drawings.length === 0) {
          throw new ApiError(
            409,
            "ESTIMATE_DRAWINGS_EMPTY",
            "Add at least one drawing before submitting."
          );
        }
        await assertEstimateDesignWorkflowAllowed(estimate, {
          roomIds: designDrawingRoomIds(drawings)
        }, session);
        const extractionCandidates = await EstimateDesignUploadModel.find({
          deletedAt: null,
          estimateId,
          extractionStatus: { $in: ["queued", "processing"] }
        }).session(session).lean();
        if (extractionCandidates.some((upload) =>
          ["queued", "processing"].includes(String(upload.extractionStatus))
        )) {
          throw new ApiError(
            409,
            "ESTIMATE_DESIGN_EXTRACTION_PENDING",
            "Wait for every uploaded Design plan to finish extracting before submission."
          );
        }
        if (
          drawings.length !== requestDrawings.length ||
          drawings.some(
            (drawing, index) =>
              String(drawing._id) !== String(requestDrawings[index]?._id)
          )
        ) {
          staleDrawing();
        }
        const latest: Array<Record<string, any> | null> = [];
        for (const drawing of drawings) {
          latest.push(
            await EstimateDesignRevisionModel.findOne({
              drawingId: drawing._id
            })
              .sort({ revisionNumber: -1 })
              .session(session)
              .lean()
          );
        }
        if (
          latest.some(
            (revision, index) =>
              (revision ? String(revision._id) : null) !==
              requestRevisionIds.get(String(drawings[index]!._id))
          )
        ) {
          staleDrawing();
        }
        for (let index = 0; index < drawings.length; index += 1) {
          const drawing = drawings[index]!;
          const revision = latest[index];
          assertEstimateDesignMapping({
            roomId: drawing.roomId ?? null,
            scopeSectionId: drawing.scopeSectionId ?? null,
            catalogueId: drawing.catalogueId ?? null,
            mappingStatus: drawing.mappingStatus ?? "misc"
          });
          if (!revision) {
            throw new ApiError(
              409,
              "ESTIMATE_DRAWINGS_INCOMPLETE",
              "Every active drawing requires a current revision before submission."
            );
          }
        }
        if (
          user.role === "designer" &&
          estimate.status === "client_approved" &&
          latest.some((revision) => revision?.reviewStatus === "changes_requested")
        ) {
          throw new ApiError(
            409,
            "DESIGN_PLAN_RETURNED_DRAWINGS_PENDING",
            "Replace every returned drawing before submitting. Uploading a new plan adds another file; if it supersedes an old plan, remove the eligible old upload after checking the new plan."
          );
        }
        const draftLatest = latest.filter(
          (revision): revision is Record<string, any> =>
            Boolean(revision && revision.reviewStatus === "draft")
        );
        const resubmittingApprovedPlan =
          estimate.status === "client_approved" &&
          estimate.designPlanStatus === "changes_requested" &&
          draftLatest.length === 0;
        if (
          estimate.status === "client_approved" &&
          draftLatest.length === 0 &&
          estimate.designPlanStatus !== "changes_requested"
        ) {
          throw new ApiError(
            409,
            "DESIGN_PLAN_NO_CHANGES",
            "Update at least one Design drawing before submitting a new review."
          );
        }
        const revisionsForSubmission = resubmittingApprovedPlan
          ? latest.filter(
              (revision): revision is Record<string, any> =>
                Boolean(revision && revision.reviewStatus === "approved")
            )
          : draftLatest;
        const revisionsForSubmissionIds = new Set(
          revisionsForSubmission.map((revision) => String(revision._id))
        );
        const uploadIdSet = new Set<string>();
        for (let index = 0; index < drawings.length; index += 1) {
          const revision = latest[index];
          if (!revision || !revisionsForSubmissionIds.has(String(revision._id))) continue;
          uploadIdSet.add(String(drawings[index]!.uploadId));
          const sourcePage = await EstimateDesignSourcePageModel.findById(
            revision.sourcePageId
          ).session(session).lean();
          if (!sourcePage) throw estimateNotFound();
          uploadIdSet.add(String(sourcePage.uploadId));
        }
        const attachmentUploadIdSet = new Set<string>();
        for (let index = 0; index < drawings.length; index += 1) {
          attachmentUploadIdSet.add(String(drawings[index]!.uploadId));
          const revision = latest[index]!;
          const sourcePage = await EstimateDesignSourcePageModel.findById(
            revision.sourcePageId
          ).session(session).lean();
          if (!sourcePage) throw estimateNotFound();
          attachmentUploadIdSet.add(String(sourcePage.uploadId));
        }
        const uploadIds = [...uploadIdSet];
        const readyUploadStates: Array<{
          upload: Record<string, any>;
          job: Record<string, any>;
        }> = [];
        for (const uploadId of uploadIds) {
          const upload = await EstimateDesignUploadModel.findById(uploadId)
            .session(session)
            .lean();
          const job = await EstimateDesignExtractionJobModel.findOne({
            uploadId
          })
            .session(session)
            .lean();
          if (
            !upload ||
            !job ||
            String(upload.estimateId) !== estimateId
          ) {
            extractionStateConflict();
          }
          if (
            String(upload.extractionStatus) === "estimator_review" &&
            String(job.status) === "estimator_review"
          ) {
            readyUploadStates.push({ upload, job });
          }
        }
        await assertDesignLayoutSubmission(estimate, session, preparedDocuments);
        await guardDesignLifecycle(estimate, session);
        const revisionIds = revisionsForSubmission.map((revision) => revision._id);
        const updated = await EstimateDesignRevisionModel.updateMany(
          {
            _id: { $in: revisionIds },
            reviewStatus: {
              $in: resubmittingApprovedPlan ? ["approved"] : ["draft"]
            }
          },
          { $set: { reviewStatus: "submitted", submittedAt } },
          { session }
        );
        if (
          updated.matchedCount !== revisionIds.length ||
          updated.modifiedCount !== revisionIds.length
        ) {
          staleDrawing();
        }
        for (const { upload, job } of readyUploadStates) {
          const uploadUpdated = await EstimateDesignUploadModel.updateOne(
            {
              _id: upload._id,
              estimateId,
              extractionStatus: "estimator_review"
            },
            { $set: { extractionStatus: "submitted" } },
            { session }
          );
          requireTransition(uploadUpdated, extractionStateConflict);
          const jobUpdated = await EstimateDesignExtractionJobModel.updateOne(
            {
              _id: job._id,
              uploadId: upload._id,
              status: "estimator_review"
            },
            { $set: { status: "submitted" } },
            { session }
          );
          requireTransition(jobUpdated, extractionStateConflict);
        }
        if (estimate.status === "client_approved") {
          await synchronizeEstimateDesignReviewState(
            estimateId,
            "submitted",
            session
          );
        }
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: user.id,
          action: "estimate_design_drawings_submitted",
          entityType: "estimate",
          entityId: estimateId,
          occurredAt: submittedAt.toISOString(),
          newValues: {
            submittedCount: revisionIds.length,
            activeDrawingCount: drawings.length,
            uploadCount: readyUploadStates.length
          }
        });
        if (
          estimate.status === "client_approved" &&
          input.projectWorkflow
        ) {
          preparedReview = await input.projectWorkflow.prepareDesignReview(
            user,
            estimateId,
            latest.map((revision) => String(revision!._id)),
            [...attachmentUploadIdSet],
            submittedAt,
            session,
            preparedDocuments
          );
        }
        submittedCount = revisionIds.length;
      });
      const review = preparedReview as {
        roundId: string;
        designPlanVersion: number;
      } | null;
      let deliveryStatus:
        | "queued"
        | "sending"
        | "sent"
        | "failed"
        | "disabled"
        | undefined;
      if (review && input.projectWorkflow) {
        deliveryStatus = await input.projectWorkflow.deliverDesignReview(
          review.roundId,
          user.id
        );
      }
      return review
        ? {
            submittedCount,
            reviewRoundId: review.roundId,
            designPlanVersion: review.designPlanVersion,
            ...(deliveryStatus ? { deliveryStatus } : {})
          }
        : { submittedCount };
    }
  };

  async function canRetryUpload(upload: Record<string, any>) {
    if (String(upload.extractionStatus) !== "processing_failed") return false;
    const job = await EstimateDesignExtractionJobModel.findOne({
      uploadId: upload._id
    }).lean();
    if (!job || String(job.status) !== "processing_failed") return false;
    if (deriveEstimateDesignUploadPurpose(upload) === "plan_request_replacement") {
      const snapshot = upload.planRequestReplacement as Record<string, any> | null;
      if (!snapshot || !Array.isArray(snapshot.targets) || snapshot.targets.length === 0) return false;
      const request = await EstimatePlanChangeRequestModel.findOne({
        _id: snapshot.requestId,
        estimateId: upload.estimateId,
        sourcePageId: snapshot.sourcePageId,
        status: "open",
        version: snapshot.requestVersion
      }).lean();
      if (!request) return false;
      for (const target of snapshot.targets) {
        const currentTarget = request.targets.find((candidate: Record<string, any>) =>
          String(candidate.drawingId) === String(target.drawingId) &&
          String(candidate.requestedRevisionId) === String(target.requestedRevisionId) &&
          candidate.status === "open"
        );
        const latest = currentTarget
          ? await EstimateDesignRevisionModel.findOne({ drawingId: target.drawingId })
              .sort({ revisionNumber: -1 }).lean()
          : null;
        if (
          !latest ||
          String(latest._id) !== String(target.requestedRevisionId) ||
          latest.reviewStatus !== "changes_requested" ||
          latest.replacementUploadId != null
        ) return false;
      }
      return true;
    }
    if (!upload.replacesRevisionId) return true;
    if (!upload.replacementDrawingId || !upload.replacementVersion) return false;
    const drawing = await EstimateDesignDrawingModel.findById(
      upload.replacementDrawingId
    ).lean();
    if (!drawing || !drawing.active) return false;
    const latest = await EstimateDesignRevisionModel.findOne({
      drawingId: drawing._id
    }).sort({ revisionNumber: -1 }).lean();
    return Boolean(
      latest &&
      String(latest._id) === String(upload.replacesRevisionId) &&
      Number(latest.revisionNumber) === Number(upload.replacementVersion) &&
      String(latest.reviewStatus) === "changes_requested" &&
      latest.replacementUploadId == null
    );
  }

  async function requireOwnedEstimate(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ) {
    if (user.role !== "estimator_sales" && user.role !== "designer") forbidden();
    const estimateQuery = EstimateModel.findOne({
      _id: estimateId,
      ...(user.role === "designer"
        ? {
            status: "client_approved",
            designPlanDesignerId: user.id,
            designPlanStatus: {
              $in: ["assigned", "in_progress", "ready_for_client", "changes_requested", "approved"]
            }
          }
        : { ownerId: user.id })
    });
    if (session) estimateQuery.session(session);
    const estimate = await estimateQuery.lean();
    if (!estimate) throw estimateNotFound();
    return estimate;
  }

  async function requireEstimateWorkspaceReader(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ) {
    if (user.role !== "super_admin") {
      return requireOwnedEstimate(user, estimateId, session);
    }
    const query = EstimateModel.findById(estimateId);
    if (session) query.session(session);
    const estimate = await query.lean();
    if (!estimate) throw estimateNotFound();
    return estimate;
  }

  async function requireOwnedEditableEstimate(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ) {
    const estimate = await requireOwnedEstimate(user, estimateId, session);
    if (!estimateDesignIsEditableForActor(estimate, user)) {
      throw new ApiError(409, "ESTIMATE_DESIGN_LOCKED", "This estimate is locked for design uploads.");
    }
    return estimate;
  }

  async function advanceDesignLifecycle(
    estimate: Record<string, any>,
    session: mongoose.ClientSession
  ) {
    await guardDesignLifecycle(estimate, session);
  }

  async function requireClientEstimate(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ) {
    if (user.role !== "client") forbidden();
    const estimateQuery = EstimateModel.findById(estimateId);
    if (session) estimateQuery.session(session);
    const estimate = await estimateQuery.lean();
    if (
      !estimate ||
      !["sent_to_client", "client_changes_requested", "client_approved"].includes(
        String(estimate.status)
      )
    ) {
      throw estimateNotFound();
    }
    const leadQuery = LeadModel.findById(estimate.leadId);
    if (session) leadQuery.session(session);
    const lead = await leadQuery.lean();
    if (
      !lead ||
      normalizeEmail(String(lead.clientEmail)) !== normalizeEmail(user.email)
    ) {
      throw estimateNotFound();
    }
    await requireEstimateClientMembership(user, estimate, session);
    return { estimate, lead, clientId: user.id };
  }

  async function requireClientVisibleEstimateReader(
    user: AuthenticatedUser,
    estimateId: string,
    session?: mongoose.ClientSession
  ) {
    if (user.role !== "super_admin") {
      return requireClientEstimate(user, estimateId, session);
    }
    const estimateQuery = EstimateModel.findById(estimateId);
    if (session) estimateQuery.session(session);
    const estimate = await estimateQuery.lean();
    if (
      !estimate ||
      !["sent_to_client", "client_changes_requested", "client_approved"].includes(
        String(estimate.status)
      )
    ) {
      throw estimateNotFound();
    }
    const leadQuery = LeadModel.findById(estimate.leadId);
    if (session) leadQuery.session(session);
    const lead = await leadQuery.lean();
    if (!lead) throw estimateNotFound();
    const clientQuery = UserModel.findOne({
      role: "client",
      active: true,
      emailNormalized: normalizeEmail(String(lead.clientEmail))
    });
    if (session) clientQuery.session(session);
    const client = await clientQuery.lean();
    return {
      estimate,
      lead,
      clientId: client ? String(client._id) : null
    };
  }

  async function requireClientRevision(
    user: AuthenticatedUser,
    revisionId: string,
    session?: mongoose.ClientSession
  ) {
    if (user.role !== "client") forbidden();
    const revisionQuery = EstimateDesignRevisionModel.findById(revisionId);
    if (session) revisionQuery.session(session);
    const revision = await revisionQuery.lean();
    if (
      !revision ||
      !["submitted", "approved", "changes_requested"].includes(
        String(revision.reviewStatus)
      )
    ) {
      throw estimateNotFound();
    }
    const drawingQuery = EstimateDesignDrawingModel.findById(revision.drawingId);
    if (session) drawingQuery.session(session);
    const drawing = await drawingQuery.lean();
    if (!drawing || !drawing.active) throw estimateNotFound();
    const { estimate } = await requireClientEstimate(
      user,
      String(drawing.estimateId),
      session
    );
    const latestQuery = EstimateDesignRevisionModel.findOne({
      drawingId: drawing._id
    }).sort({ revisionNumber: -1 });
    if (session) latestQuery.session(session);
    const latest = await latestQuery.lean();
    if (!latest || String(latest._id) !== revisionId) throw estimateNotFound();
    return { revision, drawing, estimate };
  }

  async function refreshUploadReviewStatus(
    uploadId: string,
    estimateId: string,
    session: mongoose.ClientSession
  ) {
    const drawings = await EstimateDesignDrawingModel.find({
      uploadId,
      estimateId,
      active: true
    }).session(session).lean();
    const statuses: string[] = [];
    for (const drawing of drawings) {
      const latest = await EstimateDesignRevisionModel.findOne({
        drawingId: drawing._id
      }).sort({ revisionNumber: -1 }).session(session).lean();
      if (latest) statuses.push(String(latest.reviewStatus));
    }
    const aggregate = statuses.length > 0 && statuses.every((status) => status === "approved")
      ? "approved"
      : statuses.includes("changes_requested")
        ? "changes_requested"
        : "submitted";
    const upload = await EstimateDesignUploadModel.updateOne(
      {
        _id: uploadId,
        estimateId,
        extractionStatus: { $in: ["submitted", "changes_requested", "approved"] }
      },
      { $set: { extractionStatus: aggregate } },
      { session }
    );
    requireMatchedTransition(upload, extractionStateConflict);
    const job = await EstimateDesignExtractionJobModel.updateOne(
      {
        uploadId,
        status: { $in: ["submitted", "changes_requested", "approved"] }
      },
      { $set: { status: aggregate } },
      { session }
    );
    requireMatchedTransition(job, extractionStateConflict);
    return aggregate;
  }

  async function mirrorUploadReviewStatus(
    uploadId: string,
    estimateId: string,
    aggregate: "submitted" | "changes_requested" | "approved",
    session: mongoose.ClientSession
  ) {
    const upload = await EstimateDesignUploadModel.updateOne(
      {
        _id: uploadId,
        estimateId,
        extractionStatus: {
          $in: ["estimator_review", "submitted", "changes_requested", "approved"]
        }
      },
      { $set: { extractionStatus: aggregate } },
      { session }
    );
    requireMatchedTransition(upload, extractionStateConflict);
    const job = await EstimateDesignExtractionJobModel.updateOne(
      {
        uploadId,
        status: {
          $in: ["estimator_review", "submitted", "changes_requested", "approved"]
        }
      },
      { $set: { status: aggregate } },
      { session }
    );
    requireMatchedTransition(job, extractionStateConflict);
  }

  async function transitionUploadForReplacement(
    uploadId: string,
    estimateId: string,
    session: mongoose.ClientSession
  ) {
    const upload = await EstimateDesignUploadModel.updateOne(
      {
        _id: uploadId,
        estimateId,
        extractionStatus: { $in: ["changes_requested", "estimator_review"] }
      },
      { $set: { extractionStatus: "estimator_review" } },
      { session }
    );
    requireTransition(upload, staleReplacement);
    const job = await EstimateDesignExtractionJobModel.updateOne(
      { uploadId, status: { $in: ["changes_requested", "estimator_review"] } },
      { $set: { status: "estimator_review" } },
      { session }
    );
    requireTransition(job, staleReplacement);
  }

  async function nextPageNumber(
    uploadId: string,
    session: mongoose.ClientSession
  ) {
    const pages = await EstimateDesignSourcePageModel.find({ uploadId })
      .sort({ pageNumber: -1 })
      .session(session)
      .lean();
    return pages.reduce(
      (maximum, page) => Math.max(maximum, Number(page.pageNumber)),
      0
    ) + 1;
  }

  async function queueReplacement(
    user: AuthenticatedUser,
    estimate: Record<string, any> & { _id: string; leadId: string },
    drawing: Record<string, any>,
    revision: Record<string, any>,
    file: ValidatedUpload
  ) {
    const layoutMetadata = await requireReplacementLayout(estimate, [String(drawing._id)]);
    let stored: { reference: string };
    try {
      stored = await input.storage.save({ data: file.data, extension: file.extension });
    } catch {
      throw new ApiError(503, "FILE_STORAGE_ERROR", "The replacement file could not be stored.");
    }
    const uploadId = randomUUID();
    const uploadedAt = now();
    try {
      await persistReplacementUploadAndJob({
        uploadId,
        estimate,
        user,
        file,
        storedFileReference: stored.reference,
        uploadedAt,
        audit: input.audit,
        drawingId: String(drawing._id),
        revisionId: String(revision._id),
        version: Number(revision.revisionNumber)
      });
    } catch (error) {
      await cleanupReferences(input.storage, [stored.reference]);
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        staleReplacement();
      }
      throw error;
    }
    return {
      queued: true,
      upload: uploadDto({
        _id: uploadId,
        estimateId: estimate._id,
        leadId: estimate.leadId,
        originalFilename: file.originalFilename,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        uploaderId: user.id,
        uploadedAt,
        extractionStatus: "queued",
        purpose: "drawing_replacement",
        ...layoutMetadata,
        replacementDrawingId: drawing._id,
        replacesRevisionId: revision._id,
        failureCode: null,
        failureMessage: null,
        canRetry: false
      }, false, user.role === "designer")
    };
  }

  async function failPlanRequestReplacementMatch(
    job: Record<string, any>,
    upload: Record<string, any>,
    claimToken: string,
    processedAt: string,
    code: string,
    message: string
  ) {
    let failedJob: Record<string, any> | null = null;
    await withMongoTransaction(async (session) => {
      const currentJob = await EstimateDesignExtractionJobModel.findById(job._id).session(session).lean();
      if (!currentJob) throw estimateNotFound();
      requireEstimateClaim(currentJob, claimToken, processedAt);
      const currentUpload = await EstimateDesignUploadModel.findById(upload._id).session(session).lean();
      if (
        !currentUpload ||
        currentUpload.deletedAt ||
        deriveEstimateDesignUploadPurpose(currentUpload) !== "plan_request_replacement" ||
        currentUpload.extractionStatus !== "processing"
      ) {
        extractionStateConflict();
      }
      const snapshot = currentUpload.planRequestReplacement as Record<string, any>;
      const targetRevisionIds = (Array.isArray(snapshot?.targets) ? snapshot.targets : [])
        .map((target: Record<string, any>) => String(target.requestedRevisionId));
      const completed = await EstimateDesignExtractionJobModel.updateOne({
        _id: currentJob._id,
        uploadId: currentUpload._id,
        status: "processing",
        claimId: claimToken,
        leaseExpiresAt: { $gt: new Date(processedAt) }
      }, {
        $set: {
          status: "processing_failed",
          completedAt: new Date(processedAt),
          leaseExpiresAt: null,
          claimId: null,
          failureCode: code,
          failureMessage: message,
          workerResultId: null,
          workerResultClaimDigest: null
        }
      }, { session });
      requireTransition(completed, staleClaim);
      const uploadUpdated = await EstimateDesignUploadModel.updateOne({
        _id: currentUpload._id,
        extractionStatus: "processing"
      }, {
        $set: {
          extractionStatus: "processing_failed",
          failureCode: code,
          failureMessage: message
        }
      }, { session });
      requireTransition(uploadUpdated, extractionStateConflict);
      if (targetRevisionIds.length) {
        await EstimateDesignRevisionModel.updateMany({
          _id: { $in: targetRevisionIds },
          replacementUploadId: currentUpload._id,
          reviewStatus: "changes_requested"
        }, { $set: { replacementUploadId: null } }, { session });
      }
      await appendEstimateDesignAudit(input.audit, session, {
        actorId: "system-estimate-ocr-worker",
        action: "estimate_design_extraction_failed",
        entityType: "estimate_plan_change_request",
        entityId: String(snapshot.requestId),
        occurredAt: new Date(processedAt).toISOString(),
        newValues: {
          estimateId: String(currentUpload.estimateId),
          uploadId: String(currentUpload._id),
          sourcePageId: String(snapshot.sourcePageId),
          failureCode: code,
          targetCount: targetRevisionIds.length
        }
      });
      failedJob = {
        ...currentJob,
        status: "processing_failed",
        completedAt: new Date(processedAt),
        leaseExpiresAt: null,
        claimId: null,
        failureCode: code,
        failureMessage: message,
        workerResultId: null,
        workerResultClaimDigest: null
      };
    });
    if (!failedJob) throw new Error("Plan request replacement failure transaction did not complete.");
    return workerJobDto(failedJob);
  }

  async function completePlanRequestReplacement(
    job: Record<string, any>,
    upload: Record<string, any>,
    claimToken: string,
    processedAt: string,
    resultId: string,
    pages: Awaited<ReturnType<typeof normalizeEstimateResult>>["pages"],
    resolved: ReturnType<typeof matchPlanRequestReplacementPages>
  ) {
    const references: string[] = [];
    const prepared: Array<{
      match: typeof resolved.matches[number];
      page: typeof pages[number];
      storedReference: string;
      pageId: string;
      revisionId: string;
    }> = [];
    try {
      for (const match of resolved.matches) {
        const page = pages.find((candidate) => candidate.pageNumber === match.candidate.pageNumber);
        if (!page) invalidWorkerResult("A matched replacement page was not found.");
        const stored = await saveGeneratedImage(input.storage, page.image);
        references.push(stored.reference);
        prepared.push({
          match,
          page,
          storedReference: stored.reference,
          pageId: randomUUID(),
          revisionId: randomUUID()
        });
      }
      let completedJob: Record<string, any> | null = null;
      let cancelled = false;
      await ensureEstimatePlanReviewCollections();
      await withMongoTransaction(async (session) => {
        const currentJob = await EstimateDesignExtractionJobModel.findById(job._id).session(session).lean();
        if (!currentJob) throw estimateNotFound();
        requireEstimateClaim(currentJob, claimToken, processedAt);
        const currentUpload = await EstimateDesignUploadModel.findById(upload._id).session(session).lean();
        if (
          !currentUpload ||
          currentUpload.deletedAt ||
          currentUpload.extractionStatus !== "processing" ||
          deriveEstimateDesignUploadPurpose(currentUpload) !== "plan_request_replacement"
        ) {
          extractionStateConflict();
        }
        const snapshot = currentUpload.planRequestReplacement as Record<string, any>;
        if (
          !snapshot ||
          String(snapshot.requestId) !== String(upload.planRequestReplacement?.requestId) ||
          Number(snapshot.requestVersion) !== Number(upload.planRequestReplacement?.requestVersion) ||
          String(snapshot.sourcePageId) !== String(upload.planRequestReplacement?.sourcePageId)
        ) {
          extractionStateConflict();
        }
        const currentEstimate = await EstimateModel.findById(currentUpload.estimateId).session(session).lean();
        if (!currentEstimate) throw estimateNotFound();
        if (estimateDesignIsFrozen(currentEstimate)) {
          completedJob = await terminallyCancelFrozenWorkerJob(
            currentJob,
            currentUpload,
            claimToken,
            processedAt,
            session
          );
          await releasePlanRequestReplacementReservations(currentUpload, session);
          cancelled = true;
          return;
        }
        await guardDesignLifecycle(currentEstimate, session);
        const request = await EstimatePlanChangeRequestModel.findOne({
          _id: snapshot.requestId,
          estimateId: currentUpload.estimateId,
          sourcePageId: snapshot.sourcePageId,
          status: "open",
          version: snapshot.requestVersion
        }).session(session);
        if (!request) stalePlanRequestReplacement();
        const snapshots = snapshot.targets as Array<Record<string, any>>;
        const openTargets = request.targets.filter((target: Record<string, any>) => target.status === "open");
        if (openTargets.length !== snapshots.length) stalePlanRequestReplacement();

        const drawingById = new Map<string, Record<string, any>>();
        const requestedRevisionById = new Map<string, Record<string, any>>();
        for (const target of snapshots) {
          const currentTarget = request.targets.find((value: Record<string, any>) =>
            String(value.drawingId) === String(target.drawingId) &&
            String(value.requestedRevisionId) === String(target.requestedRevisionId) &&
            value.status === "open"
          );
          const drawing = currentTarget
            ? await EstimateDesignDrawingModel.findOne({
                _id: target.drawingId,
                estimateId: currentUpload.estimateId,
                active: true
              }).session(session).lean()
            : null;
          const latest = drawing
            ? await EstimateDesignRevisionModel.findOne({ drawingId: drawing._id })
                .sort({ revisionNumber: -1 }).session(session).lean()
            : null;
          if (
            !currentTarget ||
            !drawing ||
            !latest ||
            String(latest._id) !== String(target.requestedRevisionId) ||
            latest.reviewStatus !== "changes_requested" ||
            String(latest.replacementUploadId) !== String(currentUpload._id)
          ) {
            stalePlanRequestReplacement();
          }
          drawingById.set(String(drawing._id), drawing);
          requestedRevisionById.set(String(latest._id), latest);
        }

        const pageDocuments = prepared.map(({ match, page, storedReference, pageId }) => ({
          _id: pageId,
          uploadId: currentUpload._id,
          pageNumber: match.candidate.pageNumber,
          sourceKind: "replacement",
          normalizedFileReference: storedReference,
          width: page.width,
          height: page.height
        }));
        const revisionDocuments = prepared.map(({ match, page, storedReference, pageId, revisionId }) => {
          const drawing = drawingById.get(match.target.drawingId)!;
          const requestedRevision = requestedRevisionById.get(match.target.requestedRevisionId)!;
          return {
            _id: revisionId,
            drawingId: drawing._id,
            revisionNumber: Number(requestedRevision.revisionNumber) + 1,
            sourcePageId: pageId,
            crop: { x: 0, y: 0, width: page.width, height: page.height },
            croppedFileReference: storedReference,
            ...mappingSnapshot(drawing),
            label: page.sections[0]!.label,
            reviewStatus: "draft",
            submittedAt: null,
            reviewerId: null,
            reviewedAt: null,
            changeSummary: null,
            annotationLayerId: null,
            annotations: null,
            replacesRevisionId: requestedRevision._id
          };
        });
        await EstimateDesignSourcePageModel.create(pageDocuments, { session, ordered: true });
        await EstimateDesignRevisionModel.create(revisionDocuments, { session, ordered: true });
        await advancePlanPageForDrawingRevisions({
          estimateId: String(currentUpload.estimateId),
          sourcePageId: String(snapshot.sourcePageId),
          replacements: prepared.map(({ match, revisionId }) => ({
            drawingId: match.target.drawingId,
            requestedRevisionId: match.target.requestedRevisionId,
            resultRevisionId: revisionId,
            crop: { ...requestedRevisionById.get(match.target.requestedRevisionId)!.crop }
          })),
          createdBy: "system-estimate-ocr-worker",
          session
        });
        const originalUploadIds = new Set<string>();
        for (const preparedMatch of prepared) {
          const drawing = drawingById.get(preparedMatch.match.target.drawingId)!;
          originalUploadIds.add(String(drawing.uploadId));
          const drawingUpdated = await EstimateDesignDrawingModel.updateOne({
            _id: drawing._id,
            active: true,
            verified: Boolean(drawing.verified)
          }, { $set: { verified: false } }, { session });
          requireMatchedTransition(drawingUpdated, stalePlanRequestReplacement);
          const target = request.targets.find((value: Record<string, any>) =>
            String(value.drawingId) === preparedMatch.match.target.drawingId && value.status === "open"
          );
          if (!target) stalePlanRequestReplacement();
          target.status = "replacement_submitted";
          target.resolvedByRevisionId = preparedMatch.revisionId;
        }
        request.version += 1;
        await request.save({ session });
        for (const uploadId of originalUploadIds) {
          await transitionUploadForReplacement(uploadId, String(currentUpload.estimateId), session);
        }
        await releasePlanRequestReplacementReservations(currentUpload, session);
        const matchResults = prepared.map(({ match, revisionId }) => ({
          drawingId: match.target.drawingId,
          requestedRevisionId: match.target.requestedRevisionId,
          resultRevisionId: revisionId,
          matchReason: match.reason,
          pageNumber: match.candidate.pageNumber
        }));
        const completed = await EstimateDesignExtractionJobModel.updateOne({
          _id: currentJob._id,
          uploadId: currentUpload._id,
          status: "processing",
          claimId: claimToken,
          leaseExpiresAt: { $gt: new Date(processedAt) }
        }, {
          $set: {
            status: "estimator_review",
            completedAt: new Date(processedAt),
            leaseExpiresAt: null,
            claimId: null,
            failureCode: null,
            failureMessage: null,
            workerResultId: resultId,
            workerResultClaimDigest: workerResultClaimDigest(claimToken)
          }
        }, { session });
        requireTransition(completed, staleClaim);
        const uploadUpdated = await EstimateDesignUploadModel.updateOne({
          _id: currentUpload._id,
          extractionStatus: "processing"
        }, {
          $set: {
            extractionStatus: "estimator_review",
            failureCode: null,
            failureMessage: null,
            planRequestReplacementResult: {
              matches: matchResults,
              ignoredPageNumbers: resolved.ignoredPageNumbers
            }
          }
        }, { session, runValidators: true });
        requireTransition(uploadUpdated, extractionStateConflict);
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: "system-estimate-ocr-worker",
          action: "estimate_design_replacement_created",
          entityType: "estimate_plan_change_request",
          entityId: String(snapshot.requestId),
          occurredAt: new Date(processedAt).toISOString(),
          newValues: {
            estimateId: String(currentUpload.estimateId),
            uploadId: String(currentUpload._id),
            workerResultId: resultId,
            sourcePageId: String(snapshot.sourcePageId),
            targetCount: matchResults.length,
            ignoredPageCount: resolved.ignoredPageNumbers.length,
            matches: matchResults.map((match) => ({
              drawingId: match.drawingId,
              resultRevisionId: match.resultRevisionId,
              matchReason: match.matchReason,
              pageNumber: match.pageNumber
            }))
          }
        });
        completedJob = {
          ...currentJob,
          status: "estimator_review",
          completedAt: new Date(processedAt),
          leaseExpiresAt: null,
          claimId: null,
          workerResultId: resultId,
          workerResultClaimDigest: workerResultClaimDigest(claimToken)
        };
      });
      if (!completedJob) throw new Error("Plan request replacement transaction did not complete.");
      if (cancelled) await cleanupReferences(input.storage, references);
      return workerJobDto(completedJob);
    } catch (error) {
      await cleanupReferences(input.storage, references);
      if (error instanceof ApiError && error.code === "PLAN_REPLACEMENT_REQUEST_STALE") {
        return failPlanRequestReplacementMatch(
          job,
          upload,
          claimToken,
          processedAt,
          error.code,
          error.message
        );
      }
      throw error;
    }
  }

  async function releasePlanRequestReplacementReservations(
    upload: Record<string, any>,
    session: mongoose.ClientSession
  ) {
    const targets = Array.isArray(upload.planRequestReplacement?.targets)
      ? upload.planRequestReplacement.targets
      : [];
    if (targets.length === 0) return;
    await EstimateDesignRevisionModel.updateMany({
      _id: { $in: targets.map((target: Record<string, any>) => target.requestedRevisionId) },
      replacementUploadId: upload._id,
      reviewStatus: "changes_requested"
    }, { $set: { replacementUploadId: null } }, { session });
  }

  async function completeQueuedReplacement(
    job: Record<string, any>,
    upload: Record<string, any>,
    claimToken: string,
    processedAt: string,
    resultId: string,
    page: {
      pageNumber: number;
      width: number;
      height: number;
      image: Buffer;
    }
  ) {
    const stored = await saveGeneratedImage(input.storage, page.image);
    const pageId = randomUUID();
    const revisionId = randomUUID();
    let completedJob: Record<string, any> | null = null;
    let cancelled = false;
    try {
      const persistPlanRevision = mongoose.connection.readyState === 1;
      if (persistPlanRevision) await ensureEstimatePlanReviewCollections();
      await withMongoTransaction(async (session) => {
        const currentJob = await EstimateDesignExtractionJobModel.findById(job._id)
          .session(session)
          .lean();
        if (!currentJob) throw estimateNotFound();
        requireEstimateClaim(currentJob, claimToken, processedAt);
        const currentUpload = await EstimateDesignUploadModel.findById(upload._id)
          .session(session)
          .lean();
        if (
          !currentUpload || currentUpload.deletedAt ||
          currentUpload.extractionStatus !== "processing" ||
          String(currentUpload.replacementDrawingId) !==
            String(upload.replacementDrawingId) ||
          String(currentUpload.replacesRevisionId) !==
            String(upload.replacesRevisionId) ||
          Number(currentUpload.replacementVersion) !==
            Number(upload.replacementVersion)
        ) {
          extractionStateConflict();
        }
        const currentEstimate = await EstimateModel.findById(
          currentUpload.estimateId
        ).session(session).lean();
        if (!currentEstimate) throw estimateNotFound();
        if (estimateDesignIsFrozen(currentEstimate)) {
          completedJob = await terminallyCancelFrozenWorkerJob(
            currentJob,
            currentUpload,
            claimToken,
            processedAt,
            session
          );
          cancelled = true;
          return;
        }
        const drawing = await EstimateDesignDrawingModel.findById(
          currentUpload.replacementDrawingId
        ).session(session).lean();
        if (
          !drawing ||
          !drawing.active ||
          String(drawing.estimateId) !== String(currentUpload.estimateId)
        ) {
          staleReplacement();
        }
        const current = await EstimateDesignRevisionModel.findOne({
          drawingId: drawing._id
        }).sort({ revisionNumber: -1 }).session(session).lean();
        if (
          !current ||
          String(current._id) !== String(currentUpload.replacesRevisionId) ||
          Number(current.revisionNumber) !==
            Number(currentUpload.replacementVersion) ||
          current.reviewStatus !== "changes_requested"
          || String(current.replacementUploadId) !== String(currentUpload._id)
        ) {
          staleReplacement();
        }
        await guardDesignLifecycle(currentEstimate, session);
        await EstimateDesignSourcePageModel.create([{
          _id: pageId,
          uploadId: currentUpload._id,
          pageNumber: page.pageNumber,
          sourceKind: "replacement",
          normalizedFileReference: stored.reference,
          width: page.width,
          height: page.height
        }], { session });
        await EstimateDesignRevisionModel.create([{
          _id: revisionId,
          drawingId: drawing._id,
          revisionNumber: Number(current.revisionNumber) + 1,
          sourcePageId: pageId,
          crop: { x: 0, y: 0, width: page.width, height: page.height },
          croppedFileReference: stored.reference,
          ...mappingSnapshot(drawing),
          label: String(current.label),
          reviewStatus: "draft",
          submittedAt: null,
          reviewerId: null,
          reviewedAt: null,
          changeSummary: null,
          annotationLayerId: null,
          annotations: null,
          replacesRevisionId: current._id
        }], { session });
        if (persistPlanRevision) {
          await advancePlanPageForDrawingRevision(revisionId, "system-estimate-ocr-worker", session);
        }
        const drawingUpdated = await EstimateDesignDrawingModel.updateOne(
          { _id: drawing._id, active: true, verified: Boolean(drawing.verified) },
          { $set: { sourcePageId: pageId, verified: false } },
          { session }
        );
        requireMatchedTransition(drawingUpdated, staleReplacement);
        const completed = await EstimateDesignExtractionJobModel.updateOne(
          {
            _id: currentJob._id,
            uploadId: currentUpload._id,
            status: "processing",
            claimId: claimToken,
            leaseExpiresAt: { $gt: new Date(processedAt) }
          },
          {
            $set: {
              status: "estimator_review",
              completedAt: new Date(processedAt),
              leaseExpiresAt: null,
              claimId: null,
              failureCode: null,
              failureMessage: null,
              workerResultId: resultId
            }
          },
          { session }
        );
        requireTransition(completed, staleClaim);
        const replacementUpload = await EstimateDesignUploadModel.updateOne(
          {
            _id: currentUpload._id,
            estimateId: currentUpload.estimateId,
            extractionStatus: "processing"
          },
          { $set: { extractionStatus: "estimator_review" } },
          { session }
        );
        requireTransition(replacementUpload, extractionStateConflict);
        await transitionUploadForReplacement(
          String(drawing.uploadId),
          String(drawing.estimateId),
          session
        );
        await appendEstimateDesignAudit(input.audit, session, {
          actorId: "system-estimate-ocr-worker",
          action: "estimate_design_replacement_created",
          entityType: "estimate_design_drawing",
          entityId: String(drawing._id),
          occurredAt: new Date(processedAt).toISOString(),
          oldValues: {
            revisionNumber: Number(current.revisionNumber),
            reviewStatus: String(current.reviewStatus)
          },
          newValues: {
            uploadId: String(currentUpload._id),
            workerResultId: resultId,
            revisionId,
            revisionNumber: Number(current.revisionNumber) + 1,
            width: page.width,
            height: page.height
          }
        });
        completedJob = {
          ...currentJob,
          status: "estimator_review",
          completedAt: new Date(processedAt),
          leaseExpiresAt: null,
          claimId: null,
          workerResultId: resultId
        };
      });
      if (!completedJob) {
        throw new Error("Estimate replacement completion transaction did not complete.");
      }
      if (cancelled) await cleanupReferences(input.storage, [stored.reference]);
      return workerJobDto(completedJob);
    } catch (error) {
      await cleanupReferences(input.storage, [stored.reference]);
      throw error;
    }
  }
}

async function persistUploadAndJob(input: {
  uploadId: string;
  estimate: { _id: string; leadId: string };
  user: AuthenticatedUser;
  file: ValidatedUpload;
  storedFileReference: string;
  uploadedAt: Date;
  audit: AuditService;
  replacement?: { drawingId: string; revisionId: string; version: number };
  layoutType?: DesignLayoutType;
}) {
  const session = await mongoose.startSession();
  let completed = false;
  try {
    await session.withTransaction(async () => {
      const currentEstimate = await EstimateModel.findOne({
        _id: input.estimate._id,
        ...estimateActorOwnershipFilter(input.user)
      }).session(session).lean();
      if (!currentEstimate) throw estimateNotFound();
      if (!estimateDesignIsEditableForActor(currentEstimate, input.user)) {
        drawingLocked();
      }
      await assertEstimateDesignWorkflowAllowed(currentEstimate, { phase: "upload" }, session);
      const layoutMetadata = await validateDesignLayoutUpload(currentEstimate, input.user, input.layoutType, input.uploadedAt, session);
      await guardDesignLifecycle(currentEstimate, session);
      const originalRenderPdf = input.layoutType === "renders" && !input.replacement;
      if (originalRenderPdf) {
        await EstimateDesignUploadModel.updateMany({
          estimateId: input.estimate._id, deletedAt: null, extractionStatus: "estimator_review", renderPdfSha256: { $exists: true }
        }, { $set: { deletedAt: input.uploadedAt, deletedById: input.user.id } }, { session });
      }
      await EstimateDesignUploadModel.create(
        [{
          _id: input.uploadId,
          estimateId: input.estimate._id,
          leadId: input.estimate.leadId,
          originalFilename: input.file.originalFilename,
          storedFileReference: input.storedFileReference,
          mimeType: input.file.mimeType,
          sizeBytes: input.file.sizeBytes,
          uploaderId: input.user.id,
          uploadedAt: input.uploadedAt,
          extractionStatus: originalRenderPdf ? "estimator_review" : "queued",
          ...(originalRenderPdf ? { renderPdfSha256: createHash("sha256").update(input.file.data).digest("hex"), renderDraftVersion: Number(currentEstimate.designPlanVersion ?? 0) } : {}),
          purpose: input.replacement ? "drawing_replacement" : "ordinary",
          ...layoutMetadata,
          replacementDrawingId: input.replacement?.drawingId ?? null,
          replacesRevisionId: input.replacement?.revisionId ?? null,
          replacementVersion: input.replacement?.version ?? null,
          failureCode: null,
          failureMessage: null
        }],
        { session }
      );
      if (!originalRenderPdf) await EstimateDesignExtractionJobModel.create(
        [{
          _id: randomUUID(),
          uploadId: input.uploadId,
          status: "queued",
          attemptCount: 0,
          queuedAt: input.uploadedAt,
          nextAttemptAt: input.uploadedAt,
          claimGeneration: 0,
          startedAt: null,
          completedAt: null,
          leaseExpiresAt: null,
          claimId: null,
          failureCode: null,
          failureMessage: null,
          workerResultId: null
        }],
        { session }
      );
      await appendEstimateDesignAudit(input.audit, session, {
        actorId: input.user.id,
        action: input.replacement
          ? "estimate_design_replacement_queued"
          : "estimate_design_uploaded",
        entityType: "estimate",
        entityId: input.estimate._id,
        occurredAt: input.uploadedAt.toISOString(),
        newValues: {
          uploadId: input.uploadId,
          sizeBytes: input.file.sizeBytes,
          mimeType: input.file.mimeType,
          ...layoutMetadata,
          ...(input.replacement
            ? {
                drawingId: input.replacement.drawingId,
                replacesRevisionId: input.replacement.revisionId,
                replacementVersion: input.replacement.version
              }
            : {})
        }
      });
      completed = true;
    });
    if (!completed) throw new Error("MongoDB transaction did not complete.");
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function persistReplacementUploadAndJob(input: {
  uploadId: string;
  estimate: { _id: string; leadId: string };
  user: AuthenticatedUser;
  file: ValidatedUpload;
  storedFileReference: string;
  uploadedAt: Date;
  audit: AuditService;
  drawingId: string;
  revisionId: string;
  version: number;
}) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const drawing = await EstimateDesignDrawingModel.findById(input.drawingId)
        .session(session)
        .lean();
      const estimate = drawing
        ? await EstimateModel.findOne({
            _id: drawing.estimateId,
            ...estimateActorOwnershipFilter(input.user)
          }).session(session).lean()
        : null;
      const latest = drawing
        ? await EstimateDesignRevisionModel.findOne({
            drawingId: drawing._id
          }).sort({ revisionNumber: -1 }).session(session).lean()
        : null;
      if (
        (input.user.role !== "estimator_sales" && input.user.role !== "designer") ||
        !drawing ||
        !drawing.active ||
        !estimate ||
        String(estimate._id) !== String(input.estimate._id) ||
        !latest ||
        String(latest._id) !== input.revisionId ||
        Number(latest.revisionNumber) !== input.version ||
        latest.reviewStatus !== "changes_requested"
      ) {
        staleReplacement();
      }
      if (!estimateCanReplaceDrawingForActor(estimate, input.user)) {
        drawingLocked();
      }
      await assertEstimateDesignWorkflowAllowed(estimate, { phase: "upload" }, session);
      const layoutMetadata = await requireReplacementLayout(estimate, [String(drawing._id)], session);
      await guardDesignLifecycle(estimate, session);
      const reserved = await EstimateDesignRevisionModel.updateOne(
        {
          _id: latest._id,
          drawingId: drawing._id,
          revisionNumber: input.version,
          reviewStatus: "changes_requested",
          replacementUploadId: { $in: [null] }
        },
        { $set: { replacementUploadId: input.uploadId } },
        { session }
      );
      requireMatchedTransition(reserved, staleReplacement);
      await EstimateDesignUploadModel.create([{
        _id: input.uploadId,
        estimateId: estimate._id,
        leadId: estimate.leadId,
        originalFilename: input.file.originalFilename,
        storedFileReference: input.storedFileReference,
        mimeType: input.file.mimeType,
        sizeBytes: input.file.sizeBytes,
        uploaderId: input.user.id,
        uploadedAt: input.uploadedAt,
        extractionStatus: "queued",
        purpose: "drawing_replacement",
        ...layoutMetadata,
        replacementDrawingId: drawing._id,
        replacesRevisionId: latest._id,
        replacementVersion: latest.revisionNumber,
        failureCode: null,
        failureMessage: null
      }], { session });
      await EstimateDesignExtractionJobModel.create([{
        _id: randomUUID(),
        uploadId: input.uploadId,
        status: "queued",
        attemptCount: 0,
        queuedAt: input.uploadedAt,
        nextAttemptAt: input.uploadedAt,
        claimGeneration: 0,
        startedAt: null,
        completedAt: null,
        leaseExpiresAt: null,
        claimId: null,
        failureCode: null,
        failureMessage: null,
        workerResultId: null
      }], { session });
      await appendEstimateDesignAudit(input.audit, session, {
        actorId: input.user.id,
        action: "estimate_design_replacement_queued",
        entityType: "estimate",
        entityId: String(estimate._id),
        occurredAt: input.uploadedAt.toISOString(),
        newValues: {
          uploadId: input.uploadId,
          drawingId: String(drawing._id),
          replacesRevisionId: String(latest._id),
          replacementVersion: Number(latest.revisionNumber),
          sizeBytes: input.file.sizeBytes,
          mimeType: input.file.mimeType
        }
      });
    });
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function persistPlanRequestReplacementUploadAndJob(input: {
  uploadId: string;
  requestId: string;
  requestVersion: number;
  idempotencyKey: string;
  estimate: Record<string, any> & { _id: string; leadId: string };
  user: AuthenticatedUser;
  file: ValidatedUpload;
  storedFileReference: string;
  uploadedAt: Date;
  audit: AuditService;
}) {
  const session = await mongoose.startSession();
  try {
    let saved: Record<string, any> | null = null;
    let createdUpload = false;
    await session.withTransaction(async () => {
      // `withTransaction` may rerun this callback after a transient abort. Do
      // not carry a prior attempt's outcome into the committed attempt.
      saved = null;
      createdUpload = false;
      const replay = await EstimateDesignUploadModel.findOne({
        purpose: "plan_request_replacement",
        "planRequestReplacement.requestId": input.requestId,
        "planRequestReplacement.idempotencyKey": input.idempotencyKey
      }).session(session).lean();
      if (replay) {
        if (String(replay.uploaderId) !== input.user.id) {
          throw new ApiError(409, "PLAN_REPLACEMENT_IDEMPOTENCY_CONFLICT", "This idempotency key is already in use.");
        }
        saved = replay;
        return;
      }
      const request = await EstimatePlanChangeRequestModel.findById(input.requestId)
        .session(session)
        .lean();
      if (!request) throw new ApiError(404, "PLAN_REQUEST_NOT_FOUND", "The plan change request was not found.");
      const estimate = await EstimateModel.findOne({
        _id: request.estimateId,
        ...estimateActorOwnershipFilter(input.user)
      }).session(session).lean();
      if (!estimate || String(estimate._id) !== String(input.estimate._id)) throw estimateNotFound();
      if (!estimateCanReplaceDrawingForActor(estimate, input.user)) drawingLocked();
      if (
        String(request.status) !== "open" ||
        Number(request.version) !== input.requestVersion ||
        request.unassigned
      ) {
        throw new ApiError(409, "PLAN_REPLACEMENT_REQUEST_STALE", "The plan change request changed. Refresh and try again.");
      }
      const openTargets = request.targets.filter((target: Record<string, any>) => target.status === "open");
      if (openTargets.length === 0) {
        throw new ApiError(409, "PLAN_REPLACEMENT_REQUEST_STALE", "This plan change request has no open drawing targets.");
      }
      await assertEstimateDesignWorkflowAllowed(estimate, { phase: "upload" }, session);
      const layoutMetadata = await requireReplacementLayout(estimate, openTargets.map((target: Record<string, any>) => String(target.drawingId)), session);
      await guardDesignLifecycle(estimate, session);

      const snapshots: PlanRequestReplacementTargetSnapshot[] = [];
      for (const target of [...openTargets].sort((left, right) => String(left.drawingId).localeCompare(String(right.drawingId)))) {
        const drawing = await EstimateDesignDrawingModel.findOne({
          _id: target.drawingId,
          estimateId: estimate._id,
          active: true
        }).session(session).lean();
        const latest = drawing
          ? await EstimateDesignRevisionModel.findOne({ drawingId: drawing._id })
              .sort({ revisionNumber: -1 }).session(session).lean()
          : null;
        if (
          !drawing ||
          !latest ||
          String(latest._id) !== String(target.requestedRevisionId) ||
          String(latest.reviewStatus) !== "changes_requested" ||
          latest.replacementUploadId != null
        ) {
          throw new ApiError(409, "PLAN_REPLACEMENT_TARGET_STALE", "A requested drawing changed or already has a replacement in progress.");
        }
        // The current revision label contains the Designer's latest title
        // correction. Original OCR is only a compatibility fallback.
        const detectedTitle = String(
          latest.label || drawing.displayTitle || drawing.detectedTitle
        ).replace(/\s+/gu, " ").trim();
        snapshots.push({
          drawingId: String(drawing._id),
          requestedRevisionId: String(latest._id),
          detectedTitle,
          normalizedTitle: normalizeEstimateDesignTitle(detectedTitle),
          mapping: {
            roomId: drawing.roomId == null ? null : String(drawing.roomId),
            scopeSectionId: drawing.scopeSectionId == null ? null : String(drawing.scopeSectionId),
            catalogueId: drawing.catalogueId == null ? null : String(drawing.catalogueId)
          }
        });
      }
      for (const snapshot of snapshots) {
        const reserved = await EstimateDesignRevisionModel.updateOne({
          _id: snapshot.requestedRevisionId,
          drawingId: snapshot.drawingId,
          reviewStatus: "changes_requested",
          replacementUploadId: null
        }, { $set: { replacementUploadId: input.uploadId } }, { session });
        requireMatchedTransition(reserved, staleReplacement);
      }
      const [created] = await EstimateDesignUploadModel.create([{
        _id: input.uploadId,
        estimateId: estimate._id,
        leadId: estimate.leadId,
        originalFilename: input.file.originalFilename,
        storedFileReference: input.storedFileReference,
        mimeType: input.file.mimeType,
        sizeBytes: input.file.sizeBytes,
        uploaderId: input.user.id,
        uploadedAt: input.uploadedAt,
        extractionStatus: "queued",
        purpose: "plan_request_replacement",
        ...layoutMetadata,
        replacementDrawingId: null,
        replacesRevisionId: null,
        replacementVersion: null,
        planRequestReplacement: {
          requestId: input.requestId,
          requestVersion: input.requestVersion,
          sourcePageId: String(request.sourcePageId),
          idempotencyKey: input.idempotencyKey,
          targets: snapshots
        },
        planRequestReplacementResult: null,
        failureCode: null,
        failureMessage: null
      }], { session });
      await EstimateDesignExtractionJobModel.create([{
        _id: randomUUID(),
        uploadId: input.uploadId,
        status: "queued",
        attemptCount: 0,
        queuedAt: input.uploadedAt,
        nextAttemptAt: input.uploadedAt,
        claimGeneration: 0,
        startedAt: null,
        completedAt: null,
        leaseExpiresAt: null,
        claimId: null,
        failureCode: null,
        failureMessage: null,
        workerResultId: null
      }], { session });
      await appendEstimateDesignAudit(input.audit, session, {
        actorId: input.user.id,
        action: "estimate_design_replacement_queued",
        entityType: "estimate_plan_change_request",
        entityId: input.requestId,
        occurredAt: input.uploadedAt.toISOString(),
        newValues: {
          estimateId: String(estimate._id),
          sourcePageId: String(request.sourcePageId),
          uploadId: input.uploadId,
          requestVersion: input.requestVersion,
          targetCount: snapshots.length,
          targets: snapshots.map((target) => ({
            drawingId: target.drawingId,
            requestedRevisionId: target.requestedRevisionId
          }))
        }
      });
      saved = created!.toObject();
      createdUpload = true;
    });
    if (!saved) throw new Error("Plan request replacement transaction did not complete.");
    return { upload: saved, created: createdUpload };
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function assertEstimateDesignWorkflowAllowed(
  estimate: Record<string, any>,
  options: { phase?: "upload"; roomIds?: string[] },
  session?: mongoose.ClientSession
) {
  // Sales drawings prepared before commercial approval have no design-stage workflow.
  if (estimate.status !== "client_approved" || typeof estimate.projectId !== "string") return;
  await assertDesignWorkflowSubmissionAllowed(createMongoRepository(session), estimate.projectId, {
    ...options,
    lock: Boolean(session)
  });
}

function designDrawingRoomIds(drawings: Array<Record<string, any>>): string[] | undefined {
  // An unmapped drawing represents unknown scope; require every affected room to be cleared.
  if (drawings.some((drawing) => typeof drawing.roomId !== "string" || !drawing.roomId.trim())) return undefined;
  return [...new Set(drawings.map((drawing) => String(drawing.roomId)))];
}

async function openStoredImage(storage: Storage, reference: string) {
  try {
    return await storage.open(reference);
  } catch {
    throw new ApiError(500, "FILE_STORAGE_ERROR", "The stored file is temporarily unavailable.");
  }
}

function estimateNotFound() {
  return new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
}

function forbidden(): never {
  throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
}

function uploadDto(
  upload: Record<string, unknown>,
  canRetry = false,
  canDelete = false
): EstimateDesignUploadDto {
  const purpose = deriveEstimateDesignUploadPurpose(upload);
  const snapshot = purpose === "plan_request_replacement" && upload.planRequestReplacement && typeof upload.planRequestReplacement === "object"
    ? upload.planRequestReplacement as Record<string, any>
    : null;
  const result = upload.planRequestReplacementResult && typeof upload.planRequestReplacementResult === "object"
    ? upload.planRequestReplacementResult as Record<string, any>
    : null;
  const resultByDrawing = new Map<string, Record<string, any>>(
    (Array.isArray(result?.matches) ? result.matches : []).map((match: Record<string, any>) => [String(match.drawingId), match])
  );
  const requestReplacement = snapshot
    ? {
        requestId: String(snapshot.requestId),
        requestVersion: Number(snapshot.requestVersion),
        sourcePageId: String(snapshot.sourcePageId),
        targetCount: Array.isArray(snapshot.targets) ? snapshot.targets.length : 0,
        matches: (Array.isArray(snapshot.targets) ? snapshot.targets : []).map((target: Record<string, any>) => {
          const matched = resultByDrawing.get(String(target.drawingId));
          return {
            drawingId: String(target.drawingId),
            requestedRevisionId: String(target.requestedRevisionId),
            detectedTitle: String(target.detectedTitle),
            resultRevisionId: matched ? String(matched.resultRevisionId) : null,
            matchReason: matched
              ? matched.matchReason as "normalized_title" | "mapping_tuple"
              : null,
            pageNumber: matched ? Number(matched.pageNumber) : null
          };
        }),
        ignoredPageNumbers: Array.isArray(result?.ignoredPageNumbers)
          ? result.ignoredPageNumbers.map(Number)
          : [],
        ignoredPageCount: Array.isArray(result?.ignoredPageNumbers)
          ? result.ignoredPageNumbers.length
          : 0
      }
    : null;
  return {
    id: String(upload._id),
    estimateId: String(upload.estimateId),
    leadId: String(upload.leadId),
    originalFilename: String(upload.originalFilename),
    mimeType: upload.mimeType as ValidatedUpload["mimeType"],
    sizeBytes: Number(upload.sizeBytes),
    uploaderId: String(upload.uploaderId),
    uploadedAt: new Date(String(upload.uploadedAt)).toISOString(),
    extractionStatus: upload.extractionStatus as EstimateDesignExtractionStatus,
    purpose,
    layoutType: isDesignLayoutType(upload.layoutType) ? upload.layoutType : null,
    ...(upload.renderPdfSha256 ? { originalRenderPdf: true } : {}),
    canClassifyLayoutType: false, classificationBlockedReason: null,
    requestReplacement,
    failureCode: upload.failureCode === null ? null : String(upload.failureCode),
    failureMessage: upload.failureMessage === null ? null : String(upload.failureMessage),
    canRetry,
    canDelete
  };
}

function sourcePageDto(page: Record<string, unknown>) {
  return {
    id: String(page._id),
    uploadId: String(page.uploadId),
    pageNumber: Number(page.pageNumber),
    width: Number(page.width),
    height: Number(page.height)
  };
}

function mappingDto(record: Record<string, unknown>) {
  const candidate: Record<string, unknown> = {
    roomId: record.roomId ?? null,
    scopeSectionId: record.scopeSectionId ?? null,
    catalogueId: record.catalogueId ?? null,
    mappingStatus: record.mappingStatus ?? "misc"
  };
  try {
    assertMappingIdentifiers(candidate);
    assertEstimateDesignMapping(candidate);
    return candidate;
  } catch {
    return {
      roomId: null,
      scopeSectionId: null,
      catalogueId: null,
      mappingStatus: "misc" as const
    };
  }
}

function mappingSnapshot(record: Record<string, unknown>) {
  return {
    roomId: record.roomId ?? null,
    scopeSectionId: record.scopeSectionId ?? null,
    catalogueId: record.catalogueId ?? null,
    mappingStatus: record.mappingStatus ?? "misc"
  };
}

function resolveExactMapping(
  assignment: ExactMappingChange,
  estimate: Record<string, unknown>
) {
  try {
    return resolveEstimateItemAssignment(assignment, mappingContextForEstimate(estimate));
  } catch (error) {
    if (error instanceof InvalidEstimateDesignAssignmentError) {
      throw new ApiError(
        400,
        "INVALID_ESTIMATE_DESIGN_ASSIGNMENT",
        "The selected estimate item is not included for this room."
      );
    }
    throw error;
  }
}

function resolveDeprecatedMapping(
  change: DeprecatedMappingChange,
  estimate: Record<string, unknown>
) {
  if ("catalogueId" in change) return resolveExactMapping(change, estimate);
  const candidates = mappingContextForEstimate(estimate).candidates.filter(
    (candidate) =>
      candidate.roomId === change.roomId &&
      candidate.scopeSectionId === change.scopeSectionId
  );
  if (candidates.length !== 1) {
    throw new ApiError(
      409,
      "EXACT_ESTIMATE_ITEM_REQUIRED",
      "Refresh and select the exact included estimate item before saving this drawing."
    );
  }
  return resolveExactMapping(
    { roomId: candidates[0]!.roomId, catalogueId: candidates[0]!.catalogueId },
    estimate
  );
}

function hasMappingChange(change: EditEstimateDrawingInput): boolean {
  return typeof change.roomId === "string";
}

function assertMappingIdentifiers(mapping: Record<string, unknown>) {
  for (const key of ["roomId", "scopeSectionId", "catalogueId"] as const) {
    const value = mapping[key];
    if (
      value !== null &&
      (
        typeof value !== "string" ||
        value.trim().length === 0 ||
        ["null", "undefined"].includes(value.trim().toLowerCase())
      )
    ) {
      throw new TypeError("Mapping identifiers must be a real identifier or null.");
    }
  }
}

function miscMapping() {
  return {
    roomId: null,
    scopeSectionId: null,
    catalogueId: null,
    mappingStatus: "misc" as const
  };
}

function drawingDto(drawing: Record<string, unknown>) {
  return {
    id: String(drawing._id),
    uploadId: String(drawing.uploadId),
    sourcePageId: String(drawing.sourcePageId),
    estimateId: String(drawing.estimateId),
    active: Boolean(drawing.active),
    verified: Boolean(drawing.verified),
    ...mappingDto(drawing),
    detectedTitle: String(drawing.detectedTitle),
    displayTitle: String(drawing.displayTitle),
    source: String(drawing.source),
    roomConfidence: drawing.roomConfidence ?? null,
    scopeConfidence: drawing.scopeConfidence ?? null,
    ocrConfidence: drawing.ocrConfidence ?? null,
    roomEvidence: drawing.roomEvidence ?? [],
    scopeEvidence: drawing.scopeEvidence ?? []
  };
}

function clientDrawingDto(
  drawing: Record<string, unknown>,
  revision: Record<string, unknown>,
  page: Record<string, unknown>
) {
  return {
    ...drawingDto(drawing),
    uploadId: String(page.uploadId),
    sourcePageId: String(revision.sourcePageId),
    verified: Boolean(drawing.verified),
    ...mappingDto(revision),
    displayTitle: String(revision.label)
  };
}

function revisionDto(revision: Record<string, unknown>) {
  return {
    id: String(revision._id),
    drawingId: String(revision.drawingId),
    revisionNumber: Number(revision.revisionNumber),
    sourcePageId: String(revision.sourcePageId),
    crop: revision.crop,
    ...mappingDto(revision),
    label: String(revision.label),
    reviewStatus: String(revision.reviewStatus),
    submittedAt: revision.submittedAt ?? null,
    reviewerId: revision.reviewerId ?? null,
    reviewedAt: revision.reviewedAt ?? null,
    changeSummary: revision.changeSummary ?? null,
    annotationLayerId: revision.annotationLayerId ?? null,
    annotations: revision.annotations ?? null,
    replacementUploadId: revision.replacementUploadId ?? null,
    replacesRevisionId: revision.replacesRevisionId ?? null
  };
}

function annotationDraftDto(draft: Record<string, unknown>) {
  return {
    id: String(draft._id),
    revisionId: String(draft.revisionId),
    version: Number(draft.version),
    annotations: draft.annotations
  };
}

function claimableJobFilter(now: string) {
  return {
    $or: [
      { status: "queued" },
      { status: "processing", leaseExpiresAt: { $lte: new Date(now) } }
    ]
  };
}

function workerJobDto(job: Record<string, any>): EstimateWorkerJobRecord {
  return {
    id: String(job._id),
    uploadId: String(job.uploadId),
    status: job.status as EstimateDesignExtractionStatus,
    attemptCount: Number(job.attemptCount),
    queuedAt: new Date(job.queuedAt).toISOString(),
    nextAttemptAt:
      job.nextAttemptAt === null || job.nextAttemptAt === undefined
        ? (job.status === "queued" ? new Date(job.queuedAt).toISOString() : null)
        : new Date(job.nextAttemptAt).toISOString(),
    claimGeneration:
      Number.isSafeInteger(job.claimGeneration) && job.claimGeneration >= 0
        ? job.claimGeneration
        : 0,
    leaseExpiresAt: job.leaseExpiresAt ? new Date(job.leaseExpiresAt).toISOString() : null,
    claimId: job.claimId === null || job.claimId === undefined ? null : String(job.claimId)
  };
}

function taxonomyForEstimate(estimate: Record<string, any>): EstimateTaxonomyDto {
  const rooms = Array.isArray(estimate.rooms)
    ? estimate.rooms.flatMap((room: unknown) => {
        if (!room || typeof room !== "object") return [];
        const record = room as Record<string, unknown>;
        const id = typeof record.id === "string" ? record.id.trim() : "";
        const label = typeof record.label === "string" ? record.label.trim() : "";
        if (!id || !label) return [];
        const aliases = Array.isArray(record.aliases)
          ? record.aliases.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
              .map((value) => value.trim())
          : [];
        return [{ id, label, aliases }];
      })
    : [];
  const enabledScopes = new Set(
    Array.isArray(estimate.scopes)
      ? estimate.scopes.filter((value: unknown): value is string => typeof value === "string")
      : []
  );
  const scopes = estimateScopeCatalogue
    .filter((entry) => enabledScopes.has(entry.id))
    .map((entry) => ({
      id: entry.id,
      label: entry.label,
      aliases: [...entry.aliases]
    }));
  return { rooms, scopes };
}

function requireEstimateClaim(job: Record<string, any>, claimToken: string, now: string) {
  if (
    job.status !== "processing" ||
    job.claimId !== claimToken ||
    !job.leaseExpiresAt ||
    new Date(job.leaseExpiresAt).getTime() <= new Date(now).getTime()
  ) {
    staleClaim();
  }
}

function workerResultClaimDigest(claimToken: string) {
  return createHash("sha256").update(claimToken, "utf8").digest("hex");
}

function workerResultClaimMatches(storedDigest: unknown, claimToken: string) {
  if (typeof storedDigest !== "string" || !/^[a-f0-9]{64}$/u.test(storedDigest)) return false;
  return timingSafeEqual(
    Buffer.from(storedDigest, "hex"),
    Buffer.from(workerResultClaimDigest(claimToken), "hex")
  );
}

function requireAnnotationDimensions(
  revision: Record<string, any>,
  annotations: AnnotationDocumentV1
) {
  const expectedWidth = Number(revision.crop?.width);
  const expectedHeight = Number(revision.crop?.height);
  if (
    annotations.imageWidth !== expectedWidth ||
    annotations.imageHeight !== expectedHeight
  ) {
    throw new ApiError(
      400,
      "INVALID_ANNOTATION_DIMENSIONS",
      "Annotation dimensions must match the reviewed drawing crop.",
      {
        imageWidth: `Use the reviewed crop width (${expectedWidth}).`,
        imageHeight: `Use the reviewed crop height (${expectedHeight}).`
      }
    );
  }
}

function requireManualDrawingState(upload: Record<string, any>) {
  if (
    !["estimator_review", "processing_failed"].includes(
      String(upload.extractionStatus)
    )
  ) {
    throw new ApiError(
      409,
      "ESTIMATE_DRAWING_LOCKED",
      "Manual drawings can only be added while reviewing retained source pages."
    );
  }
}

function invalidManualCrop(): never {
  throw new ApiError(
    400,
    "INVALID_MANUAL_CROP",
    "Drawing crops must remain within their source page."
  );
}

function staleClaim(): never {
  throw new ApiError(
    409,
    "STALE_EXTRACTION_CLAIM",
    "The extraction job claim is no longer current."
  );
}

function extractionStateConflict(): never {
  throw new ApiError(
    409,
    "ESTIMATE_EXTRACTION_STATE_CONFLICT",
    "The estimate extraction state changed before this transition."
  );
}

function staleDrawing(): never {
  throw new ApiError(
    409,
    "STALE_ESTIMATE_DRAWING",
    "A drawing changed before this update."
  );
}

function staleAnnotation(): never {
  throw new ApiError(
    409,
    "STALE_ESTIMATE_ANNOTATION",
    "The annotation draft changed before this update."
  );
}

function staleReplacement(): never {
  throw new ApiError(
    409,
    "STALE_ESTIMATE_DRAWING",
    "The drawing changed before this replacement."
  );
}

function stalePlanRequestReplacement(): never {
  throw new ApiError(
    409,
    "PLAN_REPLACEMENT_REQUEST_STALE",
    "The plan change request or one of its requested drawings changed while the replacement was processing."
  );
}

function assertDrawingSubmissionIsLayout(estimate: Record<string, any>) {
  if (estimate.status === "client_approved" && Number(estimate.renderPreparationLayoutVersion) > 0) {
    throw new ApiError(409, "DESIGN_RENDER_PDF_REQUIRED", "Use Send render to client to submit the original PDF.");
  }
}

function designLifecycleConflict(): never {
  throw new ApiError(
    409,
    "ESTIMATE_DESIGN_LIFECYCLE_CONFLICT",
    "The estimate design lifecycle changed before this operation."
  );
}

function drawingLocked(): never {
  throw new ApiError(
    409,
    "ESTIMATE_DRAWING_LOCKED",
    "This drawing revision is read-only."
  );
}

function estimateAllowsDrawingEdit(
  estimate: Record<string, any>,
  user: AuthenticatedUser,
  revision: Record<string, any>
) {
  return (
    estimateDesignIsEditableForActor(estimate, user) ||
    (
      user.role === "estimator_sales" &&
      ["sent_to_client", "client_changes_requested"].includes(String(estimate.status)) &&
      revision.reviewStatus === "draft" &&
      Boolean(revision.replacesRevisionId)
    )
  );
}

function estimateDesignIsEditableForActor(
  estimate: Record<string, any>,
  user: AuthenticatedUser
) {
  if (Boolean(estimate.designFrozenAt)) return false;
  if (String(estimate.status) === "client_approved") {
    return user.role === "designer" &&
      String(estimate.designPlanDesignerId) === user.id &&
      ["assigned", "in_progress", "changes_requested"].includes(
        String(estimate.designPlanStatus)
      );
  }
  return user.role === "estimator_sales" &&
    isEstimateDesignEditable(String(estimate.status));
}

function estimateCanReplaceDrawingForActor(
  estimate: Record<string, any>,
  user: AuthenticatedUser
) {
  if (String(estimate.status) === "client_approved") {
    return estimateDesignIsEditableForActor(estimate, user);
  }
  return user.role === "estimator_sales" && !Boolean(estimate.designFrozenAt);
}

function estimateCanSubmitForActor(
  estimate: Record<string, any>,
  user: AuthenticatedUser
) {
  return estimateDesignIsEditableForActor(estimate, user) || (
    user.role === "estimator_sales" &&
    ["sent_to_client", "client_changes_requested"].includes(String(estimate.status)) &&
    !estimate.designFrozenAt
  );
}

async function resolveRenderSheetScope(round: Record<string, any>, session?: mongoose.ClientSession) {
  const scope = submittedRenderScope(round);
  const unknownIds = (round.submittedRevisionIds ?? []).filter((id: string) =>
    !scope.layoutRevisionIds.includes(id) && !scope.revisionIds.includes(id));
  if (!scope.uploadIds.length || !unknownIds.length) return scope;

  const revisions = await EstimateDesignRevisionModel.find({ _id: { $in: unknownIds } })
    .select("sourcePageId drawingId").session(session ?? null).lean();
  const pages = await EstimateDesignSourcePageModel.find({ _id: { $in: revisions.map(revision => revision.sourcePageId) } }).select("uploadId").session(session ?? null).lean();
  const pinnedLayoutUploadIds = new Set<string>((round.attachments ?? []).filter((attachment: StoredRenderPdf) =>
    attachment.layoutType === "layout_2d" || attachment.layoutType === "layout_3d").map((attachment: StoredRenderPdf) => attachment.uploadId));
  const ancestry = new Map(pages.map(page => [page._id, page.uploadId]));
  const additionalLayoutIds = revisions.filter(revision => pinnedLayoutUploadIds.has(ancestry.get(revision.sourcePageId) ?? "") &&
    !scope.uploadIds.includes(ancestry.get(revision.sourcePageId) ?? "")).map(revision => revision._id);
  const unresolved = unknownIds.filter((id: string) => !additionalLayoutIds.includes(id));
  return { ...scope, layoutRevisionIds: [...scope.layoutRevisionIds, ...additionalLayoutIds],
    revisionIds: [...scope.revisionIds, ...unresolved],
    drawingIds: [...new Set([...scope.drawingIds, ...revisions.filter(revision => unresolved.includes(revision._id)).map(revision => revision.drawingId)])] };
}

async function requireClientDesignReviewState(
  estimate: Record<string, any>,
  revisionId: string,
  session?: mongoose.ClientSession
) {
  const status = String(estimate.status);
  if (["sent_to_client", "client_changes_requested"].includes(status)) return;
  if (status === "client_approved") {
    const round = await DesignPlanReviewRoundModel.findOne({
      estimateId: String(estimate._id), designPlanVersion: Number(estimate.designPlanVersion)
    }).session(session ?? null).lean();
    if (round) {
      const scope = await resolveRenderSheetScope(round, session);
      if (scope.uploadIds.length) {
        const revision = await EstimateDesignRevisionModel.findById(revisionId).select("sourcePageId drawingId").session(session ?? null).lean();
        const page = revision && await EstimateDesignSourcePageModel.findById(revision.sourcePageId).select("uploadId").session(session ?? null).lean();
        if (!revision || !page || !scope.layoutRevisionIds.includes(revisionId) || scope.drawingIds.includes(String(revision.drawingId)) ||
          scope.uploadIds.includes(String(page.uploadId))) {
          throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "Review the submitted render PDF as a document.");
        }
      }
    }
  }
  if (
    status === "client_approved" &&
    String(estimate.designPlanStatus) === "ready_for_client" &&
    !estimate.designFrozenAt
  ) {
    return;
  }
  if (
    status === "client_approved" &&
    estimate.designPlanStatus === "changes_requested" &&
    !estimate.designFrozenAt
  ) {
    const publishedRound = DesignPlanReviewRoundModel.exists({
      estimateId: String(estimate._id),
      designPlanVersion: Number(estimate.designPlanVersion),
      status: "changes_requested",
      submittedRevisionIds: revisionId
    });
    if (session) publishedRound.session(session);
    if (await publishedRound) return;
  }
  throw new ApiError(
    409,
    "DESIGN_PLAN_NOT_REVIEWABLE",
    "This Design plan is not awaiting Client review."
  );
}

function estimateActorOwnershipFilter(user: AuthenticatedUser) {
  return user.role === "designer"
    ? {
        status: "client_approved",
        designPlanDesignerId: user.id,
        designPlanStatus: { $in: ["assigned", "in_progress", "changes_requested"] },
        designFrozenAt: { $in: [null] }
      }
    : user.role === "estimator_sales"
      ? { ownerId: user.id }
      : { _id: { $exists: false } };
}

function requireTransition(
  result: { matchedCount: number; modifiedCount: number },
  conflict: () => never
) {
  if (result.matchedCount !== 1 || result.modifiedCount !== 1) conflict();
}

function requireMatchedTransition(
  result: { matchedCount: number },
  conflict: () => never
) {
  if (result.matchedCount !== 1) conflict();
}

function lifecycleVersionFilter(version: number) {
  return version === 0 ? { $in: [0, null] } : version;
}

function estimateDesignIsFrozen(estimate: Record<string, any>) {
  if (Boolean(estimate.designFrozenAt)) return true;
  if (String(estimate.status) !== "client_approved") return false;
  return !["assigned", "in_progress", "changes_requested"].includes(
    String(estimate.designPlanStatus)
  );
}

async function terminallyCancelFrozenWorkerJob(
  job: Record<string, any>,
  upload: Record<string, any>,
  claimToken: string,
  cancelledAt: string,
  session: mongoose.ClientSession
) {
  const cancelled = await EstimateDesignExtractionJobModel.findOneAndUpdate(
    {
      _id: job._id,
      uploadId: upload._id,
      status: "processing",
      claimId: claimToken,
      leaseExpiresAt: { $gt: new Date(cancelledAt) }
    },
    {
      $set: {
        status: "processing_failed",
        completedAt: new Date(cancelledAt),
        leaseExpiresAt: null,
        claimId: null,
        failureCode: frozenEstimateJobFailure.code,
        failureMessage: frozenEstimateJobFailure.message,
        workerResultId: null,
        workerResultClaimDigest: null
      }
    },
    { new: true, runValidators: true, session }
  ).lean();
  if (!cancelled) staleClaim();
  const uploadUpdated = await EstimateDesignUploadModel.updateOne(
    {
      _id: upload._id,
      estimateId: upload.estimateId,
      extractionStatus: { $in: ["queued", "processing"] }
    },
    {
      $set: {
        extractionStatus: "processing_failed",
        failureCode: frozenEstimateJobFailure.code,
        failureMessage: frozenEstimateJobFailure.message
      }
    },
    { session }
  );
  requireTransition(uploadUpdated, extractionStateConflict);
  return cancelled;
}

async function guardDesignLifecycle(
  estimate: Record<string, any>,
  session: mongoose.ClientSession,
  { preservePlanStatus = false }: { preservePlanStatus?: boolean } = {}
) {
  if (isCollaborativeEstimate(estimate)) {
    if (estimate.estimation.workflowVersion === 3) {
      const approval = await resolveCurrentQuotationApproval(estimate, session);
      if (!approval.currentQuotationApproved)
        throw new ApiError(409, "QUOTATION_APPROVAL_REQUIRED", "Approve the current quotation before starting design work.");
      await ensureQuotationDesignTask(estimate, new Date(), session, approval);
    } else if (estimate.estimation.editClosedAt || estimate.estimation.finalApproval) throw new ApiError(409, "ESTIMATE_EDIT_WINDOW_CLOSED", "The final estimate is approved; design changes are locked.");
    await fenceCollaborativeEstimate(estimate, session);
  }
  const expectedVersion = Number(estimate.designLifecycleVersion ?? 0);
  const postApprovalDesign = String(estimate.status) === "client_approved" &&
    ["assigned", "in_progress", "ready_for_client", "changes_requested"].includes(
      String(estimate.designPlanStatus)
    );
  const lifecycleFilter = postApprovalDesign
    ? {
        status: "client_approved",
        designPlanDesignerId: estimate.designPlanDesignerId,
        designPlanStatus: estimate.designPlanStatus
      }
    : { status: { $in: mutableDesignEstimateStatuses } };
  const shouldMarkInProgress = !preservePlanStatus && postApprovalDesign &&
    ["assigned", "in_progress", "changes_requested"].includes(
      String(estimate.designPlanStatus)
    );
  const guarded = await EstimateModel.updateOne(
    {
      _id: estimate._id,
      designLifecycleVersion: lifecycleVersionFilter(expectedVersion),
      designFrozenAt: { $in: [null] },
      ...lifecycleFilter
    },
    {
      $inc: { designLifecycleVersion: 1 },
      ...(shouldMarkInProgress
        ? { $set: { designPlanStatus: "in_progress" } }
        : {}),
      $currentDate: { designLifecycleUpdatedAt: true }
    },
    { session }
  );
  requireMatchedTransition(guarded, designLifecycleConflict);
}

function equivalentChangeRequest(
  revision: Record<string, any>,
  reviewerId: string,
  decision: Extract<DrawingDecisionInput, { decision: "request_changes" }>
) {
  return (
    revision.reviewStatus === "changes_requested" &&
    Number(revision.revisionNumber) === decision.version &&
    String(revision.reviewerId) === reviewerId &&
    revision.changeSummary === decision.summary &&
    JSON.stringify(revision.annotations) === JSON.stringify(decision.annotations)
  );
}

async function normalizeEstimateResult(
  result: EstimateWorkerResult,
  maxImageBytes: number,
  mode: EstimateResultMode
) {
  const pageNumbers = new Set<number>();
  let totalBytes = 0;
  const pages: Array<{
    pageNumber: number;
    width: number;
    height: number;
    image: Buffer;
    sections: Array<{
      label: string;
      confidence: number;
      crop: CropRect;
      image: Buffer;
      proposal: EstimateWorkerProposal;
    }>;
  }> = [];
  for (const [index, page] of result.pages.entries()) {
    if (mode === "ordinary" || mode === "plan_request_replacement") {
      if (page.pageNumber !== index + 1) {
        invalidWorkerResult(
          "Estimate page numbers must be contiguous starting at 1."
        );
      }
      if (page.sections.length !== 1) {
        invalidWorkerResult(
          "Each estimate page must contain exactly one full-page drawing."
        );
      }
    }
    if (pageNumbers.has(page.pageNumber)) invalidWorkerResult("Page numbers must be unique.");
    pageNumbers.add(page.pageNumber);
    if (pageNumbers.size > 50 || page.width * page.height > 40_000_000) {
      invalidWorkerResult("The extraction result exceeds the page limits.");
    }
    const image = decodeBase64(page.imageBase64, maxImageBytes);
    await validatePng(image, page.width, page.height);
    totalBytes += image.length;
    const sections = [];
    for (const section of page.sections) {
      const label = section.label.replace(/\s+/g, " ").trim();
      const detectedTitle = section.proposal.detectedTitle.replace(/\s+/g, " ").trim();
      if (!label || !detectedTitle) invalidWorkerResult("Drawing labels must not be empty.");
      if (!cropIsWithinPage(section.crop, page.width, page.height)) {
        invalidWorkerResult("Drawing crops must remain within their source page.");
      }
      const cropImage = decodeBase64(section.imageBase64, maxImageBytes);
      await validatePng(cropImage, section.crop.width, section.crop.height);
      if (mode === "ordinary" || mode === "plan_request_replacement") {
        const fullPageCrop = {
          x: 0,
          y: 0,
          width: page.width,
          height: page.height
        };
        if (
          section.crop.x !== fullPageCrop.x ||
          section.crop.y !== fullPageCrop.y ||
          section.crop.width !== fullPageCrop.width ||
          section.crop.height !== fullPageCrop.height
        ) {
          invalidWorkerResult(
            "Estimate drawings must use the complete source page."
          );
        }
        if (!cropImage.equals(image)) {
          invalidWorkerResult(
            "Estimate drawing image bytes must equal the source page image."
          );
        }
      }
      sections.push({
        label,
        confidence: section.confidence,
        crop: { ...section.crop },
        image: cropImage,
        proposal: {
          ...section.proposal,
          detectedTitle,
          room: {
            ...section.proposal.room,
            evidence: [...section.proposal.room.evidence]
          },
          scope: {
            ...section.proposal.scope,
            evidence: [...section.proposal.scope.evidence]
          }
        }
      });
    }
    const uniqueSections = await deduplicateExtractionProposals(sections);
    totalBytes += uniqueSections.reduce((bytes, section) => bytes + section.image.length, 0);
    pages.push({
      pageNumber: page.pageNumber,
      width: page.width,
      height: page.height,
      image,
      sections: uniqueSections
    });
  }
  if (totalBytes > maxImageBytes * 4) {
    invalidWorkerResult("The extraction result contains too much image data.");
  }
  return { pages };
}

function decodeBase64(value: string, maximumBytes: number) {
  if (
    value.length > Math.ceil(maximumBytes / 3) * 4 ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(value)
  ) {
    invalidWorkerResult("Worker images must use canonical base64 encoding.");
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.length === 0 || decoded.length > maximumBytes) {
    invalidWorkerResult("A worker image exceeds the configured size limit.");
  }
  if (decoded.toString("base64") !== value) {
    invalidWorkerResult("Worker images must use canonical base64 encoding.");
  }
  return decoded;
}

async function validatePng(image: Buffer, width: number, height: number) {
  try {
    const decoder = sharp(image, { failOn: "error", limitInputPixels: 40_000_000 });
    const metadata = await decoder.metadata();
    if (metadata.format !== "png" || metadata.width !== width || metadata.height !== height) {
      invalidWorkerResult("Worker image dimensions must match the declared dimensions.");
    }
    await decoder.raw().toBuffer();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    invalidWorkerResult("Worker images must be complete PNG files.");
  }
}

function cropIsWithinPage(crop: CropRect, width: number, height: number) {
  return (
    Number.isInteger(crop.x) &&
    Number.isInteger(crop.y) &&
    Number.isInteger(crop.width) &&
    Number.isInteger(crop.height) &&
    crop.x >= 0 &&
    crop.y >= 0 &&
    crop.width > 0 &&
    crop.height > 0 &&
    crop.x + crop.width <= width &&
    crop.y + crop.height <= height
  );
}

function sameCrop(left: CropRect, right: CropRect) {
  return (
    Number(left.x) === Number(right.x) &&
    Number(left.y) === Number(right.y) &&
    Number(left.width) === Number(right.width) &&
    Number(left.height) === Number(right.height)
  );
}

function invalidWorkerResult(message: string): never {
  throw new ApiError(400, "INVALID_WORKER_RESULT", message);
}

function appendEstimateDesignAudit(
  audit: AuditService,
  session: mongoose.ClientSession,
  event: AuditWrite
) {
  return audit.appendInMongoTransaction(event, session);
}

async function withMongoTransaction(operation: (session: mongoose.ClientSession) => Promise<void>) {
  const session = await mongoose.startSession();
  let completed = false;
  try {
    await session.withTransaction(async () => {
      await operation(session);
      completed = true;
    });
    if (!completed) throw new Error("MongoDB transaction did not complete.");
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function cleanupReferences(storage: Storage, references: string[]) {
  await Promise.allSettled(references.map((reference) => storage.delete(reference)));
}

async function cleanupUploadedReferenceOrThrow(storage: Storage, reference: string) {
  try {
    await storage.delete(reference);
  } catch {
    throw new ApiError(
      500,
      "FILE_CLEANUP_ERROR",
      "File metadata could not be saved and the stored file could not be cleaned up."
    );
  }
}

async function saveGeneratedImage(storage: Storage, data: Buffer) {
  try {
    return await storage.saveGenerated({ data, extension: ".png" });
  } catch {
    throw new ApiError(
      503,
      "FILE_STORAGE_ERROR",
      "The extracted image could not be stored."
    );
  }
}
