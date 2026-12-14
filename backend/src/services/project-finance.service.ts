import type { DashboardBudgetHistory, DashboardOverruns } from "../contracts/super-admin-dashboard.js";
import { dashboardOverruns } from "../domain/dashboard-overruns.js";
import { dashboardBudgetHistory } from "./dashboard-budget-history.js";
import { VendorWorkAssignmentModel } from "../models/VendorWorkAssignment.js";
import { readVendorExpenses, vendorExpenseProjectIds, type VendorExpenses } from "./project-vendor-expenses.js";
import { operationalProjectDeadline } from "../domain/project-deadlines.js";
import { classifyIssuedLines } from "./pmc-client-payments/source.js";
import { readProjectNumbers } from "./project-number-read.service.js";
import { createHash, randomUUID } from "node:crypto";

import mongoose, { type ClientSession } from "mongoose";

import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import { configuredEstimateParentIsValid } from "../domain/estimate-client-review.js";
import { currentEstimationApproval, isCollaborativeEstimate } from "../domain/estimation-lifecycle.js";
import {
  projectFinanceCommitmentBudget,
  portfolioFinanceCommitmentBudget,
  type ProjectFinanceCommitmentBudget,
  type PortfolioFinanceCommitmentBudget
} from "../domain/project-finance-commitments.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { financeRiskFactors } from "../domain/super-admin-dashboard.js";
import { ProjectFinanceBaselineRevisionModel } from "../models/ProjectFinanceBaselineRevision.js";
import { assertProjectWorkOrderIssueEligible } from "./project-work-order-eligibility.service.js";
import {
  projectWorkflowSectionLabel,
  workflowTaskDueAt,
  type ProjectWorkflowTaskKind
} from "../domain/project-workflow.js";
import {
  FINANCE_EXPENSE_CLASSES,
  FINANCE_LEDGER_ENTRY_TYPES,
  PROJECT_FINANCE_CURRENCY,
  PROJECT_FINANCE_TARGET_MARGIN_BPS,
  assertFinanceAmount,
  projectFinanceBaseline,
  projectFinancePosition,
  safeAddFinanceAmounts,
  type FinanceExpenseClass,
  type FinanceLedgerEntryType,
  type ProjectDeadlineStatus,
  type ProjectFinanceBucketStatus
} from "../domain/project-finance.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { FinanceEntryDocumentModel } from "../models/FinanceEntryDocument.js";
import { FinanceLedgerEntryModel } from "../models/FinanceLedgerEntry.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectFinanceBucketModel } from "../models/ProjectFinanceBucket.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";
import type { FileStorage } from "../storage/storage.js";
import type { PublicUser } from "./auth.service.js";
import {
  approvedMoneyEstimateFilter,
  resolveCurrentQuotationApproval,
  resolveQuotationPaymentApproval,
  type CurrentQuotationApproval
} from "./quotation-approval-state.service.js";

type Row = Record<string, any>;
const GENERIC_DIRECT_EXPENSE_CLASSES = ["employee_payment", "other"] as const;

export interface ProjectFinancePagination {
  limit: number;
  offset: number;
}

export type ProjectFinanceBudgetStatus = "over_budget" | "at_risk" | "within_budget" | "no_budget";

export interface ProjectFinanceListQuery extends ProjectFinancePagination {
  search?: string;
  projectId?: string;
  clientId?: string;
  unlinkedClient?: boolean;
  budgetStatus?: ProjectFinanceBudgetStatus;
  budgetBasis?: "recorded" | "including_commitments";
  financeStage?: ProjectFinanceBucketStatus;
  projectStatus?: "planning" | "active" | "on_hold" | "completed";
  sortBy?: "project" | "client";
  sortDirection?: "asc" | "desc";
  approvedFrom?: string;
  approvedTo?: string;
}

export interface ProjectFinanceFilterOptions {
  projects: { id: string; name: string; readonly projectNumber: string | null }[];
  clients: { id: string; name: string }[];
  hasUnlinkedClients: boolean;
}

export interface ProjectFinanceBucketDto {
  vendorExpenses?: {
    amountPaise: number;
    unresolved: boolean;
    payments?: Array<{ transactionId: string; orderId: string; paidAt: string; amountPaise: number }>;
  };
  quotationReplacementPending?: true;
  commitmentBudget: ProjectFinanceCommitmentBudget;
  readonly projectNumber: string | null;
  baselinePhase?: "pre" | "post";
  originalApprovedContractTotalPaise?: number;
  id: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
  clientId?: string | null;
  clientName?: string | null;
  budgetApprovedAt?: string;
  budgetStatus?: ProjectFinanceBudgetStatus;
  budgetUtilizationBps?: number | null;
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  designPlanVersion: number;
  currency: typeof PROJECT_FINANCE_CURRENCY;
  approvedSubtotalPaise: number;
  approvedGstPaise: number;
  approvedContractTotalPaise: number;
  approvedRoundOffPaise?: number;
  targetMarginBps: typeof PROJECT_FINANCE_TARGET_MARGIN_BPS;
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
  deadlineStatus: ProjectDeadlineStatus;
  overdueTaskCount: number;
  status: ProjectFinanceBucketStatus;
  version: number;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceLedgerEntryDto {
  id: string;
  bucketId: string;
  projectId: string;
  type: FinanceLedgerEntryType;
  expenseClass: FinanceExpenseClass | null;
  category: string;
  amountPaise: number;
  incurredAt: string;
  description: string;
  vendor: string | null;
  reference: string | null;
  sourceSectionId: string | null;
  sourceLineItemKey: string | null;
  purchaseOrderId: string | null;
  paymentMilestoneId: string | null;
  /*
   * Presentation labels for the two lineage identifiers above. Clients render
   * these; the identifiers stay in the payload for reconciliation only.
   */
  sourceSectionLabel: string | null;
  sourceLineItemLabel: string | null;
  supportingDocument: FinanceSupportingDocumentDto | null;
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

function matchesFinanceListQuery(bucket: ProjectFinanceBucketDto, query: ProjectFinanceListQuery): boolean {
  const search = query.search?.trim().toLocaleLowerCase();
  if (search && !`${bucket.projectName}\n${bucket.clientName ?? ""}`.toLocaleLowerCase().includes(search)) return false;
  if (query.projectId && bucket.projectId !== query.projectId) return false;
  if (query.clientId && bucket.clientId !== query.clientId) return false;
  if (query.unlinkedClient && bucket.clientId !== null) return false;
  const budgetStatus = query.budgetBasis === "including_commitments"
    ? bucket.commitmentBudget.budgetStatus : bucket.budgetStatus;
  if (query.budgetStatus && (bucket.vendorExpenses?.unresolved || budgetStatus !== query.budgetStatus)) return false;
  if (query.financeStage && bucket.status !== query.financeStage) return false;
  if (query.projectStatus && bucket.projectStatus !== query.projectStatus) return false;
  const approvedDay = bucket.budgetApprovedAt?.slice(0, 10);
  if (query.approvedFrom && (!approvedDay || approvedDay < query.approvedFrom)) return false;
  if (query.approvedTo && (!approvedDay || approvedDay > query.approvedTo)) return false;
  return true;
}

function financeFilterOptions(buckets: readonly ProjectFinanceBucketDto[]): ProjectFinanceFilterOptions {
  const compare = (a: { id: string; name: string }, b: { id: string; name: string }) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const clients = new Map<string, { id: string; name: string }>();
  // Sort first so a legacy name discrepancy for one ID has a deterministic label.
  for (const bucket of [...buckets].sort((a, b) => a.projectId.localeCompare(b.projectId))) {
    if (bucket.clientId && !clients.has(bucket.clientId)) {
      clients.set(bucket.clientId, { id: bucket.clientId, name: bucket.clientName ?? "Unnamed client" });
    }
  }
  return {
    projects: buckets.map((bucket) => ({ id: bucket.projectId, name: bucket.projectName, projectNumber: bucket.projectNumber })).sort(compare),
    clients: [...clients.values()].sort(compare),
    hasUnlinkedClients: buckets.some((bucket) => bucket.clientId === null)
  };
}

export interface FinanceSupportingDocumentDto {
  id: string;
  originalFilename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  createdAt: string;
}

export interface FinanceDocumentDownload {
  filename: string;
  mimeType: FinanceSupportingDocumentDto["mimeType"];
  bytes: Buffer;
}

export interface PostFinanceEntryInput {
  type: FinanceLedgerEntryType;
  expenseClass?: FinanceExpenseClass | null;
  category: string;
  amountPaise: number;
  incurredAt: string;
  description: string;
  vendor?: string | null;
  reference?: string | null;
  sourceSectionId?: string | null;
  idempotencyKey: string;
}

export interface PostFinanceEntryResult {
  entry: FinanceLedgerEntryDto;
  bucket: ProjectFinanceBucketDto;
  replayed: boolean;
}

export interface ProjectFinancePortfolioSummary {
  vendorExpensesUnresolved?: boolean;
  commitmentBudget: PortfolioFinanceCommitmentBudget;
  projectCount: number;
  approvedContractTotalPaise: number;
  approvedRoundOffPaise?: number;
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

export interface ProjectFinanceService {
  listProjects(
    actor: PublicUser,
    query: ProjectFinanceListQuery
  ): Promise<{
    items: ProjectFinanceBucketDto[];
    total: number;
    summary: ProjectFinancePortfolioSummary;
    filterOptions: ProjectFinanceFilterOptions;
    observedAt: string;
  }>;
  getBucket(
    actor: PublicUser,
    projectId: string
  ): Promise<ProjectFinanceBucketDto>;
  listEntries(
    actor: PublicUser,
    projectId: string,
    pagination: ProjectFinancePagination
  ): Promise<{ items: FinanceLedgerEntryDto[]; total: number }>;
  postEntry(
    actor: PublicUser,
    projectId: string,
    input: PostFinanceEntryInput
  ): Promise<PostFinanceEntryResult>;
  readEntryDocument(
    actor: PublicUser,
    projectId: string,
    entryId: string
  ): Promise<FinanceDocumentDownload>;
}

/**
 * Canonical read-only portfolio report for organization summaries. It shares
 * the same immutable approval lineage, bucket projection, ledger enrichment,
 * per-project rounding, and reducer used by the Finance endpoint.
 */
export async function readProjectFinancePortfolioReport(
  observedAt: Date,
  vendorAdjustments?: Map<string, number | null>,
  historyWindow?: { startAt: Date; endAt: Date }
): Promise<ProjectFinancePortfolioSummary & { budgetHistory?: DashboardBudgetHistory; overruns: DashboardOverruns }> {
  const adjustments = new Map<string, number | null>();
  const summary = await financeSnapshotRead(async (session) => {
    adjustments.clear();
    // Match Finance's live project population before reading approval history.
    const projects = await ProjectModel.find({})
      .select({ _id: 1, name: 1, status: 1, clientId: 1, clientName: 1, plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1, actualEndAt: 1 })
      .session(session)
      .lean();
    const approvedEstimates = await approvedFinanceEstimates(projects.map(project => String(project._id)), session, "approved_money");
    const approvedProjectIds = [
      ...new Set(approvedEstimates.map((estimate) => String(estimate.projectId)))
    ];

    const materializedBuckets = await ProjectFinanceBucketModel.find({
      projectId: { $in: approvedProjectIds }
    }).session(session).lean();
    const bucketsByProjectId = new Map(
      materializedBuckets.map((bucket) => [String(bucket.projectId), bucket])
    );
    const financeSources = [...groupEstimatesByProject(approvedEstimates).entries()]
      .map(([projectId, estimates]) =>
        financeBucketForRead(
          canonicalApprovedEstimate(estimates),
          bucketsByProjectId.get(projectId)
        )
      )
      .sort(compareFinanceSources);
    const projectsById = new Map(
      projects.map((project) => [String(project._id), project])
    );
    requireCompletePortfolio(financeSources, projectsById);
    const enrichments = await loadExpenseReportEnrichments(
      approvedProjectIds,
      observedAt,
      session,
      Boolean(historyWindow)
    );
    if (vendorAdjustments) {
      for (const [id, { vendorExpenses }] of enrichments) {
        if (vendorExpenses?.unresolved || vendorExpenses?.amountPaise) {
          adjustments.set(id, vendorExpenses.unresolved ? null : vendorExpenses.amountPaise);
        }
      }
    }
    const items: ProjectFinanceBucketDto[] = [];
    const totals = portfolioSummary(financeSources, projectsById, enrichments, observedAt, items);
    const overruns = dashboardOverruns(items);
    if (!historyWindow) return { ...totals, overruns };
    const budgetHistory = await dashboardBudgetHistory(items, enrichments, historyWindow.startAt,
      historyWindow.endAt, observedAt, session);
    return { ...totals, overruns, budgetHistory };
  });
  // Share only committed snapshot values with dashboard expense-derived filters.
  if (vendorAdjustments) {
    vendorAdjustments.clear();
    for (const [id, amount] of adjustments) vendorAdjustments.set(id, amount);
  }
  return summary;
}

/**
 * Canonical, authorization-free dashboard projection for an already bounded
 * set of Project ids. Callers receive the same synthetic/materialized bucket,
 * immutable approval baseline validation, ledger enrichment, and rounding as
 * the Finance project list without broadening Finance route authorization.
 */
export async function readProjectFinanceDashboardProjects(
  observedAt: Date,
  projectIds: readonly string[]
): Promise<ProjectFinanceBucketDto[]> {
  const boundedProjectIds = [...new Set(projectIds)].sort();
  if (boundedProjectIds.length === 0) return [];
  if (boundedProjectIds.length > 50) {
    throw new TypeError("Dashboard Finance projection supports at most 50 Projects per read.");
  }
  return financeSnapshotRead(async (session) => {
    const approvedEstimates = await approvedFinanceEstimates(boundedProjectIds, session, "approved_money");
    const approvedByProject = groupEstimatesByProject(approvedEstimates);
    const materializedBuckets = await ProjectFinanceBucketModel.find({
      projectId: { $in: boundedProjectIds }
    }).session(session).lean();
    const bucketsByProjectId = new Map(
      materializedBuckets.map((bucket) => [String(bucket.projectId), bucket])
    );
    const financeSources = [...approvedByProject.entries()]
      .map(([projectId, estimates]) => financeBucketForRead(
        canonicalApprovedEstimate(estimates),
        bucketsByProjectId.get(projectId)
      ))
      .sort(compareFinanceSources);
    const projects = await ProjectModel.find({ _id: { $in: boundedProjectIds } })
      .select({ _id: 1, name: 1, status: 1, clientId: 1, clientName: 1, plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1, actualEndAt: 1 })
      .session(session)
      .lean();
    const projectsById = new Map(
      projects.map((project) => [String(project._id), project])
    );
    requireCompletePortfolio(financeSources, projectsById);
    const enrichments = await loadExpenseReportEnrichments(
      [...approvedByProject.keys()],
      observedAt,
      session
    );
    return financeSources.map((bucket) => {
      const projectId = String(bucket.projectId);
      const project = projectsById.get(projectId);
      if (!project) financeStateCorrupt();
      return bucketDto(bucket, project, enrichments.get(projectId), observedAt);
    });
  });
}

export interface ProjectFinanceExpenseActivityBucket {
  date: string;
  amountPaise: number;
}

/**
 * Read-only incurred-date activity for dashboards. Every entry is accepted
 * only after the same canonical approved Estimate and bucket checks used by
 * Finance reads, including the unambiguous legacy approval fallback.
 */
export async function readProjectFinanceExpenseActivity(
  startAt: Date,
  endAt: Date
): Promise<ProjectFinanceExpenseActivityBucket[]> {
  if (!isValidDate(startAt) || !isValidDate(endAt) || startAt >= endAt) {
    throw new TypeError("Finance expense activity requires a valid half-open date range.");
  }
  return financeSnapshotRead(async (session) => {
    const entries = await FinanceLedgerEntryModel.aggregate<{
      _id: { projectId: string; bucketId: string; date: string };
      amountPaise: number;
      invalidAmount: number;
    }>([
      {
        $match: {
          status: "posted",
          incurredAt: { $gte: startAt, $lt: endAt }
        }
      },
      {
        $group: {
          _id: {
            projectId: "$projectId",
            bucketId: "$bucketId",
            date: { $dateToString: { format: "%Y-%m-%d", date: "$incurredAt", timezone: "UTC" } }
          },
          amountPaise: { $sum: "$amountPaise" },
          invalidAmount: {
            $max: {
              $cond: [
                {
                  $and: [
                    { $in: [{ $type: "$amountPaise" }, ["int", "long", "double", "decimal"]] },
                    { $gt: ["$amountPaise", 0] },
                    { $eq: ["$amountPaise", { $trunc: "$amountPaise" }] },
                    { $lte: ["$amountPaise", Number.MAX_SAFE_INTEGER] }
                  ]
                },
                0,
                1
              ]
            }
          }
        }
      },
      { $sort: { "_id.date": 1, "_id.projectId": 1, "_id.bucketId": 1 } }
    ]).session(session).exec();
    // An advance can precede the first ledger posting or even bucket materialization.
    const paidIds = await vendorExpenseProjectIds(startAt, endAt, session);
    const projectIds = [...new Set([...entries.map(entry => String(entry._id.projectId)), ...paidIds])];
    if (projectIds.length === 0) return [];
    const vendorExpenses = await readVendorExpenses(projectIds, session);
    /* MongoDB transactions do not support parallel operations on one session. */
    const approvedEstimates = await approvedFinanceEstimates(projectIds, session, "approved_money");
    const materializedBuckets = await ProjectFinanceBucketModel.find({
      projectId: { $in: projectIds }
    }).session(session).lean();
    const projects = await ProjectModel.find({ _id: { $in: projectIds } })
      .select({ _id: 1 })
      .session(session)
      .lean();
    const approvedByProject = new Map(
      [...groupEstimatesByProject(approvedEstimates).entries()].map(([projectId, estimates]) => [
        projectId,
        canonicalApprovedEstimate(estimates)
      ])
    );
    const bucketsById = new Map(materializedBuckets.map((bucket) => [String(bucket._id), bucket]));
    const storedProjectIds = new Set(projects.map((project) => String(project._id)));
    const totalsByDay = new Map<string, number>();

    for (const entry of entries) {
      const projectId = String(entry._id.projectId);
      const bucket = bucketsById.get(String(entry._id.bucketId));
      const approvedSource = approvedByProject.get(projectId);
      if (!storedProjectIds.has(projectId) || !bucket || !approvedSource) financeStateCorrupt();
      if (String(bucket.projectId) !== projectId) financeStateCorrupt();
      financeBucketForRead(approvedSource, bucket);
      const amountPaise = Number(entry.amountPaise);
      if (entry.invalidAmount !== 0) financeStateCorrupt();
      assertFinanceAmount(amountPaise, "Finance entry amount");
      if (amountPaise <= 0) financeStateCorrupt();
      const date = String(entry._id.date);
      if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) financeStateCorrupt();
      totalsByDay.set(
        date,
        safeAddFinanceAmounts(totalsByDay.get(date) ?? 0, amountPaise, "Recorded expenses")
      );
    }

    const bucketsByProject = new Map(materializedBuckets.map(bucket => [String(bucket.projectId), bucket]));
    const inPeriod = (date: Date) => date >= startAt && date < endAt;
    for (const [projectId, expenses] of vendorExpenses) {
      if (expenses.unresolved && (!expenses.unresolvedPaidDates?.length || expenses.unresolvedPaidDates.some(inPeriod))) {
        financeStateCorrupt();
      }
      const payments = expenses.payments.filter(payment => inPeriod(payment.paidAt));
      if (!payments.length) continue;
      const approved = approvedByProject.get(projectId);
      if (!storedProjectIds.has(projectId) || !approved) financeStateCorrupt();
      financeBucketForRead(approved, bucketsByProject.get(projectId));
      for (const payment of payments) {
        const day = payment.paidAt.toISOString().slice(0, 10);
        totalsByDay.set(day, safeAddFinanceAmounts(totalsByDay.get(day) ?? 0, payment.amountPaise, "Recorded expenses"));
      }
    }
    return [...totalsByDay.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, amountPaise]) => ({ date, amountPaise }));
  });
}

export interface EnsurePendingFinanceBucketInput {
  workflowVersion?: 2 | 3;
  projectId: string;
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  approvedSubtotalRupees: number;
  approvedGstRupees: number;
  approvedContractTotalRupees: number;
  approvedSubtotalPaise?: number;
  approvedGstPaise?: number;
  approvedContractTotalPaise?: number;
  approvedRoundOffPaise?: number;
  createdById: string;
  occurredAt: Date;
}

export interface OpenFinanceBucketInput {
  projectId: string;
  designPlanVersion: number;
  openedById: string;
  occurredAt: Date;
  fallbackBaseline?: {
    estimateId: string;
    estimateVersion: number;
    estimateReviewRoundId: string | null;
    approvedSubtotalRupees: number;
    approvedGstRupees: number;
    approvedContractTotalRupees: number;
    approvedSubtotalPaise?: number;
    approvedGstPaise?: number;
    approvedContractTotalPaise?: number;
    approvedRoundOffPaise?: number;
  };
}

export function createProjectFinanceService(input: {
  now?: () => Date;
  storage?: FileStorage;
  /** Test-only synchronization hook invoked after bucket counters are read. */
  afterSnapshotEstablished?: () => Promise<void>;
} = {}): ProjectFinanceService {
  const now = input.now ?? (() => new Date());

  return {
    async listProjects(actor, query) {
      validatePagination(query);
      return financeSnapshotRead(async (session) => {
        const storedActor = await requireFinanceActor(actor, session);
        const observedAt = now();
        const workflowProjectIds = storedActor.role === "super_admin"
          ? null
          : await financeWorkflowProjectIds(session);
        const projects = await ProjectModel.find(workflowProjectIds === null
          ? {} : { _id: { $in: workflowProjectIds } })
          .select({
            _id: 1,
            name: 1,
            status: 1,
            clientId: 1,
            clientName: 1,
            plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1,
            actualEndAt: 1
          })
          .session(session)
          .lean();
        const projectIds = projects.map((project) => String(project._id));
        if (projectIds.length === 0) {
          return { items: [], total: 0, summary: emptyPortfolioSummary(),
            filterOptions: { projects: [], clients: [], hasUnlinkedClients: false },
            observedAt: observedAt.toISOString() };
        }

        /*
         * Existing authorized Projects bound the portfolio; stale approvals
         * or workflow tasks cannot reintroduce a deleted Project. Within that
         * population, Client-approved Estimates establish membership. A finance
         * bucket is optional materialized ledger state, not approval evidence.
         * This keeps pre-backfill approvals visible without requiring a bucket.
         */
        const approvedEstimates = await approvedFinanceEstimates(
          projectIds,
          session,
          "approved_money"
        );
        const approvedProjectIds = [
          ...new Set(approvedEstimates.map((estimate) => String(estimate.projectId)))
        ];
        const materializedBuckets = await ProjectFinanceBucketModel.find({
          projectId: { $in: approvedProjectIds }
        })
          .session(session)
          .lean();
        await input.afterSnapshotEstablished?.();
        const bucketsByProjectId = new Map(
          materializedBuckets.map((bucket) => [String(bucket.projectId), bucket])
        );
        const estimatesByProjectId = groupEstimatesByProject(approvedEstimates);
        const financeSources = [...estimatesByProjectId.entries()].map(
          ([projectId, estimates]) => {
            const materialized = bucketsByProjectId.get(projectId);
            const estimate = canonicalApprovedEstimate(estimates);
            return financeBucketForRead(estimate, materialized);
          }
        ).sort(compareFinanceSources);
        const allProjectIds = financeSources.map((bucket) => String(bucket.projectId));
        const enrichments = await loadExpenseReportEnrichments(
          allProjectIds,
          observedAt,
          session
        );
        const projectsById = new Map(
          projects.map((project) => [String(project._id), project])
        );
        requireCompletePortfolio(financeSources, projectsById);
        const eligible = financeSources.map((bucket) => {
          const projectId = String(bucket.projectId);
          return bucketDto(bucket, projectsById.get(projectId)!, enrichments.get(projectId), observedAt);
        });
        const matching = eligible.filter((bucket) => matchesFinanceListQuery(bucket, query));
        if (query.sortBy) {
          const direction = query.sortDirection === "desc" ? -1 : 1;
          matching.sort((left, right) => {
            const leftName = query.sortBy === "project" ? left.projectName : left.clientName ?? "";
            const rightName = query.sortBy === "project" ? right.projectName : right.clientName ?? "";
            // Unnamed clients remain last in either direction; IDs make page boundaries stable.
            if (!leftName && rightName) return 1;
            if (leftName && !rightName) return -1;
            return direction * leftName.localeCompare(rightName, "en", { sensitivity: "base", numeric: true }) ||
              left.projectId.localeCompare(right.projectId, "en");
          });
        }
        const matchingIds = new Set(matching.map((bucket) => bucket.projectId));
        return {
          items: matching.slice(query.offset, query.offset + query.limit),
          total: matching.length,
          filterOptions: financeFilterOptions(eligible),
          observedAt: observedAt.toISOString(),
          summary: portfolioSummary(
            financeSources.filter((bucket) => matchingIds.has(String(bucket.projectId))),
            projectsById,
            enrichments,
            observedAt
          )
        };
      });
    },

    async getBucket(actor, projectId) {
      return financeSnapshotRead(async (session) => {
        const storedActor = await requireFinanceActor(actor, session);
        await requireFinanceProjectAccess(storedActor, projectId, session);
        const observedAt = now();
        const materialized = await ProjectFinanceBucketModel.findOne({ projectId })
          .session(session)
          .lean();
        await input.afterSnapshotEstablished?.();
        const estimates = await approvedFinanceEstimates([projectId], session, "approved_money");
        if (estimates.length === 0) notFound();
        const estimate = canonicalApprovedEstimate(estimates);
        const bucket = financeBucketForRead(estimate, materialized);
        const project = await ProjectModel.findById(projectId)
          .select({ _id: 1, name: 1, status: 1, clientId: 1, clientName: 1, plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1, actualEndAt: 1 })
          .session(session)
          .lean();
        const enrichments = await loadExpenseReportEnrichments(
          [projectId],
          observedAt,
          session
        );
        if (!bucket || !project) notFound();
        return bucketDto(bucket, project, enrichments.get(projectId), observedAt, true);
      });
    },

    async listEntries(actor, projectId, pagination) {
      validatePagination(pagination);
      return financeSnapshotRead(async (session) => {
        const storedActor = await requireFinanceActor(actor, session);
        await requireFinanceProjectAccess(storedActor, projectId, session);
        const bucket = await ProjectFinanceBucketModel.findOne({ projectId })
          .session(session)
          .lean();
        const estimates = await approvedFinanceEstimates([projectId], session, "approved_money");
        if (estimates.length === 0) notFound();
        const approvedSource = canonicalApprovedEstimate(estimates);
        if (!bucket) return { items: [], total: 0 };
        requireMatchingApprovedSource(bucket, approvedSource);
        const filter = { bucketId: String(bucket._id), projectId };
        const entries = await FinanceLedgerEntryModel.find(filter)
          .sort({ incurredAt: -1, _id: -1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .session(session)
          .lean();
        await input.afterSnapshotEstablished?.();
        const total = await FinanceLedgerEntryModel.countDocuments(filter)
          .session(session);
        const documents = entries.length === 0
          ? []
          : await FinanceEntryDocumentModel.find({
              entryId: { $in: entries.map((entry) => String(entry._id)) },
              projectId
            })
              .session(session)
              .lean();
        const documentsByEntryId = new Map(
          documents.map((document) => [String(document.entryId), document])
        );
        const lineItemLabels = approvedEstimateLineLabels(approvedSource);
        const sectionLabels = approvedEstimateSectionLabels(approvedSource);
        return {
          items: entries.map((entry) => {
            const document = documentsByEntryId.get(String(entry._id));
            return financeEntryDto(
              entry,
              document && financeDocumentMatchesLineage(
                document,
                entry,
                bucket,
                approvedSource
              )
                ? document
                : null,
              lineItemLabels.get(String(entry.sourceLineItemKey)) ?? null,
              sectionLabels.get(String(entry.sourceSectionId)) ?? null
            );
          }),
          total
        };
      });
    },

    async postEntry(actor, projectId, rawInput) {
      const preflightActor = await requireFinanceActor(actor);
      await requireFinanceProjectAccess(preflightActor, projectId);
      const normalized = normalizeEntryInput(rawInput);
      try {
        return await mongoose.connection.transaction(async (session) => {
          const storedActor = await requireFinanceActor(actor, session);
          await requireFinanceProjectAccess(storedActor, projectId, session);
          let bucket = await ProjectFinanceBucketModel.findOne({ projectId })
            .session(session)
            .lean();
          const project = await ProjectModel.findById(projectId)
              .select({
                _id: 1,
                name: 1,
                status: 1,
                plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1,
                actualEndAt: 1
              })
              .session(session)
              .lean();
          if (!project) notFound();
          const estimates = await approvedFinanceEstimates([projectId], session);
          if (estimates.length === 0) notFound();
          const approvedSource = canonicalApprovedEstimate(estimates);
          if (bucket) requireMatchingApprovedSource(bucket, approvedSource);

          const designApproval = approvedDesignApproval(approvedSource);
          if (
            designApproval &&
            (!bucket || bucket.status === "pending_design")
          ) {
            await ensurePendingProjectFinanceBucket(
              pendingBucketInput(approvedSource),
              session
            );
            await openProjectFinanceBucket({
              projectId,
              designPlanVersion: designApproval.designPlanVersion,
              openedById: designApproval.openedById,
              occurredAt: designApproval.occurredAt
            }, session);
            bucket = await ProjectFinanceBucketModel.findOne({ projectId })
              .session(session)
              .lean();
          }
          if (!bucket || bucket.status !== "open") {
            throw new ApiError(
              409,
              "FINANCE_BUCKET_NOT_OPEN",
              "Project spending can be recorded only after its approved finance bucket is opened."
            );
          }

          const replay = await FinanceLedgerEntryModel.findOne({
            projectId,
            idempotencyKey: normalized.idempotencyKey
          }).session(session).lean();
          if (replay) {
            requireMatchingReplay(replay, normalized);
            const observedAt = now();
            const enrichments = await loadFinanceEnrichments(
              [projectId],
              observedAt,
              session
            );
            return {
              entry: financeEntryDtoForApprovedSource(replay, approvedSource),
              bucket: bucketDto(
                bucket,
                project,
                enrichments.get(projectId),
                observedAt
              ),
              replayed: true
            };
          }

          const currentDirect = Number(bucket.directSpendPaise ?? 0);
          const currentOverhead = Number(bucket.overheadPaise ?? 0);
          const nextDirect = normalized.type === "direct_spend"
            ? safeAddFinanceAmounts(
                currentDirect,
                normalized.amountPaise,
                "Direct spending"
              )
            : currentDirect;
          const nextOverhead = normalized.type === "overhead"
            ? safeAddFinanceAmounts(
                currentOverhead,
                normalized.amountPaise,
                "Overheads"
              )
            : currentOverhead;
          safeAddFinanceAmounts(nextDirect, nextOverhead, "Recorded project cost");

          const occurredAt = now();
          const entryId = `finance-entry-${randomUUID()}`;
          const [entry] = await FinanceLedgerEntryModel.create([{
            _id: entryId,
            bucketId: String(bucket._id),
            projectId,
            ...normalized,
            status: "posted",
            version: 1,
            createdById: storedActor.id,
            voidedAt: null,
            voidedById: null,
            voidReason: null,
            createdAt: occurredAt,
            updatedAt: occurredAt
          }], { session });
          if (!entry) financeStateCorrupt();

          const amountField = normalized.type === "direct_spend"
            ? "directSpendPaise"
            : "overheadPaise";
          const updated = await ProjectFinanceBucketModel.findOneAndUpdate(
            {
              _id: bucket._id,
              projectId,
              status: "open",
              version: Number(bucket.version)
            },
            {
              $inc: { [amountField]: normalized.amountPaise, version: 1 },
              $set: { updatedAt: occurredAt }
            },
            {
              returnDocument: "after",
              runValidators: true,
              session,
              timestamps: false
            }
          ).lean();
          if (!updated) {
            throw new ApiError(
              409,
              "FINANCE_BUCKET_STALE",
              "The project budget changed before this entry could be recorded."
            );
          }

          const enrichments = await loadFinanceEnrichments(
            [projectId],
            occurredAt,
            session
          );

          /*
           * The immutable ledger is the financial audit trail. Deliberately do
           * not copy amounts into the generic AuditEvent stream, which is also
           * readable by non-finance Design leadership.
           */
          return {
            entry: financeEntryDtoForApprovedSource(entry.toObject(), approvedSource),
            bucket: bucketDto(
              updated,
              project,
              enrichments.get(projectId),
              occurredAt
            ),
            replayed: false
          };
        });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        return replayCommittedEntry(
          actor,
          projectId,
          normalized,
          now(),
          input.afterSnapshotEstablished
        );
      }
    },

    async readEntryDocument(actor, projectId, entryId) {
      if (!input.storage || !projectId.trim() || !entryId.trim()) notFound();
      const document = await financeSnapshotRead(async (session) => {
        const storedActor = await requireFinanceActor(actor, session);
        await requireFinanceProjectAccess(storedActor, projectId, session);
        const bucket = await ProjectFinanceBucketModel.findOne({ projectId })
          .session(session)
          .lean();
        const estimates = await approvedFinanceEstimates([projectId], session, "approved_money");
        if (!bucket || estimates.length === 0) notFound();
        requireMatchingApprovedSource(
          bucket,
          canonicalApprovedEstimate(estimates)
        );
        const entry = await FinanceLedgerEntryModel.findOne({
          _id: entryId,
          projectId,
          bucketId: String(bucket._id)
        }).select({
          _id: 1,
          bucketId: 1,
          projectId: 1,
          expenseClass: 1,
          sourceSectionId: 1,
          sourceLineItemKey: 1
        }).session(session).lean();
        if (!entry) notFound();
        const storedDocument = await FinanceEntryDocumentModel.findOne({
          entryId,
          projectId
        }).select("+storageReference +sha256").session(session).lean();
        if (!storedDocument) notFound();
        if (!financeDocumentMatchesLineage(
          storedDocument,
          entry,
          bucket,
          canonicalApprovedEstimate(estimates)
        )) financeStateCorrupt();
        return storedDocument;
      });
      const bytes = await input.storage.read(String(document.storageReference));
      if (
        bytes.length !== Number(document.sizeBytes) ||
        createHash("sha256").update(bytes).digest("hex") !== String(document.sha256)
      ) {
        throw new ApiError(
          500,
          "FINANCE_DOCUMENT_INTEGRITY_FAILED",
          "The supporting document could not be verified."
        );
      }
      return {
        filename: String(document.originalFilename),
        mimeType: document.mimeType,
        bytes
      };
    }
  };
}

/**
 * Stores the exact Client-approved Estimate value before Design work begins.
 * This helper is intended to run inside the Estimate-approval transaction.
 */
export async function ensurePendingProjectFinanceBucket(
  input: EnsurePendingFinanceBucketInput,
  session: ClientSession
): Promise<Row> {
  validateLifecycleInput(input);
  const baseline = projectFinanceBaseline({
    subtotalRupees: input.approvedSubtotalRupees,
    gstRupees: input.approvedGstRupees,
    totalRupees: input.approvedContractTotalRupees,
    subtotalPaise: input.approvedSubtotalPaise,
    gstPaise: input.approvedGstPaise,
    totalPaise: input.approvedContractTotalPaise,
    roundOffPaise: input.approvedRoundOffPaise
  });
  const candidate = {
    ...([2, 3].includes(input.workflowVersion ?? 0) ? { estimationWorkflowVersion: input.workflowVersion } : {}),
    _id: `finance-bucket-${input.projectId}`,
    projectId: input.projectId,
    estimateId: input.estimateId,
    estimateVersion: input.estimateVersion,
    estimateReviewRoundId: input.estimateReviewRoundId,
    designPlanVersion: 0,
    currency: PROJECT_FINANCE_CURRENCY,
    ...baseline,
    directSpendPaise: 0,
    overheadPaise: 0,
    status: "pending_design",
    version: 1,
    createdById: input.createdById,
    openedAt: null,
    openedById: null,
    closedAt: null,
    closedById: null,
    createdAt: input.occurredAt,
    updatedAt: input.occurredAt
  } as const;
  let bucket = await ProjectFinanceBucketModel.findOne({
    projectId: input.projectId
  }).session(session).lean();
  if (!bucket) {
    const [created] = await ProjectFinanceBucketModel.create([candidate], { session });
    if (!created) financeStateCorrupt();
    bucket = created.toObject();
  }
  requireMatchingBaseline(bucket, candidate);
  if ([2, 3].includes(input.workflowVersion ?? 0) && input.estimateReviewRoundId) {
    await storeFinanceBaselineRevision({ projectId: input.projectId, phase: "pre", estimateId: input.estimateId,
      estimateVersion: input.estimateVersion, estimateReviewRoundId: input.estimateReviewRoundId, ...baseline,
      approvedAt: input.occurredAt, approvedById: input.createdById }, session);
  }
  return bucket;
}

/** Original approved fields remain immutable; this projection selects the final revision. */
export function effectiveProjectFinanceBucket(bucket: Row): Row {
  if (!bucket.effectiveBaseline) return bucket;
  const { approvedRoundOffPaise: _originalRoundOff, ...original } = bucket;
  return { ...original, ...bucket.effectiveBaseline,
    originalApprovedContractTotalPaise: bucket.originalApprovedContractTotalPaise ?? bucket.approvedContractTotalPaise };
}

async function storeFinanceBaselineRevision(source: Row, session: ClientSession): Promise<Row> {
  const { projectId, ...values } = source;
  const revisionId = `finance-baseline-${projectId}-${values.estimateReviewRoundId}`;
  const existing = await ProjectFinanceBaselineRevisionModel.findById(revisionId).session(session).lean();
  const candidate = { ...values, revisionId };
  if (existing) {
    requireMatchingBaseline({ ...existing.source, projectId, currency: PROJECT_FINANCE_CURRENCY },
      { ...candidate, projectId, currency: PROJECT_FINANCE_CURRENCY });
    return existing.source;
  }
  const [created] = await ProjectFinanceBaselineRevisionModel.create([{ _id: revisionId, projectId, source: candidate }], { session });
  if (!created) financeStateCorrupt();
  return created.toObject().source;
}

/** Called in the immutable final approval transaction; it never opens spending. */
export async function syncCollaborativeFinanceBaseline(estimateId: string, session: ClientSession): Promise<void> {
  const estimate = await EstimateModel.findById(estimateId).session(session).lean();
  if (!estimate || !isCollaborativeEstimate(estimate) || !estimate.estimation.finalApproval) financeSourceConflict("The final Estimate source is unavailable.");
  const reference = estimate.estimation.finalApproval;
  const effectiveApproval = estimate.estimation.workflowVersion === 3
    ? await resolveCurrentQuotationApproval(estimate, session)
    : null;
  const currentApproval = effectiveApproval?.currentQuotationApproval ?? null;
  if (effectiveApproval && (!effectiveApproval.currentQuotationApproved ||
      effectiveApproval.quotationApprovalState !== "revision_current" ||
      currentApproval?.reviewRoundId !== reference.reviewRoundId ||
      currentApproval?.estimateVersion !== reference.estimateVersion)) {
    financeSourceConflict("The final Estimate source is not the current approved quotation.");
  }
  const rounds = await EstimateClientReviewRoundModel.find({ _id: reference.reviewRoundId, estimateId, projectId: estimate.projectId,
    status: "approved", decision: "approve" }).session(session).lean();
  const approval = financeApprovalLineage(estimate, rounds, {
    currentApproval: currentApproval ?? undefined
  });
  const bucket = await ProjectFinanceBucketModel.findOne({ projectId: estimate.projectId }).session(session).lean();
  const quotation = estimate.estimation.workflowVersion === 3;
  if (!bucket || quotation && !["pending_design", "open"].includes(bucket.status) ||
      !quotation && (bucket.status !== "pending_design" || bucket.directSpendPaise !== 0 || bucket.overheadPaise !== 0))
    financeSourceConflict("The project budget cannot accept this quotation revision.");
  const source = await storeFinanceBaselineRevision({ projectId: estimate.projectId, phase: "post", estimateId,
    estimateVersion: approval.estimateVersion, estimateReviewRoundId: approval.estimateReviewRoundId,
    ...approval.baseline, approvedAt: approval.occurredAt, approvedById: approval.createdById }, session);
  if (bucket.effectiveBaseline?.revisionId === source.revisionId) return;
  const result = await ProjectFinanceBucketModel.updateOne({ _id: bucket._id, version: bucket.version, status: bucket.status,
    ...(quotation ? { "effectiveBaseline.revisionId": bucket.effectiveBaseline?.revisionId ?? null } : { effectiveBaseline: null }) },
    { $set: { effectiveBaseline: source, estimationWorkflowVersion: estimate.estimation.workflowVersion }, $inc: { version: 1 } }, { session, runValidators: true });
  if (result.matchedCount !== 1) financeSourceConflict("The project budget changed before final approval.");
}

/** Activates the immutable budget when the Design plan is approved. */
export async function openProjectFinanceBucket(
  input: OpenFinanceBucketInput,
  session: ClientSession
): Promise<Row> {
  if (
    !input.projectId.trim() ||
    !input.openedById.trim() ||
    !Number.isSafeInteger(input.designPlanVersion) ||
    input.designPlanVersion < 1 ||
    !isValidDate(input.occurredAt)
  ) {
    throw new TypeError("Finance bucket activation input is invalid.");
  }
  let current = await ProjectFinanceBucketModel.findOne({
    projectId: input.projectId
  }).session(session).lean();
  if (!current) {
    /*
     * A Design approval may be replayed for data created before finance buckets
     * existed. Rebuild from the immutable Client-approval round instead of the
     * mutable Estimate fields supplied by older callers (whose version is
     * incremented when approval is recorded).
     */
    const estimates = await approvedFinanceEstimates([input.projectId], session);
    if (estimates.length > 0) {
      const approvedSource = canonicalApprovedEstimate(estimates);
      await ensurePendingProjectFinanceBucket(
        pendingBucketInput(approvedSource),
        session
      );
    } else if (input.fallbackBaseline) {
      await ensurePendingProjectFinanceBucket({
        projectId: input.projectId,
        ...input.fallbackBaseline,
        createdById: input.openedById,
        occurredAt: input.occurredAt
      }, session);
    }
    current = await ProjectFinanceBucketModel.findOne({
      projectId: input.projectId
    }).session(session).lean();
  }
  if (!current) {
    throw new ApiError(
      409,
      "FINANCE_BUCKET_MISSING",
      "The approved project budget is missing."
    );
  }
  if ([2, 3].includes(current.estimationWorkflowVersion)) await assertProjectWorkOrderIssueEligible(input.projectId, session);
  if (
    current.status === "open" &&
    Number(current.designPlanVersion) === input.designPlanVersion
  ) {
    return current;
  }
  if (current.estimationWorkflowVersion === 3 && current.status === "open") {
    const rebound = await ProjectFinanceBucketModel.findOneAndUpdate({ _id: current._id, version: current.version, status: "open" },
      { $set: { designPlanVersion: input.designPlanVersion }, $inc: { version: 1 } }, { session, returnDocument: "after", runValidators: true }).lean();
    if (!rebound) financeSourceConflict("The budget changed before the approved source could be bound.");
    return rebound;
  }
  const updated = await ProjectFinanceBucketModel.findOneAndUpdate(
    {
      _id: current._id,
      projectId: input.projectId,
      status: "pending_design",
      designPlanVersion: 0,
      version: Number(current.version)
    },
    {
      $set: {
        status: "open",
        designPlanVersion: input.designPlanVersion,
        openedAt: input.occurredAt,
        openedById: input.openedById,
        updatedAt: input.occurredAt
      },
      $inc: { version: 1 }
    },
    {
      returnDocument: "after",
      runValidators: true,
      session,
      timestamps: false
    }
  ).lean();
  if (!updated) {
    throw new ApiError(
      409,
      "FINANCE_BUCKET_STATE_CONFLICT",
      "The approved project budget changed before it could be opened."
    );
  }
  return updated;
}

async function replayCommittedEntry(
  actor: PublicUser,
  projectId: string,
  input: NormalizedEntryInput,
  observedAt: Date,
  afterSnapshotEstablished?: () => Promise<void>
): Promise<PostFinanceEntryResult> {
  return financeSnapshotRead(async (session) => {
    const storedActor = await requireFinanceActor(actor, session);
    await requireFinanceProjectAccess(storedActor, projectId, session);
    const entry = await FinanceLedgerEntryModel.findOne({
      projectId,
      idempotencyKey: input.idempotencyKey
    }).session(session).lean();
    await afterSnapshotEstablished?.();
    const bucket = await ProjectFinanceBucketModel.findOne({ projectId })
      .session(session)
      .lean();
    const project = await ProjectModel.findById(projectId)
      .select({ _id: 1, name: 1, status: 1, clientId: 1, clientName: 1, plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1, actualEndAt: 1 })
      .session(session)
      .lean();
    const enrichments = await loadFinanceEnrichments(
      [projectId],
      observedAt,
      session
    );
    if (!entry || !bucket || !project) throw duplicateConflict();
    requireMatchingReplay(entry, input);
    const estimates = await approvedFinanceEstimates([projectId], session);
    if (estimates.length === 0) financeStateCorrupt();
    const approvedSource = canonicalApprovedEstimate(estimates);
    requireMatchingApprovedSource(bucket, approvedSource);
    return {
      entry: financeEntryDtoForApprovedSource(entry, approvedSource),
      bucket: bucketDto(bucket, project, enrichments.get(projectId), observedAt),
      replayed: true
    };
  });
}

async function requireFinanceActor(
  actor: PublicUser,
  session?: ClientSession
): Promise<{ id: string; role: "finance_head" | "super_admin" }> {
  const query = UserModel.findOne({
    _id: actor.id,
    role: actor.role,
    active: true
  }).select({ _id: 1, role: 1 }).lean();
  if (session) query.session(session);
  const stored = await query.exec();
  if (!stored) {
    throw new ApiError(401, "INVALID_TOKEN", "Authentication token is invalid.");
  }
  if (stored.role !== "finance_head" && stored.role !== "super_admin") {
    forbidden();
  }
  return { id: String(stored._id), role: stored.role };
}

export async function requireFinanceProjectAccess(
  actor: { id: string; role: "finance_head" | "super_admin" },
  projectId: string,
  session?: ClientSession
): Promise<void> {
  if (!projectId.trim()) notFound();
  if (actor.role === "super_admin") return;
  /*
   * The operational Finance queue is role-wide. Its project task is therefore
   * the Finance Manager's project scope; retaining the task after completion
   * also retains access to the project's long-lived ledger.
   */
  const query = ProjectWorkflowTaskModel.exists({
    projectId,
    kind: "finance",
    assigneeRole: "finance_head"
  });
  if (session) query.session(session);
  if (!(await query.exec())) notFound();
}

async function financeWorkflowProjectIds(session?: ClientSession): Promise<string[]> {
  const query = ProjectWorkflowTaskModel.find({
    kind: "finance",
    assigneeRole: "finance_head"
  }).select({ projectId: 1, _id: 0 }).lean();
  if (session) query.session(session);
  const tasks = await query.exec();
  return [...new Set(tasks.map((task) => String(task.projectId)))];
}

export async function approvedFinanceEstimates(
  projectIds: readonly string[] | null,
  session: ClientSession,
  purpose: "current" | "approved_money" = "current"
): Promise<Row[]> {
  const leadFilter = projectIds === null
    ? { projectId: { $type: "string", $ne: "" } }
    : { projectId: { $in: projectIds } };
  const leads = await LeadModel.find(leadFilter)
    .select({ _id: 1, projectId: 1 })
    .session(session)
    .lean();
  const projectByLeadId = new Map(
    leads.map((lead) => [String(lead._id), String(lead.projectId)])
  );
  const directProjectFilter = projectIds === null
    ? { $type: "string", $ne: "" }
    : { $in: projectIds };
  const linkFilters: Row[] = [{ projectId: directProjectFilter }];
  if (leads.length > 0) {
    linkFilters.push({ leadId: { $in: leads.map((lead) => String(lead._id)) } });
  }
  const estimateStatus = purpose === "approved_money" ? approvedMoneyEstimateFilter : { status: "client_approved" };
  const estimates = await EstimateModel.find({ $and: [estimateStatus, { $or: linkFilters }] })
    .select({
      _id: 1,
      leadId: 1,
      projectId: 1,
      version: 1,
      status: 1,
      estimation: 1,
      propertyType: 1,
      bedroomCount: 1,
      rooms: 1,
      scopes: 1,
      selectedMainBasketIds: 1,
      selectedMainBasketClassifications: 1,
      lineItems: 1,
      subtotal: 1,
      gst: 1,
      total: 1,
      subtotalPaise: 1,
      gstPaise: 1,
      totalPaise: 1,
      pmcPaymentSummary: 1,
      roundOffPaise: 1,
      designPlanStatus: 1,
      designPlanVersion: 1,
      designPlanApprovedAt: 1,
      designPlanApprovedById: 1,
      designPlanApprovalSource: 1,
      clientDecisionAt: 1,
      reviews: 1,
      createdAt: 1,
      updatedAt: 1
    })
    .sort({ clientDecisionAt: -1, updatedAt: -1, _id: 1 })
    .session(session)
    .lean();
  const unresolvedLeadIds = [
    ...new Set(
      estimates
        .map((estimate) => String(estimate.leadId))
        .filter((leadId) => !projectByLeadId.has(leadId))
    )
  ];
  if (unresolvedLeadIds.length > 0) {
    const linkedLeads = await LeadModel.find({ _id: { $in: unresolvedLeadIds } })
      .select({ _id: 1, projectId: 1 })
      .session(session)
      .lean();
    for (const lead of linkedLeads) {
      const leadProjectId = nonEmptyIdentifier(lead.projectId);
      if (leadProjectId !== null) {
        projectByLeadId.set(String(lead._id), leadProjectId);
      }
    }
  }
  const requestedProjectIds = projectIds === null ? null : new Set(projectIds);
  const resolved: Row[] = [];
  for (const estimate of estimates) {
    const directProjectId = nonEmptyIdentifier(estimate.projectId);
    const leadProjectId = projectByLeadId.get(String(estimate.leadId)) ?? null;
    if (
      directProjectId !== null &&
      leadProjectId !== null &&
      directProjectId !== leadProjectId
    ) {
      throw new ApiError(
        409,
        "FINANCE_ESTIMATE_PROJECT_LINK_CONFLICT",
        "An approved Estimate is linked to different projects through its Estimate and Lead."
      );
    }
    const resolvedProjectId = directProjectId ?? leadProjectId;
    if (
      resolvedProjectId === null ||
      (requestedProjectIds !== null && !requestedProjectIds.has(resolvedProjectId))
    ) continue;
    resolved.push({ ...estimate, projectId: resolvedProjectId });
  }
  if (resolved.length === 0) return resolved;

  const currentSources: Row[] = [];
  for (const estimate of resolved) {
    if (!isCollaborativeEstimate(estimate) || estimate.estimation.workflowVersion !== 3) {
      currentSources.push(estimate);
      continue;
    }
    const { resolution, approval } = purpose === "approved_money"
      ? await resolveQuotationPaymentApproval(estimate, session)
      : await resolveCurrentQuotationApproval(estimate, session).then(resolution => ({
        resolution, approval: resolution.currentQuotationApproval
      }));
    if (resolution.quotationApprovalState === "source_issue") {
      financeSourceConflict("The current quotation approval source is invalid.");
    }
    if (approval) currentSources.push({
      ...estimate, _currentQuotationApproval: approval,
      ...(!resolution.currentQuotationApproved || estimate.status !== "client_approved" ? { _quotationReplacementPending: true } : {})
    });
  }
  if (currentSources.length === 0) return currentSources;

  const approvedRounds = await EstimateClientReviewRoundModel.find({
    estimateId: { $in: currentSources.map((estimate) => String(estimate._id)) },
    status: "approved",
    decision: "approve"
  })
    .select({
      _id: 1,
      estimateId: 1,
      projectId: 1,
      estimateVersion: 1,
      estimateSnapshot: 1,
      decisionSource: 1,
      decidedById: 1,
      decidedAt: 1
    })
    .sort({ estimateId: 1, decidedAt: -1, _id: 1 })
    .session(session)
    .lean();
  const roundsByEstimateId = new Map<string, Row[]>();
  for (const round of approvedRounds) {
    const estimateId = String(round.estimateId);
    const current = roundsByEstimateId.get(estimateId) ?? [];
    current.push(round);
    roundsByEstimateId.set(estimateId, current);
  }
  return currentSources.map((estimate) => ({
    ...estimate,
    _financeApproval: financeApprovalLineage(
      estimate,
      roundsByEstimateId.get(String(estimate._id)) ?? [],
      { currentApproval: estimate._currentQuotationApproval ?? undefined }
    ),
    _financeDesignApproval: financeDesignApproval(estimate)
  })).sort(compareApprovedEstimateSources);
}

function groupEstimatesByProject(estimates: readonly Row[]): Map<string, Row[]> {
  const grouped = new Map<string, Row[]>();
  for (const estimate of estimates) {
    const projectId = String(estimate.projectId);
    const existing = grouped.get(projectId) ?? [];
    existing.push(estimate);
    grouped.set(projectId, existing);
  }
  return grouped;
}

function canonicalApprovedEstimate(estimates: readonly Row[]): Row {
  if (estimates.length === 0) financeStateCorrupt();
  const [latest] = [...estimates].sort(compareApprovedEstimateSources);
  if (!latest) financeStateCorrupt();
  return latest;
}

function syntheticFinanceBucket(estimate: Row): Row {
  const approval = approvedEstimateLineage(estimate);
  const baseline = approval.baseline;
  const projectId = String(estimate.projectId);
  const designApproval = approvedDesignApproval(estimate);
  const createdAt = approval.occurredAt;
  const updatedAt = designApproval?.occurredAt ?? createdAt;
  return {
    _id: `finance-bucket-${projectId}`,
    projectId,
    estimateId: String(estimate._id),
    estimateVersion: approval.estimateVersion,
    estimateReviewRoundId: approval.estimateReviewRoundId,
    designPlanVersion: designApproval?.designPlanVersion ?? 0,
    currency: PROJECT_FINANCE_CURRENCY,
    ...baseline,
    directSpendPaise: 0,
    overheadPaise: 0,
    status: designApproval ? "open" : "pending_design",
    version: 1,
    openedAt: designApproval?.occurredAt ?? null,
    closedAt: null,
    createdAt,
    budgetApprovedAt: approval.occurredAt,
    updatedAt
  };
}

function financeBucketForRead(estimate: Row, materialized?: Row | null): Row {
  const readState = estimate._quotationReplacementPending === true ? { quotationReplacementPending: true } : {};
  if (!materialized) return { ...syntheticFinanceBucket(estimate), ...readState };
  materialized = { ...effectiveProjectFinanceBucket(materialized),
    ...readState,
    budgetApprovedAt: approvedEstimateLineage(estimate).occurredAt };
  requireMatchingApprovedSource(materialized, estimate);
  const designApproval = approvedDesignApproval(estimate);
  if (!designApproval) return materialized;
  if (materialized.status === "pending_design") {
    return {
      ...materialized,
      status: "open",
      designPlanVersion: designApproval.designPlanVersion,
      openedAt: designApproval.occurredAt,
      updatedAt: designApproval.occurredAt
    };
  }
  if (
    materialized.status !== "pending_design" &&
    Number(materialized.designPlanVersion) !== designApproval.designPlanVersion
  ) {
    financeSourceConflict(
      "The project budget does not match the approved Design plan version."
    );
  }
  return materialized;
}

export interface FinanceApprovalLineage {
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  baseline: ReturnType<typeof projectFinanceBaseline>;
  createdById: string;
  occurredAt: Date;
  immutable: boolean;
  snapshot: Row;
}

export interface FinanceDesignApproval {
  designPlanVersion: number;
  openedById: string;
  occurredAt: Date;
}

export interface FinanceApprovalLineageOptions {
  /** Backend-verified approval identity, scoped by the caller to current or display use. */
  currentApproval?: Pick<CurrentQuotationApproval, "reviewRoundId" | "estimateVersion">;
  /** Explicitly permit immutable historical presentation; never use for gates. */
  allowHistorical?: boolean;
}

export function financeApprovalLineage(
  estimate: Row,
  approvedRounds: readonly Row[],
  options: FinanceApprovalLineageOptions = {}
): FinanceApprovalLineage {
  const currentVersion = Number(estimate.version);
  if (!Number.isSafeInteger(currentVersion) || currentVersion < 1) {
    financeSourceConflict("The approved Estimate version is invalid.");
  }
  const reference = isCollaborativeEstimate(estimate) && estimate.estimation.workflowVersion === 3
    ? options.currentApproval ?? (options.allowHistorical ? currentEstimationApproval(estimate) : null)
    : currentEstimationApproval(estimate);
  if (isCollaborativeEstimate(estimate) && !reference) financeSourceConflict("The Estimate has no recorded approval source.");
  const approvedVersion = reference?.estimateVersion ?? (currentVersion > 1 ? currentVersion - 1 : 1);
  if (reference && approvedRounds.length === 0) financeSourceConflict("The immutable Estimate approval source is unavailable.");

  if (approvedRounds.length > 0) {
    const matching = approvedRounds.filter(
      (round) => Number(round.estimateVersion) === approvedVersion && (!reference || String(round._id) === reference.reviewRoundId)
    );
    if (matching.length !== 1) {
      financeSourceConflict(
        "The approved Estimate does not have one immutable Client-approval snapshot for its approved version."
      );
    }
    const round = matching[0]!;
    const roundProjectId = nonEmptyIdentifier(round.projectId);
    if (
      roundProjectId !== null &&
      roundProjectId !== String(estimate.projectId)
    ) {
      financeSourceConflict(
        "The immutable Estimate approval snapshot is linked to a different project."
      );
    }
    const createdById = nonEmptyIdentifier(round.decidedById);
    const occurredAt = approvalDate(round.decidedAt);
    if (
      createdById === null ||
      occurredAt === null ||
      !["client_portal", "admin_proof"].includes(String(round.decisionSource))
    ) {
      financeSourceConflict(
        "The immutable Estimate approval snapshot is missing decision evidence."
      );
    }
    return {
      estimateVersion: approvedVersion,
      estimateReviewRoundId: String(round._id),
      baseline: approvedMoneyBaseline(round.estimateSnapshot),
      createdById,
      occurredAt,
      immutable: true,
      snapshot: round.estimateSnapshot
    };
  }

  const approvalReviews = Array.isArray(estimate.reviews)
    ? estimate.reviews.filter((review: Row) =>
        review?.action === "client_approved" &&
        nonEmptyIdentifier(review.actorId) !== null &&
        approvalDate(review.occurredAt) !== null
      )
    : [];
  if (approvalReviews.length !== 1) {
    financeSourceConflict(
      "The legacy approved Estimate does not have one complete Client-approval record."
    );
  }
  const review = approvalReviews[0]!;
  return {
    estimateVersion: approvedVersion,
    estimateReviewRoundId: null,
    baseline: approvedMoneyBaseline(estimate),
    createdById: nonEmptyIdentifier(review.actorId)!,
    occurredAt: approvalDate(review.occurredAt)!,
    immutable: false,
    snapshot: estimate
  };
}

function financeDocumentMatchesLineage(
  document: Row,
  entry: Row,
  bucket: Row,
  estimate: Row
): boolean {
  bucket = effectiveProjectFinanceBucket(bucket);
  const documentReviewRoundId = document.estimateReviewRoundId == null
    ? null
    : String(document.estimateReviewRoundId);
  const bucketReviewRoundId = bucket.estimateReviewRoundId == null
    ? null
    : String(bucket.estimateReviewRoundId);
  if (
    String(document.entryId) !== String(entry._id) ||
    String(document.projectId) !== String(entry.projectId) ||
    String(document.bucketId) !== String(entry.bucketId) ||
    String(document.bucketId) !== String(bucket._id) ||
    String(document.estimateId) !== String(bucket.estimateId) ||
    Number(document.estimateVersion) !== Number(bucket.estimateVersion) ||
    documentReviewRoundId !== bucketReviewRoundId ||
    nullableString(document.sourceSectionId) !== nullableString(entry.sourceSectionId) ||
    nullableString(document.sourceLineItemKey) !== nullableString(entry.sourceLineItemKey)
  ) return false;
  if (entry.expenseClass !== "procurement") return true;

  try {
    const approval = approvedEstimateLineage(estimate);
    const lines = Array.isArray(approval.snapshot.lineItems)
      ? approval.snapshot.lineItems
      : [];
    return lines.some((line: Row, index: number) =>
      line?.included === true &&
      approvedEstimateLineItemKey({
        id: line.id,
        estimateId: String(estimate._id),
        estimateVersion: approval.estimateVersion,
        index
      }) === String(entry.sourceLineItemKey) &&
      (line.source === "configuration"
        ? String(line.mainBasketId) === String(entry.sourceSectionId) &&
          String(line.mainLineId) === String(line.catalogueId) &&
          configuredEstimateParentIsValid(line)
        : String(line.catalogueId).trim().toUpperCase().slice(0, 2) ===
          String(entry.sourceSectionId))
    );
  } catch {
    return false;
  }
}

export function financeDesignApproval(estimate: Row): FinanceDesignApproval | null {
  // New-flow opening is an explicit payment-confirmation transaction.
  if (isCollaborativeEstimate(estimate)) return null;
  if (estimate.designPlanStatus !== "approved") return null;
  const designPlanVersion = Number(estimate.designPlanVersion);
  const openedById = nonEmptyIdentifier(estimate.designPlanApprovedById);
  const occurredAt = approvalDate(estimate.designPlanApprovedAt);
  if (
    !Number.isSafeInteger(designPlanVersion) ||
    designPlanVersion < 1 ||
    openedById === null ||
    occurredAt === null ||
    !["client_portal", "admin_proof"].includes(
      String(estimate.designPlanApprovalSource)
    )
  ) {
    financeSourceConflict(
      "The approved Design plan is missing complete approval evidence."
    );
  }
  return { designPlanVersion, openedById, occurredAt };
}

function approvedMoneyBaseline(value: Row): ReturnType<typeof projectFinanceBaseline> {
  const source = value.estimateSnapshot ?? value;
  try {
    return projectFinanceBaseline({
      subtotalRupees: Number(source.subtotal),
      gstRupees: Number(source.gst),
      totalRupees: Number(source.total),
      subtotalPaise: source.subtotalPaise === undefined ? undefined : Number(source.subtotalPaise),
      gstPaise: source.gstPaise === undefined ? undefined : Number(source.gstPaise),
      totalPaise: source.totalPaise === undefined ? undefined : Number(source.totalPaise),
      roundOffPaise: source.roundOffPaise
    });
  } catch {
    financeSourceConflict("The approved Estimate contains invalid financial values.");
  }
}

/**
 * Ledger rows persist the approved Estimate line-item key, which is an opaque
 * identifier (and a synthetic `legacy-estimate-line:…` string for Estimates
 * saved before line ids existed). Clients must never display it, so resolve
 * every key back to its approved room and specification here.
 */
function approvedEstimateLineLabels(estimate: Row): Map<string, string> {
  const labels = new Map<string, string>();
  let approval: FinanceApprovalLineage;
  try {
    approval = approvedEstimateLineage(estimate);
  } catch {
    return labels;
  }
  const lines = Array.isArray(approval.snapshot?.lineItems)
    ? approval.snapshot.lineItems
    : [];
  lines.forEach((line: Row, index: number) => {
    if (line?.included !== true) return;
    let key: string;
    try {
      key = approvedEstimateLineItemKey({
        id: line.id,
        estimateId: String(estimate._id),
        estimateVersion: approval.estimateVersion,
        index
      });
    } catch {
      return;
    }
    const label = approvedEstimateLineLabel(line);
    if (label) labels.set(key, label);
  });
  return labels;
}

function approvedEstimateLineLabel(line: Row): string | null {
  if (line.source === "configuration") {
    const parts = [line.mainBasketName, line.subBasketName, line.itemType === "temporary" ? "Temporary item" : null, line.mainLineName, line.roomName]
      .map((value) => String(value ?? "").trim()).filter(Boolean);
    return parts.length === 0 ? null : parts.join(" · ");
  }
  const specification = String(line.specification ?? "").trim();
  const roomName = String(line.roomName ?? "").trim();
  const parts = [specification, roomName].filter(Boolean);
  return parts.length === 0 ? null : parts.join(" · ");
}

function approvedEstimateSectionLabels(estimate: Row): Map<string, string> {
  const labels = new Map<string, string>();
  const approval = approvedEstimateLineage(estimate);
  for (const line of Array.isArray(approval.snapshot?.lineItems) ? approval.snapshot.lineItems : []) {
    if (line?.source !== "configuration" || line.included !== true) continue;
    const id = String(line.mainBasketId ?? "").trim();
    const name = String(line.mainBasketName ?? "").trim();
    if (id && name) labels.set(id, name);
  }
  return labels;
}

function financeEntryDtoForApprovedSource(entry: Row, estimate: Row): FinanceLedgerEntryDto {
  return financeEntryDto(
    entry,
    null,
    approvedEstimateLineLabels(estimate).get(String(entry.sourceLineItemKey)) ?? null,
    approvedEstimateSectionLabels(estimate).get(String(entry.sourceSectionId)) ?? null
  );
}

function approvedEstimateLineage(estimate: Row): FinanceApprovalLineage {
  const lineage = estimate._financeApproval as FinanceApprovalLineage | undefined;
  if (!lineage) financeStateCorrupt();
  return lineage;
}

function approvedDesignApproval(estimate: Row): FinanceDesignApproval | null {
  return (estimate._financeDesignApproval as FinanceDesignApproval | null | undefined) ?? null;
}

function pendingBucketInput(estimate: Row): EnsurePendingFinanceBucketInput {
  const approval = approvedEstimateLineage(estimate);
  return {
    projectId: String(estimate.projectId),
    estimateId: String(estimate._id),
    estimateVersion: approval.estimateVersion,
    estimateReviewRoundId: approval.estimateReviewRoundId,
    approvedSubtotalRupees: approval.baseline.approvedSubtotalPaise / 100,
    approvedGstRupees: approval.baseline.approvedGstPaise / 100,
    approvedContractTotalRupees:
      approval.baseline.approvedContractTotalPaise / 100,
    approvedSubtotalPaise: approval.baseline.approvedSubtotalPaise,
    approvedGstPaise: approval.baseline.approvedGstPaise,
    approvedContractTotalPaise: approval.baseline.approvedContractTotalPaise,
    ...(approval.baseline.approvedRoundOffPaise === undefined ? {} : { approvedRoundOffPaise: approval.baseline.approvedRoundOffPaise }),
    createdById: approval.createdById,
    occurredAt: approval.occurredAt
  };
}

function requireMatchingApprovedSource(bucket: Row, estimate: Row): void {
  const approval = approvedEstimateLineage(estimate);
  requireMatchingBaseline(bucket, {
    projectId: String(estimate.projectId),
    estimateId: String(estimate._id),
    estimateVersion: approval.estimateVersion,
    estimateReviewRoundId: approval.estimateReviewRoundId,
    currency: PROJECT_FINANCE_CURRENCY,
    ...approval.baseline
  });
}

function compareApprovedEstimateSources(left: Row, right: Row): number {
  const leftApproval = approvedEstimateLineage(left);
  const rightApproval = approvedEstimateLineage(right);
  const approvalDifference = rightApproval.occurredAt.getTime() -
    leftApproval.occurredAt.getTime();
  if (approvalDifference !== 0) return approvalDifference;
  const updateDifference = validStoredDate(right.updatedAt).getTime() -
    validStoredDate(left.updatedAt).getTime();
  return updateDifference || String(left._id).localeCompare(String(right._id));
}

function approvalDate(value: unknown): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value as never);
  return Number.isNaN(date.getTime()) ? null : date;
}

function financeSourceConflict(message: string): never {
  throw new ApiError(409, "FINANCE_APPROVAL_SOURCE_CONFLICT", message);
}

function compareFinanceSources(left: Row, right: Row): number {
  const timeDifference = validStoredDate(right.updatedAt).getTime() -
    validStoredDate(left.updatedAt).getTime();
  return timeDifference || String(left._id).localeCompare(String(right._id));
}

function nonEmptyIdentifier(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized ? normalized : null;
}

function validStoredDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(value as never);
  if (!isValidDate(date)) financeStateCorrupt();
  return date;
}

async function financeSnapshotRead<T>(
  operation: (session: ClientSession) => Promise<T>
): Promise<T> {
  const result = await mongoose.connection.transaction(operation, {
    readConcern: { level: "snapshot" },
    readPreference: "primary"
  });
  if (result === undefined) financeStateCorrupt();
  return result;
}

interface NormalizedEntryInput {
  type: FinanceLedgerEntryType;
  expenseClass: FinanceExpenseClass | null;
  category: string;
  amountPaise: number;
  incurredAt: Date;
  description: string;
  vendor: string | null;
  reference: string | null;
  sourceSectionId: string | null;
  idempotencyKey: string;
}

function normalizeEntryInput(input: PostFinanceEntryInput): NormalizedEntryInput {
  if (!FINANCE_LEDGER_ENTRY_TYPES.includes(input.type)) {
    throw validationError("type", "Choose direct spending or overhead.");
  }
  try {
    assertFinanceAmount(input.amountPaise, "Finance entry amount");
  } catch {
    throw validationError("amountPaise", "Enter a valid amount in paise.");
  }
  if (input.amountPaise === 0) {
    throw validationError("amountPaise", "Finance entry amount must be greater than zero.");
  }
  let expenseClass: FinanceExpenseClass | null;
  if (input.type === "direct_spend") {
    if (
      typeof input.expenseClass !== "string" ||
      !(GENERIC_DIRECT_EXPENSE_CLASSES as readonly string[]).includes(
        input.expenseClass
      )
    ) {
      throw validationError(
        "expenseClass",
        "Classify direct spending as employee payment or other. Procurement requires an approved item and receipt."
      );
    }
    expenseClass = input.expenseClass;
  } else {
    if (input.expenseClass != null) {
      throw validationError(
        "expenseClass",
        "Overheads cannot be classified as direct project expenses."
      );
    }
    expenseClass = null;
  }
  const incurredAt = new Date(input.incurredAt);
  if (!isValidDate(incurredAt)) {
    throw validationError("incurredAt", "Enter a valid incurred date and time.");
  }
  return {
    type: input.type,
    expenseClass,
    category: requiredText(input.category, "category", 100),
    amountPaise: input.amountPaise,
    incurredAt,
    description: requiredText(input.description, "description", 1_000),
    vendor: optionalText(input.vendor, "vendor", 200),
    reference: optionalText(input.reference, "reference", 200),
    sourceSectionId: optionalText(input.sourceSectionId, "sourceSectionId", 64),
    idempotencyKey: requiredText(input.idempotencyKey, "idempotencyKey", 128, 8)
  };
}

export interface FinanceEnrichment {
  vendorExpenses?: VendorExpenses;
  commitmentSources: { assignments: Row[]; orders: Row[]; revisions: Row[]; entries: Row[] };
  projectNumber: string | null;
  procurementCostPaise: number;
  employeePaymentPaise: number;
  otherExpensePaise: number;
  overdueTaskCount: number;
}

function bucketDto(
  bucket: Row,
  project: Row,
  enrichment: FinanceEnrichment | undefined,
  observedAt: Date,
  includePaymentDetail = false
): ProjectFinanceBucketDto {
  bucket = effectiveProjectFinanceBucket(bucket);
  const resolvedEnrichment = enrichment ?? emptyEnrichment();
  const directSpendPaise = Number(bucket.directSpendPaise ?? 0);
  const classifiedSpendPaise = safePortfolioAdd(
    resolvedEnrichment.procurementCostPaise,
    resolvedEnrichment.employeePaymentPaise,
    "Classified project spending"
  );
  if (classifiedSpendPaise > directSpendPaise) financeStateCorrupt();
  /*
   * The residual includes explicit `other` and pre-classification legacy
   * entries. It is derived from the authoritative bucket counter so historic
   * data is never silently omitted from the project expense total.
   */
  const otherExpensePaise = directSpendPaise - classifiedSpendPaise;
  const vendor = resolvedEnrichment.vendorExpenses;
  const incremental = vendor?.amountPaise ?? 0;
  const position = projectFinancePosition({
    approvedSubtotalPaise: Number(bucket.approvedSubtotalPaise),
    costBudgetPaise: Number(bucket.costBudgetPaise),
    directSpendPaise: safeAddFinanceAmounts(directSpendPaise, incremental, "Project direct spending"),
    overheadPaise: Number(bucket.overheadPaise ?? 0)
  });
  const deadline = projectDeadline(project, observedAt);
  const costBudgetPaise = Number(bucket.costBudgetPaise);
  const financeRisk = financeRiskFactors({
    projectId: String(bucket.projectId),
    projectCompleted: project.status === "completed",
    costBudgetPaise,
    recordedCostPaise: position.recordedCostPaise
  });
  const budgetStatus: ProjectFinanceBudgetStatus = financeRisk.some((factor) => factor.level === "red")
    ? "over_budget"
    : costBudgetPaise === 0 ? "no_budget"
      : financeRisk.some((factor) => factor.level === "yellow") ? "at_risk" : "within_budget";
  return {
    ...(bucket.quotationReplacementPending === true ? { quotationReplacementPending: true as const } : {}),
    ...(bucket.effectiveBaseline ? { baselinePhase: bucket.effectiveBaseline.phase, originalApprovedContractTotalPaise: Number(bucket.originalApprovedContractTotalPaise) } : [2, 3].includes(bucket.estimationWorkflowVersion) ? { baselinePhase: "pre" as const } : {}),
    id: String(bucket._id),
    projectId: String(bucket.projectId),
    projectName: String(project.name),
    projectNumber: resolvedEnrichment.projectNumber,
    projectStatus: String(project.status),
    clientId: nonEmptyIdentifier(project.clientId),
    clientName: nonEmptyIdentifier(project.clientName),
    ...(bucket.budgetApprovedAt ? { budgetApprovedAt: new Date(bucket.budgetApprovedAt).toISOString() } : {}),
    budgetStatus,
    budgetUtilizationBps: costBudgetPaise === 0 ? null
      : Math.round(position.recordedCostPaise / costBudgetPaise * 10_000),
    estimateId: String(bucket.estimateId),
    estimateVersion: Number(bucket.estimateVersion),
    estimateReviewRoundId: bucket.estimateReviewRoundId == null
      ? null
      : String(bucket.estimateReviewRoundId),
    designPlanVersion: Number(bucket.designPlanVersion),
    currency: PROJECT_FINANCE_CURRENCY,
    approvedSubtotalPaise: Number(bucket.approvedSubtotalPaise),
    approvedGstPaise: Number(bucket.approvedGstPaise),
    approvedContractTotalPaise: Number(bucket.approvedContractTotalPaise),
    ...(bucket.approvedRoundOffPaise === undefined ? {} : { approvedRoundOffPaise: Number(bucket.approvedRoundOffPaise) }),
    targetMarginBps: PROJECT_FINANCE_TARGET_MARGIN_BPS,
    targetProfitPaise: Number(bucket.targetProfitPaise),
    costBudgetPaise: Number(bucket.costBudgetPaise),
    procurementCostPaise: safeAddFinanceAmounts(resolvedEnrichment.procurementCostPaise, incremental, "Procurement expenses"),
    ...(vendor && (vendor.unresolved || incremental > 0) ? { vendorExpenses: {
      amountPaise: incremental,
      unresolved: vendor.unresolved,
      ...(includePaymentDetail ? { payments: vendor.payments.map(({ transactionId, orderId, paidAt, amountPaise }) =>
        ({ transactionId, orderId, paidAt: paidAt.toISOString(), amountPaise })) } : {})
    } } : {}),
    employeePaymentPaise: resolvedEnrichment.employeePaymentPaise,
    otherExpensePaise,
    ...position,
    commitmentBudget: projectFinanceCommitmentBudget({
      ...resolvedEnrichment.commitmentSources,
      vendorPayments: vendor?.payments,
      coveredEntryRelief: vendor?.coveredEntryRelief,
      unresolvedVendorExpenses: vendor?.unresolved,
      projectId: String(bucket.projectId),
      projectCompleted: project.status === "completed",
      costBudgetPaise,
      recordedCostPaise: position.recordedCostPaise
    }),
    ...deadline,
    overdueTaskCount: resolvedEnrichment.overdueTaskCount,
    status: bucket.status,
    version: Number(bucket.version),
    openedAt: nullableIso(bucket.openedAt),
    closedAt: nullableIso(bucket.closedAt),
    createdAt: new Date(bucket.createdAt).toISOString(),
    updatedAt: new Date(bucket.updatedAt).toISOString()
  };
}

export async function projectFinanceBucketDtoForTransaction(
  projectId: string,
  bucket: Row,
  observedAt: Date,
  session: ClientSession
): Promise<ProjectFinanceBucketDto> {
  const project = await ProjectModel.findById(projectId)
    .select({ _id: 1, name: 1, status: 1, clientId: 1, clientName: 1, plannedEndAt: 1, plannedEndProvenance: 1, executionTiming: 1, actualStartAt: 1, actualEndAt: 1 })
    .session(session)
    .lean();
  if (!project || String(bucket.projectId) !== projectId) notFound();
  const enrichments = await loadFinanceEnrichments(
    [projectId],
    observedAt,
    session
  );
  return bucketDto(bucket, project, enrichments.get(projectId), observedAt);
}

// Keep the original write transactions independent of payment-history reads.
async function loadExpenseReportEnrichments(projectIds: string[], observedAt: Date, session: ClientSession, history = false) {
  const result = await loadFinanceEnrichments(projectIds, observedAt, session, history);
  if (!result.size) return result;
  const expenses = await readVendorExpenses([...result.keys()], session);
  for (const [id, enrichment] of result) enrichment.vendorExpenses = expenses.get(id);
  return result;
}

async function loadFinanceEnrichments(
  projectIds: readonly string[],
  observedAt: Date,
  session?: ClientSession,
  history = false
): Promise<Map<string, FinanceEnrichment>> {
  const uniqueIds = [...new Set(projectIds)];
  const result = new Map(
    uniqueIds.map((projectId) => [projectId, emptyEnrichment()])
  );
  if (uniqueIds.length === 0) return result;
  const numbers = await readProjectNumbers(uniqueIds, session);
  for (const projectId of uniqueIds) result.get(projectId)!.projectNumber = numbers.get(projectId) ?? null;

  const spendingAggregate = FinanceLedgerEntryModel.aggregate<Row>([
    {
      $match: {
        projectId: { $in: uniqueIds },
        type: "direct_spend",
        status: "posted"
      }
    },
    {
      $group: {
        _id: "$projectId",
        procurementCostPaise: {
          $sum: {
            $cond: [
              { $eq: ["$expenseClass", "procurement"] },
              "$amountPaise",
              0
            ]
          }
        },
        employeePaymentPaise: {
          $sum: {
            $cond: [
              { $eq: ["$expenseClass", "employee_payment"] },
              "$amountPaise",
              0
            ]
          }
        }
      }
    }
  ]);
  const overdueTaskQuery = ProjectWorkflowTaskModel.find({
    projectId: { $in: uniqueIds },
    preparationOnly: { $ne: true },
    status: { $in: ["open", "in_progress"] }
  }).select({ projectId: 1, kind: 1, openedAt: 1, dueAt: 1 }).lean();
  if (session) {
    spendingAggregate.session(session);
    overdueTaskQuery.session(session);
  }
  let spendingRows: Row[];
  let taskRows: Row[];
  if (session) {
    /* The Mongo driver forbids parallel operations on one transaction session. */
    spendingRows = await spendingAggregate.exec();
    taskRows = await overdueTaskQuery.exec() as Row[];
  } else {
    [spendingRows, taskRows] = await Promise.all([
      spendingAggregate.exec(),
      overdueTaskQuery.exec() as Promise<Row[]>
    ]);
  }
  // Keep these reads in this snapshot, and batch across only authorized projects.
  const orderQuery = ProjectPurchaseOrderModel.find({ projectId: { $in: uniqueIds } }).select({
    _id: 1, projectId: 1, vendorId: 1, status: 1, cancelledAt: 1, tenderAwardId: 1,
    ...(history ? { approvedAt: 1, "decisions.revisionId": 1, "decisions.revision": 1,
      "decisions.decision": 1, "decisions.decidedAt": 1, "receipts.kind": 1,
      "receipts.revisionId": 1, "receipts.recordedAt": 1 } : {}),
    approvedRevisionId: 1, approvedRevision: 1, approvedNetPaise: 1, approvedGstPaise: 1, approvedTotalPaise: 1
  }).lean();
  if (session) orderQuery.session(session);
  const orders = await orderQuery.exec();
  const assignmentQuery = VendorWorkAssignmentModel.find({ projectId: { $in: uniqueIds } }).select({
    ...(history ? { createdAt: 1 } : {}),
    projectId: 1, vendorId: 1, orderId: 1, orderRevision: 1, lineId: 1, status: 1, procurementItemId: 1
  }).lean();
  if (session) assignmentQuery.session(session);
  for (const assignment of await assignmentQuery.exec()) {
    result.get(String(assignment.projectId))!.commitmentSources.assignments.push(assignment);
  }
  const approvedRevisionIds = [...new Set(orders.flatMap(order => typeof order.approvedRevisionId === "string" ? [order.approvedRevisionId] : []))];
  const revisionQuery = ProjectPurchaseOrderRevisionModel.find({ projectId: { $in: uniqueIds }, _id: { $in: approvedRevisionIds } }).select({
    _id: 1, projectId: 1, orderId: 1, vendorId: 1, tenderAwardId: 1, revision: 1, estimateId: 1, estimateVersion: 1,
    netPaise: 1, gstPaise: 1, totalPaise: 1, lines: 1
  }).lean();
  if (session) revisionQuery.session(session);
  const revisions = await revisionQuery.exec();
  const entryQuery = FinanceLedgerEntryModel.find({ projectId: { $in: uniqueIds }, type: "direct_spend", expenseClass: "procurement", status: "posted" }).select({
    _id: 1, projectId: 1, type: 1, expenseClass: 1, status: 1, amountPaise: 1, purchaseOrderId: 1, paymentMilestoneId: 1
  }).lean();
  if (session) entryQuery.session(session);
  const commitmentEntries = await entryQuery.exec();
  for (const order of orders) result.get(String(order.projectId))!.commitmentSources.orders.push(order);
  for (const revision of revisions) {
    let financeRoutingResolved = false, financeNetPaise = 0;
    const financeLineIds: string[] = [];
    try {
      const lines = await classifyIssuedLines(String(revision.projectId), revision.lines, session);
      const financeLines = lines.filter(line => line.route === "lisno_finance");
      for (const line of financeLines) financeLineIds.push(line.orderLineId);
      financeNetPaise = financeLines.reduce((sum, line) => sum + line.netPaise, 0);
      financeRoutingResolved = Number.isSafeInteger(financeNetPaise);
    } catch (error) {
      // Preserve storage failures; only unavailable immutable scope becomes reconciliation.
      if (!(error instanceof Error) || error.name !== "Error") throw error;
    }
    result.get(String(revision.projectId))!.commitmentSources.revisions.push({ ...revision, financeRoutingResolved, financeNetPaise, financeLineIds });
  }
  for (const entry of commitmentEntries) result.get(String(entry.projectId))!.commitmentSources.entries.push(entry);
  for (const row of spendingRows) {
    const projectId = String(row._id);
    const current = result.get(projectId);
    if (!current) continue;
    current.procurementCostPaise = safeStoredAmount(row.procurementCostPaise);
    current.employeePaymentPaise = safeStoredAmount(row.employeePaymentPaise);
  }
  for (const row of taskRows) {
    const projectId = String(row.projectId);
    const current = result.get(projectId);
    if (!current) continue;
    const openedAt = new Date(row.openedAt);
    if (!isValidDate(openedAt)) financeStateCorrupt();
    const dueAt = row.dueAt == null
      ? workflowTaskDueAt(row.kind as ProjectWorkflowTaskKind, openedAt)
      : new Date(row.dueAt);
    if (!isValidDate(dueAt)) financeStateCorrupt();
    if (dueAt.getTime() < observedAt.getTime()) {
      current.overdueTaskCount += 1;
    }
  }
  return result;
}

function projectDeadline(project: Row, observedAt: Date): {
  deadlineAt: string | null;
  overdueDays: number;
  deadlineStatus: ProjectDeadlineStatus;
} {
  const resolvedDeadline = operationalProjectDeadline(project);
  if (!resolvedDeadline) return { deadlineAt: null, overdueDays: 0, deadlineStatus: "unavailable" };
  const deadlineAt = new Date(resolvedDeadline);
  const isCompleted = project.status === "completed";
  const actualEndAt = project.actualEndAt == null
    ? null
    : new Date(project.actualEndAt);
  if (actualEndAt && !isValidDate(actualEndAt)) financeStateCorrupt();
  if (isCompleted && actualEndAt === null) {
    return {
      deadlineAt: deadlineAt.toISOString(),
      overdueDays: 0,
      deadlineStatus: "completed_date_unknown"
    };
  }
  const comparisonAt = isCompleted ? actualEndAt! : observedAt;
  const crossedDeadline = comparisonAt.getTime() > deadlineAt.getTime();
  const overdueDays = crossedDeadline
    ? Math.ceil(
        (comparisonAt.getTime() - deadlineAt.getTime()) / (24 * 60 * 60 * 1_000)
      )
    : 0;
  return {
    deadlineAt: deadlineAt.toISOString(),
    overdueDays,
    deadlineStatus: isCompleted
      ? crossedDeadline ? "completed_late" : "completed_on_time"
      : crossedDeadline ? "overdue" : "on_track"
  };
}

function portfolioSummary(
  buckets: readonly Row[],
  projectsById: ReadonlyMap<string, Row>,
  enrichments: ReadonlyMap<string, FinanceEnrichment>,
  observedAt: Date,
  dashboardItems?: ProjectFinanceBucketDto[]
): ProjectFinancePortfolioSummary {
  const summary = emptyPortfolioSummary();
  const commitmentBudgets: ProjectFinanceCommitmentBudget[] = [];
  for (const bucket of buckets) {
    const projectId = String(bucket.projectId);
    const project = projectsById.get(projectId);
    if (!project) financeStateCorrupt();
    const item = bucketDto(
      bucket,
      project,
      enrichments.get(projectId),
      observedAt
    );
    if (item.vendorExpenses?.unresolved) summary.vendorExpensesUnresolved = true;
    dashboardItems?.push(item);
    commitmentBudgets.push(item.commitmentBudget);
    summary.projectCount += 1;
    for (const key of [
      "approvedContractTotalPaise",
      "approvedGstPaise",
      "approvedSubtotalPaise",
      "targetProfitPaise",
      "costBudgetPaise",
      "procurementCostPaise",
      "employeePaymentPaise",
      "otherExpensePaise",
      "directSpendPaise",
      "overheadPaise",
      "recordedCostPaise",
      "remainingBudgetPaise",
      "currentProfitPaise"
    ] as const) {
      summary[key] = safePortfolioAdd(summary[key], item[key], key, true);
    }
    if (item.approvedRoundOffPaise !== undefined) {
      summary.approvedRoundOffPaise = safePortfolioAdd(
        summary.approvedRoundOffPaise ?? 0, item.approvedRoundOffPaise, "approvedRoundOffPaise", true
      );
    }
    if (item.overBudget) summary.overBudgetProjectCount += 1;
    if (item.deadlineStatus === "overdue") {
      summary.overdueProjectCount += 1;
    }
    if (item.deadlineStatus === "completed_late") {
      summary.lateCompletedProjectCount += 1;
    }
    summary.overdueTaskCount = safePortfolioAdd(
      summary.overdueTaskCount,
      item.overdueTaskCount,
      "overdueTaskCount"
    );
  }
  summary.commitmentBudget = portfolioFinanceCommitmentBudget(commitmentBudgets);
  summary.currentMarginBps = portfolioMarginBps(
    summary.currentProfitPaise,
    summary.approvedSubtotalPaise
  );
  return summary;
}

// The organization dashboard remains a recorded-cost contract.
function emptyPortfolioSummary(): ProjectFinancePortfolioSummary {
  return {
    commitmentBudget: portfolioFinanceCommitmentBudget([]),
    projectCount: 0,
    approvedContractTotalPaise: 0,
    approvedGstPaise: 0,
    approvedSubtotalPaise: 0,
    targetProfitPaise: 0,
    costBudgetPaise: 0,
    procurementCostPaise: 0,
    employeePaymentPaise: 0,
    otherExpensePaise: 0,
    directSpendPaise: 0,
    overheadPaise: 0,
    recordedCostPaise: 0,
    remainingBudgetPaise: 0,
    currentProfitPaise: 0,
    currentMarginBps: null,
    overBudgetProjectCount: 0,
    overdueProjectCount: 0,
    lateCompletedProjectCount: 0,
    overdueTaskCount: 0
  };
}

function emptyEnrichment(): FinanceEnrichment {
  return {
    commitmentSources: { assignments: [], orders: [], revisions: [], entries: [] },
    projectNumber: null,
    procurementCostPaise: 0,
    employeePaymentPaise: 0,
    otherExpensePaise: 0,
    overdueTaskCount: 0
  };
}

function requireCompletePortfolio(
  buckets: readonly Row[],
  projectsById: ReadonlyMap<string, Row>
): void {
  if (buckets.some((bucket) => !projectsById.has(String(bucket.projectId)))) {
    financeStateCorrupt();
  }
}

function safeStoredAmount(value: unknown): number {
  const amount = Number(value ?? 0);
  if (!Number.isSafeInteger(amount) || amount < 0) financeStateCorrupt();
  return amount;
}

function safePortfolioAdd(
  left: number,
  right: number,
  label: string,
  allowSigned = false
): number {
  if (
    !Number.isSafeInteger(left) ||
    !Number.isSafeInteger(right) ||
    (!allowSigned && (left < 0 || right < 0))
  ) financeStateCorrupt();
  const sum = left + right;
  if (!Number.isSafeInteger(sum)) {
    throw new ApiError(
      500,
      "FINANCE_PORTFOLIO_TOO_LARGE",
      `The ${label} portfolio total exceeds the supported reporting range.`
    );
  }
  return sum;
}

function portfolioMarginBps(profitPaise: number, revenuePaise: number): number | null {
  if (revenuePaise === 0) return null;
  const negative = profitPaise < 0;
  const rounded = (
    BigInt(Math.abs(profitPaise)) * 10_000n + BigInt(Math.floor(revenuePaise / 2))
  ) / BigInt(revenuePaise);
  const value = Number(negative ? -rounded : rounded);
  if (!Number.isSafeInteger(value)) financeStateCorrupt();
  return value;
}

export function financeSupportingDocumentDto(
  document: Row
): FinanceSupportingDocumentDto {
  return {
    id: String(document._id),
    originalFilename: String(document.originalFilename),
    mimeType: document.mimeType,
    sizeBytes: Number(document.sizeBytes),
    createdAt: new Date(document.createdAt).toISOString()
  };
}

export function financeEntryDto(
  entry: Row,
  supportingDocument?: Row | null,
  sourceLineItemLabel?: string | null,
  configuredSectionLabel?: string | null
): FinanceLedgerEntryDto {
  const sourceSectionId = nullableString(entry.sourceSectionId);
  const sourceLineItemKey = nullableString(entry.sourceLineItemKey);
  return {
    id: String(entry._id),
    bucketId: String(entry.bucketId),
    projectId: String(entry.projectId),
    type: entry.type,
    expenseClass: entry.expenseClass == null
      ? null
      : entry.expenseClass,
    category: String(entry.category),
    amountPaise: Number(entry.amountPaise),
    incurredAt: new Date(entry.incurredAt).toISOString(),
    description: String(entry.description),
    vendor: nullableString(entry.vendor),
    reference: nullableString(entry.reference),
    sourceSectionId,
    sourceLineItemKey,
    purchaseOrderId: nullableString(entry.purchaseOrderId),
    paymentMilestoneId: nullableString(entry.paymentMilestoneId),
    sourceSectionLabel: sourceSectionId === null
      ? null
      : configuredSectionLabel?.trim() || projectWorkflowSectionLabel(sourceSectionId),
    sourceLineItemLabel: sourceLineItemKey === null
      ? null
      : sourceLineItemLabel?.trim() || null,
    supportingDocument: supportingDocument
      ? financeSupportingDocumentDto(supportingDocument)
      : null,
    idempotencyKey: String(entry.idempotencyKey),
    status: entry.status,
    version: Number(entry.version),
    createdById: String(entry.createdById),
    voidedAt: nullableIso(entry.voidedAt),
    voidedById: nullableString(entry.voidedById),
    voidReason: nullableString(entry.voidReason),
    createdAt: new Date(entry.createdAt).toISOString(),
    updatedAt: new Date(entry.updatedAt).toISOString()
  };
}

function requireMatchingBaseline(bucket: Row, expected: Row): void {
  bucket = effectiveProjectFinanceBucket(bucket);
  const keys = [
    "projectId",
    "estimateId",
    "estimateVersion",
    "estimateReviewRoundId",
    "currency",
    "approvedSubtotalPaise",
    "approvedGstPaise",
    "approvedContractTotalPaise",
    "approvedRoundOffPaise",
    "targetMarginBps",
    "targetProfitPaise",
    "costBudgetPaise"
  ] as const;
  if (keys.some((key) => key === "approvedRoundOffPaise"
    ? bucket[key] !== expected[key]
    : String(bucket[key] ?? "") !== String(expected[key] ?? ""))) {
    throw new ApiError(
      409,
      "FINANCE_BUCKET_SOURCE_CONFLICT",
      "A different approved Estimate is already linked to this project budget."
    );
  }
}

function requireMatchingReplay(entry: Row, expected: NormalizedEntryInput): void {
  if (
    entry.type !== expected.type ||
    nullableString(entry.expenseClass) !== expected.expenseClass ||
    String(entry.category) !== expected.category ||
    Number(entry.amountPaise) !== expected.amountPaise ||
    new Date(entry.incurredAt).getTime() !== expected.incurredAt.getTime() ||
    String(entry.description) !== expected.description ||
    nullableString(entry.vendor) !== expected.vendor ||
    nullableString(entry.reference) !== expected.reference ||
    nullableString(entry.sourceSectionId) !== expected.sourceSectionId
  ) {
    throw duplicateConflict();
  }
}

function validateLifecycleInput(input: EnsurePendingFinanceBucketInput): void {
  if (
    !input.projectId.trim() ||
    !input.estimateId.trim() ||
    !input.createdById.trim() ||
    !Number.isSafeInteger(input.estimateVersion) ||
    input.estimateVersion < 1 ||
    !isValidDate(input.occurredAt)
  ) {
    throw new TypeError("Approved project finance input is invalid.");
  }
}

function validatePagination(input: ProjectFinancePagination): void {
  if (
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 100 ||
    !Number.isSafeInteger(input.offset) ||
    input.offset < 0
  ) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.");
  }
}

function requiredText(
  value: unknown,
  field: string,
  maximum: number,
  minimum = 1
): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (normalized.length < minimum || normalized.length > maximum) {
    throw validationError(field, `Enter between ${minimum} and ${maximum} characters.`);
  }
  return normalized;
}

function optionalText(
  value: unknown,
  field: string,
  maximum: number
): string | null {
  if (value == null || value === "") return null;
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > maximum) {
    throw validationError(field, `Enter no more than ${maximum} characters.`);
  }
  return normalized;
}

function validationError(field: string, message: string): ApiError {
  return new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", {
    [field]: message
  });
}

function duplicateConflict(): ApiError {
  return new ApiError(
    409,
    "FINANCE_IDEMPOTENCY_CONFLICT",
    "This finance entry key was already used for different entry details."
  );
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null &&
    "code" in error && (error as { code?: unknown }).code === 11_000;
}

function nullableString(value: unknown): string | null {
  return value == null ? null : String(value);
}

function nullableIso(value: unknown): string | null {
  return value == null ? null : new Date(value as never).toISOString();
}

function isValidDate(value: Date): boolean {
  return !Number.isNaN(value.getTime());
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

function forbidden(): never {
  throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
}

function financeStateCorrupt(): never {
  throw new Error("Project finance storage is inconsistent.");
}
