import { completionStudy } from "./case-study-completion.js";
import { buildActivationExecutionTiming } from "./execution-timing.service.js";
import { listScheduledInspectionTasks } from "./procurement-inspection-tasks.service.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { snapshotExecutionPriorityDeadlines } from "./execution-priority-deadlines.js";
import type { ClientDesignSignoffCommand, ClientDesignSignoffView, DesignSignoffCommand, DesignSignoffView } from "../contracts/design-signoff.js";
import { readClientDesignSignoff, signOffClientDesign, readDesignSignoff, signOffDesign, assertDesignSignoffForProcurement } from "./design-signoff.service.js";
import { hasSubmittedFinalRenders, originalRenderPdfAttachment, submittedRenderScope, requiredDesignLayoutTypes, type DesignLayoutReviewSnapshot } from "../contracts/design-layout-requirements.js";
import { assertDesignLayoutSubmission, loadDesignLayoutChoice } from "./design-layout-requirements.service.js";
import { readProjectNumber, projectNumberStateConflict } from "../domain/project-number.js";
import { readProjectNumbers } from "./project-number-read.service.js";
import { assignmentConflict, projectManagerProjectIds, resolveProjectManagerAssignment, setProjectManagerAssignment } from "./project-manager-assignment.service.js";
import { isCollaborativeEstimate } from "../domain/estimation-lifecycle.js";
import { fenceCollaborativeEstimate } from "./estimate-collaboration-policy.service.js";
import { QuotationDesignHandoffModel } from "../models/QuotationDesignHandoff.js";
import { assertProjectWorkOrderIssueEligible } from "./project-work-order-eligibility.service.js";
import type { PreparedPlanDocuments } from "../contracts/estimate-plan-document.js";
import { createEstimatePlanDocumentService } from "./estimate-plan-document.service.js";
import { randomUUID } from "node:crypto";
import { designerAssignmentRevision, designerLanguage } from "../domain/designer-assignment.js";

import mongoose from "mongoose";

import type { Role } from "../contracts/domain.js";

import {
  sha256Hex,
  type StoredEstimateClientResponseProof
} from "../domain/estimate-client-review.js";
import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import {
  ProjectWorkflowSectionAssignmentConflict,
  projectWorkflowSectionAssignments,
  projectWorkflowBlueprints,
  workflowTaskDueAt,
  WORKFLOW_TASK_SCHEDULE,
  type DesignPlanStatus,
  type WorkflowTaskBlueprint,
  type ProjectWorkflowSectionAggregate,
  type ProjectWorkflowSectionTask
} from "../domain/project-workflow.js";
import {
  WORKER_ROLES,
  isWorkerRole,
  type WorkerRole
} from "../domain/roles.js";
import { ApiError } from "../middleware/errors.js";
import { DesignPlanResponseProofModel } from "../models/DesignPlanResponseProof.js";
import { DesignPlanReviewRoundModel } from "../models/DesignPlanReviewRound.js";
import { EstimateDesignDrawingModel } from "../models/EstimateDesignDrawing.js";
import { EstimateDesignRevisionModel } from "../models/EstimateDesignRevision.js";
import { EstimateDesignUploadModel } from "../models/EstimateDesignUpload.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimatePlanChangeRequestModel } from "../models/EstimatePlanChangeRequest.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectAccessGrantModel } from "../models/ProjectAccessGrant.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";
import { createMongoRepository } from "../repositories/mongo.js";
import type { Storage } from "../storage/storage.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import type { DesignPlanMailer } from "./design-plan-mailer.js";
import { synchronizeEstimateDesignReviewState } from "./estimate-design-review-state.js";
import { approvePlanTargetsForDrawingRevision } from "./estimate-plan-review.service.js";
import { openProjectFinanceBucket, type OpenFinanceBucketInput } from "./project-finance.service.js";
import { assertDesignWorkflowSubmissionAllowed, reconcileWorkflowRoomScope } from "./design-workflow-state.service.js";
import { quotationApprovalPublicFields, resolveCurrentQuotationApproval, type QuotationApprovalResolution } from "./quotation-approval-state.service.js";
import { readSharedEstimateWithoutDesignerDraft } from "./estimate-designer-draft-visibility.js";

type Row = Record<string, any>;
type AssignableExecutionRole = WorkerRole | "procurement" | "site_manager";

const DOWNSTREAM_EXECUTION_TASK_KINDS = [
  "procurement",
  "finance",
  "site_execution",
  "trade_execution"
] as const;

export interface DesignPlanTaskDto {
  estimateChangeRequestNote?: string;
  designSignoff?: DesignSignoffView;
  readonly projectNumber?: string | null;
  leadId?: string;
  estimationWorkflowVersion?: 2 | 3;
  quotationApproved?: boolean;
  quotationApprovalState?: QuotationApprovalResolution["quotationApprovalState"];
  currentQuotationApproved?: boolean;
  requiresClientReapproval?: boolean;
  quotationApprovalSource?: QuotationApprovalResolution["quotationApprovalSource"];
  currentQuotationApproval?: ReturnType<typeof quotationApprovalPublicFields>["currentQuotationApproval"];
  canEditQuotation?: boolean;
  id: string;
  estimateId: string;
  projectId: string;
  projectName: string;
  clientName: string;
  status: DesignPlanStatus;
  designPlanVersion: number;
  scopeReconciliation?: { required: boolean; designScopeRevision: number; approvedDesignScopeRevision: number | null };
  rooms: Array<Record<string, unknown>>;
  scopes: string[];
  selectedMainBasketIds: string[];
  lineItems: Array<Record<string, unknown>>;
}

export interface DesignPlanReviewTaskDto {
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
  canDecide: boolean;
  decision: {
    action: "approve" | "request_changes";
    source: "client_portal" | "admin_proof" | null;
    performedById: string | null;
    performedByName: string | null;
    performedByRole: Role | null;
    performedAt: string;
    note: string | null;
    onBehalfOfClient: boolean;
    proof: { filename: string; mimeType: string; byteSize: number; uploadedAt: string } | null;
  } | null;
}

export interface ProjectWorkflowTaskDto {
  inspection?: { dueDate: string; originalDueDate: string; scopeId?: string; scheduleId?: string; itemName?: string; roomName?: string };
  id: string;
  projectId: string;
  projectName: string;
  completionAuthority?: "legacy_staff" | "vendor_client";
  estimateId: string;
  kind: string;
  preparationOnly?: boolean;
  title: string;
  description: string;
  assigneeRole: string;
  assignedWorker: {
    id: string;
    name: string;
    email: string;
    role: AssignableExecutionRole | "designer";
    active: boolean;
  } | null;
  sourceSectionId: string | null;
  roomName: string | null;
  status: string;
  progress: number;
  version: number;
  openedAt: string;
  updatedAt: string;
}

export interface WorkerAssignmentOptionDto {
  id: string;
  name: string;
  email: string;
  role: AssignableExecutionRole;
}

export interface ProjectWorkflowSectionAssignmentDto {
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

export interface ProjectWorkflowService {
  readClientDesignSignoff(actor: PublicUser, projectId: string): Promise<ClientDesignSignoffView>;
  signOffClientDesign(actor: PublicUser, projectId: string, command: ClientDesignSignoffCommand): Promise<ClientDesignSignoffView>;
  signOffDesign(actor: PublicUser, projectId: string, command: DesignSignoffCommand): Promise<DesignSignoffView>;
  reconcileDesignScope(actor: PublicUser, projectId: string, expectedDesignPlanVersion: number, expectedScopeRevision: number): Promise<{ designPlanVersion: number; designScopeRevision: number }>;
  listAssignableDesigners(
    actor: PublicUser
  ): Promise<Array<{ id: string; name: string; email: string }>>;
  assignDesigner(
    actor: PublicUser,
    projectId: string,
    designerId: string
  ): Promise<DesignPlanTaskDto>;
  listDesignerTasks(actor: PublicUser): Promise<DesignPlanTaskDto[]>;
  prepareDesignReview(
    actor: PublicUser,
    estimateId: string,
    submittedRevisionIds: string[],
    attachmentUploadIds: string[],
    submittedAt: Date,
    session: mongoose.ClientSession,
    preparedDocuments?: PreparedPlanDocuments,
    originalRenderPdfUploadId?: string
  ): Promise<{ roundId: string; designPlanVersion: number }>;
  recordClientRenderDecision(roundId: string, actor: PublicUser, decision: "approve" | "request_changes", note: string, occurredAt: Date, session: mongoose.ClientSession, legacyRenderSha256?: string): Promise<void>;
  deliverDesignReview(
    roundId: string,
    actorId: string
  ): Promise<DesignPlanReviewTaskDto["deliveryStatus"] | undefined>;
  recordClientDrawingDecision(
    estimateId: string,
    actor: PublicUser,
    decision: "approve" | "request_changes",
    note: string,
    occurredAt: Date,
    session: mongoose.ClientSession
  ): Promise<void>;
  listDesignReviewTasks(
    actor: PublicUser,
    status?: "pending" | "approved" | "changes_requested",
    projectId?: string
  ): Promise<DesignPlanReviewTaskDto[]>;
  requireDesignReviewDecisionScope(actor: PublicUser, roundId: string): Promise<void>;
  readDesignReviewProof(actor: PublicUser, roundId: string): Promise<{ filename: string; mimeType: string; bytes: Buffer }>;
  readDesignReviewAttachment(
    actor: PublicUser,
    roundId: string,
    attachmentIndex: number
  ): Promise<{ filename: string; mimeType: string; bytes: Buffer }>;
  retryDesignReviewDelivery(
    actor: PublicUser,
    roundId: string,
    expectedVersion: number
  ): Promise<DesignPlanReviewTaskDto>;
  decideDesignReviewAsAdmin(input: {
    actor: PublicUser;
    roundId: string;
    expectedVersion: number;
    decision: "approve" | "request_changes";
    note: string;
    proof: StoredEstimateClientResponseProof;
  }): Promise<DesignPlanReviewTaskDto>;
  listAssignableWorkers(actor: PublicUser): Promise<WorkerAssignmentOptionDto[]>;
  listProjectWorkflowTasks(
    actor: PublicUser,
    projectId: string
  ): Promise<ProjectWorkflowTaskDto[]>;
  listProjectWorkflowSectionAssignments(
    actor: PublicUser,
    projectId: string
  ): Promise<ProjectWorkflowSectionAssignmentDto[]>;
  overrideWorkerAssignment(input: {
    actor: PublicUser;
    projectId: string;
    taskId: string;
    expectedVersion: number;
    workerId: string | null;
  }): Promise<ProjectWorkflowTaskDto>;
  overrideSectionWorkerAssignment(input: {
    actor: PublicUser;
    projectId: string;
    estimateId: string;
    designPlanVersion: number;
    sourceSectionId: string;
    expectedRevision: string;
    workerId: string | null;
  }): Promise<ProjectWorkflowSectionAssignmentDto>;
  listOperationalTasks(actor: PublicUser): Promise<ProjectWorkflowTaskDto[]>;
  updateOperationalTask(
    actor: PublicUser,
    taskId: string,
    expectedVersion: number,
    progress: number
  ): Promise<ProjectWorkflowTaskDto>;
}

export function createProjectWorkflowService(input: {
  storage: Storage;
  mailer: DesignPlanMailer;
  portalUrl: string;
  audit: AuditService;
  finance?: {
    open(
      input: OpenFinanceBucketInput,
      session: mongoose.ClientSession
    ): Promise<unknown>;
  };
  now?: () => Date;
}): ProjectWorkflowService {
  const now = input.now ?? (() => new Date());
  const planDocuments = createEstimatePlanDocumentService({ storage: input.storage, now });

  const service: ProjectWorkflowService = {
    readClientDesignSignoff,
    async signOffClientDesign(actor, projectId, command) {
      return signOffClientDesign({ actor, projectId, command, audit: input.audit, now });
    },
    async signOffDesign(actor, projectId, command) {
      return signOffDesign({ actor, projectId, command, audit: input.audit, now, release: async (estimate, at, session) => {
        if (estimate.estimation?.workflowVersion === 3) {
          await recordQuotationDesignHandoff(estimate, actor.id, at, session);
          return;
        }
        if (estimate.estimation?.workflowVersion === 2) {
          if (estimate.estimation.finalApproval) await activateCollaborativeProjectWorkflow(projectId, actor.id, at, session);
          return;
        }
        const project = await ProjectModel.findById(projectId).session(session).lean();
        if (project?.status !== "planning") return;
        await generateDownstreamTasks(
          estimate,
          Number(estimate.designPlanVersion),
          at,
          session
        );
        if (input.finance) {
          await input.finance.open({
            projectId: String(estimate.projectId),
            designPlanVersion: Number(estimate.designPlanVersion),
            openedById: actor.id,
            occurredAt: at,
            fallbackBaseline: {
              estimateId: String(estimate._id),
              estimateVersion: Number(estimate.version),
              estimateReviewRoundId: null,
              approvedSubtotalRupees: Number(estimate.subtotal),
              approvedGstRupees: Number(estimate.gst),
              approvedContractTotalRupees: Number(estimate.total),
              ...(estimate.subtotalPaise == null ? {} : { approvedSubtotalPaise: Number(estimate.subtotalPaise) }),
              ...(estimate.gstPaise == null ? {} : { approvedGstPaise: Number(estimate.gstPaise) }),
              ...(estimate.totalPaise == null ? {} : { approvedContractTotalPaise: Number(estimate.totalPaise) }),
              ...(estimate.roundOffPaise === undefined ? {} : { approvedRoundOffPaise: estimate.roundOffPaise })
            }
          }, session);
        }
        const approvedTimingRounds = await EstimateClientReviewRoundModel.find({ estimateId: String(estimate._id),
          estimateVersion: approvedWorkflowEstimateVersion(estimate.version), status: "approved", decision: "approve" }).session(session).lean();
        const approvedTimingRound = approvedTimingRounds.length === 1 ? approvedTimingRounds[0] : null;
        const executionTiming = project.executionTiming ?? await buildActivationExecutionTiming({
          projectId, estimateId: String(estimate._id), estimateVersion: approvedTimingRound?.estimateVersion ?? approvedWorkflowEstimateVersion(estimate.version),
          estimateReviewRoundId: approvedTimingRound ? String(approvedTimingRound._id) : null,
          lineItems: await approvedWorkflowLineSnapshots(estimate, session), startedAt: at, at, actorId: actor.id
        }, session);
        await ProjectModel.updateOne(
          { _id: estimate.projectId, status: "planning" },
          { $set: { status: "active", actualStartAt: at, executionTiming, executionPriorityTrackingStartedAt: at, updatedAt: at } },
          { session: session }
        );
        await LeadModel.updateOne({ _id: estimate.leadId, projectId }, { $set: { nextAction: "project kickoff", nextActionAt: at } }, { session });
      } });
    },
    async reconcileDesignScope(actor, projectId, expectedDesignPlanVersion, expectedScopeRevision) {
      return withMongoTransaction(async session => {
        const user = await UserModel.findOne({ _id: actor.id, role: actor.role, active: true }).session(session).lean();
        if (!user || !["designer", "super_admin"].includes(actor.role)) forbidden();
        const estimate = await EstimateModel.findOne({ projectId, "estimation.workflowVersion": { $in: [2, 3] } }).session(session).lean();
        if (!estimate || actor.role === "designer" && estimate.designPlanDesignerId !== actor.id) notFound();
        if (Number(estimate.designPlanVersion ?? 0) !== expectedDesignPlanVersion || estimate.estimation.designScopeRevision !== expectedScopeRevision) throw new ApiError(409, "DESIGN_SCOPE_CHANGED", "The design or estimate scope changed. Refresh before reconciling.");
        await guardCollaborativeDesign(estimate, session);
        const at = now();
        await DesignPlanReviewRoundModel.updateMany({ estimateId: estimate._id, status: "pending" }, { $set: { status: "withdrawn", withdrawnAt: at, withdrawnById: actor.id, withdrawalReason: "Estimate scope changed; design reconciliation required." }, $inc: { version: 1 } }, { session });
        const changed = await EstimateModel.updateOne({ _id: estimate._id, designPlanVersion: expectedDesignPlanVersion, "estimation.designScopeRevision": expectedScopeRevision, "estimation.editClosedAt": estimate.estimation.workflowVersion === 3 ? estimate.estimation.editClosedAt : null }, { $set: { designPlanStatus: "changes_requested", designFrozenAt: null, designPlanSubmittedAt: null, ...(estimate.estimation.workflowVersion === 3 ? { "estimation.designApproval": null } : {}) }, $inc: { designLifecycleVersion: 1 } }, { session });
        requireMatched(changed, "The design changed before scope reconciliation could start.");
        const affectedRoomIds = await reconcileWorkflowRoomScope(createMongoRepository(session), projectId, at.toISOString());
        await ProjectWorkflowTaskModel.updateOne({ dedupeKey: `${String(estimate._id)}:design-plan-upload` }, { $set: { status: "open", completedAt: null }, $inc: { version: 1 } }, { session });
        await input.audit.appendInMongoTransaction({ actorId: actor.id, action: "design_plan_scope_reconciled", entityType: "estimate", entityId: String(estimate._id), occurredAt: at.toISOString(), oldValues: { designPlanStatus: estimate.designPlanStatus, approvedScopeRevision: estimate.estimation.approvedDesignScopeRevision }, newValues: { designPlanStatus: "changes_requested", designScopeRevision: expectedScopeRevision, affectedRoomIds } }, session);
        return { designPlanVersion: expectedDesignPlanVersion, designScopeRevision: expectedScopeRevision };
      });
    },
    async listAssignableDesigners(actor) {
      if (!(actor.role === "admin" || actor.role === "super_admin")) forbidden();
      const designers = await UserModel.find({ role: "designer", active: true, deletedAt: null })
        .select({ _id: 1, name: 1, email: 1 })
        .sort({ name: 1, _id: 1 })
        .lean();
      return designers.map((designer) => ({
        id: String(designer._id),
        name: String(designer.name),
        email: String(designer.email)
      }));
    },

    async assignDesigner(actor, projectId, _designerId) {
      await requireAdminProjectScope(actor, projectId);
      throw new ApiError(409, "DESIGNER_ACCEPTANCE_REQUIRED", "Send an assignment request. The Designer must accept before assignment takes effect.");
    },

    async listDesignerTasks(actor) {
      if (actor.role !== "designer") forbidden();
      const assistantProjects = await ProjectModel.find({ estimationWorkflowVersion: 3, secondaryDesignerIds: actor.id }).select({ _id: 1 }).lean();
      const estimates = await EstimateModel.find({
        status: "client_approved",
        $or: [{ designPlanDesignerId: actor.id }, { projectId: { $in: assistantProjects.map(project => project._id) }, "estimation.workflowVersion": 3 }],
        designPlanStatus: {
          $in: ["assigned", "in_progress", "ready_for_client", "changes_requested", "approved"]
        }
      }).sort({ designPlanAssignedAt: -1, _id: 1 }).select("+designerDraftContext").lean();
      const leads = await LeadModel.find({
        _id: { $in: estimates.map((estimate) => estimate.leadId) }
      }).lean();
      const projects = await ProjectModel.find({
        _id: { $in: estimates.map((estimate) => estimate.projectId).filter(Boolean) }
      }).lean();
      const leadById = new Map(leads.map((lead) => [String(lead._id), lead]));
      const projectById = new Map(projects.map((project) => [String(project._id), project]));
      const numbers = await readProjectNumbers(projects.map(project => String(project._id)));
      const tasks = await Promise.all(estimates.map(async (estimate) => {
        const lead = leadById.get(String(estimate.leadId));
        const project = projectById.get(String(estimate.projectId));
        if (!lead || !project) return null;
        const sharedEstimate = await readSharedEstimateWithoutDesignerDraft(estimate).catch((error: unknown) => {
          if (!(error instanceof ApiError) || error.code !== "DESIGNER_DRAFT_RECOVERY_REQUIRED") throw error;
          return { ...estimate, rooms: [], scopes: [], selectedMainBasketIds: [], lineItems: [] };
        });
        const approval = sharedEstimate.estimation?.workflowVersion === 3 ? await resolveCurrentQuotationApproval(sharedEstimate) : undefined;
        const request = estimate.designPlanDesignerId === actor.id &&
          (estimate.estimation?.workflowVersion !== 3 || project.primaryDesignerId === actor.id)
          ? [...(estimate.reviews ?? [])].reverse().find((review: { recipientRole?: string }) => review.recipientRole === "designer") : null;
        const latestRound = request ? await EstimateClientReviewRoundModel.findOne({ estimateId: estimate._id })
          .sort({ sendGeneration: -1, _id: 1 }).select({ _id: 1, projectId: 1, leadId: 1 }).lean() : null;
        const requestForCurrentRound = latestRound && latestRound._id === request.reviewRoundId &&
          latestRound.leadId === estimate.leadId && (!latestRound.projectId || latestRound.projectId === estimate.projectId);
        return { ...taskDto(sharedEstimate, project, lead, actor.id, approval),
          ...(requestForCurrentRound ? { estimateChangeRequestNote: String(request.note) } : {}), designSignoff: await readDesignSignoff(String(project._id), undefined, actor), projectNumber: numbers.get(String(project._id)) ?? null };
      }));
      return tasks.filter((task): task is NonNullable<typeof task> => task !== null);
    },

    async prepareDesignReview(
      actor,
      estimateId,
      submittedRevisionIds,
      attachmentUploadIds,
      submittedAt,
      session,
      preparedDocuments,
      originalRenderPdfUploadId
    ) {
      const estimate = await EstimateModel.findOne({
        _id: estimateId,
        status: "client_approved",
        designPlanDesignerId: actor.id,
        designPlanStatus: { $in: ["assigned", "in_progress", "changes_requested"] },
        designFrozenAt: { $in: [null] }
      }).session(session).lean();
      if (!estimate || actor.role !== "designer") forbidden();
      if (!originalRenderPdfUploadId && (Number(estimate.renderPreparationLayoutVersion) > 0 ||
        preparedDocuments?.documents.some(document => document.manifest.layoutType === "renders"))) {
        throw new ApiError(409, "DESIGN_RENDER_PDF_REQUIRED", "Use Send render to client to submit the original PDF.");
      }
      const quotationApproval = await guardCollaborativeDesign(estimate, session);
      const [lead, project, uploads] = await Promise.all([
        LeadModel.findById(estimate.leadId).session(session).lean(),
        ProjectModel.findById(estimate.projectId).session(session).lean(),
        EstimateDesignUploadModel.find({
          _id: { $in: attachmentUploadIds },
          estimateId
        }).session(session).lean()
      ]);
      if (!lead || !project) notFound();
      const currentRevisions = await currentDrawingRevisions(estimateId, session);
      const mappedRooms = currentRevisions.every(({ drawing }) =>
        typeof drawing.roomId === "string" && drawing.roomId.trim().length > 0
      )
        ? [...new Set(currentRevisions.map(({ drawing }) => String(drawing.roomId)))]
        : undefined;
      const designRequirementsReadiness = await assertDesignWorkflowSubmissionAllowed(createMongoRepository(session), String(project._id), {
        lock: true,
        roomIds: mappedRooms
      });
      const expectedRevisionIds = currentRevisions.map(({ revision }) => String(revision._id));
      if (!originalRenderPdfUploadId && (
        expectedRevisionIds.length === 0 ||
        new Set(submittedRevisionIds).size !== submittedRevisionIds.length ||
        submittedRevisionIds.length !== expectedRevisionIds.length ||
        expectedRevisionIds.some((revisionId) => !submittedRevisionIds.includes(revisionId)) ||
        currentRevisions.some(({ revision }) =>
          !["submitted", "approved"].includes(String(revision.reviewStatus))
        )
      )) {
        throw new ApiError(
          409,
          "DESIGN_PLAN_REVISION_CONFLICT",
          "The submitted Design drawings changed before Client review could be prepared."
        );
      }
      if (
        attachmentUploadIds.length === 0 ||
        uploads.length !== new Set(attachmentUploadIds).size
      ) {
        throw new ApiError(
          409,
          "DESIGN_PLAN_ATTACHMENT_CONFLICT",
          "The submitted Design plan attachments changed before Client review could be prepared."
        );
      }
      let designLayoutSnapshot: DesignLayoutReviewSnapshot | null;
      let attachmentSnapshots: Row[];
      let planDocumentsSnapshot: Row[] | undefined;
      if (originalRenderPdfUploadId) {
        const render = uploads.find(upload => String(upload._id) === originalRenderPdfUploadId);
        const { snapshot, attachments, revisionIds, planDocuments } = await renderLayoutEvidence(estimate, currentRevisions, session, quotationApproval?.currentQuotationApproval?.reviewRoundId);
        if (!render || render.deletedAt || render.layoutType !== "renders" || render.mimeType !== "application/pdf" ||
          render.extractionStatus !== "estimator_review" || render.renderDraftVersion !== Number(estimate.designPlanVersion) ||
          !/^[a-f0-9]{64}$/.test(render.renderPdfSha256 ?? "") || render.sizeBytes <= 0 ||
          render.layoutClassification?.choiceHistoryEventId !== snapshot.choice.historyEventId) throw designPlanAttachmentConflict();
        const submitted = await EstimateDesignUploadModel.updateOne({ _id: render._id, extractionStatus: "estimator_review", deletedAt: null },
          { $set: { extractionStatus: "submitted" } }, { session });
        requireMatched(submitted, "The render PDF changed before submission.");
        submittedRevisionIds = revisionIds;
        designLayoutSnapshot = snapshot;
        planDocumentsSnapshot = planDocuments;
        attachmentSnapshots = [...attachments, {
          uploadId: render._id, layoutType: "renders", filename: render.originalFilename, mimeType: render.mimeType,
          byteSize: render.sizeBytes, sha256: render.renderPdfSha256, storageReference: render.storedFileReference
        }];
      } else {
        if (!preparedDocuments) throw new ApiError(409, "DESIGN_PLAN_DOCUMENT_NOT_READY", "Prepare the updated full PDF before submitting for Client review.");
        await planDocuments.validateForSubmission(estimateId, preparedDocuments, submittedRevisionIds, session);
        designLayoutSnapshot = await assertDesignLayoutSubmission(estimate, session, preparedDocuments);
        attachmentSnapshots = preparedDocuments.documents.map(document => ({
          uploadId: document.sourceUploadId,
          ...(document.manifest.layoutType ? { layoutType: document.manifest.layoutType } : {}),
          filename: document.filename, mimeType: document.mimeType, byteSize: document.byteSize,
          sha256: document.sha256, storageReference: document.storageReference
        }));
        planDocumentsSnapshot = preparedDocuments.documents.map(document => ({
          documentId: document.documentId, sourceUploadId: document.sourceUploadId, manifestHash: document.manifestHash
        }));
      }
      const previousDesignPlanVersion = Number(estimate.designPlanVersion ?? 0);
      const designPlanVersion = previousDesignPlanVersion + 1;
      const assignedAdminId = await resolveDesignReviewAdmin(project._id, session);
      const roundId = `design-plan-review-${randomUUID()}`;
      await DesignPlanReviewRoundModel.create([{
        _id: roundId,
        designRequirementsReadiness,
        ...(designLayoutSnapshot ? { designLayoutSnapshot } : {}),
        estimateId,
        projectId: String(project._id),
        leadId: String(lead._id),
        designPlanVersion,
        ...(isCollaborativeEstimate(estimate) ? { designScopeRevision: estimate.estimation.designScopeRevision, ...(estimate.estimation.workflowVersion === 3 ? { estimateReviewRoundId: quotationApproval?.currentQuotationApproval?.reviewRoundId } : {}) } : {}),
        recipientEmail: String(lead.clientEmail),
        clientName: String(lead.clientName),
        projectName: String(lead.projectName),
        submittedRevisionIds,
        attachments: attachmentSnapshots,
        ...(originalRenderPdfUploadId ? { originalRenderPdfUploadId } : { planManifestHash: preparedDocuments?.manifestHash }),
        ...(planDocumentsSnapshot ? { planDocuments: planDocumentsSnapshot } : {}),
        submittedById: actor.id,
        submittedAt,
        assignedAdminId,
        deliveryStatus: "queued",
        deliveryAttemptCount: 0,
        deliveredAt: null,
        deliveryFailureCode: null,
        status: "pending",
        decision: null,
        decisionSource: null,
        decisionNote: null,
        decidedById: null,
        decidedAt: null,
        version: 1
      }], { session });
      const updated = await EstimateModel.updateOne(
        {
          _id: estimateId,
          designPlanStatus: estimate.designPlanStatus,
          designPlanVersion: legacyZeroVersionFilter(previousDesignPlanVersion),
          designPlanDesignerId: actor.id
        },
        {
          $set: {
            designPlanStatus: "ready_for_client",
            designPlanSubmittedAt: submittedAt,
            designPlanVersion
          }
        },
        { session }
      );
      requireMatched(updated, "The Design plan changed before it could be submitted.");
      await ProjectWorkflowTaskModel.updateOne(
        { dedupeKey: `${estimateId}:design-plan-upload`, assigneeUserId: actor.id },
        {
          $set: designLayoutSnapshot && !originalRenderPdfUploadId && !designLayoutSnapshot.requiredTypes.includes("renders")
            ? { status: "open", progress: 0, completedAt: null, description: "Prepare final renders after Client layout review." }
            : { status: "completed", progress: 100, completedAt: submittedAt },
          $inc: { version: 1 }
        },
        { session }
      );
      await input.audit.appendInMongoTransaction({
        actorId: actor.id,
        action: "design_plan_submitted_for_client_review",
        entityType: "design_plan_review_round",
        entityId: roundId,
        occurredAt: submittedAt.toISOString(),
        oldValues: { designPlanStatus: estimate.designPlanStatus },
        newValues: {
          designPlanStatus: "ready_for_client",
          designPlanVersion,
          submittedDrawingCount: submittedRevisionIds.length,
          attachmentCount: attachmentSnapshots.length
        }
      }, session);
      return { roundId, designPlanVersion };
    },

    async deliverDesignReview(roundId, actorId) {
      const round = await DesignPlanReviewRoundModel.findOne({
        _id: roundId,
        status: "pending",
        deliveryStatus: "queued"
      }).lean();
      if (!round) return;
      if (input.mailer.deliveryKind === "disabled") {
        const disabled = await DesignPlanReviewRoundModel.updateOne(
          { _id: roundId, deliveryStatus: "queued" },
          {
            $set: { deliveryStatus: "disabled" },
            $inc: { version: 1 }
          }
        );
        return disabled.matchedCount === 1 ? "disabled" : undefined;
      }
      const deliveryRound = await DesignPlanReviewRoundModel.findOneAndUpdate(
        { _id: roundId, status: "pending", deliveryStatus: "queued" },
        {
          $set: { deliveryStatus: "sending", deliveryFailureCode: null },
          $inc: { deliveryAttemptCount: 1, version: 1 }
        },
        { new: true }
      ).select("+attachments.storageReference").lean();
      if (!deliveryRound) return;
      let outcome: { status: "sent" | "failed"; failureCode: string | null };
      try {
        const original = originalRenderPdfAttachment(deliveryRound);
        if (deliveryRound.originalRenderPdfUploadId && !original) throw designPlanAttachmentConflict();
        const attachments = await Promise.all(
          (original ? [original] as Row[] : deliveryRound.attachments as Row[]).map(async (attachment) => {
            const bytes = await input.storage.read(String(attachment.storageReference));
            if (
              bytes.byteLength !== Number(attachment.byteSize) ||
              sha256Hex(bytes) !== String(attachment.sha256)
            ) {
              throw new ApiError(
                409,
                "DESIGN_PLAN_ATTACHMENT_CONFLICT",
                "A submitted Design plan attachment no longer matches the review snapshot."
              );
            }
            return {
              filename: String(attachment.filename),
              mimeType: String(attachment.mimeType),
              bytes
            };
          })
        );
        const delivery = await input.mailer.sendDesignPlan({
          to: String(deliveryRound.recipientEmail),
          clientName: String(deliveryRound.clientName),
          projectName: String(deliveryRound.projectName),
          designPlanVersion: Number(deliveryRound.designPlanVersion),
          portalUrl: input.portalUrl,
          attachments
        });
        outcome = delivery.kind === "sent"
          ? { status: "sent", failureCode: null }
          : { status: "failed", failureCode: boundedFailureCode(delivery.failureCode) };
      } catch {
        outcome = { status: "failed", failureCode: "DESIGN_PLAN_MAILER_FAILED" };
      }
      const completedAt = now();
      const updated = await DesignPlanReviewRoundModel.updateOne(
        { _id: roundId, status: "pending", deliveryStatus: "sending" },
        {
          $set: {
            deliveryStatus: outcome.status,
            deliveredAt: outcome.status === "sent" ? completedAt : null,
            deliveryFailureCode: outcome.failureCode
          },
          $inc: { version: 1 }
        }
      );
      if (updated.matchedCount === 1) {
        await input.audit.append({
          actorId,
          action: outcome.status === "sent"
            ? "design_plan_email_delivery_sent"
            : "design_plan_email_delivery_failed",
          entityType: "design_plan_review_round",
          entityId: roundId,
          occurredAt: completedAt.toISOString(),
          oldValues: { deliveryStatus: "queued" },
          newValues: {
            deliveryStatus: outcome.status,
            ...(outcome.failureCode ? { failureCode: outcome.failureCode } : {})
          }
        });
        return outcome.status;
      }
      return undefined;
    },

    async recordClientRenderDecision(roundId, actor, decision, note, occurredAt, session, legacyRenderSha256) {
      await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: occurredAt } }, { session, upsert: true });
      const round = await DesignPlanReviewRoundModel.findById(roundId).session(session).lean();
      if (actor.role !== "client" || !round || !originalRenderPdfAttachment(round) && !submittedRenderScope(round).legacySourceId) notFound();
      const [estimate, project, client] = await Promise.all([
        EstimateModel.findOne({ _id: round.estimateId, projectId: round.projectId, status: "client_approved" }).session(session).lean(),
        ProjectModel.findOne({ _id: round.projectId, clientId: actor.id }).session(session).lean(),
        UserModel.exists({ _id: actor.id, role: "client", active: true, deletedAt: null }).session(session)
      ]);
      if (!estimate || !project || !client) notFound();
      if (Number(estimate.designPlanVersion) === round.designPlanVersion && round.decidedById === actor.id &&
        round.decision === decision && (round.decisionNote ?? "") === note) return;
      if (project.status === "completed" || estimate.designPlanStatus !== "ready_for_client" ||
        estimate.designPlanVersion !== round.designPlanVersion || round.status !== "pending") {
        throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "This render PDF is not awaiting Client review.");
      }
      if (!round.originalRenderPdfUploadId) {
        if (!/^[a-f0-9]{64}$/u.test(legacyRenderSha256 ?? "")) throw designPlanAttachmentConflict();
        const pinned = await DesignPlanReviewRoundModel.updateOne({ _id: round._id, status: "pending", version: round.version },
          { $set: { legacyRenderDecisionSha256: legacyRenderSha256 } }, { session });
        requireMatched(pinned, "This render decision was already recorded.");
      }
      if (decision === "approve") {
        const submittedLayouts = new Set(submittedRenderScope(round).layoutRevisionIds);
        const current = await currentDrawingRevisions(String(estimate._id), session);
        const approved = current.filter(({ revision }) => revision.reviewStatus === "approved" && submittedLayouts.has(String(revision._id)));
        if (!submittedLayouts.size || approved.length !== submittedLayouts.size) {
          throw new ApiError(409, "DESIGN_PLAN_REVISION_CONFLICT", "The layouts changed since the render PDF was submitted.");
        }
        await finalizeDesignApproval({ estimate, round, actorId: actor.id, actorName: actor.name, actorRole: actor.role,
          source: "client_portal", note, occurredAt, session, audit: input.audit, finance: input.finance });
      } else {
        await guardCollaborativeDesign(estimate, session, round);
        await transitionReviewRound(round, { status: "changes_requested", decision, source: "client_portal", actorId: actor.id,
          actorName: actor.name, actorRole: actor.role, note, occurredAt, session });
        await reopenDesignPlan(String(estimate._id), occurredAt, session);
        await input.audit.appendInMongoTransaction({ actorId: actor.id, action: "design_render_changes_requested",
          entityType: "design_plan_review_round", entityId: roundId, occurredAt: occurredAt.toISOString(), newValues: { decision, note } }, session);
      }
    },
    async recordClientDrawingDecision(
      estimateId,
      actor,
      decision,
      note,
      occurredAt,
      session
    ) {
      const estimate = await EstimateModel.findById(estimateId).session(session).lean();
      if (!estimate?.designPlanStatus || estimate.designPlanStatus === "approved") return;
      const round = await DesignPlanReviewRoundModel.findOne({
        estimateId,
        designPlanVersion: Number(estimate.designPlanVersion),
        status: "pending"
      }).session(session).lean();
      if (!round || submittedRenderScope(round).uploadIds.length && decision === "approve") return;
      await guardCollaborativeDesign(estimate, session, round);
      if (decision === "request_changes") {
        await transitionReviewRound(round, {
          status: "changes_requested",
          decision: "request_changes",
          source: "client_portal",
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          note,
          occurredAt,
          session
        });
        await reopenDesignPlan(estimateId, occurredAt, session);
        return;
      }
      if (!(await designPlanIsReady(estimateId, session))) return;
      await finalizeDesignApproval({
        estimate,
        round,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        source: "client_portal",
        note,
        occurredAt,
        session,
        audit: input.audit,
        finance: input.finance
      });
    },

    async listDesignReviewTasks(actor, status, projectId) {
      requireReviewReader(actor);
      if ((actor.role === "client" || actor.role === "designer") && !projectId) {
        throw new ApiError(400, "PROJECT_REQUIRED", "Choose a project to view its Design reviews.");
      }
      if (projectId) await requireReviewProjectScope(actor, projectId);
      else if (actor.role === "super_admin") await requireCurrentSuperAdmin(actor);
      const filter: Row = { ...(status ? { status } : {}), ...(projectId ? { projectId } : {}) };
      if (actor.role === "admin") {
        const grants = await ProjectAccessGrantModel.find({
          userId: actor.id, module: "projects", source: "admin_initiator", active: true
        }).select({ projectId: 1 }).lean();
        if (grants.length === 0) return [];
        filter.assignedAdminId = actor.id;
        filter.projectId = projectId ?? { $in: grants.map((grant) => String(grant.projectId)) };
      }
      if (projectId) {
        const estimates = await EstimateModel.find({ projectId, status: "client_approved" }).select({ _id: 1 }).lean();
        filter.estimateId = { $in: estimates.map((estimate) => String(estimate._id)) };
      }
      const query = DesignPlanReviewRoundModel.find(filter).sort({ submittedAt: -1, _id: 1 });
      // A project timeline must include its complete history, independent of the global inbox limit.
      if (!projectId) query.limit(100);
      const rounds = await query.lean();
      return hydrateReviewTasks(rounds, actor);
    },

    async requireDesignReviewDecisionScope(actor, roundId) {
      if (!(actor.role === "admin" || actor.role === "super_admin")) forbidden();
      const round = await findScopedReviewRound(actor, roundId);
      if (!(await reviewCanBeDecided(round, actor))) {
        throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "This Design plan is no longer awaiting review.");
      }
    },

    async readDesignReviewProof(actor, roundId) {
      const round = await findScopedReviewRound(actor, roundId);
      const proof = await DesignPlanResponseProofModel.findOne({ reviewRoundId: roundId, estimateId: round.estimateId })
        .select("+storageReference").lean();
      if (!proof) notFound();
      let bytes: Buffer;
      try { bytes = await input.storage.read(String(proof.storageReference)); }
      catch { throw new ApiError(409, "DESIGN_PLAN_PROOF_UNAVAILABLE", "The stored decision proof is unavailable."); }
      if (bytes.byteLength !== Number(proof.byteSize) || sha256Hex(bytes) !== String(proof.sha256)) {
        throw new ApiError(409, "DESIGN_PLAN_PROOF_UNAVAILABLE", "The stored decision proof could not be verified.");
      }
      return { filename: String(proof.originalFilename), mimeType: String(proof.mimeType), bytes };
    },

    async readDesignReviewAttachment(actor, roundId, attachmentIndex) {
      requireReviewReader(actor);
      if (!Number.isSafeInteger(attachmentIndex) || attachmentIndex < 0) notFound();
      const filter: Row = { _id: roundId };
      if (actor.role === "admin") filter.assignedAdminId = actor.id;
      const round = await DesignPlanReviewRoundModel.findOne(filter)
        .select("+attachments.storageReference")
        .lean();
      if (!round) notFound();
      await requireReviewProjectScope(actor, String(round.projectId));
      await requireReviewEstimateLineage(round);
      const attachment = (round.attachments as Row[] | undefined)?.[attachmentIndex];
      if (!attachment) notFound();
      const storageReference = attachment.storageReference;
      if (typeof storageReference !== "string" || storageReference.length === 0) {
        throw designPlanAttachmentConflict();
      }
      let bytes: Buffer;
      try {
        bytes = await input.storage.read(storageReference);
      } catch {
        throw designPlanAttachmentConflict();
      }
      if (
        bytes.byteLength !== Number(attachment.byteSize) ||
        sha256Hex(bytes) !== String(attachment.sha256)
      ) {
        throw designPlanAttachmentConflict();
      }
      return {
        filename: String(attachment.filename),
        mimeType: String(attachment.mimeType),
        bytes
      };
    },

    async retryDesignReviewDelivery(actor, roundId, expectedVersion) {
      if (!(actor.role === "admin" || actor.role === "super_admin")) forbidden();
      const requestedAt = now();
      await withMongoTransaction(async (session) => {
        const retryFilter: Row = {
          _id: roundId,
          status: "pending",
          deliveryStatus: { $in: ["failed", "disabled"] },
          version: expectedVersion
        };
        if (actor.role === "admin") retryFilter.assignedAdminId = actor.id;
        const round = await DesignPlanReviewRoundModel.findOne(retryFilter)
          .session(session)
          .lean();
        if (!round) {
          throw new ApiError(
            409,
            "DESIGN_PLAN_EMAIL_NOT_RETRYABLE",
            "This Design plan email can no longer be retried."
          );
        }
        await requireAdminProjectScope(actor, String(round.projectId), session);
        const compareAndSwapFilter: Row = {
          _id: roundId,
          status: "pending",
          deliveryStatus: round.deliveryStatus,
          version: expectedVersion
        };
        if (actor.role === "admin") compareAndSwapFilter.assignedAdminId = actor.id;
        const requeued = await DesignPlanReviewRoundModel.updateOne(
          compareAndSwapFilter,
          {
            $set: {
              deliveryStatus: "queued",
              deliveredAt: null,
              deliveryFailureCode: null
            },
            $inc: { version: 1 }
          },
          { session }
        );
        if (requeued.matchedCount !== 1) {
          throw new ApiError(
            409,
            "DESIGN_PLAN_EMAIL_NOT_RETRYABLE",
            "This Design plan email can no longer be retried."
          );
        }
        await input.audit.appendInMongoTransaction({
          actorId: actor.id,
          action: "design_plan_email_retry_requested",
          entityType: "design_plan_review_round",
          entityId: roundId,
          occurredAt: requestedAt.toISOString(),
          oldValues: {
            deliveryStatus: String(round.deliveryStatus),
            ...(round.deliveryFailureCode
              ? { deliveryFailureCode: String(round.deliveryFailureCode) }
              : {})
          },
          newValues: { deliveryStatus: "queued" }
        }, session);
      });

      await service.deliverDesignReview(roundId, actor.id);

      if (actor.role === "super_admin") await requireCurrentSuperAdmin(actor);
      const refreshedFilter: Row = { _id: roundId };
      if (actor.role === "admin") refreshedFilter.assignedAdminId = actor.id;
      const refreshed = await DesignPlanReviewRoundModel.findOne(refreshedFilter).lean();
      if (!refreshed) notFound();
      return (await hydrateReviewTasks([refreshed], actor))[0]!;
    },

    async decideDesignReviewAsAdmin(decisionInput) {
      const { actor, roundId, expectedVersion, decision, proof } = decisionInput;
      const note = decisionInput.note.trim();
      if (!(["admin", "super_admin"] as string[]).includes(actor.role)) forbidden();
      if (decision === "request_changes" && !note) {
        throw new ApiError(400, "DESIGN_PLAN_NOTE_REQUIRED", "Explain the Client's requested changes.");
      }
      const occurredAt = now();
      const recoveryState: { saved: Row | null; proof: Row | null } = { saved: null, proof: null };
      try {
      await withMongoTransaction(async (session) => {
        recoveryState.saved = null;
        recoveryState.proof = null;
        const roundFilter: Row = {
          _id: roundId,
          status: "pending",
          version: expectedVersion
        };
        if (actor.role === "admin") roundFilter.assignedAdminId = actor.id;
        const round = await DesignPlanReviewRoundModel.findOne(roundFilter).session(session).lean();
        if (!round) {
          throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "This Design plan is no longer awaiting review.");
        }
        await requireAdminProjectScope(actor, String(round.projectId), session);
        if (submittedRenderScope(round).uploadIds.length) throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "The Client must review this render PDF.");
        const estimate = await EstimateModel.findOne({
          _id: round.estimateId,
          projectId: round.projectId,
          status: "client_approved",
          designPlanStatus: "ready_for_client",
          designPlanVersion: round.designPlanVersion,
          designFrozenAt: { $in: [null] }
        }).session(session).lean();
        if (!estimate) {
          throw new ApiError(409, "DESIGN_PLAN_NOT_REVIEWABLE", "This Design plan is no longer awaiting review.");
        }
        await guardCollaborativeDesign(estimate, session, round);
        const drawings = await currentDrawingRevisions(String(estimate._id), session);
        if (drawings.length === 0) {
          throw new ApiError(409, "DESIGN_PLAN_EMPTY", "A Design plan must contain at least one drawing.");
        }
        if (decision === "approve") {
          if (drawings.some(({ revision }) => !["submitted", "approved"].includes(String(revision.reviewStatus)))) {
            throw new ApiError(409, "DESIGN_PLAN_INCOMPLETE", "Every current drawing must be submitted before approval.");
          }
          const ids = drawings
            .filter(({ revision }) => revision.reviewStatus === "submitted")
            .map(({ revision }) => revision._id);
          if (ids.length) {
            await EstimateDesignRevisionModel.updateMany(
              { _id: { $in: ids }, reviewStatus: "submitted" },
              {
                $set: {
                  reviewStatus: "approved",
                  reviewerId: actor.id,
                  reviewedAt: occurredAt,
                  changeSummary: null,
                  annotations: null
                }
              },
              { session }
            );
            for (const revisionId of ids) {
              await approvePlanTargetsForDrawingRevision(String(revisionId), session);
            }
          }
          const openFeedback = await EstimatePlanChangeRequestModel.countDocuments({
            estimateId: estimate._id,
            status: "open"
          }).session(session);
          if (openFeedback > 0) {
            throw new ApiError(
              409,
              "DESIGN_PLAN_FEEDBACK_OPEN",
              "Resolve open Design feedback before recording approval."
            );
          }
        } else {
          const ids = drawings
            .filter(({ revision }) => revision.reviewStatus === "submitted")
            .map(({ revision }) => revision._id);
          if (ids.length) {
            await EstimateDesignRevisionModel.updateMany(
              { _id: { $in: ids }, reviewStatus: "submitted" },
              {
                $set: {
                  reviewStatus: "changes_requested",
                  reviewerId: actor.id,
                  reviewedAt: occurredAt,
                  changeSummary: note,
                  annotations: null
                }
              },
              { session }
            );
          }
        }
        await synchronizeEstimateDesignReviewState(
          String(estimate._id),
          decision === "approve" ? "approved" : "changes_requested",
          session
        );
        const proofId = `design-plan-proof-${randomUUID()}`;
        await DesignPlanResponseProofModel.create([{
          _id: proofId,
          reviewRoundId: roundId,
          estimateId: String(estimate._id),
          storageReference: proof.storageReference,
          originalFilename: proof.originalFilename,
          mimeType: proof.mimeType,
          byteSize: proof.byteSize,
          sha256: proof.sha256,
          uploadedById: actor.id,
          uploadedAt: occurredAt
        }], { session });
        if (decision === "approve") {
          await finalizeDesignApproval({
            estimate,
            round,
            actorId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            source: "admin_proof",
            note,
            occurredAt,
            session,
            audit: input.audit,
            finance: input.finance
          });
        } else {
          await transitionReviewRound(round, {
            status: "changes_requested",
            decision: "request_changes",
            source: "admin_proof",
            actorId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            note,
            occurredAt,
            session
          });
          await reopenDesignPlan(String(estimate._id), occurredAt, session);
        }
        await input.audit.appendInMongoTransaction({
          actorId: actor.id,
          action: "design_plan_client_proof_stored",
          entityType: "design_plan_response_proof",
          entityId: proofId,
          occurredAt: occurredAt.toISOString(),
          oldValues: {},
          newValues: {
            reviewRoundId: roundId,
            projectId: String(round.projectId),
            estimateId: String(estimate._id),
            performedByRole: actor.role,
            onBehalfOfClient: true,
            mimeType: proof.mimeType,
            byteSize: proof.byteSize,
            sha256: proof.sha256
          }
        }, session);
        recoveryState.saved = {
          ...round,
          status: decision === "approve" ? "approved" : "changes_requested",
          version: Number(round.version) + 1,
          decision,
          decisionSource: "admin_proof",
          decisionNote: note,
          decidedById: actor.id,
          decidedByName: actor.name,
          decidedByRole: actor.role,
          decidedAt: occurredAt
        };
        recoveryState.proof = {
          _id: proofId, reviewRoundId: roundId, estimateId: String(estimate._id),
          storageReference: proof.storageReference, originalFilename: proof.originalFilename,
          mimeType: proof.mimeType, byteSize: proof.byteSize, sha256: proof.sha256,
          uploadedById: actor.id, uploadedAt: occurredAt
        };
      });
      } catch (error) {
        const saved = recoveryState.saved;
        const completedProofIdentity = recoveryState.proof;
        if (!saved || !completedProofIdentity) throw error;
        try {
          const [persistedRound, persistedProof] = await Promise.all([
            DesignPlanReviewRoundModel.findOne({
              _id: roundId, estimateId: saved.estimateId, projectId: saved.projectId,
              version: saved.version, status: saved.status, decision,
              decisionSource: "admin_proof", decidedById: actor.id, decidedAt: occurredAt
            }).lean(),
            DesignPlanResponseProofModel.findOne(completedProofIdentity).select("+storageReference").lean()
          ]);
          if (persistedRound && persistedProof) return reviewTaskDto(saved, persistedProof, false);
          // A different terminal decision proves this attempt lost the CAS race.
          const competingProof = await DesignPlanResponseProofModel.findOne({ reviewRoundId: roundId })
            .select("+storageReference").lean();
          if (competingProof && competingProof.storageReference !== proof.storageReference) throw error;
          // A confirmed absence after a definite failure permits the route's normal
          // upload compensation. Unknown commit results may still become durable.
          if (!persistedRound && !persistedProof && !competingProof && !hasUnknownTransactionCommitResult(error)) {
            throw error;
          }
        } catch (recoveryError) {
          if (recoveryError === error) throw error;
        }
        throw new DesignDecisionProofRetentionError();
      }
      const saved = recoveryState.saved;
      if (!saved) throw new DesignDecisionProofRetentionError();
      // Avoid a post-commit read that could turn a stored decision into upload cleanup.
      return reviewTaskDto(saved, { ...proof, uploadedAt: occurredAt }, false);
    },

    async listAssignableWorkers(actor) {
      if (actor.role !== "super_admin") forbidden();
      const workers = await UserModel.find({
        role: { $in: ["procurement", "site_manager", ...WORKER_ROLES] },
        active: true
      })
        .select({ _id: 1, name: 1, email: 1, role: 1 })
        .sort({ role: 1, name: 1, _id: 1 })
        .lean();
      return workers.map((worker) => ({
        id: String(worker._id),
        name: String(worker.name),
        email: String(worker.email),
        role: String(worker.role) as AssignableExecutionRole
      }));
    },

    async listProjectWorkflowTasks(actor, projectId) {
      if (actor.role !== "super_admin") forbidden();
      const project = await ProjectModel.findById(projectId)
        .select({ _id: 1, name: 1 })
        .lean();
      if (!project) notFound();
      const tasks = await ProjectWorkflowTaskModel.find({ projectId })
        .sort({ kind: 1, assigneeRole: 1, status: 1, openedAt: -1, _id: 1 })
        .lean();
      return hydrateOperationalTaskDtos(tasks, new Map([
        [String(project._id), String(project.name)]
      ]));
    },

    async listProjectWorkflowSectionAssignments(actor, projectId) {
      if (actor.role !== "super_admin") forbidden();
      return withMongoTransaction(async (session) => {
        const project = await ProjectModel.findById(projectId)
          .select({ _id: 1, name: 1 })
          .session(session)
          .lean();
        if (!project) notFound();
        const source = await canonicalApprovedTradeSource(projectId, session);
        if (!source) return [];
        const aggregates = await canonicalSectionAggregates(source, session);
        return hydrateSectionAssignmentDtos(
          aggregates,
          String(project.name),
          session
        );
      });
    },

    async overrideWorkerAssignment(assignmentInput) {
      const {
        actor,
        projectId,
        taskId,
        expectedVersion,
        workerId
      } = assignmentInput;
      if (actor.role !== "super_admin") forbidden();
      const occurredAt = now();
      return withMongoTransaction(async (session) => {
        const project = await ProjectModel.findById(projectId)
          .select({ _id: 1, name: 1 })
          .session(session)
          .lean();
        if (!project) notFound();
        const task = await ProjectWorkflowTaskModel.findOne({
          _id: taskId,
          projectId,
          ...assignableExecutionTaskFilter()
        }).session(session).lean();
        if (!task) notFound();

        const currentVersion = Number(task.version ?? 1);
        if (currentVersion !== expectedVersion) workflowTaskStale();
        if (task.status === "completed") {
          throw new ApiError(
            409,
            "WORKFLOW_TASK_COMPLETED",
            "A completed execution task cannot be reassigned."
          );
        }

        const worker = workerId === null
          ? null
          : await UserModel.findOne({
              _id: workerId,
              role: task.assigneeRole,
              active: true
            })
              .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, role: 1, active: 1 })
              .session(session)
              .lean();
        if (workerId !== null && !worker) {
          throw new ApiError(
            400,
            "WORKER_NOT_ASSIGNABLE",
            "Choose an active assignee with the role required by this task."
          );
        }

        if (task.kind === "site_execution") {
          const result = await setProjectManagerAssignment({ projectId, actorId: actor.id, actorRole: "super_admin", ownerId: workerId,
            expectedTask: { id: taskId, version: expectedVersion }, at: occurredAt, audit: input.audit }, session);
          if (!result.task) workflowTaskStale();
          return operationalTaskDto(result.task, String(project.name), worker);
        }

        const currentWorkerId = task.assigneeUserId == null
          ? null
          : String(task.assigneeUserId);
        if (currentWorkerId === workerId) {
          const currentWorker = currentWorkerId === null
            ? null
            : await UserModel.findById(currentWorkerId)
                .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, role: 1, active: 1 })
                .session(session)
                .lean();
          return operationalTaskDto(task, String(project.name), currentWorker);
        }

        const updated = await ProjectWorkflowTaskModel.findOneAndUpdate(
          {
            _id: taskId,
            projectId,
            ...assignableExecutionTaskFilter(),
            status: { $ne: "completed" },
            version: task.version == null ? { $in: [null, 1] } : currentVersion
          },
          task.version == null
            ? {
                $set: {
                  assigneeUserId: workerId,
                  updatedAt: occurredAt,
                  version: 2
                }
              }
            : {
                $set: { assigneeUserId: workerId, updatedAt: occurredAt },
                $inc: { version: 1 }
              },
          { new: true, runValidators: true, session }
        ).lean();
        if (!updated) workflowTaskStale();

        await input.audit.appendInMongoTransaction({
          actorId: actor.id,
          action: "project_workflow_task_assignee_changed",
          entityType: "project_workflow_task",
          entityId: taskId,
          occurredAt: occurredAt.toISOString(),
          oldValues: {
            assigneeUserId: currentWorkerId,
            version: currentVersion
          },
          newValues: {
            assigneeUserId: workerId,
            version: currentVersion + 1
          }
        }, session);
        return operationalTaskDto(updated, String(project.name), worker);
      });
    },

    async overrideSectionWorkerAssignment(assignmentInput) {
      const {
        actor,
        projectId,
        estimateId,
        designPlanVersion,
        sourceSectionId,
        expectedRevision,
        workerId
      } = assignmentInput;
      if (actor.role !== "super_admin") forbidden();
      if (
        !projectId.trim() || projectId !== projectId.trim() ||
        !estimateId.trim() || estimateId !== estimateId.trim() ||
        !Number.isSafeInteger(designPlanVersion) || designPlanVersion < 1 ||
        !sourceSectionId.trim() ||
        sourceSectionId !== sourceSectionId.trim() ||
        !/^[a-f0-9]{64}$/u.test(expectedRevision) ||
        (workerId !== null && (!workerId.trim() || workerId !== workerId.trim()))
      ) sectionAssignmentConflict();
      const occurredAt = now();
      return withMongoTransaction(async (session) => {
        const project = await ProjectModel.findById(projectId)
          .select({ _id: 1, name: 1, updatedAt: 1 })
          .session(session)
          .lean();
        if (!project) notFound();
        const source = await canonicalApprovedTradeSource(projectId, session);
        if (
          !source ||
          source.estimateId !== estimateId ||
          source.designPlanVersion !== designPlanVersion
        ) sectionAssignmentConflict();
        const beforeAggregates = await canonicalSectionAggregates(source, session);
        const before = beforeAggregates.find((aggregate) =>
          aggregate.sourceSectionId === sourceSectionId
        );
        if (!before) sectionAssignmentConflict();
        if (before.revision !== expectedRevision) sectionAssignmentStale();
        if (before.status === "completed") {
          throw new ApiError(
            409,
            "WORKFLOW_SECTION_COMPLETED",
            "A completed workflow section cannot be reassigned."
          );
        }

        const worker = workerId === null
          ? null
          : await UserModel.findOne({
              _id: workerId,
              role: before.assigneeRole,
              active: true
            })
              .select({ _id: 1, name: 1, email: 1, role: 1 })
              .session(session)
              .lean();
        if (workerId !== null && !worker) {
          throw new ApiError(
            400,
            "WORKER_NOT_ASSIGNABLE",
            "Choose an active assignee with the role required by this section."
          );
        }
        const unfinished = before.members.filter((member) =>
          member.status !== "completed"
        );
        if (unfinished.every((member) => member.assigneeUserId === workerId)) {
          const [dto] = await hydrateSectionAssignmentDtos(
            [before],
            String(project.name),
            session
          );
          if (!dto) sectionAssignmentConflict();
          return dto;
        }

        const updatedProject = await ProjectModel.updateOne(
          { _id: projectId, updatedAt: new Date(project.updatedAt) },
          { $set: { updatedAt: occurredAt } },
          { session, timestamps: false }
        );
        if (updatedProject.matchedCount !== 1) sectionAssignmentStale();
        const updatedTasks = await ProjectWorkflowTaskModel.updateMany(
          {
            projectId,
            estimateId,
            designPlanVersion,
            kind: "trade_execution",
            sourceSectionId,
            status: { $ne: "completed" },
            $or: unfinished.map((member) => ({
              _id: member.id,
              version: member.version
            }))
          },
          {
            $set: { assigneeUserId: workerId, updatedAt: occurredAt },
            $inc: { version: 1 }
          },
          { session, runValidators: true }
        );
        if (
          updatedTasks.matchedCount !== unfinished.length ||
          updatedTasks.modifiedCount !== unfinished.length
        ) sectionAssignmentStale();

        const afterAggregates = await canonicalSectionAggregates(source, session);
        const after = afterAggregates.find((aggregate) =>
          aggregate.sourceSectionId === sourceSectionId
        );
        if (!after || after.revision === before.revision) sectionAssignmentStale();
        await input.audit.appendInMongoTransaction({
          actorId: actor.id,
          action: "project_workflow_section_assignee_changed",
          entityType: "project_workflow_section",
          entityId: before.id,
          occurredAt: occurredAt.toISOString(),
          oldValues: {
            projectId,
            estimateId,
            designPlanVersion,
            sourceSectionId,
            assignmentState: before.assignmentState,
            assigneeUserIds: [...new Set(
              unfinished.map((member) => member.assigneeUserId)
            )].filter((value): value is string => value !== null).sort(),
            revision: before.revision
          },
          newValues: {
            assigneeUserId: workerId,
            affectedTaskCount: unfinished.length,
            revision: after.revision
          }
        }, session);
        const [dto] = await hydrateSectionAssignmentDtos(
          [after],
          String(project.name),
          session
        );
        if (!dto) sectionAssignmentConflict();
        return dto;
      });
    },

    async listOperationalTasks(actor) {
      if (!isOperationalTaskRole(actor.role)) forbidden();
      const siteProjects = actor.role === "site_manager"
        ? await projectManagerProjectIds(actor.id)
        : [];
      const filter: Row = actor.role === "site_manager"
        ? { projectId: { $in: siteProjects }, $or: [
            { kind: "site_execution", assigneeRole: "site_manager", assigneeUserId: actor.id },
            { kind: "trade_execution", supersededAt: null }
          ] }
        : actor.role === "procurement" || isWorkerRole(actor.role)
          ? { assigneeRole: actor.role, assigneeUserId: actor.id }
          : { assigneeRole: actor.role };
      const tasks = await ProjectWorkflowTaskModel.find({ ...filter, preparationOnly: { $ne: true }, supersededAt: null })
        .sort({ projectId: 1, kind: 1, status: 1, openedAt: -1, _id: 1 })
        .lean();
      const projects = await ProjectModel.find({
        _id: { $in: tasks.map((task) => task.projectId) }
      }).select({ _id: 1, name: 1, completionAuthority: 1 }).lean();
      const legacyProjectIds = new Set(projects.filter((project) => project.completionAuthority === "legacy_staff").map((project) => String(project._id)));
      const visibleTasks = tasks.filter((task) => task.kind !== "trade_execution" || (legacyProjectIds.has(String(task.projectId)) && !task.supersededAt));
      const projectNames = new Map(
        projects.map((project) => [String(project._id), String(project.name)])
      );
      const projectAuthorities = new Map(projects.map(project => [String(project._id), project.completionAuthority]));
      const operational = (await hydrateOperationalTaskDtos(visibleTasks, projectNames)).map(task => ({
        ...task, completionAuthority: projectAuthorities.get(task.projectId) ?? "legacy_staff"
      }));
      return [...operational, ...await listScheduledInspectionTasks(actor)];
    },

    async updateOperationalTask(actor, taskId, expectedVersion, progress) {
      if (!isOperationalTaskRole(actor.role)) forbidden();
      const occurredAt = now();
      return withMongoTransaction(async (session) => {
        const ownershipFilter = actor.role === "procurement" || actor.role === "site_manager" || isWorkerRole(actor.role)
          ? { assigneeUserId: actor.id }
          : {};
        const task = await ProjectWorkflowTaskModel.findOne({
          _id: taskId,
          assigneeRole: actor.role,
          ...ownershipFilter,
          kind: { $in: DOWNSTREAM_EXECUTION_TASK_KINDS }
        }).session(session).lean();
        if (!task) notFound();

        if (actor.role === "site_manager") {
          const assignment = await resolveProjectManagerAssignment(String(task.projectId), session);
          if (assignment.state !== "assigned" || assignment.ownerId !== actor.id || assignment.task?.id !== String(task._id)) notFound();
        }

        if (task.kind === "procurement") await assertDesignSignoffForProcurement(String(task.projectId), session);
        if (task.preparationOnly === true) {
          throw new ApiError(409, "WORK_ORDER_NOT_READY", "Site execution starts after current quotation and design approval.");
        }

        const currentVersion = Number(task.version ?? 1);
        if (currentVersion !== expectedVersion) {
          throw new ApiError(
            409,
            "WORKFLOW_TASK_STALE",
            "This task changed before your progress update was saved."
          );
        }
        if (task.status === "completed") {
          throw new ApiError(
            409,
            "WORKFLOW_TASK_COMPLETED",
            "A completed execution task cannot be reopened."
          );
        }

        let project = await ProjectModel.findById(task.projectId)
          .select({
            _id: 1,
            name: 1,
            status: 1,
            completionAuthority: 1,
            actualEndAt: 1,
            updatedAt: 1
          })
          .session(session)
          .lean();
        if (!project) notFound();

        if (task.kind === "site_execution") {
          await assertProjectWorkOrderIssueEligible(String(task.projectId), session);
        }

        if (project.status === "completed" && project.completionAuthority === "vendor_client") {
          throw new ApiError(409, "PROJECT_COMPLETED", "Completed projects do not accept further task updates.");
        }
        if (task.kind === "site_execution" && project.completionAuthority === "vendor_client") {
          throw new ApiError(409, "WORKFLOW_TASK_SUPERSEDED", "Use Site completion to update progress and send work to the Client.");
        }

        if (task.kind === "trade_execution" && (project.completionAuthority !== "legacy_staff" || task.supersededAt)) {
          throw new ApiError(409, "WORKFLOW_TASK_SUPERSEDED", "Vendor-owned work now controls this section. Open the vendor progress view.");
        }

        const projectStatusBefore = String(project.status);
        const projectActualEndAtBefore = nullableDateIso(project.actualEndAt);
        let completionFenceAt: Date | null = null;
        if (progress === 100 && project.status !== "completed") {
          completionFenceAt = nextProjectCompletionFence(
            project.updatedAt,
            occurredAt
          );
          const lockedProject = await ProjectModel.findOneAndUpdate(
            {
              _id: task.projectId,
              status: { $ne: "completed" },
              updatedAt: new Date(project.updatedAt)
            },
            { $set: { updatedAt: completionFenceAt } },
            {
              returnDocument: "after",
              session,
              timestamps: false
            }
          ).lean();
          if (!lockedProject) projectCompletionStale();
          project = lockedProject;
        }

        const status = progress === 100
          ? "completed"
          : progress > 0
            ? "in_progress"
            : "open";
        const taskUpdate = task.version == null
          ? {
              $set: {
                progress,
                status,
                completedAt: progress === 100 ? occurredAt : null,
                updatedAt: occurredAt,
                version: 2
              }
            }
          : {
              $set: {
                progress,
                status,
                completedAt: progress === 100 ? occurredAt : null,
                updatedAt: occurredAt
              },
              $inc: { version: 1 }
            };
        const updated = await ProjectWorkflowTaskModel.findOneAndUpdate(
          {
            _id: taskId,
            assigneeRole: actor.role,
            ...ownershipFilter,
            status: { $ne: "completed" },
            version: task.version == null ? { $in: [null, 1] } : currentVersion
          },
          taskUpdate,
          { new: true, runValidators: true, session }
        ).lean();
        if (!updated) {
          throw new ApiError(
            409,
            "WORKFLOW_TASK_STALE",
            "This task changed before your progress update was saved."
          );
        }

        let projectCompleted = false;
        if (
          progress === 100 &&
          project.status !== "completed" &&
          completionFenceAt &&
          project.completionAuthority === "legacy_staff"
        ) {
          const remainingExecutionTask = await ProjectWorkflowTaskModel.exists({
            projectId: task.projectId,
            kind: { $in: DOWNSTREAM_EXECUTION_TASK_KINDS },
            status: { $ne: "completed" }
          }).session(session);
          if (!remainingExecutionTask) {
            const issuedProcurement = await ProjectPurchaseOrderModel.exists({ projectId: task.projectId, approvedRevisionId: { $type: "string" }, cancelledAt: null }).session(session);
            if (issuedProcurement) throw new ApiError(409, "PROCUREMENT_LIFECYCLE_ADOPTION_REQUIRED", "Set up this project's Procurement lifecycle before final closure. Procurement readiness and the existing Client and Super Admin signoff are required.");
            const study = await completionStudy(String(task.projectId), session, occurredAt);
            if (!study.ready) throw new ApiError(409, "PROJECT_COMPLETION_BLOCKED", study.message);
            const completedProject = await ProjectModel.findOneAndUpdate(
              {
                _id: task.projectId,
                status: { $ne: "completed" },
                updatedAt: completionFenceAt
              },
              {
                $set: {
                  status: "completed",
                  caseStudyVersion: study.version,
                  actualEndAt: occurredAt,
                  updatedAt: completionFenceAt
                }
              },
              {
                returnDocument: "after",
                session,
                timestamps: false
              }
            ).lean();
            if (!completedProject) projectCompletionStale();
            project = completedProject;
            projectCompleted = true;
          }
        }

        await input.audit.appendInMongoTransaction({
          actorId: actor.id,
          action: "project_workflow_task_progress_changed",
          entityType: "project_workflow_task",
          entityId: taskId,
          occurredAt: occurredAt.toISOString(),
          oldValues: {
            progress: Number(task.progress ?? 0),
            status: String(task.status),
            ...(projectCompleted
              ? {
                  projectStatus: projectStatusBefore,
                  projectActualEndAt: projectActualEndAtBefore
                }
              : {})
          },
          newValues: {
            progress,
            status,
            ...(projectCompleted
              ? {
                  projectStatus: "completed",
                  projectActualEndAt: occurredAt.toISOString()
                }
              : {})
          }
        }, session);
        const assignee = updated.assigneeUserId == null
          ? null
          : await UserModel.findById(updated.assigneeUserId)
              .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, role: 1, active: 1 })
              .session(session)
              .lean();
        return operationalTaskDto(updated, String(project.name), assignee);
      });
    }
  };

  return service;
}

async function requireCurrentSuperAdmin(actor: PublicUser, session?: mongoose.ClientSession) {
  const query = UserModel.exists({ _id: actor.id, role: "super_admin", active: true, deletedAt: null });
  if (session) query.session(session);
  if (!(await query)) notFound();
}

async function requireAdminProjectScope(
  actor: PublicUser,
  projectId: string,
  session?: mongoose.ClientSession
) {
  if (actor.role === "super_admin") {
    await requireCurrentSuperAdmin(actor, session);
    const query = ProjectModel.exists({ _id: projectId });
    if (session) query.session(session);
    if (!(await query)) notFound();
    return;
  }
  if (actor.role !== "admin") forbidden();
  const query = ProjectAccessGrantModel.exists({
    projectId,
    userId: actor.id,
    module: "projects",
    source: "admin_initiator",
    active: true
  });
  if (session) query.session(session);
  if (!(await query)) notFound();
}

async function resolveDesignReviewAdmin(
  projectId: string,
  session: mongoose.ClientSession
) {
  const grant = await ProjectAccessGrantModel.findOne({
    projectId,
    module: "projects",
    source: "admin_initiator",
    active: true
  }).session(session).lean();
  if (grant) {
    const admin = await UserModel.findOne({
      _id: grant.userId,
      role: { $in: ["admin", "super_admin"] },
      active: true, deletedAt: null
    }).session(session).lean();
    if (admin) return String(admin._id);
  }
  const superAdmin = await UserModel.exists({
    role: "super_admin", active: true, deletedAt: null
  }).session(session);
  if (!superAdmin) {
    throw new ApiError(409, "DESIGN_REVIEW_ASSIGNEE_REQUIRED", "An active Super Admin is required for Design review when no project initiator is available.");
  }
  // A fallback round belongs to the role; every active Super Admin can act.
  return null;
}

async function currentDrawingRevisions(
  estimateId: string,
  session: mongoose.ClientSession
) {
  const drawings = await EstimateDesignDrawingModel.find({
    estimateId,
    active: true
  }).sort({ _id: 1 }).session(session).lean();
  const rows: Array<{ drawing: Row; revision: Row }> = [];
  for (const drawing of drawings) {
    const revision = await EstimateDesignRevisionModel.findOne({
      drawingId: drawing._id
    }).sort({ revisionNumber: -1 }).session(session).lean();
    if (revision) rows.push({ drawing, revision });
  }
  return rows;
}

async function designPlanIsReady(
  estimateId: string,
  session: mongoose.ClientSession
) {
  const revisions = await currentDrawingRevisions(estimateId, session);
  if (revisions.length === 0) return false;
  if (revisions.some(({ revision }) => revision.reviewStatus !== "approved")) return false;
  return (await EstimatePlanChangeRequestModel.countDocuments({
    estimateId,
    status: "open"
  }).session(session)) === 0;
}

async function transitionReviewRound(
  round: Row,
  input: {
    status: "approved" | "changes_requested";
    decision: "approve" | "request_changes";
    source: "client_portal" | "admin_proof";
    actorId: string;
    actorName: string;
    actorRole: Role;
    note: string;
    occurredAt: Date;
    session: mongoose.ClientSession;
  }
) {
  const updated = await DesignPlanReviewRoundModel.updateOne(
    { _id: round._id, status: "pending", version: Number(round.version) },
    {
      $set: {
        status: input.status,
        decision: input.decision,
        decisionSource: input.source,
        decisionNote: input.note,
        decidedById: input.actorId,
        decidedByName: input.actorName,
        decidedByRole: input.actorRole,
        decidedAt: input.occurredAt
      },
      $inc: { version: 1 }
    },
    { session: input.session }
  );
  requireMatched(updated, "This Design decision was already recorded.");
}

async function reopenDesignPlan(
  estimateId: string,
  occurredAt: Date,
  session: mongoose.ClientSession
) {
  const updated = await EstimateModel.updateOne(
    {
      _id: estimateId,
      status: "client_approved",
      designPlanStatus: "ready_for_client",
      designFrozenAt: { $in: [null] }
    },
    {
      $set: { designPlanStatus: "changes_requested" },
      $inc: { designLifecycleVersion: 1 }
    },
    { session }
  );
  requireMatched(updated, "This Design plan changed before feedback was recorded.");
  await ProjectWorkflowTaskModel.updateOne(
    { dedupeKey: `${estimateId}:design-plan-upload` },
    {
      $set: {
        status: "open",
        progress: 0,
        completedAt: null,
        openedAt: occurredAt
      },
      $inc: { version: 1 }
    },
    { session }
  );
}

async function finalizeDesignApproval(input: {
  estimate: Row;
  round: Row;
  actorId: string;
  actorName: string;
  actorRole: Role;
  source: "client_portal" | "admin_proof";
  note: string;
  occurredAt: Date;
  session: mongoose.ClientSession;
  audit: AuditService;
  finance?: {
    open(
      input: OpenFinanceBucketInput,
      session: mongoose.ClientSession
    ): Promise<unknown>;
  };
}) {
  const quotationApproval = await guardCollaborativeDesign(input.estimate, input.session, input.round);
  const collaborative = isCollaborativeEstimate(input.estimate);
  const quotation = input.estimate.estimation?.workflowVersion === 3;
  const designApproval = quotation ? { reviewRoundId: String(input.round._id),
    designPlanVersion: Number(input.round.designPlanVersion), designScopeRevision: input.estimate.estimation.designScopeRevision,
    estimateReviewRoundId: quotationApproval?.currentQuotationApproval?.reviewRoundId, approvedAt: input.occurredAt.toISOString() } : null;
  await transitionReviewRound(input.round, {
    status: "approved",
    decision: "approve",
    source: input.source,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    note: input.note,
    occurredAt: input.occurredAt,
    session: input.session
  });
  const estimateUpdated = await EstimateModel.updateOne(
    {
      _id: input.estimate._id,
      status: "client_approved",
      designPlanStatus: "ready_for_client",
      designPlanVersion: Number(input.round.designPlanVersion),
      designFrozenAt: { $in: [null] }
    },
    {
      $set: {
        designPlanStatus: "approved",
        designPlanApprovedAt: input.occurredAt,
        designPlanApprovedById: input.actorId,
        designPlanApprovalSource: input.source,
        designFrozenAt: input.occurredAt,
        ...(collaborative ? { "estimation.approvedDesignScopeRevision": input.estimate.estimation.designScopeRevision } : {}),
        ...(quotation ? { "estimation.designApproval": designApproval } : {})
      },
      $inc: { designLifecycleVersion: 1 }
    },
    { session: input.session }
  );
  requireMatched(estimateUpdated, "This Design plan changed before approval was recorded.");
  await LeadModel.updateOne(
    { _id: input.estimate.leadId, projectId: input.estimate.projectId },
    {
      $set: {
        nextAction: input.round.designLayoutSnapshot && !hasSubmittedFinalRenders(input.round) ? "Create and submit final renders" : "Awaiting Client signoff",
        nextActionAt: input.occurredAt
      }
    },
    { session: input.session }
  );
  await input.audit.appendInMongoTransaction({
    actorId: input.actorId,
    action: "design_plan_approved",
    entityType: "estimate",
    entityId: String(input.estimate._id),
    occurredAt: input.occurredAt.toISOString(),
    oldValues: { designPlanStatus: "ready_for_client" },
    newValues: {
      designPlanStatus: "approved",
      designPlanVersion: Number(input.round.designPlanVersion),
      decisionSource: input.source
    }
  }, input.session);
}

async function generateDownstreamTasks(
  estimate: Row,
  designPlanVersion: number,
  openedAt: Date,
  session: mongoose.ClientSession
) {
  const estimateId = String(estimate._id);
  const effective = estimate.estimation?.workflowVersion === 3 ? await resolveCurrentQuotationApproval(estimate, session) : null;
  const estimateVersion = isCollaborativeEstimate(estimate) ? estimate.estimation.workflowVersion === 3
    ? effective?.currentQuotationApproval?.estimateVersion : estimate.estimation.finalApproval?.estimateVersion
    : approvedWorkflowEstimateVersion(estimate.version);
  if (!estimateVersion) throw new ApiError(409, "ESTIMATE_FINAL_APPROVAL_REQUIRED", "Final approval is required before execution tasks can be opened.");
  const managerAssignment = await resolveProjectManagerAssignment(String(estimate.projectId), session);
  if (managerAssignment.state === "conflict") assignmentConflict(managerAssignment);
  const lineItems = await approvedWorkflowLineSnapshots(estimate, session);
  await snapshotExecutionPriorityDeadlines(String(estimate.projectId), estimateId, estimateVersion, lineItems, openedAt, session);
  const blueprints = projectWorkflowBlueprints({
    estimateId,
    estimateVersion,
    lineItems: lineItems as never
  });
  const legacyDedupeByLineItemKey = new Map<string, string>();
  const claimedLegacyDedupeKeys = new Set<string>();
  lineItems.forEach((line, index) => {
    if (line.included !== true) return;
    if (line.source === "configuration") return;
    const catalogueId = String(line.catalogueId ?? "").trim().toUpperCase();
    const roomName = String(line.roomName ?? "").trim();
    const stableKey = approvedEstimateLineItemKey({
      id: line.id,
      estimateId,
      estimateVersion,
      index
    });
    const legacyDedupeKey =
      `${estimateId}:trade:${encodeURIComponent(`${roomName}::${catalogueId}`)}`;
    if (!claimedLegacyDedupeKeys.has(legacyDedupeKey)) {
      claimedLegacyDedupeKeys.add(legacyDedupeKey);
      legacyDedupeByLineItemKey.set(stableKey, legacyDedupeKey);
    }
  });
  for (const blueprint of blueprints) {
    const { dueInDays: _dueInDays, plannedEffort, ...fields } = blueprint;
    if (isCollaborativeEstimate(estimate) && blueprint.kind === "site_execution") {
      if (await activatePreparationSiteTask(estimate, blueprint, designPlanVersion, openedAt, session)) continue;
    }
    const legacyTradeDedupeKey = blueprint.kind === "trade_execution"
      ? legacyDedupeByLineItemKey.get(String(blueprint.sourceLineItemKey)) ?? null
      : null;
    await ProjectWorkflowTaskModel.updateOne(
      legacyTradeDedupeKey === null
        ? { dedupeKey: blueprint.dedupeKey }
        : {
            $or: [
              { dedupeKey: blueprint.dedupeKey },
              { dedupeKey: legacyTradeDedupeKey }
            ]
          },
      {
        $setOnInsert: {
          _id: `workflow-task-${randomUUID()}`,
          ...fields,
          projectId: String(estimate.projectId),
          estimateId,
          designPlanVersion,
          assigneeUserId: blueprint.kind === "site_execution" ? managerAssignment.ownerId : null,
          status: "open",
          progress: 0,
          version: 1,
          openedAt,
          dueAt: workflowTaskDueAt(blueprint.kind, openedAt),
          plannedEffort,
          completedAt: null
        }
      },
      { upsert: true, session, runValidators: true }
    );
  }
}

async function activatePreparationSiteTask(
  estimate: Row,
  blueprint: WorkflowTaskBlueprint,
  designPlanVersion: number,
  openedAt: Date,
  session: mongoose.ClientSession
) {
  const current = await ProjectWorkflowTaskModel.findOne({ dedupeKey: blueprint.dedupeKey }).session(session).lean();
  if (!current) return false;
  const assignment = await resolveProjectManagerAssignment(String(estimate.projectId), session);
  if (assignment.state === "conflict") assignmentConflict(assignment);
  if (assignment.task?.id !== String(current._id)) throw new ApiError(409, "WORKFLOW_TASK_ACTIVATION_CONFLICT", "The Project Manager assignment changed before activation.");
  const projectId = String(estimate.projectId);
  const estimateId = String(estimate._id);
  const conflict = () => new ApiError(409, "WORKFLOW_TASK_ACTIVATION_CONFLICT", "The Site assignment task requires reconciliation before execution can start.");
  if (current.projectId !== projectId || current.estimateId !== estimateId || current.kind !== "site_execution" || current.assigneeRole !== "site_manager") throw conflict();
  if (current.preparationOnly !== true) {
    if (current.designPlanVersion !== designPlanVersion) throw conflict();
    return true;
  }
  if (current.status !== "open" || current.progress !== 0 || current.completedAt || current.dueAt || current.plannedEffort != null || !Number.isSafeInteger(designPlanVersion) || designPlanVersion < 1) throw conflict();
  const activation = {
    preparationOnly: false,
    designPlanVersion,
    title: blueprint.title,
    description: blueprint.description,
    openedAt,
    dueAt: workflowTaskDueAt("site_execution", openedAt),
    plannedEffort: blueprint.plannedEffort,
    updatedAt: openedAt
  };
  await new ProjectWorkflowTaskModel({ ...current, ...activation, version: current.version + 1 }).validate();
  // The source and phase remain schema-immutable for every ordinary write.
  // This validated, versioned one-way execution activation is the sole exception.
  const changed = await ProjectWorkflowTaskModel.collection.updateOne({
    _id: current._id,
    projectId,
    estimateId,
    dedupeKey: blueprint.dedupeKey,
    kind: "site_execution",
    assigneeRole: "site_manager",
    preparationOnly: true,
    designPlanVersion: current.designPlanVersion,
    version: current.version,
    status: "open",
    progress: 0,
    dueAt: null,
    plannedEffort: null,
    completedAt: null
  }, { $set: activation, $inc: { version: 1 } }, { session });
  if (changed.matchedCount !== 1) throw conflict();
  return true;
}

function approvedWorkflowEstimateVersion(value: unknown): number {
  const currentVersion = Number(value);
  if (!Number.isSafeInteger(currentVersion) || currentVersion < 1) {
    throw new ApiError(
      409,
      "WORKFLOW_ESTIMATE_VERSION_INVALID",
      "The approved Estimate version is invalid."
    );
  }
  return currentVersion > 1 ? currentVersion - 1 : 1;
}

function operationalTaskDto(
  task: Row,
  projectName: string,
  assignee?: Row | null
): ProjectWorkflowTaskDto {
  const assigneeId = !isAssignableExecutionTask(task) ||
      task.assigneeUserId == null
    ? null
    : String(task.assigneeUserId);
  return {
    id: String(task._id),
    projectId: String(task.projectId),
    projectName,
    estimateId: String(task.estimateId),
    kind: String(task.kind),
    ...(task.preparationOnly === true ? { preparationOnly: true } : {}),
    title: String(task.title),
    description: String(task.description ?? ""),
    assigneeRole: String(task.assigneeRole),
    assignedWorker: assigneeId === null
      ? null
      : {
          id: assigneeId,
          name: assignee ? String(assignee.name) : "Unavailable assignee",
          email: assignee ? String(assignee.archivedEmail ?? assignee.email) : "",
          role: String(assignee?.role ?? task.assigneeRole) as AssignableExecutionRole,
          active: assignee ? Boolean(assignee.active) : false
        },
    sourceSectionId: task.sourceSectionId == null
      ? null
      : String(task.sourceSectionId),
    roomName: task.roomName == null ? null : String(task.roomName),
    status: String(task.status),
    progress: Number(task.progress ?? 0),
    version: Number(task.version ?? 1),
    openedAt: new Date(task.openedAt).toISOString(),
    updatedAt: new Date(task.updatedAt ?? task.openedAt).toISOString()
  };
}

async function hydrateOperationalTaskDtos(
  tasks: Row[],
  projectNames: ReadonlyMap<string, string>
): Promise<ProjectWorkflowTaskDto[]> {
  const assigneeIds = [...new Set(
    tasks.flatMap((task) => !isAssignableExecutionTask(task) ||
      task.assigneeUserId == null
      ? []
      : [String(task.assigneeUserId)])
  )];
  const assignees = assigneeIds.length === 0
    ? []
    : await UserModel.find({ _id: { $in: assigneeIds } })
        .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, role: 1, active: 1 })
        .lean();
  const assigneeById = new Map(
    assignees.map((assignee) => [String(assignee._id), assignee])
  );
  return tasks.map((task) => operationalTaskDto(
    task,
    projectNames.get(String(task.projectId)) ?? "Project",
    task.assigneeUserId == null
      ? null
      : assigneeById.get(String(task.assigneeUserId))
  ));
}

interface CanonicalApprovedTradeSource {
  projectId: string;
  estimateId: string;
  designPlanVersion: number;
  configuredSectionLabels: ReadonlyMap<string, string>;
}

async function approvedWorkflowLineSnapshots(
  estimate: Row,
  session: mongoose.ClientSession
): Promise<Row[]> {
  const estimateId = String(estimate._id);
  if (isCollaborativeEstimate(estimate)) {
    const reference = estimate.estimation.workflowVersion === 3
      ? (await resolveCurrentQuotationApproval(estimate, session)).currentQuotationApproval
      : estimate.estimation.finalApproval;
    if (!reference) sectionAssignmentConflict();
    const round = await EstimateClientReviewRoundModel.findOne({ _id: reference.reviewRoundId, estimateId, projectId: estimate.projectId, estimateVersion: reference.estimateVersion, status: "approved", decision: "approve" }).session(session).lean();
    if (!round || !Array.isArray(round.estimateSnapshot?.lineItems)) sectionAssignmentConflict();
    return round.estimateSnapshot.lineItems as Row[];
  }
  const approvedVersion = approvedWorkflowEstimateVersion(estimate.version);
  const liveLines = Array.isArray(estimate.lineItems) ? estimate.lineItems as Row[] : [];
  if (!liveLines.some((line) => line.source === "configuration")) return liveLines;
  const approvedRounds = await EstimateClientReviewRoundModel.find({
    estimateId, status: "approved", decision: "approve"
  }).select({ estimateVersion: 1, projectId: 1, estimateSnapshot: 1 }).session(session).lean();
  if (approvedRounds.length === 0) {
    sectionAssignmentConflict();
  }
  const matching = approvedRounds.filter((round) => Number(round.estimateVersion) === approvedVersion);
  if (matching.length !== 1 || matching[0]?.projectId != null &&
    String(matching[0]?.projectId) !== String(estimate.projectId) ||
    !Array.isArray(matching[0]?.estimateSnapshot?.lineItems)) sectionAssignmentConflict();
  return matching[0]!.estimateSnapshot.lineItems as Row[];
}

async function canonicalApprovedTradeSource(
  projectId: string,
  session: mongoose.ClientSession
): Promise<CanonicalApprovedTradeSource | null> {
  // Quotation approval compares the complete estimate with its approved snapshot.
  const estimates = await EstimateModel.find({
    projectId,
    status: "client_approved",
    designPlanStatus: "approved"
  })
    .limit(2)
    .session(session)
    .lean();
  if (estimates.length === 0) return null;
  if (estimates.length !== 1) sectionAssignmentConflict();
  const estimate = estimates[0]!;
  const estimateId = nonEmptyWorkflowId(estimate._id);
  const estimateProjectId = nonEmptyWorkflowId(estimate.projectId);
  const designPlanVersion = Number(estimate.designPlanVersion);
  if (
    estimateId === null ||
    estimateProjectId !== projectId ||
    !Number.isSafeInteger(designPlanVersion) ||
    designPlanVersion < 1
  ) sectionAssignmentConflict();
  const sourceLines = await approvedWorkflowLineSnapshots(estimate, session);
  const configuredSectionLabels = new Map<string, string>();
  for (const line of sourceLines) {
    if (line.source !== "configuration" || line.included !== true) continue;
    const id = nonEmptyWorkflowId(line.mainBasketId);
    const label = nonEmptyWorkflowId(line.mainBasketName);
    if (!id || !label || configuredSectionLabels.has(id) && configuredSectionLabels.get(id) !== label) {
      sectionAssignmentConflict();
    }
    configuredSectionLabels.set(id, label);
  }
  return { projectId, estimateId, designPlanVersion, configuredSectionLabels };
}

async function canonicalSectionAggregates(
  source: CanonicalApprovedTradeSource,
  session: mongoose.ClientSession
): Promise<ProjectWorkflowSectionAggregate[]> {
  const tasks = await ProjectWorkflowTaskModel.find({
    projectId: source.projectId,
    kind: "trade_execution"
  }).session(session).lean();
  if (tasks.some((task) =>
    String(task.estimateId) !== source.estimateId ||
    Number(task.designPlanVersion) !== source.designPlanVersion
  )) sectionAssignmentConflict();
  try {
    return projectWorkflowSectionAssignments(tasks.map((task) => ({
      id: task._id,
      projectId: task.projectId,
      estimateId: task.estimateId,
      designPlanVersion: task.designPlanVersion,
      kind: task.kind,
      sourceSectionId: task.sourceSectionId,
      sourceLineItemKey: task.sourceLineItemKey,
      assigneeRole: task.assigneeRole,
      assigneeUserId: task.assigneeUserId == null
        ? null
        : String(task.assigneeUserId),
      status: task.status,
      progress: task.progress,
      version: task.version,
      plannedEffort: task.plannedEffort,
      updatedAt: task.updatedAt
    } as ProjectWorkflowSectionTask)), source.configuredSectionLabels);
  } catch (error) {
    if (error instanceof ProjectWorkflowSectionAssignmentConflict) {
      sectionAssignmentConflict();
    }
    throw error;
  }
}

async function hydrateSectionAssignmentDtos(
  aggregates: readonly ProjectWorkflowSectionAggregate[],
  projectName: string,
  session: mongoose.ClientSession
): Promise<ProjectWorkflowSectionAssignmentDto[]> {
  const assigneeIds = [...new Set(aggregates.flatMap((aggregate) =>
    aggregate.assignedWorkerId === null ? [] : [aggregate.assignedWorkerId]
  ))];
  const assignees = assigneeIds.length === 0
    ? []
    : await UserModel.find({ _id: { $in: assigneeIds } })
        .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, role: 1, active: 1 })
        .session(session)
        .lean();
  const assigneeById = new Map(
    assignees.map((assignee) => [String(assignee._id), assignee])
  );
  return aggregates.map((aggregate) => {
    const assignee = aggregate.assignedWorkerId === null
      ? null
      : assigneeById.get(aggregate.assignedWorkerId) ?? null;
    if (
      aggregate.assignedWorkerId !== null &&
      (!assignee || assignee.role !== aggregate.assigneeRole)
    ) sectionAssignmentConflict();
    return {
      id: aggregate.id,
      projectId: aggregate.projectId,
      projectName,
      estimateId: aggregate.estimateId,
      designPlanVersion: aggregate.designPlanVersion,
      sourceSectionId: aggregate.sourceSectionId,
      sectionLabel: aggregate.sectionLabel,
      assigneeRole: aggregate.assigneeRole,
      assignedWorker: assignee
        ? {
            id: String(assignee._id),
            name: String(assignee.name),
            email: String(assignee.archivedEmail ?? assignee.email),
            role: aggregate.assigneeRole,
            active: Boolean(assignee.active)
          }
        : null,
      assignmentState: aggregate.assignmentState,
      status: aggregate.status,
      progress: aggregate.progress,
      taskCount: aggregate.taskCount,
      unfinishedTaskCount: aggregate.unfinishedTaskCount,
      revision: aggregate.revision,
      updatedAt: aggregate.updatedAt.toISOString()
    };
  });
}

function isAssignableExecutionTask(task: Row): boolean {
  return (
    task.kind === "procurement" && task.assigneeRole === "procurement"
  ) || (
    task.kind === "site_execution" && task.assigneeRole === "site_manager"
  ) || (
    task.kind === "trade_execution" && isWorkerRole(task.assigneeRole)
  );
}

function assignableExecutionTaskFilter(): Row {
  return {
    $or: [
      { kind: "procurement", assigneeRole: "procurement" },
      { kind: "site_execution", assigneeRole: "site_manager" },
      { kind: "trade_execution", assigneeRole: { $in: WORKER_ROLES } }
    ]
  };
}

function workflowTaskStale(): never {
  throw new ApiError(
    409,
    "WORKFLOW_TASK_STALE",
    "This task changed before your update was saved."
  );
}

function sectionAssignmentConflict(): never {
  throw new ApiError(
    409,
    "WORKFLOW_SECTION_ASSIGNMENT_CONFLICT",
    "The workflow section does not match one assignable approved task group."
  );
}

function sectionAssignmentStale(): never {
  throw new ApiError(
    409,
    "WORKFLOW_SECTION_ASSIGNMENT_STALE",
    "This workflow section changed before the assignment could be saved."
  );
}

function projectCompletionStale(): never {
  throw new ApiError(
    409,
    "WORKFLOW_PROJECT_STALE",
    "The project changed before its completion state could be saved."
  );
}

function nextProjectCompletionFence(value: unknown, occurredAt: Date): Date {
  const current = new Date(value as string | number | Date);
  if (Number.isNaN(current.getTime())) {
    throw new ApiError(
      409,
      "WORKFLOW_PROJECT_STATE_INVALID",
      "The project completion state is invalid."
    );
  }
  return new Date(Math.max(occurredAt.getTime(), current.getTime() + 1));
}

function nullableDateIso(value: unknown): string | null {
  if (value == null) return null;
  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isOperationalTaskRole(role: PublicUser["role"]): boolean {
  return role === "procurement" ||
    role === "finance_head" ||
    role === "site_manager" ||
    isWorkerRole(role);
}

function taskDto(estimate: Row, project: Row, lead: Row, actorId?: string, quotationApproval?: QuotationApprovalResolution): DesignPlanTaskDto {
  if (String(estimate.leadId) !== String(lead._id) || String(estimate.projectId) !== String(project._id) ||
    lead.projectId != null && String(lead.projectId) !== String(project._id)) throw projectNumberStateConflict();
  return {
    projectNumber: readProjectNumber(lead.projectNumber),
    leadId: String(lead._id),
    ...(isCollaborativeEstimate(estimate) ? { estimationWorkflowVersion: estimate.estimation.workflowVersion } : {}),
    ...(estimate.estimation?.workflowVersion === 3 ? {
      canEditQuotation: !!actorId && project.primaryDesignerId === actorId && estimate.designPlanDesignerId === actorId,
      quotationApproved: quotationApproval?.currentQuotationApproved === true,
      ...(quotationApproval ? quotationApprovalPublicFields(quotationApproval) : {})
    } : {}),
    id: `${String(estimate._id)}:design-plan-upload`,
    estimateId: String(estimate._id),
    projectId: String(project._id),
    projectName: String(project.name),
    clientName: String(lead.clientName),
    status: String(estimate.designPlanStatus) as DesignPlanStatus,
    designPlanVersion: Number(estimate.designPlanVersion ?? 0),
    ...(isCollaborativeEstimate(estimate) ? { scopeReconciliation: { required: estimate.estimation.approvedDesignScopeRevision != null && estimate.estimation.approvedDesignScopeRevision !== estimate.estimation.designScopeRevision, designScopeRevision: estimate.estimation.designScopeRevision, approvedDesignScopeRevision: estimate.estimation.approvedDesignScopeRevision } } : {}),
    rooms: (estimate.rooms ?? []) as Array<Record<string, unknown>>,
    scopes: (estimate.scopes ?? []).map(String),
    selectedMainBasketIds: (estimate.selectedMainBasketIds ?? []).map(String),
    lineItems: (estimate.lineItems ?? []) as Array<Record<string, unknown>>
  };
}

function reviewTaskDto(round: Row, proof: Row | null = null, canDecide = false): DesignPlanReviewTaskDto {
  return {
    id: String(round._id),
    estimateId: String(round.estimateId),
    projectId: String(round.projectId),
    projectName: String(round.projectName),
    clientName: String(round.clientName),
    designPlanVersion: Number(round.designPlanVersion),
    status: round.status,
    deliveryStatus: round.deliveryStatus,
    submittedAt: new Date(round.submittedAt).toISOString(),
    version: Number(round.version),
    attachmentNames: (round.attachments ?? []).map((attachment: Row) => String(attachment.filename)),
    canDecide,
    decision: round.decision && round.decidedAt ? {
      action: round.decision,
      source: round.decisionSource ?? null,
      performedById: round.decidedById == null ? null : String(round.decidedById),
      performedByName: round.decidedByName ?? null,
      performedByRole: round.decidedByRole ?? null,
      performedAt: new Date(round.decidedAt).toISOString(),
      note: round.decisionNote ?? null,
      onBehalfOfClient: round.decisionSource === "admin_proof",
      proof: proof ? {
        filename: String(proof.originalFilename), mimeType: String(proof.mimeType),
        byteSize: Number(proof.byteSize), uploadedAt: new Date(proof.uploadedAt).toISOString()
      } : null
    } : null
  };
}

function requireMatched(result: { matchedCount: number }, message: string) {
  if (result.matchedCount !== 1) {
    throw new ApiError(409, "WORKFLOW_CONFLICT", message);
  }
}

function nonEmptyWorkflowId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized ? normalized : null;
}

function designPlanProjectLinkConflict(): never {
  throw new ApiError(
    409,
    "DESIGN_PLAN_PROJECT_LINK_CONFLICT",
    "The approved Estimate and Lead do not resolve to one project."
  );
}

function legacyZeroVersionFilter(version: number) {
  return version === 0 ? { $in: [null, 0] } : version;
}

function boundedFailureCode(value: string) {
  return /^[A-Z0-9_]{1,64}$/u.test(value) ? value : "DESIGN_PLAN_MAILER_FAILED";
}

function designPlanAttachmentConflict() {
  return new ApiError(
    409,
    "DESIGN_PLAN_ATTACHMENT_CONFLICT",
    "The submitted Design plan attachment no longer matches its review snapshot."
  );
}

function safeAttachmentStem(value: string) {
  const stem = value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 80);
  return stem || "drawing";
}

function forbidden(): never {
  throw new ApiError(403, "FORBIDDEN", "You do not have access to this operation.");
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

async function withMongoTransaction<T>(
  operation: (session: mongoose.ClientSession) => Promise<T>
) {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      await createMongoRepository(session).coordinateAuthorizationMutation();
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

export class DesignDecisionProofRetentionError extends ApiError {
  constructor() {
    super(500, "DESIGN_DECISION_RECOVERY_FAILED", "Design decision state could not be confirmed safely.");
    this.name = "DesignDecisionProofRetentionError";
  }
}

function requireReviewReader(actor: PublicUser) {
  if (!(["admin", "super_admin", "client", "designer"] as string[]).includes(actor.role)) forbidden();
}

async function requireReviewProjectScope(actor: PublicUser, projectId: string) {
  requireReviewReader(actor);
  if (actor.role === "admin" || actor.role === "super_admin") {
    await requireAdminProjectScope(actor, projectId);
    if (!(await ProjectModel.exists({ _id: projectId }))) notFound();
    return;
  }
  const project = await ProjectModel.findById(projectId).lean();
  if (!project) notFound();
  if (actor.role === "client") {
    if (String(project.clientId) !== actor.id) notFound();
    return;
  }
  if ((project.estimationWorkflowVersion !== 3 && String(project.initiatingDesignerId) === actor.id) || (project.assignedDesignerIds ?? []).map(String).includes(actor.id)) return;
  notFound();
}

async function findScopedReviewRound(actor: PublicUser, roundId: string) {
  requireReviewReader(actor);
  const filter: Row = { _id: roundId };
  if (actor.role === "admin") filter.assignedAdminId = actor.id;
  const round = await DesignPlanReviewRoundModel.findOne(filter).lean();
  if (!round) notFound();
  await requireReviewProjectScope(actor, String(round.projectId));
  await requireReviewEstimateLineage(round);
  return round;
}

async function reviewCanBeDecided(round: Row, actor: PublicUser) {
  if (!(actor.role === "admin" || actor.role === "super_admin") || round.status !== "pending" || submittedRenderScope(round).uploadIds.length) return false;
  if (actor.role === "admin" && String(round.assignedAdminId) !== actor.id) return false;
  const estimate = await EstimateModel.findOne({
    _id: round.estimateId, projectId: round.projectId, status: "client_approved",
    designPlanStatus: "ready_for_client", designPlanVersion: round.designPlanVersion,
    designFrozenAt: { $in: [null] }
  }).lean() as Row | null;
  if (!estimate) return false;
  const lifecycle = estimate.estimation;
  if (lifecycle?.workflowVersion === 3) {
    const approval = await resolveCurrentQuotationApproval(estimate);
    return approval.currentQuotationApproved &&
      approval.currentQuotationApproval?.reviewRoundId === round.estimateReviewRoundId &&
      lifecycle.designScopeRevision === round.designScopeRevision;
  }
  if (lifecycle?.workflowVersion === 2) {
    return lifecycle.designScopeRevision === round.designScopeRevision && lifecycle.finalApproval == null;
  }
  return true;
}

async function hydrateReviewTasks(rounds: Row[], actor: PublicUser) {
  const proofs = await DesignPlanResponseProofModel.find({ reviewRoundId: { $in: rounds.map((round) => round._id) } })
    .select({ reviewRoundId: 1, estimateId: 1, originalFilename: 1, mimeType: 1, byteSize: 1, uploadedAt: 1 }).lean();
  const proofByRound = new Map(proofs.map((proof) => [String(proof.reviewRoundId), proof]));
  return Promise.all(rounds.map(async (round) => {
    const proof = proofByRound.get(String(round._id));
    return reviewTaskDto(round, proof && String(proof.estimateId) === String(round.estimateId) ? proof : null, await reviewCanBeDecided(round, actor));
  }));
}

async function requireReviewEstimateLineage(round: Row) {
  if (!(await EstimateModel.exists({ _id: round.estimateId, projectId: round.projectId, status: "client_approved" }))) notFound();
}

function hasUnknownTransactionCommitResult(error: unknown): boolean {
  const visited = new Set<object>();
  let current = error;
  while (current !== null && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const value = current as { hasErrorLabel?: (label: string) => boolean; errorLabels?: unknown; cause?: unknown };
    if (
      (typeof value.hasErrorLabel === "function" && value.hasErrorLabel("UnknownTransactionCommitResult")) ||
      (Array.isArray(value.errorLabels) && value.errorLabels.includes("UnknownTransactionCommitResult"))
    ) return true;
    current = value.cause;
  }
  return false;
}

async function renderLayoutEvidence(estimate: Row, current: Awaited<ReturnType<typeof currentDrawingRevisions>>, session: mongoose.ClientSession, quotationReviewRoundId?: string) {
  const context = await loadDesignLayoutChoice(estimate, session);
  const choice = context.record;
  const rounds = await DesignPlanReviewRoundModel.find({ estimateId: estimate._id, projectId: estimate.projectId,
    designPlanVersion: { $lte: estimate.designPlanVersion },
    $or: [{ status: "approved", decision: "approve" }, {
      designPlanVersion: estimate.designPlanVersion, "designLayoutSnapshot.layouts.layoutType": "renders",
      $or: [{ status: "changes_requested" }, { status: "withdrawn", withdrawalReason: "Resend original render PDF" }]
    }],
    ...(quotationReviewRoundId ? { estimateReviewRoundId: quotationReviewRoundId } : {}),
    ...(isCollaborativeEstimate(estimate) ? { designScopeRevision: estimate.estimation.designScopeRevision } : {}) })
    .sort({ designPlanVersion: -1 }).select("+attachments.storageReference").session(session).lean();
  const layoutRound = rounds.find(round => round.designLayoutSnapshot?.version === 1 &&
    round.designLayoutSnapshot.choice?.historyEventId === choice?.historyEventId &&
    round.designLayoutSnapshot.choice?.optionId === choice?.optionId);
  if (!choice || !layoutRound) throw new ApiError(409, "DESIGN_RENDER_LAYOUT_REQUIRED", "Complete the current layout review before sending renders.");
  const previous = layoutRound.designLayoutSnapshot as DesignLayoutReviewSnapshot;
  const requiredTypes = requiredDesignLayoutTypes(choice.optionId);
  const layouts = previous.layouts.filter(entry => requiredTypes.includes(entry.layoutType));
  const approvedRevisions = new Set(current.filter(({ revision }) => revision.reviewStatus === "approved").map(({ revision }) => String(revision._id)));
  if (requiredTypes.some(type => !layouts.some(layout => layout.layoutType === type)) ||
    layouts.some(layout => !layout.revisionIds.length || layout.revisionIds.some(id => !approvedRevisions.has(id) || !layoutRound.submittedRevisionIds.includes(id)))) {
    throw new ApiError(409, "DESIGN_RENDER_LAYOUT_REQUIRED", "The approved layouts changed. Review the current layouts before sending renders.");
  }
  const attachments = (layoutRound.attachments as Row[]).filter(file => layouts.some(layout => layout.layoutType === file.layoutType && layout.sourceUploadId === file.uploadId));
  if (layouts.some(layout => !attachments.some(file => file.uploadId === layout.sourceUploadId && file.layoutType === layout.layoutType && file.storageReference))) throw designPlanAttachmentConflict();
  const planDocuments = (layoutRound.planDocuments as Row[] | undefined)?.filter(document =>
    layouts.some(layout => layout.sourceUploadId === document.sourceUploadId && layout.documentId === document.documentId &&
      layout.manifestHash === document.manifestHash));
  return { snapshot: { ...previous, requiredTypes, layouts }, attachments, planDocuments,
    revisionIds: [...new Set(layouts.flatMap(layout => layout.revisionIds))] };
}

async function guardCollaborativeDesign(estimate: Row, session: mongoose.ClientSession, round?: Row, assignmentOnly = false) {
  if (!isCollaborativeEstimate(estimate)) return null;
  if (estimate.estimation.workflowVersion === 3) {
    const approval = await resolveCurrentQuotationApproval(estimate, session);
    if (!estimate.estimation.preApproval || approval.quotationApprovalState === "source_issue" || !assignmentOnly && !approval.currentQuotationApproved)
      throw new ApiError(409, "QUOTATION_APPROVAL_REQUIRED", "Client approval is required for the current quotation before design work continues.");
    if (round && round.estimateReviewRoundId !== approval.currentQuotationApproval?.reviewRoundId)
      throw new ApiError(409, "DESIGN_QUOTATION_CHANGED", "The quotation changed. Submit the design against its current approved revision.");
    await fenceCollaborativeEstimate(estimate, session);
    if (round && round.designScopeRevision !== estimate.estimation.designScopeRevision) throw new ApiError(409, "DESIGN_SCOPE_CHANGED", "The estimate scope changed. Reconcile the design and submit it again before approval.");
    return approval;
  } else if (!estimate.estimation.preApproval || estimate.estimation.editClosedAt || estimate.estimation.finalApproval) throw new ApiError(409, "ESTIMATE_EDIT_WINDOW_CLOSED", "Design changes require an open post-estimate revision.");
  await fenceCollaborativeEstimate(estimate, session);
  if (round && round.designScopeRevision !== estimate.estimation.designScopeRevision) throw new ApiError(409, "DESIGN_SCOPE_CHANGED", "The estimate scope changed. Reconcile the design and submit it again before approval.");
  return null;
}

/** The initial task deadline starts at quotation approval and is never reset by a retry or reassignment. */
export async function ensureQuotationDesignTask(estimate: Row, occurredAt: Date, session: mongoose.ClientSession, resolved?: QuotationApprovalResolution) {
  const lifecycle = estimate.estimation;
  if (lifecycle?.workflowVersion !== 3 || !estimate.designPlanDesignerId) return null;
  const approval = resolved ?? await resolveCurrentQuotationApproval(estimate, session);
  if (!approval.currentQuotationApproval) return null;
  const assignedAt = new Date(estimate.designPlanAssignedAt ?? occurredAt);
  const approvedAt = new Date(approval.currentQuotationApproval.approvedAt);
  const firstActionableAt = new Date(Math.max(assignedAt.getTime(), approvedAt.getTime()));
  const openedAt = new Date(lifecycle.designStartedAt ?? firstActionableAt);
  if (!Number.isFinite(openedAt.getTime()) || openedAt > occurredAt) throw new ApiError(409, "QUOTATION_SOURCE_CONFLICT", "The quotation approval date is invalid.");
  if (!lifecycle.designStartedAt) await EstimateModel.updateOne({ _id: estimate._id, "estimation.workflowVersion": 3,
    "estimation.designStartedAt": null }, { $set: { "estimation.designStartedAt": openedAt.toISOString() } }, { session });
  const dedupeKey = `${String(estimate._id)}:design-plan-upload`;
  await ProjectWorkflowTaskModel.updateOne({ dedupeKey }, {
    $setOnInsert: { _id: `workflow-task-${randomUUID()}`, dedupeKey, projectId: String(estimate.projectId),
      estimateId: String(estimate._id), designPlanVersion: Number(estimate.designPlanVersion ?? 0),
      kind: "design_plan_upload", title: "Upload design plan", description: "Prepare and submit drawings for the approved quotation.",
      assigneeRole: "designer", sourceSectionId: null, sourceLineItemKey: null, roomName: null,
      status: "open", progress: 0, version: 1, completedAt: null, openedAt,
      dueAt: workflowTaskDueAt("design_plan_upload", openedAt), plannedEffort: WORKFLOW_TASK_SCHEDULE.design_plan_upload.plannedEffort },
    $set: { assigneeUserId: String(estimate.designPlanDesignerId) }
  }, { session, upsert: true, runValidators: true });
  return openedAt;
}

/** Immutable commercial/design binding and transactional execution activation. */
export async function recordQuotationDesignHandoff(estimate: Row, actorId: string, occurredAt: Date, session: mongoose.ClientSession) {
  const lifecycle = estimate.estimation;
  if (lifecycle?.workflowVersion !== 3 || !lifecycle.designApproval) return;
  const signoff = await readDesignSignoff(String(estimate.projectId), session);
  if (!signoff.procurementAllowed || !signoff.signoff) return;
  const effective = await resolveCurrentQuotationApproval(estimate, session);
  if (!effective.currentQuotationApproval) return;
  const quote = effective.currentQuotationApproval;
  const design = lifecycle.designApproval;
  if (design.designScopeRevision !== lifecycle.designScopeRevision || quote.designScopeRevision !== lifecycle.designScopeRevision)
    throw new ApiError(409, "DESIGN_SCOPE_CHANGED", "Approve design for the current quotation scope before procurement handoff.");
  const approved = await DesignPlanReviewRoundModel.exists({ _id: design.reviewRoundId, estimateId: estimate._id,
    projectId: estimate.projectId, designPlanVersion: design.designPlanVersion, designScopeRevision: lifecycle.designScopeRevision,
    status: "approved", decision: "approve" }).session(session);
  if (!approved) throw new ApiError(409, "DESIGN_SOURCE_CONFLICT", "The approved design source is unavailable.");
  const key = { estimateId: String(estimate._id), estimateReviewRoundId: quote.reviewRoundId, designReviewRoundId: design.reviewRoundId };
  await QuotationDesignHandoffModel.updateOne(key, { $setOnInsert: { ...key, _id: `quotation-handoff-${randomUUID()}`,
    projectId: String(estimate.projectId), signoffId: signoff.signoff.id, estimateVersion: quote.estimateVersion, designPlanVersion: design.designPlanVersion,
    designScopeRevision: lifecycle.designScopeRevision, actorId, occurredAt } }, { session, upsert: true, runValidators: true });
  if (design.estimateReviewRoundId !== quote.reviewRoundId) {
    await EstimateModel.updateOne({ _id: estimate._id, "estimation.designApproval.reviewRoundId": design.reviewRoundId },
    { $set: { "estimation.designApproval.estimateReviewRoundId": quote.reviewRoundId } }, { session, runValidators: true });
  }
  await ProjectWorkflowTaskModel.updateOne({ estimateId: String(estimate._id), kind: "procurement" },
    { $set: { description: "Quotation and uploaded design approved. Review procurement and the remaining work-order release checks." } }, { session });
  await activateCollaborativeProjectWorkflow(String(estimate.projectId), actorId, occurredAt, session);
}

export async function ensureCollaborativePreparationTask(estimate: Row, occurredAt: Date, session: mongoose.ClientSession) {
  if (!isCollaborativeEstimate(estimate) || !estimate.estimation.preApproval) return;
  const managerAssignment = await resolveProjectManagerAssignment(String(estimate.projectId), session);
  if (managerAssignment.state === "conflict") assignmentConflict(managerAssignment);
  const estimateId = String(estimate._id);
  const blueprints = projectWorkflowBlueprints({ estimateId, estimateVersion: estimate.estimation.preApproval.estimateVersion, lineItems: [] });
  for (const { dueInDays: _dueInDays, ...blueprint } of blueprints) {
    const preparationOnly = blueprint.kind === "site_execution";
    await ProjectWorkflowTaskModel.updateOne({ dedupeKey: blueprint.dedupeKey }, { $setOnInsert: {
      _id: `workflow-task-${randomUUID()}`, ...blueprint,
      title: preparationOnly ? "Prepare Site supervision" : blueprint.kind === "finance" ? "Review provisional project budget" : blueprint.title,
      description: "Prepare and review the approved pre-estimate. Execution and work orders require current quotation and design approval.",
      projectId: String(estimate.projectId), estimateId, designPlanVersion: Number(estimate.designPlanVersion ?? 0),
      assigneeUserId: preparationOnly ? managerAssignment.ownerId : null, status: "open", progress: 0, version: 1, openedAt: occurredAt,
      preparationOnly,
      dueAt: preparationOnly ? null : workflowTaskDueAt(blueprint.kind, occurredAt),
      plannedEffort: preparationOnly ? null : blueprint.plannedEffort,
      completedAt: null
    } }, { upsert: true, session, runValidators: true });
  }
}

export async function activateCollaborativeProjectWorkflow(projectId: string, actorId: string, occurredAt: Date, session: mongoose.ClientSession) {
  const project = await ProjectModel.findById(projectId).session(session).lean();
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "Project not found.");
  if (![2, 3].includes(project.estimationWorkflowVersion)) return;
  if (!(await readDesignSignoff(projectId, session)).procurementAllowed) return;
  await assertProjectWorkOrderIssueEligible(projectId, session);
  const estimate = await EstimateModel.findOne({ projectId, "estimation.workflowVersion": { $in: [2, 3] } }).session(session).lean();
  const effective = estimate?.estimation?.workflowVersion === 3 ? await resolveCurrentQuotationApproval(estimate, session) : null;
  const final = estimate?.estimation?.workflowVersion === 3 ? effective?.currentQuotationApproval : estimate?.estimation?.finalApproval;
  const design = estimate?.estimation?.workflowVersion === 3 ? estimate.estimation.designApproval : { reviewRoundId: final?.designReviewRoundId, designPlanVersion: final?.designPlanVersion };
  if (!estimate || !final || !design?.reviewRoundId || !design.designPlanVersion ||
    estimate.estimation.workflowVersion === 3 && (!effective?.currentQuotationApproved ||
      design.estimateReviewRoundId !== final.reviewRoundId) ||
    estimate.designPlanStatus !== "approved" || estimate.estimation.approvedDesignScopeRevision !== final.designScopeRevision ||
    final.designScopeRevision !== estimate.estimation.designScopeRevision)
    throw new ApiError(409, "PROJECT_EXECUTION_BLOCKED", "Current quotation and design approval must match before execution starts.");
  if (project.status !== "planning" && project.status !== "active") return;
  const executionOpenedAt = new Date(project.actualStartAt ?? occurredAt);
  if (!Number.isFinite(occurredAt.getTime()) || !Number.isFinite(executionOpenedAt.getTime()) || executionOpenedAt > occurredAt)
    throw new ApiError(409, "PROJECT_EXECUTION_BLOCKED", "The execution activation date is invalid.");
  await fenceCollaborativeEstimate(estimate, session);
  await openProjectFinanceBucket({ projectId, designPlanVersion: design.designPlanVersion, openedById: actorId,
    occurredAt: executionOpenedAt }, session);
  if (project.status === "active") {
    if (project.executionPriorityTrackingStartedAt) {
      const lines = await approvedWorkflowLineSnapshots(estimate, session);
      await snapshotExecutionPriorityDeadlines(projectId, String(estimate._id), final.estimateVersion, lines, occurredAt, session);
    }
    return;
  }
  await generateDownstreamTasks(estimate, design.designPlanVersion, executionOpenedAt, session);
  const executionTiming = project.executionTiming ?? await buildActivationExecutionTiming({ projectId, estimateId: String(estimate._id),
    estimateVersion: final.estimateVersion, estimateReviewRoundId: final.reviewRoundId,
    lineItems: await approvedWorkflowLineSnapshots(estimate, session), startedAt: executionOpenedAt, at: occurredAt, actorId }, session);
  await ProjectModel.updateOne({ _id: projectId, status: "planning" }, { $set: { status: "active", actualStartAt: executionOpenedAt, executionTiming, executionPriorityTrackingStartedAt: executionOpenedAt, updatedAt: occurredAt } }, { session });
  await LeadModel.updateOne({ _id: estimate.leadId, projectId }, { $set: { nextAction: "project kickoff", nextActionAt: executionOpenedAt } }, { session });
}

/** Internal assignment source. Never serialize these rows into a request preview. */
export interface DesignerAssignmentSource {
  project: Row;
  estimate: Row | null;
  lead: Row | null;
  quotationApproval: QuotationApprovalResolution | null;
  sourceSnapshot: Record<string, unknown> | null;
  sourceRevision: string | null;
  canRequest: boolean;
  blockedReason: string | null;
}

export async function readDesignerAssignmentSource(projectId: string, session?: mongoose.ClientSession): Promise<DesignerAssignmentSource> {
  const project = await ProjectModel.findById(projectId).session(session ?? null).lean();
  if (!project) notFound();
  const leads = await LeadModel.find({ projectId }).limit(2).session(session ?? null).lean();
  if (leads.length > 1) designPlanProjectLinkConflict();
  const lead = leads[0] ?? null;
  const estimates = await EstimateModel.find({ status: "client_approved", $or: [
    { projectId }, ...(lead ? [{ projectId: { $in: [null] }, leadId: lead._id }] : [])
  ] }).sort({ clientDecisionAt: -1, updatedAt: -1, _id: 1 }).limit(2).session(session ?? null).lean();
  if (estimates.length > 1) designPlanProjectLinkConflict();
  const estimate = estimates[0] ?? null;
  if (estimate && (!lead || String(estimate.leadId) !== String(lead._id) ||
      nonEmptyWorkflowId(estimate.projectId) !== null && String(estimate.projectId) !== projectId)) designPlanProjectLinkConflict();
  let blockedReason: string | null = !estimate ? "The estimate must be approved before requesting a Designer." : null;
  let quotationApproval: QuotationApprovalResolution | null = null;
  if (estimate && [2, 3].includes(project.estimationWorkflowVersion) && project.estimationWorkflowVersion !== estimate.estimation?.workflowVersion)
    blockedReason = "The project and estimate workflow sources are inconsistent.";
  if (estimate && isCollaborativeEstimate(estimate)) {
    if (estimate.estimation.workflowVersion === 3) {
      quotationApproval = await resolveCurrentQuotationApproval(estimate, session);
      if (!estimate.estimation.preApproval || quotationApproval.quotationApprovalState === "source_issue")
        blockedReason = "The quotation approval source must be resolved before requesting a Designer.";
      if ((project.primaryDesignerId ?? null) !== (estimate.designPlanDesignerId || null))
        blockedReason = "The current Designer assignment source is inconsistent.";
    } else if (!estimate.estimation.preApproval || estimate.estimation.editClosedAt || estimate.estimation.finalApproval)
      blockedReason = "The approved estimate is no longer open for Design assignment.";
  }
  if (project.status === "completed") blockedReason = "Completed projects cannot receive a new Designer assignment.";
  if (estimate && ![null, undefined, "pending_assignment", "assigned", "in_progress", "changes_requested"].includes(estimate.designPlanStatus))
    blockedReason = estimate.designPlanStatus === "approved" ? "The approved Design plan cannot be reassigned." : "Resolve the pending Design review before reassigning.";
  const sourceSnapshot = estimate ? {
    projectId, estimateId: String(estimate._id), leadId: String(lead!._id),
    projectStatus: project.status, workflowVersion: project.estimationWorkflowVersion ?? null,
    clientId: project.clientId ?? null, teamVersion: Number(project.designTeamVersion ?? 0),
    primaryDesignerId: project.primaryDesignerId ?? null,
    assignedDesignerIds: [...(project.assignedDesignerIds ?? [])].sort(),
    secondaryDesignerIds: [...(project.secondaryDesignerIds ?? [])].sort(),
    managerId: project.managerId ?? null,
    estimateVersion: Number(estimate.version ?? 0), designLifecycleVersion: Number(estimate.designLifecycleVersion ?? 0),
    designPlanVersion: Number(estimate.designPlanVersion ?? 0), designPlanStatus: estimate.designPlanStatus ?? null,
    designerId: estimate.designPlanDesignerId || null,
    initialApproval: estimate.estimation?.preApproval ?? null,
    currentApproval: quotationApproval?.currentQuotationApproval ?? null,
    approvalState: quotationApproval?.quotationApprovalState ?? null,
    requirementsVersion: estimate.estimation?.requirementsVersion ?? null,
    pricedRevision: estimate.estimation?.pricedRevision ?? null,
    designScopeRevision: estimate.estimation?.designScopeRevision ?? null,
    clientDecisionAt: estimate.clientDecisionAt ? new Date(estimate.clientDecisionAt).toISOString() : null,
    projectName: project.name, projectLocation: project.location ?? null,
    projectCity: project.cityName ?? null, projectCityKey: project.cityKey ?? null,
    preferredLanguage: designerLanguage(lead?.preferredLanguage)
  } : null;
  return { project, estimate, lead, quotationApproval, sourceSnapshot,
    sourceRevision: sourceSnapshot ? designerAssignmentRevision(sourceSnapshot) : null,
    canRequest: blockedReason === null, blockedReason };
}

/** Runs only inside the accepted-request transaction; actor is the actual accepting Designer. */
export async function applyAcceptedDesignerAssignment(input: {
  actor: PublicUser; proposerId: string; designerId: string; source: DesignerAssignmentSource;
  assignedAt: Date; audit: AuditService;
}, session: mongoose.ClientSession): Promise<void> {
  const { actor, proposerId, designerId, source, assignedAt, audit } = input;
  if (!session.inTransaction()) throw new Error("Designer acceptance requires an existing transaction.");
  if (actor.role !== "designer" || actor.id !== designerId) forbidden();
  if (!source.canRequest || !source.estimate || !source.lead)
    throw new ApiError(409, "DESIGN_ASSIGNMENT_SOURCE_CHANGED", source.blockedReason ?? "The assignment source changed. Refresh before trying again.");
  const { project, estimate, lead } = source;
  const projectId = String(project._id);
  const estimateProjectId = nonEmptyWorkflowId(estimate.projectId);
  const quotationApproval = await guardCollaborativeDesign(estimate, session, undefined, true);
  const designPlanVersion = Number(estimate.designPlanVersion ?? 0);

  const estimateUpdated = await EstimateModel.updateOne(
    {
      _id: estimate._id,
      projectId: estimateProjectId === null ? { $in: [null] } : projectId,
      leadId: lead._id,
      status: "client_approved",
      designPlanStatus: estimate.designPlanStatus == null
        ? { $in: [null] }
        : estimate.designPlanStatus,
      designPlanVersion: legacyZeroVersionFilter(designPlanVersion)
    },
    {
      $set: {
        projectId,
        designPlanStatus: "assigned",
        designPlanVersion,
        designPlanDesignerId: designerId,
        designPlanAssignedById: proposerId,
        designPlanAssignedAt: assignedAt,
        designPlanSubmittedAt: null,
        designFrozenAt: null
      },
      $inc: { designLifecycleVersion: 1 }
    },
    { session }
  );
  requireMatched(estimateUpdated, "The Design assignment changed before it could be saved.");
  const projectUpdated = await ProjectModel.updateOne(
    { _id: projectId, designTeamVersion: legacyZeroVersionFilter(Number(project.designTeamVersion ?? 0)) },
    {
      $set: {
        assignedDesignerIds: [String(designerId)],
        ...(project.estimationWorkflowVersion === 3 ? { primaryDesignerId: String(designerId), secondaryDesignerIds: [] } : {}),
        managerId: null,
        updatedAt: assignedAt
      },
      ...(project.estimationWorkflowVersion === 3 ? { $inc: { designTeamVersion: 1 } } : {})
    },
    { session }
  );
  requireMatched(projectUpdated, "The project changed before the Design assignment could be saved.");
  const nextAction = project.estimationWorkflowVersion === 3
    ? quotationApproval?.currentQuotationApproved ? "Complete Internal Kick off" : "Designer to review quotation"
    : "Designer to upload design plan";
  const leadUpdated = await LeadModel.updateOne(
    { _id: lead._id, projectId },
    {
      $set: {
        nextAction,
        nextActionAt: assignedAt,
        updatedAt: assignedAt
      }
    },
    { session }
  );
  requireMatched(leadUpdated, "The project handoff changed before the Design assignment could be saved.");
  const dedupeKey = `${String(estimate._id)}:design-plan-upload`;
  if (project.estimationWorkflowVersion === 3 && quotationApproval?.currentQuotationApproved) await ensureQuotationDesignTask({ ...estimate, designPlanDesignerId: String(designerId), designPlanAssignedAt: assignedAt }, assignedAt, session, quotationApproval);
  else await ProjectWorkflowTaskModel.findOneAndUpdate(
    { dedupeKey },
    {
      $setOnInsert: {
        _id: `workflow-task-${randomUUID()}`,
        dedupeKey,
        projectId,
        estimateId: String(estimate._id),
        designPlanVersion: Number(estimate.designPlanVersion ?? 0),
        kind: "design_plan_upload",
        title: "Upload design plan",
        description: "Upload the approved-estimate design plan, review extracted drawings, and submit it to the Client.",
        assigneeRole: "designer",
        sourceSectionId: null,
        sourceLineItemKey: null,
        roomName: null,
        openedAt: assignedAt,
        dueAt: workflowTaskDueAt("design_plan_upload", assignedAt),
        plannedEffort: WORKFLOW_TASK_SCHEDULE.design_plan_upload.plannedEffort
      },
      $set: {
        assigneeUserId: String(designerId),
        status: "open",
        completedAt: null
      }
    },
    { upsert: true, new: true, runValidators: true, session }
  ).lean();
  await audit.appendInMongoTransaction({
    actorId: actor.id,
    action: "design_plan_designer_assigned",
    entityType: "estimate",
    entityId: String(estimate._id),
    occurredAt: assignedAt.toISOString(),
    oldValues: {
      designPlanStatus: estimate.designPlanStatus,
      designerId: estimate.designPlanDesignerId ?? null,
      projectId: estimateProjectId,
      projectManagerId: project.managerId ?? null,
      nextAction: lead.nextAction
    },
    newValues: {
      designPlanStatus: "assigned",
      designerId: String(designerId),
      proposedById: proposerId,
      projectId,
      projectManagerId: null,
      nextAction
    }
  }, session);
}
