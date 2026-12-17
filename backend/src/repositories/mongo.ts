import { deletedUserEmailKey } from "./deleted-user-email.js";
import { CLOSED_LEAD_STAGES, SALES_NEXT_ACTION_SOURCES } from "../contracts/lead-follow-up.js";
import { designTimezoneAt } from "./design-timezone.js";
import { collectMongoHeadlineObservation, listMongoHeadlineObservations } from "./dashboard-headline-history.js";
import { handoffTaskState, type SalesDesignHandoff } from "../domain/sales-design-handoff.js";
import { hasSubmittedFinalRenders, originalRenderPdfAttachment, submittedRenderScope } from "../contracts/design-layout-requirements.js";
import { FURNITURE_VISIT_FEE_LINE_ID, FURNITURE_VISIT_FEE_PAISE } from "../contracts/furniture-visit-fee.js";
import { availableSuperAdminSeat, requireRemainingSuperAdmin } from "../domain/super-admin-seats.js";
import { mongoMaterialSelectionSource, mongoListMaterialSelections, mongoSaveMaterialSelection } from "./material-selections-mongo.js";
import { readDesignSignoff } from "../services/design-signoff.service.js";
import { WORKFLOW_TIMELINES_ID, type WorkflowTimelineConfigurationRecord } from "../contracts/workflow-timelines.js";
import { executionChoicePreservationIssue } from "../domain/project-execution-choice.js";
import { WorkflowTimelineConfigurationModel } from "../models/WorkflowTimelineConfiguration.js";
import { readUserLanguages, sameUserLanguages } from "../domain/user-languages.js";
import { normalizeUserLocation } from "../domain/user-location.js";
import { readDesignerAssignmentEvidence } from "../services/designer-assignment.service.js";
import { mongoUserResponsibilityCounts, mongoUserResponsibilities } from "./user-responsibilities.js";
import { PROJECT_INITIATION_DEFAULTS_ID } from "../contracts/project-initiation-defaults.js";
import { ProjectInitiationDefaultsModel } from "../models/ProjectInitiationDefaults.js";
import { readProjectNumber } from "../domain/project-number.js";
import { readProjectNumbers } from "../services/project-number-read.service.js";
import { readProjectInitiationMetadata } from "../domain/project-initiation-metadata.js";
import { projectManagerProjectIds } from "../services/project-manager-assignment.service.js";
import { ProjectClientInvitationModel, ProjectInitiationReceiptModel } from "../models/ProjectClientInvitation.js";
import { mongoDesignRequirementsSource, mongoDesignRequirementsState, mongoSaveDesignRequirementsState } from "./design-requirements-mongo.js";
import { activateCollaborativeProjectWorkflow, ensureQuotationDesignTask } from "../services/project-workflow.service.js";
import { currentEstimationApproval, isCollaborativeEstimate } from "../domain/estimation-lifecycle.js";
import { resolveCurrentQuotationApproval, resolveQuotationApprovalFromRounds } from "../services/quotation-approval-state.service.js";
import { hasUnreleasedDesignerDraft, readSharedEstimateWithoutDesignerDraft } from "../services/estimate-designer-draft-visibility.js";
import type { ProjectClientInvitationRecord } from "../domain/project-client-invitations.js";
import { readProcurementVendorInvitationSource } from "../services/procurement-vendor-invitation-authority.js";
import { readVendorWorkInvitationSource } from "../services/vendor-work-invitation-authority.js";
import { workflowSpacePlanningSource, type WorkflowDesignPlanData } from "../domain/workflow-space-planning.js";
import { readMongoProjectStatusEstimateEvidence } from "./project-status.js";
import { DesignPlanReviewRoundModel } from "../models/DesignPlanReviewRound.js";
import { DesignPlanResponseProofModel } from "../models/DesignPlanResponseProof.js";
import { EstimateDesignDrawingModel } from "../models/EstimateDesignDrawing.js";
import { EstimateDesignUploadModel } from "../models/EstimateDesignUpload.js";
import { EstimateDesignRevisionModel } from "../models/EstimateDesignRevision.js";
import { EstimatePlanChangeRequestModel } from "../models/EstimatePlanChangeRequest.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { allocateAiEstimatorKnowledgeDisplayOrder, createAiEstimatorKnowledgeMasterDisplayOrderScope } from "../services/ai-estimator-knowledge-display-order.service.js";
import type { FurnitureUomOption } from "../domain/workflow-uoms.js";
import { workflowApprovedLines, workflowEstimateRoomDimensions, workflowEstimateRooms, WorkflowEstimateSourceError, type WorkflowEstimateApproval } from "../domain/workflow-estimate-items.js";
import { ProjectFinanceBucketModel } from "../models/ProjectFinanceBucket.js";
import { DesignWorkflowStateModel } from "../models/DesignWorkflowState.js";
import type { DesignWorkflowState } from "../domain/design-workflow-state.js";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession, type Model, type PipelineStage } from "mongoose";
import { normalizeEmail } from "../domain/email.js";
import { ApiError } from "../middleware/errors.js";
import {
  invitationEmailSchema,
  invitationNameSchema,
  VENDOR_ID_PATTERN,
  normalizeInvitationEmail,
  normalizeInvitationMobile
} from "../domain/user-invitations.js";
import {
  REQUESTABLE_MODULES_BY_ROLE,
  type ProjectModule
} from "../domain/authorization.js";
import { AccessRequestModel } from "../models/AccessRequest.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { AuditEventModel } from "../models/AuditEvent.js";
import { DesignStageModel } from "../models/DesignStage.js";
import { DesignExtractionJobModel } from "../models/DesignExtractionJob.js";
import { DesignSectionModel } from "../models/DesignSection.js";
import { DesignSectionRevisionModel } from "../models/DesignSectionRevision.js";
import { DesignSourcePageModel } from "../models/DesignSourcePage.js";
import { DesignVersionModel } from "../models/DesignVersion.js";
import { DesignVersionSequenceModel } from "../models/DesignVersionSequence.js";
import { EmailCoordinationModel } from "../models/EmailCoordination.js";
import { EvaluationModel } from "../models/Evaluation.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimateClientResponseProofModel } from "../models/EstimateClientResponseProof.js";
import { FloorModel } from "../models/Floor.js";
import { LEAD_FLOOR_PLAN_INTERNAL_SELECT, LeadModel } from "../models/Lead.js";
import { LeadActivityModel } from "../models/LeadActivity.js";
import { LeadStageTransitionModel } from "../models/LeadStageTransition.js";
import { HistoricalDealModel } from "../models/HistoricalDeal.js";
import { SCORED_LEAD_STAGES, type LeadHealth } from "../contracts/lead-health.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectAccessGrantModel } from "../models/ProjectAccessGrant.js";
import {
  WORKFLOW_TASK_SCHEDULE,
  workflowTaskDueAt,
  type ProjectWorkflowTaskKind
} from "../domain/project-workflow.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { TaskModel } from "../models/Task.js";
import { TaskEventModel } from "../models/TaskEvent.js";
import { UserModel } from "../models/User.js";
import { UserInvitationModel } from "../models/UserInvitation.js";
import { PasswordResetRequestModel } from "../models/PasswordResetRequest.js";
import { adminProjectSummary } from "./admin-project-summary.js";
import { projectFinanceBaseline } from "../domain/project-finance.js";
import {
  mongoSuperAdminDashboardOverview,
  mongoSuperAdminDashboardProjects,
  mongoSuperAdminDashboardWorkforce
} from "./super-admin-dashboard.js";
import {
  RepositoryConflictError,
  RepositoryNotFoundError,
  type AppRepository,
  type AccessRequestFilters,
  type AccessRequestRecord,
  type AdminProjectApprovedEstimateBaseline,
  type AdminProjectStatusCounts,
  type AuditEventRecord,
  type AuditFilters,
  type EstimateSummaryRecord,
  type DesignExtractionJobRecord,
  type DesignSectionRecord,
  type DesignSectionRevisionRecord,
  type DesignStageRecord,
  type DesignSourcePageRecord,
  type DesignVersionRecord,
  type EvaluationRecord,
  type EstimatorOption,
  type FloorRecord,
  type LeadActivityRecord,
  type HistoricalDealRecord,
  type LeadFloorPlanRecord,
  type LeadRecord,
  type LeadStageTransitionRecord,
  type ManagerTreeNode,
  type NewUser,
  type NewAccessRequest,
  type NewProjectAccessGrant,
  type NewDesignExtractionJob,
  type NewDesignVersion,
  type ProjectHierarchy,
  type ProjectRecord,
  type ProjectStatus,
  type ProjectAccessGrantRecord,
  type PasswordResetRequestRecord,
  type TaskEventRecord,
  type TaskRecord,
  type UserInvitationAdminRecord,
  type UserInvitationFilters,
  type UserInvitationRecord,
  type UserRecord
} from "./types.js";

type PlainDocument = Record<string, any>;
const MAX_DUPLICATE_KEY_TRANSACTION_ATTEMPTS = 2;
const adminProjectNameCollator = new Intl.Collator("en", { sensitivity: "accent", numeric: false });

export function createMongoRepository(session?: ClientSession): AppRepository {
  const executeSessionCompatibleReadPair = async <First, Second>(
    first: () => Promise<First>,
    second: () => Promise<Second>
  ): Promise<[First, Second]> => {
    if (!session) return Promise.all([first(), second()]);
    const firstResult = await first();
    const secondResult = await second();
    return [firstResult, secondResult];
  };

  const eligibleGrantSource = (
    user: UserRecord,
    module: ProjectModule
  ): ProjectAccessGrantRecord["source"] | null => {
    if (!user.active) return null;
    if (user.role === "admin" && module === "projects") {
      return "admin_initiator";
    }
    if (
      REQUESTABLE_MODULES_BY_ROLE[user.role].some(
        (requestableModule) => requestableModule === module
      )
    ) {
      return "access_request";
    }
    return null;
  };

  const legacyProjectFilterForUserInModule = (
    user: UserRecord,
    module: ProjectModule
  ): PlainDocument | null => {
    if (!user.active) return null;
    if (user.role === "super_admin") return {};
    if (module !== "projects" && module !== "design") return null;
    switch (user.role) {
      case "design_head":
        return {};
      case "client":
        return { clientId: user.id };
      case "designer":
        return {
          $or: [
            { initiatingDesignerId: user.id, estimationWorkflowVersion: { $ne: 3 } },
            { assignedDesignerIds: user.id }
          ]
        };
      case "design_manager":
        return { managerId: user.id };
      default:
        return null;
    }
  };

  const projectFilterForUserInModule = async (
    user: UserRecord,
    module: ProjectModule
  ): Promise<PlainDocument | null> => {
    const legacyFilter = legacyProjectFilterForUserInModule(user, module);
    if (legacyFilter !== null && Object.keys(legacyFilter).length === 0) return {};

    const source = eligibleGrantSource(user, module);
    let grantProjectIds: string[] = [];
    if (source !== null) {
      const grantQuery = ProjectAccessGrantModel.find({
        userId: user.id,
        module,
        active: true,
        source
      })
        .select({ projectId: 1, _id: 0 })
        .lean();
      if (session) grantQuery.session(session);
      const grants = await grantQuery.exec();
      grantProjectIds = grants.map((grant) => String(grant.projectId));
    }

    if (legacyFilter === null) {
      return grantProjectIds.length === 0
        ? null
        : { _id: { $in: grantProjectIds } };
    }
    if (grantProjectIds.length === 0) return legacyFilter;
    return {
      $or: [legacyFilter, { _id: { $in: grantProjectIds } }]
    };
  };

  const projectFilterForUserRead = async (user: UserRecord): Promise<PlainDocument | null> => {
    if (!user.active) return null;
    if (user.role === "program_manager") return null;
    if (user.role === "site_manager") return { _id: { $in: await projectManagerProjectIds(user.id, session) } };
    if (user.role !== "procurement") return projectFilterForUserInModule(user, "projects");
    const taskQuery = ProjectWorkflowTaskModel.find({ kind: "procurement", assigneeRole: "procurement",
      assigneeUserId: user.id, supersededAt: null }).select({ projectId: 1, _id: 0 }).lean();
    const grantQuery = ProjectAccessGrantModel.find({ userId: user.id, module: "procurement",
      source: "access_request", active: true }).select({ projectId: 1, _id: 0 }).lean();
    if (session) { taskQuery.session(session); grantQuery.session(session); }
    const [tasks, grants] = await Promise.all([taskQuery.exec(), grantQuery.exec()]);
    const ids = [...new Set([...tasks, ...grants].map(row => String(row.projectId)))];
    return ids.length ? { _id: { $in: ids } } : null;
  };

  const loadAdminProjectSummaries = async (
    projectDocuments: PlainDocument[],
    actor: UserRecord
  ) => {
    if (projectDocuments.length === 0) return [];
    const projectIds = projectDocuments.map((document) => idOf(document));
    const leadQuery = LeadModel.find({ projectId: { $in: projectIds } }).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).lean();
    if (session) leadQuery.session(session);
    const leadDocuments = await leadQuery.exec();
    const leadIds = leadDocuments.map((document) => idOf(document));
    const estimatorIds = projectDocuments
      .map((document) => document.assignedEstimatorId)
      .filter((id): id is string => typeof id === "string");
    const estimatorQuery = UserModel.find({ _id: { $in: estimatorIds } })
      .select({ _id: 1, name: 1, email: 1, archivedEmail: 1, title: 1 })
      .lean();
    const estimateQuery = EstimateModel.find({
      $or: [
        { projectId: { $in: projectIds } },
        { leadId: { $in: leadIds } }
      ]
    })
      .select({
        _id: 1,
        leadId: 1,
        projectId: 1,
        ownerId: 1,
        version: 1,
        status: 1,
        propertyType: 1,
        bedroomCount: 1,
        rooms: 1,
        scopes: 1,
        selectedMainBasketIds: 1,
        selectedMainBasketClassifications: 1,
        lineItems: 1,
        subtotal: 1,
        estimation: 1,
        gst: 1,
        total: 1,
        subtotalPaise: 1,
        gstPaise: 1,
        totalPaise: 1,
      pmcPaymentSummary: 1,
        roundOffPaise: 1,
        clientDecisionAt: 1,
        designPlanStatus: 1,
        designPlanVersion: 1,
        designPlanDesignerId: 1,
        createdAt: 1,
        updatedAt: 1
      })
      .sort({ clientDecisionAt: -1, updatedAt: -1, _id: 1 })
      .lean();
    if (session) {
      estimatorQuery.session(session);
      estimateQuery.session(session);
    }
    const [estimatorDocuments, estimateDocuments] =
      await executeSessionCompatibleReadPair(
        () => estimatorQuery.exec(),
        () => estimateQuery.exec()
      );
    const loadedLeadIds = new Set(leadDocuments.map((document) => idOf(document)));
    const lineageLeadIds = [
      ...new Set(
        estimateDocuments
          .map((document) => String(document.leadId))
          .filter((leadId) => !loadedLeadIds.has(leadId))
      )
    ];
    let lineageLeadDocuments: Array<Record<string, any>> = [];
    if (lineageLeadIds.length > 0) {
      const lineageLeadQuery = LeadModel.find({
        _id: { $in: lineageLeadIds }
      }).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).lean();
      if (session) lineageLeadQuery.session(session);
      lineageLeadDocuments = await lineageLeadQuery.exec();
    }
    const designerIds = [
      ...new Set(
        estimateDocuments
          .map((document) => document.designPlanDesignerId)
          .filter((id): id is string => typeof id === "string")
      )
    ];
    let designerDocuments: Array<Record<string, any>> = [];
    if (designerIds.length > 0) {
      const designerQuery = UserModel.find({
        _id: { $in: designerIds }
      }).select({ _id: 1, name: 1, email: 1, archivedEmail: 1 }).lean();
      if (session) designerQuery.session(session);
      designerDocuments = await designerQuery.exec();
    }
    const estimateIds = estimateDocuments.map((document) => idOf(document));
    const roundQuery = EstimateClientReviewRoundModel.find({
      estimateId: { $in: estimateIds }
    })
      .select({
        _id: 1,
        estimateId: 1,
        projectId: 1,
        phase: 1,
        decidedById: 1,
        sendGeneration: 1,
        estimateVersion: 1,
        version: 1,
        deliveryStatus: 1,
        deliveryAttemptCount: 1,
        deliveredAt: 1,
        status: 1,
        assignedAdminId: 1,
        decision: 1,
        decisionSource: 1,
        decidedAt: 1,
        workflowVersion: 1,
        requirementsVersion: 1,
        pricedRevision: 1,
        designScopeRevision: 1,
        designReviewRoundId: 1,
        designPlanVersion: 1,
        sourceDigest: 1,
        submittedById: 1,
        salesRevisionRequest: 1,
        existingItemRevisionEvidence: 1,
        salesApproval: 1,
        estimateSnapshot: 1
      })
      .sort({ estimateId: 1, sendGeneration: -1, _id: 1 })
      .lean();
    if (session) roundQuery.session(session);
    const roundDocuments = await roundQuery.exec();
    const proofQuery = EstimateClientResponseProofModel.find({ reviewRoundId: { $in: roundDocuments.map(round => round._id) } })
      .select("reviewRoundId estimateId uploadedById uploadedAt originalFilename mimeType byteSize sha256 +storageReference");
    if (session) proofQuery.session(session);
    const proofDocuments = await proofQuery.lean();
    const approvalRoundDocuments = roundDocuments.map(round => {
      const matching = proofDocuments.filter(proof => String(proof.reviewRoundId) === String(round._id));
      const proof = matching.length === 1 ? matching[0] : null;
      return { ...round, proofValid: Boolean(proof && String(proof.estimateId) === String(round.estimateId) &&
        String(proof.uploadedById) === String(round.decidedById) && typeof proof.storageReference === "string" &&
        proof.storageReference.length > 0 && typeof proof.originalFilename === "string" && proof.originalFilename.length > 0 &&
        ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(String(proof.mimeType)) &&
        Number.isSafeInteger(proof.byteSize) && proof.byteSize > 0 && /^[a-f0-9]{64}$/.test(String(proof.sha256)) && nullableIso(proof.uploadedAt)) };
    });
    const currentRoundByEstimateId = new Map<
      string,
      Pick<
        EstimateSummaryRecord,
        "clientReview" | "assignedAdminId" | "clientDecisionSource"
      >
    >();
    const roundsByEstimateId = new Map<string, Array<Record<string, any>>>();
    for (const document of approvalRoundDocuments) {
      const estimateId = String(document.estimateId);
      const estimateRounds = roundsByEstimateId.get(estimateId) ?? [];
      estimateRounds.push(document);
      roundsByEstimateId.set(estimateId, estimateRounds);
      if (currentRoundByEstimateId.has(estimateId)) continue;
      currentRoundByEstimateId.set(estimateId, {
        clientReview: {
          id: idOf(document),
          sendGeneration: Number(document.sendGeneration),
          estimateVersion: Number(document.estimateVersion),
          version: Number(document.version),
          deliveryStatus: document.deliveryStatus,
          deliveryAttemptCount: Number(document.deliveryAttemptCount),
          deliveredAt: nullableIso(document.deliveredAt),
          status: document.status
        },
        assignedAdminId: document.assignedAdminId == null ? null : String(document.assignedAdminId),
        clientDecisionSource: document.decisionSource ?? null
      });
    }
    const projectUsers = [...estimatorDocuments, ...designerDocuments].map((document) => ({
      id: idOf(document),
      name: document.name,
      email: document.archivedEmail ?? document.email
    }));
    const estimates: EstimateSummaryRecord[] = estimateDocuments.map((document) => {
      const currentRound = currentRoundByEstimateId.get(idOf(document));
      const estimateRounds = roundsByEstimateId.get(idOf(document)) ?? [];
      const project = projectDocuments.find(project => idOf(project) === String(document.projectId));
      const quotationApproval = document.estimation?.workflowVersion === 3
        ? resolveQuotationApprovalFromRounds(document, estimateRounds, {
          clientId: project?.clientId == null ? null : String(project.clientId),
          primaryDesignerId: project?.primaryDesignerId == null ? null : String(project.primaryDesignerId),
          assignedEstimatorId: project?.assignedEstimatorId ?? null
        })
        : null;
      return {
        id: idOf(document),
        leadId: String(document.leadId),
        ownerId: document.ownerId,
        projectId: document.projectId == null ? null : String(document.projectId),
        version: Number(document.version),
        status: String(document.status),
        ...(document.estimation ? { estimation: document.estimation } : {}),
        ...(quotationApproval ? { quotationApproval } : {}),
        propertyType: String(document.propertyType ?? ""),
        bedroomCount: document.bedroomCount == null ? null : Number(document.bedroomCount),
        rooms: document.rooms ?? [],
        scopes: document.scopes ?? [],
        selectedMainBasketIds: document.selectedMainBasketIds ?? [],
        selectedMainBasketClassifications: document.selectedMainBasketClassifications ?? [],
        lineItems: document.lineItems ?? [],
        ...(document.pmcPaymentSummary === undefined ? {} : { pmcPaymentSummary: document.pmcPaymentSummary }),
        subtotal: Number(document.subtotal),
        gst: Number(document.gst),
        total: Number(document.total),
        ...(document.subtotalPaise == null ? {} : { subtotalPaise: document.subtotalPaise }),
        ...(document.gstPaise == null ? {} : { gstPaise: document.gstPaise }),
        ...(document.totalPaise == null ? {} : { totalPaise: document.totalPaise }),
        ...(document.roundOffPaise === undefined ? {} : { roundOffPaise: document.roundOffPaise }),
        clientDecisionAt: nullableIso(document.clientDecisionAt),
        clientDecisionSource: currentRound?.clientDecisionSource ?? null,
        approvedBaseline: approvedAdminEstimateBaseline(
          document,
          estimateRounds
        ),
        clientReview: currentRound?.clientReview ?? null,
        assignedAdminId: currentRound?.assignedAdminId ?? null,
        designPlanStatus: document.designPlanStatus == null
          ? null
          : String(document.designPlanStatus),
        designPlanVersion: Number(document.designPlanVersion ?? 0),
        designPlanDesignerId: document.designPlanDesignerId == null
          ? null
          : String(document.designPlanDesignerId),
        createdAt: requiredEstimateTimelineIso(document.createdAt),
        updatedAt: requiredEstimateTimelineIso(document.updatedAt)
      };
    });
    const leads = [...leadDocuments, ...lineageLeadDocuments].map(mapLead);
    const initialApprovalRounds: WorkflowEstimateApproval[] = approvalRoundDocuments.map(round => ({
      id: idOf(round), estimateId: String(round.estimateId),
      projectId: round.projectId == null ? null : String(round.projectId),
      phase: round.phase, estimateVersion: Number(round.estimateVersion),
      workflowVersion: round.workflowVersion,
      requirementsVersion: round.requirementsVersion,
      pricedRevision: round.pricedRevision,
      designScopeRevision: round.designScopeRevision,
      sourceDigest: round.sourceDigest,
      submittedById: round.submittedById,
      salesRevisionRequest: round.salesRevisionRequest,
      salesApproval: round.salesApproval,
      proofValid: round.proofValid,
      estimateSnapshot: round.estimateSnapshot,
      status: String(round.status), decision: round.decision ?? null,
      decidedById: round.decidedById == null ? null : String(round.decidedById),
      decidedAt: nullableIso(round.decidedAt), decisionSource: round.decisionSource ?? null,
      lineItems: round.estimateSnapshot?.lineItems ?? []
    }));
    return projectDocuments.map((document) =>
      adminProjectSummary(mapProject(document), projectUsers, leads, estimates, actor, initialApprovalRounds)
    );
  };

  const transitionUserInvitation = async (
    id: string,
    expectedVersion: number,
    extraFilter: PlainDocument,
    set: PlainDocument
  ): Promise<UserInvitationRecord> =>
    runAuthorizationWrite(session, "User invitation", async () => {
      const query = UserInvitationModel.findOneAndUpdate(
        {
          _id: id,
          status: "pending",
          __v: expectedVersion - 1,
          ...extraFilter
        },
        { $set: set, $inc: { __v: 1 } },
        { new: true, runValidators: true, timestamps: false }
      ).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUserInvitation(document);

      const existsQuery = UserInvitationModel.exists({ _id: id });
      if (session) existsQuery.session(session);
      if (!(await existsQuery.exec())) {
        throw new RepositoryNotFoundError(`User invitation ${id} was not found.`);
      }
      throw new RepositoryConflictError(
        `User invitation ${id} cannot transition at version ${expectedVersion}.`
      );
    });

  const transitionPasswordReset = async (
    id: string,
    expectedVersion: number,
    extraFilter: PlainDocument,
    set: PlainDocument
  ): Promise<PasswordResetRequestRecord> => {
    const query = PasswordResetRequestModel.findOneAndUpdate(
      {
        _id: id,
        status: "pending",
        version: expectedVersion,
        ...extraFilter
      },
      { $set: set, $inc: { version: 1 } },
      { new: true, runValidators: true, timestamps: false }
    ).select("+tokenHash");
    if (session) query.session(session);
    const document = await query.lean().exec();
    if (document) return mapPasswordReset(document);

    const existsQuery = PasswordResetRequestModel.exists({ _id: id });
    if (session) existsQuery.session(session);
    if (!(await existsQuery.exec())) {
      throw new RepositoryNotFoundError(`Password reset ${id} was not found.`);
    }
    throw new RepositoryConflictError(
      `Password reset ${id} cannot transition at version ${expectedVersion}.`
    );
  };

  const repository: AppRepository = {
    findMaterialSelectionSource: (projectId, lock = false) => mongoMaterialSelectionSource(projectId, session, lock),
    listMaterialSelections: projectId => mongoListMaterialSelections(projectId, session),
    saveMaterialSelection: (state, expectedVersion) => mongoSaveMaterialSelection(state, expectedVersion, session),
    findDesignRequirementsSource: (projectId, lock = false) => mongoDesignRequirementsSource(projectId, session, lock),
    findDesignRequirementsState: (projectId, lock = false) => mongoDesignRequirementsState(projectId, session, lock),
    saveDesignRequirementsState: (projectId, expectedVersion, state) => mongoSaveDesignRequirementsState(projectId, expectedVersion, state, session),
    async findVendorBoundUsers(vendorId) {
      const query = UserModel.find({ vendorId }).limit(2);
      if (session) query.session(session);
      return (await query.lean()).map(mapUser);
    },
    findProcurementVendorInvitationSource: (id, lock) => readProcurementVendorInvitationSource(id, session, lock),
    findVendorWorkInvitationSource: (id, lock) => readVendorWorkInvitationSource(id, session, lock),
    async findVendorInvitationTarget(vendorId) {
      const query = AiEstimatorKnowledgeVendorModel.findById(vendorId).select("_id status");
      if (session) query.session(session);
      const row = await query.lean().exec();
      return row ? { id: String(row._id), status: row.status as "active" | "inactive" | "archived" } : null;
    },
    findProjectStatusEstimateEvidence: projectId => readMongoProjectStatusEstimateEvidence(projectId, session),
    findProjectDesignSignoff: projectId => readDesignSignoff(projectId, session),
    async findDesignerAssignmentEvidence(projectId, lock = false) {
      if (lock) {
        if (!session) throw new Error("Assignment coordination requires a transaction.");
        const result = await ProjectModel.updateOne({ _id: projectId }, { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("The project assignment changed.");
      }
      return readDesignerAssignmentEvidence(projectId, session);
    },
    async findDesignWorkflowSpacePlanningSource(projectId, lock = false) {
      if (lock && !session) throw new Error("Confirming space planning requires a transaction.");
      const context = await repository.findDesignWorkflowRoomContext(projectId);
      const roundQuery = DesignPlanReviewRoundModel.find(context ? { estimateId: context.estimateId } : { projectId }).select("estimateId projectId designPlanVersion designScopeRevision estimateReviewRoundId status decision decisionSource decidedById decidedByRole decidedAt submittedRevisionIds submittedById submittedAt designLayoutSnapshot attachments originalRenderPdfUploadId legacyRenderDecisionSha256");
      if (session) roundQuery.session(session);
      const rounds = await roundQuery.lean();
      if (rounds.some(round => String(round.projectId) !== projectId || String(round.estimateId) !== context?.estimateId)) throw new RepositoryConflictError("The Design plan source is ambiguous or unavailable.");
      if (!context) {
        const orphanQuery = EstimateModel.exists({ projectId, $or: [{ designPlanStatus: { $exists: true, $ne: null } }, { designPlanVersion: { $gt: 0 } }, { designFrozenAt: { $exists: true, $ne: null } }] });
        if (session) orphanQuery.session(session);
        if (await orphanQuery) throw new RepositoryConflictError("The Design plan approved estimate is unavailable.");
        return null;
      }
      const estimateQuery = EstimateModel.findOne({ _id: context.estimateId, projectId, status: "client_approved" }).select("version designLifecycleVersion designPlanVersion designPlanStatus renderPreparationLayoutVersion designPlanDesignerId designPlanApprovedAt designPlanApprovedById designPlanApprovalSource designFrozenAt clientDecisionAt");
      if (session) estimateQuery.session(session);
      const estimate = await estimateQuery.lean();
      if (!estimate) throw new RepositoryConflictError("The Design plan estimate is unavailable.");
      if (lock) {
        // Every mutable Design path also writes the estimate lifecycle. This makes the
        // source check and workflow acknowledgement serialize with edits and approvals.
        const lifecycleVersion = Number(estimate.designLifecycleVersion ?? 0);
        if (!Number.isSafeInteger(lifecycleVersion) || lifecycleVersion < 0 || lifecycleVersion >= Number.MAX_SAFE_INTEGER) throw new RepositoryConflictError("The Design lifecycle version is invalid.");
        const result = await EstimateModel.updateOne({ _id: estimate._id, projectId, status: "client_approved", version: estimate.version, designPlanVersion: estimate.designPlanVersion, designPlanStatus: estimate.designPlanStatus, designLifecycleVersion: lifecycleVersion === 0 ? { $in: [0, null] } : lifecycleVersion }, { $inc: { designLifecycleVersion: 1 } }, { session, timestamps: false });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("The Design plan changed before confirmation.");
      }
      const currentRound = rounds.find(round => round.designPlanVersion === estimate.designPlanVersion);
      let needsRenderEvidence = false;
      if (currentRound && !hasSubmittedFinalRenders(currentRound) && ["ready_for_client", "approved"].includes(estimate.designPlanStatus ?? "")) {
        const typedLayouts = Boolean(currentRound.designLayoutSnapshot || currentRound.attachments?.some((file: { layoutType?: string }) => file.layoutType === "layout_2d" || file.layoutType === "layout_3d"));
        const configuredWorkflow = typedLayouts || estimate.renderPreparationLayoutVersion || await ProjectModel.exists({
          _id: projectId, "designWorkflowStages.0": { $exists: true }
        }).session(session ?? null) || await DesignWorkflowStateModel.exists({ _id: projectId, executionChoice: { $ne: null } }).session(session ?? null);
        if (configuredWorkflow) {
          const signoff = estimate.designPlanStatus === "approved" ? await readDesignSignoff(projectId, session) : null;
          needsRenderEvidence = signoff?.source?.reviewRoundId !== String(currentRound._id) ||
            signoff.source.designPlanVersion !== currentRound.designPlanVersion || (!signoff.procurementAllowed && !signoff.clientSignoff);
        }
      }
      const drawingQuery = EstimateDesignDrawingModel.find({ estimateId: estimate._id, active: true }).select("_id");
      if (session) drawingQuery.session(session);
      const drawings = await drawingQuery.lean();
      const revisionQuery = EstimateDesignRevisionModel.find({ drawingId: { $in: drawings.map(row => row._id) } }).select("drawingId revisionNumber reviewStatus reviewerId reviewedAt");
      // Whole-PDF review supersedes older extracted render feedback. Layout
      // feedback still blocks because the approved layouts are retained.
      const historicalRenderUploadIds = currentRound && (originalRenderPdfAttachment(currentRound) || submittedRenderScope(currentRound).legacySourceId)
        ? await EstimateDesignUploadModel.distinct("_id", { estimateId: estimate._id, layoutType: "renders", renderPdfSha256: { $exists: false } }).session(session ?? null)
        : [];
      const feedbackQuery = EstimatePlanChangeRequestModel.countDocuments({ estimateId: estimate._id, status: "open",
        ...(historicalRenderUploadIds.length ? { uploadId: { $nin: historicalRenderUploadIds } } : {}) });
      const proofQuery = DesignPlanResponseProofModel.find({ reviewRoundId: { $in: rounds.map(round => round._id) } }).select("+storageReference");
      if (session) { revisionQuery.session(session); feedbackQuery.session(session); proofQuery.session(session); }
      const revisions = await revisionQuery.lean();
      const openFeedback = await feedbackQuery;
      const proofs = await proofQuery.lean();
      const iso = (value: unknown): string | null => value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString() : typeof value === "string" ? value : null;
      const data: WorkflowDesignPlanData = {
        estimateId: String(estimate._id), projectId, designPlanDesignerId: estimate.designPlanDesignerId ?? null, designPlanStatus: estimate.designPlanStatus ?? null, designPlanVersion: Number(estimate.designPlanVersion ?? 0), renderPreparationLayoutVersion: estimate.renderPreparationLayoutVersion, commercialApprovedAt: iso(estimate.clientDecisionAt), approvedAt: iso(estimate.designPlanApprovedAt), approvedById: estimate.designPlanApprovedById ?? null, approvalSource: estimate.designPlanApprovalSource ?? null, frozenAt: iso(estimate.designFrozenAt), openFeedback,
        rounds: rounds.map(round => {
          const renderScope = submittedRenderScope(round);
          const documentReview = Boolean(originalRenderPdfAttachment(round) || renderScope.legacySourceId);
          const matchingProofs = proofs.filter(proof => String(proof.reviewRoundId) === String(round._id));
          const proof = matchingProofs.length === 1 ? matchingProofs[0] : undefined;
          return { id: String(round._id), estimateId: String(round.estimateId), projectId: String(round.projectId), designPlanVersion: Number(round.designPlanVersion), designScopeRevision: round.designScopeRevision, estimateReviewRoundId: round.estimateReviewRoundId ?? undefined, status: String(round.status), decision: round.decision ?? null, decisionSource: round.decisionSource ?? null, decidedById: round.decidedById ?? null, decidedByRole: round.decidedByRole ?? null, decidedAt: iso(round.decidedAt), submittedById: round.submittedById ?? null, submittedAt: iso(round.submittedAt),
            ...(hasSubmittedFinalRenders(round) &&
              (round.status !== "approved" || !needsRenderEvidence || originalRenderPdfAttachment(round) || round.legacyRenderDecisionSha256) ? { reviewContent: "renders" as const } :
              round._id === currentRound?._id && needsRenderEvidence ? { reviewContent: "layouts" as const } : {}),
            ...(documentReview ? { originalRenderPdf: true } : {}),
            submittedRevisionIds: documentReview ? renderScope.layoutRevisionIds : Array.isArray(round.submittedRevisionIds) ? round.submittedRevisionIds.map(String) : [],
            ...(proof ? { proof: { estimateId: String(proof.estimateId), reviewRoundId: String(proof.reviewRoundId), uploadedById: String(proof.uploadedById), valid: typeof proof.storageReference === "string" && proof.storageReference.length > 0 && typeof proof.originalFilename === "string" && proof.originalFilename.length > 0 && ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(proof.mimeType) && Number.isSafeInteger(proof.byteSize) && proof.byteSize > 0 && /^[a-f0-9]{64}$/.test(proof.sha256) && Number.isFinite(Date.parse(iso(proof.uploadedAt) ?? "")) } } : {}) };
        }),
        drawings: drawings.map(drawing => ({ id: String(drawing._id), revisions: revisions.filter(revision => String(revision.drawingId) === String(drawing._id)).map(revision => ({ id: String(revision._id), revisionNumber: Number(revision.revisionNumber), reviewStatus: String(revision.reviewStatus), reviewerId: revision.reviewerId ?? null, reviewedAt: iso(revision.reviewedAt) })) }))
      };
      return workflowSpacePlanningSource(data);
    },
    async listActiveWorkflowUoms() {
      const query = AiEstimatorKnowledgeUomModel.find({ status: "active" }).select({ _id: 1, code: 1, name: 1, decimalScale: 1 }).sort({ displayOrder: 1, _id: 1 });
      if (session) query.session(session);
      return (await query.lean()).map(row => ({ id: String(row._id), code: row.code, name: row.name, decimalScale: row.decimalScale }));
    },
    async findWorkflowUomsByIdentity(codeNormalized, nameNormalized) {
      const query = AiEstimatorKnowledgeUomModel.find({ status: { $in: ["active", "inactive"] }, $or: [{ codeNormalized }, { nameNormalized }] }).select({ _id: 1, code: 1, name: 1, decimalScale: 1, status: 1 });
      if (session) query.session(session);
      return (await query.lean()).map(row => ({ id: String(row._id), code: row.code, name: row.name, decimalScale: row.decimalScale, status: row.status as "active" | "inactive" }));
    },
    async createWorkflowUom(input) {
      if (!session) throw new Error("Creating a workflow UOM requires a transaction.");
      const displayOrder = await allocateAiEstimatorKnowledgeDisplayOrder({ scope: createAiEstimatorKnowledgeMasterDisplayOrderScope("uoms"), resourceModel: AiEstimatorKnowledgeUomModel, resourceFilter: {}, session });
      const [row] = await AiEstimatorKnowledgeUomModel.create([{ _id: input.id, code: input.code, name: input.name, decimalScale: input.decimalScale, displayOrder, status: "active", version: 1, dependencyEpoch: 0, createdById: input.actorId, updatedById: input.actorId, createdAt: new Date(input.at), updatedAt: new Date(input.at), archivedAt: null, archivedById: null }], { session });
      if (!row) throw new Error("UOM creation failed.");
      return { id: String(row._id), code: row.code, name: row.name, decimalScale: row.decimalScale };
    },
    async referenceWorkflowUoms(ids) {
      if (!session) throw new Error("Referencing workflow UOMs requires a transaction.");
      const result: FurnitureUomOption[] = [];
      for (const id of [...new Set(ids)].sort()) {
        // Shared write serializes submission with Configuration rename, scale and lifecycle changes.
        // Snapshot measurements do not depend on quantity scale and remain valid after archival.
        const row = await AiEstimatorKnowledgeUomModel.findOneAndUpdate({ _id: id, status: "active" }, { $inc: { dependencyEpoch: 1 } }, { session, returnDocument: "after", runValidators: true, timestamps: false }).lean();
        if (row) result.push({ id: String(row._id), code: row.code, name: row.name, decimalScale: row.decimalScale });
      }
      return result;
    },
    async acceptFurnitureVisitFee(projectId, estimateId, actorId, eventId, at) {
      if (!session) throw new RepositoryConflictError("Furniture fee acceptance requires a transaction.");
      const estimate = await EstimateModel.findOne({ _id: estimateId, projectId, status: "client_approved" }).session(session).lean();
      const lifecycle = estimate?.estimation;
      const reference = lifecycle?.workflowVersion === 3 ? lifecycle.finalApproval ?? lifecycle.preApproval : null;
      if (!estimate || !reference || (await resolveCurrentQuotationApproval(estimate, session)).quotationApprovalState === "source_issue")
        throw new RepositoryConflictError("The approved project estimate is unavailable.");
      if (estimate.clientFurnitureVisitFee) return;
      // A fee acceptance is independent of the working quotation/version and does not supersede a pending review.
      const result = await EstimateModel.updateOne({ _id: estimateId, projectId, version: estimate.version, clientFurnitureVisitFee: null }, {
        $set: { clientFurnitureVisitFee: { feePaise: FURNITURE_VISIT_FEE_PAISE, actorId, eventId, acceptedAt: at, sourceReviewRoundId: reference.reviewRoundId } }
      }, { session, runValidators: true });
      if (result.modifiedCount !== 1) throw new RepositoryConflictError("The project estimate changed. Refresh and try again.");
    },
    async findDesignWorkflowRoomContext(projectId, includeEstimateItems = false, includeZeroValueItems = false) {
      const bucketQuery = ProjectFinanceBucketModel.findOne({ projectId }).select({ estimateId: 1, estimateVersion: 1, estimateReviewRoundId: 1 });
      if (session) bucketQuery.session(session);
      const bucket = await bucketQuery.lean();
      const query = EstimateModel.find({ projectId, status: "client_approved", ...(bucket ? { _id: bucket.estimateId } : {}) }).limit(2)
        .select({ projectId: 1, leadId: 1, rooms: 1, version: 1, estimation: 1, ...(includeEstimateItems ? { lineItems: 1 } : {}) })
        .select("+designerDraftContext");
      if (session) query.session(session);
      const estimates = await query.lean();
      if (estimates.length > 1 || bucket && estimates.length !== 1) throw new RepositoryConflictError("The project's approved estimate source is ambiguous or unavailable.");
      const workingEstimate = estimates[0];
      if (!workingEstimate) return null;
      const estimate = hasUnreleasedDesignerDraft(workingEstimate)
        ? await readSharedEstimateWithoutDesignerDraft(workingEstimate, session).catch((error: unknown) => {
          if (!(error instanceof ApiError) || error.code !== "DESIGNER_DRAFT_RECOVERY_REQUIRED") throw error;
          throw new RepositoryConflictError("The project's approved estimate source is unavailable.");
        })
        : workingEstimate;
      if ([2, 3].includes(estimate.estimation?.workflowVersion ?? 0)) {
        const revision = Number(estimate.estimation.designScopeRevision);
        return { estimateId: String(estimate._id), estimateVersion: revision,
          rooms: includeEstimateItems ? workflowEstimateRooms(String(estimate._id), revision, estimate.rooms ?? [], estimate.lineItems ?? [], { includeZeroValueItems, includeUnpricedItems: true })
            : (estimate.rooms ?? []).map((room: PlainDocument) => ({ id: String(room.id), name: String(room.label), ...workflowEstimateRoomDimensions(room), estimateItems: [] })) };
      }
      const currentVersion = Number(estimate.version);
      const approvedVersion = currentVersion > 1 ? currentVersion - 1 : 1;
      if (!Number.isSafeInteger(currentVersion) || currentVersion < 1 || bucket && Number(bucket.estimateVersion) !== approvedVersion) throw new RepositoryConflictError("The approved estimate version does not match its finance source.");
      if (!includeEstimateItems) {
        if (bucket?.estimateReviewRoundId) {
          const roundQuery = EstimateClientReviewRoundModel.exists({ _id: bucket.estimateReviewRoundId, estimateId: estimate._id, estimateVersion: approvedVersion, status: "approved", $or: [{ projectId }, { projectId: null }] });
          if (session) roundQuery.session(session);
          if (!(await roundQuery)) throw new RepositoryConflictError("The approved estimate snapshot does not match its finance source.");
        }
        return { estimateId: String(estimate._id), estimateVersion: approvedVersion, rooms: (Array.isArray(estimate.rooms) ? estimate.rooms : []).flatMap((room: PlainDocument) => typeof room?.id === "string" && typeof room.label === "string" ? [{ id: room.id, name: room.label, ...workflowEstimateRoomDimensions(room), estimateItems: [] }] : []) };
      }
      const roundQuery = EstimateClientReviewRoundModel.find({ estimateId: estimate._id, status: "approved" });
      if (session) roundQuery.session(session);
      const rounds = await roundQuery.lean();
      try {
        const lines = workflowApprovedLines({ projectId, estimateId: String(estimate._id), estimateVersion: approvedVersion, reviewRoundId: bucket?.estimateReviewRoundId ?? null,
          rounds: rounds.map((round): WorkflowEstimateApproval => ({ id: String(round._id), estimateId: String(round.estimateId), projectId: round.projectId ?? null, estimateVersion: round.estimateVersion, status: round.status, decision: round.decision ?? null, decidedById: round.decidedById ?? null, decidedAt: round.decidedAt ? new Date(round.decidedAt).toISOString() : null, decisionSource: round.decisionSource ?? null, lineItems: round.estimateSnapshot.lineItems })), legacyLines: estimate.lineItems ?? [] });
        return { estimateId: String(estimate._id), estimateVersion: approvedVersion, rooms: workflowEstimateRooms(String(estimate._id), approvedVersion, Array.isArray(estimate.rooms) ? estimate.rooms : [], lines, { includeZeroValueItems }) };
      } catch (error) {
        if (error instanceof WorkflowEstimateSourceError) throw new RepositoryConflictError(error.message);
        throw error;
      }
    },
    async findDesignWorkflowRoomOptions(projectId) {
      return (await repository.findDesignWorkflowRoomContext(projectId, true))?.rooms ?? [];
    },
    async pageSalesDesignHandoffs(ownerId, pagination) {
      // Scope joins precede the facet so totals and pages share the detail endpoint's ownership rules.
      const pipeline: PipelineStage[] = [
        { $match: { ownerId } },
        { $lookup: { from: LeadModel.collection.name, localField: "leadId", foreignField: "_id", as: "lead" } },
        { $unwind: "$lead" },
        { $set: { resolvedProjectId: { $ifNull: ["$projectId", "$lead.projectId"] } } },
        { $match: { "lead.ownerId": ownerId, $expr: { $or: [
          { $in: [{ $ifNull: ["$lead.projectId", null] }, [null, ""]] },
          { $eq: ["$lead.projectId", "$resolvedProjectId"] }
        ] } } },
        { $lookup: { from: ProjectModel.collection.name, localField: "resolvedProjectId", foreignField: "_id", as: "project" } },
        { $unwind: { path: "$project", preserveNullAndEmptyArrays: true } },
        { $match: { $or: [{ "project.assignedEstimatorId": ownerId }, { "project.assignedEstimatorId": null }, { "project.assignedEstimatorId": "" }] } },
        { $sort: { _id: 1 } },
        { $facet: {
          total: [{ $count: "count" }],
          items: [
            { $skip: pagination.offset }, { $limit: pagination.limit },
            { $lookup: { from: DesignWorkflowStateModel.collection.name, localField: "project._id", foreignField: "_id", as: "workflow" } },
            { $project: { _id: 0, estimateId: "$_id", leadId: 1, projectId: { $ifNull: ["$project._id", null] },
              projectName: { $ifNull: ["$project.name", "$lead.projectName"] }, clientName: { $ifNull: ["$project.clientName", "$lead.clientName"] },
              handoff: { $cond: [{ $ifNull: ["$salesDesignHandoff", false] }, {
                version: "$salesDesignHandoff.version", answers: { $literal: {} },
                salesAcknowledgement: "$salesDesignHandoff.salesAcknowledgement", designerAcknowledgement: "$salesDesignHandoff.designerAcknowledgement"
              }, null] }, completed: { $arrayElemAt: ["$workflow.stages.internal_kickoff.completedAt", 0] }
            } }
          ]
        } }
      ];
      const query = EstimateModel.aggregate(pipeline);
      if (session) query.session(session);
      const [page] = await query;
      return { total: page?.total[0]?.count ?? 0, items: (page?.items ?? []).map(({ handoff, completed, ...row }: {
        handoff: SalesDesignHandoff | null; completed?: string; estimateId: string; leadId: string; projectId: string | null; projectName: string; clientName: string;
      }) => ({ ...row, ...handoffTaskState(handoff, Boolean(completed)) })) };
    },
    async findHandoffEstimate(scope) {
      let projectId = "projectId" in scope ? scope.projectId : null;
      if (projectId) {
        const query = LeadModel.find({ projectId }).select({ _id: 1 });
        if (session) query.session(session);
        const leads = await query.lean();
        const estimates = EstimateModel.find({ $or: [{ projectId }, { projectId: null, leadId: { $in: leads.map(lead => lead._id) } }] })
          .select("_id leadId projectId ownerId createdAt +salesDesignHandoff").limit(2);
        if (session) estimates.session(session);
        const rows = await estimates.lean();
        if (rows.length !== 1) return null;
        const row = rows[0]!;
        return { id: String(row._id), leadId: row.leadId, projectId, ownerId: row.ownerId, createdAt: row.createdAt?.toISOString() ?? null, handoff: row.salesDesignHandoff ?? null };
      }
      const query = EstimateModel.findById("estimateId" in scope ? scope.estimateId : null)
        .select("_id leadId projectId ownerId createdAt +salesDesignHandoff");
      if (session) query.session(session);
      const row = await query.lean();
      if (!row) return null;
      projectId = row.projectId ?? null;
      if (!projectId) {
        const lead = LeadModel.findById(row.leadId).select("projectId");
        if (session) lead.session(session);
        projectId = (await lead.lean())?.projectId ?? null;
      }
      return { id: String(row._id), leadId: row.leadId, projectId, ownerId: row.ownerId, createdAt: row.createdAt?.toISOString() ?? null, handoff: row.salesDesignHandoff ?? null };
    },
    async saveSalesDesignHandoff(estimate, handoff) {
      const versionFilter = estimate.handoff ? { "salesDesignHandoff.version": estimate.handoff.version } : { salesDesignHandoff: { $exists: false } };
      const update = EstimateModel.updateOne({ _id: estimate.id, ownerId: estimate.ownerId, ...versionFilter }, { $set: { salesDesignHandoff: handoff } }, { timestamps: false });
      if (session) update.session(session);
      if (!(await update).matchedCount) throw new RepositoryConflictError("The handoff changed. Refresh and try again.");
    },
    async findDesignWorkflowState(projectId) {
      const query = DesignWorkflowStateModel.findById(projectId).select("+history");
      if (session) query.session(session);
      const row = await query.lean();
      if (!row) return null;
      const { _id, ...state } = row;
      return state as unknown as DesignWorkflowState;
    },
    async findDesignTimezoneAt(projectId, at) { return designTimezoneAt(projectId, at, session); },
    async findProjectEstimationContext(projectId, lock = false) {
      if (lock && !session) throw new Error("Estimation coordination requires a transaction.");
      const projectQuery = ProjectModel.findById(projectId).select({ estimationWorkflowVersion: 1 });
      if (session) projectQuery.session(session);
      const project = await projectQuery.lean();
      if (![2, 3].includes(project?.estimationWorkflowVersion ?? 0)) return null;
      // The effective-approval resolver validates the saved commercial content
      // against the immutable published snapshot. It must receive the complete
      // estimate rather than a lifecycle-only projection.
      const query = EstimateModel.find({ projectId }).limit(2);
      if (session) query.session(session);
      const estimates = await query.lean();
      if (estimates.length > 1) throw new RepositoryConflictError("The project estimate source is ambiguous.");
      const estimate = estimates[0];
      if (!estimate) return null;
      const lifecycle = estimate.estimation;
      if (!lifecycle || lifecycle.workflowVersion !== project?.estimationWorkflowVersion) throw new RepositoryConflictError("The project estimate lifecycle is unavailable.");
      if (lifecycle.preApproval) {
        const approvalQuery = EstimateClientReviewRoundModel.exists({ _id: lifecycle.preApproval.reviewRoundId,
          estimateId: estimate._id, projectId, estimateVersion: lifecycle.preApproval.estimateVersion, status: "approved", decision: "approve",
          ...(lifecycle.workflowVersion === 3 ? { phase: "pre", decidedAt: new Date(lifecycle.preApproval.approvedAt) } : {}) });
        if (session) approvalQuery.session(session);
        if (!await approvalQuery) throw new RepositoryConflictError("The project pre-approval source is unavailable.");
      }
      if (lifecycle.workflowVersion === 3 && lifecycle.finalApproval) {
        const final = lifecycle.finalApproval;
        const finalQuery = EstimateClientReviewRoundModel.exists({ _id: final.reviewRoundId, estimateId: estimate._id, projectId,
          estimateVersion: final.estimateVersion, phase: "post", status: "approved", decision: "approve",
          requirementsVersion: final.requirementsVersion, designScopeRevision: final.designScopeRevision,
          decidedAt: new Date(final.approvedAt) });
        if (session) finalQuery.session(session);
        if (!await finalQuery) throw new RepositoryConflictError("The approved quotation source is unavailable.");
      }
      if (lifecycle.workflowVersion === 3 && lifecycle.designApproval) {
        const design = lifecycle.designApproval;
        const designQuery = DesignPlanReviewRoundModel.exists({ _id: design.reviewRoundId, estimateId: estimate._id, projectId,
          designPlanVersion: design.designPlanVersion, designScopeRevision: design.designScopeRevision,
          status: "approved", decision: "approve", decidedAt: new Date(design.approvedAt) });
        if (session) designQuery.session(session);
        if (!await designQuery) throw new RepositoryConflictError("The approved design source is unavailable.");
      }
      if (lock) {
        const result = await ProjectModel.updateOne({ _id: projectId, estimationWorkflowVersion: project!.estimationWorkflowVersion }, { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("The project estimate lifecycle changed.");
      }
      const quotationApproval = lifecycle.workflowVersion === 3 ? await resolveCurrentQuotationApproval(estimate, session) : null;
      const reference = lifecycle.workflowVersion === 3 ? lifecycle.finalApproval ?? lifecycle.preApproval : null;
      const historicalFeeQuery = !estimate.clientFurnitureVisitFee && estimate.furnitureVisitFeePricedRevision != null && reference && quotationApproval?.quotationApprovalState !== "source_issue"
        ? EstimateClientReviewRoundModel.exists({ _id: reference.reviewRoundId, estimateId: estimate._id,
          projectId, status: "approved", "estimateSnapshot.lineItems": { $elemMatch: {
            id: FURNITURE_VISIT_FEE_LINE_ID, catalogueId: FURNITURE_VISIT_FEE_LINE_ID, included: true, quantity: 1,
            amount: FURNITURE_VISIT_FEE_PAISE / 100
          } } }) : null;
      if (session) historicalFeeQuery?.session(session);
      const furnitureVisitFeeAccepted = Boolean(estimate.clientFurnitureVisitFee || historicalFeeQuery && await historicalFeeQuery);
      const derivedDesignStartedAt = lifecycle.workflowVersion === 3 && quotationApproval?.currentQuotationApproval && estimate.designPlanAssignedAt
        ? new Date(Math.max(Date.parse(quotationApproval.currentQuotationApproval.approvedAt), new Date(estimate.designPlanAssignedAt).getTime())).toISOString()
        : null;
      return { estimateId: String(estimate._id), workflowVersion: lifecycle.workflowVersion, preApprovedAt: lifecycle.preApproval?.approvedAt ?? null,
        preApproval: lifecycle.preApproval ?? null,
        quotationApprovedAt: lifecycle.workflowVersion === 3 ? quotationApproval?.currentQuotationApproval?.approvedAt ?? null : null,
        designStartedAt: lifecycle.workflowVersion === 3 ? lifecycle.designStartedAt ?? derivedDesignStartedAt : null,
        quotationLocked: lifecycle.workflowVersion === 3 ? quotationApproval?.currentQuotationApproved === true : !!lifecycle.editClosedAt,
        ...(lifecycle.workflowVersion === 3 && estimate.furnitureVisitFeePricedRevision === lifecycle.pricedRevision &&
          quotationApproval?.requiresClientReapproval && quotationApproval.quotationApprovalState !== "source_issue"
          ? { furnitureVisitFeeRevision: true } : {}),
        ...(furnitureVisitFeeAccepted ? { furnitureVisitFeeAccepted } : {}),
        ...(quotationApproval ?? {}), designApproval: lifecycle.workflowVersion === 3 ? lifecycle.designApproval ?? null : null,
        designScopeRevision: lifecycle.designScopeRevision, approvedDesignScopeRevision: lifecycle.approvedDesignScopeRevision,
        finalApproval: lifecycle.finalApproval };
    },
    async activateCollaborativeExecution(projectId, actorId, occurredAt) {
      if (!session) throw new Error("Activating execution requires a transaction.");
      const context = await repository.findProjectEstimationContext(projectId, true);
      const designPlanVersion = context?.workflowVersion === 3 ? context.designApproval?.designPlanVersion : context?.finalApproval?.designPlanVersion;
      const approval = context?.workflowVersion === 3 ? context.currentQuotationApproval : context?.finalApproval;
      if (!approval || !designPlanVersion) throw new RepositoryConflictError("Quotation and design approval are required for execution.");
      await activateCollaborativeProjectWorkflow(projectId, actorId, new Date(occurredAt), session);
    },
    async saveDesignWorkflowState(projectId, expectedVersion, state, options) {
      const current = await repository.findDesignWorkflowState(projectId);
      if ((current?.version ?? 0) !== expectedVersion || state.projectId !== projectId) throw new RepositoryConflictError("Design workflow changed.");
      const choiceIssue = executionChoicePreservationIssue(current, state);
      if (choiceIssue) throw new RepositoryConflictError(choiceIssue);
      const { furnitureVisitFeeRevision: _transientFeeRevision, furnitureVisitFeeAccepted: _transientFeeAcceptance, ...workflow } = state;
      const saved = { ...workflow, projectId, version: expectedVersion + 1 };
      if (options?.purpose === "execution_choice") {
        if (!session) throw new Error("Saving an execution choice requires a transaction.");
        // A first choice changes required layouts and must serialize with signoff and Procurement writes.
        const fenced = await ProjectModel.updateOne({ _id: projectId },
          { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
        if (fenced.matchedCount !== 1) throw new RepositoryConflictError("The project Design source changed.");
      }
      if (expectedVersion === 0) {
        try { await DesignWorkflowStateModel.create([{ _id: projectId, ...saved }], { session }); }
        catch (error) { if (isMongoDuplicateKeyError(error)) throw new RepositoryConflictError("Design workflow changed."); throw error; }
      } else {
        const result = await DesignWorkflowStateModel.updateOne({ _id: projectId, version: expectedVersion }, { $set: saved }, { session, runValidators: true });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("Design workflow changed.");
      }
      if (session && options?.purpose !== "execution_choice") {
        const project = await ProjectModel.findOne({ _id: projectId, estimationWorkflowVersion: 3 }).session(session).lean();
        if (project) {
          const estimates = await EstimateModel.find({ projectId, "estimation.workflowVersion": 3 }).limit(2).session(session).lean();
          if (estimates.length !== 1) throw new RepositoryConflictError("The project quotation source is ambiguous.");
          const estimate = estimates[0]!;
          const approval = await resolveCurrentQuotationApproval(estimate, session);
          if (approval.currentQuotationApproved) {
            const eventAt = state.history.at(-1)?.at;
            const occurredAt = eventAt && Number.isFinite(Date.parse(eventAt)) ? new Date(eventAt) : new Date();
            await ensureQuotationDesignTask(estimate, occurredAt, session, approval);
          }
        }
      }
      return saved;
    },
    async listDesignWorkflowPaymentProjects() {
      const confirmed = await DesignWorkflowStateModel.find({ initialPaymentAt: { $ne: null } }).select({ projectId: 1, initialPaymentReviewRoundId: 1 }).lean();
      return (await ProjectModel.find({ "designWorkflowStages.0": { $exists: true }, $or: [
        { estimationWorkflowVersion: { $nin: [2, 3] }, _id: { $nin: confirmed.map(row => row.projectId) } },
        { estimationWorkflowVersion: { $in: [2, 3] }, _id: { $nin: confirmed.filter(row => row.initialPaymentReviewRoundId).map(row => row.projectId) } }
      ] }).sort({ createdAt: -1, _id: 1 }).lean()).map(mapProject);
    },
    async runInTransaction(operation) {
      if (session) return operation(repository);
      for (
        let attempt = 0;
        attempt < MAX_DUPLICATE_KEY_TRANSACTION_ATTEMPTS;
        attempt += 1
      ) {
        const transactionSession = await mongoose.startSession();
        let result: unknown;
        let completed = false;
        try {
          await transactionSession.withTransaction(async () => {
            result = await operation(createMongoRepository(transactionSession));
            completed = true;
          });
          if (!completed) {
            throw new Error("MongoDB transaction did not complete.");
          }
          return result as Awaited<ReturnType<typeof operation>>;
        } catch (error) {
          if (!isMongoDuplicateKeyError(error)) {
            throw error;
          }
          if (attempt === MAX_DUPLICATE_KEY_TRANSACTION_ATTEMPTS - 1) {
            throw new RepositoryConflictError(
              "MongoDB transaction conflicted with a concurrent write."
            );
          }
        } finally {
          await transactionSession.endSession();
        }
      }
      throw new Error("MongoDB transaction retry limit was exhausted.");
    },

    async findProjectClientInvitation(projectId) {
      const row = await ProjectClientInvitationModel.findOne({ projectId }).select("+tokenHash").session(session ?? null).lean();
      return row ? mapProjectClientInvitation(row) : null;
    },
    async findProjectClientInvitationByTokenHash(tokenHash) {
      const row = await ProjectClientInvitationModel.findOne({ tokenHash, status: "pending" }).select("+tokenHash").session(session ?? null).lean();
      return row ? mapProjectClientInvitation(row) : null;
    },
    async findLatestProjectClientInvitationIssuedAt(emailNormalized) {
      const row = await ProjectClientInvitationModel.findOne({ emailNormalized }).sort({ issuedAt: -1 }).session(session ?? null).lean();
      return row?.issuedAt ?? null;
    },
    async saveProjectClientInvitation(record, expectedVersion) {
      if (!session) throw new Error("Project invitation writes require a transaction.");
      if (record.version !== expectedVersion + 1) throw new RepositoryConflictError("Project invitation changed.");
      const { id, ...fields } = record;
      if (expectedVersion === 0) {
        await ProjectClientInvitationModel.create([{ _id: id, ...fields }], { session });
      } else {
        const result = await ProjectClientInvitationModel.updateOne({ _id: id, projectId: record.projectId, emailNormalized: record.emailNormalized, invitedById: record.invitedById, version: expectedVersion }, { $set: fields }, { session, runValidators: true });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("Project invitation changed.");
      }
      return record;
    },
    async linkProjectClient(projectId, emailNormalized, clientId, updatedAt) {
      if (!session) throw new Error("Project client linking requires a transaction.");
      const user = await UserModel.exists({ _id: clientId, active: true, role: "client", emailNormalized }).session(session);
      if (!user) throw new RepositoryConflictError("Project invitation is no longer available.");
      const result = await ProjectModel.updateOne({ _id: projectId, clientId: null, clientEmailNormalized: emailNormalized, estimationWorkflowVersion: { $in: [2, 3] } }, { $set: { clientId, updatedAt: new Date(updatedAt) } }, { session, runValidators: true });
      if (result.matchedCount !== 1) throw new RepositoryConflictError("Project invitation is no longer available.");
      const { recordLinkedPortalAccess } = await import("../services/estimate-evidence.js");
      await recordLinkedPortalAccess(projectId, clientId, new Date(updatedAt), session);
    },
    async findWorkflowTimelineConfiguration() {
      const row = await WorkflowTimelineConfigurationModel.findById(WORKFLOW_TIMELINES_ID).session(session ?? null).lean();
      return row ? {
        version: Number(row.version),
        bases: row.bases.map((base: WorkflowTimelineConfigurationRecord["bases"][number]) => ({ bandId: base.bandId, designWorkdays: base.designWorkdays, executionWorkdays: base.executionWorkdays })),
        createdAt: new Date(row.createdAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString(), updatedById: String(row.updatedById)
      } : null;
    },
    async saveWorkflowTimelineConfiguration(record, expectedVersion) {
      if (!session?.inTransaction()) throw new Error("Workflow timeline writes require a transaction.");
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || !Number.isSafeInteger(record.version) || record.version !== expectedVersion + 1) {
        throw new RepositoryConflictError("Workflow timeline configuration changed.");
      }
      if (expectedVersion === 0) {
        await WorkflowTimelineConfigurationModel.create([{ _id: WORKFLOW_TIMELINES_ID, ...record }], { session });
      } else {
        const result = await WorkflowTimelineConfigurationModel.updateOne({ _id: WORKFLOW_TIMELINES_ID, version: expectedVersion }, { $set: record }, { session, runValidators: true });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("Workflow timeline configuration changed.");
      }
      return structuredClone(record);
    },
    async findProjectInitiationDefaults() {
      const row = await ProjectInitiationDefaultsModel.findById(PROJECT_INITIATION_DEFAULTS_ID).session(session ?? null).lean();
      return row ? { projectManagerId: String(row.projectManagerId), version: Number(row.version), updatedById: String(row.updatedById), updatedAt: new Date(row.updatedAt).toISOString() } : null;
    },
    async saveProjectInitiationDefaults(record, expectedVersion) {
      if (!session?.inTransaction()) throw new Error("Project defaults writes require a transaction.");
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || !Number.isSafeInteger(record.version) || record.version !== expectedVersion + 1) {
        throw new RepositoryConflictError("Project defaults changed.");
      }
      if (expectedVersion === 0) {
        await ProjectInitiationDefaultsModel.create([{ _id: PROJECT_INITIATION_DEFAULTS_ID, ...record }], { session });
      } else {
        const result = await ProjectInitiationDefaultsModel.updateOne({ _id: PROJECT_INITIATION_DEFAULTS_ID, version: expectedVersion }, { $set: record }, { session, runValidators: true });
        if (result.matchedCount !== 1) throw new RepositoryConflictError("Project defaults changed.");
      }
      return { ...record };
    },
    async findProjectInitiationReceipt(id) {
      const row = await ProjectInitiationReceiptModel.findById(id).session(session ?? null).lean();
      return row ? { id: String(row._id), actorId: row.actorId, fingerprint: row.fingerprint, projectId: row.projectId } : null;
    },
    async createProjectInitiationReceipt(receipt) {
      if (!session) throw new Error("Project initiation receipts require a transaction.");
      const { id, ...fields } = receipt;
      await ProjectInitiationReceiptModel.create([{ _id: id, ...fields }], { session });
    },

    async coordinateClientEmail(emailNormalized) {
      const query = EmailCoordinationModel.updateOne(
        { _id: normalizeEmail(emailNormalized) },
        { $inc: { revision: 1 } },
        { upsert: true }
      );
      if (session) query.session(session);
      await query.exec();
    },

    async findPasswordResetById(id) {
      const query = PasswordResetRequestModel.findById(id).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapPasswordReset(document) : null;
    },

    async findPendingPasswordResetByUserId(userId) {
      const query = PasswordResetRequestModel.findOne({
        userId,
        status: "pending"
      }).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapPasswordReset(document) : null;
    },

    async findPendingPasswordResetByTokenHash(tokenHash) {
      const query = PasswordResetRequestModel.findOne({
        tokenHash,
        status: "pending"
      }).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapPasswordReset(document) : null;
    },

    async findLatestPasswordResetIssuedAt(userId) {
      const query = PasswordResetRequestModel.findOne({ userId })
        .sort({ issuedAt: -1, _id: -1 })
        .select({ issuedAt: 1, _id: 0 });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? iso(document.issuedAt) : null;
    },

    async countPasswordResetsIssuedSince(userId, since) {
      const query = PasswordResetRequestModel.countDocuments({
        userId,
        issuedAt: { $gt: date(since) }
      });
      if (session) query.session(session);
      return query.exec();
    },

    async createPasswordReset(input) {
      const document = await createMongoDocument("Password reset", () =>
        createDocument(
          PasswordResetRequestModel,
          passwordResetForMongo(input),
          session
        )
      );
      return mapPasswordReset(document.toObject());
    },

    async supersedePasswordReset(id, expectedVersion, change) {
      return transitionPasswordReset(id, expectedVersion, {}, {
        tokenHash: null,
        status: "superseded",
        supersededByResetId: change.supersededByResetId,
        supersededAt: date(change.supersededAt),
        updatedAt: date(change.updatedAt)
      });
    },

    async completePasswordReset(
      id,
      expectedVersion,
      expectedGeneration,
      expectedTokenHash,
      change
    ) {
      return transitionPasswordReset(
        id,
        expectedVersion,
        {
          tokenGeneration: expectedGeneration,
          tokenHash: expectedTokenHash
        },
        {
          tokenHash: null,
          status: "completed",
          completedAt: date(change.completedAt),
          updatedAt: date(change.updatedAt)
        }
      );
    },

    async updatePasswordResetDelivery(id, tokenGeneration, change) {
      const query = PasswordResetRequestModel.findOneAndUpdate(
        {
          _id: id,
          status: "pending",
          tokenGeneration,
          deliveryStatus: "queued"
        },
        {
          $set: {
            deliveryStatus: change.status,
            deliveryAttemptedAt: date(change.attemptedAt),
            sentAt: change.status === "sent" ? date(change.sentAt) : null,
            deliveryFailureCode:
              change.status === "failed" ? change.failureCode : null,
            updatedAt: date(change.updatedAt)
          },
          $inc: { version: 1 }
        },
        { new: true, runValidators: true, timestamps: false }
      ).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapPasswordReset(document) : null;
    },

    async findUserInvitationById(id) {
      const query = UserInvitationModel.findById(id).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUserInvitation(document) : null;
    },

    async findPendingUserInvitationByEmail(emailNormalized) {
      const query = UserInvitationModel.findOne({
        emailNormalized: normalizeInvitationEmail(emailNormalized),
        status: "pending"
      }).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUserInvitation(document) : null;
    },

    async findLatestUserInvitationIssuedAtByEmail(emailNormalized) {
      const query = UserInvitationModel.findOne({
        emailNormalized: normalizeInvitationEmail(emailNormalized)
      })
        .sort({ issuedAt: -1, _id: -1 })
        .select({ issuedAt: 1, _id: 0 });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? iso(document.issuedAt) : null;
    },

    async findPendingUserInvitationByTokenHash(tokenHash) {
      const query = UserInvitationModel.findOne({
        tokenHash,
        status: "pending"
      }).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUserInvitation(document) : null;
    },

    async pageUserInvitations(filters, pagination, now) {
      return pageUserInvitations(filters, pagination, now, session);
    },

    async hasUnclaimedClientProjectByEmail(emailNormalized) {
      const query = ProjectModel.exists({
        clientId: null,
        clientEmailNormalized: normalizeInvitationEmail(emailNormalized)
      });
      if (session) query.session(session);
      return Boolean(await query.exec());
    },

    async createUserInvitation(input) {
      if (input.role === "super_admin") {
        if (!session) return repository.runInTransaction(tx => tx.createUserInvitation(input));
        await repository.coordinateAuthorizationMutation();
        availableSuperAdminSeat(await repository.readSuperAdminSeatLedger(input.issuedAt));
      }
      return runAuthorizationWrite(session, "User invitation", async () => {
        const emailNormalized = normalizeInvitationEmail(input.email);
        const pendingQuery = UserInvitationModel.findOne({
          emailNormalized,
          status: "pending"
        }).select({ _id: 1 });
        if (session) pendingQuery.session(session);
        if (await pendingQuery.lean().exec()) {
          throw new RepositoryConflictError(
            "Pending user invitation already exists for this email."
          );
        }
        const document = await createDocument(
          UserInvitationModel,
          userInvitationForMongo(input),
          session
        );
        return mapUserInvitation(document.toObject());
      });
    },

    async supersedeUserInvitation(id, expectedVersion, change) {
      return transitionUserInvitation(id, expectedVersion, {}, {
        tokenHash: null,
        status: "superseded",
        supersededByInvitationId: change.supersededByInvitationId,
        supersededAt: date(change.supersededAt),
        updatedAt: date(change.updatedAt)
      });
    },

    async resendUserInvitation(id, expectedVersion, change) {
      const current = await UserInvitationModel.findById(id).select("role").session(session ?? null).lean();
      if (current?.role === "super_admin") {
        if (!session) return repository.runInTransaction(tx => tx.resendUserInvitation(id, expectedVersion, change));
        await repository.coordinateAuthorizationMutation();
        availableSuperAdminSeat(await repository.readSuperAdminSeatLedger(change.issuedAt, id));
      }
      if (
        !Number.isSafeInteger(change.tokenGeneration) ||
        change.tokenGeneration < 2
      ) {
        throw new RepositoryConflictError(
          `User invitation ${id} has an invalid resend generation.`
        );
      }
      return transitionUserInvitation(
        id,
        expectedVersion,
        { tokenGeneration: change.tokenGeneration - 1 },
        {
          tokenHash: change.tokenHash,
          tokenGeneration: change.tokenGeneration,
          generationReceipt: change.generationReceipt ?? null,
          issuedAt: date(change.issuedAt),
          expiresAt: date(change.expiresAt),
          tokenIssuedById: change.tokenIssuedById,
          tokenIssuerVersion: change.tokenIssuerVersion,
          deliveryStatus: "queued",
          deliveryAttemptedAt: null,
          sentAt: null,
          deliveryFailureCode: null,
          updatedAt: date(change.updatedAt)
        }
      );
    },

    async revokeUserInvitation(id, expectedVersion, change) {
      return transitionUserInvitation(id, expectedVersion, {}, {
        tokenHash: null,
        status: "revoked",
        revokedById: change.revokedById,
        revokedAt: date(change.revokedAt),
        updatedAt: date(change.updatedAt)
      });
    },

    async acceptUserInvitation(
      id,
      expectedVersion,
      expectedGeneration,
      expectedTokenHash,
      change
    ) {
      return transitionUserInvitation(
        id,
        expectedVersion,
        {
          tokenGeneration: expectedGeneration,
          tokenHash: expectedTokenHash
        },
        {
          tokenHash: null,
          status: "accepted",
          acceptedUserId: change.acceptedUserId,
          acceptedAt: date(change.acceptedAt),
          updatedAt: date(change.updatedAt)
        }
      );
    },

    async updateUserInvitationDelivery(id, tokenGeneration, change) {
      const query = UserInvitationModel.findOneAndUpdate(
        {
          _id: id,
          status: "pending",
          tokenGeneration,
          deliveryStatus: "queued"
        },
        {
          $set: {
            deliveryStatus: change.status,
            deliveryAttemptedAt: date(change.attemptedAt),
            sentAt: change.status === "sent" ? date(change.sentAt) : null,
            deliveryFailureCode:
              change.status === "failed" ? change.failureCode : null,
            updatedAt: date(change.updatedAt)
          }
        },
        { new: true, runValidators: true, timestamps: false }
      ).select("+tokenHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUserInvitation(document) : null;
    },

    async coordinateAuthorizationMutation() {
      const query = AuthorizationCoordinationModel.updateOne(
        { _id: "authorization" },
        {
          $inc: { revision: 1 },
          $set: { updatedAt: new Date() }
        },
        { upsert: true }
      );
      if (session) query.session(session);
      await query.exec();
    },

    async findAccessRequestById(id) {
      const query = AccessRequestModel.findById(id);
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapAccessRequest(document) : null;
    },

    async findPendingAccessRequest(requesterId, projectId, module) {
      const query = AccessRequestModel.findOne({
        requesterId,
        projectId,
        module,
        status: "pending"
      });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapAccessRequest(document) : null;
    },

    async createAccessRequest(input: NewAccessRequest) {
      return runAuthorizationWrite(session, "Access request", async () => {
        const document = await createDocument(
          AccessRequestModel,
          accessRequestForMongo(input, input.id ?? randomUUID()),
          session
        );
        return mapAccessRequest(document.toObject());
      });
    },

    async findOrCreatePendingAccessRequest(input: NewAccessRequest) {
      const candidateId = input.id ?? randomUUID();
      const candidate = accessRequestForMongo(input, candidateId);
      await validateAccessRequestCandidate(candidate);
      try {
        const result = await AccessRequestModel.findOneAndUpdate(
          {
            requesterId: input.requesterId,
            projectId: input.projectId,
            module: input.module,
            status: "pending"
          },
          {
            $setOnInsert: candidate
          },
          {
            upsert: true,
            new: true,
            includeResultMetadata: true,
            runValidators: true,
            timestamps: false,
            ...(session ? { session } : {})
          }
        ).lean().exec();
        if (!result.value) {
          throw new Error("Pending request upsert returned no row.");
        }
        return {
          record: mapAccessRequest(result.value),
          created: result.lastErrorObject?.upserted !== undefined
        };
      } catch (error) {
        if (!isMongoDuplicateKeyError(error)) throw error;
        if (session) throw error;
        const winner = await repository.findPendingAccessRequest(
          input.requesterId,
          input.projectId,
          input.module
        );
        if (winner) return { record: winner, created: false };
        throw new RepositoryConflictError("Access request already exists.");
      }
    },

    async transitionAccessRequest(id, expectedVersion, change) {
      const query = AccessRequestModel.findOneAndUpdate(
        { _id: id, status: "pending", __v: expectedVersion - 1 },
        {
          $set: {
            ...change,
            reviewedAt: change.reviewedAt ? date(change.reviewedAt) : null,
            updatedAt: date(change.updatedAt)
          },
          $inc: { __v: 1 }
        },
        { new: true, runValidators: true, timestamps: false }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapAccessRequest(document);
      const exists = AccessRequestModel.exists({ _id: id });
      if (session) exists.session(session);
      if (!(await exists.exec())) {
        throw new RepositoryNotFoundError(`Access request ${id} was not found.`);
      }
      throw new RepositoryConflictError(
        `Access request ${id} cannot transition at version ${expectedVersion}.`
      );
    },

    async pageAccessRequestsForRequester(requesterId, filters, pagination) {
      return pageAccessRequests(
        { requesterId, ...accessRequestFilter(filters) },
        pagination,
        session
      );
    },

    async pageAccessRequestsForReview(scope, filters, pagination) {
      const filter = accessRequestFilter(filters);
      if (scope.kind === "global") {
        return pageAccessRequests(filter, pagination, session);
      }
      const pipeline: PipelineStage[] = [
        { $match: filter },
        {
          $lookup: {
            from: ProjectAccessGrantModel.collection.name,
            let: { requestProjectId: "$projectId" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$projectId", "$$requestProjectId"] },
                  userId: scope.adminId,
                  module: "projects",
                  source: "admin_initiator",
                  active: true
                }
              },
              { $limit: 1 }
            ],
            as: "initiatorGrants"
          }
        },
        {
          $lookup: {
            from: ProjectModel.collection.name,
            localField: "projectId",
            foreignField: "_id",
            as: "existingProjects"
          }
        },
        {
          $match: {
            "initiatorGrants.0": { $exists: true },
            "existingProjects.0": { $exists: true }
          }
        },
        {
          $facet: {
            items: [
              { $sort: { createdAt: -1, _id: -1 } },
              { $skip: pagination.offset },
              { $limit: pagination.limit },
              { $project: { initiatorGrants: 0, existingProjects: 0 } }
            ],
            count: [{ $count: "total" }]
          }
        }
      ];
      const aggregate = AccessRequestModel.aggregate(pipeline);
      if (session) aggregate.session(session);
      const [result] = await aggregate.exec();
      return {
        items: (result?.items ?? []).map(mapAccessRequest),
        total: result?.count?.[0]?.total ?? 0
      };
    },

    async findProjectAccessGrantById(id) {
      const query = ProjectAccessGrantModel.findById(id);
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapProjectAccessGrant(document) : null;
    },

    async findProjectAccessGrantByAccessRequestId(accessRequestId) {
      const query = ProjectAccessGrantModel.findOne({ accessRequestId });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapProjectAccessGrant(document) : null;
    },

    async findActiveProjectAccessGrant(userId, projectId, module) {
      const query = ProjectAccessGrantModel.findOne({
        userId,
        projectId,
        module,
        active: true
      });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapProjectAccessGrant(document) : null;
    },

    async listActiveProjectAccessGrants(userId, module) {
      const query = ProjectAccessGrantModel.find({ userId, module, active: true })
        .sort({ projectId: 1, _id: 1 });
      if (session) query.session(session);
      const documents = await query.lean().exec();
      return documents.map(mapProjectAccessGrant);
    },

    async createProjectAccessGrant(input: NewProjectAccessGrant) {
      return runAuthorizationWrite(session, "Project access grant", async () => {
        const document = await createDocument(
          ProjectAccessGrantModel,
          projectAccessGrantForMongo(input, input.id ?? randomUUID()),
          session
        );
        return mapProjectAccessGrant(document.toObject());
      });
    },

    async findOrCreateActiveProjectAccessGrant(input: NewProjectAccessGrant) {
      const candidateId = input.id ?? randomUUID();
      const candidate = projectAccessGrantForMongo(input, candidateId);
      await validateProjectAccessGrantCandidate(candidate);
      try {
        const result = await ProjectAccessGrantModel.findOneAndUpdate(
          {
            userId: input.userId,
            projectId: input.projectId,
            module: input.module,
            active: true
          },
          {
            $setOnInsert: candidate
          },
          {
            upsert: true,
            new: true,
            includeResultMetadata: true,
            runValidators: true,
            timestamps: false,
            ...(session ? { session } : {})
          }
        ).lean().exec();
        if (!result.value) {
          throw new Error("Active project grant upsert returned no row.");
        }
        return {
          record: mapProjectAccessGrant(result.value),
          created: result.lastErrorObject?.upserted !== undefined
        };
      } catch (error) {
        if (!isMongoDuplicateKeyError(error)) throw error;
        if (session) throw error;
        const winner = await repository.findActiveProjectAccessGrant(
          input.userId,
          input.projectId,
          input.module
        );
        if (winner) return { record: winner, created: false };
        throw new RepositoryConflictError("Project access grant already exists.");
      }
    },

    async revokeProjectAccessGrant(id, expectedVersion, change) {
      const query = ProjectAccessGrantModel.findOneAndUpdate(
        { _id: id, active: true, __v: expectedVersion - 1 },
        {
          $set: {
            active: false,
            revokedAt: date(change.revokedAt),
            revokedById: change.revokedById,
            revocationReason: change.revocationReason.trim(),
            updatedAt: date(change.updatedAt)
          },
          $inc: { __v: 1 }
        },
        { new: true, runValidators: true, timestamps: false }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapProjectAccessGrant(document);
      const exists = ProjectAccessGrantModel.exists({ _id: id });
      if (session) exists.session(session);
      if (!(await exists.exec())) {
        throw new RepositoryNotFoundError(`Project access grant ${id} was not found.`);
      }
      throw new RepositoryConflictError(
        `Project access grant ${id} cannot be revoked at version ${expectedVersion}.`
      );
    },

    async revokeActiveProjectAccessGrantsForUser(userId, change) {
      const beforeQuery = ProjectAccessGrantModel.find({ userId, active: true }).select({ _id: 1 });
      if (session) beforeQuery.session(session);
      const before = await beforeQuery.lean().exec();
      if (before.length === 0) return [];
      const ids = before.map((document) => document._id);
      const update = ProjectAccessGrantModel.updateMany(
        { _id: { $in: ids }, active: true },
        {
          $set: {
            active: false,
            revokedAt: date(change.revokedAt),
            revokedById: change.revokedById,
            revocationReason: change.revocationReason.trim(),
            updatedAt: date(change.updatedAt)
          },
          $inc: { __v: 1 }
        },
        { runValidators: true, timestamps: false }
      );
      if (session) update.session(session);
      await update.exec();
      const afterQuery = ProjectAccessGrantModel.find({
        _id: { $in: ids },
        active: false,
        revokedAt: date(change.revokedAt),
        revokedById: change.revokedById
      }).sort({ projectId: 1, _id: 1 });
      if (session) afterQuery.session(session);
      const after = await afterQuery.lean().exec();
      return after.map(mapProjectAccessGrant);
    },

    async findUserById(id) {
      const query = UserModel.findById(id).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUser(document) : null;
    },

    async findUserByEmail(email) {
      const query = UserModel.findOne({
        emailNormalized: normalizeEmail(email)
      }).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapUser(document) : null;
    },

    async releaseDeletedUserEmailForVendorInvitation(input) {
      if (!session?.inTransaction()) throw new RepositoryConflictError("Email release requires an invitation acceptance transaction.");
      const emailNormalized = normalizeEmail(input.emailNormalized);
      const invitation = await repository.findUserInvitationById(input.invitationId);
      if (!invitation || invitation.role !== "vendor" || !invitation.vendorId || invitation.status !== "pending" ||
          invitation.version !== input.expectedInvitationVersion || invitation.emailNormalized !== emailNormalized ||
          !Number.isFinite(Date.parse(input.releasedAt)) || Date.parse(invitation.expiresAt) <= Date.parse(input.releasedAt)) {
        throw new RepositoryConflictError("Vendor invitation changed before email release.");
      }
      const current = await UserModel.findOne({ emailNormalized }).session(session).lean();
      if (!current) return null;
      if (!current.deletedAt || current.active || current.role === "vendor" || current.vendorId) {
        throw new RepositoryConflictError("Email is reserved by an ineligible identity.");
      }
      const versionFilter = (current.version ?? 1) === 1
        ? { $or: [{ version: 1 }, { version: { $exists: false } }] }
        : { version: current.version };
      const result = await UserModel.updateOne({
        _id: current._id, emailNormalized, active: false, deletedAt: current.deletedAt, ...versionFilter
      }, { $set: {
        email: deletedUserEmailKey(String(current._id)),
        emailNormalized: deletedUserEmailKey(String(current._id)),
        archivedEmail: current.email,
        archivedEmailNormalized: emailNormalized,
        emailReleasedAt: date(input.releasedAt),
        emailReleasedForInvitationId: invitation.id,
        version: (current.version ?? 1) + 1,
        sessionVersion: (current.sessionVersion ?? 1) + 1,
        updatedAt: date(input.releasedAt)
      } }, { session, runValidators: true, timestamps: false });
      if (result.matchedCount !== 1) throw new RepositoryConflictError("Deleted identity changed before email release.");
      return { deletedUserId: String(current._id) };
    },

    collectDashboardHeadlineObservation: collectMongoHeadlineObservation,
    listDashboardHeadlineObservations: listMongoHeadlineObservations,
    async readSuperAdminDashboardOverview(input) {
      return mongoSuperAdminDashboardOverview(input);
    },

    async pageSuperAdminDashboardProjects(observedAt, filters) {
      return mongoSuperAdminDashboardProjects(observedAt, filters);
    },

    async pageSuperAdminDashboardWorkforce(input) {
      return mongoSuperAdminDashboardWorkforce(input);
    },

    async readSuperAdminSeatLedger(asOf, excludingInvitationId) {
      if (!session) return repository.runInTransaction(tx => tx.readSuperAdminSeatLedger(asOf, excludingInvitationId));
      const [users, reserved] = await executeSessionCompatibleReadPair(
        () => UserModel.find({ role: "super_admin", active: true, deletedAt: null }).select("superAdminSeat").session(session ?? null).lean().exec(),
        () => UserInvitationModel.countDocuments({ role: "super_admin", status: "pending", expiresAt: { $gt: date(asOf) },
          ...(excludingInvitationId ? { _id: { $ne: excludingInvitationId } } : {}) }).session(session ?? null).exec()
      );
      return { occupied: users.map(user => user.superAdminSeat ?? null), reserved };
    },

    async createUser(input: NewUser, reservationId?: string) {
      if (input.role === "program_manager") throw new RepositoryConflictError("The legacy Program Manager role cannot create new identities.");
      if ((input.role === "vendor") !== (typeof input.vendorId === "string" && VENDOR_ID_PATTERN.test(input.vendorId))) {
        throw new RepositoryConflictError("Vendor membership is required only for Vendor users.");
      }
      const emailNormalized = normalizeEmail(input.email);
      const createdAt = input.createdAt ? date(input.createdAt) : new Date();
      let superAdminSeat: number | undefined;
      if (input.role === "super_admin" && input.active !== false) {
        if (!session) return repository.runInTransaction(tx => tx.createUser(input, reservationId));
        await repository.coordinateAuthorizationMutation();
        superAdminSeat = availableSuperAdminSeat(await repository.readSuperAdminSeatLedger(createdAt.toISOString(), reservationId));
      }
      const document = await createMongoDocument("User", () =>
        createDocument(UserModel, {
          _id: input.id ?? randomUUID(),
          name: input.name,
          email: input.email.trim(),
          emailNormalized,
          mobile: input.mobile ?? null,
          address: input.address ?? null,
          location: normalizeUserLocation(input.location),
          ...readUserLanguages(input),
          passwordHash: input.passwordHash,
          role: input.role,
          superAdminSeat,
          vendorId: input.role === "vendor" ? input.vendorId : null,
          active: input.active ?? true,
          accountKind: input.accountKind ?? "standard",
          version: 1,
          sessionVersion: input.sessionVersion ?? 1,
          profileVersionOffset: 0,
          managerId: input.managerId ?? null,
          authorizedClientIds: input.authorizedClientIds ?? [],
          ...(input.avatar ? { avatar: input.avatar } : {}),
          ...(input.title ? { title: input.title } : {}),
          createdAt,
          updatedAt: input.updatedAt ? date(input.updatedAt) : createdAt
        }, session)
      );
      return mapUser(document.toObject());
    },

    async listUsers() {
      const documents = await UserModel.find()
        .select("+passwordHash")
        .sort({ name: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapUser);
    },

    async listUsersByIds(ids) {
      if (ids.length === 0) return [];
      const documents = await UserModel.find({ _id: { $in: ids } })
        .select("+passwordHash")
        .sort({ name: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapUser);
    },

    async pageUsers(filters, pagination) {
      if (filters.role && !filters.visibleRoles.includes(filters.role)) {
        return { items: [], total: 0 };
      }
      const filter: PlainDocument = {
        deletedAt: null,
        role: filters.role ?? { $in: [...filters.visibleRoles] }
      };
      if (filters.active !== undefined) filter.active = filters.active;
      if (filters.search?.trim()) {
        const search = new RegExp(escapeRegex(filters.search.trim()), "i");
        filter.$or = [{ name: search }, { email: search }];
      }
      const usersQuery = UserModel.find(filter)
        .select("+passwordHash")
        .sort({ name: 1, _id: 1 })
        .skip(pagination.offset)
        .limit(pagination.limit);
      if (session) usersQuery.session(session);
      const documents = await usersQuery.lean().exec();
      const countQuery = UserModel.countDocuments(filter);
      if (session) countQuery.session(session);
      const total = await countQuery.exec();
      return { items: documents.map(mapUser), total };
    },

    async countActiveUsersByRole(role) {
      const query = UserModel.countDocuments({ role, active: true, deletedAt: null });
      if (session) query.session(session);
      return query.exec();
    },

    async summarizeUsers(visibleRoles) {
      if (visibleRoles.length === 0) {
        return { total: 0, active: 0, inactive: 0, roleCount: 0 };
      }
      const pipeline: PipelineStage[] = [
        { $match: { role: { $in: [...visibleRoles] }, deletedAt: null } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ["$active", true] }, 1, 0] } },
            roles: { $addToSet: "$role" }
          }
        }
      ];
      const aggregate = UserModel.aggregate<{
        total: number;
        active: number;
        roles: string[];
      }>(pipeline);
      if (session) aggregate.session(session);
      const [result] = await aggregate.exec();
      const total = result?.total ?? 0;
      const active = result?.active ?? 0;
      return {
        total,
        active,
        inactive: total - active,
        roleCount: result?.roles.length ?? 0
      };
    },

    async countUserResponsibilities(userId) {
      return mongoUserResponsibilityCounts(userId, session);
    },

    async pageUserResponsibilities(userId, query) {
      return mongoUserResponsibilities(userId, query, session);
    },

    async deleteUser(userId, expectedVersion, change) {
      if (!session) return repository.runInTransaction(tx => tx.deleteUser(userId, expectedVersion, change));
      await repository.coordinateAuthorizationMutation();
      const currentQuery = UserModel.findOne({ _id: userId, deletedAt: null });
      if (session) currentQuery.session(session);
      const current = await currentQuery.lean().exec();
      if (!current) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if (current.role === "super_admin" && current.active) requireRemainingSuperAdmin(await repository.countActiveUsersByRole("super_admin"));
      if ((current.version ?? 1) !== expectedVersion) {
        throw new RepositoryConflictError(`User ${userId} cannot be deleted at this version.`);
      }
      const versionFilter = expectedVersion === 1
        ? { $or: [{ version: 1 }, { version: { $exists: false } }] }
        : { version: expectedVersion };
      const query = UserModel.findOneAndUpdate(
        { _id: userId, deletedAt: null, ...versionFilter },
        { $set: {
          active: false,
          deletedAt: date(change.deletedAt),
          deletedById: change.deletedById,
          updatedAt: date(change.deletedAt),
          version: expectedVersion + 1,
          sessionVersion: (current.sessionVersion ?? 1) + 1
        } },
        { new: true, runValidators: true, timestamps: false }
      ).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUser(document);
      throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
    },

    async updateUser(userId, expectedVersion, change) {
      if (change.role !== undefined || change.active !== undefined) {
        if (!session) return repository.runInTransaction(tx => tx.updateUser(userId, expectedVersion, change));
        await repository.coordinateAuthorizationMutation();
      }
      if (change.role === "program_manager") throw new RepositoryConflictError("The legacy Program Manager role is retired.");
      if (change.role === "vendor") {
        throw new RepositoryConflictError("Vendor membership requires an invitation.");
      }
      const currentQuery = UserModel.findById(userId);
      if (session) currentQuery.session(session);
      const current = await currentQuery.lean().exec();
      if (!current || current.deletedAt) throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      if ((current.version ?? 1) !== expectedVersion) {
        throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
      }
      const wasAdmin = current.role === "super_admin" && current.active;
      const willBeAdmin = (change.role ?? current.role) === "super_admin" && (change.active ?? current.active);
      if (wasAdmin && !willBeAdmin) requireRemainingSuperAdmin(await repository.countActiveUsersByRole("super_admin"));
      const superAdminSeat = willBeAdmin && !wasAdmin ? availableSuperAdminSeat(await repository.readSuperAdminSeatLedger(change.updatedAt)) : undefined;
      const invalidatesSessions =
        (change.role !== undefined && change.role !== current.role) ||
        (change.active !== undefined && change.active !== current.active);
      const location = change.location === undefined ? undefined : normalizeUserLocation(change.location);
      const languageChange = change.languagesKnown !== undefined || change.preferredLanguage !== undefined
        ? readUserLanguages({ languagesKnown: change.languagesKnown === undefined ? current.languagesKnown : change.languagesKnown, preferredLanguage: change.preferredLanguage === undefined ? current.preferredLanguage : change.preferredLanguage }) : undefined;
      const profileChanged = (location !== undefined && location !== (current.location ?? null)) ||
        (languageChange !== undefined && !sameUserLanguages(readUserLanguages(current), languageChange));
      const profileOnlyChange = profileChanged && change.role === undefined && change.active === undefined;
      const set: PlainDocument = {
        ...(superAdminSeat ? { superAdminSeat } : wasAdmin && !willBeAdmin ? { superAdminSeat: null } : {}),
        ...(change.role === undefined ? {} : { role: change.role }),
        ...(change.active === undefined ? {} : { active: change.active }),
        ...(location === undefined ? {} : { location }),
        ...(languageChange ?? {}),
        ...(profileOnlyChange ? { profileVersionOffset: (current.profileVersionOffset ?? 0) + 1 } : {}),
        updatedAt: date(change.updatedAt),
        ...(invalidatesSessions ? { sessionVersion: (current.sessionVersion ?? 1) + 1 } : {})
      };
      const filter: PlainDocument =
        expectedVersion === 1
          ? {
              _id: userId,
              $or: [{ version: 1 }, { version: { $exists: false } }]
            }
          : { _id: userId, version: expectedVersion };
      filter.deletedAt = null;
      if (change.role !== undefined) filter.role = { $ne: "vendor" };
      const update: PlainDocument =
        expectedVersion === 1
          ? { $set: { ...set, version: 2 } }
          : { $set: set, $inc: { version: 1 } };
      const query = UserModel.findOneAndUpdate(filter, update, {
        new: true,
        runValidators: true,
        timestamps: false
      }).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUser(document);

      const existsQuery = UserModel.exists({ _id: userId, deletedAt: null });
      if (session) existsQuery.session(session);
      if (!(await existsQuery.exec())) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
    },

    async updateUserCredentials(
      userId,
      expectedVersion,
      expectedSessionVersion,
      change
    ) {
      const versionFilter =
        expectedVersion === 1
          ? { $or: [{ version: 1 }, { version: { $exists: false } }] }
          : { version: expectedVersion };
      const sessionVersionFilter =
        expectedSessionVersion === 1
          ? {
              $or: [
                { sessionVersion: 1 },
                { sessionVersion: { $exists: false } }
              ]
            }
          : { sessionVersion: expectedSessionVersion };
      const query = UserModel.findOneAndUpdate(
        {
          _id: userId,
          deletedAt: null,
          $and: [versionFilter, sessionVersionFilter]
        },
        {
          $set: {
            passwordHash: change.passwordHash,
            version: expectedVersion + 1,
            sessionVersion: expectedSessionVersion + 1,
            updatedAt: date(change.updatedAt)
          }
        },
        { new: true, runValidators: true, timestamps: false }
      ).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUser(document);

      const existsQuery = UserModel.exists({ _id: userId, deletedAt: null });
      if (session) existsQuery.session(session);
      if (!(await existsQuery.exec())) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      throw new RepositoryConflictError(`User ${userId} changed concurrently.`);
    },

    async findUserProfilePhotoState(userId) {
      const query = UserModel.findById(userId).select({ profilePhoto: 1, profilePhotoRevision: 1 });
      if (session) query.session(session);
      const document = await query.lean().exec() as PlainDocument | null;
      if (!document) return null;
      return {
        revision: typeof document.profilePhotoRevision === "number" ? document.profilePhotoRevision : 0,
        photo: document.profilePhoto?.storageKey
          ? {
              storageKey: String(document.profilePhoto.storageKey),
              version: Number(document.profilePhoto.version),
              updatedAt: iso(document.profilePhoto.updatedAt)
            }
          : null
      };
    },

    async setUserProfilePhoto(userId, expectedRevision, change) {
      const query = UserModel.findOneAndUpdate(
        { _id: userId, deletedAt: null, ...profilePhotoRevisionFilter(expectedRevision) },
        {
          $set: {
            profilePhoto: {
              storageKey: change.storageKey,
              version: expectedRevision + 1,
              updatedAt: date(change.updatedAt)
            },
            profilePhotoRevision: expectedRevision + 1
          }
        },
        { new: true, runValidators: true, timestamps: false }
      ).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUser(document);

      const existsQuery = UserModel.exists({ _id: userId, deletedAt: null });
      if (session) existsQuery.session(session);
      if (!(await existsQuery.exec())) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      throw new RepositoryConflictError(`User ${userId} profile photo changed concurrently.`);
    },

    async clearUserProfilePhoto(userId, expectedRevision) {
      const query = UserModel.findOneAndUpdate(
        { _id: userId, deletedAt: null, ...profilePhotoRevisionFilter(expectedRevision) },
        {
          $unset: { profilePhoto: "" },
          $set: { profilePhotoRevision: expectedRevision + 1 }
        },
        { new: true, runValidators: true, timestamps: false }
      ).select("+passwordHash");
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (document) return mapUser(document);

      const existsQuery = UserModel.exists({ _id: userId, deletedAt: null });
      if (session) existsQuery.session(session);
      if (!(await existsQuery.exec())) {
        throw new RepositoryNotFoundError(`User ${userId} was not found.`);
      }
      throw new RepositoryConflictError(`User ${userId} profile photo changed concurrently.`);
    },

    async pageAllLeads(filters, pagination) {
      const filter: PlainDocument = {};
      if (filters.stage) filter.stage = filters.stage;
      if (filters.search?.trim()) {
        const search = new RegExp(escapeRegex(filters.search.trim()), "i");
        filter.$or = [{ clientName: search }, { clientEmail: search }, { clientMobile: search }, { projectName: search }];
      }
      const [documents, total] = await Promise.all([
        pageLeadDocuments(filter, filters.sort, pagination),
        LeadModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapLead), total };
    },

    async pageLeadsForOwner(ownerId, filters, pagination) {
      const filter: PlainDocument = { ownerId };
      if (filters.stage) filter.stage = filters.stage;
      if (filters.search?.trim()) {
        const search = new RegExp(escapeRegex(filters.search.trim()), "i");
        filter.$or = [{ clientName: search }, { clientEmail: search }, { clientMobile: search }, { projectName: search }];
      }
      const [documents, total] = await Promise.all([
        pageLeadDocuments(filter, filters.sort, pagination),
        LeadModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapLead), total };
    },

    async findLeadById(id) {
      const document = await LeadModel.findById(id).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).lean().exec();
      return document ? mapLead(document) : null;
    },

    async listOpenLeadsWithSalesNextAction(filter) {
      const query = LeadModel.find({
        ...(filter.ownerId === undefined ? {} : { ownerId: filter.ownerId }),
        stage: { $nin: [...CLOSED_LEAD_STAGES] },
        nextActionSource: { $in: [...SALES_NEXT_ACTION_SOURCES] }
      }).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).sort({ nextActionAt: 1, _id: 1 }).lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapLead);
    },

    async createLead(input) {
      if (Object.prototype.hasOwnProperty.call(input, "projectNumber")) throw new RepositoryConflictError("Project numbers are assigned only when an estimate is created.");
      const document = await createMongoDocument("Lead", () => createDocument(LeadModel, { ...leadForMongo(input), _id: input.id }, session));
      return mapLead(document.toObject());
    },

    async updateLead(id, change) {
      if (Object.prototype.hasOwnProperty.call(change, "projectNumber")) throw new RepositoryConflictError("Project numbers cannot be changed through Lead updates.");
      // A health-only (or empty, read-and-hold) write is a derived recalculation, not an edit: it must not
      // make the lead look recently updated.
      const derivedOnly = Object.keys(change).every((key) => key === "health");
      const update: PlainDocument = { ...leadChangeForMongo(change), ...(derivedOnly ? {} : { updatedAt: new Date() }) };
      const query = LeadModel.findByIdAndUpdate(id, Object.keys(update).length ? { $set: update } : {}, { new: true, runValidators: true, ...(derivedOnly ? { timestamps: false } : {}) }).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).lean();
      if (session) query.session(session);
      const document = await query.exec();
      if (!document) throw new RepositoryNotFoundError(`Lead ${id} was not found.`);
      return mapLead(document);
    },

    async appendLeadActivity(input) {
      const document = await createMongoDocument("Lead activity", () => createDocument(LeadActivityModel, { ...leadActivityForMongo(input), _id: input.id }, session));
      return mapLeadActivity(document.toObject());
    },

    async listLastLeadReplies(leadIds, through) {
      const query = LeadActivityModel.aggregate<{ _id: string; occurredAt: Date; outcome: "reached" | "asked_for_time" }>([
        { $match: { leadId: { $in: leadIds }, occurredAt: { $lte: through }, outcome: { $in: ["reached", "asked_for_time"] } } },
        { $sort: { leadId: 1, occurredAt: -1, _id: -1 } },
        { $group: { _id: "$leadId", occurredAt: { $first: "$occurredAt" }, outcome: { $first: "$outcome" } } }
      ]);
      if (session) query.session(session);
      const rows = await query.exec();
      return new Map(rows.map(row => [row._id, { occurredAt: row.occurredAt.toISOString(), outcome: row.outcome }]));
    },

    async listLeadActivities(leadId) {
      const query = LeadActivityModel.find({ leadId }).sort({ occurredAt: -1, _id: -1 }).lean();
      if (session) query.session(session);
      const documents = await query.exec();
      return documents.map(mapLeadActivity);
    },

    async actionEvidence(leadId, now) {
      const query = LeadStageTransitionModel.findOne({ leadId, source: "initiation" }).select("initialDueAt initialActionType").lean();
      if (session) query.session(session);
      const start = await query.exec() as { _id: string; initialDueAt?: Date; initialActionType?: string } | null;
      const { qualifiedSends } = await import("../services/estimate-evidence.js");
      const sends = await qualifiedSends([leadId], now, session);
      return {
        initial: start?.initialDueAt ? { id: start._id, due: start.initialDueAt, type: start.initialActionType } : undefined,
        sends: sends.map(s => ({ id: s.estimateId + ":" + s.estimateVersion, at: s.createdAt }))
      };
    },

    async appendLeadStageTransition(input, evidence) {
      const document = await createMongoDocument("Lead stage transition", () => createDocument(LeadStageTransitionModel, { ...leadStageTransitionForMongo(input), ...evidence, _id: input.id }, session));
      return mapLeadStageTransition(document.toObject());
    },

    async listLeadStageTransitions(leadId) {
      const query = LeadStageTransitionModel.find({ leadId }).sort({ occurredAt: 1, _id: 1 }).lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapLeadStageTransition);
    },

    async listClosedLeadsWithTransitions() {
      const leadQuery = LeadModel.find({ stage: { $in: [...CLOSED_LEAD_STAGES] } }).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).sort({ _id: 1 }).lean();
      if (session) leadQuery.session(session);
      const leads = (await leadQuery.exec()).map(mapLead);
      if (leads.length === 0) return [];
      const transitionQuery = LeadStageTransitionModel.find({ leadId: { $in: leads.map((lead) => lead.id) } }).sort({ occurredAt: 1, _id: 1 }).lean();
      if (session) transitionQuery.session(session);
      const byLead = new Map<string, LeadStageTransitionRecord[]>();
      for (const transition of (await transitionQuery.exec()).map(mapLeadStageTransition)) {
        byLead.set(transition.leadId, [...(byLead.get(transition.leadId) ?? []), transition]);
      }
      return leads.map((lead) => ({ lead, transitions: byLead.get(lead.id) ?? [] })).filter((entry) => entry.transitions.length > 0);
    },

    async listApprovedContractTotalPaiseByProject(projectIds) {
      const totals = new Map<string, number>();
      if (projectIds.length === 0) return totals;
      const query = ProjectFinanceBucketModel.find({ projectId: { $in: [...new Set(projectIds)] } })
        .select({ projectId: 1, approvedContractTotalPaise: 1, "effectiveBaseline.approvedContractTotalPaise": 1 }).lean();
      if (session) query.session(session);
      for (const bucket of await query.exec()) {
        // Same rule as Finance's effective bucket: the final approved revision when one exists, else the original approval.
        const paise = bucket.effectiveBaseline?.approvedContractTotalPaise ?? bucket.approvedContractTotalPaise;
        if (Number.isSafeInteger(paise) && paise >= 0) totals.set(String(bucket.projectId), paise);
      }
      return totals;
    },

    async listScoredStageLeadIds() {
      const query = LeadModel.find({ stage: { $in: [...SCORED_LEAD_STAGES] } }).select({ _id: 1 }).sort({ _id: 1 }).lean();
      if (session) query.session(session);
      return (await query.exec()).map((document) => String(document._id));
    },

    async listRedHealthLeads(filter) {
      const query = LeadModel.find({ "health.band": "red", ...(filter.ownerId === undefined ? {} : { ownerId: filter.ownerId }) })
        .select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).sort({ "health.score": 1, _id: 1 }).lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapLead);
    },

    async listHistoricalDeals() {
      const query = HistoricalDealModel.find({}).sort({ closedDate: -1, _id: 1 }).lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapHistoricalDeal);
    },

    async findHistoricalDealById(id) {
      const query = HistoricalDealModel.findById(id).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapHistoricalDeal(document) : null;
    },

    async createHistoricalDeal(input) {
      const document = await createMongoDocument("Historical deal", () => createDocument(HistoricalDealModel,
        { ...input, id: undefined, _id: input.id, createdAt: date(input.createdAt), updatedAt: date(input.updatedAt) }, session));
      return mapHistoricalDeal(document.toObject());
    },

    async updateHistoricalDeal(id, change) {
      // Replace stageDates whole so a stage removed in the form is removed in storage.
      const query = HistoricalDealModel.findByIdAndUpdate(id, { $set: { ...change, updatedAt: change.updatedAt ? date(change.updatedAt) : new Date() } },
        // The service supplies updatedAt from its clock; Mongoose must not overwrite it.
        { new: true, runValidators: true, timestamps: false }).lean();
      if (session) query.session(session);
      const document = await query.exec();
      if (!document) throw new RepositoryNotFoundError(`Historical deal ${id} was not found.`);
      return mapHistoricalDeal(document);
    },

    async deleteHistoricalDeal(id) {
      const query = HistoricalDealModel.deleteOne({ _id: id });
      if (session) query.session(session);
      if ((await query.exec()).deletedCount !== 1) throw new RepositoryNotFoundError(`Historical deal ${id} was not found.`);
    },

    async listProjectsForUserInModule(user, module) {
      const filter = await projectFilterForUserInModule(user, module);
      if (filter === null) return [];
      const query = ProjectModel.find(filter).sort({ name: 1, _id: 1 }).lean();
      if (session) query.session(session);
      const documents = await query.exec();
      return documents.map(mapProject);
    },

    async listProjectsForDesignerIds(designerIds, limit) {
      if (designerIds.length === 0) return [];
      const query = ProjectModel.find({
        $or: [
          { initiatingDesignerId: { $in: designerIds } },
          { assignedDesignerIds: { $in: designerIds } }
        ]
      }).sort({ name: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapProject);
    },

    async pageProjectsForUserRead(user, pagination) {
      const filter = await projectFilterForUserRead(user);
      if (filter === null) return { items: [], total: 0 };
      const itemQuery = ProjectModel.find(filter).sort({ name: 1, _id: 1 })
        .skip(pagination.offset).limit(pagination.limit).lean();
      const countQuery = ProjectModel.countDocuments(filter);
      if (session) { itemQuery.session(session); countQuery.session(session); }
      const [documents, total] = await Promise.all([itemQuery.exec(), countQuery.exec()]);
      return { items: documents.map(mapProject), total };
    },

    async findProjectNumbers(projectIds) {
      return readProjectNumbers(projectIds, session);
    },

    async findProjectForUserRead(user, projectId) {
      const filter = await projectFilterForUserRead(user);
      if (filter === null) return null;
      const query = ProjectModel.findOne({ $and: [filter, { _id: projectId }] }).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapProject(document) : null;
    },

    async pageProjectsForUserInModule(user, module, pagination) {
      const filter = await projectFilterForUserInModule(user, module);
      if (filter === null) return { items: [], total: 0 };
      const itemQuery = ProjectModel.find(filter)
        .sort({ name: 1, _id: 1 })
        .skip(pagination.offset)
        .limit(pagination.limit)
        .lean();
      const countQuery = ProjectModel.countDocuments(filter);
      if (session) {
        itemQuery.session(session);
        countQuery.session(session);
      }
      const [documents, total] = await Promise.all([
        itemQuery.exec(),
        countQuery.exec()
      ]);
      return { items: documents.map(mapProject), total };
    },

    async pageAdminProjects(actor, input) {
      const sortByName = input.sort === "name_asc" || input.sort === "name_desc";
      const scope = await projectFilterForUserInModule(actor, "projects");
      const statusCounts: AdminProjectStatusCounts = {
        all: 0, planning: 0, active: 0, on_hold: 0, completed: 0
      };
      if (scope === null) return { items: [], total: 0, statusCounts };
      const search = input.search?.trim();
      const pattern = search ? new RegExp(escapeRegex(search), "i") : null;
      const filter = pattern ? {
        $and: [scope, { $or: [{ name: pattern }, { clientName: pattern }, { location: pattern }] }]
      } : scope;
      const itemFilter = input.status ? { $and: [filter, { status: input.status }] } : filter;
      const readItems = async () => {
        if (!sortByName) {
          const query = ProjectModel.find(itemFilter).collation({ locale: "simple" })
            .sort({ createdAt: -1, _id: -1 }).skip(input.offset).limit(input.limit).lean();
          if (session) query.session(session);
          return query.exec();
        }
        // Database collation would also loosen authorization ID comparisons.
        // Sort scoped names in memory, then hydrate only the selected page.
        const namesQuery = ProjectModel.find(itemFilter).collation({ locale: "simple" })
          .select({ _id: 1, name: 1 }).lean();
        if (session) namesQuery.session(session);
        const names = await namesQuery.exec();
        names.sort((left, right) =>
          (input.sort === "name_asc" ? 1 : -1) * adminProjectNameCollator.compare(String(left.name), String(right.name)) ||
          Buffer.compare(Buffer.from(idOf(left)), Buffer.from(idOf(right))));
        const selectedIds = names.slice(input.offset, input.offset + input.limit).map(idOf);
        if (selectedIds.length === 0) return [];
        const itemQuery = ProjectModel.find({ $and: [itemFilter, { _id: { $in: selectedIds } }] })
          .collation({ locale: "simple" }).lean();
        if (session) itemQuery.session(session);
        const byId = new Map((await itemQuery.exec()).map((document) => [idOf(document), document]));
        return selectedIds.flatMap((id) => {
          const document = byId.get(id);
          return document ? [document] : [];
        });
      };
      const countQuery = ProjectModel.aggregate<{ _id: ProjectStatus; count: number }>([
        { $match: filter },
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]).collation({ locale: "simple" });
      if (session) countQuery.session(session);
      const [documents, counts] = await executeSessionCompatibleReadPair(
        readItems,
        () => countQuery.exec()
      );
      for (const { _id, count } of counts) {
        statusCounts[_id] = count;
        statusCounts.all += count;
      }
      return {
        items: await loadAdminProjectSummaries(documents, actor),
        total: input.status ? statusCounts[input.status] : statusCounts.all,
        statusCounts
      };
    },

    async findSalesInitiatedProject(actor, projectId) {
      if (actor.role !== "estimator_sales") return null;
      const currentActor = await UserModel.findOne({ _id: actor.id, role: "estimator_sales", active: true, deletedAt: null }).session(session ?? null).lean();
      if (!currentActor) return null;
      const project = await ProjectModel.findOne({ _id: projectId, assignedEstimatorId: actor.id }).session(session ?? null).lean();
      if (!project) return null;
      const leads = await LeadModel.find({ projectId }).limit(2).select({ ownerId: 1 }).session(session ?? null).lean();
      if (leads.length !== 1 || String(leads[0]!.ownerId) !== actor.id) return null;
      return (await loadAdminProjectSummaries([project], mapUser(currentActor)))[0] ?? null;
    },
    async findAdminProject(actor, projectId) {
      const filter = await projectFilterForUserInModule(actor, "projects");
      if (filter === null) return null;
      const query = ProjectModel.findOne({
        $and: [{ _id: projectId }, filter]
      }).lean();
      if (session) query.session(session);
      const document = await query.exec();
      if (!document) return null;
      return (await loadAdminProjectSummaries([document], actor))[0] ?? null;
    },

    async pageActiveEstimatorOptions(search, pagination) {
      const filter: PlainDocument = { role: "estimator_sales", active: true };
      if (search.trim()) {
        const pattern = new RegExp(escapeRegex(search.trim()), "i");
        filter.$or = [{ name: pattern }, { email: pattern }];
      }
      const itemQuery = UserModel.find(filter)
        .select({ _id: 1, name: 1, email: 1, title: 1 })
        .sort({ name: 1, _id: 1 })
        .skip(pagination.offset)
        .limit(pagination.limit)
        .lean();
      const countQuery = UserModel.countDocuments(filter);
      if (session) {
        itemQuery.session(session);
        countQuery.session(session);
      }
      const [documents, total] = await executeSessionCompatibleReadPair(
        () => itemQuery.exec(),
        () => countQuery.exec()
      );
      const items: EstimatorOption[] = documents.map((document) => ({
        id: idOf(document),
        name: document.name,
        email: document.email,
        title: document.title ?? null
      }));
      return { items, total };
    },

    async renameProjectName(id, name, expectedVersion, updatedAt) {
      const revision = expectedVersion === 1 ? { $or: [{ nameVersion: 1 }, { nameVersion: { $exists: false } }] } : { nameVersion: expectedVersion };
      const query = ProjectModel.findOneAndUpdate({ _id: id, ...revision }, { $set: { name, nameVersion: expectedVersion + 1, updatedAt: date(updatedAt) } }, { returnDocument: "after", runValidators: true, ...(session ? { session } : {}) }).lean();
      const document = await query.exec();
      return document ? mapProject(document) : null;
    },

    async findProjectById(id) {
      const query = ProjectModel.findById(id).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapProject(document) : null;
    },

    async linkUnclaimedProjectsToClient(emailNormalized, clientId, updatedAt) {
      const linked: ProjectRecord[] = [];
      const filter = {
        clientId: null,
        clientEmailNormalized: normalizeEmail(emailNormalized)
      };
      for (;;) {
        const query = ProjectModel.findOneAndUpdate(
          filter,
          { $set: { clientId, updatedAt: date(updatedAt) } },
          { new: true, runValidators: true }
        ).lean();
        if (session) query.session(session);
        const document = await query.exec();
        if (!document) break;
        if (session) {
          const { recordLinkedPortalAccess } = await import("../services/estimate-evidence.js");
          await recordLinkedPortalAccess(String(document._id), clientId, new Date(updatedAt), session);
        }
        linked.push(mapProject(document));
      }
      return linked;
    },

    async createProject(input) {
      const document = await createMongoDocument("Project", () =>
        createDocument(ProjectModel, {
          ...projectForMongo(input),
          _id: input.id
        }, session)
      );
      return mapProject(document.toObject());
    },

    async createFloor(input) {
      const document = await createMongoDocument("Floor", () =>
        createDocument(FloorModel, {
          ...floorForMongo(input),
          _id: input.id
        }, session)
      );
      return mapFloor(document.toObject());
    },

    async createDesignStage(input) {
      const document = await createMongoDocument("Design stage", () =>
        createDocument(DesignStageModel, {
          ...input,
          _id: input.id,
          id: undefined,
          createdAt: date(input.createdAt),
          updatedAt: date(input.updatedAt)
        }, session)
      );
      return mapStage(document.toObject());
    },

    async createTask(input) {
      const document = await createMongoDocument("Task", () =>
        createDocument(TaskModel, {
          ...taskForMongo(input),
          _id: input.id,
          __v: input.version - 1
        }, session)
      );
      return mapTask(document.toObject());
    },

    async getProjectHierarchy(projectId) {
      const [project, floors, stages, tasks] = await Promise.all([
        ProjectModel.findById(projectId).lean().exec(),
        FloorModel.find({ projectId }).sort({ order: 1, _id: 1 }).lean().exec(),
        DesignStageModel.find({ projectId })
          .sort({ floorId: 1, order: 1, _id: 1 })
          .lean()
          .exec(),
        TaskModel.find({ projectId })
          .sort({ floorId: 1, stageId: 1, order: 1, _id: 1 })
          .lean()
          .exec()
      ]);
      if (!project) return null;

      const mappedStages = stages.map(mapStage);
      const mappedTasks = tasks.map(mapTask);
      const hierarchy: ProjectHierarchy = {
        ...mapProject(project),
        floors: floors.map((floorDocument) => {
          const floor = mapFloor(floorDocument);
          return {
            ...floor,
            stages: mappedStages
              .filter((designStage) => designStage.floorId === floor.id)
              .map((designStage) => ({
                ...designStage,
                tasks: mappedTasks.filter((task) => task.stageId === designStage.id)
              }))
          };
        })
      };
      return hierarchy;
    },

    async getOrganizationTree() {
      const users = await UserModel.find({
        active: true,
        role: { $in: ["design_manager", "designer"] }
      })
        .select("+passwordHash")
        .sort({ name: 1, _id: 1 })
        .lean()
        .exec();
      const mapped = users.map(mapUser);
      return mapped
        .filter((user) => user.role === "design_manager")
        .map<ManagerTreeNode>((manager) => ({
          id: manager.id,
          name: manager.name,
          email: manager.email,
          ...(manager.avatar ? { avatar: manager.avatar } : {}),
          ...(manager.title ? { title: manager.title } : {}),
          designerTotal: mapped.filter(
            (user) => user.role === "designer" && user.managerId === manager.id
          ).length,
          designers: mapped
            .filter(
              (user) => user.role === "designer" && user.managerId === manager.id
            )
            .map((designer) => ({
              id: designer.id,
              name: designer.name,
              email: designer.email,
              ...(designer.avatar ? { avatar: designer.avatar } : {}),
              ...(designer.title ? { title: designer.title } : {})
            }))
        }));
    },

    async pageOrganizationManagers(pagination) {
      const managerFilter = { active: true, role: "design_manager" };
      const [managerDocuments, total] = await Promise.all([
        UserModel.find(managerFilter)
          .select("+passwordHash")
          .sort({ name: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        UserModel.countDocuments(managerFilter).exec()
      ]);
      const managers = managerDocuments.map(mapUser);
      const designerPages = await Promise.all(
        managers.map(async (manager) => {
          const filter = {
            active: true,
            role: "designer",
            managerId: manager.id
          };
          const [documents, designerTotal] = await Promise.all([
            UserModel.find(filter)
              .select("+passwordHash")
              .sort({ name: 1, _id: 1 })
              .limit(20)
              .lean()
              .exec(),
            UserModel.countDocuments(filter).exec()
          ]);
          return {
            managerId: manager.id,
            designerTotal,
            designers: documents.map(mapUser)
          };
        })
      );
      return {
        items: managers.map<ManagerTreeNode>((manager) => {
          const designerPage = designerPages.find(
            (candidate) => candidate.managerId === manager.id
          )!;
          return {
            id: manager.id,
            name: manager.name,
            email: manager.email,
            ...(manager.avatar ? { avatar: manager.avatar } : {}),
            ...(manager.title ? { title: manager.title } : {}),
            designerTotal: designerPage.designerTotal,
            designers: designerPage.designers.map((designer) => ({
              id: designer.id,
              name: designer.name,
              email: designer.email,
              ...(designer.avatar ? { avatar: designer.avatar } : {}),
              ...(designer.title ? { title: designer.title } : {})
            }))
          };
        }),
        total
      };
    },

    async pageActiveManagers(search, pagination) {
      const query = search.trim();
      const managerFilter: PlainDocument = { active: true, role: "design_manager" };
      if (query.length > 0) {
        const pattern = new RegExp(escapeRegex(query), "i");
        managerFilter.$or = [
          { name: pattern },
          { email: pattern },
          { emailNormalized: pattern }
        ];
      }
      const [documents, total] = await Promise.all([
        UserModel.find(managerFilter)
          .select("+passwordHash")
          .sort({ name: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        UserModel.countDocuments(managerFilter).exec()
      ]);
      return { items: documents.map(mapUser), total };
    },

    async pageActiveDesigners(pagination) {
      const filter = { active: true, role: "designer" };
      const [documents, total] = await Promise.all([
        UserModel.find(filter)
          .select("+passwordHash")
          .sort({ name: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        UserModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapUser), total };
    },

    async pageDesignersForManager(managerId, pagination) {
      const filter = {
        active: true,
        role: "designer",
        managerId
      };
      const [documents, total] = await Promise.all([
        UserModel.find(filter)
          .select("+passwordHash")
          .sort({ name: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        UserModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapUser), total };
    },

    async findTaskById(id) {
      const query = TaskModel.findById(id);
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapTask(document) : null;
    },

    async listTasks(filters) {
      const documents = await TaskModel.find(compactFilter(filters))
        .sort({ projectId: 1, floorId: 1, stageId: 1, order: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapTask);
    },

    async listTasksForProjectIds(projectIds, limit) {
      if (projectIds.length === 0) return [];
      const query = TaskModel.find({ projectId: { $in: projectIds } })
        .sort({ projectId: 1, floorId: 1, stageId: 1, order: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapTask);
    },

    async listTasksForOwnerIds(ownerIds, limit) {
      if (ownerIds.length === 0) return [];
      const query = TaskModel.find({ ownerId: { $in: ownerIds } })
        .sort({ projectId: 1, floorId: 1, stageId: 1, order: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapTask);
    },

    async listFloorsForProjectIds(projectIds) {
      if (projectIds.length === 0) return [];
      const documents = await FloorModel.find({ projectId: { $in: projectIds } })
        .sort({ projectId: 1, order: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapFloor);
    },

    async listKpiTasksForPeriod(ownerIds, periodStartAt, periodEndAt, limit) {
      const query = TaskModel.find(
        kpiTaskFilter(ownerIds, periodStartAt, periodEndAt)
      )
        .sort({ projectId: 1, floorId: 1, stageId: 1, order: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapTask);
    },

    async listWorkflowKpiTasksForPeriod(
      assigneeUserIds,
      periodStartAt,
      periodEndAt,
      limit
    ) {
      if (assigneeUserIds.length === 0) return [];
      const periodStart = date(periodStartAt);
      const periodEnd = date(periodEndAt);
      const query = ProjectWorkflowTaskModel.find({
        assigneeUserId: { $in: assigneeUserIds },
        preparationOnly: { $ne: true },
        $or: [
          { openedAt: { $lte: periodEnd } },
          { completedAt: { $gte: periodStart, $lte: periodEnd } }
        ]
      }).sort({ openedAt: -1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents
        .flatMap((document) => {
          const task = mapWorkflowTaskToKpiRecord(document);
          return task ? [task] : [];
        })
        .filter((task) =>
          new Date(task.plannedStartAt) <= periodEnd &&
          new Date(task.currentDeadlineAt) >= periodStart
        );
    },

    async pageKpiTasksForPeriod(
      ownerIds,
      periodStartAt,
      periodEndAt,
      pagination
    ) {
      const filter = kpiTaskFilter(ownerIds, periodStartAt, periodEndAt);
      const [documents, total] = await Promise.all([
        TaskModel.find(filter)
          .sort({ projectId: 1, floorId: 1, stageId: 1, order: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        TaskModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapTask), total };
    },

    async updateTask(id, expectedVersion, change) {
      const currentQuery = TaskModel.findById(id);
      if (session) currentQuery.session(session);
      const current = await currentQuery.lean().exec();
      if (!current) throw new RepositoryNotFoundError(`Task ${id} was not found.`);
      if ((current.__v ?? 0) + 1 !== expectedVersion) {
        throw new RepositoryConflictError(
          `Task ${id} has version ${(current.__v ?? 0) + 1}, expected ${expectedVersion}.`
        );
      }

      const status = change.status ?? current.status;
      const completedAt =
        status === "completed"
          ? change.completedAt === undefined
            ? current.completedAt
            : change.completedAt
          : null;
      if (status === "completed" && !completedAt) {
        throw new RepositoryConflictError("Completed tasks require completedAt.");
      }

      const set: PlainDocument = {
        ...change,
        status,
        completedAt: completedAt ? date(completedAt) : null
      };
      if (change.currentDeadlineAt) set.currentDeadlineAt = date(change.currentDeadlineAt);
      if (change.latestUpdateAt) set.latestUpdateAt = date(change.latestUpdateAt);

      const updateQuery = TaskModel.findOneAndUpdate(
        { _id: id, __v: expectedVersion - 1 },
        { $set: set, $inc: { __v: 1 } },
        { new: true, runValidators: true }
      );
      if (session) updateQuery.session(session);
      const updated = await updateQuery.lean().exec();
      if (!updated) {
        throw new RepositoryConflictError(`Task ${id} was updated concurrently.`);
      }
      return mapTask(updated);
    },

    async appendTaskEvent(input) {
      const document = await createMongoDocument("Task event", () =>
        createDocument(TaskEventModel, {
          ...input,
          _id: input.id ?? randomUUID(),
          id: undefined,
          occurredAt: date(input.occurredAt),
          createdAt: input.createdAt ? date(input.createdAt) : undefined,
          note: input.note ?? null
        }, session)
      );
      return mapTaskEvent(document.toObject());
    },

    async listTaskEvents(taskId) {
      const documents = await TaskEventModel.find({ taskId })
        .sort({ occurredAt: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapTaskEvent);
    },

    async listRecentTaskEvents(taskIds, limit) {
      if (!taskIds.length || limit <= 0) return [];
      const query = TaskEventModel.find({ taskId: { $in: taskIds } })
        .sort({ occurredAt: -1, _id: -1 })
        .limit(limit);
      if (session) query.session(session);
      const documents = await query.lean().exec();
      return documents.map(mapTaskEvent);
    },

    async pageTaskEvents(taskId, pagination, sort = "asc") {
      const filter = { taskId };
      const direction = sort === "desc" ? -1 : 1;
      const [documents, total] = await Promise.all([
        TaskEventModel.find(filter)
          .sort({ occurredAt: direction, _id: direction })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        TaskEventModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapTaskEvent), total };
    },

    async listKpiTaskEventsForPeriod(
      taskId,
      actorId,
      periodStartAt,
      periodEndAt
    ) {
      const documents = await TaskEventModel.find(
        kpiTaskEventFilter(taskId, actorId, periodStartAt, periodEndAt)
      )
        .sort({ occurredAt: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapTaskEvent);
    },

    async pageKpiTaskEventsForPeriod(
      taskId,
      actorId,
      periodStartAt,
      periodEndAt,
      pagination
    ) {
      const filter = kpiTaskEventFilter(
        taskId,
        actorId,
        periodStartAt,
        periodEndAt
      );
      const [documents, total] = await Promise.all([
        TaskEventModel.find(filter)
          .sort({ occurredAt: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        TaskEventModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapTaskEvent), total };
    },

    async listKpiTaskEventsForTasks(
      taskOwners,
      periodStartAt,
      periodEndAt,
      limit
    ) {
      if (taskOwners.length === 0) return [];
      const events: TaskEventRecord[] = [];
      const pairBatchSize = 100;
      for (
        let offset = 0;
        offset < taskOwners.length;
        offset += pairBatchSize
      ) {
        if (events.length >= limit) break;
        const batch = taskOwners.slice(offset, offset + pairBatchSize);
        const documents = await TaskEventModel.find({
          $or: batch.map((task) => ({
            taskId: task.id,
            actorId: task.ownerId
          })),
          type: { $in: ["status_changed", "progress_changed", "note_added"] },
          occurredAt: { $gte: date(periodStartAt), $lte: date(periodEndAt) }
        })
          .sort({ occurredAt: 1, _id: 1 })
          .limit(limit - events.length)
          .lean()
          .exec();
        events.push(...documents.map(mapTaskEvent));
      }
      return events
        .sort((left, right) =>
          left.occurredAt.localeCompare(right.occurredAt) ||
          left.id.localeCompare(right.id)
        )
        .slice(0, limit);
    },

    async createDesignVersion(input) {
      const document = await createMongoDocument("Design version", () =>
        createDocument(DesignVersionModel, {
          ...designVersionForMongo(input),
          _id: input.id ?? randomUUID()
        }, session)
      );
      return mapDesignVersion(document.toObject());
    },

    async createNextDesignVersion(input) {
      const target = {
        projectId: input.projectId,
        floorId: input.floorId,
        stageId: input.stageId,
        taskId: input.taskId
      };
      const latestQuery = DesignVersionModel.findOne(target)
        .sort({ versionNumber: -1 })
        .select({ versionNumber: 1 })
        .lean();
      if (session) latestQuery.session(session);
      const latest = await latestQuery.exec();
      const baseline = latest?.versionNumber ?? 0;
      const sequenceQuery = DesignVersionSequenceModel.findOneAndUpdate(
        { _id: designVersionSequenceKey(target) },
        [
          {
            $set: {
              nextNumber: {
                $add: [
                  {
                    $max: [
                      { $ifNull: ["$nextNumber", baseline] },
                      baseline
                    ]
                  },
                  1
                ]
              }
            }
          }
        ],
        { upsert: true, new: true, updatePipeline: true }
      );
      if (session) sequenceQuery.session(session);
      const sequence = await sequenceQuery.lean().exec();
      if (!sequence) {
        throw new Error("Design version sequence allocation failed.");
      }
      return repository.createDesignVersion({
        ...input,
        versionNumber: sequence.nextNumber
      });
    },

    async findDesignVersionById(id) {
      const query = DesignVersionModel.findById(id);
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapDesignVersion(document) : null;
    },

    async listDesignVersions(projectId, limit) {
      const query = DesignVersionModel.find({ projectId })
        .sort({ floorId: 1, stageId: 1, versionNumber: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      if (session) query.session(session);
      const documents = await query.lean().exec();
      return documents.map(mapDesignVersion);
    },

    async listDesignVersionsForTaskIds(taskIds, limit) {
      if (taskIds.length === 0) return [];
      const query = DesignVersionModel.find({ taskId: { $in: taskIds } })
        .sort({ taskId: 1, versionNumber: 1, _id: 1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapDesignVersion);
    },

    async listLatestClientVisibleDesignVersions(projectIds) {
      if (!projectIds.length) return [];
      const pipeline: PipelineStage[] = [
        { $match: { projectId: { $in: projectIds }, approvalStatus: "approved", clientVisible: true } },
        { $sort: { projectId: 1 as const, approvedAt: -1 as const, uploadedAt: -1 as const, _id: -1 as const } },
        { $group: { _id: "$projectId", version: { $first: "$$ROOT" } } },
        { $replaceRoot: { newRoot: "$version" } },
        { $sort: { projectId: 1 as const } }
      ];
      const aggregate = DesignVersionModel.aggregate(pipeline);
      if (session) aggregate.session(session);
      return (await aggregate.exec()).map(mapDesignVersion);
    },

    async pageDesignVersions(filters, pagination) {
      const filter = compactFilter(filters);
      const documentsQuery = DesignVersionModel.find(filter)
        .sort({ uploadedAt: 1, _id: 1 })
        .skip(pagination.offset)
        .limit(pagination.limit)
        .lean();
      const countQuery = DesignVersionModel.countDocuments(filter);
      if (session) {
        documentsQuery.session(session);
        countQuery.session(session);
      }
      const [documents, total] = await Promise.all([
        documentsQuery.exec(),
        countQuery.exec()
      ]);
      return { items: documents.map(mapDesignVersion), total };
    },

    async updateDesignVersion(id, change) {
      const set: PlainDocument = { ...change };
      if (change.approvedAt !== undefined) {
        set.approvedAt = change.approvedAt ? date(change.approvedAt) : null;
      }
      const document = await DesignVersionModel.findByIdAndUpdate(
        id,
        { $set: set },
        { new: true, runValidators: true }
      );
      if (session) document.session(session);
      const updated = await document.lean().exec();
      if (!updated) {
        throw new RepositoryNotFoundError(`Design version ${id} was not found.`);
      }
      return mapDesignVersion(updated);
    },

    async enqueueExtractionJob(input) {
      const document = await createMongoDocument("Design extraction job", () =>
        createDocument(
          DesignExtractionJobModel,
          extractionJobForMongo(input),
          session
        )
      );
      return mapExtractionJob(document.toObject());
    },

    async claimExtractionJob(now, leaseExpiresAt) {
      const claimId = randomUUID();
      const query = DesignExtractionJobModel.findOneAndUpdate(
        {
          $or: [
            { status: "queued" },
            { status: "processing", leaseExpiresAt: { $lte: date(now) } }
          ]
        },
        {
          $set: {
            status: "processing",
            startedAt: date(now),
            leaseExpiresAt: date(leaseExpiresAt),
            claimId,
            failureCode: null,
            failureMessage: null
          },
          $inc: { attemptCount: 1 }
        },
        { new: true, sort: { queuedAt: 1, _id: 1 }, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapExtractionJob(document) : null;
    },

    async findOldestClaimableExtractionJob(now) {
      const query = DesignExtractionJobModel.findOne({
        $or: [
          { status: "queued" },
          { status: "processing", leaseExpiresAt: { $lte: date(now) } }
        ]
      }).sort({ queuedAt: 1, _id: 1 });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapExtractionJob(document) : null;
    },

    async claimExtractionJobById(id, now, leaseExpiresAt) {
      const claimId = randomUUID();
      const query = DesignExtractionJobModel.findOneAndUpdate(
        {
          _id: id,
          $or: [
            { status: "queued" },
            { status: "processing", leaseExpiresAt: { $lte: date(now) } }
          ]
        },
        {
          $set: {
            status: "processing",
            startedAt: date(now),
            leaseExpiresAt: date(leaseExpiresAt),
            claimId,
            failureCode: null,
            failureMessage: null
          },
          $inc: { attemptCount: 1 }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapExtractionJob(document) : null;
    },

    async renewExtractionJobLease(id, claimId, now, leaseExpiresAt) {
      const query = DesignExtractionJobModel.findOneAndUpdate(
        {
          _id: id,
          status: "processing",
          claimId,
          leaseExpiresAt: { $gt: date(now) }
        },
        {
          $set: {
            leaseExpiresAt: date(leaseExpiresAt),
            updatedAt: date(now)
          }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) await throwExtractionJobClaimError(id, session);
      return mapExtractionJob(document);
    },

    async completeExtractionJob(id, claimId, completedAt) {
      const query = DesignExtractionJobModel.findByIdAndUpdate(
        {
          _id: id,
          status: "processing",
          claimId,
          leaseExpiresAt: { $gt: date(completedAt) }
        },
        {
          $set: {
            status: "designer_review",
            completedAt: date(completedAt),
            leaseExpiresAt: null,
            claimId: null,
            failureCode: null,
            failureMessage: null
          }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) {
        await throwExtractionJobClaimError(id, session);
      }
      return mapExtractionJob(document);
    },

    async failExtractionJob(id, claimId, failureCode, failureMessage, completedAt) {
      const query = DesignExtractionJobModel.findByIdAndUpdate(
        {
          _id: id,
          status: "processing",
          claimId,
          leaseExpiresAt: { $gt: date(completedAt) }
        },
        {
          $set: {
            status: "processing_failed",
            completedAt: date(completedAt),
            leaseExpiresAt: null,
            claimId: null,
            failureCode,
            failureMessage
          }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) {
        await throwExtractionJobClaimError(id, session);
      }
      return mapExtractionJob(document);
    },

    async findExtractionJobById(id) {
      const query = DesignExtractionJobModel.findById(id);
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapExtractionJob(document) : null;
    },

    async findExtractionJobByVersionId(designVersionId) {
      const query = DesignExtractionJobModel.findOne({ designVersionId });
      if (session) query.session(session);
      const document = await query.lean().exec();
      return document ? mapExtractionJob(document) : null;
    },

    async listSourcePages(designVersionId) {
      const query = DesignSourcePageModel.find({ designVersionId })
        .sort({ pageNumber: 1, _id: 1 })
        .lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapSourcePage);
    },

    async findSourcePageById(id) {
      const query = DesignSourcePageModel.findById(id).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapSourcePage(document) : null;
    },

    async replaceExtractionDraft(input) {
      if (!session) {
        await repository.runInTransaction((transaction) =>
          transaction.replaceExtractionDraft(input)
        );
        return;
      }

      const jobQuery = DesignExtractionJobModel.findOne({
        _id: input.jobId
      }).lean();
      jobQuery.session(session);
      const job = await jobQuery.exec();
      if (!job) {
        throw new RepositoryNotFoundError(`Design extraction job ${input.jobId} was not found.`);
      }
      if (job.designVersionId !== input.designVersionId) {
        throw new RepositoryConflictError("Extraction job does not match the draft version.");
      }
      if (job.workerResultId === input.workerResultId) return;
      if (
        job.status !== "processing" ||
        job.claimId !== input.claimId ||
        job.leaseExpiresAt === null ||
        date(job.leaseExpiresAt).getTime() <= date(input.processedAt).getTime()
      ) {
        throw new RepositoryConflictError("Extraction job claim is no longer current.");
      }
      validateExtractionDraft(input);

      const sectionsQuery = DesignSectionModel.find({
        designVersionId: input.designVersionId
      })
        .select("_id")
        .lean();
      sectionsQuery.session(session);
      const existingSections = await sectionsQuery.exec();
      const sectionIds = existingSections.map(idOf);
      const reviewedRevisionQuery = DesignSectionRevisionModel.exists({
        sectionId: { $in: sectionIds },
        reviewStatus: { $ne: "draft" }
      });
      reviewedRevisionQuery.session(session);
      if (await reviewedRevisionQuery.exec()) {
        throw new RepositoryConflictError(
          "Reviewed section revisions cannot be replaced by extraction output."
        );
      }
      const deletePages = DesignSourcePageModel.deleteMany({
        designVersionId: input.designVersionId
      });
      const deleteSections = DesignSectionModel.deleteMany({
        designVersionId: input.designVersionId
      });
      const deleteRevisions = DesignSectionRevisionModel.deleteMany({
        sectionId: { $in: sectionIds }
      });
      deletePages.session(session);
      deleteSections.session(session);
      deleteRevisions.session(session);
      await Promise.all([deletePages.exec(), deleteSections.exec(), deleteRevisions.exec()]);

      for (const page of input.sourcePages) {
        await createMongoDocument("Design source page", () =>
          createDocument(DesignSourcePageModel, sourcePageForMongo(page), session)
        );
      }
      for (const { section, revision } of input.sections) {
        await createMongoDocument("Design section", () =>
          createDocument(DesignSectionModel, sectionForMongo(section), session)
        );
        await createMongoDocument("Design section revision", () =>
          createDocument(
            DesignSectionRevisionModel,
            sectionRevisionForMongo(revision),
            session
          )
        );
      }
      if (job) {
        const update = DesignExtractionJobModel.updateOne(
          { _id: job._id },
          { $set: { workerResultId: input.workerResultId } }
        );
        update.session(session);
        await update.exec();
      }
    },

    async listDesignSections(designVersionId) {
      const query = DesignSectionModel.find({ designVersionId })
        .sort({ createdAt: 1, _id: 1 })
        .lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapSection);
    },

    async findDesignSectionById(id) {
      const query = DesignSectionModel.findById(id).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapSection(document) : null;
    },

    async listSectionRevisions(sectionId) {
      const query = DesignSectionRevisionModel.find({ sectionId })
        .sort({ revisionNumber: 1 })
        .lean();
      if (session) query.session(session);
      return (await query.exec()).map(mapSectionRevision);
    },

    async findSectionRevisionById(id) {
      const query = DesignSectionRevisionModel.findById(id).lean();
      if (session) query.session(session);
      const document = await query.exec();
      return document ? mapSectionRevision(document) : null;
    },

    async createManualSection(input) {
      const document = await createMongoDocument("Design section", () =>
        createDocument(
          DesignSectionModel,
          sectionForMongo({ ...input, source: "manual" }),
          session
        )
      );
      return mapSection(document.toObject());
    },

    async updateDraftSection(id, change, expected) {
      if (!session) {
        return repository.runInTransaction((transaction) =>
          transaction.updateDraftSection(id, change, expected)
        );
      }
      const revisionQuery = DesignSectionRevisionModel.findOne({ sectionId: id })
        .sort({ revisionNumber: -1 })
        .lean();
      if (session) revisionQuery.session(session);
      const latestRevision = await revisionQuery.exec();
      const statuses = expected?.statuses ?? ["draft"];
      if (
        !latestRevision ||
        !statuses.includes(latestRevision.reviewStatus) ||
        (expected && latestRevision.revisionNumber !== expected.revisionNumber)
      ) {
        throw new RepositoryConflictError("Only sections with a draft latest revision can be edited.");
      }
      const guardQuery = DesignSectionRevisionModel.updateOne(
        {
          _id: latestRevision._id,
          revisionNumber: latestRevision.revisionNumber,
          reviewStatus: { $in: statuses }
        },
        { $set: { label: latestRevision.label } }
      );
      guardQuery.session(session);
      const guarded = await guardQuery.exec();
      if (guarded.matchedCount !== 1) {
        throw new RepositoryConflictError("Only sections with a draft latest revision can be edited.");
      }
      const query = DesignSectionModel.findOneAndUpdate(
        {
          _id: id,
          ...(expected?.active === undefined ? {} : { active: expected.active })
        },
        { $set: change },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) {
        if (expected) {
          throw new RepositoryConflictError("The design section changed before the update completed.");
        }
        throw new RepositoryNotFoundError(`Design section ${id} was not found.`);
      }
      return mapSection(document);
    },

    async createSectionRevision(input) {
      const sectionQuery = DesignSectionModel.exists({ _id: input.sectionId });
      if (session) sectionQuery.session(session);
      if (!(await sectionQuery.exec())) {
        throw new RepositoryNotFoundError(`Design section ${input.sectionId} was not found.`);
      }
      const document = await createMongoDocument("Design section revision", () =>
        createDocument(
          DesignSectionRevisionModel,
          sectionRevisionForMongo(input),
          session
        )
      );
      return mapSectionRevision(document.toObject());
    },

    async retryExtractionJob(id, queuedAt) {
      const query = DesignExtractionJobModel.findOneAndUpdate(
        { _id: id, status: "processing_failed" },
        {
          $set: {
            status: "queued",
            queuedAt: date(queuedAt),
            startedAt: null,
            completedAt: null,
            leaseExpiresAt: null,
            failureCode: null,
            failureMessage: null,
            claimId: null,
            updatedAt: date(queuedAt)
          }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) throw new RepositoryConflictError("Only failed extraction jobs can be retried.");
      return mapExtractionJob(document);
    },

    async recoverFailedExtractionJob(id, recoveredAt) {
      const query = DesignExtractionJobModel.findOneAndUpdate(
        { _id: id, status: "processing_failed" },
        {
          $set: {
            status: "designer_review",
            completedAt: date(recoveredAt),
            failureCode: null,
            failureMessage: null,
            updatedAt: date(recoveredAt)
          }
        },
        { new: true, runValidators: true }
      );
      if (session) query.session(session);
      const document = await query.lean().exec();
      if (!document) {
        throw new RepositoryConflictError("Only failed extraction jobs can use manual recovery.");
      }
      return mapExtractionJob(document);
    },

    async submitDesignSectionDrafts(designVersionId, submittedAt) {
      if (!session) {
        return repository.runInTransaction((transaction) =>
          transaction.submitDesignSectionDrafts(designVersionId, submittedAt)
        );
      }
      const sectionsQuery = DesignSectionModel.find({ designVersionId, active: true }).lean();
      sectionsQuery.session(session);
      const sections = await sectionsQuery.exec();
      if (sections.length === 0) {
        throw new RepositoryConflictError("At least one active section is required.");
      }
      let submittedCount = 0;
      for (const section of sections) {
        const revisionQuery = DesignSectionRevisionModel.findOne({ sectionId: idOf(section) })
          .sort({ revisionNumber: -1 })
          .lean();
        revisionQuery.session(session);
        const revision = await revisionQuery.exec();
        if (!revision || revision.reviewStatus === "rejected") {
          throw new RepositoryConflictError("Every active section must have an eligible draft.");
        }
        if (revision.reviewStatus === "approved" || revision.reviewStatus === "submitted") continue;
        const update = DesignSectionRevisionModel.updateOne(
          { _id: revision._id, reviewStatus: "draft" },
          { $set: { reviewStatus: "submitted", submittedAt: date(submittedAt) } }
        );
        update.session(session);
        const result = await update.exec();
        if (result.matchedCount !== 1) {
          throw new RepositoryConflictError("Every active section must have an eligible draft.");
        }
        submittedCount += 1;
      }
      if (submittedCount === 0) {
        throw new RepositoryConflictError("At least one draft section is required.");
      }
      const jobUpdate = DesignExtractionJobModel.updateOne(
        { designVersionId },
        { $set: { status: "submitted", updatedAt: date(submittedAt) } }
      );
      jobUpdate.session(session);
      const result = await jobUpdate.exec();
      if (result.matchedCount !== 1) {
        throw new RepositoryNotFoundError("Design extraction job was not found.");
      }
      return submittedCount;
    },

    async decideSubmittedSectionRevision(
      revisionId,
      expectedRevisionNumber,
      decision,
      reviewerId,
      comment,
      reviewedAt
    ) {
      if (!session) {
        return repository.runInTransaction((transaction) =>
          transaction.decideSubmittedSectionRevision(
            revisionId,
            expectedRevisionNumber,
            decision,
            reviewerId,
            comment,
            reviewedAt
          )
        );
      }
      const revisionUpdate = DesignSectionRevisionModel.findOneAndUpdate(
        {
          _id: revisionId,
          revisionNumber: expectedRevisionNumber,
          reviewStatus: "submitted"
        },
        {
          $set: {
            reviewStatus: decision,
            reviewerId,
            reviewedAt: date(reviewedAt),
            rejectionComment: decision === "rejected" ? comment : null
          }
        },
        { new: true, runValidators: true }
      );
      revisionUpdate.session(session);
      const revision = await revisionUpdate.lean().exec();
      if (!revision) {
        const exists = DesignSectionRevisionModel.exists({ _id: revisionId });
        exists.session(session);
        if (!(await exists.exec())) {
          throw new RepositoryNotFoundError("Design section revision was not found.");
        }
        throw new RepositoryConflictError("The submitted section revision changed.");
      }
      const sectionQuery = DesignSectionModel.findById(revision.sectionId).lean();
      sectionQuery.session(session);
      const section = await sectionQuery.exec();
      if (!section) {
        throw new RepositoryNotFoundError("Design section was not found.");
      }
      const activeSectionsQuery = DesignSectionModel.find({
        designVersionId: section.designVersionId,
        active: true
      }).lean();
      activeSectionsQuery.session(session);
      const activeSections = await activeSectionsQuery.exec();
      const latestReviewable = [];
      for (const activeSection of activeSections) {
        const latestQuery = DesignSectionRevisionModel.findOne({
          sectionId: idOf(activeSection),
          reviewStatus: { $ne: "draft" }
        }).sort({ revisionNumber: -1 }).lean();
        latestQuery.session(session);
        const latest = await latestQuery.exec();
        if (!latest) {
          throw new RepositoryConflictError("Every active section must have a submitted revision.");
        }
        latestReviewable.push(latest);
      }
      const approved = latestReviewable.filter((item) => item.reviewStatus === "approved").length;
      const rejected = latestReviewable.filter((item) => item.reviewStatus === "rejected").length;
      const awaitingReview = latestReviewable.length - approved - rejected;
      const extractionStatus = rejected > 0
        ? "changes_requested" as const
        : approved === latestReviewable.length
          ? "approved" as const
          : "submitted" as const;
      const jobUpdate = DesignExtractionJobModel.updateOne(
        { designVersionId: section.designVersionId },
        { $set: { status: extractionStatus, updatedAt: date(reviewedAt) } }
      );
      jobUpdate.session(session);
      const jobResult = await jobUpdate.exec();
      if (jobResult.matchedCount !== 1) {
        throw new RepositoryNotFoundError("Design extraction job was not found.");
      }
      return {
        revision: mapSectionRevision(revision),
        extractionStatus,
        progress: {
          approved,
          rejected,
          awaitingReview,
          total: latestReviewable.length
        }
      };
    },

    async createEvaluation(input) {
      const document = await createMongoDocument("Evaluation", () =>
        createDocument(EvaluationModel, {
          ...input,
          _id: input.id ?? randomUUID(),
          id: undefined,
          revisionOf: input.revisionOf ?? null,
          periodStartAt: date(input.periodStartAt),
          periodEndAt: date(input.periodEndAt),
          createdAt: input.createdAt ? date(input.createdAt) : undefined
        }, session)
      );
      return mapEvaluation(document.toObject());
    },

    async listEvaluationsForSubject(subjectUserId) {
      const documents = await EvaluationModel.find({ subjectUserId })
        .sort({ createdAt: -1, _id: -1 })
        .lean()
        .exec();
      return documents.map(mapEvaluation);
    },

    async listEvaluationsForSubjectIds(subjectUserIds, limit) {
      if (subjectUserIds.length === 0) return [];
      const query = EvaluationModel.find({
        subjectUserId: { $in: subjectUserIds }
      })
        .sort({ createdAt: -1, _id: -1 });
      if (limit !== undefined) query.limit(limit);
      const documents = await query.lean().exec();
      return documents.map(mapEvaluation);
    },

    async pageEvaluationsForSubject(subjectUserId, pagination) {
      const filter = { subjectUserId };
      const [documents, total] = await Promise.all([
        EvaluationModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        EvaluationModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapEvaluation), total };
    },

    async appendAuditEvent(input) {
      const document = await createMongoDocument("Audit event", () =>
        createDocument(AuditEventModel, {
          ...input,
          _id: input.id ?? randomUUID(),
          id: undefined,
          occurredAt: date(input.occurredAt),
          createdAt: input.createdAt ? date(input.createdAt) : undefined,
          reason: input.reason ?? null
        }, session)
      );
      return mapAuditEvent(document.toObject());
    },

    async listAuditEvents(filters) {
      const documents = await AuditEventModel.find(auditFilter(filters))
        .sort(filters.sort === "desc" ? { occurredAt: -1, _id: -1 } : { occurredAt: 1, _id: 1 })
        .lean()
        .exec();
      return documents.map(mapAuditEvent);
    },

    async pageAuditEvents(filters, pagination) {
      const filter = auditFilter(filters);
      const [documents, total] = await Promise.all([
        AuditEventModel.find(filter)
          .sort(filters.sort === "desc" ? { occurredAt: -1, _id: -1 } : { occurredAt: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        AuditEventModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(mapAuditEvent), total };
    }
  };
  return repository;
}

async function createDocument(
  model: Model<any>,
  input: PlainDocument,
  session?: ClientSession
) {
  if (!session) return model.create(input);
  const documents = await model.create([input], { session });
  return documents[0]!;
}

async function createMongoDocument<T>(
  label: string,
  create: () => Promise<T>
): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new RepositoryConflictError(`${label} already exists.`);
    }
    throw error;
  }
}

async function runAuthorizationWrite<T>(
  session: ClientSession | undefined,
  label: string,
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!session && isMongoDuplicateKeyError(error)) {
      throw new RepositoryConflictError(`${label} already exists.`);
    }
    throw error;
  }
}

function accessRequestForMongo(input: NewAccessRequest, id: string): PlainDocument {
  return {
    _id: id,
    requesterId: input.requesterId,
    projectId: input.projectId,
    module: input.module,
    reason: input.reason.trim(),
    status: "pending",
    reviewerId: null,
    decisionReason: null,
    decisionFingerprint: null,
    approvedGrantId: null,
    reviewedAt: null,
    __v: 0,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function projectAccessGrantForMongo(
  input: NewProjectAccessGrant,
  id: string
): PlainDocument {
  return {
    _id: id,
    projectId: input.projectId,
    userId: input.userId,
    module: input.module,
    source: input.source,
    accessRequestId: input.accessRequestId,
    grantedById: input.grantedById,
    active: true,
    grantedAt: date(input.grantedAt),
    revokedAt: null,
    revokedById: null,
    revocationReason: null,
    __v: 0,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function userInvitationForMongo(input: UserInvitationRecord): PlainDocument {
  return {
    authority: input.authority ?? null,
    generationReceipt: input.generationReceipt ?? null,
    _id: input.id,
    name: invitationNameSchema.parse(input.name),
    email: invitationEmailSchema.parse(input.email),
    emailNormalized: normalizeInvitationEmail(input.email),
    role: input.role,
    vendorId: input.role === "vendor" ? input.vendorId : null,
    mobile: normalizeInvitationMobile(input.mobile),
    location: normalizeUserLocation(input.location),
    ...readUserLanguages(input),
    tokenHash: input.tokenHash,
    tokenGeneration: input.tokenGeneration,
    issuedAt: date(input.issuedAt),
    expiresAt: date(input.expiresAt),
    status: input.status,
    invitedById: input.invitedById,
    tokenIssuedById: input.tokenIssuedById,
    tokenIssuerVersion: input.tokenIssuerVersion,
    acceptedUserId: input.acceptedUserId,
    acceptedAt: input.acceptedAt ? date(input.acceptedAt) : null,
    revokedById: input.revokedById,
    revokedAt: input.revokedAt ? date(input.revokedAt) : null,
    supersededByInvitationId: input.supersededByInvitationId,
    supersededAt: input.supersededAt ? date(input.supersededAt) : null,
    deliveryStatus: input.deliveryStatus,
    deliveryAttemptedAt: input.deliveryAttemptedAt
      ? date(input.deliveryAttemptedAt)
      : null,
    sentAt: input.sentAt ? date(input.sentAt) : null,
    deliveryFailureCode: input.deliveryFailureCode,
    __v: 0,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function passwordResetForMongo(
  input: PasswordResetRequestRecord
): PlainDocument {
  return {
    _id: input.id,
    userId: input.userId,
    userVersion: input.userVersion,
    sessionVersion: input.sessionVersion,
    tokenHash: input.tokenHash,
    tokenGeneration: input.tokenGeneration,
    issuedAt: date(input.issuedAt),
    expiresAt: date(input.expiresAt),
    status: input.status,
    supersededByResetId: input.supersededByResetId,
    supersededAt: input.supersededAt ? date(input.supersededAt) : null,
    completedAt: input.completedAt ? date(input.completedAt) : null,
    deliveryStatus: input.deliveryStatus,
    deliveryAttemptedAt: input.deliveryAttemptedAt
      ? date(input.deliveryAttemptedAt)
      : null,
    sentAt: input.sentAt ? date(input.sentAt) : null,
    deliveryFailureCode: input.deliveryFailureCode,
    version: input.version,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

async function validateAccessRequestCandidate(candidate: PlainDocument) {
  await new AccessRequestModel(candidate).validate();
}

async function validateProjectAccessGrantCandidate(candidate: PlainDocument) {
  await new ProjectAccessGrantModel(candidate).validate();
}

function accessRequestFilter(filters: AccessRequestFilters): PlainDocument {
  return compactFilter({ status: filters.status, module: filters.module });
}

async function pageAccessRequests(
  filter: PlainDocument,
  pagination: { limit: number; offset: number },
  session?: ClientSession
) {
  const documentsQuery = AccessRequestModel.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(pagination.offset)
    .limit(pagination.limit);
  const countQuery = AccessRequestModel.countDocuments(filter);
  if (session) {
    documentsQuery.session(session);
    countQuery.session(session);
  }
  const [documents, total] = await Promise.all([
    documentsQuery.lean().exec(),
    countQuery.exec()
  ]);
  return { items: documents.map(mapAccessRequest), total };
}

async function pageUserInvitations(
  filters: UserInvitationFilters,
  pagination: { limit: number; offset: number },
  now: string,
  session?: ClientSession
) {
  const initialMatch: PlainDocument = {};
  if (filters.status === undefined) initialMatch.status = "pending";
  if (filters.role !== undefined) initialMatch.role = filters.role;
  if (filters.deliveryStatus !== undefined) {
    initialMatch.deliveryStatus = filters.deliveryStatus;
  }
  if (filters.search?.trim()) {
    const search = new RegExp(escapeRegex(filters.search.trim()), "i");
    initialMatch.$or = [{ name: search }, { email: search }];
  }

  const nowDate = date(now);
  const pipeline: PlainDocument[] = [];
  if (Object.keys(initialMatch).length > 0) {
    pipeline.push({ $match: initialMatch });
  }
  pipeline.push(
    {
      $lookup: {
        from: UserModel.collection.name,
        let: { issuerId: "$tokenIssuedById" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", "$$issuerId"] }
            }
          },
          { $project: { _id: 1, active: 1, role: 1, version: 1, profileVersionOffset: 1 } },
          { $limit: 1 }
        ],
        as: "issuerRows"
      }
    },
    {
      $set: {
        issuer: { $arrayElemAt: ["$issuerRows", 0] }
      }
    },
    {
      $set: {
        issuerVersion: { $subtract: [{ $ifNull: ["$issuer.version", 1] }, { $ifNull: ["$issuer.profileVersionOffset", 0] }] },
        issuerMatches: {
          $and: [
            { $eq: ["$issuer.active", true] },
            { $eq: [{ $ifNull: ["$issuer.deletedAt", null] }, null] },
            { $eq: ["$issuer.role", "super_admin"] },
            {
              $eq: [
                { $subtract: [{ $ifNull: ["$issuer.version", 1] }, { $ifNull: ["$issuer.profileVersionOffset", 0] }] },
                "$tokenIssuerVersion"
              ]
            }
          ]
        }
      }
    },
    {
      $set: {
        tokenValidity: {
          $switch: {
            branches: [
              {
                case: { $ne: ["$status", "pending"] },
                then: "unavailable"
              },
              { case: { $not: ["$issuerMatches"] }, then: "invalidated" },
              { case: { $lte: ["$expiresAt", nowDate] }, then: "expired" }
            ],
            default: "current"
          }
        },
        presentationStatus: {
          $switch: {
            branches: [
              { case: { $eq: ["$status", "accepted"] }, then: "accepted" },
              { case: { $eq: ["$status", "revoked"] }, then: "revoked" },
              {
                case: { $eq: ["$status", "superseded"] },
                then: "superseded"
              },
              { case: { $lte: ["$expiresAt", nowDate] }, then: "expired" },
              {
                case: { $eq: ["$deliveryStatus", "failed"] },
                then: "delivery_failed"
              }
            ],
            default: "pending"
          }
        },
        version: { $add: [{ $ifNull: ["$__v", 0] }, 1] }
      }
    }
  );
  if (filters.status !== undefined) {
    pipeline.push({ $match: { presentationStatus: filters.status } });
  }
  pipeline.push(
    {
      $lookup: {
        from: UserModel.collection.name,
        let: { invitationEmail: "$emailNormalized" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$emailNormalized", "$$invitationEmail"] }
            }
          },
          { $project: { _id: 1 } },
          { $limit: 1 }
        ],
        as: "claimedUsers"
      }
    },
    {
      $lookup: {
        from: ProjectModel.collection.name,
        let: { invitationEmail: "$emailNormalized" },
        pipeline: [
          {
            $match: {
              clientId: null,
              $expr: {
                $eq: ["$clientEmailNormalized", "$$invitationEmail"]
              }
            }
          },
          { $project: { _id: 1 } },
          { $limit: 1 }
        ],
        as: "reservedProjects"
      }
    },
    {
      $set: {
        emailClaimedOrReserved: {
          $or: [
            { $gt: [{ $size: "$claimedUsers" }, 0] },
            { $gt: [{ $size: "$reservedProjects" }, 0] }
          ]
        }
      }
    },
    {
      $set: {
        currentLinkAvailable: {
          $and: [
            { $eq: ["$tokenValidity", "current"] },
            { $not: ["$emailClaimedOrReserved"] }
          ]
        },
        availableActions: {
          $switch: {
            branches: [
              {
                case: { $ne: ["$status", "pending"] },
                then: []
              },
              {
                case: "$emailClaimedOrReserved",
                then: ["revoke"]
              }
            ],
            default: ["resend", "revoke"]
          }
        }
      }
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $facet: {
        items: [
          { $skip: pagination.offset },
          { $limit: pagination.limit },
          {
            $lookup: {
              from: UserModel.collection.name,
              localField: "invitedById",
              foreignField: "_id",
              pipeline: [
                { $project: { _id: 1, name: 1, email: { $ifNull: ["$archivedEmail", "$email"] }, role: 1 } },
                { $limit: 1 }
              ],
              as: "inviterRows"
            }
          },
          {
            $set: {
              inviter: { $arrayElemAt: ["$inviterRows", 0] }
            }
          },
          {
            $set: {
              invitedBy: {
                id: "$inviter._id",
                name: "$inviter.name",
                email: "$inviter.email",
                role: "$inviter.role"
              }
            }
          },
          {
            $project: {
              _id: 1,
              name: 1,
              email: 1,
              role: 1,
              vendorId: 1,
              authority: 1,
              emailClaimedOrReserved: 1,
              status: 1,
              mobile: 1,
              location: 1,
              languagesKnown: 1,
              preferredLanguage: 1,
              tokenValidity: 1,
              presentationStatus: 1,
              currentLinkAvailable: 1,
              availableActions: 1,
              invitedBy: 1,
              issuedAt: 1,
              expiresAt: 1,
              deliveryStatus: 1,
              deliveryAttemptedAt: 1,
              sentAt: 1,
              version: 1,
              createdAt: 1,
              updatedAt: 1
            }
          }
        ],
        count: [{ $count: "total" }]
      }
    }
  );
  const aggregate = UserInvitationModel.aggregate(
    pipeline as PipelineStage[]
  );
  if (session) aggregate.session(session);
  const [result] = await aggregate.exec();
  const items: UserInvitationAdminRecord[] = [];
  for (const row of (result?.items ?? []) as PlainDocument[]) {
      const presented = mapUserInvitationAdmin(row);
      if (!row.authority) { items.push(presented); continue; }
      const authority = row.authority;
      const source = await (authority.kind === "procurement_vendor" ? readProcurementVendorInvitationSource : readVendorWorkInvitationSource)(authority.sourceIntentId, session);
      const matches = ["vendor_work_order", "procurement_vendor"].includes(authority.kind) && row.role === "vendor" && authority.vendorId === row.vendorId && source !== null && source.vendorId === authority.vendorId && invitationEmailSchema.safeParse(source.email).success && normalizeInvitationEmail(source.email) === authority.emailNormalized && normalizeInvitationEmail(row.email) === authority.emailNormalized;
      const tokenValidity = row.status !== "pending" ? "unavailable" : !matches ? "invalidated" : new Date(row.expiresAt).getTime() <= Date.parse(now) ? "expired" : "current";
      items.push({ ...presented, tokenValidity, currentLinkAvailable: tokenValidity === "current" && !row.emailClaimedOrReserved, availableActions: row.status !== "pending" ? [] : !matches || row.emailClaimedOrReserved ? ["revoke"] : ["resend", "revoke"] } as UserInvitationAdminRecord);
  }
  return {
    items,
    total: result?.count?.[0]?.total ?? 0
  };
}

function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

async function throwExtractionJobClaimError(id: string, session?: ClientSession): Promise<never> {
  const query = DesignExtractionJobModel.exists({ _id: id });
  if (session) query.session(session);
  if (!(await query.exec())) {
    throw new RepositoryNotFoundError(`Design extraction job ${id} was not found.`);
  }
  throw new RepositoryConflictError("Extraction job claim is no longer current.");
}

function compactFilter(value: object): PlainDocument {
  return Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined)
  );
}

function designVersionSequenceKey(target: {
  projectId: string;
  floorId: string;
  stageId: string;
  taskId: string | null;
}) {
  return [
    target.projectId,
    target.floorId,
    target.stageId,
    target.taskId ?? "-"
  ]
    .map(encodeURIComponent)
    .join(":");
}

function kpiTaskFilter(
  ownerIds: string[],
  periodStartAt: string,
  periodEndAt: string
): PlainDocument {
  const periodStart = date(periodStartAt);
  const periodEnd = date(periodEndAt);
  return {
    ownerId: { $in: ownerIds },
    $or: [
      {
        plannedStartAt: { $lte: periodEnd },
        currentDeadlineAt: { $gte: periodStart }
      },
      { completedAt: { $gte: periodStart, $lte: periodEnd } }
    ]
  };
}

function kpiTaskEventFilter(
  taskId: string,
  actorId: string,
  periodStartAt: string,
  periodEndAt: string
): PlainDocument {
  return {
    taskId,
    actorId,
    type: { $in: ["status_changed", "progress_changed", "note_added"] },
    occurredAt: {
      $gte: date(periodStartAt),
      $lte: date(periodEndAt)
    }
  };
}

function auditFilter(filters: AuditFilters): PlainDocument {
  const filter = compactFilter({
    actorId: filters.actorId,
    entityType: filters.entityType,
    entityId: filters.entityId
  });
  if (filters.entityIds !== undefined) filter.entityId = { $in: filters.entityIds };
  if (
    filters.visibleActorIds !== undefined ||
    filters.visibleTaskIds !== undefined
  ) {
    filter.$or = [
      { actorId: { $in: filters.visibleActorIds ?? [] } },
      {
        entityType: "task",
        entityId: { $in: filters.visibleTaskIds ?? [] }
      }
    ];
  }
  return filter;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function date(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

function iso(value: string | Date): string {
  return date(value).toISOString();
}

function nullableIso(value: string | Date | null | undefined): string | null {
  return value === null || value === undefined ? null : iso(value);
}

function approvedAdminEstimateBaseline(
  estimate: PlainDocument,
  rounds: readonly PlainDocument[]
): AdminProjectApprovedEstimateBaseline | null {
  if (estimate.status !== "client_approved") return null;
  const currentVersion = Number(estimate.version);
  const reference = currentEstimationApproval(estimate);
  if (isCollaborativeEstimate(estimate) && !reference) approvedBaselineConflict();
  const estimateVersion = reference?.estimateVersion ?? (Number.isSafeInteger(currentVersion) && currentVersion > 1
    ? currentVersion - 1
    : 1);
  const approvedRounds = rounds.filter((round) =>
    round.status === "approved" && round.decision === "approve"
  );
  if (reference && approvedRounds.length === 0) approvedBaselineConflict();
  if (approvedRounds.length > 0) {
    const matchingRounds = approvedRounds.filter(
      (round) => Number(round.estimateVersion) === estimateVersion && (!reference || String(round._id) === reference.reviewRoundId)
    );
    if (matchingRounds.length !== 1) approvedBaselineConflict();
    const approvedRound = matchingRounds[0]!;
    const baseline = {
      estimateVersion,
      reviewRoundId: idOf(approvedRound),
      subtotal: Number(approvedRound.estimateSnapshot?.subtotal),
      gst: Number(approvedRound.estimateSnapshot?.gst),
      total: Number(approvedRound.estimateSnapshot?.total),
      ...(approvedRound.estimateSnapshot?.subtotalPaise == null ? {} : { subtotalPaise: approvedRound.estimateSnapshot.subtotalPaise }),
      ...(approvedRound.estimateSnapshot?.gstPaise == null ? {} : { gstPaise: approvedRound.estimateSnapshot.gstPaise }),
      ...(approvedRound.estimateSnapshot?.totalPaise == null ? {} : { totalPaise: approvedRound.estimateSnapshot.totalPaise }),
      ...(approvedRound.estimateSnapshot?.roundOffPaise === undefined ? {} : { roundOffPaise: approvedRound.estimateSnapshot.roundOffPaise }),
      decisionAt: nullableIso(approvedRound.decidedAt),
      decisionSource: approvedRound.decisionSource ?? null
    };
    assertApprovedBaselineMoney(baseline);
    return baseline;
  }
  const baseline = {
    estimateVersion,
    reviewRoundId: null,
    subtotal: Number(estimate.subtotal),
    gst: Number(estimate.gst),
    total: Number(estimate.total),
    ...(estimate.subtotalPaise == null ? {} : { subtotalPaise: estimate.subtotalPaise }),
    ...(estimate.gstPaise == null ? {} : { gstPaise: estimate.gstPaise }),
    ...(estimate.totalPaise == null ? {} : { totalPaise: estimate.totalPaise }),
    ...(estimate.roundOffPaise === undefined ? {} : { roundOffPaise: estimate.roundOffPaise }),
    decisionAt: nullableIso(estimate.clientDecisionAt),
    decisionSource: null
  };
  assertApprovedBaselineMoney(baseline);
  return baseline;
}

function assertApprovedBaselineMoney(
  baseline: Pick<AdminProjectApprovedEstimateBaseline, "subtotal" | "gst" | "total" | "subtotalPaise" | "gstPaise" | "totalPaise" | "roundOffPaise">
): void {
  try {
    projectFinanceBaseline({
      subtotalRupees: baseline.subtotal,
      gstRupees: baseline.gst,
      totalRupees: baseline.total,
      ...(baseline.subtotalPaise === undefined ? {} : { subtotalPaise: baseline.subtotalPaise }),
      ...(baseline.gstPaise === undefined ? {} : { gstPaise: baseline.gstPaise }),
      ...(baseline.totalPaise === undefined ? {} : { totalPaise: baseline.totalPaise }),
      ...(baseline.roundOffPaise === undefined ? {} : { roundOffPaise: baseline.roundOffPaise })
    });
  } catch {
    throw new ApiError(
      409,
      "ESTIMATE_APPROVAL_BASELINE_INVALID",
      "The approved Estimate snapshot contains invalid financial values."
    );
  }
}

function approvedBaselineConflict(): never {
  throw new ApiError(
    409,
    "ESTIMATE_APPROVAL_BASELINE_CONFLICT",
    "The approved Estimate does not have exactly one matching approval snapshot."
  );
}

function requiredEstimateTimelineIso(value: unknown): string {
  const timestamp = value instanceof Date ? value : new Date(value as never);
  if (Number.isNaN(timestamp.getTime())) {
    throw new ApiError(
      409,
      "ESTIMATE_TIMELINE_INVALID",
      "The Estimate timeline is incomplete or invalid."
    );
  }
  return timestamp.toISOString();
}

function idOf(document: PlainDocument): string {
  return String(document._id);
}

function mapUser(document: PlainDocument): UserRecord {
  return {
    id: idOf(document),
    name: document.name,
    email: document.deletedAt && document.archivedEmail ? String(document.archivedEmail) : document.email,
    emailNormalized: document.emailNormalized ?? normalizeEmail(document.email),
    ...(document.archivedEmail ? { archivedEmail: String(document.archivedEmail) } : {}),
    ...(document.archivedEmailNormalized ? { archivedEmailNormalized: String(document.archivedEmailNormalized) } : {}),
    ...(document.emailReleasedAt ? { emailReleasedAt: iso(document.emailReleasedAt) } : {}),
    ...(document.emailReleasedForInvitationId ? { emailReleasedForInvitationId: String(document.emailReleasedForInvitationId) } : {}),
    mobile: document.mobile ?? null,
    address: document.address ?? null,
    location: document.location ?? null,
    ...readUserLanguages(document),
    passwordHash: document.passwordHash,
    role: document.role,
    ...(typeof document.vendorId === "string" ? { vendorId: document.vendorId } : {}),
    active: document.active,
    ...(document.deletedAt ? { deletedAt: iso(document.deletedAt) } : {}),
    ...(document.deletedById ? { deletedById: String(document.deletedById) } : {}),
    accountKind:
      document.accountKind === "development_demo" ? "development_demo" : "standard",
    version: document.version ?? 1,
    sessionVersion: document.sessionVersion ?? 1,
    profileVersionOffset: document.profileVersionOffset ?? 0,
    managerId: document.managerId ?? null,
    authorizedClientIds: [...(document.authorizedClientIds ?? [])],
    ...(document.avatar ? { avatar: document.avatar } : {}),
    ...(document.title ? { title: document.title } : {}),
    ...(document.profilePhoto?.storageKey
      ? {
          profilePhoto: {
            storageKey: String(document.profilePhoto.storageKey),
            version: Number(document.profilePhoto.version),
            updatedAt: iso(document.profilePhoto.updatedAt)
          }
        }
      : {}),
    ...(typeof document.profilePhotoRevision === "number"
      ? { profilePhotoRevision: document.profilePhotoRevision }
      : {}),
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function profilePhotoRevisionFilter(expectedRevision: number): PlainDocument {
  return expectedRevision === 0
    ? { $or: [{ profilePhotoRevision: 0 }, { profilePhotoRevision: { $exists: false } }] }
    : { profilePhotoRevision: expectedRevision };
}

function mapPasswordReset(document: PlainDocument): PasswordResetRequestRecord {
  return {
    id: idOf(document),
    userId: String(document.userId),
    userVersion: Number(document.userVersion),
    sessionVersion: Number(document.sessionVersion),
    tokenHash: document.tokenHash ?? null,
    tokenGeneration: Number(document.tokenGeneration),
    issuedAt: iso(document.issuedAt),
    expiresAt: iso(document.expiresAt),
    status: document.status,
    supersededByResetId: document.supersededByResetId ?? null,
    supersededAt: nullableIso(document.supersededAt),
    completedAt: nullableIso(document.completedAt),
    deliveryStatus: document.deliveryStatus,
    deliveryAttemptedAt: nullableIso(document.deliveryAttemptedAt),
    sentAt: nullableIso(document.sentAt),
    deliveryFailureCode: document.deliveryFailureCode ?? null,
    version: Number(document.version ?? 1),
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapUserInvitation(document: PlainDocument): UserInvitationRecord {
  return {
    ...(document.authority ? { authority: document.authority } : {}),
    ...(document.generationReceipt ? { generationReceipt: document.generationReceipt } : {}),
    id: idOf(document),
    name: document.name,
    email: document.email,
    emailNormalized:
      document.emailNormalized ?? normalizeInvitationEmail(document.email),
    role: document.role,
    ...(document.role === "vendor" ? { vendorId: document.vendorId ?? null } : {}),
    mobile: document.mobile,
    location: document.location ?? null,
    ...readUserLanguages(document),
    tokenHash: document.tokenHash ?? null,
    tokenGeneration: document.tokenGeneration,
    issuedAt: iso(document.issuedAt),
    expiresAt: iso(document.expiresAt),
    status: document.status,
    invitedById: document.invitedById,
    tokenIssuedById: document.tokenIssuedById,
    tokenIssuerVersion: document.tokenIssuerVersion,
    acceptedUserId: document.acceptedUserId ?? null,
    acceptedAt: nullableIso(document.acceptedAt),
    revokedById: document.revokedById ?? null,
    revokedAt: nullableIso(document.revokedAt),
    supersededByInvitationId: document.supersededByInvitationId ?? null,
    supersededAt: nullableIso(document.supersededAt),
    deliveryStatus: document.deliveryStatus,
    deliveryAttemptedAt: nullableIso(document.deliveryAttemptedAt),
    sentAt: nullableIso(document.sentAt),
    deliveryFailureCode: document.deliveryFailureCode ?? null,
    version: (document.__v ?? 0) + 1,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapUserInvitationAdmin(
  document: PlainDocument
): UserInvitationAdminRecord {
  const invitedBy = document.invitedBy ?? {};
  return {
    id: idOf(document),
    name: document.name,
    email: document.email,
    role: document.role,
    ...(document.role === "vendor" ? { vendorId: document.vendorId ?? null } : {}),
    mobile: document.mobile,
    location: document.location ?? null,
    ...readUserLanguages(document),
    tokenValidity: document.tokenValidity,
    presentationStatus: document.presentationStatus,
    currentLinkAvailable: document.currentLinkAvailable,
    availableActions: [...(document.availableActions ?? [])],
    invitedBy: {
      id: String(invitedBy.id ?? invitedBy._id),
      name: invitedBy.name,
      email: invitedBy.email,
      role: invitedBy.role
    },
    issuedAt: iso(document.issuedAt),
    expiresAt: iso(document.expiresAt),
    deliveryStatus: document.deliveryStatus,
    deliveryAttemptedAt: nullableIso(document.deliveryAttemptedAt),
    sentAt: nullableIso(document.sentAt),
    version: document.version ?? (document.__v ?? 0) + 1,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapAccessRequest(document: PlainDocument): AccessRequestRecord {
  return {
    id: idOf(document),
    requesterId: document.requesterId,
    projectId: document.projectId,
    module: document.module,
    reason: document.reason,
    status: document.status,
    reviewerId: document.reviewerId ?? null,
    decisionReason: document.decisionReason ?? null,
    decisionFingerprint: document.decisionFingerprint ?? null,
    approvedGrantId: document.approvedGrantId ?? null,
    reviewedAt: nullableIso(document.reviewedAt),
    version: (document.__v ?? 0) + 1,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapProjectAccessGrant(document: PlainDocument): ProjectAccessGrantRecord {
  return {
    id: idOf(document),
    projectId: document.projectId,
    userId: document.userId,
    module: document.module,
    source: document.source,
    accessRequestId: document.accessRequestId ?? null,
    grantedById: document.grantedById,
    active: document.active,
    grantedAt: iso(document.grantedAt),
    revokedAt: nullableIso(document.revokedAt),
    revokedById: document.revokedById ?? null,
    revocationReason: document.revocationReason ?? null,
    version: (document.__v ?? 0) + 1,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapProject(document: PlainDocument): ProjectRecord {
  return {
    ...(document.executionTiming ? { executionTiming: document.executionTiming } : {}),
    id: idOf(document),
    ...([2, 3].includes(document.estimationWorkflowVersion) ? {
      estimationWorkflowVersion: document.estimationWorkflowVersion as 2 | 3,
      estimateRequirementsVersion: Number(document.estimateRequirementsVersion ?? 0),
      estimationFenceEpoch: Number(document.estimationFenceEpoch ?? 0)
    } : {}),
    ...(Array.isArray(document.designWorkflowStages) ? {
      designWorkflowStages: document.designWorkflowStages.map((stage: PlainDocument) => ({
        id: String(stage.id), type: stage.type, name: stage.name, order: stage.order
      }))
    } : {}),
    name: document.name,
    nameVersion: document.nameVersion ?? 1,
    clientId: document.clientId ?? null,
    clientName: document.clientName ?? "",
    clientEmail: document.clientEmail ?? "",
    clientEmailNormalized:
      document.clientEmailNormalized ?? normalizeEmail(document.clientEmail ?? ""),
    clientMobile: document.clientMobile ?? "",
    clientAddress: document.clientAddress ?? "",
    initiatingDesignerId:
      document.initiatingDesignerId == null ? null : String(document.initiatingDesignerId),
    assignedEstimatorId:
      document.assignedEstimatorId == null ? null : String(document.assignedEstimatorId),
    primaryDesignerId: document.primaryDesignerId == null ? null : String(document.primaryDesignerId),
    secondaryDesignerIds: Array.isArray(document.secondaryDesignerIds) ? document.secondaryDesignerIds.map(String) : [],
    designTeamVersion: Number(document.designTeamVersion ?? 0),
    assignedDesignerIds: Array.isArray(document.assignedDesignerIds)
      ? document.assignedDesignerIds.map(String)
      : [],
    managerId: document.managerId == null ? null : String(document.managerId),
    programManagerId: document.programManagerId == null ? null : String(document.programManagerId),
    procurementIdentityVersion: Number(document.procurementIdentityVersion ?? 1),
    status: document.status,
    location: document.location,
    cityName: document.cityName ?? null,
    cityKey: document.cityKey ?? null,
    plannedStartAt: iso(document.plannedStartAt),
    plannedEndAt: typeof document.plannedEndAt === "string" ? document.plannedEndAt : document.plannedEndAt instanceof Date && Number.isFinite(document.plannedEndAt.getTime()) ? document.plannedEndAt.toISOString() : null,
    ...(document.plannedEndProvenance ? { plannedEndProvenance: structuredClone(document.plannedEndProvenance) } : {}),
    actualStartAt: nullableIso(document.actualStartAt),
    actualEndAt: nullableIso(document.actualEndAt),
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function leadForMongo(input: LeadRecord): PlainDocument {
  return { ...input, id: undefined, health: leadHealthForMongo(input.health), floorPlan: leadFloorPlanForMongo(input.floorPlan), stageEnteredAt: input.stageEnteredAt ? date(input.stageEnteredAt) : null, nextActionAt: date(input.nextActionAt), targetHandoverAt: input.targetHandoverAt ? date(input.targetHandoverAt) : null, latestActivityAt: input.latestActivityAt ? date(input.latestActivityAt) : null, createdAt: date(input.createdAt), updatedAt: date(input.updatedAt) };
}
function leadChangeForMongo(change: Record<string, unknown>): PlainDocument {
  return { ...change, ...(change.health !== undefined ? { health: leadHealthForMongo(change.health as LeadHealth | null) } : {}), ...(change.floorPlan !== undefined ? { floorPlan: leadFloorPlanForMongo(change.floorPlan as LeadFloorPlanRecord | null) } : {}), ...(change.stageEnteredAt ? { stageEnteredAt: date(change.stageEnteredAt as string) } : {}), nextActionAt: change.nextActionAt ? date(change.nextActionAt as string) : undefined, targetHandoverAt: change.targetHandoverAt ? date(change.targetHandoverAt as string) : change.targetHandoverAt, latestActivityAt: change.latestActivityAt ? date(change.latestActivityAt as string) : change.latestActivityAt };
}
/** One page of lead documents, by last update or by health (scored first, lowest score first; then unscored, Nurture, closed). */
async function pageLeadDocuments(filter: PlainDocument, sort: "health" | "updated" | undefined, pagination: { offset: number; limit: number }): Promise<PlainDocument[]> {
  if (sort !== "health") {
    return LeadModel.find(filter).select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).sort({ updatedAt: -1, _id: -1 }).skip(pagination.offset).limit(pagination.limit).lean().exec();
  }
  return LeadModel.aggregate([
    { $match: filter },
    { $addFields: { healthOrderRank: { $switch: { branches: [
      { case: { $in: ["$stage", [...CLOSED_LEAD_STAGES]] }, then: 3 },
      { case: { $eq: ["$stage", "nurture"] }, then: 2 },
      { case: { $ne: [{ $ifNull: ["$health.score", null] }, null] }, then: 0 }
    ], default: 1 } }, healthOrderScore: { $ifNull: ["$health.score", 0] } } },
    { $sort: { healthOrderRank: 1, healthOrderScore: 1, updatedAt: -1, _id: -1 } },
    { $skip: pagination.offset }, { $limit: pagination.limit },
    { $project: { healthOrderRank: 0, healthOrderScore: 0 } }
  ]).exec();
}
function leadHealthForMongo(input: LeadHealth | null | undefined): PlainDocument | null {
  return input ? { ...input, bandSince: date(input.bandSince), calculatedAt: date(input.calculatedAt) } : null;
}
function mapLeadHealth(document: PlainDocument | null | undefined): LeadHealth | null {
  return document ? { score: document.score, band: document.band,
    factors: { sla: document.factors.sla, frequency: document.factors.frequency, interactionType: document.factors.interactionType, progress: document.factors.progress },
    bandSince: iso(document.bandSince), progressBasis: document.progressBasis, calculatedAt: iso(document.calculatedAt) } : null;
}
function mapHistoricalDeal(document: PlainDocument): HistoricalDealRecord {
  return { id: idOf(document), outcome: document.outcome, source: document.source, budgetBand: document.budgetBand ?? null, propertyType: document.propertyType,
    stageDates: Object.fromEntries(Object.entries(document.stageDates ?? {}).filter(([, value]) => typeof value === "string")) as HistoricalDealRecord["stageDates"],
    closedDate: document.closedDate, lostReason: document.lostReason ?? null, dealValuePaise: document.dealValuePaise ?? null,
    enteredById: document.enteredById, createdAt: iso(document.createdAt), updatedAt: iso(document.updatedAt) };
}
function leadFloorPlanForMongo(input: LeadFloorPlanRecord | null | undefined): PlainDocument | null {
  return input ? { ...input, uploadedAt: date(input.uploadedAt) } : null;
}
function mapLeadFloorPlan(document: PlainDocument | null | undefined): LeadFloorPlanRecord | null {
  return document ? { storageKey: document.storageKey, fileName: document.fileName, mimeType: document.mimeType, sizeBytes: document.sizeBytes, uploadedById: document.uploadedById, uploadedAt: iso(document.uploadedAt) } : null;
}
function leadActivityForMongo(input: LeadActivityRecord): PlainDocument {
  return { ...input, id: undefined, nextActionAt: input.nextActionAt ? date(input.nextActionAt) : null, occurredAt: date(input.occurredAt), createdAt: date(input.createdAt) };
}
function leadStageTransitionForMongo(input: LeadStageTransitionRecord): PlainDocument {
  return { ...input, id: undefined, occurredAt: date(input.occurredAt), createdAt: date(input.createdAt) };
}
function mapLeadStageTransition(document: PlainDocument): LeadStageTransitionRecord {
  return { id: idOf(document), leadId: document.leadId, fromStage: document.fromStage ?? null, toStage: document.toStage, occurredAt: iso(document.occurredAt), actorId: document.actorId, source: document.source, activityId: document.activityId ?? null, createdAt: iso(document.createdAt) };
}
function mapLead(document: PlainDocument): LeadRecord {
  return { ...readProjectInitiationMetadata(document), projectNumber: readProjectNumber(document.projectNumber), id: idOf(document), projectId: document.projectId == null ? null : String(document.projectId), ownerId: document.ownerId == null ? null : String(document.ownerId), clientName: document.clientName, clientEmail: document.clientEmail, clientMobile: document.clientMobile, projectName: document.projectName, location: document.location,
    cityName: document.cityName ?? null, cityKey: document.cityKey ?? null, propertyType: document.propertyType, budgetMin: document.budgetMin ?? null, budgetMax: document.budgetMax ?? null, source: document.source, stage: document.stage, nextAction: document.nextAction, nextActionAt: iso(document.nextActionAt), builder: document.builder ?? null, areaSqft: document.areaSqft ?? null, targetHandoverAt: nullableIso(document.targetHandoverAt), notes: document.notes ?? null, latestActivityAt: nullableIso(document.latestActivityAt),
    floorPlan: mapLeadFloorPlan(document.floorPlan),
    health: mapLeadHealth(document.health),
    stageEnteredAt: nullableIso(document.stageEnteredAt), lostReason: document.lostReason ?? null, competitorName: document.competitorName ?? null, nextActionSource: document.nextActionSource ?? null,
    createdAt: iso(document.createdAt), updatedAt: iso(document.updatedAt) };
}
function mapLeadActivity(document: PlainDocument): LeadActivityRecord {
  return { id: idOf(document), leadId: document.leadId, actorId: document.actorId, type: document.type, note: document.note ?? null, occurredAt: iso(document.occurredAt), createdAt: iso(document.createdAt),
    outcome: document.outcome ?? null, nextActionType: document.nextActionType ?? null, nextActionAt: nullableIso(document.nextActionAt), stageBefore: document.stageBefore ?? null, stageAfter: document.stageAfter ?? null, lostReason: document.lostReason ?? null, competitorName: document.competitorName ?? null };
}

function mapFloor(document: PlainDocument): FloorRecord {
  return {
    id: idOf(document),
    projectId: document.projectId,
    name: document.name,
    number: document.number,
    order: document.order,
    progress: document.progress,
    plannedStartAt: iso(document.plannedStartAt),
    plannedEndAt: iso(document.plannedEndAt),
    actualStartAt: nullableIso(document.actualStartAt),
    actualEndAt: nullableIso(document.actualEndAt),
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapStage(document: PlainDocument): DesignStageRecord {
  return {
    id: idOf(document),
    projectId: document.projectId,
    floorId: document.floorId,
    ...(document.workflowStageId !== undefined ? { workflowStageId: document.workflowStageId == null ? null : String(document.workflowStageId) } : {}),
    name: document.name,
    type: document.type,
    order: document.order,
    dependencyStageIds: [...document.dependencyStageIds],
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapTask(document: PlainDocument): TaskRecord {
  const base = {
    id: idOf(document),
    projectId: document.projectId,
    floorId: document.floorId,
    stageId: document.stageId,
    title: document.title,
    description: document.description,
    order: document.order,
    ownerId: document.ownerId,
    plannedStartAt: iso(document.plannedStartAt),
    originalDeadlineAt: iso(document.originalDeadlineAt),
    currentDeadlineAt: iso(document.currentDeadlineAt),
    plannedEffort: document.plannedEffort ?? null,
    progress: document.progress,
    dependencyTaskIds: [...document.dependencyTaskIds],
    latestUpdateAt: nullableIso(document.latestUpdateAt),
    ...(document.wasYellow === undefined ? {} : { wasYellow: document.wasYellow }),
    ...(document.approvalVersion === undefined
      ? {}
      : { approvalVersion: document.approvalVersion }),
    ...(document.approvalStatus === undefined
      ? {}
      : { approvalStatus: document.approvalStatus }),
    ...(document.revisionCount === undefined
      ? {}
      : { revisionCount: document.revisionCount }),
    ...(document.hasReview === undefined ? {} : { hasReview: document.hasReview }),
    ...(document.updateEvents === undefined
      ? {}
      : {
          updateEvents: document.updateEvents.map((event: PlainDocument) => ({
            occurredAt: iso(event.occurredAt)
          }))
        }),
    version: (document.__v ?? 0) + 1,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };

  return document.status === "completed"
    ? {
        ...base,
        status: "completed",
        completedAt: iso(document.completedAt)
      }
    : {
        ...base,
        status: document.status,
        completedAt: null
      };
}

/*
 * Presents a ProjectWorkflowTask in TaskRecord shape so the KPI scores design
 * and operational work through one path. Rows created before the KPI rollout
 * carry no dueAt/plannedEffort, so both fall back to the standard turnaround
 * for the task kind rather than dropping the task from the report.
 */
function mapWorkflowTaskToKpiRecord(document: PlainDocument): TaskRecord | null {
  if (document.preparationOnly === true) return null;
  const kind = String(document.kind) as ProjectWorkflowTaskKind;
  const openedAt = new Date(document.openedAt);
  const schedule = WORKFLOW_TASK_SCHEDULE[kind];
  const deadline = document.dueAt
    ? iso(document.dueAt)
    : iso(workflowTaskDueAt(kind, openedAt));
  const base = {
    id: idOf(document),
    projectId: document.projectId,
    floorId: "",
    stageId: "",
    title: document.title,
    description: document.description ?? "",
    order: 0,
    ownerId: document.assigneeUserId ?? "",
    plannedStartAt: iso(document.openedAt),
    originalDeadlineAt: deadline,
    currentDeadlineAt: deadline,
    plannedEffort: document.plannedEffort ?? schedule?.plannedEffort ?? null,
    progress: document.progress ?? 0,
    dependencyTaskIds: [],
    latestUpdateAt: nullableIso(document.updatedAt),
    version: document.version ?? 1,
    createdAt: iso(document.createdAt ?? document.openedAt),
    updatedAt: iso(document.updatedAt ?? document.openedAt)
  };

  return document.status === "completed"
    ? {
        ...base,
        status: "completed" as const,
        completedAt: iso(document.completedAt ?? document.updatedAt)
      }
    : {
        ...base,
        status: document.status === "in_progress" ? ("in_progress" as const) : ("not_started" as const),
        completedAt: null
      };
}

function mapTaskEvent(document: PlainDocument): TaskEventRecord {
  return {
    id: idOf(document),
    taskId: document.taskId,
    actorId: document.actorId,
    type: document.type,
    occurredAt: iso(document.occurredAt),
    from: structuredClone(document.from),
    to: structuredClone(document.to),
    note: document.note ?? null,
    createdAt: iso(document.createdAt)
  };
}

function mapDesignVersion(document: PlainDocument): DesignVersionRecord {
  return {
    id: idOf(document),
    projectId: document.projectId,
    floorId: document.floorId,
    stageId: document.stageId,
    taskId: document.taskId ?? null,
    versionNumber: document.versionNumber,
    originalFilename: document.originalFilename,
    storedFileReference: document.storedFileReference,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    uploaderId: document.uploaderId,
    uploadedAt: iso(document.uploadedAt),
    approvalStatus: document.approvalStatus,
    reviewerId: document.reviewerId ?? null,
    approvedAt: nullableIso(document.approvedAt),
    clientVisible: document.clientVisible,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapExtractionJob(document: PlainDocument): DesignExtractionJobRecord {
  return {
    id: idOf(document),
    designVersionId: document.designVersionId,
    status: document.status,
    attemptCount: document.attemptCount,
    queuedAt: iso(document.queuedAt),
    nextAttemptAt:
      document.nextAttemptAt === null || document.nextAttemptAt === undefined
        ? (document.status === "queued" ? iso(document.queuedAt) : null)
        : iso(document.nextAttemptAt),
    claimGeneration:
      Number.isSafeInteger(document.claimGeneration) &&
      document.claimGeneration >= 0
        ? document.claimGeneration
        : 0,
    startedAt: nullableIso(document.startedAt),
    completedAt: nullableIso(document.completedAt),
    leaseExpiresAt: nullableIso(document.leaseExpiresAt),
    failureCode: document.failureCode ?? null,
    failureMessage: document.failureMessage ?? null,
    claimId: document.claimId ?? null,
    workerResultId: document.workerResultId ?? null,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapSourcePage(document: PlainDocument): DesignSourcePageRecord {
  return {
    id: idOf(document),
    designVersionId: document.designVersionId,
    pageNumber: document.pageNumber,
    renderedFileReference: document.renderedFileReference,
    width: document.width,
    height: document.height,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapSection(document: PlainDocument): DesignSectionRecord {
  return {
    id: idOf(document),
    designVersionId: document.designVersionId,
    sourcePageId: document.sourcePageId,
    label: document.label,
    active: document.active,
    source: document.source,
    ocrConfidence: document.ocrConfidence ?? null,
    createdAt: iso(document.createdAt),
    updatedAt: iso(document.updatedAt)
  };
}

function mapSectionRevision(document: PlainDocument): DesignSectionRevisionRecord {
  return {
    id: idOf(document),
    sectionId: document.sectionId,
    revisionNumber: document.revisionNumber,
    sourcePageId: document.sourcePageId,
    crop: structuredClone(document.crop),
    croppedFileReference: document.croppedFileReference,
    label: document.label,
    reviewStatus: document.reviewStatus,
    submittedAt: nullableIso(document.submittedAt),
    reviewerId: document.reviewerId ?? null,
    reviewedAt: nullableIso(document.reviewedAt),
    rejectionComment: document.rejectionComment ?? null,
    createdAt: iso(document.createdAt)
  };
}

function validateExtractionDraft(input: import("./types.js").ExtractionDraftReplacement) {
  const pageIds = new Set<string>();
  const pageNumbers = new Set<number>();
  for (const page of input.sourcePages) {
    if (
      page.designVersionId !== input.designVersionId ||
      pageIds.has(page.id) ||
      pageNumbers.has(page.pageNumber)
    ) {
      throw new RepositoryConflictError("Extraction source pages are inconsistent.");
    }
    pageIds.add(page.id);
    pageNumbers.add(page.pageNumber);
  }
  const sectionIds = new Set<string>();
  const revisionIds = new Set<string>();
  for (const { section, revision } of input.sections) {
    if (
      section.designVersionId !== input.designVersionId ||
      section.source !== "ocr" ||
      !section.active ||
      !pageIds.has(section.sourcePageId) ||
      sectionIds.has(section.id) ||
      revisionIds.has(revision.id) ||
      revision.sectionId !== section.id ||
      revision.sourcePageId !== section.sourcePageId ||
      revision.revisionNumber !== 1 ||
      revision.reviewStatus !== "draft" ||
      revision.label !== section.label ||
      revision.submittedAt !== null ||
      revision.reviewerId !== null ||
      revision.reviewedAt !== null ||
      revision.rejectionComment !== null
    ) {
      throw new RepositoryConflictError("Extraction section proposal is inconsistent.");
    }
    sectionIds.add(section.id);
    revisionIds.add(revision.id);
  }
}

function mapEvaluation(document: PlainDocument): EvaluationRecord {
  return {
    id: idOf(document),
    subjectUserId: document.subjectUserId,
    evaluatorUserId: document.evaluatorUserId,
    evaluatorRole: document.evaluatorRole,
    periodStartAt: iso(document.periodStartAt),
    periodEndAt: iso(document.periodEndAt),
    score: document.score,
    comments: document.comments,
    revisionOf: document.revisionOf ?? null,
    createdAt: iso(document.createdAt)
  };
}

function mapAuditEvent(document: PlainDocument): AuditEventRecord {
  return {
    id: idOf(document),
    actorId: document.actorId,
    action: document.action,
    entityType: document.entityType,
    entityId: document.entityId,
    occurredAt: iso(document.occurredAt),
    oldValues: structuredClone(document.oldValues),
    newValues: structuredClone(document.newValues),
    reason: document.reason ?? null,
    createdAt: iso(document.createdAt)
  };
}

function projectForMongo(input: ProjectRecord): PlainDocument {
  return {
    ...input,
    id: undefined,
    plannedStartAt: date(input.plannedStartAt),
    plannedEndAt: input.plannedEndAt ? date(input.plannedEndAt) : null,
    actualStartAt: input.actualStartAt ? date(input.actualStartAt) : null,
    actualEndAt: input.actualEndAt ? date(input.actualEndAt) : null,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function floorForMongo(input: FloorRecord): PlainDocument {
  return {
    ...input,
    id: undefined,
    plannedStartAt: date(input.plannedStartAt),
    plannedEndAt: date(input.plannedEndAt),
    actualStartAt: input.actualStartAt ? date(input.actualStartAt) : null,
    actualEndAt: input.actualEndAt ? date(input.actualEndAt) : null,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function taskForMongo(input: TaskRecord): PlainDocument {
  return {
    ...input,
    id: undefined,
    version: undefined,
    plannedStartAt: date(input.plannedStartAt),
    originalDeadlineAt: date(input.originalDeadlineAt),
    currentDeadlineAt: date(input.currentDeadlineAt),
    completedAt: input.completedAt ? date(input.completedAt) : null,
    latestUpdateAt: input.latestUpdateAt ? date(input.latestUpdateAt) : null,
    updateEvents: input.updateEvents?.map((event) => ({
      occurredAt: date(event.occurredAt)
    })),
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function designVersionForMongo(input: NewDesignVersion): PlainDocument {
  return {
    ...input,
    id: undefined,
    uploadedAt: date(input.uploadedAt),
    approvedAt: input.approvedAt ? date(input.approvedAt) : null,
    createdAt: input.createdAt ? date(input.createdAt) : undefined,
    updatedAt: input.updatedAt ? date(input.updatedAt) : undefined
  };
}

function extractionJobForMongo(input: NewDesignExtractionJob): PlainDocument {
  return {
    ...input,
    _id: input.id,
    id: undefined,
    queuedAt: date(input.queuedAt),
    nextAttemptAt:
      input.nextAttemptAt === null
        ? null
        : input.nextAttemptAt !== undefined
          ? date(input.nextAttemptAt)
          : input.status === "queued"
            ? date(input.queuedAt)
            : null,
    claimGeneration: input.claimGeneration ?? 0,
    startedAt: input.startedAt ? date(input.startedAt) : null,
    completedAt: input.completedAt ? date(input.completedAt) : null,
    leaseExpiresAt: input.leaseExpiresAt ? date(input.leaseExpiresAt) : null,
    claimId: input.claimId ?? null,
    workerResultId: input.workerResultId ?? null,
    createdAt: input.createdAt ? date(input.createdAt) : undefined,
    updatedAt: input.updatedAt ? date(input.updatedAt) : undefined
  };
}

function sourcePageForMongo(input: DesignSourcePageRecord): PlainDocument {
  return {
    ...input,
    _id: input.id,
    id: undefined,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function sectionForMongo(input: DesignSectionRecord): PlainDocument {
  return {
    ...input,
    _id: input.id,
    id: undefined,
    createdAt: date(input.createdAt),
    updatedAt: date(input.updatedAt)
  };
}

function sectionRevisionForMongo(input: DesignSectionRevisionRecord): PlainDocument {
  return {
    ...input,
    _id: input.id,
    id: undefined,
    submittedAt: input.submittedAt ? date(input.submittedAt) : null,
    reviewedAt: input.reviewedAt ? date(input.reviewedAt) : null,
    createdAt: date(input.createdAt)
  };
}

function mapProjectClientInvitation(row: PlainDocument): ProjectClientInvitationRecord {
  const { _id, ...fields } = row;
  return { ...fields, id: String(_id) } as ProjectClientInvitationRecord;
}
