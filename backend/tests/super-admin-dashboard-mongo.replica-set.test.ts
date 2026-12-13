import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as history from "../src/services/dashboard-budget-history.js";
import * as vendorExpenses from "../src/services/project-vendor-expenses.js";
import { ProcurementPaymentTransactionModel } from "../src/models/ProcurementPaymentTransaction.js";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateClientResponseProofModel } from "../src/models/EstimateClientResponseProof.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignPlanResponseProofModel } from "../src/models/DesignPlanResponseProof.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import {
  memorySuperAdminDashboardOverview,
  memorySuperAdminDashboardProjects,
  memorySuperAdminDashboardWorkforce,
  mongoSuperAdminDashboardProjects,
  mongoSuperAdminDashboardOverview,
  mongoSuperAdminDashboardProjectPipeline,
  mongoSuperAdminDashboardWorkforce
} from "../src/repositories/super-admin-dashboard.js";
import { demoSeedData } from "../src/seed/data.js";
import type {
  DashboardProjectFilters,
  DashboardWorkforceFilters
} from "../src/contracts/super-admin-dashboard.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { calculateKpi } from "../src/domain/kpi.js";
import type { KpiTask } from "../src/contracts/domain.js";
import type { UserRecord } from "../src/repositories/types.js";

const OBSERVED_AT = "2026-08-30T12:00:00.000Z";
const PERIOD_START_AT = "2026-08-24T00:00:00.000Z";
const PERIOD_END_AT = "2026-08-30T23:59:59.999Z";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("super-admin-dashboard-filter-tests");
}, 120_000);

beforeEach(async () => {
  await replica.clear();
});

afterAll(async () => {
  await replica.stop();
});

function project(id: string, name: string, plannedEndAt: string) {
  return {
    _id: id,
    name,
    clientId: null,
    clientName: "Dashboard Client",
    clientEmail: `${id}@example.test`,
    clientEmailNormalized: `${id}@example.test`,
    clientMobile: "9000000000",
    clientAddress: "Pune",
    initiatingDesignerId: null,
    assignedEstimatorId: null,
    assignedDesignerIds: [],
    managerId: null,
    status: "active" as const,
    location: "Pune",
    plannedStartAt: new Date("2026-08-01T00:00:00.000Z"),
    plannedEndAt: new Date(plannedEndAt),
    plannedEndProvenance: { source: "manual", date: plannedEndAt, recordedAt: "2026-08-01T00:00:00.000Z", recordedById: "dashboard-test-creator" },
    actualStartAt: new Date("2026-08-01T00:00:00.000Z"),
    actualEndAt: null,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    updatedAt: new Date("2026-08-01T00:00:00.000Z")
  };
}

function memoryProject(id: string, name: string, plannedEndAt: string) {
  return {
    id,
    name,
    clientId: null,
    clientName: "Dashboard Client",
    clientEmail: `${id}@example.test`,
    clientEmailNormalized: `${id}@example.test`,
    clientMobile: "9000000000",
    clientAddress: "Pune",
    initiatingDesignerId: null,
    assignedEstimatorId: null,
    assignedDesignerIds: [],
    managerId: null,
    status: "active" as const,
    location: "Pune",
    plannedStartAt: "2026-08-01T00:00:00.000Z",
    plannedEndAt,
    plannedEndProvenance: { source: "manual" as const, date: plannedEndAt, recordedAt: "2026-08-01T00:00:00.000Z", recordedById: "dashboard-test-creator" },
    actualStartAt: "2026-08-01T00:00:00.000Z",
    actualEndAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z"
  };
}

function worker(id: string, name: string) {
  return {
    _id: id,
    name,
    email: `${id}@example.test`,
    emailNormalized: `${id}@example.test`,
    passwordHash: "unused-by-dashboard-test",
    role: "worker_electrician" as const,
    active: true,
    accountKind: "standard" as const,
    version: 1,
    sessionVersion: 1,
    managerId: null,
    authorizedClientIds: [],
    createdAt: new Date(OBSERVED_AT),
    updatedAt: new Date(OBSERVED_AT)
  };
}

function executionTask(id: string, projectId: string, assigneeUserId: string | null) {
  return {
    _id: id,
    dedupeKey: `${id}:dedupe`,
    projectId,
    estimateId: `${projectId}:estimate`,
    designPlanVersion: 1,
    kind: "trade_execution" as const,
    title: "Electrical execution",
    description: "",
    assigneeRole: "worker_electrician" as const,
    assigneeUserId,
    sourceSectionId: `${projectId}:section`,
    sourceLineItemKey: `${projectId}:line`,
    roomName: "Kitchen",
    status: "in_progress" as const,
    progress: 25,
    version: 1,
    openedAt: new Date("2026-08-29T00:00:00.000Z"),
    dueAt: new Date("2026-09-08T00:00:00.000Z"),
    plannedEffort: 8,
    completedAt: null,
    createdAt: new Date("2026-08-29T00:00:00.000Z"),
    updatedAt: new Date("2026-08-29T00:00:00.000Z")
  };
}

async function approvedFinanceProject(input: {
  id: string;
  subtotalRupees: number;
  directSpendPaise: number;
  withBucket?: boolean;
}) {
  const estimateId = `${input.id}:estimate`;
  const leadId = `${input.id}:lead`;
  const approvedSubtotalPaise = input.subtotalRupees * 100;
  const gstRupees = Math.round(input.subtotalRupees * 18 / 100);
  const approvedGstPaise = gstRupees * 100;
  await ProjectModel.create(project(input.id, input.id, "2026-09-30T00:00:00.000Z"));
  await LeadModel.create({
    _id: leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    clientName: "Dashboard Client",
    clientEmail: `${input.id}@example.test`,
    clientMobile: "9000000000",
    projectName: input.id,
    location: "Pune",
    propertyType: "apartment",
    source: "dashboard-test",
    stage: "won",
    nextAction: "None",
    nextActionAt: new Date("2026-09-30T00:00:00.000Z")
  });
  await EstimateModel.create({
    _id: estimateId,
    leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    version: 2,
    status: "client_approved",
    propertyType: "apartment",
    rooms: [],
    scopes: [],
    lineItems: [],
    subtotal: input.subtotalRupees,
    gst: gstRupees,
    total: input.subtotalRupees + gstRupees,
    approvalRequired: false,
    designPlanStatus: null,
    designPlanVersion: 0,
    clientDecisionAt: new Date("2026-08-25T00:00:00.000Z"),
    reviews: [{
      actorId: "dashboard-client",
      action: "client_approved",
      note: "Approved",
      occurredAt: new Date("2026-08-25T00:00:00.000Z")
    }]
  });
  if (input.withBucket === false) return;
  await ProjectFinanceBucketModel.create({
    _id: `${input.id}:bucket`,
    projectId: input.id,
    estimateId,
    estimateVersion: 1,
    estimateReviewRoundId: null,
    designPlanVersion: 0,
    currency: "INR",
    approvedSubtotalPaise,
    approvedGstPaise,
    approvedContractTotalPaise: approvedSubtotalPaise + approvedGstPaise,
    targetMarginBps: 2_000,
    targetProfitPaise: approvedSubtotalPaise / 5,
    costBudgetPaise: approvedSubtotalPaise * 4 / 5,
    directSpendPaise: input.directSpendPaise,
    overheadPaise: 0,
    status: "pending_design",
    version: 1,
    createdById: "dashboard-owner"
  });
}

async function approvedProcurementProject(input: {
  id: string;
  lineAmountRupees: number;
  postedSpendPaise: number;
  taskProgress: number;
}) {
  const estimateId = `${input.id}:estimate`;
  const leadId = `${input.id}:lead`;
  const bucketId = `${input.id}:bucket`;
  const lineId = `${input.id}:line`;
  const subtotalRupees = input.lineAmountRupees;
  const gstRupees = Math.round(subtotalRupees * 18 / 100);
  const subtotalPaise = subtotalRupees * 100;
  const gstPaise = gstRupees * 100;
  await ProjectModel.create(project(input.id, input.id, "2026-09-30T00:00:00.000Z"));
  await LeadModel.create({
    _id: leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    clientName: "Dashboard Client",
    clientEmail: `${input.id}@example.test`,
    clientMobile: "9000000000",
    projectName: input.id,
    location: "Pune",
    propertyType: "apartment",
    source: "dashboard-test",
    stage: "won",
    nextAction: "None",
    nextActionAt: new Date("2026-09-30T00:00:00.000Z")
  });
  await EstimateModel.create({
    _id: estimateId,
    leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    version: 2,
    status: "client_approved",
    propertyType: "apartment",
    rooms: [],
    scopes: [],
    lineItems: [{
      id: lineId,
      catalogueId: "EL-001",
      roomName: "Kitchen",
      specification: "Wiring",
      unit: "lot",
      rate: input.lineAmountRupees,
      quantity: 1,
      included: true,
      amount: input.lineAmountRupees
    }],
    subtotal: subtotalRupees,
    gst: gstRupees,
    total: subtotalRupees + gstRupees,
    approvalRequired: false,
    designPlanStatus: "approved",
    designPlanVersion: 1,
    designPlanApprovedAt: new Date("2026-08-26T00:00:00.000Z"),
    designPlanApprovedById: "dashboard-client",
    designPlanApprovalSource: "client_portal",
    clientDecisionAt: new Date("2026-08-25T00:00:00.000Z"),
    reviews: [{
      actorId: "dashboard-client",
      action: "client_approved",
      note: "Approved",
      occurredAt: new Date("2026-08-25T00:00:00.000Z")
    }]
  });
  await ProjectFinanceBucketModel.create({
    _id: bucketId,
    projectId: input.id,
    estimateId,
    estimateVersion: 1,
    estimateReviewRoundId: null,
    designPlanVersion: 1,
    currency: "INR",
    approvedSubtotalPaise: subtotalPaise,
    approvedGstPaise: gstPaise,
    approvedContractTotalPaise: subtotalPaise + gstPaise,
    targetMarginBps: 2_000,
    targetProfitPaise: subtotalPaise / 5,
    costBudgetPaise: subtotalPaise * 4 / 5,
    directSpendPaise: input.postedSpendPaise,
    overheadPaise: 0,
    status: "open",
    version: 1,
    createdById: "dashboard-owner",
    openedAt: new Date("2026-08-26T00:00:00.000Z"),
    openedById: "dashboard-client"
  });
  await ProjectWorkflowTaskModel.create({
    ...executionTask(`${input.id}:procurement-task`, input.id, null),
    estimateId,
    designPlanVersion: 1,
    kind: "procurement",
    title: "Procurement",
    assigneeRole: "procurement",
    sourceSectionId: null,
    sourceLineItemKey: null,
    progress: input.taskProgress
  });
  if (input.postedSpendPaise > 0) {
    await FinanceLedgerEntryModel.create({
      _id: `${input.id}:entry`,
      bucketId,
      projectId: input.id,
      type: "direct_spend",
      expenseClass: "procurement",
      category: "Procurement",
      amountPaise: input.postedSpendPaise,
      incurredAt: new Date("2026-08-29T00:00:00.000Z"),
      description: "Approved line purchase",
      vendor: null,
      reference: null,
      sourceSectionId: "EL",
      sourceLineItemKey: lineId,
      idempotencyKey: `${input.id}:procurement-entry`,
      status: "posted",
      version: 1,
      createdById: "dashboard-owner"
    });
  }
}

async function workflowEstimateProject(input: {
  id: string;
  status: "draft" | "sent_to_client";
  version: number;
}) {
  const estimateId = `${input.id}:estimate`;
  const leadId = `${input.id}:lead`;
  await ProjectModel.create(project(input.id, input.id, "2026-09-30T00:00:00.000Z"));
  await LeadModel.create({
    _id: leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    clientName: "Dashboard Client",
    clientEmail: `${input.id}@example.test`,
    clientMobile: "9000000000",
    projectName: input.id,
    location: "Pune",
    propertyType: "apartment",
    source: "dashboard-test",
    stage: "won",
    nextAction: "None",
    nextActionAt: new Date("2026-09-30T00:00:00.000Z")
  });
  await EstimateModel.create({
    _id: estimateId,
    leadId,
    projectId: input.id,
    ownerId: "dashboard-owner",
    version: input.version,
    status: input.status,
    propertyType: "apartment",
    rooms: [],
    scopes: [],
    lineItems: [],
    subtotal: 1_000,
    gst: 180,
    total: 1_180,
    approvalRequired: false,
    designPlanStatus: null,
    designPlanVersion: 0,
    reviews: []
  });
}

function reviewRound(input: {
  id: string;
  projectId: string;
  estimateVersion: number;
  sendGeneration: number;
  status: "pending" | "changes_requested" | "approved";
  decision: null | "request_changes" | "approve";
}) {
  const decided = input.decision !== null;
  return {
    _id: input.id,
    estimateId: `${input.projectId}:estimate`,
    leadId: `${input.projectId}:lead`,
    projectId: input.projectId,
    estimateVersion: input.estimateVersion,
    sendGeneration: input.sendGeneration,
    dedupeKey: `${input.id}:dedupe`,
    recipientEmail: `${input.projectId}@example.test`,
    recipientEmailNormalized: `${input.projectId}@example.test`,
    estimateSnapshot: {
      clientName: "Dashboard Client",
      projectName: input.projectId,
      location: "Pune",
      propertyType: "apartment",
      lineItems: [],
      subtotal: 1_000,
      gst: 180,
      total: 1_180
    },
    pdfFilename: `${input.id}.pdf`,
    pdfMimeType: "application/pdf",
    pdfByteSize: 1,
    pdfSha256: `${input.id}:pdf`,
    pdfStorageReference: `${input.id}:storage`,
    deliveryStatus: "sent",
    deliveryAttemptGeneration: 1,
    deliveryAttemptCount: 1,
    deliveredAt: new Date("2026-08-24T00:00:00.000Z"),
    assignedAdminId: "dashboard-owner",
    status: input.status,
    decision: input.decision,
    decisionSource: decided ? "client_portal" : null,
    decisionNote: decided ? "Reviewed" : null,
    decidedById: decided ? "dashboard-client" : null,
    decidedAt: decided ? new Date("2026-08-25T00:00:00.000Z") : null,
    version: decided ? 2 : 1,
    createdAt: new Date(`2026-08-${20 + input.sendGeneration}T00:00:00.000Z`),
    updatedAt: new Date(`2026-08-${20 + input.sendGeneration}T00:00:00.000Z`)
  };
}

describe("Super Admin dashboard Mongo pre-pagination filters", () => {
  it("reports unequal approved rounded totals without changing pre-GST budgets", async () => {
    for (const [id, subtotalPaise, gstPaise, totalPaise, roundOffPaise] of [
      ["rounded-a", 12_125, 2_183, 14_300, -8], ["rounded-b", 7_003, 1_261, 8_300, 36]
    ] as const) {
      await approvedFinanceProject({ id, subtotalRupees: 1_000, directSpendPaise: 0 });
      const roundId = `${id}:rounded-round`;
      await EstimateClientReviewRoundModel.collection.insertOne({
        ...reviewRound({ id: roundId, projectId: id, estimateVersion: 1, sendGeneration: 1, status: "approved", decision: "approve" }),
        estimateSnapshot: { clientName: "Dashboard Client", projectName: id, location: "Pune", propertyType: "apartment", lineItems: [],
          subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100, subtotalPaise, gstPaise, totalPaise, roundOffPaise }
      });
      const targetProfitPaise = Math.round(subtotalPaise / 5);
      await ProjectFinanceBucketModel.collection.updateOne({ projectId: id }, { $set: {
        estimateReviewRoundId: roundId, approvedSubtotalPaise: subtotalPaise, approvedGstPaise: gstPaise,
        approvedContractTotalPaise: totalPaise, approvedRoundOffPaise: roundOffPaise,
        targetProfitPaise, costBudgetPaise: subtotalPaise - targetProfitPaise
      } });
    }
    const overview = await mongoSuperAdminDashboardOverview({ observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7 });
    expect(overview.finance).toMatchObject({ projectCount: 2, approvedSubtotalPaise: 19_128,
      approvedGstPaise: 3_444, approvedContractTotalPaise: 22_600, approvedRoundOffPaise: 28, targetProfitPaise: 3_826, costBudgetPaise: 15_302 });
    const page = await mongoSuperAdminDashboardProjects(OBSERVED_AT, { module: "finance", sort: "name_asc", limit: 20, offset: 0 });
    expect(page.total).toBe(2);
    expect(page.items.map(row => row.finance?.approvedSubtotalPaise)).toEqual([12_125, 7_003]);
    await ProjectFinanceBucketModel.collection.updateOne({ projectId: "rounded-a" }, { $set: { approvedRoundOffPaise: -7 } });
    const corrupt = await mongoSuperAdminDashboardProjects(OBSERVED_AT, { module: "finance", sort: "name_asc", limit: 20, offset: 0 });
    expect(corrupt.total).toBe(1);
  }, 15_000);

  it("retains unequal v3 approved baselines and issued task scope after quotation unlock", async () => {
    for (const [id, amount] of [["quote-small", 1000], ["quote-large", 3000]] as const) {
      await approvedFinanceProject({ id, subtotalRupees: amount, directSpendPaise: 0 });
      const roundId = `${id}:quote-round`;
      const line = { id: `${id}:line`, catalogueId: "EL-001", roomName: "Kitchen", specification: "Wiring", unit: "lot", rate: amount, quantity: 1, included: true, amount };
      const lifecycle = { ...newQuotationLifecycle(), phase: "post", status: "draft", pricedRevision: 4,
        preApproval: { reviewRoundId: `${id}:pre-round`, estimateVersion: 1, approvedAt: "2026-08-22T00:00:00.000Z" },
        finalApproval: { reviewRoundId: roundId, estimateVersion: 7, approvedAt: "2026-08-25T00:00:00.000Z", requirementsVersion: 0,
          designScopeRevision: 1, designReviewRoundId: null, designPlanVersion: null },
        designApproval: { reviewRoundId: `${id}:design-round`, designPlanVersion: 1, estimateReviewRoundId: roundId, designScopeRevision: 1, approvedAt: "2026-08-26T00:00:00.000Z" } };
      await ProjectModel.collection.updateOne({ _id: id }, { $set: { estimationWorkflowVersion: 3, clientId: "dashboard-client" } });
      await EstimateModel.collection.updateOne({ _id: `${id}:estimate` }, { $set: { estimation: lifecycle, version: 12,
        lineItems: [], subtotal: 99999, gst: 18000, total: 117999, designPlanVersion: 2, designPlanStatus: "changes_requested" } });
      // Both immutable approvals and their actor evidence are required for
      // Finance to retain a previous baseline while the replacement is open.
      await ProjectModel.updateOne({ _id: id }, { $set: { clientId: "dashboard-client" } });
      const estimateSnapshot = { clientName: "Dashboard Client", projectName: id, location: "Pune",
        propertyType: "apartment", lineItems: [line], subtotal: amount, gst: amount * .18, total: amount * 1.18 };
      const sourceDigest = quotationSnapshotDigest(estimateSnapshot);
      await EstimateClientReviewRoundModel.collection.insertMany([{
        ...reviewRound({ id: lifecycle.preApproval.reviewRoundId, projectId: id, estimateVersion: 1, sendGeneration: 1, status: "approved", decision: "approve" }),
        workflowVersion: 3, phase: "pre", pricedRevision: 1, submittedById: "dashboard-sales",
        decidedAt: new Date(lifecycle.preApproval.approvedAt), sourceDigest, estimateSnapshot,
        salesApproval: { actorId: "dashboard-sales", estimateVersion: 1, pricedRevision: 1, sourceDigest,
          approvedAt: "2026-08-21T00:00:00.000Z" }
      }, {
        ...reviewRound({ id: roundId, projectId: id, estimateVersion: 7, sendGeneration: 2, status: "approved", decision: "approve" }),
        workflowVersion: 3, phase: "post", pricedRevision: 3, submittedById: "dashboard-designer",
        requirementsVersion: 0, designScopeRevision: 1, sourceDigest, estimateSnapshot
      }]);
      await DesignPlanReviewRoundModel.collection.insertOne({ _id: `${id}:design-round`, estimateId: `${id}:estimate`, projectId: id, leadId: `${id}:lead`,
        designPlanVersion: 1, estimateReviewRoundId: roundId, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: "dashboard-client", decidedByRole: "client", decidedByName: "Dashboard Client", decidedAt: new Date("2026-08-26T00:00:00.000Z") });
      await ProjectFinanceBucketModel.collection.updateOne({ projectId: id }, { $set: { estimateVersion: 7, estimateReviewRoundId: roundId } });
      await ProjectWorkflowTaskModel.create({ ...executionTask(`${id}:trade`, id, null), sourceSectionId: "EL", sourceLineItemKey: `${id}:line`, status: "completed", progress: 100, completedAt: new Date("2026-08-29T00:00:00.000Z") });
    }
    await UserModel.create({ ...worker("dashboard-client", "Dashboard Client"), role: "client" });
    const overview = await mongoSuperAdminDashboardOverview({ observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7 });
    expect(overview.estimation).toMatchObject({ draftInternal: 2, clientApproved: 0 });
    expect(overview.finance).toMatchObject({ projectCount: 2, approvedSubtotalPaise: 400000, approvedGstPaise: 72000, approvedContractTotalPaise: 472000 });
    expect(overview.finance.overruns).toMatchObject({ verifiedProjectCount: 2, overBudgetCount: 0 });
    expect(overview.execution.total).toBe(2);
    expect(overview.comparison.metrics.execution_tasks_completed.current).toBe(2);
    expect(overview.dataQuality.unavailableMetricKeys).not.toContain("execution.total");
    const page = await mongoSuperAdminDashboardProjects(OBSERVED_AT, { module: "finance", sort: "name_asc", limit: 20, offset: 0 });
    expect(page.items).toHaveLength(2);
    expect(page.items.map(row => row.finance?.approvedSubtotalPaise)).toEqual([300000, 100000]);
    expect(page.items.every(row => row.estimate?.status === "draft")).toBe(true);
    const drafts = await mongoSuperAdminDashboardProjects(OBSERVED_AT, { module: "estimation", moduleStatus: "draft_internal", sort: "name_asc", limit: 20, offset: 0 });
    expect(drafts.total).toBe(2);
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "quote-small:design-round" }, { $set: { estimateReviewRoundId: "quote-large:quote-round" } });
    const corrupt = await mongoSuperAdminDashboardOverview({ observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7 });
    expect(corrupt.execution.total).toBe(1);
    expect(corrupt.dataQuality.unavailableMetricKeys).toContain("execution.total");
  }, 30_000);

  it("never infers a v3 approval from legacy history when immutable rounds are absent", async () => {
    await approvedFinanceProject({ id: "quote-no-round", subtotalRupees: 1000, directSpendPaise: 0 });
    await ProjectModel.collection.updateOne({ _id: "quote-no-round" }, { $set: { estimationWorkflowVersion: 3 } });
    await EstimateModel.collection.updateOne({ _id: "quote-no-round:estimate" }, { $set: { estimation: { ...newQuotationLifecycle(), phase: "post",
      preApproval: { reviewRoundId: "missing-pre", estimateVersion: 1, approvedAt: "2026-08-25T00:00:00.000Z" } } } });
    const page = await mongoSuperAdminDashboardProjects(OBSERVED_AT, { module: "finance", sort: "name_asc", limit: 20, offset: 0 });
    expect(page.total).toBe(0);
  });

  it("derives Client cohorts and matched-period events from authoritative database records", async () => {
    const currentClient = {
      ...worker("client-current", "Current Client"),
      role: "client" as const,
      createdAt: new Date("2026-08-25T08:00:00.000Z"),
      updatedAt: new Date("2026-08-25T08:00:00.000Z")
    };
    const previousClient = {
      ...worker("client-previous", "Previous Client"),
      role: "client" as const,
      active: false,
      createdAt: new Date("2026-08-18T08:00:00.000Z"),
      updatedAt: new Date("2026-08-18T08:00:00.000Z")
    };
    const wrongRole = worker("worker-client-reference", "Wrong role reference");
    const adminActor = { ...worker("dashboard-owner", "Dashboard Admin"), role: "admin" as const };
    await UserModel.create([currentClient, previousClient, wrongRole, adminActor]);

    const currentProject = {
      ...project("comparison-current", "Current project", "2026-09-30T00:00:00.000Z"),
      clientId: currentClient._id,
      status: "completed" as const,
      actualEndAt: new Date("2026-08-29T09:00:00.000Z"),
      createdAt: new Date("2026-08-25T09:00:00.000Z")
    };
    const previousProject = {
      ...project("comparison-previous", "Previous project", "2026-08-20T00:00:00.000Z"),
      clientId: previousClient._id,
      status: "completed" as const,
      actualEndAt: new Date("2026-08-20T09:00:00.000Z"),
      createdAt: new Date("2026-08-18T09:00:00.000Z")
    };
    const unlinkedProject = {
      ...project("comparison-unlinked", "Unlinked project", "2026-09-30T00:00:00.000Z"),
      createdAt: new Date("2026-08-26T09:00:00.000Z")
    };
    const invalidProject = {
      ...project("comparison-invalid", "Invalid Client project", "2026-09-30T00:00:00.000Z"),
      clientId: wrongRole._id,
      // This falls after the previous partial-day cutoff and before the current calendar window.
      createdAt: new Date("2026-08-23T18:00:00.000Z")
    };
    const activeClientProject = {
      ...project("comparison-active-client", "Active Client project", "2026-09-30T00:00:00.000Z"),
      clientId: currentClient._id,
      status: "active" as const,
      createdAt: new Date("2026-07-01T09:00:00.000Z")
    };
    const onHoldClientProject = {
      ...project("comparison-on-hold-client", "On-hold Client project", "2026-09-30T00:00:00.000Z"),
      clientId: previousClient._id,
      status: "on_hold" as const,
      createdAt: new Date("2026-07-02T09:00:00.000Z")
    };
    await ProjectModel.create([
      currentProject, previousProject, unlinkedProject, invalidProject,
      activeClientProject, onHoldClientProject
    ]);

    await ProjectWorkflowTaskModel.create([
      {
        ...executionTask("comparison-task-current", "comparison-finance", null),
        kind: "site_execution",
        assigneeRole: "site_manager",
        sourceSectionId: null,
        sourceLineItemKey: null,
        status: "completed",
        progress: 100,
        completedAt: new Date("2026-08-28T10:00:00.000Z")
      },
      {
        ...executionTask("comparison-task-previous", "comparison-approval-previous", null),
        kind: "site_execution",
        assigneeRole: "site_manager",
        sourceSectionId: null,
        sourceLineItemKey: null,
        status: "completed",
        progress: 100,
        completedAt: new Date("2026-08-19T10:00:00.000Z")
      }
    ]);

    await approvedFinanceProject({
      id: "comparison-finance", subtotalRupees: 1_000, directSpendPaise: 700
    });
    await approvedFinanceProject({
      id: "comparison-expense", subtotalRupees: 800, directSpendPaise: 0
    });
    await approvedFinanceProject({
      id: "comparison-approval-previous", subtotalRupees: 500,
      directSpendPaise: 0, withBucket: false
    });
    const currentRound = {
      ...reviewRound({
        id: "comparison-finance:v1-approved", projectId: "comparison-finance",
        estimateVersion: 1, sendGeneration: 1, status: "approved", decision: "approve"
      }),
      projectId: null,
      decisionSource: "client_portal",
      decidedById: currentClient._id,
      decidedAt: new Date("2026-08-25T10:00:00.000Z")
    };
    const previousRound = {
      ...reviewRound({
        id: "comparison-approval-previous:v1-approved",
        projectId: "comparison-approval-previous", estimateVersion: 1,
        sendGeneration: 1, status: "approved", decision: "approve"
      }),
      decisionSource: "admin_proof",
      decidedById: adminActor._id,
      decidedAt: new Date("2026-08-19T10:00:00.000Z")
    };
    const currentRetryRound = {
      ...currentRound,
      _id: "comparison-finance:v1-approved-retry",
      sendGeneration: 2,
      dedupeKey: "comparison-finance:v1-approved-retry:dedupe",
      pdfFilename: "comparison-finance-v1-approved-retry.pdf",
      pdfSha256: "comparison-finance-v1-approved-retry:pdf",
      pdfStorageReference: "comparison-finance-v1-approved-retry:storage"
    };
    await EstimateClientReviewRoundModel.collection.insertMany([
      currentRound,
      currentRetryRound,
      previousRound
    ]);
    await Promise.all([
      EstimateModel.collection.updateOne(
        { _id: "comparison-finance:estimate" },
        {
          $set: {
            clientDecisionAt: currentRound.decidedAt,
            reviews: [{ actorId: currentClient._id, action: "client_approved", note: "Approved", occurredAt: currentRound.decidedAt }],
            designPlanStatus: "approved",
            designPlanVersion: 1,
            designPlanApprovedAt: new Date("2026-08-26T10:00:00.000Z"),
            designPlanApprovedById: currentClient._id,
            designPlanApprovalSource: "client_portal"
          }
        }
      ),
      EstimateModel.collection.updateOne(
        { _id: "comparison-approval-previous:estimate" },
        {
          $set: {
            clientDecisionAt: previousRound.decidedAt,
            reviews: [{ actorId: adminActor._id, action: "client_approved", note: "Approved", occurredAt: previousRound.decidedAt }],
            designPlanStatus: "approved",
            designPlanVersion: 1,
            designPlanApprovedAt: new Date("2026-08-21T10:00:00.000Z"),
            designPlanApprovedById: adminActor._id,
            designPlanApprovalSource: "admin_proof"
          }
        }
      ),
      EstimateModel.collection.updateOne(
        { _id: "comparison-expense:estimate" },
        {
          $set: {
            clientDecisionAt: new Date("2026-07-15T10:00:00.000Z"),
            reviews: [{ actorId: currentClient._id, action: "client_approved", note: "Approved", occurredAt: new Date("2026-07-15T10:00:00.000Z") }],
            designPlanStatus: "approved",
            designPlanVersion: 1,
            designPlanApprovedAt: new Date("2026-07-16T10:00:00.000Z"),
            designPlanApprovedById: currentClient._id,
            designPlanApprovalSource: "client_portal"
          }
        }
      )
    ]);
    await EstimateClientResponseProofModel.create({
      _id: "comparison-estimate-previous-proof",
      reviewRoundId: previousRound._id,
      estimateId: previousRound.estimateId,
      storageReference: "comparison-estimate-previous-proof-storage",
      originalFilename: "estimate-approval.pdf",
      mimeType: "application/pdf",
      byteSize: 1,
      sha256: "a".repeat(64),
      uploadedById: adminActor._id,
      uploadedAt: previousRound.decidedAt
    });
    await DesignPlanReviewRoundModel.create([
      {
        _id: "comparison-design-current",
        estimateId: "comparison-finance:estimate",
        projectId: "comparison-finance",
        leadId: "comparison-finance:lead",
        designPlanVersion: 1,
        recipientEmail: "current-design@example.test",
        clientName: "Current Client",
        projectName: "comparison-finance",
        submittedRevisionIds: ["comparison-design-current:revision"],
        attachments: [{
          uploadId: "comparison-design-current:upload",
          filename: "current-design.pdf",
          mimeType: "application/pdf",
          byteSize: 1,
          sha256: "c".repeat(64),
          storageReference: "comparison-design-current:storage"
        }],
        submittedById: adminActor._id,
        submittedAt: new Date("2026-08-25T10:00:00.000Z"),
        assignedAdminId: adminActor._id,
        deliveryStatus: "sent",
        status: "approved",
        decision: "approve",
        decisionSource: "client_portal",
        decisionNote: "Approved",
        decidedById: currentClient._id,
        decidedByName: currentClient.name,
        decidedByRole: "client",
        version: 2,
        decidedAt: new Date("2026-08-26T10:00:00.000Z")
      },
      {
        _id: "comparison-design-previous",
        estimateId: "comparison-approval-previous:estimate",
        projectId: "comparison-approval-previous",
        leadId: "comparison-approval-previous:lead",
        designPlanVersion: 1,
        recipientEmail: "previous-design@example.test",
        clientName: "Previous Client",
        projectName: "comparison-approval-previous",
        submittedRevisionIds: ["comparison-design-previous:revision"],
        attachments: [{
          uploadId: "comparison-design-previous:upload",
          filename: "previous-design.pdf",
          mimeType: "application/pdf",
          byteSize: 1,
          sha256: "d".repeat(64),
          storageReference: "comparison-design-previous:storage"
        }],
        submittedById: adminActor._id,
        submittedAt: new Date("2026-08-20T10:00:00.000Z"),
        assignedAdminId: adminActor._id,
        deliveryStatus: "sent",
        status: "approved",
        decision: "approve",
        decisionSource: "admin_proof",
        decisionNote: "Approved from stored proof",
        decidedById: adminActor._id,
        decidedByName: adminActor.name,
        decidedByRole: "admin",
        version: 2,
        decidedAt: new Date("2026-08-21T10:00:00.000Z")
      }
    ]);
    await DesignPlanResponseProofModel.create({
      _id: "comparison-design-previous-proof",
      reviewRoundId: "comparison-design-previous",
      estimateId: "comparison-approval-previous:estimate",
      storageReference: "comparison-design-previous-proof-storage",
      originalFilename: "design-approval.pdf",
      mimeType: "application/pdf",
      byteSize: 1,
      sha256: "b".repeat(64),
      uploadedById: adminActor._id,
      uploadedAt: new Date("2026-08-21T10:00:00.000Z")
    });
    await ProjectFinanceBucketModel.collection.updateOne(
      { _id: "comparison-expense:bucket" },
      {
        $set: {
          estimateReviewRoundId: null,
          designPlanVersion: 1,
          status: "open",
          openedAt: new Date("2026-08-26T10:00:00.000Z"),
          openedById: currentClient._id
        }
      }
    );
    await FinanceLedgerEntryModel.create([
      {
        _id: "comparison-ledger-current",
        bucketId: "comparison-expense:bucket",
        projectId: "comparison-expense",
        type: "direct_spend",
        expenseClass: "other",
        category: "Current expense",
        amountPaise: 500,
        incurredAt: new Date("2026-08-27T10:00:00.000Z"),
        description: "Current comparison expense",
        idempotencyKey: "comparison-ledger-current-key",
        status: "posted",
        version: 1,
        createdById: "dashboard-owner"
      },
      {
        _id: "comparison-ledger-previous",
        bucketId: "comparison-expense:bucket",
        projectId: "comparison-expense",
        type: "direct_spend",
        expenseClass: "other",
        category: "Previous expense",
        amountPaise: 200,
        incurredAt: new Date("2026-08-20T10:00:00.000Z"),
        description: "Previous comparison expense",
        idempotencyKey: "comparison-ledger-previous-key",
        status: "posted",
        version: 1,
        createdById: "dashboard-owner"
      }
    ]);

    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });

    expect(overview.clients).toEqual({
      accountsStatus: "available",
      relationshipsStatus: "available",
      accountsUnavailableReason: null,
      relationshipsUnavailableReason: null,
      registeredAccounts: 2,
      activeAccounts: 1,
      inactiveAccounts: 1,
      accountsCreatedInPeriod: 1,
      clientsWithProjects: 2,
      clientsWithActiveProjects: 1,
      unlinkedProjects: 4,
      invalidProjectClientLinks: 1
    });
    expect(overview.projects.completedInPeriod).toBe(1);
    expect(overview.comparison.metrics).toMatchObject({
      projects_created: { current: 2, previous: 1 },
      clients_created: { current: 1, previous: 1, changeKind: "no_change" },
      projects_completed: { current: 1, previous: 1 },
      execution_tasks_completed: { current: 1, previous: 1 },
      estimates_approved: { current: 1, previous: 1 },
      design_plans_approved: { current: 1, previous: 1 },
      recorded_expenses_paise: {
        current: 500,
        previous: 200,
        delta: 300,
        changeBps: 15_000
      }
    });
    expect(overview.comparison.currentBuckets).toHaveLength(7);
    expect(overview.comparison.previousBuckets).toHaveLength(7);

    const crossWindowRetryRound = {
      ...currentRound,
      _id: "comparison-finance:v1-approved-cross-window-retry",
      sendGeneration: 3,
      dedupeKey: "comparison-finance:v1-approved-cross-window-retry:dedupe",
      pdfFilename: "comparison-finance-v1-approved-cross-window-retry.pdf",
      pdfSha256: "comparison-finance-v1-approved-cross-window-retry:pdf",
      pdfStorageReference: "comparison-finance-v1-approved-cross-window-retry:storage",
      decidedAt: new Date("2026-08-20T10:00:00.000Z")
    };
    await EstimateClientReviewRoundModel.collection.insertOne(crossWindowRetryRound);
    const conflictingCrossWindowRetry = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(conflictingCrossWindowRetry.comparison.metrics.estimates_approved).toMatchObject({
      current: null,
      previous: null,
      currentStatus: "unavailable",
      previousStatus: "unavailable"
    });
    await EstimateClientReviewRoundModel.collection.deleteOne({
      _id: crossWindowRetryRound._id
    });

    await Promise.all([
      FinanceLedgerEntryModel.collection.updateOne(
        { _id: "comparison-ledger-previous" },
        { $set: { bucketId: "missing-bucket" } }
      ),
      EstimateClientReviewRoundModel.collection.updateOne(
        { _id: previousRound._id },
        { $set: { projectId: "missing-project" } }
      ),
      ProjectWorkflowTaskModel.collection.updateOne(
        { _id: "comparison-task-previous" },
        { $set: { estimateId: "missing-estimate" } }
      )
    ]);
    const oneSided = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(oneSided.comparison.metrics.recorded_expenses_paise).toMatchObject({
      current: 500,
      previous: null,
      currentStatus: "available",
      previousStatus: "unavailable"
    });
    expect(oneSided.comparison.currentBuckets.some((bucket) =>
      bucket.recordedExpensesPaise === 500
    )).toBe(true);
    expect(oneSided.comparison.previousBuckets.every((bucket) =>
      bucket.recordedExpensesPaise === null
    )).toBe(true);
    expect(oneSided.comparison.metrics.estimates_approved).toMatchObject({
      current: 1,
      previous: null,
      currentStatus: "available",
      previousStatus: "unavailable"
    });
    expect(oneSided.comparison.metrics.design_plans_approved).toMatchObject({
      current: 1,
      previous: 1,
      currentStatus: "available",
      previousStatus: "available"
    });
    expect(oneSided.comparison.metrics.execution_tasks_completed).toMatchObject({
      current: 1,
      previous: null,
      currentStatus: "available",
      previousStatus: "unavailable"
    });
    expect(oneSided.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "comparison.recorded_expenses_paise.previous",
      "comparison.estimates_approved.previous",
      "comparison.execution_tasks_completed.previous"
    ]));

    await DesignPlanResponseProofModel.deleteOne({ _id: "comparison-design-previous-proof" });
    const missingDesignProof = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(missingDesignProof.comparison.metrics.design_plans_approved).toMatchObject({
      current: 1,
      previous: null,
      currentStatus: "available",
      previousStatus: "unavailable"
    });

    await ProjectFinanceBucketModel.collection.updateOne(
      { _id: "comparison-expense:bucket" },
      { $inc: { approvedSubtotalPaise: 1 } }
    );
    const corruptBaseline = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(corruptBaseline.comparison.metrics.recorded_expenses_paise).toMatchObject({
      current: null,
      previous: null,
      currentStatus: "unavailable",
      previousStatus: "unavailable"
    });

    await UserModel.collection.updateOne(
      { _id: currentClient._id },
      { $set: { role: "worker_other" } }
    );
    const historicalActorRoleChanged = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(historicalActorRoleChanged.comparison.metrics.estimates_approved).toMatchObject({
      current: 1,
      currentStatus: "available"
    });

    await EstimateClientReviewRoundModel.collection.updateOne(
      { _id: currentRetryRound._id },
      { $set: { decidedById: previousClient._id } }
    );
    const conflictingRetryActor = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7
    });
    expect(conflictingRetryActor.comparison.metrics.estimates_approved).toMatchObject({
      current: null,
      currentStatus: "unavailable"
    });
    expect(conflictingRetryActor.dataQuality.unavailableMetricKeys).toContain(
      "comparison.estimates_approved.current"
    );
  });

  it("counts one unambiguous legacy Estimate approval and suppresses incomplete legacy history", async () => {
    await UserModel.create({
      ...worker("dashboard-client", "Legacy Client"),
      role: "client"
    });
    await approvedFinanceProject({
      id: "legacy-comparison-approval",
      subtotalRupees: 1_000,
      directSpendPaise: 0
    });

    const input = {
      observedAt: OBSERVED_AT,
      startAt: "2026-08-24T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-08-17T00:00:00.000Z",
      previousEndAt: "2026-08-23T12:00:00.000Z",
      periodDays: 7 as const
    };
    const validLegacy = await mongoSuperAdminDashboardOverview(input);
    expect(validLegacy.comparison.metrics.estimates_approved).toMatchObject({
      current: 1,
      currentStatus: "available"
    });

    await EstimateModel.collection.updateOne(
      { _id: "legacy-comparison-approval:estimate" },
      {
        $push: {
          reviews: {
            actorId: "dashboard-client",
            action: "client_approved",
            note: "Duplicate incomplete history",
            occurredAt: new Date("2026-08-25T00:00:00.000Z")
          }
        }
      }
    );
    const ambiguousLegacy = await mongoSuperAdminDashboardOverview(input);
    expect(ambiguousLegacy.comparison.metrics.estimates_approved).toMatchObject({
      current: null,
      currentStatus: "unavailable"
    });
    expect(ambiguousLegacy.dataQuality.unavailableMetricKeys).toContain(
      "comparison.estimates_approved.current"
    );
  });

  it("reconciles legacy execution source keys and pre-handoff Client response governance", async () => {
    await approvedProcurementProject({
      id: "legacy-execution-source",
      lineAmountRupees: 1_000,
      postedSpendPaise: 0,
      taskProgress: 0
    });
    await EstimateModel.collection.updateOne(
      { _id: "legacy-execution-source:estimate" },
      { $unset: { "lineItems.0.id": "" } }
    );
    await ProjectWorkflowTaskModel.create({
      ...executionTask("legacy-execution-source:completed", "legacy-execution-source", null),
      sourceSectionId: "EL",
      sourceLineItemKey: "legacy-estimate-line:legacy-execution-source:estimate:1:0",
      status: "completed",
      progress: 100,
      completedAt: new Date("2026-08-29T10:00:00.000Z")
    });

    await LeadModel.create({
      _id: "pre-handoff:lead",
      projectId: null,
      ownerId: "dashboard-owner",
      clientName: "Pre-handoff Client",
      clientEmail: "pre-handoff@example.test",
      clientMobile: "9000000000",
      projectName: "Pre-handoff project",
      location: "Pune",
      propertyType: "apartment",
      source: "dashboard-test",
      stage: "estimate_sent",
      nextAction: "Client review",
      nextActionAt: new Date("2026-09-30T00:00:00.000Z")
    });
    await EstimateModel.create({
      _id: "pre-handoff:estimate",
      leadId: "pre-handoff:lead",
      projectId: null,
      ownerId: "dashboard-owner",
      version: 1,
      status: "sent_to_client",
      propertyType: "apartment",
      rooms: [],
      scopes: [],
      lineItems: [],
      subtotal: 0,
      gst: 0,
      total: 0,
      approvalRequired: false,
      designPlanStatus: null,
      designPlanVersion: 0
    });
    await EstimateClientReviewRoundModel.collection.insertOne({
      ...reviewRound({
        id: "pre-handoff:round",
        projectId: "pre-handoff",
        estimateVersion: 1,
        sendGeneration: 1,
        status: "pending",
        decision: null
      }),
      projectId: null
    });

    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7
    });
    expect(overview.execution).toMatchObject({
      total: 1,
      completed: 1,
      completedInPeriod: 1
    });
    expect(overview.comparison.metrics.execution_tasks_completed).toMatchObject({
      current: 1,
      currentStatus: "available"
    });
    expect(overview.governance.pendingClientResponses).toBe(1);
    expect(overview.dataQuality.unavailableMetricKeys).not.toContain(
      "governance.pendingClientResponses"
    );
  });

  it("reconciles configured execution IDs and exact paise from the approved round", async () => {
    const id = "configured-dashboard";
    const estimateId = `${id}:estimate`;
    const roundId = `${id}:round`;
    await approvedProcurementProject({ id, lineAmountRupees: 1_000, postedSpendPaise: 0, taskProgress: 0 });
    const configuredLine = {
      id: `${id}:line`, source: "configuration", catalogueId: "main-line-lower",
      mainBasketId: "basket-lower", mainBasketName: "Original basket",
      subBasketId: "sub-lower", subBasketName: "Original child",
      mainLineId: "main-line-lower", mainLineName: "Original line",
      roomId: "room-a", roomName: "Kitchen", specification: null,
      unit: "sqft", quantity: 1, included: true,
      rate: 1_000.25, amount: 1_000.25,
      ratePaise: 100_025, amountPaise: 100_025
    };
    await EstimateModel.collection.updateOne({ _id: estimateId }, { $set: {
      lineItems: [configuredLine], selectedMainBasketIds: ["basket-lower"],
      subtotal: 1_000.25, gst: 180.05, total: 1_180.30,
      subtotalPaise: 100_025, gstPaise: 18_005, totalPaise: 118_030
    } });
    await EstimateClientReviewRoundModel.collection.insertOne({
      ...reviewRound({ id: roundId, projectId: id, estimateVersion: 1, sendGeneration: 1,
        status: "approved", decision: "approve" }),
      estimateSnapshot: {
        clientName: "Dashboard Client", projectName: id, location: "Pune", propertyType: "apartment",
        lineItems: [configuredLine], subtotal: 1_000.25, gst: 180.05, total: 1_180.30,
        subtotalPaise: 100_025, gstPaise: 18_005, totalPaise: 118_030
      }
    });
    await ProjectFinanceBucketModel.collection.updateOne({ projectId: id }, { $set: {
      estimateReviewRoundId: roundId,
      approvedSubtotalPaise: 100_025, approvedGstPaise: 18_005,
      approvedContractTotalPaise: 118_030, targetProfitPaise: 20_005, costBudgetPaise: 80_020
    } });
    await ProjectWorkflowTaskModel.create({
      ...executionTask(`${id}:trade`, id, null),
      estimateId, sourceSectionId: "basket-lower", sourceLineItemKey: `${id}:line`,
      title: "Original basket · Kitchen", assigneeRole: "worker_other"
    });
    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7
    });
    expect(overview.execution.total).toBe(1);
    expect(overview.finance.approvedSubtotalPaise).toBe(100_025);
    expect(overview.procurement.plannedAmountPaise).toBe(100_025);
    expect(overview.dataQuality.unavailableMetricKeys).not.toContain("execution.total");
  });

  it("uses scalar lookup summaries before the project facet and produces execution stats", async () => {
    await Promise.all([
      LeadModel.createIndexes(),
      EstimateModel.createIndexes(),
      ProjectWorkflowTaskModel.createIndexes(),
      ProjectFinanceBucketModel.createIndexes(),
      EstimateClientReviewRoundModel.createIndexes()
    ]);
    const projectCount = 12;
    await ProjectModel.create(Array.from({ length: projectCount }, (_, index) =>
      project(
        `project-query-plan-${index}`,
        `Query plan project ${index}`,
        "2026-09-30T00:00:00.000Z"
      )
    ));
    await ProjectWorkflowTaskModel.create(Array.from({ length: projectCount }, (_, index) =>
      executionTask(
        `project-query-plan-task-${index}`,
        `project-query-plan-${index}`,
        null
      )
    ));
    const pipeline = mongoSuperAdminDashboardProjectPipeline(OBSERVED_AT, {
      sort: "risk_desc",
      limit: 20,
      offset: 0
    });
    const facetIndex = pipeline.findIndex((stage) => "$facet" in stage);
    const lookupStages = pipeline.slice(0, facetIndex).filter((stage) => "$lookup" in stage);

    expect(facetIndex).toBeGreaterThan(0);
    expect(lookupStages.length).toBeGreaterThanOrEqual(6);
    expect(JSON.stringify(lookupStages)).toContain("$group");
    expect(JSON.stringify(lookupStages)).not.toContain("_dashboardWorkflowTasks");

    const explain = await ProjectModel.aggregate(pipeline).explain("executionStats") as {
      stages: Array<Record<string, any>>;
    };
    const cursor = explain.stages.find((stage) => stage.$cursor)?.$cursor;
    expect(cursor?.queryPlanner.winningPlan).toMatchObject({ stage: "COLLSCAN" });
    expect(cursor?.executionStats).toMatchObject({
      nReturned: projectCount,
      totalDocsExamined: projectCount,
      totalKeysExamined: 0
    });
    const lookupStats = explain.stages.filter((stage) => stage.$lookup);
    const lookupUsing = (collectionName: string, indexName: string) =>
      lookupStats.some((stage) =>
        stage.$lookup.from === collectionName &&
        (stage.indexesUsed ?? []).includes(indexName)
      );
    expect(lookupUsing(
      ProjectWorkflowTaskModel.collection.name,
      "projectId_1_kind_1_openedAt_-1"
    )).toBe(true);
    expect(lookupUsing(
      ProjectFinanceBucketModel.collection.name,
      "projectId_1"
    )).toBe(true);
    expect(lookupUsing(
      EstimateClientReviewRoundModel.collection.name,
      "projectId_1_deliveryStatus_1"
    )).toBe(true);
    for (const stage of lookupStats) {
      expect(Number(stage.nReturned ?? 0)).toBeLessThanOrEqual(projectCount);
      expect(Number(stage.totalDocsExamined ?? 0)).toBeLessThanOrEqual(projectCount * 2);
    }
    const facet = explain.stages.find((stage) => stage.$facet);
    expect(facet?.nReturned).toBe(1);
  });

  it("keeps memory and Mongo base Project/risk DTO behavior in parity", async () => {
    await ProjectModel.create([
      project("project-a-clear", "A clear project", "2026-09-30T00:00:00.000Z"),
      project("project-z-risk", "Z risk project", "2026-08-20T00:00:00.000Z")
    ]);
    const memorySeed = {
      ...structuredClone(demoSeedData),
      projects: [
        {
          id: "project-a-clear", name: "A clear project", clientId: null,
          clientName: "Dashboard Client", clientEmail: "clear@example.test",
          clientEmailNormalized: "clear@example.test", clientMobile: "9000000000",
          clientAddress: "Pune", initiatingDesignerId: null, assignedEstimatorId: null,
          assignedDesignerIds: [], managerId: null, status: "active" as const,
          location: "Pune", plannedStartAt: "2026-08-01T00:00:00.000Z",
          plannedEndAt: "2026-09-30T00:00:00.000Z", plannedEndProvenance: { source: "manual" as const, date: "2026-09-30T00:00:00.000Z", recordedAt: "2026-08-01T00:00:00.000Z", recordedById: "dashboard-test-creator" }, actualStartAt: null,
          actualEndAt: null, createdAt: "2026-08-01T00:00:00.000Z",
          updatedAt: "2026-08-01T00:00:00.000Z"
        },
        {
          id: "project-z-risk", name: "Z risk project", clientId: null,
          clientName: "Dashboard Client", clientEmail: "risk@example.test",
          clientEmailNormalized: "risk@example.test", clientMobile: "9000000000",
          clientAddress: "Pune", initiatingDesignerId: null, assignedEstimatorId: null,
          assignedDesignerIds: [], managerId: null, status: "active" as const,
          location: "Pune", plannedStartAt: "2026-08-01T00:00:00.000Z",
          plannedEndAt: "2026-08-20T00:00:00.000Z", plannedEndProvenance: { source: "manual" as const, date: "2026-08-20T00:00:00.000Z", recordedAt: "2026-08-01T00:00:00.000Z", recordedById: "dashboard-test-creator" }, actualStartAt: null,
          actualEndAt: null, createdAt: "2026-08-01T00:00:00.000Z",
          updatedAt: "2026-08-01T00:00:00.000Z"
        }
      ],
      leads: [],
      tasks: [],
      estimateSummaries: []
    };
    const filters = { sort: "name_asc" as const, limit: 20, offset: 0 };
    const [mongoPage, mongoOverview] = await Promise.all([
      mongoSuperAdminDashboardProjects(OBSERVED_AT, filters),
      mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT, startAt: PERIOD_START_AT,
        endAt: PERIOD_END_AT, periodDays: 7
      })
    ]);
    const memoryPage = memorySuperAdminDashboardProjects(memorySeed, OBSERVED_AT, filters);
    const memoryOverview = memorySuperAdminDashboardOverview(memorySeed, {
      observedAt: OBSERVED_AT, startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT, periodDays: 7
    });

    expect(mongoPage.items.map(({ projectId, risk }) => ({ projectId, level: risk.level })))
      .toEqual(memoryPage.items.map(({ projectId, risk }) => ({ projectId, level: risk.level })));
    expect(mongoOverview.risk.projectDistribution).toEqual(memoryOverview.risk.projectDistribution);
    expect(mongoOverview.projects.atRisk).toBe(memoryOverview.projects.atRisk);
  });

  it("resolves Estimate review IDs for republished, approved, and internal workflow states", async () => {
    await Promise.all([
      workflowEstimateProject({ id: "workflow-republished", status: "sent_to_client", version: 2 }),
      workflowEstimateProject({ id: "workflow-internal", status: "draft", version: 2 }),
      approvedFinanceProject({
        id: "workflow-approved", subtotalRupees: 1_000,
        directSpendPaise: 0, withBucket: false
      })
    ]);
    await EstimateClientReviewRoundModel.collection.insertMany([
      reviewRound({
        id: "workflow-republished:v1-changes", projectId: "workflow-republished",
        estimateVersion: 1, sendGeneration: 1,
        status: "changes_requested", decision: "request_changes"
      }),
      reviewRound({
        id: "workflow-republished:v2-pending", projectId: "workflow-republished",
        estimateVersion: 2, sendGeneration: 2,
        status: "pending", decision: null
      }),
      reviewRound({
        id: "workflow-internal:stale-pending", projectId: "workflow-internal",
        estimateVersion: 2, sendGeneration: 1,
        status: "pending", decision: null
      }),
      reviewRound({
        id: "workflow-approved:v1-approved", projectId: "workflow-approved",
        estimateVersion: 1, sendGeneration: 1,
        status: "approved", decision: "approve"
      })
    ]);

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      sort: "name_asc", limit: 20, offset: 0
    });
    const rows = new Map(result.items.map((row) => [row.projectId, row]));

    expect(rows.get("workflow-republished")?.estimate?.reviewRoundId)
      .toBe("workflow-republished:v2-pending");
    expect(rows.get("workflow-approved")?.estimate?.reviewRoundId)
      .toBe("workflow-approved:v1-approved");
    expect(rows.get("workflow-internal")?.estimate?.reviewRoundId).toBeNull();
  });

  it("keeps supported memory/Mongo metrics in parity and marks unsupported memory facts unavailable", async () => {
    await approvedProcurementProject({
      id: "parity-asymmetric", lineAmountRupees: 1_000,
      postedSpendPaise: 25_000, taskProgress: 40
    });
    await UserModel.create(worker("parity-worker", "Parity Worker"));
    await ProjectWorkflowTaskModel.create(
      {
        ...executionTask("parity-asymmetric:execution-task", "parity-asymmetric", "parity-worker"),
        sourceSectionId: "EL",
        sourceLineItemKey: "parity-asymmetric:line"
      }
    );
    const seedLead = structuredClone(demoSeedData.leads[0]!);
    const seedTask = structuredClone(demoSeedData.tasks[0]!);
    const seedWorker = structuredClone(
      demoSeedData.users.find((user) => user.role.startsWith("worker_"))!
    );
    const memorySeed = {
      ...structuredClone(demoSeedData),
      projects: [memoryProject("parity-asymmetric", "parity-asymmetric", "2026-09-30T00:00:00.000Z")],
      leads: [{ ...seedLead, id: "parity-asymmetric:lead", projectId: "parity-asymmetric" }],
      estimateSummaries: [{
        id: "parity-asymmetric:estimate",
        leadId: "parity-asymmetric:lead",
        projectId: "parity-asymmetric",
        version: 2,
        status: "client_approved",
        subtotal: 1_000,
        gst: 180,
        total: 1_180,
        clientDecisionAt: "2026-08-25T00:00:00.000Z",
        clientDecisionSource: "client_portal" as const,
        approvedBaseline: {
          estimateVersion: 1,
          reviewRoundId: null,
          subtotal: 1_000,
          gst: 180,
          total: 1_180,
          decisionAt: "2026-08-25T00:00:00.000Z",
          decisionSource: "client_portal" as const
        },
        clientReview: null,
        assignedAdminId: null,
        designPlanStatus: "approved",
        designPlanVersion: 1,
        designPlanDesignerId: null,
        createdAt: "2026-08-20T00:00:00.000Z",
        updatedAt: "2026-08-26T00:00:00.000Z"
      }],
      users: [{
        ...seedWorker,
        id: "parity-worker",
        name: "Parity Worker",
        role: "worker_electrician" as const,
        active: true
      }],
      tasks: [{
        ...seedTask,
        id: "parity-memory-task",
        projectId: "parity-asymmetric",
        ownerId: "parity-worker",
        status: "in_progress" as const,
        completedAt: null,
        progress: 40,
        plannedEffort: 10
      }]
    };
    const overviewInput = {
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7 as const
    };
    const projectFilters = { sort: "name_asc" as const, limit: 20, offset: 0 };
    const workforceFilters = { sort: "name_asc" as const, limit: 20, offset: 0 };

    const [mongoOverview, mongoProjects, mongoWorkforce] = await Promise.all([
      mongoSuperAdminDashboardOverview(overviewInput),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, projectFilters),
      mongoSuperAdminDashboardWorkforce({ ...overviewInput, filters: workforceFilters })
    ]);
    const memoryOverview = memorySuperAdminDashboardOverview(memorySeed, overviewInput);
    const memoryProjects = memorySuperAdminDashboardProjects(memorySeed, OBSERVED_AT, projectFilters);
    const memoryWorkforce = memorySuperAdminDashboardWorkforce(memorySeed, {
      filters: workforceFilters
    });

    expect(memoryOverview.projects.total).toBe(mongoOverview.projects.total);
    expect(memoryOverview.estimation.clientApproved).toBe(mongoOverview.estimation.clientApproved);
    expect(memoryOverview.finance.approvedSubtotalPaise)
      .toBe(mongoOverview.finance.approvedSubtotalPaise);
    expect(memoryOverview.workforce.activeWorkers).toBe(mongoOverview.workforce.activeWorkers);
    expect(memoryOverview.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "finance.recordedCostPaise", "procurement.postedSpendPaise",
      "execution.total", "workforce.assignedWorkers", "risk.projectDistribution"
    ]));
    expect(mongoOverview.dataQuality.unavailableMetricKeys).not.toEqual(expect.arrayContaining([
      "finance.recordedCostPaise", "procurement.postedSpendPaise", "execution.total"
    ]));
    expect(memoryProjects.items[0]?.finance).toBeNull();
    expect(memoryProjects.dataQuality.unavailableMetricKeys).toContain("finance.rows");
    expect(mongoProjects.items[0]?.finance).not.toBeNull();
    expect(memoryWorkforce.items[0]).toMatchObject({
      assignmentState: "unassigned", activeTaskCount: 0
    });
    expect(memoryWorkforce.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "workforce.assignmentState", "workforce.activeTaskCount", "workforce.workload",
      "workforce.kpi"
    ]));
    expect(mongoWorkforce.items[0]).toMatchObject({
      assignmentState: "assigned", activeTaskCount: 1
    });
  });

  it("excludes deleted accounts from current populations while preserving client history and links", async () => {
    const template = structuredClone(demoSeedData.users[0]!);
    const rows: UserRecord[] = [
      { id: "current-client-one", role: "client", active: true },
      { id: "current-client-two", role: "client", active: true, deletedAt: null },
      { id: "inactive-client", role: "client", active: false },
      { id: "deleted-client", role: "client", active: false, deletedAt: OBSERVED_AT },
      { id: "deleted-active-client", role: "client", active: true, deletedAt: OBSERVED_AT },
      { id: "current-worker", role: "worker_electrician", active: true },
      { id: "inactive-worker", role: "worker_electrician", active: false },
      { id: "deleted-worker", role: "worker_electrician", active: false, deletedAt: OBSERVED_AT },
      { id: "deleted-active-worker", role: "worker_electrician", active: true, deletedAt: OBSERVED_AT }
    ].map((row) => ({
      ...template, ...row, role: row.role as UserRecord["role"], name: row.id,
      email: `${row.id}@example.test`, emailNormalized: `${row.id}@example.test`,
      accountKind: "standard", createdAt: OBSERVED_AT, updatedAt: OBSERVED_AT
    }));
    await UserModel.collection.insertMany(rows.map(({ id, createdAt, updatedAt, deletedAt, ...row }) => ({
      ...row, _id: id, createdAt: new Date(createdAt), updatedAt: new Date(updatedAt),
      ...(deletedAt === undefined ? {} : { deletedAt: deletedAt === null ? null : new Date(deletedAt) })
    })));
    const projects = [
      { id: "retained-client-link", clientId: "deleted-client" },
      { id: "current-client-link", clientId: "current-client-one" }
    ];
    await ProjectModel.create(projects.map(({ id, clientId }) => ({
      ...project(id, id, "2026-09-30T00:00:00.000Z"), clientId
    })));
    const seed = {
      ...structuredClone(demoSeedData), users: rows,
      projects: projects.map(({ id, clientId }) => ({
        ...memoryProject(id, id, "2026-09-30T00:00:00.000Z"), clientId
      })),
      leads: [], tasks: [], estimateSummaries: []
    };
    const input = {
      observedAt: OBSERVED_AT, startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT, periodDays: 7 as const
    };
    const filters = { sort: "name_asc" as const, limit: 20, offset: 0 };
    const mongoOverview = await mongoSuperAdminDashboardOverview(input);
    const memoryOverview = memorySuperAdminDashboardOverview(seed, input);
    for (const overview of [memoryOverview, mongoOverview]) {
      expect(overview.clients).toMatchObject({
        registeredAccounts: 3, activeAccounts: 2, inactiveAccounts: 1,
        accountsCreatedInPeriod: 3, clientsWithProjects: 2, clientsWithActiveProjects: 2,
        invalidProjectClientLinks: 0, unlinkedProjects: 0
      });
      expect(overview.comparison.metrics.clients_created.current).toBe(5);
      expect(overview.workforce.activeWorkers).toBe(1);
    }
    const mongoWorkforce = await mongoSuperAdminDashboardWorkforce({ ...input, filters });
    const memoryWorkforce = memorySuperAdminDashboardWorkforce(seed, { filters });
    for (const page of [memoryWorkforce, mongoWorkforce]) {
      expect(page.total).toBe(1);
      expect(page.items.map(({ workerId }) => workerId)).toEqual(["current-worker"]);
    }
  });

  it("retains deleted worker assignments as inactive risk across overview and filtered project pages", async () => {
    await UserModel.collection.insertMany([
      { ...worker("deleted-assignee", "Deleted assignee"), active: false, deletedAt: new Date(OBSERVED_AT) },
      { ...worker("deleted-active-assignee", "Deleted active assignee"), deletedAt: new Date(OBSERVED_AT) },
      worker("available-assignee", "Available assignee")
    ]);
    for (const [id, assigneeUserId] of [
      ["deleted-work", "deleted-assignee"],
      ["deleted-active-work", "deleted-active-assignee"],
      ["available-work", "available-assignee"]
    ]) {
      await approvedProcurementProject({ id: id!, lineAmountRupees: 1_000, postedSpendPaise: 0, taskProgress: 0 });
      await ProjectWorkflowTaskModel.create({
        ...executionTask(`${id}:worker-task`, id!, assigneeUserId!),
        sourceSectionId: "EL", sourceLineItemKey: `${id}:line`
      });
    }
    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7
    });
    expect(overview.workforce).toMatchObject({ activeWorkers: 1, inactiveAssigneeTaskCount: 2 });
    expect(overview.risk.factorDistribution).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "inactive_execution_assignee", occurrenceCount: 2, projectCount: 2 })
    ]));
    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      riskFactor: "staffing", sort: "risk_desc", limit: 20, offset: 0
    });
    expect(result.total).toBe(2);
    expect(result.items.map(({ projectId }) => projectId).sort()).toEqual(["deleted-active-work", "deleted-work"]);
    for (const row of result.items) {
      expect(row.risk.factors).toEqual(expect.arrayContaining([
        expect.objectContaining({ reasonCode: "inactive_execution_assignee" })
      ]));
    }
    expect(await ProjectWorkflowTaskModel.countDocuments({ assigneeUserId: { $in: ["deleted-assignee", "deleted-active-assignee"] } })).toBe(2);
  });

  it("aggregates full-population risk and workforce facts while bounding top risk rows", async () => {
    await Promise.all([
      ProjectModel.create(
        project("project-a-clear", "A clear project", "2026-09-30T00:00:00.000Z")
      ),
      UserModel.create([
        worker("worker-a-unassigned", "A Unassigned"),
        worker("worker-z-assigned", "Z Assigned")
      ])
    ]);
    await approvedProcurementProject({
      id: "project-z-risk",
      lineAmountRupees: 1_000,
      postedSpendPaise: 0,
      taskProgress: 0
    });
    await ProjectModel.collection.updateOne(
      { _id: "project-z-risk" },
      { $set: { name: "Z risk project", plannedEndAt: new Date("2026-08-20T00:00:00.000Z"), plannedEndProvenance: { source: "manual", date: "2026-08-20T00:00:00.000Z", recordedAt: "2026-08-01T00:00:00.000Z", recordedById: "dashboard-test-creator" } } }
    );
    await ProjectWorkflowTaskModel.create([
      {
        ...executionTask("task-worker-z", "project-z-risk", "worker-z-assigned"),
        sourceSectionId: "EL",
        sourceLineItemKey: "project-z-risk:line"
      },
      executionTask("task-orphan", "missing-project", "worker-z-assigned")
    ]);

    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7
    });

    expect(overview.risk.projectDistribution).toEqual({
      gray: 0,
      green: 1,
      yellow: 0,
      red: 1
    });
    expect(overview.projects.atRisk).toBe(1);
    expect(overview.risk.factorDistribution).toEqual(expect.arrayContaining([
      expect.objectContaining({
        reasonCode: "project_deadline_overdue",
        occurrenceCount: 1,
        projectCount: 1
      })
    ]));
    expect(overview.risk.topProjects.map((row) => row.projectId)).toEqual([
      "project-z-risk"
    ]);
    expect(overview.workforce).toMatchObject({
      activeWorkers: 2,
      assignedWorkers: 1,
      unassignedWorkers: 1,
      activeAssignedTaskCount: 1,
      kpiEligibleWorkers: 1,
      kpiUnavailableWorkers: 1
    });
    expect(overview.execution.total).toBe(1);
    expect(overview.workforce.averageKpi.denominator).toBe(10_000);
    expect(overview.workforce.averageKpi.rateBps).not.toBeNull();
  });

  it("retains independently verified balances when the budget history read fails", async () => {
    await approvedFinanceProject({ id: "history-error", subtotalRupees: 10_000, directSpendPaise: 0 });
    const read = vi.spyOn(history, "dashboardBudgetHistory").mockRejectedValueOnce(new Error("Missing historical source"));
    try {
      const result = await mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7
      });
      expect(result.finance.budgetHistory).toBeUndefined();
      expect(result.finance.overruns).toMatchObject({ verifiedProjectCount: 1, overBudgetCount: 0 });
      expect(result.dataQuality.unavailableMetricKeys).toContain("finance.budgetHistory");
      expect(result.dataQuality.unavailableMetricKeys).not.toContain("finance.overruns");
    } finally {
      read.mockRestore();
    }
  });

  it("keeps project deficits visible alongside a surplus and reconciles dated overheads to usage", async () => {
    await approvedFinanceProject({ id: "deficit", subtotalRupees: 100_000, directSpendPaise: 10_000_000 });
    await approvedFinanceProject({ id: "surplus", subtotalRupees: 250_000, directSpendPaise: 0 });
    await ProjectFinanceBucketModel.updateOne({ projectId: "deficit" }, { $set: { overheadPaise: 500_000 } });
    for (const [type, amountPaise, day] of [["direct_spend", 10_000_000, 26], ["overhead", 500_000, 28]] as const) {
      await FinanceLedgerEntryModel.create({
        _id: type, projectId: "deficit", bucketId: "deficit:bucket", amountPaise, type,
        ...(type === "direct_spend" ? { expenseClass: "other" } : {}),
        category: "Project costs", description: "Posted cost", incurredAt: new Date(Date.UTC(2026, 7, day)),
        idempotencyKey: "dashboard-cost-" + type, createdById: "dashboard-owner", status: "posted", version: 1
      });
    }
    const result = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7
    });
    expect(result.finance.overruns).toMatchObject({
      verifiedProjectCount: 2, excludedProjectCount: 0, overBudgetCount: 1, overApprovedCount: 1,
      usableExcessPaise: 2_500_000, approvedExcessPaise: 500_000,
      projects: [{ projectId: "deficit", overheadPaise: 500_000, budgetUsedPaise: 10_500_000 }]
    });
    expect(result.finance.budgetHistory?.days.map(point => point.budgetUsedPaise))
      .toEqual([0, 0, 10_000_000, 10_000_000, 10_500_000, 10_500_000, 10_500_000]);
    expect(result.finance.budgetHistory?.days.at(-1)).toMatchObject({
      vendorPaymentsPaise: 0, budgetUsedPaise: result.finance.commitmentBudget?.budgetUsedPaise
    });
  });

  it("applies paid vendor expenses before budget pagination and separates cumulative and period totals", async () => {
    await approvedFinanceProject({ id: "paid-a", subtotalRupees: 10_000, directSpendPaise: 100_000 });
    await approvedFinanceProject({ id: "paid-b", subtotalRupees: 30_000, directSpendPaise: 500_000 });
    const paidAt = new Date("2026-08-27T02:00:00Z");
    // Discover the payment through the real UTC date and project queries. Stub
    // only the shared reconciliation result, tested at the Finance boundary.
    await ProcurementPaymentTransactionModel.collection.insertOne({
      _id: "paid-transaction", projectId: "paid-a", paidAt
    } as any);
    const projection = vi.spyOn(vendorExpenses, "readVendorExpenses");
    try {
      projection.mockImplementation(async ids => new Map(ids.includes("paid-a") ? [["paid-a", {
        amountPaise: 750_000, unresolved: false, unresolvedPaidDates: [],
        payments: [{ transactionId: "paid-transaction", orderId: "issued-order", orderRevisionId: "revision",
          paidAt, amountPaise: 750_000, commitmentReliefPaise: 750_000 }]
      }]] : []));
      const overview = () => mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT, startAt: PERIOD_START_AT, endAt: PERIOD_END_AT, periodDays: 7
      });
      const overBudget = () => mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "finance", moduleStatus: "over_budget", sort: "risk_desc", limit: 1, offset: 0
      });
      const paid = await overview();
      expect(paid.finance).toMatchObject({
        projectCount: 2, recordedCostPaise: 1_350_000, remainingBudgetPaise: 1_850_000,
        procurementCostPaise: 750_000, overBudgetProjectCount: 1,
        // The first project's payment has no matching order. Keep the second project's verified amounts.
        commitmentBudget: { status: "needs_reconciliation", unresolvedProjectCount: 1,
          budgetUsedPaise: 500_000, availableBudgetPaise: 1_900_000 }
      });
      expect(paid.comparison.metrics.recorded_expenses_paise.current).toBe(750_000);
      expect(paid.trends.find(row => row.date.startsWith("2026-08-27"))?.ledgerExpensesPostedPaise).toBe(750_000);
      expect(paid.risk.factorDistribution).toContainEqual(expect.objectContaining({
        reasonCode: "cost_budget_exceeded", projectCount: 1
      }));
      const page = await overBudget();
      expect(page.total).toBe(1);
      expect(page.items[0]).toMatchObject({ projectId: "paid-a", finance: { recordedCostPaise: 850_000 } });
      expect(JSON.stringify(paid)).not.toContain("paid-transaction");

      projection.mockResolvedValue(new Map([["paid-a", {
        amountPaise: 0, payments: [], unresolved: true, unresolvedPaidDates: [paidAt]
      }]]));
      const disputed = await overview();
      expect(disputed.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
        "finance.recordedCostPaise", "finance.remainingBudgetPaise", "trends.ledgerExpensesPostedPaise"
      ]));
      expect(disputed.dataQuality.unavailableMetricKeys).not.toContain("finance.approvedSubtotalPaise");
      expect(disputed.comparison.metrics.recorded_expenses_paise.current).toBeNull();
      const mixed = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "finance", sort: "name_asc", limit: 10, offset: 0
      });
      expect(mixed.items.find(row => row.projectId === "paid-a")?.finance).toBeNull();
      expect(mixed.items.find(row => row.projectId === "paid-b")?.finance?.recordedCostPaise).toBe(500_000);
      expect(mixed.dataQuality.unavailableMetricKeys).not.toContain("finance.recordedCostPaise");
      expect(mixed.dataQuality.issues).toContainEqual(expect.objectContaining({
        metricKey: "finance.vendorExpenses", entityType: "project", entityId: "paid-a"
      }));

      projection.mockResolvedValue(new Map());
      const reversed = await overview();
      expect(reversed.finance.recordedCostPaise).toBe(600_000);
      expect(reversed.finance).toMatchObject({ commitmentBudget: {
        status: "ready", unresolvedProjectCount: 0, budgetUsedPaise: 600_000, availableBudgetPaise: 2_600_000
      } });
      expect(reversed.comparison.metrics.recorded_expenses_paise.current).toBe(0);
      expect((await overBudget()).total).toBe(0);
    } finally {
      projection.mockRestore();
    }
  });

  it("reconciles two unequal approved finance baselines and preserves immutable v1 bucket identity", async () => {
    await approvedFinanceProject({
      id: "finance-small", subtotalRupees: 10_000, directSpendPaise: 100_000
    });
    await approvedFinanceProject({
      id: "finance-large", subtotalRupees: 30_000, directSpendPaise: 500_000
    });

    const [overview, page] = await Promise.all([
      mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT,
        startAt: PERIOD_START_AT,
        endAt: PERIOD_END_AT,
        periodDays: 7
      }),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "finance", sort: "name_asc", limit: 20, offset: 0
      })
    ]);

    expect(overview.finance).toMatchObject({
      projectCount: 2,
      approvedSubtotalPaise: 4_000_000,
      approvedGstPaise: 720_000,
      approvedContractTotalPaise: 4_720_000,
      directSpendPaise: 600_000,
      recordedCostPaise: 600_000,
      currentProfitPaise: 3_400_000
    });
    expect(page.items).toHaveLength(2);
    expect(page.items.map((row) => row.finance)).toEqual([
      expect.objectContaining({ estimateVersion: 1, estimateId: "finance-large:estimate" }),
      expect.objectContaining({ estimateVersion: 1, estimateId: "finance-small:estimate" })
    ]);
    expect(page.dataQuality.unavailableMetricKeys).not.toContain("finance");
  });

  it("uses the canonical synthetic Finance bucket when the approved baseline has no materialized bucket", async () => {
    await approvedFinanceProject({
      id: "finance-synthetic", subtotalRupees: 12_000,
      directSpendPaise: 0, withBucket: false
    });

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "finance", moduleStatus: "within_budget", sort: "name_asc", limit: 20, offset: 0
    });

    expect(result.items[0]?.finance).toMatchObject({
      bucketId: "finance-bucket-finance-synthetic",
      estimateId: "finance-synthetic:estimate",
      estimateVersion: 1,
      approvedSubtotalPaise: 1_200_000,
      recordedCostPaise: 0,
      currentProfitPaise: 1_200_000
    });
    expect(result.dataQuality.unavailableMetricKeys).not.toContain("finance.rows");
  });

  it("fails project Finance closed when materialized money differs from the approved baseline", async () => {
    await approvedFinanceProject({
      id: "finance-corrupt", subtotalRupees: 10_000, directSpendPaise: 0
    });
    await ProjectFinanceBucketModel.collection.updateOne(
      { _id: "finance-corrupt:bucket" },
      { $set: { approvedSubtotalPaise: 1_000_001 } }
    );

    const [result, financeModule, financeRisk] = await Promise.all([
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        sort: "name_asc", limit: 20, offset: 0
      }),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "finance", sort: "name_asc", limit: 20, offset: 0
      }),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        riskFactor: "finance", sort: "risk_desc", limit: 20, offset: 0
      })
    ]);

    expect(result.items[0]?.finance).toBeNull();
    expect(result.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "finance.approvedSubtotalPaise", "risk.projectDistribution"
    ]));
    expect(financeModule.total).toBe(0);
    expect(financeRisk.total).toBe(0);
  });

  it("selects the one approved immutable version across multiple send generations", async () => {
    await approvedFinanceProject({
      id: "finance-generations", subtotalRupees: 14_000,
      directSpendPaise: 0, withBucket: false
    });
    await EstimateClientReviewRoundModel.collection.insertMany([
      {
        _id: "finance-generations:round-v1",
        dedupeKey: "finance-generations:round-v1",
        estimateId: "finance-generations:estimate",
        leadId: "finance-generations:lead",
        projectId: "finance-generations",
        estimateVersion: 1,
        sendGeneration: 1,
        status: "approved",
        decision: "approve",
        decisionSource: "client_portal",
        decidedById: "dashboard-client",
        decidedAt: new Date("2026-08-25T00:00:00.000Z"),
        estimateSnapshot: { subtotal: 14_000, gst: 2_520, total: 16_520, lineItems: [] },
        deliveryStatus: "sent",
        createdAt: new Date("2026-08-24T00:00:00.000Z")
      },
      {
        _id: "finance-generations:round-v2",
        dedupeKey: "finance-generations:round-v2",
        estimateId: "finance-generations:estimate",
        leadId: "finance-generations:lead",
        projectId: "finance-generations",
        estimateVersion: 2,
        sendGeneration: 2,
        status: "approved",
        decision: "approve",
        decisionSource: "client_portal",
        decidedById: "dashboard-client",
        decidedAt: new Date("2026-08-26T00:00:00.000Z"),
        estimateSnapshot: { subtotal: 99_000, gst: 17_820, total: 116_820, lineItems: [] },
        deliveryStatus: "sent",
        createdAt: new Date("2026-08-26T00:00:00.000Z")
      }
    ]);

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "finance", sort: "name_asc", limit: 20, offset: 0
    });
    expect(result.items[0]?.finance).toMatchObject({
      estimateVersion: 1,
      estimateReviewRoundId: "finance-generations:round-v1",
      approvedSubtotalPaise: 1_400_000
    });
  });

  it("reconciles canonical Procurement line estimates, posted spend, and persisted task progress", async () => {
    await approvedProcurementProject({
      id: "procurement-small", lineAmountRupees: 1_000,
      postedSpendPaise: 25_000, taskProgress: 20
    });
    await approvedProcurementProject({
      id: "procurement-large", lineAmountRupees: 3_000,
      postedSpendPaise: 80_000, taskProgress: 80
    });

    const [overview, page] = await Promise.all([
      mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT,
        startAt: PERIOD_START_AT,
        endAt: PERIOD_END_AT,
        periodDays: 7
      }),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "procurement", sort: "name_asc", limit: 20, offset: 0
      })
    ]);

    expect(overview.procurement).toMatchObject({
      eligibleProjects: 2,
      trackedProjects: 2,
      unavailableProjects: 0,
      notStarted: 0,
      open: 0,
      inProgress: 2,
      completed: 0,
      plannedAmountPaise: 400_000,
      postedSpendPaise: 105_000,
      variancePaise: 295_000,
      averageProgress: { numerator: 100, denominator: 200, rateBps: 5_000 }
    });
    expect(page.items.map((row) => row.procurement)).toEqual([
      expect.objectContaining({
        taskId: "procurement-large:procurement-task",
        approvedAmountPaise: 300_000,
        postedSpendPaise: 80_000,
        variancePaise: 220_000,
        sourceSectionIds: ["EL"],
        sourceLineItemKeys: ["procurement-large:line"]
      }),
      expect.objectContaining({
        taskId: "procurement-small:procurement-task",
        approvedAmountPaise: 100_000,
        postedSpendPaise: 25_000,
        variancePaise: 75_000,
        sourceSectionIds: ["EL"],
        sourceLineItemKeys: ["procurement-small:line"]
      })
    ]);
    expect(overview.dataQuality.unavailableMetricKeys).not.toContain(
      "procurement.approvedAmountPaise"
    );
    expect(page.dataQuality.unavailableMetricKeys).not.toContain(
      "procurement.approvedAmountPaise"
    );
  });

  it("fails Procurement closed when a posted entry has mismatched approved-line lineage", async () => {
    await approvedProcurementProject({
      id: "procurement-corrupt", lineAmountRupees: 1_000,
      postedSpendPaise: 25_000, taskProgress: 20
    });
    await FinanceLedgerEntryModel.collection.updateOne(
      { _id: "procurement-corrupt:entry" },
      { $set: { sourceLineItemKey: "not-approved" } }
    );

    const [overview, page] = await Promise.all([
      mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT,
        startAt: PERIOD_START_AT,
        endAt: PERIOD_END_AT,
        periodDays: 7
      }),
      mongoSuperAdminDashboardProjects(OBSERVED_AT, {
        module: "procurement", sort: "name_asc", limit: 20, offset: 0
      })
    ]);

    expect(overview.procurement.plannedAmountPaise).toBe(0);
    expect(overview.dataQuality).toMatchObject({ status: "partial" });
    expect(overview.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "procurement.approvedAmountPaise",
      "procurement.postedSpendPaise",
      "procurement.variancePaise"
    ]));
    expect(page.items[0]?.procurement).toBeNull();
    expect(page.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "procurement.approvedAmountPaise",
      "procurement.postedSpendPaise",
      "procurement.variancePaise"
    ]));
  });

  it("isolates an independent trend aggregate failure while preserving base Project metrics", async () => {
    await ProjectModel.create(
      project("project-partial", "Partial overview", "2026-09-30T00:00:00.000Z")
    );
    const aggregate = vi.spyOn(FinanceLedgerEntryModel, "aggregate");
    aggregate.mockReturnValueOnce({
      exec: () => Promise.reject(new Error("simulated ledger trend read failure"))
    } as never);
    try {
      const overview = await mongoSuperAdminDashboardOverview({
        observedAt: OBSERVED_AT,
        startAt: PERIOD_START_AT,
        endAt: PERIOD_END_AT,
        periodDays: 7
      });

      expect(overview.projects.total).toBe(1);
      expect(overview.dataQuality).toMatchObject({ status: "partial" });
      expect(overview.dataQuality.unavailableMetricKeys).toContain(
        "trends.ledgerExpensesPostedPaise"
      );
    } finally {
      aggregate.mockRestore();
    }
  });

  it.each<{
    source: NonNullable<Parameters<typeof mongoSuperAdminDashboardOverview>[0]["failureInjection"]>[number];
    expectedMetricKeys: readonly string[];
  }>([
    {
      source: "finance",
      expectedMetricKeys: [
        "finance.currentProfitPaise", "finance.recordedCostPaise",
        "estimation.approvedSubtotalPaise", "estimation.approvedContractTotalPaise"
      ]
    },
    {
      source: "canonicalModules",
      expectedMetricKeys: [
        "estimation.draftInternal", "estimation.awaitingClient",
        "design.eligibleProjects", "design.approvalRate"
      ]
    },
    {
      source: "procurement",
      expectedMetricKeys: [
        "procurement.eligibleProjects", "procurement.approvedAmountPaise",
        "procurement.postedSpendPaise", "procurement.averageProgress"
      ]
    },
    {
      source: "execution",
      expectedMetricKeys: [
        "execution.total", "execution.completedInPeriod",
        "execution.weightedProgress", "workforce.activeUnassignedTaskCount"
      ]
    },
    {
      source: "workforce",
      expectedMetricKeys: [
        "workforce.activeWorkers", "workforce.activeAssignedTaskCount",
        "workforce.completedInPeriodTaskCount", "workforce.averageKpi"
      ]
    },
    {
      source: "risk",
      expectedMetricKeys: [
        "projects.atRisk", "risk.projectDistribution",
        "risk.factorDistribution", "risk.topProjects"
      ]
    },
    {
      source: "lineage",
      expectedMetricKeys: [
        "estimation.clientApproved", "design.eligibleProjects",
        "procurement.eligibleProjects", "finance.approvedSubtotalPaise",
        "execution.total", "workforce.inactiveAssigneeTaskCount",
        "risk.factorDistribution", "trends.designPlansApproved"
      ]
    }
  ])("maps a failed $source read to every tested dependent frontend metric", async ({
    source,
    expectedMetricKeys
  }) => {
    await ProjectModel.create(
      project(`failure-${source}`, `Failure ${source}`, "2026-09-30T00:00:00.000Z")
    );

    const overview = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      failureInjection: [source]
    });

    expect(overview.projects.total).toBe(1);
    expect(overview.dataQuality).toMatchObject({ status: "partial" });
    expect(overview.dataQuality.unavailableMetricKeys).toEqual(
      expect.arrayContaining(expectedMetricKeys)
    );
  });

  it.each<{
    label: string;
    filter: Pick<DashboardProjectFilters, "module" | "moduleStatus" | "riskLevel" | "riskFactor">;
  }>([
    { label: "module", filter: { module: "execution" } },
    { label: "module status", filter: { moduleStatus: "in_progress" } },
    { label: "risk level", filter: { riskLevel: "red" } },
    { label: "risk factor", filter: { riskFactor: "schedule" } }
  ])("applies the project $label filter before page selection and total", async ({ filter }) => {
    await ProjectModel.create([
      project("project-a-clear", "A clear project", "2026-09-30T00:00:00.000Z"),
      project("project-z-match", "Z matching project", "2026-08-20T00:00:00.000Z")
    ]);
    await ProjectWorkflowTaskModel.create(
      executionTask("task-z-match", "project-z-match", null)
    );

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      ...filter,
      sort: "name_asc",
      limit: 1,
      offset: 0
    });

    expect(result.total).toBe(1);
    expect(result.items.map((row) => row.projectId)).toEqual(["project-z-match"]);
  });

  it("maps raw internal Estimate states to the closed draft_internal module status", async () => {
    await ProjectModel.create(
      project("project-draft", "Draft estimate project", "2026-09-30T00:00:00.000Z")
    );
    await LeadModel.create({
      _id: "project-draft:lead",
      projectId: "project-draft",
      ownerId: "dashboard-owner",
      clientName: "Dashboard Client",
      clientEmail: "draft@example.test",
      clientMobile: "9000000000",
      projectName: "Draft estimate project",
      location: "Pune",
      propertyType: "apartment",
      source: "dashboard-test",
      stage: "qualified",
      nextAction: "Prepare estimate",
      nextActionAt: new Date("2026-09-01T00:00:00.000Z")
    });
    await EstimateModel.create({
      _id: "project-draft:estimate",
      leadId: "project-draft:lead",
      projectId: "project-draft",
      ownerId: "dashboard-owner",
      version: 1,
      status: "pending_designer_approval",
      propertyType: "apartment",
      rooms: [], scopes: [], lineItems: [],
      subtotal: 0, gst: 0, total: 0,
      approvalRequired: true
    });

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "estimation", moduleStatus: "draft_internal",
      sort: "name_asc", limit: 20, offset: 0
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.estimate?.status).toBe("pending_designer_approval");
  });

  it("includes overdue unassigned execution tasks in the unassigned module status", async () => {
    await ProjectModel.create(
      project("project-overdue-unassigned", "Overdue unassigned", "2026-09-30T00:00:00.000Z")
    );
    await ProjectWorkflowTaskModel.create({
      ...executionTask("task-overdue-unassigned", "project-overdue-unassigned", null),
      dueAt: new Date("2026-08-20T00:00:00.000Z")
    });

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "execution", moduleStatus: "unassigned",
      sort: "risk_desc", limit: 20, offset: 0
    });

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      projectId: "project-overdue-unassigned",
      execution: { unassignedTaskCount: 1, overdueTaskCount: 1 },
      risk: { level: "red" }
    });
  });

  it("sorts equal-severity risk by overdue magnitude then factor occurrence in memory and Mongo", async () => {
    const projects = [
      memoryProject("risk-old", "Z Oldest deadline", "2026-08-10T00:00:00.000Z"),
      memoryProject("risk-occurrence", "Z More factors", "2026-08-20T00:00:00.000Z"),
      memoryProject("risk-single", "A Single factor", "2026-08-20T00:00:00.000Z")
    ];
    await ProjectModel.create(projects.map((item) =>
      project(item.id, item.name, item.plannedEndAt)
    ));
    await ProjectWorkflowTaskModel.create({
      ...executionTask("risk-occurrence-task", "risk-occurrence", null),
      dueAt: new Date("2026-08-25T00:00:00.000Z")
    });
    const seedTask = demoSeedData.tasks[0]!;
    const memorySeed = {
      ...structuredClone(demoSeedData),
      projects,
      leads: [],
      estimateSummaries: [],
      tasks: [{
        ...structuredClone(seedTask),
        id: "risk-occurrence-task",
        projectId: "risk-occurrence",
        status: "in_progress" as const,
        progress: 25,
        currentDeadlineAt: "2026-08-25T00:00:00.000Z",
        originalDeadlineAt: "2026-08-25T00:00:00.000Z",
        completedAt: null,
        plannedStartAt: "2026-08-01T00:00:00.000Z"
      }]
    };
    const filters = { module: "risk" as const, sort: "risk_desc" as const, limit: 20, offset: 0 };

    const [mongoResult, memoryResult] = await Promise.all([
      mongoSuperAdminDashboardProjects(OBSERVED_AT, filters),
      Promise.resolve(memorySuperAdminDashboardProjects(memorySeed, OBSERVED_AT, filters))
    ]);
    const expectedOrder = ["risk-old", "risk-occurrence", "risk-single"];

    expect(mongoResult.items.map((row) => row.projectId)).toEqual(expectedOrder);
    expect(memoryResult.items.map((row) => row.projectId)).toEqual(expectedOrder);
  });

  it("keeps Risk inclusive and scopes module status to the selected module", async () => {
    await ProjectModel.create([
      project("project-a-clear", "A clear project", "2026-09-30T00:00:00.000Z"),
      project("project-z-execution", "Z execution project", "2026-09-30T00:00:00.000Z")
    ]);
    await ProjectWorkflowTaskModel.create(
      executionTask("task-z-execution", "project-z-execution", null)
    );

    const allRisk = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "risk", sort: "name_asc", limit: 20, offset: 0
    });
    const projectStatusMismatch = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "projects", moduleStatus: "in_progress", sort: "name_asc", limit: 20, offset: 0
    });
    const executionStatus = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "execution", moduleStatus: "in_progress", sort: "name_asc", limit: 20, offset: 0
    });

    expect(allRisk.total).toBe(2);
    expect(allRisk.items.map((row) => row.risk.level)).toEqual(["green", "yellow"]);
    expect(projectStatusMismatch.total).toBe(0);
    expect(executionStatus.items.map((row) => row.projectId)).toEqual(["project-z-execution"]);
  });

  it("returns explainable inactive-assignee risk and bounded lineage data quality", async () => {
    await ProjectModel.create(
      project("project-lineage", "Lineage project", "2026-09-30T00:00:00.000Z")
    );
    await ProjectWorkflowTaskModel.create(
      executionTask("task-lineage", "project-lineage", "missing-worker")
    );

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      riskFactor: "staffing", sort: "risk_desc", limit: 20, offset: 0
    });

    expect(result.items[0]?.risk.factors).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "inactive_execution_assignee" })
    ]));
    expect(result.dataQuality).toMatchObject({ status: "partial" });
    expect(result.dataQuality.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "assignee_identity_mismatch", entityId: "task-lineage" }),
      expect.objectContaining({ code: "task_project_lineage_mismatch", entityId: "task-lineage" })
    ]));
    expect(result.dataQuality.issues.length).toBeLessThanOrEqual(50);
  });

  it("marks project detail metrics partial when a bounded task read reaches its cap", async () => {
    await ProjectModel.create(
      project("project-bounded", "Bounded project", "2026-09-30T00:00:00.000Z")
    );
    await ProjectWorkflowTaskModel.collection.insertMany(Array.from({ length: 5_001 }, (_, index) => ({
      ...executionTask(`bounded-task-${index}`, "project-bounded", null),
      openedAt: new Date(1_700_000_000_000 + index),
      createdAt: new Date(1_700_000_000_000 + index),
      updatedAt: new Date(1_700_000_000_000 + index)
    })));

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      sort: "name_asc", limit: 20, offset: 0
    });

    expect(result.items[0]?.execution.taskCount).toBe(5_001);
    expect(result.dataQuality).toMatchObject({ status: "partial" });
    expect(result.dataQuality.unavailableMetricKeys).toContain("execution.taskIds");
    expect(result.dataQuality.issues.length).toBeLessThanOrEqual(50);
  });

  it("fails Procurement spend and variance closed when ledger lineage reaches its cap", async () => {
    await approvedProcurementProject({
      id: "procurement-ledger-cap", lineAmountRupees: 1_000,
      postedSpendPaise: 0, taskProgress: 20
    });
    await FinanceLedgerEntryModel.collection.insertMany(
      Array.from({ length: 5_001 }, (_, index) => ({
        _id: `procurement-ledger-cap:entry:${index}`,
        bucketId: "procurement-ledger-cap:bucket",
        projectId: "procurement-ledger-cap",
        type: "direct_spend",
        expenseClass: "procurement",
        category: "Procurement",
        amountPaise: 1,
        incurredAt: new Date(1_700_000_000_000 + index),
        description: "Bounded dashboard lineage",
        vendor: null,
        reference: null,
        sourceSectionId: "EL",
        sourceLineItemKey: `procurement-ledger-cap:line:${index}`,
        idempotencyKey: `procurement-ledger-cap:key:${index}`,
        status: "posted",
        version: 1,
        createdById: "dashboard-owner",
        createdAt: new Date(1_700_000_000_000 + index),
        updatedAt: new Date(1_700_000_000_000 + index)
      }))
    );

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "procurement", sort: "name_asc", limit: 20, offset: 0
    });

    expect(result.items[0]?.procurement).toBeNull();
    expect(result.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "procurement.postedSpendPaise",
      "procurement.variancePaise"
    ]));
  });

  it("does not fall back to mutable Estimate money when review snapshots reach their cap", async () => {
    await approvedProcurementProject({
      id: "procurement-review-cap", lineAmountRupees: 1_000,
      postedSpendPaise: 0, taskProgress: 20
    });
    await EstimateClientReviewRoundModel.collection.insertMany(
      Array.from({ length: 5_001 }, (_, index) => ({
        _id: `procurement-review-cap:round:${index}`,
        estimateId: "procurement-review-cap:estimate",
        leadId: "procurement-review-cap:lead",
        projectId: "procurement-review-cap",
        estimateVersion: 1,
        sendGeneration: index + 1,
        dedupeKey: `procurement-review-cap:dedupe:${index}`,
        status: "pending",
        decision: null,
        deliveryStatus: "sent",
        createdAt: new Date(1_700_000_000_000 + index),
        updatedAt: new Date(1_700_000_000_000 + index)
      }))
    );

    const result = await mongoSuperAdminDashboardProjects(OBSERVED_AT, {
      module: "procurement", sort: "name_asc", limit: 20, offset: 0
    });

    expect(result.items[0]?.procurement).toBeNull();
    expect(result.dataQuality.unavailableMetricKeys).toEqual(expect.arrayContaining([
      "procurement.approvedAmountPaise",
      "procurement.postedSpendPaise",
      "procurement.variancePaise"
    ]));
  });

  it.each<{
    label: string;
    filter: Pick<DashboardWorkforceFilters, "assignmentState" | "kpiAvailability">;
  }>([
    { label: "assignment", filter: { assignmentState: "assigned" } },
    { label: "KPI availability", filter: { kpiAvailability: "available" } }
  ])("applies the workforce $label filter before page selection and total", async ({ filter }) => {
    await Promise.all([
      ProjectModel.create(project("worker-filter-project", "Worker filter project", "2026-09-30T00:00:00.000Z")),
      UserModel.create([
        worker("worker-a-unassigned", "A Unassigned"),
        worker("worker-z-match", "Z Assigned")
      ])
    ]);
    await ProjectWorkflowTaskModel.create(
      executionTask("task-worker-z", "worker-filter-project", "worker-z-match")
    );

    const result = await mongoSuperAdminDashboardWorkforce({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      filters: {
        ...filter,
        sort: "name_asc",
        limit: 1,
        offset: 0
      }
    });

    expect(result.total).toBe(1);
    expect(result.items.map((row) => row.workerId)).toEqual(["worker-z-match"]);
  });

  it("treats capacity as unavailable for the full workforce population", async () => {
    await UserModel.create([
      worker("worker-a", "A Worker"),
      worker("worker-z", "Z Worker")
    ]);

    const unavailable = await mongoSuperAdminDashboardWorkforce({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      filters: { capacityState: "unavailable", sort: "name_asc", limit: 1, offset: 0 }
    });
    const overCapacity = await mongoSuperAdminDashboardWorkforce({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      filters: { capacityState: "over_capacity", sort: "name_asc", limit: 1, offset: 0 }
    });

    expect(unavailable).toMatchObject({ total: 2 });
    expect(unavailable.items).toHaveLength(1);
    expect(overCapacity).toMatchObject({
      items: [],
      total: 0,
      dataQuality: {
        unavailableMetricKeys: ["workforce.capacity"]
      }
    });
  });

  it("sorts exact period KPI scores before workforce pagination", async () => {
    await Promise.all([
      ProjectModel.create(project("kpi-project", "KPI project", "2026-09-30T00:00:00.000Z")),
      UserModel.create([
        worker("worker-a-low", "A Low KPI"),
        worker("worker-z-high", "Z High KPI")
      ])
    ]);
    await ProjectWorkflowTaskModel.create([
      {
        ...executionTask("task-a-low", "kpi-project", "worker-a-low"),
        openedAt: new Date("2026-08-20T00:00:00.000Z"),
        dueAt: new Date("2026-08-25T00:00:00.000Z"),
        progress: 10
      },
      {
        ...executionTask("task-z-high", "kpi-project", "worker-z-high"),
        status: "completed",
        progress: 100,
        openedAt: new Date("2026-08-24T00:00:00.000Z"),
        dueAt: new Date("2026-08-29T00:00:00.000Z"),
        completedAt: new Date("2026-08-25T00:00:00.000Z")
      }
    ]);

    const result = await mongoSuperAdminDashboardWorkforce({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      filters: { sort: "kpi_desc", limit: 1, offset: 0 }
    });

    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      workerId: "worker-z-high",
      kpi: { availability: "available", scoreBps: 10000 }
    });
  });

  it("matches canonical KPI scoring for legacy, late, weekend, unavailable, and unequal-effort work", async () => {
    await Promise.all([
      ProjectModel.create(project("kpi-matrix-project", "KPI matrix", "2026-09-30T00:00:00.000Z")),
      UserModel.create([
        worker("kpi-legacy", "Legacy completion"),
        worker("kpi-late", "Late completion"),
        worker("kpi-weekend", "Weekend completion"),
        worker("kpi-unavailable", "Unavailable KPI"),
        worker("kpi-unequal", "Unequal effort")
      ])
    ]);
    const taskRows = [
      {
        ...executionTask("kpi-legacy-task", "kpi-matrix-project", "kpi-legacy"),
        status: "completed", progress: 100, plannedEffort: 1,
        openedAt: new Date("2026-08-24T00:00:00.000Z"),
        dueAt: new Date("2026-08-26T00:00:00.000Z"),
        completedAt: null,
        updatedAt: new Date("2026-08-25T00:00:00.000Z")
      },
      {
        ...executionTask("kpi-late-task", "kpi-matrix-project", "kpi-late"),
        status: "completed", progress: 100, plannedEffort: 1,
        openedAt: new Date("2026-08-24T00:00:00.000Z"),
        dueAt: new Date("2026-08-25T00:00:00.000Z"),
        completedAt: null,
        updatedAt: new Date("2026-08-27T00:00:00.000Z")
      },
      {
        ...executionTask("kpi-weekend-task", "kpi-matrix-project", "kpi-weekend"),
        status: "completed", progress: 100, plannedEffort: 1,
        openedAt: new Date("2026-08-28T00:00:00.000Z"),
        dueAt: new Date("2026-08-30T00:00:00.000Z"),
        completedAt: null,
        updatedAt: new Date("2026-08-30T00:00:00.000Z")
      },
      {
        ...executionTask("kpi-unequal-high", "kpi-matrix-project", "kpi-unequal"),
        status: "completed", progress: 100, plannedEffort: 9,
        openedAt: new Date("2026-08-24T00:00:00.000Z"),
        dueAt: new Date("2026-08-26T00:00:00.000Z"),
        completedAt: null,
        updatedAt: new Date("2026-08-25T00:00:00.000Z")
      },
      {
        ...executionTask("kpi-unequal-low", "kpi-matrix-project", "kpi-unequal"),
        status: "completed", progress: 100, plannedEffort: 1,
        openedAt: new Date("2026-08-24T00:00:00.000Z"),
        dueAt: new Date("2026-08-25T00:00:00.000Z"),
        completedAt: null,
        updatedAt: new Date("2026-08-27T00:00:00.000Z")
      }
    ];
    await ProjectWorkflowTaskModel.collection.insertMany(taskRows);
    const canonicalTask = (task: (typeof taskRows)[number]): KpiTask => ({
      id: task._id,
      plannedStartAt: task.openedAt.toISOString(),
      currentDeadlineAt: task.dueAt.toISOString(),
      plannedEffort: task.plannedEffort,
      progress: task.progress,
      status: "completed",
      completedAt: (task.completedAt ?? task.updatedAt).toISOString()
    });
    const canonicalScore = (workerId: string) => {
      const result = calculateKpi({
        tasks: taskRows.filter((task) => task.assigneeUserId === workerId).map(canonicalTask),
        periodStartAt: PERIOD_START_AT,
        periodEndAt: PERIOD_END_AT,
        now: new Date(OBSERVED_AT)
      });
      return {
        scoreBps: Math.round(result.score * 100),
        eligibleComponentCount: result.components.filter((component) => component.score !== null).length
      };
    };

    const result = await mongoSuperAdminDashboardWorkforce({
      observedAt: OBSERVED_AT,
      startAt: PERIOD_START_AT,
      endAt: PERIOD_END_AT,
      periodDays: 7,
      filters: { sort: "name_asc", limit: 20, offset: 0 }
    });
    const rowById = new Map(result.items.map((row) => [row.workerId, row]));

    for (const workerId of ["kpi-legacy", "kpi-late", "kpi-weekend", "kpi-unequal"]) {
      expect(rowById.get(workerId)?.kpi).toEqual({
        availability: "available",
        ...canonicalScore(workerId)
      });
    }
    expect(rowById.get("kpi-legacy")?.completedInPeriod).toBe(1);
    expect(rowById.get("kpi-late")?.completedInPeriod).toBe(1);
    expect(rowById.get("kpi-weekend")?.completedInPeriod).toBe(1);
    expect(rowById.get("kpi-unequal")?.completedInPeriod).toBe(2);
    expect(rowById.get("kpi-unavailable")?.kpi).toEqual({
      availability: "unavailable", scoreBps: null, eligibleComponentCount: 0
    });
  });
});

describe("Super Admin dashboard Mongo one-year period", () => {
  it("includes records older than 90 days in 365-day totals and compares the prior 365 days", async () => {
    const annualClient = (id: string, createdAt: string) => ({
      ...worker(id, id),
      role: "client" as const,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt)
    });
    const recentClient = annualClient("annual-client-recent", "2026-08-20T08:00:00.000Z");
    await UserModel.create([
      recentClient,
      annualClient("annual-client-older", "2026-02-01T08:00:00.000Z"),
      annualClient("annual-client-previous", "2025-01-15T08:00:00.000Z"),
      annualClient("annual-client-outside", "2024-06-01T08:00:00.000Z")
    ]);

    await ProjectModel.create([
      { ...project("annual-recent", "Recent", "2026-12-31T00:00:00.000Z"), createdAt: new Date("2026-08-25T09:00:00.000Z") },
      {
        ...project("annual-older-completed", "Older completed", "2026-12-31T00:00:00.000Z"),
        status: "completed" as const,
        createdAt: new Date("2026-03-01T09:00:00.000Z"),
        actualEndAt: new Date("2026-04-10T09:00:00.000Z")
      },
      { ...project("annual-older", "Older", "2026-12-31T00:00:00.000Z"), createdAt: new Date("2025-12-01T09:00:00.000Z") },
      {
        ...project("annual-previous-completed", "Previous completed", "2026-12-31T00:00:00.000Z"),
        status: "completed" as const,
        createdAt: new Date("2025-06-15T09:00:00.000Z"),
        actualEndAt: new Date("2025-07-20T09:00:00.000Z")
      },
      { ...project("annual-outside", "Outside", "2026-12-31T00:00:00.000Z"), createdAt: new Date("2024-07-01T09:00:00.000Z") }
    ]);

    // Two finance projects (created 2026-08-01) with unequal ledgers across both 365-day windows.
    for (const [id, subtotalRupees] of [["annual-finance-a", 1_000], ["annual-finance-b", 4_000]] as const) {
      await approvedFinanceProject({ id, subtotalRupees, directSpendPaise: 0 });
      await EstimateModel.collection.updateOne(
        { _id: `${id}:estimate` },
        {
          $set: {
            clientDecisionAt: new Date("2026-08-02T10:00:00.000Z"),
            reviews: [{ actorId: recentClient._id, action: "client_approved", note: "Approved", occurredAt: new Date("2026-08-02T10:00:00.000Z") }],
            designPlanStatus: "approved",
            designPlanVersion: 1,
            designPlanApprovedAt: new Date("2026-08-03T10:00:00.000Z"),
            designPlanApprovedById: recentClient._id,
            designPlanApprovalSource: "client_portal"
          }
        }
      );
      await ProjectFinanceBucketModel.collection.updateOne(
        { _id: `${id}:bucket` },
        {
          $set: {
            estimateReviewRoundId: null,
            designPlanVersion: 1,
            status: "open",
            openedAt: new Date("2026-08-03T10:00:00.000Z"),
            openedById: recentClient._id
          }
        }
      );
    }
    const ledger = (id: string, projectId: string, amountPaise: number, incurredAt: string) => ({
      _id: id,
      bucketId: `${projectId}:bucket`,
      projectId,
      type: "direct_spend" as const,
      expenseClass: "other" as const,
      category: "Annual expense",
      amountPaise,
      incurredAt: new Date(incurredAt),
      description: "Annual comparison expense",
      idempotencyKey: `${id}:key`,
      status: "posted" as const,
      version: 1,
      createdById: "dashboard-owner"
    });
    await FinanceLedgerEntryModel.create([
      ledger("annual-ledger-a-recent", "annual-finance-a", 500, "2026-08-27T10:00:00.000Z"),
      ledger("annual-ledger-a-older", "annual-finance-a", 1_200, "2025-10-10T10:00:00.000Z"),
      ledger("annual-ledger-a-previous", "annual-finance-a", 300, "2025-02-02T10:00:00.000Z"),
      ledger("annual-ledger-b-older", "annual-finance-b", 7_000, "2026-01-05T10:00:00.000Z"),
      ledger("annual-ledger-b-previous", "annual-finance-b", 900, "2024-12-12T10:00:00.000Z"),
      ledger("annual-ledger-b-outside", "annual-finance-b", 50, "2024-06-01T10:00:00.000Z")
    ]);

    const completedTask = (id: string, projectId: string, completedAt: string) => ({
      ...executionTask(id, projectId, null),
      kind: "site_execution" as const,
      assigneeRole: "site_manager" as const,
      sourceSectionId: null,
      sourceLineItemKey: null,
      status: "completed" as const,
      progress: 100,
      completedAt: new Date(completedAt)
    });
    await ProjectWorkflowTaskModel.create([
      completedTask("annual-task-recent", "annual-finance-a", "2026-08-28T10:00:00.000Z"),
      completedTask("annual-task-older", "annual-finance-b", "2025-11-11T10:00:00.000Z"),
      completedTask("annual-task-previous", "annual-finance-a", "2025-03-03T10:00:00.000Z")
    ]);

    const yearStartedAt = performance.now();
    const year = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2025-08-31T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2024-08-31T00:00:00.000Z",
      previousEndAt: "2025-08-30T12:00:00.000Z",
      periodDays: 365
    });
    const yearMs = performance.now() - yearStartedAt;
    const quarterStartedAt = performance.now();
    const quarter = await mongoSuperAdminDashboardOverview({
      observedAt: OBSERVED_AT,
      startAt: "2026-06-02T00:00:00.000Z",
      endAt: OBSERVED_AT,
      previousStartAt: "2026-03-04T00:00:00.000Z",
      previousEndAt: "2026-06-01T12:00:00.000Z",
      periodDays: 90
    });
    const quarterMs = performance.now() - quarterStartedAt;
    console.info(
      `[dashboard-timing] mongo overview periodDays=365: ${yearMs.toFixed(1)}ms; periodDays=90: ${quarterMs.toFixed(1)}ms`
    );

    expect(year.comparison.window).toMatchObject({
      current: { days: 365, startAt: "2025-08-31T00:00:00.000Z" },
      previous: { days: 365, startAt: "2024-08-31T00:00:00.000Z", endAt: "2025-08-30T12:00:00.000Z" }
    });
    expect(year.comparison.metrics).toMatchObject({
      projects_created: { current: 5, previous: 1 },
      clients_created: { current: 2, previous: 1 },
      projects_completed: { current: 1, previous: 1 },
      execution_tasks_completed: { current: 2, previous: 1 },
      recorded_expenses_paise: {
        current: 8_700,
        previous: 1_200,
        currentStatus: "available",
        previousStatus: "available",
        delta: 7_500
      }
    });
    expect(year.comparison.currentBuckets).toHaveLength(365);
    expect(year.comparison.previousBuckets).toHaveLength(365);
    expect(year.comparison.currentBuckets[0]?.date).toBe("2025-08-31");
    expect(year.comparison.currentBuckets.at(-1)?.date).toBe("2026-08-30");
    expect(year.comparison.previousBuckets[0]?.date).toBe("2024-08-31");
    expect(year.comparison.previousBuckets.at(-1)?.date).toBe("2025-08-30");
    const bucketTotal = (buckets: typeof year.comparison.currentBuckets) =>
      buckets.reduce((total, bucket) => total + (bucket.recordedExpensesPaise ?? 0), 0);
    expect(bucketTotal(year.comparison.currentBuckets)).toBe(8_700);
    expect(bucketTotal(year.comparison.previousBuckets)).toBe(1_200);
    expect(year.comparison.currentBuckets.find((bucket) => bucket.date === "2025-10-10")?.recordedExpensesPaise)
      .toBe(1_200);
    expect(year.comparison.currentBuckets.find((bucket) => bucket.date === "2026-01-05")?.recordedExpensesPaise)
      .toBe(7_000);

    // The 90-day window must exclude the older records that the 365-day window includes.
    expect(quarter.comparison.metrics).toMatchObject({
      projects_created: { current: 3, previous: 0 },
      clients_created: { current: 1, previous: 0 },
      projects_completed: { current: 0, previous: 1 },
      execution_tasks_completed: { current: 1, previous: 0 },
      recorded_expenses_paise: { current: 500, previous: 0 }
    });
    expect(quarter.comparison.currentBuckets).toHaveLength(90);
  });
});
