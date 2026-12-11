import type { PipelineStage } from "mongoose";
import type { ProcurementDashboard, ProcurementDashboardProject, ProcurementDashboardStage, ProcurementPipelineStage } from "../contracts/procurement-dashboard.js";
import type { ChatActor } from "../contracts/project-chat.js";
import type { ProjectStatusSummary } from "../contracts/project-status.js";
import { DESIGN_STAGE_TYPES } from "../domain/design-workflow.js";
import { emptyDesignWorkflowState } from "../domain/design-workflow-state.js";
import { lcAddDays, lcLocalDate } from "../domain/procurement-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { AuditEventModel } from "../models/AuditEvent.js";
import { ClientSignoffPaymentReceiptModel } from "../models/ClientSignoffPaymentReceipt.js";
import { ProcurementInspectionVisitModel } from "../models/ProcurementInspectionVisit.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { RepositoryConflictError, type AppRepository, type ProjectRecord } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import { projectInitialPayment } from "./design-workflow-state.service.js";
import type { ProcurementProjectDto, ProcurementService } from "./procurement.service.js";
import type { ProjectStatusService } from "./project-status.service.js";
import { readEligibleSignoffReceipt } from "./signoff-payments.service.js";

const timezone = "Asia/Kolkata";
const pipelineStages = ["estimation", "estimation_approval", "design_approval", "initial_payment"] satisfies ProcurementPipelineStage[];
const pipelineLabels: Record<ProcurementPipelineStage, string> = {
  estimation: "Estimation", estimation_approval: "Estimation approval",
  design_approval: "Design approval", initial_payment: "Initial client payment"
};
const taskLabels: Record<string, string> = {
  open: "Procurement ready", in_progress: "Procurement in progress", completed: "Procurement complete"
};
const taskStageKeys: Record<string, ProcurementDashboardStage> = {
  open: "procurement_ready", in_progress: "procurement_in_progress", completed: "procurement_complete"
};
const dashboardStageLabels: Record<ProcurementDashboardStage, string> = {
  procurement_ready: "Procurement ready", design_approval: "Design approval", purchase_order: "Purchase order",
  estimation: "Estimation", estimation_approval: "Estimation approval", initial_payment: "Initial client payment",
  procurement_in_progress: "Procurement in progress", procurement_complete: "Procurement complete",
  completed: "Completed", needs_review: "Needs review", other: "Other stages"
};
const designStages = new Set<string>(DESIGN_STAGE_TYPES);
const pageSize = 100;
const maxConcurrentProjectReads = 4;

function dashboardWeeks(now: Date) {
  const today = lcLocalDate(now, timezone);
  return Array.from({ length: 4 }, (_, index) => ({
    startsOn: lcAddDays(today, index * 7 - 27),
    endsOn: lcAddDays(today, index * 7 - 21)
  }));
}

type Week = ReturnType<typeof dashboardWeeks>[number];
interface ActivityRollup { _id: string; latest: Date; week0: number; week1: number; week2: number; week3: number; }
interface Activity { latest: Date; issued: boolean; weeks: boolean[]; }

function groupActivity(projectKey: string, dateKey: string, weeks: readonly Week[]): PipelineStage.Group {
  const fields = Object.fromEntries(weeks.map(({ startsOn, endsOn }, index) => [`week${index}`, {
    $max: { $cond: [
      { $and: [
        { $gte: [dateKey, new Date(`${startsOn}T00:00:00+05:30`)] },
        { $lt: [dateKey, new Date(`${lcAddDays(endsOn, 1)}T00:00:00+05:30`)] }
      ] }, 1, 0
    ] }
  }]));
  return { $group: { _id: projectKey, latest: { $max: dateKey }, ...fields } };
}

async function readDashboardActivity(projectIds: string[], weeks: Week[], now: Date): Promise<Map<string, Activity>> {
  if (!projectIds.length) return new Map();
  const [events, orders, visits] = await Promise.all([
    AuditEventModel.aggregate<ActivityRollup>([
      { $match: { "newValues.projectId": { $in: projectIds }, occurredAt: { $lte: now }, $or: [
        { action: { $in: ["procurement_basket_award_submitted", "procurement_basket_work_order_issued",
          "project_purchase_order_issued", "project_purchase_order_request_issued"] } },
        // A legacy approval could issue work in the same transaction. The audit result distinguishes it from ready-to-issue approvals.
        { action: "project_purchase_order_decided", "newValues.decision": "approve", "newValues.approvedTotalPaise": { $type: "number" } },
        { action: "project_purchase_order_request_decided", "newValues.decision": "approve", "newValues.approvedOrderIds.0": { $exists: true } }
      ] } },
      groupActivity("$newValues.projectId", "$occurredAt", weeks)
    ]),
    ProjectPurchaseOrderModel.aggregate<ActivityRollup>([
      { $match: { projectId: { $in: projectIds }, approvedRevisionId: { $type: "string" }, approvedAt: { $type: "date", $lte: now } } },
      groupActivity("$projectId", "$approvedAt", weeks)
    ]),
    ProcurementInspectionVisitModel.aggregate<ActivityRollup>([
      { $match: { projectId: { $in: projectIds }, isOriginal: true, recordedAt: { $lte: now } } },
      groupActivity("$projectId", "$recordedAt", weeks)
    ])
  ]);
  const activity = new Map<string, Activity>();
  for (const row of [...events, ...visits, ...orders]) {
    const flags = [row.week0, row.week1, row.week2, row.week3];
    const existing = activity.get(row._id);
    const latest = existing && existing.latest > row.latest ? existing.latest : row.latest;
    activity.set(row._id, {
      latest, issued: false,
      weeks: flags.map((flag, index) => Boolean(flag || existing?.weeks[index]))
    });
  }
  for (const { _id } of orders) activity.get(_id)!.issued = true;
  return activity;
}

async function assignedProjects(repository: AppRepository, actor: ChatActor, now: Date): Promise<ProjectRecord[]> {
  const user = await repository.findUserById(actor.id);
  if (!user || !user.active || user.deletedAt || user.role !== actor.role || actor.sessionVersion !== (user.sessionVersion ?? 1) ||
    !Number.isFinite(actor.expiresAt) || actor.expiresAt * 1_000 <= now.getTime()) {
    throw new ApiError(401, "INVALID_TOKEN", "Authentication token is no longer valid.");
  }
  if (user.role !== "procurement") throw new ApiError(403, "FORBIDDEN", "This operation is not available to your role.");
  const projects = new Map<string, ProjectRecord>();
  for (let offset = 0; ; offset += pageSize) {
    const page = await repository.pageProjectsForUserRead(user, { offset, limit: pageSize });
    for (const project of page.items) projects.set(project.id, project);
    if (offset + pageSize >= page.total || page.items.length < pageSize) return [...projects.values()];
  }
}

function stageFromStatus(status: ProjectStatusSummary): ProcurementPipelineStage | null {
  switch (status.currentStage?.key) {
    case "estimate_preparation":
    case "estimate_submission": return "estimation";
    case "estimate_internal_review":
    case "estimate_approval": return "estimation_approval";
    case "initial_payment": return "initial_payment";
    default: return status.currentStage && designStages.has(status.currentStage.key) ? "design_approval" : null;
  }
}

function isEstimationStage(stage: ProcurementPipelineStage | null): boolean {
  return stage === "estimation" || stage === "estimation_approval";
}

function needsSourceReview(status: ProjectStatusSummary): boolean {
  return status.state === "unavailable" ||
    (status.designSignoff?.state === "source_issue" && !isEstimationStage(stageFromStatus(status)));
}

interface PaymentSubject { projectId: string; signerId: string; sourceDigest: string; estimateId: string | null; }

function paymentSubject(project: ProjectRecord, summary: ProjectStatusSummary): PaymentSubject | null {
  const signoff = summary.designSignoff;
  if (!signoff?.source || !signoff.clientSignoff || !project.clientId || signoff.clientSignoff.signerId !== project.clientId) return null;
  return { projectId: project.id, signerId: project.clientId, sourceDigest: signoff.source.sourceDigest, estimateId: signoff.estimateId };
}

async function readVerifiedPayments(subjects: PaymentSubject[]): Promise<Set<string>> {
  if (!subjects.length) return new Set();
  const exact = await ClientSignoffPaymentReceiptModel.find({ status: "verified", $or: subjects.map(({ estimateId: _, ...proof }) => proof) })
    .select({ _id: 0, projectId: 1 }).lean();
  return new Set(exact.map(row => String(row.projectId)));
}

async function hasSettledEarlierPayment(subject: PaymentSubject): Promise<boolean> {
  // The existing receipt reader accepts carried-forward receipts only when the current total is already settled.
  // Its exact match may be pending, so confirm verification explicitly before treating it as received.
  const receiptId = await readEligibleSignoffReceipt(subject.projectId, subject.signerId, subject.sourceDigest, subject.estimateId);
  return Boolean(receiptId && await ClientSignoffPaymentReceiptModel.exists({
    _id: receiptId, projectId: subject.projectId, signerId: subject.signerId, status: "verified"
  }));
}

type ReadStatus = { project: ProjectRecord; summary: ProjectStatusSummary | null };

async function readProjectStatuses(projects: ProjectRecord[], projectStatus: Pick<ProjectStatusService, "get">, actor: ChatActor): Promise<ReadStatus[]> {
  const results: ReadStatus[] = [];
  for (let index = 0; index < projects.length; index += maxConcurrentProjectReads) {
    const batch = projects.slice(index, index + maxConcurrentProjectReads);
    results.push(...await Promise.all(batch.map(async project => {
      if (project.status === "completed") return { project, summary: null };
      try {
        const summary = await projectStatus.get(actor, project.id);
        return { project, summary: summary.projectId === project.id ? summary : null };
      } catch (error) {
        if (error instanceof RepositoryConflictError || error instanceof ApiError && [404, 409].includes(error.status)) return { project, summary: null };
        throw error;
      }
    })));
  }
  return results;
}

async function isAwaitingRecordedPayment(repository: AppRepository, project: ProjectRecord, status: ProjectStatusSummary): Promise<boolean> {
  // Legacy status directly models the payment step. Collaborative status projects design/execution separately.
  if (stageFromStatus(status) === "initial_payment") return true;
  if (!project.estimationWorkflowVersion || !status.designSignoff?.procurementAllowed) return false;
  const workflow = await repository.findDesignWorkflowState(project.id) ?? emptyDesignWorkflowState(project.id);
  return (await projectInitialPayment(repository, project.id, workflow, false)).status === "awaiting_payment";
}

interface DashboardDependencies {
  repository: AppRepository;
  procurement: Pick<ProcurementService, "listProjects">;
  projectStatus: Pick<ProjectStatusService, "get">;
  now?: () => Date;
  readActivity?: typeof readDashboardActivity;
  readPaymentProof?: typeof readVerifiedPayments;
  settledEarlierPayment?: typeof hasSettledEarlierPayment;
}

export interface ProcurementDashboardService {
  get(actor: PublicUser, sessionActor: ChatActor): Promise<ProcurementDashboard>;
}

export function createProcurementDashboardService(dependencies: DashboardDependencies): ProcurementDashboardService {
  const { repository, procurement, projectStatus } = dependencies;
  const readActivity = dependencies.readActivity ?? readDashboardActivity;
  const readPaymentProof = dependencies.readPaymentProof ?? readVerifiedPayments;
  const settledEarlierPayment = dependencies.settledEarlierPayment ?? hasSettledEarlierPayment;
  return {
    async get(actor, sessionActor) {
      if (actor.id !== sessionActor.id || actor.role !== sessionActor.role) throw new ApiError(401, "INVALID_TOKEN", "Authentication token is invalid.");
      const now = (dependencies.now ?? (() => new Date()))();
      const assigned = await assignedProjects(repository, sessionActor, now);
      const prepared = await procurement.listProjects(actor);
      const weeks = dashboardWeeks(now);
      const preparedById = new Map<string, ProcurementProjectDto>(prepared.map(project => [project.projectId, project]));
      const projectIds = [...new Set([...assigned.map(project => project.id), ...preparedById.keys()])];
      const [activity, statuses, projectNumbers] = await Promise.all([
        readActivity(projectIds, weeks, now),
        readProjectStatuses(assigned, projectStatus, sessionActor),
        repository.findProjectNumbers(assigned.map(project => project.id))
      ]);
      const subjects = new Map(statuses.flatMap(({ project, summary }) => {
        const subject = summary && !needsSourceReview(summary) && !activity.get(project.id)?.issued ? paymentSubject(project, summary) : null;
        return subject ? [[project.id, subject] as const] : [];
      }));
      const verified = await readPaymentProof([...subjects.values()]);
      const pipeline = pipelineStages.map(stage => ({ stage, projectIds: [] as string[] }));
      const needsReviewProjectIds: string[] = [];
      const rows = new Map<string, ProcurementDashboardProject>();
      const historical = new Set<string>();
      for (const { project, summary } of statuses) {
        const preparedProject = preparedById.get(project.id);
        let status: string;
        let stageKey: ProcurementDashboardStage;
        if (project.status === "completed") {
          historical.add(project.id);
          status = "Completed";
          stageKey = "completed";
        } else if (!summary || needsSourceReview(summary)) {
          needsReviewProjectIds.push(project.id);
          status = "Needs review";
          stageKey = "needs_review";
        } else {
          let stage = stageFromStatus(summary);
          if (!activity.get(project.id)?.issued && !isEstimationStage(stage)) {
            const subject = subjects.get(project.id);
            const awaiting = subject
              ? !verified.has(project.id) && !await settledEarlierPayment(subject)
              : await isAwaitingRecordedPayment(repository, project, summary);
            if (awaiting) stage = "initial_payment";
          }
          pipeline.find(bucket => bucket.stage === stage)?.projectIds.push(project.id);
          stageKey = stage ?? (summary.currentStage
            ? summary.currentStage.key === "purchase_order" ? "purchase_order" : "other"
            : preparedProject ? taskStageKeys[preparedProject.taskStatus] ?? "other" : "other");
          status = stage ? pipelineLabels[stage] : summary.currentStage?.label ?? (preparedProject ? taskLabels[preparedProject.taskStatus] ?? "Procurement" : "No pending action");
        }
        rows.set(project.id, { id: project.id, name: project.name, projectNumber: projectNumbers.get(project.id) ?? preparedProject?.projectNumber ?? null,
          status, stageKey, latestActivityAt: activity.get(project.id)?.latest.toISOString() ?? null, canOpen: true });
      }
      for (const project of prepared) {
        if (rows.has(project.projectId)) continue;
        rows.set(project.projectId, { id: project.projectId, name: project.projectName, projectNumber: project.projectNumber,
          status: taskLabels[project.taskStatus] ?? "Procurement", stageKey: taskStageKeys[project.taskStatus] ?? "other", latestActivityAt: activity.get(project.projectId)?.latest.toISOString() ?? null, canOpen: true });
      }
      const projects = [...rows.values()].sort((a, b) => Number(historical.has(a.id)) - Number(historical.has(b.id)) ||
        (b.latestActivityAt ?? "").localeCompare(a.latestActivityAt ?? "") || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      const stageDistribution = (Object.entries(dashboardStageLabels) as Array<[ProcurementDashboardStage, string]>)
        .map(([stageKey, label]) => ({ stageKey, label, projectIds: projects.filter(project => project.stageKey === stageKey).map(project => project.id) }))
        .filter(bucket => bucket.projectIds.length > 0);
      const countStage = (stage: ProcurementDashboardStage) => stageDistribution.find(bucket => bucket.stageKey === stage)?.projectIds.length ?? 0;
      const summary = {
        totalProjects: projects.length,
        procurementReady: countStage("procurement_ready"),
        purchaseOrders: countStage("purchase_order"),
        preProcurement: new Set(pipeline.flatMap(bucket => bucket.projectIds)).size,
        completed: countStage("completed")
      };
      return {
        serverNow: now.toISOString(), timezone, projects, summary, stageDistribution, pipeline, needsReviewProjectIds,
        weeks: weeks.map((week, index) => ({ ...week, projectIds: projects.flatMap(project => activity.get(project.id)?.weeks[index] ? [project.id] : []) }))
      };
    }
  };
}
