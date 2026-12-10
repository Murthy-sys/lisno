import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import type { CustomCostApprovalReference } from "../contracts/estimate-custom-costing.js";
import { isCustomCostLine } from "../domain/estimate-custom-costing.js";
import { effectiveFinanceBaselineExpression, financeRoundOffMatchesExpression, financeTotalsReconcileExpression } from "../domain/project-finance-rounding-expression.js";
import { readProjectNumbers } from "./project-number-read.service.js";
import { estimateDimensionSnapshotFields, estimateDimensionSnapshotValid, type EstimateDimensionMetadata } from "../domain/estimate-dimension-snapshot.js";
import { isCollaborativeEstimate, type EstimationPreparationSource } from "../domain/estimation-lifecycle.js";
import { isKnowledgeModeTier, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { resolveEstimationPreparationSource } from "./estimate-collaboration.service.js";
import { resolveCurrentQuotationApproval, type CurrentQuotationApproval } from "./quotation-approval-state.service.js";
import { projectWorkOrderIssueReadiness, assertProjectWorkOrderIssueEligible } from "./project-work-order-eligibility.service.js";
import { fenceCollaborativeEstimate } from "./estimate-collaboration-policy.service.js";
import { createHash, randomUUID } from "node:crypto";

import mongoose, { type ClientSession } from "mongoose";

import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import { readApprovedEstimateSelection, type ApprovedEstimateSelection } from "../domain/procurement-basket-mode-groups.js";
import {
  projectWorkflowSectionLabel
} from "../domain/project-workflow.js";
import {
  MAX_FINANCE_AMOUNT_PAISE,
  assertFinanceAmount,
  projectFinanceBaseline,
  rupeesToPaise,
  safeAddFinanceAmounts
} from "../domain/project-finance.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import {
  FINANCE_DOCUMENT_MIME_TYPES,
  FinanceEntryDocumentModel
} from "../models/FinanceEntryDocument.js";
import { FinanceLedgerEntryModel } from "../models/FinanceLedgerEntry.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectFinanceBucketModel } from "../models/ProjectFinanceBucket.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import {
  ProcurementBasketAwardModel,
  ProcurementBasketAwardRevisionModel
} from "../models/ProcurementBasketTender.js";
import { ProcurementReceiptCleanupJobModel } from "../models/ProcurementReceiptCleanupJob.js";
import { ProcurementReceiptReconciliationJobModel } from "../models/ProcurementReceiptReconciliationJob.js";
import { UserModel } from "../models/User.js";
import type { FileStorage } from "../storage/storage.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import {
  financeEntryDto,
  effectiveProjectFinanceBucket,
  financeApprovalLineage,
  financeDesignApproval,
  openProjectFinanceBucket,
  projectFinanceBucketDtoForTransaction,
  type FinanceDocumentDownload,
  type FinanceLedgerEntryDto,
  type PostFinanceEntryResult
} from "./project-finance.service.js";
import { configuredEstimateParentIsValid } from "../domain/estimate-client-review.js";
import type { DesignSignoffView } from "../contracts/design-signoff.js";
import { assertDesignSignoffForProcurement, readDesignSignoff } from "./design-signoff.service.js";

type Row = Record<string, any>;

export interface ProcurementExpenseInput {
  sourceLineItemKey: string;
  amountPaise: number;
  incurredAt: string;
  description: string;
  vendor?: string | null;
  reference?: string | null;
  purchaseOrderId?: string | null;
  paymentMilestoneId?: string | null;
  idempotencyKey: string;
}

export interface ProcurementItemDto {
  key: string;
  source?: "legacy" | "configuration";
  itemType?: "main_line" | "temporary";
  catalogueId: string;
  mainBasketId?: string;
  mainBasketName?: string;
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
  expenses: FinanceLedgerEntryDto[];
}

export interface ProcurementSectionDto {
  id: string;
  label: string;
  estimatedAmountPaise: number;
  actualSpendPaise: number;
  items: ProcurementItemDto[];
}

export interface ProcurementProjectDto {
  designSignoff?: DesignSignoffView;
  readonly projectNumber: string | null;
  preparationSource?: EstimationPreparationSource;
  issueReadiness?: Awaited<ReturnType<typeof projectWorkOrderIssueReadiness>>;
  taskId: string;
  taskVersion: number;
  taskStatus: string;
  taskProgress: number;
  openedAt: string;
  updatedAt: string;
  projectId: string;
  projectName: string;
  clientName: string | null;
  estimateId: string;
  estimateVersion: number;
  sections: ProcurementSectionDto[];
}

export interface ProcurementDashboardProjection {
  projectId: string;
  taskId: string;
  taskStatus: "open" | "in_progress" | "completed";
  taskProgress: number;
  estimateId: string;
  estimateVersion: number;
  designPlanVersion: number;
  approvedAmountPaise: number;
  postedSpendPaise: number;
  variancePaise: number;
  sourceSectionIds: string[];
  sourceLineItemKeys: string[];
}

export interface ProcurementDashboardPortfolioReport {
  eligibleProjects: number;
  trackedProjects: number;
  open: number;
  inProgress: number;
  completed: number;
  progressNumerator: number;
  progressDenominator: number;
  approvedAmountPaise: number;
  postedSpendPaise: number;
  variancePaise: number;
}

export interface ProcurementDashboardApprovalRound {
  id: string;
  projectId: string | null;
  estimateId: string;
  estimateVersion: number;
  estimateSnapshot: Row;
  decisionSource: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  status: "approved";
  decision: "approve";
  currentQuotationApproval?: CurrentQuotationApproval;
}

/**
 * Reads immutable Procurement approval facts for an already bounded dashboard
 * page. Scalar round counts stay in Mongo, while at most two candidate
 * identities per canonical Estimate leave the aggregate to detect duplicates.
 */
export async function readProcurementDashboardApprovalRounds(
  estimateIds: readonly string[]
): Promise<Map<string, readonly ProcurementDashboardApprovalRound[]>> {
  const boundedIds = [...new Set(estimateIds)].sort();
  if (boundedIds.length === 0) return new Map();
  if (boundedIds.length > 50) {
    throw new TypeError("Dashboard Procurement approval reads support at most 50 Estimates.");
  }
  return procurementSnapshotRead(async (session) => {
    const estimates = await EstimateModel.find({ _id: { $in: boundedIds } }).session(session).lean();
    if (estimates.length !== boundedIds.length) procurementLineageConflict();
    const currentApprovals = new Map<string, CurrentQuotationApproval>();
    for (const estimate of estimates) {
      const approval = await assertCurrentQuotationProcurementSource(estimate, session);
      if (approval) currentApprovals.set(String(estimate._id), approval);
    }
    const rows = await EstimateModel.aggregate<Row>([
      { $match: { _id: { $in: boundedIds } } },
      {
        $set: {
          approvedEstimateVersion: {
            $cond: [{ $in: ["$estimation.workflowVersion", [2, 3]] }, { $ifNull: ["$estimation.finalApproval.estimateVersion", "$estimation.preApproval.estimateVersion"] }, { $cond: [{ $gt: ["$version", 1] }, { $subtract: ["$version", 1] }, 1] }]
          }
        }
      },
      {
        $lookup: {
          from: EstimateClientReviewRoundModel.collection.name,
          let: { estimateId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$estimateId", "$$estimateId"] } } },
            { $count: "value" }
          ],
          as: "roundCount"
        }
      },
      {
        $lookup: {
          from: EstimateClientReviewRoundModel.collection.name,
          let: { estimateId: "$_id", approvedEstimateVersion: "$approvedEstimateVersion", workflowVersion: "$estimation.workflowVersion",
            approvedRoundId: { $ifNull: ["$estimation.finalApproval.reviewRoundId", "$estimation.preApproval.reviewRoundId"] } },
          pipeline: [
            {
              $match: {
                status: "approved",
                decision: "approve",
                $expr: {
                  $and: [
                    { $eq: ["$estimateId", "$$estimateId"] },
                    { $eq: ["$estimateVersion", "$$approvedEstimateVersion"] },
                    { $or: [{ $not: [{ $in: ["$$workflowVersion", [2, 3]] }] }, { $eq: ["$_id", "$$approvedRoundId"] }] }
                  ]
                }
              }
            },
            { $sort: { sendGeneration: -1, _id: 1 } },
            { $limit: 2 },
            {
              $project: {
                _id: 1, projectId: 1, estimateId: 1, estimateVersion: 1,
                estimateSnapshot: 1, decisionSource: 1, decidedById: 1,
                decidedAt: 1, status: 1, decision: 1
              }
            }
          ],
          as: "matchingApprovedRounds"
        }
      },
      {
        $project: {
          _id: 1,
          roundCount: { $ifNull: [{ $arrayElemAt: ["$roundCount.value", 0] }, 0] },
          matchingApprovedRounds: 1
        }
      }
    ]).session(session).exec();
    if (rows.length !== boundedIds.length) procurementLineageConflict();
    const result = new Map<string, readonly ProcurementDashboardApprovalRound[]>();
    for (const row of rows) {
      const estimateId = String(row._id);
      const roundCount = Number(row.roundCount ?? 0);
      const matching = (row.matchingApprovedRounds ?? []) as Row[];
      if (!Number.isSafeInteger(roundCount) || roundCount < 0) procurementLineageConflict();
      if (roundCount === 0) {
        result.set(estimateId, []);
        continue;
      }
      if (matching.length !== 1) procurementLineageConflict();
      const round = matching[0]!;
      result.set(estimateId, [{
        id: requiredStoredText(round._id),
        projectId: nullableText(round.projectId),
        estimateId: requiredStoredText(round.estimateId),
        estimateVersion: Number(round.estimateVersion),
        estimateSnapshot: round.estimateSnapshot,
        decisionSource: nullableText(round.decisionSource),
        decidedById: nullableText(round.decidedById),
        decidedAt: round.decidedAt instanceof Date ? round.decidedAt : null,
        status: "approved",
        decision: "approve",
        ...(currentApprovals.get(estimateId) ? { currentQuotationApproval: currentApprovals.get(estimateId)! } : {})
      }]);
    }
    return result;
  });
}

/** Canonical scalar Procurement portfolio projection; no detail arrays leave Mongo. */
export async function readProcurementDashboardPortfolioReport(): Promise<ProcurementDashboardPortfolioReport> {
  return procurementSnapshotRead(async (session) => {
    const quotationEstimates = await EstimateModel.find({
      ...procurementEstimateEligibilityFilter(),
      "estimation.workflowVersion": 3
    }).session(session).lean();
    for (const estimate of quotationEstimates) await assertCurrentQuotationProcurementSource(estimate, session);
    const [result] = await EstimateModel.aggregate<Row>([
      { $match: { ...procurementEstimateEligibilityFilter(), projectId: { $type: "string", $ne: "" } } },
      {
        $setWindowFields: {
          partitionBy: "$projectId",
          output: { approvedDesignEstimateCount: { $count: {} } }
        }
      },
      { $lookup: { from: ProjectModel.collection.name, localField: "projectId", foreignField: "_id", as: "project" } },
      { $lookup: { from: LeadModel.collection.name, localField: "leadId", foreignField: "_id", as: "lead" } },
      {
        $lookup: {
          from: EstimateClientReviewRoundModel.collection.name,
          let: { estimateId: "$_id" },
          pipeline: [
            { $match: { status: "approved", decision: "approve", $expr: { $eq: ["$estimateId", "$$estimateId"] } } },
            { $project: { _id: 1, projectId: 1, estimateVersion: 1, estimateSnapshot: 1, decisionSource: 1, decidedById: 1, decidedAt: 1 } }
          ],
          as: "approvedRounds"
        }
      },
      {
        $set: {
          approvedVersion: { $cond: [{ $in: ["$estimation.workflowVersion", [2, 3]] }, { $ifNull: ["$estimation.finalApproval.estimateVersion", "$estimation.preApproval.estimateVersion"] }, { $cond: [{ $gt: ["$version", 1] }, { $subtract: ["$version", 1] }, 1] } ] },
          legacyApprovals: {
            $filter: {
              input: { $ifNull: ["$reviews", []] },
              as: "review",
              cond: {
                $and: [
                  { $eq: ["$$review.action", "client_approved"] },
                  { $eq: [{ $type: "$$review.actorId" }, "string"] },
                  { $eq: [{ $type: "$$review.occurredAt" }, "date"] }
                ]
              }
            }
          }
        }
      },
      {
        $set: {
          matchingRounds: {
            $filter: {
              input: "$approvedRounds",
              as: "round",
              cond: { $and: [{ $eq: ["$$round.estimateVersion", "$approvedVersion"] },
                { $or: [{ $not: [{ $in: ["$estimation.workflowVersion", [2, 3]] }] }, { $eq: ["$$round._id",
                  { $ifNull: ["$estimation.finalApproval.reviewRoundId", "$estimation.preApproval.reviewRoundId"] }] }] }] }
            }
          }
        }
      },
      {
        $set: {
          approvalValid: {
            $and: [
              { $eq: [{ $size: "$project" }, 1] },
              { $eq: [{ $size: "$lead" }, 1] },
              { $eq: [{ $arrayElemAt: ["$lead.projectId", 0] }, "$projectId"] },
              { $eq: ["$approvedDesignEstimateCount", 1] },
              {
                $cond: [
                  { $gt: [{ $size: "$approvedRounds" }, 0] },
                  {
                    $and: [
                      { $eq: [{ $size: "$matchingRounds" }, 1] },
                      { $in: [{ $arrayElemAt: ["$matchingRounds.decisionSource", 0] }, ["client_portal", "admin_proof"]] },
                      { $eq: [{ $type: { $arrayElemAt: ["$matchingRounds.decidedById", 0] } }, "string"] },
                      { $eq: [{ $type: { $arrayElemAt: ["$matchingRounds.decidedAt", 0] } }, "date"] },
                      {
                        $or: [
                          { $eq: [{ $ifNull: [{ $arrayElemAt: ["$matchingRounds.projectId", 0] }, null] }, null] },
                          { $eq: [{ $arrayElemAt: ["$matchingRounds.projectId", 0] }, "$projectId"] }
                        ]
                      }
                    ]
                  },
                  { $eq: [{ $size: "$legacyApprovals" }, 1] }
                ]
              },
              { $or: [{ $in: ["$estimation.workflowVersion", [2, 3]] }, { $and: [
                { $gt: ["$designPlanVersion", 0] },
                { $eq: [{ $type: "$designPlanApprovedAt" }, "date"] },
                { $eq: [{ $type: "$designPlanApprovedById" }, "string"] },
                { $in: ["$designPlanApprovalSource", ["client_portal", "admin_proof"]] }
              ] }] }
            ]
          },
          approvalSnapshot: {
            $cond: [
              { $gt: [{ $size: "$approvedRounds" }, 0] },
              { $arrayElemAt: ["$matchingRounds.estimateSnapshot", 0] },
              { subtotal: "$subtotal", gst: "$gst", total: "$total", subtotalPaise: "$subtotalPaise",
                gstPaise: "$gstPaise", totalPaise: "$totalPaise", roundOffPaise: "$roundOffPaise", lineItems: "$lineItems" }
            ]
          },
          approvalRoundId: {
            $cond: [
              { $gt: [{ $size: "$approvedRounds" }, 0] },
              { $arrayElemAt: ["$matchingRounds._id", 0] },
              null
            ]
          }
        }
      },
      {
        $set: {
          approvedSubtotalPaise: { $ifNull: ["$approvalSnapshot.subtotalPaise", { $multiply: ["$approvalSnapshot.subtotal", 100] }] },
          approvedGstPaise: { $ifNull: ["$approvalSnapshot.gstPaise", { $multiply: ["$approvalSnapshot.gst", 100] }] },
          approvedContractTotalPaise: { $ifNull: ["$approvalSnapshot.totalPaise", { $multiply: ["$approvalSnapshot.total", 100] }] },
          includedLines: {
            $filter: { input: { $ifNull: ["$approvalSnapshot.lineItems", []] }, as: "line", cond: { $eq: ["$$line.included", true] } }
          }
        }
      },
      {
        $set: {
          moneyValid: {
            $and: [
              { $isNumber: "$approvedSubtotalPaise" }, { $isNumber: "$approvedGstPaise" }, { $isNumber: "$approvedContractTotalPaise" },
              { $gte: ["$approvedSubtotalPaise", 0] }, { $gte: ["$approvedGstPaise", 0] },
              { $eq: ["$approvedSubtotalPaise", { $trunc: "$approvedSubtotalPaise" }] },
              { $eq: ["$approvedGstPaise", { $trunc: "$approvedGstPaise" }] },
              financeTotalsReconcileExpression("$approvedSubtotalPaise", "$approvedGstPaise", "$approvedContractTotalPaise", "$approvalSnapshot.roundOffPaise")
            ]
          }
        }
      },
      {
        $facet: {
          invalid: [{ $match: { $expr: { $not: [{ $and: ["$approvalValid", "$moneyValid"] }] } } }, { $count: "value" }],
          valid: [
            { $match: { approvalValid: true, moneyValid: true } },
            { $unwind: { path: "$includedLines", includeArrayIndex: "lineIndex", preserveNullAndEmptyArrays: true } },
            {
              $set: {
                sourceLineItemKey: {
                  $cond: [
                    { $and: [{ $eq: [{ $type: "$includedLines.id" }, "string"] }, { $ne: [{ $trim: { input: "$includedLines.id" } }, ""] }] },
                    { $trim: { input: "$includedLines.id" } },
                    { $concat: ["legacy-estimate-line:", "$_id", ":", { $toString: "$approvedVersion" }, ":", { $toString: "$lineIndex" }] }
                  ]
                },
                sourceSectionId: { $cond: [
                  { $eq: ["$includedLines.source", "configuration"] },
                  "$includedLines.mainBasketId",
                  { $substrCP: [{ $toUpper: { $ifNull: ["$includedLines.catalogueId", ""] } }, 0, 2] }
                ] },
                lineAmountPaise: { $cond: [
                  { $ne: ["$includedLines", null] },
                  { $cond: [{ $eq: ["$includedLines.source", "configuration"] }, "$includedLines.amountPaise", { $multiply: ["$includedLines.amount", 100] }] },
                  0
                ] }
              }
            },
            {
              $lookup: {
                from: ProjectWorkflowTaskModel.collection.name,
                let: { projectId: "$projectId", estimateId: "$_id", designPlanVersion: "$designPlanVersion" },
                pipeline: [
                  { $match: { kind: "procurement", $expr: { $eq: ["$projectId", "$$projectId"] } } },
                  { $project: { _id: 1, estimateId: 1, designPlanVersion: 1, assigneeRole: 1, status: 1, progress: 1 } },
                  { $limit: 2 }
                ],
                as: "tasks"
              }
            },
            { $lookup: { from: ProjectFinanceBucketModel.collection.name, localField: "projectId", foreignField: "projectId", as: "buckets" } },
            { $set: { bucket: { $arrayElemAt: ["$buckets", 0] } } },
            { $set: { bucket: effectiveFinanceBaselineExpression("$bucket", "$bucket.effectiveBaseline") } },
            {
              $set: {
                bucketValid: {
                  $or: [
                    { $eq: [{ $size: "$buckets" }, 0] },
                    {
                      $and: [
                        { $eq: [{ $size: "$buckets" }, 1] },
                        { $eq: ["$bucket.estimateId", "$_id"] }, { $eq: ["$bucket.estimateVersion", "$approvedVersion"] },
                        { $eq: [{ $ifNull: ["$bucket.estimateReviewRoundId", null] }, "$approvalRoundId"] },
                        { $eq: ["$bucket.designPlanVersion", { $cond: [{ $in: ["$estimation.workflowVersion", [2, 3]] },
                          { $cond: [{ $eq: ["$bucket.status", "pending_design"] }, 0, { $ifNull: ["$estimation.designApproval.designPlanVersion", { $ifNull: ["$estimation.finalApproval.designPlanVersion", 0] }] }] }, "$designPlanVersion"] }] },
                        { $eq: ["$bucket.approvedSubtotalPaise", "$approvedSubtotalPaise"] },
                        { $eq: ["$bucket.approvedGstPaise", "$approvedGstPaise"] },
                        { $eq: ["$bucket.approvedContractTotalPaise", "$approvedContractTotalPaise"] },
                        financeRoundOffMatchesExpression("$bucket.approvedRoundOffPaise", "$approvalSnapshot.roundOffPaise")
                      ]
                    }
                  ]
                }
              }
            },
            {
              $group: {
                _id: "$projectId",
                invalid: { $max: { $cond: [{ $and: ["$bucketValid", { $lte: [{ $size: "$tasks" }, 1] }, { $isNumber: "$lineAmountPaise" }, { $gte: ["$lineAmountPaise", 0] }, { $lte: ["$lineAmountPaise", MAX_FINANCE_AMOUNT_PAISE] }, { $eq: ["$lineAmountPaise", { $trunc: "$lineAmountPaise" }] }] }, 0, 1] } },
                tasks: { $first: "$tasks" },
                hasPersistedTask: { $first: { $eq: [{ $size: "$tasks" }, 1] } },
                taskStatus: { $first: { $ifNull: [{ $arrayElemAt: ["$tasks.status", 0] }, "open"] } },
                taskProgress: { $first: { $ifNull: [{ $arrayElemAt: ["$tasks.progress", 0] }, 0] } },
                estimateId: { $first: "$_id" },
                estimationWorkflowVersion: { $first: "$estimation.workflowVersion" },
                designPlanVersion: { $first: "$designPlanVersion" },
                bucket: { $first: "$bucket" },
                approvedLineages: { $push: { sectionId: "$sourceSectionId", lineItemKey: "$sourceLineItemKey" } },
                approvedAmountPaise: { $sum: "$lineAmountPaise" },
              }
            },
            {
              $lookup: {
                from: FinanceLedgerEntryModel.collection.name,
                let: { projectId: "$_id", bucketId: "$bucket._id", approvedLineages: "$approvedLineages" },
                pipeline: [
                  {
                    $match: {
                      status: "posted",
                      type: "direct_spend",
                      expenseClass: "procurement",
                      $expr: { $eq: ["$projectId", "$$projectId"] }
                    }
                  },
                  {
                    $set: {
                      lineageValid: {
                        $and: [
                          { $eq: ["$bucketId", "$$bucketId"] },
                          { $isNumber: "$amountPaise" },
                          { $gt: ["$amountPaise", 0] },
                          { $lte: ["$amountPaise", MAX_FINANCE_AMOUNT_PAISE] },
                          { $eq: ["$amountPaise", { $trunc: "$amountPaise" }] },
                          {
                            $anyElementTrue: {
                              $map: {
                                input: "$$approvedLineages",
                                as: "lineage",
                                in: {
                                  $and: [
                                    { $eq: ["$sourceSectionId", "$$lineage.sectionId"] },
                                    { $eq: ["$sourceLineItemKey", "$$lineage.lineItemKey"] }
                                  ]
                                }
                              }
                            }
                          }
                        ]
                      }
                    }
                  },
                  {
                    $group: {
                      _id: null,
                      invalidCount: { $sum: { $cond: ["$lineageValid", 0, 1] } },
                      postedSpendPaise: { $sum: { $cond: ["$lineageValid", "$amountPaise", 0] } }
                    }
                  }
                ],
                as: "ledger"
              }
            },
            {
              $set: {
                invalid: {
                  $max: [
                    "$invalid",
                    {
                      $cond: [
                        {
                          $and: [
                            "$hasPersistedTask",
                            {
                              $or: [
                                { $ne: [{ $arrayElemAt: ["$tasks.estimateId", 0] }, "$estimateId"] },
                                { $and: [{ $not: [{ $in: ["$estimationWorkflowVersion", [2, 3]] }] }, { $ne: [{ $arrayElemAt: ["$tasks.designPlanVersion", 0] }, "$designPlanVersion"] }] },
                                { $ne: [{ $arrayElemAt: ["$tasks.assigneeRole", 0] }, "procurement"] },
                                { $not: [{ $in: ["$taskStatus", ["open", "in_progress", "completed"]] }] },
                                { $not: [{ $isNumber: "$taskProgress" }] },
                                { $lt: ["$taskProgress", 0] },
                                { $gt: ["$taskProgress", 100] },
                                { $ne: ["$taskProgress", { $trunc: "$taskProgress" }] }
                              ]
                            }
                          ]
                        },
                        1,
                        0
                      ]
                    },
                    { $cond: [{ $gt: [{ $ifNull: [{ $arrayElemAt: ["$ledger.invalidCount", 0] }, 0] }, 0] }, 1, 0] }
                  ]
                },
                postedSpendPaise: { $ifNull: [{ $arrayElemAt: ["$ledger.postedSpendPaise", 0] }, 0] }
              }
            },
            {
              $group: {
                _id: null,
                invalidProjectCount: { $sum: "$invalid" },
                eligibleProjects: { $sum: 1 },
                trackedProjects: { $sum: { $cond: ["$hasPersistedTask", 1, 0] } },
                open: { $sum: { $cond: [{ $and: ["$hasPersistedTask", { $eq: ["$taskStatus", "open"] }] }, 1, 0] } },
                inProgress: { $sum: { $cond: [{ $and: ["$hasPersistedTask", { $eq: ["$taskStatus", "in_progress"] }] }, 1, 0] } },
                completed: { $sum: { $cond: [{ $and: ["$hasPersistedTask", { $eq: ["$taskStatus", "completed"] }] }, 1, 0] } },
                progressNumerator: { $sum: { $cond: ["$hasPersistedTask", "$taskProgress", 0] } },
                progressDenominator: { $sum: { $cond: ["$hasPersistedTask", 100, 0] } },
                approvedAmountPaise: { $sum: "$approvedAmountPaise" }, postedSpendPaise: { $sum: "$postedSpendPaise" }
              }
            }
          ]
        }
      }
    ]).session(session).exec();
    const invalidCount = Number(result?.invalid?.[0]?.value ?? 0) +
      Number(result?.valid?.[0]?.invalidProjectCount ?? 0);
    if (invalidCount > 0) procurementLineageConflict();
    const row = result?.valid?.[0] ?? {};
    const approvedAmountPaise = Number(row.approvedAmountPaise ?? 0);
    const postedSpendPaise = Number(row.postedSpendPaise ?? 0);
    return {
      eligibleProjects: Number(row.eligibleProjects ?? 0),
      trackedProjects: Number(row.trackedProjects ?? 0),
      open: Number(row.open ?? 0), inProgress: Number(row.inProgress ?? 0), completed: Number(row.completed ?? 0),
      progressNumerator: Number(row.progressNumerator ?? 0),
      progressDenominator: Number(row.progressDenominator ?? 0),
      approvedAmountPaise, postedSpendPaise,
      variancePaise: approvedAmountPaise - postedSpendPaise
    };
  });
}

/**
 * Pure canonical Procurement read projection used by dashboards after their
 * bounded batch reads. It shares immutable Estimate/Design approval lineage,
 * stable line identities, bucket validation, and posted-ledger classification
 * with the Procurement service and fails closed on any mismatch.
 */
export function procurementDashboardProjection(input: {
  project: Row;
  estimate: Row;
  approvedRounds: readonly Row[];
  task: Row | null;
  bucket: Row | null;
  entries: readonly Row[];
}): ProcurementDashboardProjection {
  const projectId = requiredStoredText(input.project._id);
  if (
    !procurementEstimateEligible(input.estimate) ||
    requiredStoredText(input.estimate.projectId) !== projectId
  ) procurementLineageConflict();
  const snapshot = approvedProcurementSnapshotFromRows(
    input.estimate,
    input.approvedRounds
  );
  if (
    input.task && (
      input.task.kind !== "procurement" ||
      input.task.assigneeRole !== "procurement" ||
      String(input.task.projectId) !== projectId ||
      String(input.task.estimateId) !== snapshot.estimateId ||
      (!isCollaborativeEstimate(input.estimate) && Number(input.task.designPlanVersion) !== snapshot.designPlanVersion)
    )
  ) procurementLineageConflict();
  const task = input.task ?? syntheticProcurementTask(input.estimate, projectId);
  if (!["open", "in_progress", "completed"].includes(String(task.status))) {
    procurementLineageConflict();
  }
  const taskId = requiredStoredText(task._id);
  const taskProgress = Number(task.progress);
  if (
    !Number.isSafeInteger(taskProgress) ||
    taskProgress < 0 ||
    taskProgress > 100
  ) procurementLineageConflict();
  if (input.bucket) requireMatchingBucketLineage(input.bucket, procurementReadBaselineSnapshot(input.bucket, snapshot));
  const approvedLineByKey = new Map(snapshot.lineItems.map((line) => [line.key, line]));
  let approvedAmountPaise = 0;
  for (const line of snapshot.lineItems) {
    approvedAmountPaise = safeAddFinanceAmounts(
      approvedAmountPaise,
      line.amountPaise,
      "Dashboard Procurement approved amount"
    );
  }
  let postedSpendPaise = 0;
  for (const entry of input.entries) {
    if (
      !input.bucket ||
      entry.status !== "posted" ||
      entry.type !== "direct_spend" ||
      entry.expenseClass !== "procurement" ||
      String(entry.projectId) !== projectId ||
      String(entry.bucketId) !== String(input.bucket._id)
    ) procurementLineageConflict();
    const key = nullableText(entry.sourceLineItemKey);
    const line = key ? approvedLineByKey.get(key) : undefined;
    if (!line || nullableText(entry.sourceSectionId) !== line.sectionId) {
      procurementLineageConflict();
    }
    postedSpendPaise = safeAddFinanceAmounts(
      postedSpendPaise,
      Number(entry.amountPaise),
      "Dashboard Procurement posted spending"
    );
  }
  const variancePaise = approvedAmountPaise - postedSpendPaise;
  if (!Number.isSafeInteger(variancePaise)) procurementLineageConflict();
  return {
    projectId,
    taskId,
    taskStatus: task.status as ProcurementDashboardProjection["taskStatus"],
    taskProgress,
    estimateId: snapshot.estimateId,
    estimateVersion: snapshot.estimateVersion,
    designPlanVersion: snapshot.designPlanVersion,
    approvedAmountPaise,
    postedSpendPaise,
    variancePaise,
    sourceSectionIds: [...new Set(snapshot.lineItems.map((line) => line.sectionId))].sort(),
    sourceLineItemKeys: snapshot.lineItems.map((line) => line.key).sort()
  };
}

export interface ProcurementService {
  preflightProject(actor: PublicUser, projectId: string): Promise<void>;
  listProjects(actor: PublicUser): Promise<ProcurementProjectDto[]>;
  postExpense(
    actor: PublicUser,
    projectId: string,
    input: ProcurementExpenseInput,
    receipt: ValidatedUpload
  ): Promise<PostFinanceEntryResult>;
  readEntryDocument(
    actor: PublicUser,
    projectId: string,
    entryId: string
  ): Promise<FinanceDocumentDownload>;
}

export interface ApprovedProcurementSnapshot {
  preparationSource?: EstimationPreparationSource;
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string | null;
  designPlanVersion: number;
  designPlanApprovedAt: Date | null;
  designPlanApprovedById: string | null;
  subtotalRupees: number;
  gstRupees: number;
  totalRupees: number;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  roundOffPaise?: number;
  lineItems: ApprovedProcurementLine[];
  allLineItems: ApprovedProcurementSourceLine[];
  mainBasketClassifications: Record<string, "standard" | "special">;
}

export interface ApprovedProcurementSourceLine extends ApprovedEstimateSelection, EstimateDimensionMetadata {
  modeTier?: KnowledgeModeTier;
  selectedInHouseComponentIds?: string[];
  customizationType?: "custom";
  /** Immutable estimate approval evidence used only by the Procurement calculation. */
  customCostApproval?: CustomCostApprovalReference;
  key: string;
  sectionId: string;
  sectionLabel: string;
  source?: "legacy" | "configuration";
  itemType?: "main_line" | "temporary";
  catalogueId: string;
  roomId?: string;
  mainBasketId?: string;
  mainBasketName?: string;
  subBasketId?: string | null;
  mainLineId?: string;
  mainLineName?: string;
  subBasketName?: string | null;
  revisionId?: string;
  sourceItemStatus?: "draft" | "active" | "inactive";
  sourceRevisionStatus?: "draft" | "active" | "superseded";
  sourceItemVersion?: number;
  sourceRevisionVersion?: number;
  uomId?: string;
  uomCode?: string;
  uomDecimalScale?: number;
  roomName: string;
  specification: string;
  unit: string;
  quantity: number;
  included: boolean;
  amountPaise: number | null;
}

export interface ApprovedProcurementLine extends ApprovedProcurementSourceLine {
  included: true;
  amountPaise: number;
}

interface ResolvedProcurementProject {
  task: Row;
  project: Row;
  snapshot: ApprovedProcurementSnapshot;
}

interface NormalizedProcurementExpense {
  sourceLineItemKey: string;
  amountPaise: number;
  incurredAt: Date;
  description: string;
  vendor: string | null;
  reference: string | null;
  purchaseOrderId: string | null;
  paymentMilestoneId: string | null;
  idempotencyKey: string;
}

interface StoredReceiptIdentity {
  reference: string;
  originalFilename: string;
  mimeType: (typeof FINANCE_DOCUMENT_MIME_TYPES)[number];
  sizeBytes: number;
  sha256: string;
}

interface ReceiptReconciliationIdentity {
  projectId: string;
  idempotencyKey: string;
  contentSha256: string;
  sizeBytes: number;
  storageReference: string;
  leaseToken: string;
}

const allowedReceiptMimeTypes = new Set<string>(FINANCE_DOCUMENT_MIME_TYPES);
const receiptMaintenanceLeaseMs = 5 * 60 * 1_000;
const receiptMaintenanceBaseBackoffMs = 60 * 1_000;
const receiptMaintenanceMaximumBackoffMs = 24 * 60 * 60 * 1_000;
const receiptMaintenanceMaximumAttempts = 6;
const receiptMaintenanceDefaultLimit = 25;
const receiptMaintenanceMaximumLimit = 100;

export interface ProcurementReceiptMaintenanceResult {
  claimed: number;
  completed: number;
  retried: number;
  deadLettered: number;
}

export function createProcurementService(input: {
  storage: FileStorage;
  audit: AuditService;
  now?: () => Date;
  beforeTransactionStart?: () => Promise<void> | void;
  afterTransactionCommit?: () => Promise<void> | void;
  beforeCommitProbe?: () => Promise<void> | void;
}): ProcurementService {
  const now = input.now ?? (() => new Date());

  return {
    async preflightProject(actor, projectId) {
      await procurementSnapshotRead(async (session) => {
        await requireProcurementActor(actor, session);
        await resolveProcurementProject(projectId, session);
        return null;
      });
    },

    async listProjects(actor) {
      return procurementSnapshotRead(async (session) => {
        await requireProcurementActor(actor, session);
        const estimates = await EstimateModel.find({
          ...procurementEstimateEligibilityFilter(),
          projectId: { $nin: [null, ""] }
        })
          .sort({ designPlanApprovedAt: -1, _id: 1 })
          .session(session)
          .lean();
        const duplicateProjectId = firstDuplicate(
          estimates.map((estimate) => String(estimate.projectId))
        );
        if (duplicateProjectId) procurementLineageConflict();
        const tasks = estimates.length === 0
          ? []
          : await ProjectWorkflowTaskModel.find({
              estimateId: { $in: estimates.map((estimate) => String(estimate._id)) },
              kind: "procurement",
              assigneeRole: "procurement"
            }).session(session).lean();
        if (firstDuplicate(tasks.map((task) => String(task.estimateId)))) {
          procurementLineageConflict();
        }
        const taskByEstimateId = new Map(
          tasks.map((task) => [String(task.estimateId), task])
        );

        const resolvedProjects: ResolvedProcurementProject[] = [];
        for (const estimate of estimates) {
          // The stored status preserves initial approval while a V3 quotation is revised.
          // Awaiting reapproval excludes that project, without blocking other approved projects.
          // Source integrity errors still reach the strict resolver below.
          if (estimate.estimation?.workflowVersion === 3 &&
              (await resolveCurrentQuotationApproval(estimate, session)).requiresClientReapproval) continue;
          const resolved = await resolveProcurementProjectFromEstimate(
            estimate,
            taskByEstimateId.get(String(estimate._id)) ?? null,
            session
          );
          resolvedProjects.push(resolved);
        }
        const numbers = await readProjectNumbers(resolvedProjects.map(({ project }) => String(project._id)), session);
        const projects: ProcurementProjectDto[] = [];
        for (const resolved of resolvedProjects) {
          projects.push(await procurementProjectDto(resolved, session, numbers.get(String(resolved.project._id)) ?? null));
        }
        return projects;
      });
    },

    async postExpense(actor, projectId, rawInput, receipt) {
      const normalized = normalizeExpenseInput(rawInput);
      validateReceipt(receipt);
      const replay = await procurementSnapshotRead(async (session): Promise<PostFinanceEntryResult | null> => {
        await requireProcurementActor(actor, session);
        const resolved = await resolveProcurementProject(
          projectId,
          session
        );
        const line = requireSnapshotLine(resolved.snapshot, normalized.sourceLineItemKey);
        const existing = await FinanceLedgerEntryModel.findOne({ projectId, idempotencyKey: normalized.idempotencyKey }).session(session).lean();
        if (existing) {
          const document = await FinanceEntryDocumentModel.findOne({ entryId: String(existing._id), projectId })
            .select("+sha256 +storageReference").session(session).lean();
          requireMatchingProcurementReplay(existing, document, line, normalized, {
            sha256: sha256(receipt.data), mimeType: receipt.mimeType as StoredReceiptIdentity["mimeType"], sizeBytes: receipt.sizeBytes
          });
          const bucket = await requireOpenMatchingBucket(resolved, session);
          return { entry: financeEntryDto(existing, document, procurementLineLabel(line)),
            bucket: await projectFinanceBucketDtoForTransaction(projectId, bucket, now(), session), replayed: true };
        }
        const signoff = await readDesignSignoff(projectId, session);
        if (!signoff.procurementAllowed) throw new ApiError(409, signoff.blockers[0]?.code ?? "DESIGN_SIGNOFF_REQUIRED",
          signoff.blockers.map(blocker => blocker.message).join(" ") || "Awaiting designer signoff.");
        return null;
      });
      if (replay) return replay;
      await Promise.all([
        runProcurementReceiptCleanupJobs({
          storage: input.storage,
          now: now(),
          limit: 2
        }),
        runProcurementReceiptReconciliationJobs({
          storage: input.storage,
          now: now(),
          limit: 2
        })
      ]);

      const saved = await input.storage.save({
        data: receipt.data,
        extension: receipt.extension
      });
      const storedReceipt: StoredReceiptIdentity = {
        reference: saved.reference,
        originalFilename: receipt.originalFilename,
        mimeType: receipt.mimeType as StoredReceiptIdentity["mimeType"],
        sizeBytes: receipt.sizeBytes,
        sha256: sha256(receipt.data)
      };
      const reconciliationIdentity = receiptReconciliationIdentity(
        projectId,
        normalized.idempotencyKey,
        storedReceipt
      );
      try {
        await persistReceiptReconciliationJob(reconciliationIdentity, now());
      } catch (error) {
        await cleanupStoredReceipt(input.storage, storedReceipt.reference, now());
        throw error;
      }
      let retainSavedFile = true;
      let reconciliationResolution: "committed" | "aborted" | null = null;
      try {
        try {
          await input.beforeTransactionStart?.();
          const result = await postProcurementExpenseInTransaction(
            actor,
            projectId,
            normalized,
            storedReceipt,
            reconciliationIdentity,
            input.audit,
            now
          );
          await input.afterTransactionCommit?.();
          retainSavedFile = !result.replayed;
          reconciliationResolution = result.replayed ? "aborted" : "committed";
          return result;
        } catch (error) {
          const probe = await probeCommittedExpense(
            actor,
            projectId,
            normalized,
            storedReceipt,
            now,
            input.beforeCommitProbe
          );
          if (probe.status === "committed") {
            retainSavedFile = probe.storageReference === storedReceipt.reference;
            reconciliationResolution = retainSavedFile ? "committed" : "aborted";
            return probe.result;
          }
          if (probe.status === "not_found") {
            retainSavedFile = false;
            reconciliationResolution = "aborted";
          }
          throw error;
        }
      } finally {
        let cleanupStatus: "deleted" | "scheduled" | null = null;
        if (!retainSavedFile) {
          cleanupStatus = await cleanupStoredReceipt(
            input.storage,
            storedReceipt.reference,
            now()
          );
        }
        if (reconciliationResolution) {
          await closeReceiptReconciliationJob(
            reconciliationIdentity,
            reconciliationResolution,
            cleanupStatus,
            now()
          ).catch(() => undefined);
        }
      }
    },

    async readEntryDocument(actor, projectId, entryId) {
      const document = await procurementSnapshotRead(async (session) => {
        await requireProcurementActor(actor, session);
        const resolved = await resolveProcurementProject(
          projectId,
          session
        );
        const bucket = await requireMatchingBucket(resolved, session);
        const entry = await FinanceLedgerEntryModel.findOne({
          _id: entryId,
          projectId,
          bucketId: String(bucket._id),
          type: "direct_spend",
          expenseClass: "procurement"
        }).select({
          _id: 1,
          bucketId: 1,
          sourceSectionId: 1,
          sourceLineItemKey: 1
        }).session(session).lean();
        if (!entry) notFound();
        const storedDocument = await FinanceEntryDocumentModel.findOne({
          entryId,
          projectId
        }).select("+storageReference +sha256").session(session).lean();
        if (!storedDocument) notFound();
        requireProcurementDocumentLineage(
          storedDocument,
          entry,
          resolved.snapshot
        );
        return storedDocument;
      });
      const bytes = await input.storage.read(String(document.storageReference));
      requireDocumentIntegrity(document, bytes);
      return {
        filename: String(document.originalFilename),
        mimeType: document.mimeType,
        bytes
      };
    }
  };
}

async function postProcurementExpenseInTransaction(
  actor: PublicUser,
  projectId: string,
  input: NormalizedProcurementExpense,
  receipt: StoredReceiptIdentity,
  reconciliationIdentity: ReceiptReconciliationIdentity,
  audit: AuditService,
  now: () => Date
): Promise<PostFinanceEntryResult> {
  const result = await mongoose.connection.transaction(async (session) => {
    const storedActor = await requireProcurementActor(actor, session);
    const resolved = await resolveProcurementProject(
      projectId,
      session
    );
    const line = requireSnapshotLine(
      resolved.snapshot,
      input.sourceLineItemKey
    );
    const bucket = await requireOpenMatchingBucket(resolved, session);
    const existing = await FinanceLedgerEntryModel.findOne({
      projectId,
      idempotencyKey: input.idempotencyKey
    }).session(session).lean();
    if (existing) {
      const document = await FinanceEntryDocumentModel.findOne({
        entryId: String(existing._id),
        projectId
      }).select("+sha256 +storageReference").session(session).lean();
      requireMatchingProcurementReplay(existing, document, line, input, receipt);
      await consumeReceiptReconciliationIntent(
        reconciliationIdentity,
        "aborted",
        now(),
        session
      );
      return {
        entry: financeEntryDto(existing, document, procurementLineLabel(line)),
        bucket: await projectFinanceBucketDtoForTransaction(
          projectId,
          bucket,
          now(),
          session
        ),
        replayed: true
      };
    }

    await assertDesignSignoffForProcurement(projectId, session);
    await requireExpenseOrderLineage(projectId, resolved.snapshot, line, input, session);

    const nextDirectSpendPaise = safeAddFinanceAmounts(
      Number(bucket.directSpendPaise ?? 0),
      input.amountPaise,
      "Direct spending"
    );
    safeAddFinanceAmounts(
      nextDirectSpendPaise,
      Number(bucket.overheadPaise ?? 0),
      "Recorded project cost"
    );
    const occurredAt = now();
    await consumeReceiptReconciliationIntent(
      reconciliationIdentity,
      "committed",
      occurredAt,
      session
    );
    const entryId = `finance-entry-${randomUUID()}`;
    const documentId = `finance-document-${randomUUID()}`;
    const [entry] = await FinanceLedgerEntryModel.create([{
      _id: entryId,
      bucketId: String(bucket._id),
      projectId,
      type: "direct_spend",
      expenseClass: "procurement",
      category: projectWorkflowSectionLabel(line.sectionId),
      amountPaise: input.amountPaise,
      incurredAt: input.incurredAt,
      description: input.description,
      vendor: input.vendor,
      reference: input.reference,
      sourceSectionId: line.sectionId,
      sourceLineItemKey: line.key,
      purchaseOrderId: input.purchaseOrderId,
      paymentMilestoneId: input.paymentMilestoneId,
      idempotencyKey: input.idempotencyKey,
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
    const [document] = await FinanceEntryDocumentModel.create([{
      _id: documentId,
      entryId,
      bucketId: String(bucket._id),
      projectId,
      estimateId: resolved.snapshot.estimateId,
      estimateVersion: resolved.snapshot.estimateVersion,
      estimateReviewRoundId: resolved.snapshot.estimateReviewRoundId,
      sourceSectionId: line.sectionId,
      sourceLineItemKey: line.key,
      originalFilename: receipt.originalFilename,
      mimeType: receipt.mimeType,
      sizeBytes: receipt.sizeBytes,
      sha256: receipt.sha256,
      storageReference: receipt.reference,
      createdById: storedActor.id,
      createdAt: occurredAt
    }], { session });
    if (!document) financeStateCorrupt();

    const updatedBucket = await ProjectFinanceBucketModel.findOneAndUpdate(
      {
        _id: bucket._id,
        projectId,
        status: "open",
        version: Number(bucket.version)
      },
      {
        $inc: { directSpendPaise: input.amountPaise, version: 1 },
        $set: { updatedAt: occurredAt }
      },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).lean();
    if (!updatedBucket) {
      throw new ApiError(
        409,
        "FINANCE_BUCKET_STALE",
        "The project budget changed before this expense could be recorded."
      );
    }
    await audit.appendInMongoTransaction({
      actorId: storedActor.id,
      action: "procurement_expense_recorded",
      entityType: "finance_ledger_entry",
      entityId: entryId,
      occurredAt: occurredAt.toISOString(),
      oldValues: {},
      newValues: {
        projectId,
        estimateId: resolved.snapshot.estimateId,
        estimateVersion: resolved.snapshot.estimateVersion,
        sourceSectionId: line.sectionId,
        sourceLineItemKey: line.key,
        ...(input.purchaseOrderId === null ? {} : {
          purchaseOrderId: input.purchaseOrderId,
          paymentMilestoneId: input.paymentMilestoneId
        }),
        supportingDocumentId: documentId,
        supportingDocumentMimeType: receipt.mimeType,
        supportingDocumentSize: receipt.sizeBytes
      }
    }, session);
    return {
      entry: financeEntryDto(
        entry.toObject(),
        document.toObject(),
        procurementLineLabel(line)
      ),
      bucket: await projectFinanceBucketDtoForTransaction(
        projectId,
        updatedBucket,
        occurredAt,
        session
      ),
      replayed: false
    };
  });
  if (!result) financeStateCorrupt();
  return result;
}

async function probeCommittedExpense(
  actor: PublicUser,
  projectId: string,
  input: NormalizedProcurementExpense,
  receipt: StoredReceiptIdentity,
  now: () => Date,
  beforeProbe?: () => Promise<void> | void
): Promise<
  | { status: "committed"; result: PostFinanceEntryResult; storageReference: string }
  | { status: "not_found" }
  | { status: "uncertain" }
> {
  try {
    await beforeProbe?.();
    const committed = await procurementSnapshotRead(async (session) => {
      await requireProcurementActor(actor, session);
      const resolved = await resolveProcurementProject(
        projectId,
        session
      );
      const line = requireSnapshotLine(
        resolved.snapshot,
        input.sourceLineItemKey
      );
      const entry = await FinanceLedgerEntryModel.findOne({
        projectId,
        idempotencyKey: input.idempotencyKey
      }).session(session).lean();
      if (!entry) return null;
      const bucket = await requireOpenMatchingBucket(resolved, session);
      const document = await FinanceEntryDocumentModel.findOne({
        entryId: String(entry._id),
        projectId
      }).select("+sha256 +storageReference").session(session).lean();
      requireMatchingProcurementReplay(entry, document, line, input, receipt);
      return {
        result: {
          entry: financeEntryDto(entry, document, procurementLineLabel(line)),
          bucket: await projectFinanceBucketDtoForTransaction(
            projectId,
            bucket,
            now(),
            session
          ),
          replayed: true
        },
        storageReference: String(document.storageReference)
      };
    });
    return committed
      ? { status: "committed", ...committed }
      : { status: "not_found" };
  } catch (error) {
    if (error instanceof ApiError && error.code === "FINANCE_ENTRY_IDEMPOTENCY_CONFLICT") {
      throw error;
    }
    return { status: "uncertain" };
  }
}

async function procurementProjectDto(
  resolved: ResolvedProcurementProject,
  session: ClientSession,
  projectNumber: string | null
): Promise<ProcurementProjectDto> {
  const { task, project, snapshot } = resolved;
  const bucket = await ProjectFinanceBucketModel.findOne({
    projectId: String(project._id)
  }).session(session).lean();
  if (bucket) {
    // V3 unchanged initial approval can remain the current quotation after design/payment.
    // Only V2 preparation sources must remain tied to an unopened finance bucket.
    if (snapshot.preparationSource?.workflowVersion === 2 && snapshot.preparationSource.kind !== "approved_final") {
      if (String(bucket.estimateId) !== snapshot.estimateId || bucket.status !== "pending_design" ||
        Number(bucket.directSpendPaise) !== 0 || Number(bucket.overheadPaise) !== 0 || Number(bucket.designPlanVersion) !== 0)
        procurementLineageConflict();
      if (snapshot.preparationSource.kind === "approved_pre") requireMatchingBucketLineage(bucket, { ...snapshot, designPlanVersion: 0 });
    } else requireMatchingBucketLineage(bucket, procurementReadBaselineSnapshot(bucket, snapshot));
  }
  const entries = bucket
    ? await FinanceLedgerEntryModel.find({
        bucketId: String(bucket._id),
        projectId: String(project._id),
        type: "direct_spend",
        expenseClass: "procurement",
        status: "posted"
      }).sort({ incurredAt: -1, _id: -1 }).session(session).lean()
    : [];
  const documents = entries.length === 0
    ? []
    : await FinanceEntryDocumentModel.find({
        projectId: String(project._id),
        entryId: { $in: entries.map((entry) => String(entry._id)) }
      }).session(session).lean();
  const documentByEntryId = new Map(
    documents.map((document) => [String(document.entryId), document])
  );
  const expensesByLineItemKey = new Map<string, FinanceLedgerEntryDto[]>();
  const actualBySectionId = new Map<string, number>();
  const approvedLineByKey = new Map(
    snapshot.lineItems.map((line) => [line.key, line])
  );
  for (const entry of entries) {
    const key = nullableText(entry.sourceLineItemKey);
    if (!key) continue;
    const approvedLine = approvedLineByKey.get(key);
    if (
      !approvedLine ||
      nullableText(entry.sourceSectionId) !== approvedLine.sectionId
    ) continue;
    actualBySectionId.set(
      approvedLine.sectionId,
      safeAddFinanceAmounts(
        actualBySectionId.get(approvedLine.sectionId) ?? 0,
        Number(entry.amountPaise),
        "Procurement section spending"
      )
    );
    const current = expensesByLineItemKey.get(key) ?? [];
    const document = documentByEntryId.get(String(entry._id));
    current.push(financeEntryDto(
      entry,
      document && isMatchingProcurementDocumentLineage(
        document,
        entry,
        snapshot
      )
        ? document
        : null,
      procurementLineLabel(approvedLine)
    ));
    expensesByLineItemKey.set(key, current);
  }

  const sectionRows = new Map<string, ApprovedProcurementLine[]>();
  for (const line of snapshot.lineItems) {
    const current = sectionRows.get(line.sectionId) ?? [];
    current.push(line);
    sectionRows.set(line.sectionId, current);
  }
  const sections = [...sectionRows.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([sectionId, lines]) => ({
      id: sectionId,
      label: lines[0]?.sectionLabel ?? projectWorkflowSectionLabel(sectionId),
      estimatedAmountPaise: lines.reduce(
        (total, line) => safeAddFinanceAmounts(
          total,
          line.amountPaise,
          "Procurement section estimate"
        ),
        0
      ),
      actualSpendPaise: actualBySectionId.get(sectionId) ?? 0,
      items: lines.map((line) => {
        const expenses = expensesByLineItemKey.get(line.key) ?? [];
        return {
          key: line.key,
          ...(line.source === "configuration" ? {
            source: "configuration" as const,
            ...(line.itemType === undefined ? {} : { itemType: line.itemType }),
            mainBasketId: line.mainBasketId,
            mainBasketName: line.mainBasketName,
            subBasketId: line.subBasketId,
            mainLineId: line.mainLineId,
            mainLineName: line.mainLineName,
            subBasketName: line.subBasketName
          } : {}),
          catalogueId: line.catalogueId,
          roomName: line.roomName,
          specification: line.specification,
          unit: line.unit,
          quantity: line.quantity,
          estimatedAmountPaise: line.amountPaise,
          actualSpendPaise: expenses.reduce(
            (total, expense) => safeAddFinanceAmounts(
              total,
              expense.amountPaise,
              "Procurement item spending"
            ),
            0
          ),
          expenses
        };
      })
    }));
  return {
    taskId: String(task._id),
    taskVersion: Number(task.version ?? 1),
    taskStatus: String(task.status),
    taskProgress: Number(task.progress ?? 0),
    openedAt: validDate(task.openedAt).toISOString(),
    updatedAt: validDate(task.updatedAt ?? task.openedAt).toISOString(),
    projectId: String(project._id),
    projectName: String(project.name),
    projectNumber,
    clientName: typeof project.clientName === "string" ? project.clientName.trim() || null : null,
    estimateId: snapshot.estimateId,
    estimateVersion: snapshot.estimateVersion,
    designSignoff: await readDesignSignoff(String(project._id), session),
    ...(snapshot.preparationSource ? { preparationSource: snapshot.preparationSource, issueReadiness: await projectWorkOrderIssueReadiness(String(project._id), session) } : {}),
    sections
  };
}

async function resolveProcurementProject(
  projectId: string,
  session: ClientSession
): Promise<ResolvedProcurementProject> {
  if (!projectId.trim()) notFound();
  const estimates = await EstimateModel.find({
    projectId,
    ...procurementEstimateEligibilityFilter()
  }).limit(2).session(session).lean();
  if (estimates.length === 0) notFound();
  if (estimates.length !== 1) procurementLineageConflict();
  const estimate = estimates[0]!;
  const tasks = await ProjectWorkflowTaskModel.find({
    projectId,
    estimateId: String(estimate._id),
    kind: "procurement",
    assigneeRole: "procurement"
  }).limit(2).session(session).lean();
  if (tasks.length > 1) procurementLineageConflict();
  return resolveProcurementProjectFromEstimate(
    estimate,
    tasks[0] ?? null,
    session
  );
}

async function resolveProcurementProjectFromEstimate(
  estimate: Row,
  storedTask: Row | null,
  session: ClientSession
): Promise<ResolvedProcurementProject> {
  const projectId = requiredStoredText(estimate.projectId);
  const project = await ProjectModel.findById(projectId)
    .select({ _id: 1, name: 1, clientName: 1, estimationWorkflowVersion: 1 })
    .session(session)
    .lean();
  if (!project) notFound();
  if (
    !procurementEstimateEligible(estimate)
  ) notFound();
  if (
    storedTask && (
      storedTask.kind !== "procurement" ||
      storedTask.assigneeRole !== "procurement" ||
      String(storedTask.projectId) !== projectId ||
      String(storedTask.estimateId) !== String(estimate._id) ||
      (!isCollaborativeEstimate(estimate) && Number(storedTask.designPlanVersion) !== Number(estimate.designPlanVersion))
    )
  ) {
    procurementLineageConflict();
  }
  const task = storedTask ?? syntheticProcurementTask(estimate, projectId);
  return {
    task,
    project,
    snapshot: await approvedProcurementSnapshot(estimate, session)
  };
}

async function approvedProcurementSnapshot(
  estimate: Row,
  session: ClientSession
): Promise<ApprovedProcurementSnapshot> {
  if (isCollaborativeEstimate(estimate)) {
    const frozen = await resolveEstimationPreparationSource(estimate, session);
    return collaborativeProcurementSnapshot(estimate, frozen);
  }
  const approvedRounds = await EstimateClientReviewRoundModel.find({
    estimateId: String(estimate._id),
    status: "approved",
    decision: "approve"
  }).session(session).lean();
  return approvedProcurementSnapshotFromRows(estimate, approvedRounds);
}

export function approvedProcurementSnapshotFromRows(
  estimate: Row,
  approvedRounds: readonly Row[]
): ApprovedProcurementSnapshot {
  const normalizedRounds: Row[] = approvedRounds.map(round => ({ ...round, _id: round._id ?? round.id }));
  if (isCollaborativeEstimate(estimate)) {
    const markedApprovals = normalizedRounds.flatMap(round => round.currentQuotationApproval
      ? [round.currentQuotationApproval as CurrentQuotationApproval]
      : []);
    const currentApproval = estimate.estimation.workflowVersion === 3 && markedApprovals.length === 1
      ? markedApprovals[0]!
      : null;
    if (estimate.estimation.workflowVersion === 3 && !currentApproval) procurementLineageConflict();
    const approval = financeApprovalLineage(estimate, normalizedRounds, currentApproval ? { currentApproval } : undefined);
    const ref = currentApproval ?? estimate.estimation.finalApproval ?? estimate.estimation.preApproval;
    if (!ref || !approval.estimateReviewRoundId) procurementLineageConflict();
    const phase = currentApproval
      ? currentApproval.kind === "designer_revision" ? "post" : "pre"
      : estimate.estimation.finalApproval ? "post" : "pre";
    return collaborativeProcurementSnapshot(estimate, { source: {
      estimateId: String(estimate._id), estimateVersion: approval.estimateVersion,
      estimateReviewRoundId: approval.estimateReviewRoundId, workflowVersion: estimate.estimation.workflowVersion,
      phase,
      kind: phase === "post" ? "approved_final" : "approved_pre",
      sourceSnapshotId: approval.estimateReviewRoundId,
      sourceDigest: createHash("sha256").update(JSON.stringify(approval.snapshot)).digest("hex")
    }, snapshot: approval.snapshot as import("../domain/estimate-client-review.js").EstimateClientReviewSnapshot });
  }
  let approval: ReturnType<typeof financeApprovalLineage>;
  let designApproval: NonNullable<ReturnType<typeof financeDesignApproval>>;
  try {
    approval = financeApprovalLineage(estimate, normalizedRounds);
    const resolvedDesignApproval = financeDesignApproval(estimate);
    if (!resolvedDesignApproval) procurementLineageConflict();
    designApproval = resolvedDesignApproval;
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.code === "FINANCE_APPROVAL_SOURCE_CONFLICT"
    ) procurementLineageConflict();
    throw error;
  }
  const allLineItems = approvedSnapshotLines(
    approval.snapshot.lineItems,
    String(estimate._id),
    approval.estimateVersion
  );
  const mainBasketClassifications = approvedMainBasketClassifications(approval.snapshot);
  const lineItems = allLineItems.filter(
    (line): line is ApprovedProcurementLine => line.included && line.amountPaise !== null
  );
  return {
    estimateId: String(estimate._id),
    estimateVersion: approval.estimateVersion,
    estimateReviewRoundId: approval.estimateReviewRoundId,
    designPlanVersion: designApproval.designPlanVersion,
    designPlanApprovedAt: designApproval.occurredAt,
    designPlanApprovedById: designApproval.openedById,
    subtotalRupees: approval.baseline.approvedSubtotalPaise / 100,
    gstRupees: approval.baseline.approvedGstPaise / 100,
    totalRupees: approval.baseline.approvedContractTotalPaise / 100,
    subtotalPaise: approval.baseline.approvedSubtotalPaise,
    gstPaise: approval.baseline.approvedGstPaise,
    totalPaise: approval.baseline.approvedContractTotalPaise,
    ...(approval.baseline.approvedRoundOffPaise === undefined ? {} : { roundOffPaise: approval.baseline.approvedRoundOffPaise }),
    lineItems,
    allLineItems,
    mainBasketClassifications
  };
}

function approvedMainBasketClassifications(snapshot: Row): Record<string, "standard" | "special"> {
  const value: unknown = snapshot.selectedMainBasketClassifications;
  if (value === undefined || value === null) return {};
  if (!Array.isArray(value) || !Array.isArray(snapshot.selectedMainBasketIds)) procurementLineageConflict();
  const selectedIds = snapshot.selectedMainBasketIds.map((entry: unknown) => requiredStoredText(entry));
  if (new Set(selectedIds).size !== selectedIds.length || value.length !== selectedIds.length) procurementLineageConflict();
  const selected = new Set(selectedIds);
  const classifications: Record<string, "standard" | "special"> = Object.create(null);
  for (const entry of value) {
    if (!entry || typeof entry !== "object") procurementLineageConflict();
    const basketId = requiredStoredText((entry as Row).mainBasketId);
    const classification = (entry as Row).classification;
    if (!selected.has(basketId) || Object.hasOwn(classifications, basketId) ||
      (classification !== "standard" && classification !== "special")) procurementLineageConflict();
    classifications[basketId] = classification;
  }
  return classifications;
}

function syntheticProcurementTask(estimate: Row, projectId: string): Row {
  const approvedAt = validDate(isCollaborativeEstimate(estimate) ? estimate.estimation.preApproval?.approvedAt : estimate.designPlanApprovedAt);
  return {
    _id: `approved-procurement:${String(estimate._id)}`,
    projectId,
    estimateId: String(estimate._id),
    designPlanVersion: Number(estimate.designPlanVersion),
    kind: "procurement",
    assigneeRole: "procurement",
    assigneeUserId: null,
    status: "open",
    progress: 0,
    version: 1,
    openedAt: approvedAt,
    updatedAt: approvedAt
  };
}

function approvedSnapshotLines(
  value: unknown,
  estimateId: string,
  estimateVersion: number
): ApprovedProcurementSourceLine[] {
  if (!Array.isArray(value)) procurementLineageConflict();
  const lines = value.flatMap((line: Row, index: number) => {
    if (isFurnitureVisitFeeLine(line)) return [];
    const configured = line.source === "configuration";
    const catalogueId = configured ? requiredStoredText(line.catalogueId) : requiredStoredText(line.catalogueId).toUpperCase();
    const roomName = requiredStoredText(line.roomName);
    if (typeof line.included !== "boolean") procurementLineageConflict();
    const included = line.included;
    let key: string;
    try {
      key = approvedEstimateLineItemKey({
        id: line.id,
        estimateId,
        estimateVersion,
        index
      });
    } catch {
      procurementLineageConflict();
    }
    if (!estimateDimensionSnapshotValid(line)) procurementLineageConflict();
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) procurementLineageConflict();
    const sectionId = configured ? requiredStoredText(line.mainBasketId) : catalogueId.slice(0, 2) || "OTHER";
    const sectionLabel = configured ? requiredStoredText(line.mainBasketName) : projectWorkflowSectionLabel(sectionId);
    if (configured && (!configuredEstimateParentIsValid(line) || requiredStoredText(line.mainLineId) !== catalogueId)) {
      procurementLineageConflict();
    }
    const roomId = configured ? requiredStoredText(line.roomId) : optionalStoredText(line.roomId);
    const revisionId = configured ? optionalStoredText(line.revisionId) : undefined;
    const uomId = configured ? optionalStoredText(line.uomId) : undefined;
    const uomCode = configured ? optionalStoredText(line.uomCode) : undefined;
    const sourceItemStatus = configured ? optionalStoredEnum(line.sourceItemStatus, ["draft", "active", "inactive"] as const) : undefined;
    const sourceRevisionStatus = configured ? optionalStoredEnum(line.sourceRevisionStatus, ["draft", "active", "superseded"] as const) : undefined;
    const sourceItemVersion = configured ? optionalStoredPositiveInteger(line.sourceItemVersion) : undefined;
    const sourceRevisionVersion = configured ? optionalStoredPositiveInteger(line.sourceRevisionVersion) : undefined;
    const uomDecimalScale = configured ? optionalStoredScale(line.uomDecimalScale) : undefined;
    const amountPaise = configured
      ? optionalStoredAmountPaise(line.amountPaise)
      : line.amount == null ? null : storedRupeesToPaise(line.amount);
    if (included && amountPaise === null) procurementLineageConflict();
    const subBasketName = configured
      ? line.subBasketName === null ? null : requiredStoredText(line.subBasketName)
      : undefined;
    const mainLineName = configured ? requiredStoredText(line.mainLineName) : undefined;
    if (line.modeTier !== undefined && (!configured || !isKnowledgeModeTier(line.modeTier))) procurementLineageConflict();
    if (line.selectedInHouseComponentIds !== undefined && (!Array.isArray(line.selectedInHouseComponentIds) ||
      line.selectedInHouseComponentIds.length > 50 || line.selectedInHouseComponentIds.some((id) => typeof id !== "string" || !id || id.length > 128) ||
      new Set(line.selectedInHouseComponentIds).size !== line.selectedInHouseComponentIds.length ||
      line.selectedInHouseComponentIds.length > 0 && line.pricingMode !== "in_house")) procurementLineageConflict();
    const customReference = isCustomCostLine(line) && line.rateSource === "designer_approved" ? line.customCostApproval : undefined;
    const customCostApproval: CustomCostApprovalReference | undefined =
      typeof customReference?.decisionId === "string" && customReference.decisionId.trim() === customReference.decisionId &&
      customReference.decisionId.length > 0 && customReference.decisionId.length <= 500 &&
      typeof customReference.sourceFingerprint === "string" && /^[a-f0-9]{64}$/u.test(customReference.sourceFingerprint)
        ? { decisionId: customReference.decisionId, sourceFingerprint: customReference.sourceFingerprint }
        : undefined;
    return [{
      key,
      sectionId,
      sectionLabel,
      ...readApprovedEstimateSelection(line.classification, line.pricingMode),
      ...(line.customizationType === "custom" ? { customizationType: "custom" as const } : {}),
      ...(customCostApproval ? { customCostApproval } : {}),
      ...(configured ? {
        source: "configuration" as const,
        ...(line.modeTier === undefined ? {} : { modeTier: line.modeTier as KnowledgeModeTier }),
        ...estimateDimensionSnapshotFields(line),
        ...(line.selectedInHouseComponentIds === undefined ? {} : { selectedInHouseComponentIds: [...line.selectedInHouseComponentIds as string[]] }),
        ...(line.itemType === undefined ? {} : { itemType: line.itemType as "main_line" | "temporary" }),
        roomId,
        mainBasketId: sectionId,
        mainBasketName: sectionLabel,
        subBasketId: line.subBasketId === null ? null : requiredStoredText(line.subBasketId),
        mainLineId: catalogueId,
        mainLineName,
        subBasketName,
        ...(revisionId === undefined ? {} : { revisionId }),
        ...(sourceItemStatus === undefined ? {} : { sourceItemStatus }),
        ...(sourceRevisionStatus === undefined ? {} : { sourceRevisionStatus }),
        ...(sourceItemVersion === undefined ? {} : { sourceItemVersion }),
        ...(sourceRevisionVersion === undefined ? {} : { sourceRevisionVersion }),
        ...(uomId === undefined ? {} : { uomId }),
        ...(uomCode === undefined ? {} : { uomCode }),
        ...(uomDecimalScale === undefined ? {} : { uomDecimalScale })
      } : {
        ...(roomId === undefined ? {} : { roomId }),
        ...(line.source === "legacy" ? { source: "legacy" as const } : {})
      }),
      catalogueId,
      roomName,
      specification: configured
        ? `${subBasketName ?? sectionLabel} · ${mainLineName}`
        : requiredStoredText(line.specification),
      unit: requiredStoredText(line.unit),
      quantity,
      included,
      amountPaise
    }];
  });
  if (firstDuplicate(lines.map((line) => line.key))) {
    procurementLineageConflict();
  }
  return lines;
}

async function requireOpenMatchingBucket(
  resolved: ResolvedProcurementProject,
  session: ClientSession
): Promise<Row> {
  if (resolved.snapshot.preparationSource) await assertProjectWorkOrderIssueEligible(String(resolved.project._id), session, resolved.snapshot.estimateReviewRoundId ? {
    estimateId: resolved.snapshot.estimateId, estimateVersion: resolved.snapshot.estimateVersion, estimateReviewRoundId: resolved.snapshot.estimateReviewRoundId } : undefined);
  if (!resolved.snapshot.designPlanApprovedAt || !resolved.snapshot.designPlanApprovedById) throw new ApiError(409, "FINANCE_BUCKET_NOT_OPEN", "Spending is unavailable during procurement preparation.");
  let bucket = await ProjectFinanceBucketModel.findOne({
    projectId: String(resolved.project._id)
  }).session(session).lean();
  if (!bucket && resolved.snapshot.preparationSource)
    throw new ApiError(409, "FINANCE_BUCKET_MISSING", "The confirmed final finance baseline is unavailable.");
  if (!bucket) {
    bucket = await openProjectFinanceBucket({
      projectId: String(resolved.project._id),
      designPlanVersion: resolved.snapshot.designPlanVersion,
      openedById: resolved.snapshot.designPlanApprovedById,
      occurredAt: resolved.snapshot.designPlanApprovedAt,
      fallbackBaseline: {
        estimateId: resolved.snapshot.estimateId,
        estimateVersion: resolved.snapshot.estimateVersion,
        estimateReviewRoundId: resolved.snapshot.estimateReviewRoundId,
        approvedSubtotalRupees: resolved.snapshot.subtotalRupees,
        approvedGstRupees: resolved.snapshot.gstRupees,
        approvedContractTotalRupees: resolved.snapshot.totalRupees,
        approvedSubtotalPaise: resolved.snapshot.subtotalPaise,
        approvedGstPaise: resolved.snapshot.gstPaise,
        approvedContractTotalPaise: resolved.snapshot.totalPaise,
        approvedRoundOffPaise: resolved.snapshot.roundOffPaise
      }
    }, session);
  }
  bucket = effectiveProjectFinanceBucket(bucket);
  requireMatchingBucketLineage(bucket, resolved.snapshot);
  if (bucket.status !== "open") {
    throw new ApiError(
      409,
      "FINANCE_BUCKET_NOT_OPEN",
      "Project spending can be recorded only after its approved finance bucket is opened."
    );
  }
  return bucket;
}

async function requireMatchingBucket(
  resolved: ResolvedProcurementProject,
  session: ClientSession
): Promise<Row> {
  const bucket = await ProjectFinanceBucketModel.findOne({
    projectId: String(resolved.project._id)
  }).session(session).lean();
  if (!bucket) {
    throw new ApiError(
      409,
      "FINANCE_BUCKET_MISSING",
      "The approved project budget is missing."
    );
  }
  requireMatchingBucketLineage(bucket, resolved.snapshot);
  return bucket;
}

function procurementReadBaselineSnapshot(bucket: Row, snapshot: ApprovedProcurementSnapshot): ApprovedProcurementSnapshot {
  if (!snapshot.preparationSource || bucket.status !== "pending_design") return snapshot;
  if (Number(bucket.directSpendPaise) !== 0 || Number(bucket.overheadPaise) !== 0 || Number(bucket.designPlanVersion) !== 0)
    procurementLineageConflict();
  // Final approval updates the commercial baseline before payment opens spending.
  return { ...snapshot, designPlanVersion: 0 };
}

function requireMatchingBucketLineage(
  bucket: Row,
  snapshot: ApprovedProcurementSnapshot
): void {
  bucket = effectiveProjectFinanceBucket(bucket);
  let baseline: ReturnType<typeof projectFinanceBaseline>;
  try {
    baseline = projectFinanceBaseline({
      subtotalRupees: snapshot.subtotalRupees,
      gstRupees: snapshot.gstRupees,
      totalRupees: snapshot.totalRupees,
      subtotalPaise: snapshot.subtotalPaise,
      gstPaise: snapshot.gstPaise,
      totalPaise: snapshot.totalPaise,
      roundOffPaise: snapshot.roundOffPaise
    });
  } catch {
    procurementLineageConflict();
  }
  const actualRoundId = bucket.estimateReviewRoundId == null
    ? null
    : String(bucket.estimateReviewRoundId);
  if (
    String(bucket.estimateId) !== snapshot.estimateId ||
    Number(bucket.estimateVersion) !== snapshot.estimateVersion ||
    actualRoundId !== snapshot.estimateReviewRoundId ||
    Number(bucket.designPlanVersion) !== snapshot.designPlanVersion ||
    Number(bucket.approvedSubtotalPaise) !== baseline.approvedSubtotalPaise ||
    Number(bucket.approvedGstPaise) !== baseline.approvedGstPaise ||
    Number(bucket.approvedContractTotalPaise) !== baseline.approvedContractTotalPaise ||
    bucket.approvedRoundOffPaise !== baseline.approvedRoundOffPaise
  ) procurementLineageConflict();
}


/** The room and specification a Client approved, for display in place of the opaque line key. */
function procurementLineLabel(line: ApprovedProcurementLine): string {
  return `${line.specification} · ${line.roomName}`;
}

function requireSnapshotLine(
  snapshot: ApprovedProcurementSnapshot,
  key: string
): ApprovedProcurementLine {
  const line = snapshot.lineItems.find((candidate) => candidate.key === key);
  if (!line) {
    throw new ApiError(
      400,
      "PROCUREMENT_ITEM_INVALID",
      "Choose an included item from the approved Estimate."
    );
  }
  return line;
}

function requireMatchingProcurementReplay(
  entry: Row,
  document: Row | null,
  line: ApprovedProcurementLine,
  input: NormalizedProcurementExpense,
  receipt: Pick<StoredReceiptIdentity, "sha256" | "mimeType" | "sizeBytes">
): void {
  if (
    entry.type !== "direct_spend" ||
    entry.expenseClass !== "procurement" ||
    String(entry.category) !== projectWorkflowSectionLabel(line.sectionId) ||
    Number(entry.amountPaise) !== input.amountPaise ||
    validDate(entry.incurredAt).getTime() !== input.incurredAt.getTime() ||
    String(entry.description) !== input.description ||
    nullableText(entry.vendor) !== input.vendor ||
    nullableText(entry.reference) !== input.reference ||
    nullableText(entry.sourceSectionId) !== line.sectionId ||
    nullableText(entry.sourceLineItemKey) !== line.key ||
    nullableText(entry.purchaseOrderId) !== input.purchaseOrderId ||
    nullableText(entry.paymentMilestoneId) !== input.paymentMilestoneId ||
    !document ||
    String(document.sha256) !== receipt.sha256 ||
    String(document.mimeType) !== receipt.mimeType ||
    Number(document.sizeBytes) !== receipt.sizeBytes
  ) {
    throw new ApiError(
      409,
      "FINANCE_ENTRY_IDEMPOTENCY_CONFLICT",
      "This idempotency key was already used for a different finance entry."
    );
  }
}

async function requireExpenseOrderLineage(
  projectId: string,
  snapshot: ApprovedProcurementSnapshot,
  line: ApprovedProcurementLine,
  input: NormalizedProcurementExpense,
  session: ClientSession
): Promise<void> {
  if (input.purchaseOrderId === null || input.paymentMilestoneId === null) return;
  const order = await ProjectPurchaseOrderModel.findOne({
    _id: input.purchaseOrderId,
    projectId,
    status: "approved",
    cancelledAt: null,
    tenderAwardId: { $type: "string" },
    approvedRevisionId: { $type: "string" },
    estimateId: snapshot.estimateId,
    estimateVersion: snapshot.estimateVersion,
    estimateReviewRoundId: snapshot.estimateReviewRoundId
  }).session(session).lean();
  if (!order) expenseOrderConflict();
  const awardId = String(order.tenderAwardId);
  const revision = await ProjectPurchaseOrderRevisionModel.findOne({
    _id: order.approvedRevisionId,
    orderId: order._id,
    projectId,
    tenderAwardId: awardId,
    revision: order.approvedRevision,
    estimateId: snapshot.estimateId,
    estimateVersion: snapshot.estimateVersion,
    estimateReviewRoundId: snapshot.estimateReviewRoundId
  }).session(session).lean();
  const award = await ProcurementBasketAwardModel.findOne({
    _id: awardId,
    projectId,
    status: "issued",
    issuedPurchaseOrderId: order._id
  }).session(session).lean();
  if (!revision || !award || !Array.isArray(revision.lines) ||
    !revision.lines.some((candidate: Row) =>
      candidate.sourceLineItemKey === line.key && candidate.sourceSectionId === line.sectionId)) {
    expenseOrderConflict();
  }
  const proposal = await ProcurementBasketAwardRevisionModel.findOne({
    _id: award.currentProposalRevisionId,
    awardId,
    projectId,
    boqRevisionId: award.boqRevisionId,
    vendorId: order.vendorId
  }).session(session).lean();
  if (!proposal || !Array.isArray(proposal.milestones) ||
    proposal.milestones.filter((milestone: Row) => milestone.id === input.paymentMilestoneId).length !== 1) {
    expenseOrderConflict();
  }
}

function expenseOrderConflict(): never {
  throw new ApiError(409, "PROCUREMENT_EXPENSE_ORDER_CONFLICT",
    "The purchase order or payment milestone does not match this approved expense source.");
}

function requireProcurementDocumentLineage(
  document: Row,
  entry: Row,
  snapshot: ApprovedProcurementSnapshot
): void {
  if (!isMatchingProcurementDocumentLineage(document, entry, snapshot)) {
    financeStateCorrupt();
  }
}

function isMatchingProcurementDocumentLineage(
  document: Row,
  entry: Row,
  snapshot: ApprovedProcurementSnapshot
): boolean {
  const documentReviewRoundId = document.estimateReviewRoundId == null
    ? null
    : String(document.estimateReviewRoundId);
  return !(
    String(document.bucketId) !== String(entry.bucketId) ||
    String(document.estimateId) !== snapshot.estimateId ||
    Number(document.estimateVersion) !== snapshot.estimateVersion ||
    documentReviewRoundId !== snapshot.estimateReviewRoundId ||
    nullableText(document.sourceSectionId) !== nullableText(entry.sourceSectionId) ||
    nullableText(document.sourceLineItemKey) !== nullableText(entry.sourceLineItemKey) ||
    !snapshot.lineItems.some((line) =>
      line.key === String(entry.sourceLineItemKey) &&
      line.sectionId === String(entry.sourceSectionId)
    )
  );
}

/** Reuse the procurement identity boundary for narrow reference-data operations. */
export async function requireProcurementActor(
  actor: PublicUser,
  session: ClientSession
): Promise<{ id: string }> {
  const stored = await UserModel.findOne({
    _id: actor.id,
    role: actor.role,
    active: true
  }).select({ _id: 1, role: 1 }).session(session).lean();
  if (!stored) {
    throw new ApiError(401, "INVALID_TOKEN", "Authentication token is invalid.");
  }
  if (stored.role !== "procurement") forbidden();
  return { id: String(stored._id) };
}

/** Check the canonical approved-project lineage inside the caller's transaction. */
export async function assertProcurementProjectAccess(
  actor: PublicUser,
  projectId: string,
  session: ClientSession
): Promise<void> {
  if (!session.inTransaction()) throw new Error("Procurement project access requires an active transaction.");
  await requireProcurementActor(actor, session);
  await resolveProcurementProject(projectId, session);
}

/** Reuses the immutable approved source; the coordination write prevents stale-source item commits. */
export async function procurementItemSourceSnapshot(projectId: string, session: ClientSession, forWrite = false,
  options: { allowBeforeDesignSignoff?: boolean } = {}): Promise<ApprovedProcurementSnapshot> {
  if (!session.inTransaction()) throw new Error("Procurement source resolution requires an active transaction.");
  const resolved = await resolveProcurementProject(projectId, session);
  if (forWrite) {
    // Schedule configuration already permits pre-signoff setup; it still needs the source write fence.
    if (!options.allowBeforeDesignSignoff) await assertDesignSignoffForProcurement(projectId, session);
    if (resolved.snapshot.preparationSource) {
      const estimate = await EstimateModel.findById(resolved.snapshot.estimateId).session(session).lean();
      if (!estimate) procurementLineageConflict();
      await fenceCollaborativeEstimate(estimate, session);
    }
    const locked = await EstimateModel.updateOne({
      _id: resolved.snapshot.estimateId, projectId, ...procurementEstimateEligibilityFilter()
    }, { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false, runValidators: true });
    if (locked.matchedCount !== 1) procurementLineageConflict();
  }
  return resolved.snapshot;
}

function normalizeExpenseInput(
  input: ProcurementExpenseInput
): NormalizedProcurementExpense {
  try {
    assertFinanceAmount(input.amountPaise, "Procurement expense amount");
  } catch {
    throw validationError("amountPaise", "Enter a valid amount in paise.");
  }
  if (input.amountPaise === 0) {
    throw validationError("amountPaise", "Expense amount must be greater than zero.");
  }
  const incurredAt = new Date(input.incurredAt);
  if (Number.isNaN(incurredAt.getTime())) {
    throw validationError("incurredAt", "Enter a valid incurred date and time.");
  }
  const purchaseOrderId = optionalText(input.purchaseOrderId, "purchaseOrderId", 500);
  const paymentMilestoneId = optionalText(input.paymentMilestoneId, "paymentMilestoneId", 500);
  if ((purchaseOrderId === null) !== (paymentMilestoneId === null)) {
    throw validationError("paymentMilestoneId", "Purchase order and payment milestone must be supplied together.");
  }
  return {
    sourceLineItemKey: requiredText(
      input.sourceLineItemKey,
      "sourceLineItemKey",
      500
    ),
    amountPaise: input.amountPaise,
    incurredAt,
    description: requiredText(input.description, "description", 1_000),
    vendor: optionalText(input.vendor, "vendor", 200),
    reference: optionalText(input.reference, "reference", 200),
    purchaseOrderId,
    paymentMilestoneId,
    idempotencyKey: requiredText(
      input.idempotencyKey,
      "idempotencyKey",
      128,
      8
    )
  };
}

function validateReceipt(receipt: ValidatedUpload): void {
  if (
    !allowedReceiptMimeTypes.has(receipt.mimeType) ||
    receipt.sizeBytes !== receipt.data.length ||
    receipt.sizeBytes < 1
  ) {
    throw validationError(
      "receipt",
      "Choose a valid PDF, JPEG, PNG, or WebP receipt."
    );
  }
}

function requireDocumentIntegrity(document: Row, bytes: Buffer): void {
  if (
    bytes.length !== Number(document.sizeBytes) ||
    sha256(bytes) !== String(document.sha256)
  ) {
    throw new ApiError(
      500,
      "FINANCE_DOCUMENT_INTEGRITY_FAILED",
      "The supporting document could not be verified."
    );
  }
}

function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

async function cleanupStoredReceipt(
  storage: FileStorage,
  reference: string,
  attemptedAt: Date
): Promise<"deleted" | "scheduled"> {
  try {
    await storage.delete(reference);
    return "deleted";
  } catch (error) {
    try {
      await ProcurementReceiptCleanupJobModel.updateOne(
        { storageReference: reference },
        {
          $setOnInsert: {
            _id: `procurement-cleanup-${randomUUID()}`,
            storageReference: reference,
            status: "pending",
            attempts: 1,
            lastErrorCode: storageErrorCode(error),
            lastAttemptAt: attemptedAt,
            nextAttemptAt: receiptMaintenanceNextAttempt(attemptedAt, 1),
            leaseToken: null,
            leaseExpiresAt: null,
            completedAt: null,
            deadLetteredAt: null
          },
          $set: {
            updatedAt: attemptedAt
          }
        },
        { upsert: true, runValidators: true, timestamps: false }
      );
      return "scheduled";
    } catch {
      throw new ApiError(
        500,
        "PROCUREMENT_RECEIPT_CLEANUP_UNTRACKED",
        "Receipt cleanup failed and could not be scheduled for retry."
      );
    }
  }
}

export async function runProcurementReceiptCleanupJobs(input: {
  storage: FileStorage;
  now?: Date;
  limit?: number;
  leaseMs?: number;
}): Promise<ProcurementReceiptMaintenanceResult> {
  const attemptedAt = input.now ?? new Date();
  const limit = receiptMaintenanceLimit(input.limit);
  const leaseMs = receiptMaintenanceLeaseDuration(input.leaseMs);
  const result = emptyReceiptMaintenanceResult();
  for (let index = 0; index < limit; index += 1) {
    const leaseToken = randomUUID();
    const job = await ProcurementReceiptCleanupJobModel.findOneAndUpdate(
      {
        status: "pending",
        nextAttemptAt: { $lte: attemptedAt },
        $or: [
          { leaseExpiresAt: null },
          { leaseExpiresAt: { $lte: attemptedAt } }
        ]
      },
      {
        $set: {
          leaseToken,
          leaseExpiresAt: new Date(attemptedAt.getTime() + leaseMs),
          lastAttemptAt: attemptedAt
        }
      },
      {
        returnDocument: "after",
        sort: { nextAttemptAt: 1, createdAt: 1, _id: 1 },
        runValidators: true,
        timestamps: false
      }
    ).select("+storageReference +leaseToken").lean();
    if (!job) break;
    result.claimed += 1;
    try {
      await input.storage.delete(String(job.storageReference));
      const completed = await ProcurementReceiptCleanupJobModel.updateOne(
        { _id: job._id, status: "pending", leaseToken },
        {
          $set: {
            status: "completed",
            completedAt: attemptedAt,
            leaseToken: null,
            leaseExpiresAt: null,
            updatedAt: attemptedAt
          }
        },
        { runValidators: true, timestamps: false }
      );
      if (completed.modifiedCount !== 1) receiptMaintenanceLeaseLost();
      result.completed += 1;
    } catch (error) {
      const attempts = Number(job.attempts) + 1;
      const deadLettered = attempts >= receiptMaintenanceMaximumAttempts;
      const failed = await ProcurementReceiptCleanupJobModel.updateOne(
        { _id: job._id, status: "pending", leaseToken },
        {
          $set: {
            status: deadLettered ? "dead_letter" : "pending",
            attempts,
            lastErrorCode: storageErrorCode(error),
            lastAttemptAt: attemptedAt,
            nextAttemptAt: receiptMaintenanceNextAttempt(attemptedAt, attempts),
            leaseToken: null,
            leaseExpiresAt: null,
            deadLetteredAt: deadLettered ? attemptedAt : null,
            updatedAt: attemptedAt
          }
        },
        { runValidators: true, timestamps: false }
      );
      if (failed.modifiedCount !== 1) receiptMaintenanceLeaseLost();
      if (deadLettered) result.deadLettered += 1;
      else result.retried += 1;
    }
  }
  return result;
}

export async function runProcurementReceiptReconciliationJobs(input: {
  storage: FileStorage;
  now?: Date;
  limit?: number;
  leaseMs?: number;
}): Promise<ProcurementReceiptMaintenanceResult> {
  const attemptedAt = input.now ?? new Date();
  const limit = receiptMaintenanceLimit(input.limit);
  const leaseMs = receiptMaintenanceLeaseDuration(input.leaseMs);
  const result = emptyReceiptMaintenanceResult();
  for (let index = 0; index < limit; index += 1) {
    const leaseToken = randomUUID();
    const job = await ProcurementReceiptReconciliationJobModel.findOneAndUpdate(
      {
        status: "pending",
        nextAttemptAt: { $lte: attemptedAt },
        $or: [
          { leaseExpiresAt: null },
          { leaseExpiresAt: { $lte: attemptedAt } }
        ]
      },
      {
        $set: {
          leaseToken,
          leaseExpiresAt: new Date(attemptedAt.getTime() + leaseMs),
          lastAttemptAt: attemptedAt
        }
      },
      {
        returnDocument: "after",
        sort: { nextAttemptAt: 1, createdAt: 1, _id: 1 },
        runValidators: true,
        timestamps: false
      }
    ).select("+storageReference +leaseToken").lean();
    if (!job) break;
    result.claimed += 1;
    try {
      const resolution = await probeReceiptReconciliationJob(job);
      if (resolution === "conflict") {
        throw Object.assign(new Error("Receipt reconciliation conflict"), {
          code: "RECONCILIATION_CONFLICT"
        });
      }
      let cleanupStatus: "deleted" | "scheduled" | null = null;
      if (resolution === "not_found" || resolution === "redundant") {
        cleanupStatus = await cleanupStoredReceipt(
          input.storage,
          String(job.storageReference),
          attemptedAt
        );
      }
      const completed = await ProcurementReceiptReconciliationJobModel.updateOne(
        { _id: job._id, status: "pending", leaseToken },
        {
          $set: {
            status: resolution === "committed" ? "committed" : "aborted",
            cleanupStatus,
            attempts: Number(job.attempts) + 1,
            lastErrorCode: null,
            lastAttemptAt: attemptedAt,
            completedAt: attemptedAt,
            leaseToken: null,
            leaseExpiresAt: null,
            updatedAt: attemptedAt
          }
        },
        { runValidators: true, timestamps: false }
      );
      if (completed.modifiedCount !== 1) receiptMaintenanceLeaseLost();
      result.completed += 1;
    } catch (error) {
      const attempts = Number(job.attempts) + 1;
      const deadLettered = attempts >= receiptMaintenanceMaximumAttempts;
      const failed = await ProcurementReceiptReconciliationJobModel.updateOne(
        { _id: job._id, status: "pending", leaseToken },
        {
          $set: {
            status: deadLettered ? "dead_letter" : "pending",
            attempts,
            lastErrorCode: maintenanceErrorCode(error),
            lastAttemptAt: attemptedAt,
            nextAttemptAt: receiptMaintenanceNextAttempt(attemptedAt, attempts),
            leaseToken: null,
            leaseExpiresAt: null,
            deadLetteredAt: deadLettered ? attemptedAt : null,
            updatedAt: attemptedAt
          }
        },
        { runValidators: true, timestamps: false }
      );
      if (failed.modifiedCount !== 1) receiptMaintenanceLeaseLost();
      if (deadLettered) result.deadLettered += 1;
      else result.retried += 1;
    }
  }
  return result;
}

async function persistReceiptReconciliationJob(
  identity: ReceiptReconciliationIdentity,
  createdAt: Date
): Promise<void> {
  try {
    await ProcurementReceiptReconciliationJobModel.updateOne(
      {
        projectId: identity.projectId,
        idempotencyKey: identity.idempotencyKey,
        contentSha256: identity.contentSha256,
        storageReference: identity.storageReference
      },
      {
        $setOnInsert: {
          _id: `procurement-reconciliation-${randomUUID()}`,
          projectId: identity.projectId,
          idempotencyKey: identity.idempotencyKey,
          contentSha256: identity.contentSha256,
          sizeBytes: identity.sizeBytes,
          storageReference: identity.storageReference,
          status: "pending",
          cleanupStatus: null,
          attempts: 0,
          lastErrorCode: null,
          lastAttemptAt: null,
          nextAttemptAt: createdAt,
          leaseToken: identity.leaseToken,
          leaseExpiresAt: new Date(
            createdAt.getTime() + receiptMaintenanceLeaseMs
          ),
          completedAt: null,
          deadLetteredAt: null,
          createdAt,
          updatedAt: createdAt
        }
      },
      { upsert: true, runValidators: true, timestamps: false }
    );
  } catch {
    throw new ApiError(
      500,
      "PROCUREMENT_RECEIPT_RECONCILIATION_UNTRACKED",
      "Receipt reconciliation could not be scheduled safely."
    );
  }
}

async function closeReceiptReconciliationJob(
  identity: ReceiptReconciliationIdentity,
  resolution: "committed" | "aborted",
  cleanupStatus: "deleted" | "scheduled" | null,
  completedAt: Date
): Promise<void> {
  await ProcurementReceiptReconciliationJobModel.updateOne(
    {
      projectId: identity.projectId,
      idempotencyKey: identity.idempotencyKey,
      contentSha256: identity.contentSha256,
      storageReference: identity.storageReference,
      status: "pending",
      leaseToken: identity.leaseToken
    },
    {
      $set: {
        status: resolution,
        cleanupStatus,
        lastErrorCode: null,
        completedAt,
        leaseToken: null,
        leaseExpiresAt: null,
        updatedAt: completedAt
      }
    },
    { runValidators: true, timestamps: false }
  );
}

function receiptReconciliationIdentity(
  projectId: string,
  idempotencyKey: string,
  receipt: StoredReceiptIdentity
): ReceiptReconciliationIdentity {
  return {
    projectId,
    idempotencyKey,
    contentSha256: receipt.sha256,
    sizeBytes: receipt.sizeBytes,
    storageReference: receipt.reference,
    leaseToken: `request-${randomUUID()}`
  };
}

async function consumeReceiptReconciliationIntent(
  identity: ReceiptReconciliationIdentity,
  resolution: "committed" | "aborted",
  completedAt: Date,
  session: ClientSession
): Promise<void> {
  const consumed = await ProcurementReceiptReconciliationJobModel.findOneAndUpdate(
    {
      projectId: identity.projectId,
      idempotencyKey: identity.idempotencyKey,
      contentSha256: identity.contentSha256,
      storageReference: identity.storageReference,
      status: "pending",
      leaseToken: identity.leaseToken
    },
    {
      $set: {
        status: resolution,
        cleanupStatus: null,
        lastErrorCode: null,
        completedAt,
        leaseToken: null,
        leaseExpiresAt: null,
        updatedAt: completedAt
      }
    },
    {
      returnDocument: "after",
      runValidators: true,
      timestamps: false,
      session
    }
  ).lean();
  if (!consumed) {
    throw new ApiError(
      409,
      "PROCUREMENT_RECEIPT_INTENT_LOST",
      "Receipt ownership changed before the expense could be recorded."
    );
  }
}

async function probeReceiptReconciliationJob(
  job: Row
): Promise<"committed" | "redundant" | "not_found" | "conflict"> {
  return procurementSnapshotRead(async (session) => {
    const entries = await FinanceLedgerEntryModel.find({
      projectId: String(job.projectId),
      idempotencyKey: String(job.idempotencyKey)
    }).limit(2).session(session).lean();
    if (entries.length === 0) return "not_found";
    if (entries.length !== 1) return "conflict";
    const entry = entries[0]!;
    const documents = await FinanceEntryDocumentModel.find({
      entryId: String(entry._id),
      projectId: String(job.projectId)
    }).select("+storageReference +sha256").limit(2).session(session).lean();
    if (documents.length !== 1) return "conflict";
    const document = documents[0]!;
    if (
      entry.type !== "direct_spend" ||
      entry.expenseClass !== "procurement" ||
      entry.status !== "posted" ||
      String(document.sha256) !== String(job.contentSha256) ||
      Number(document.sizeBytes) !== Number(job.sizeBytes)
    ) return "conflict";
    return String(document.storageReference) === String(job.storageReference)
      ? "committed"
      : "redundant";
  });
}

function emptyReceiptMaintenanceResult(): ProcurementReceiptMaintenanceResult {
  return { claimed: 0, completed: 0, retried: 0, deadLettered: 0 };
}

function receiptMaintenanceLimit(value: number | undefined): number {
  if (value === undefined) return receiptMaintenanceDefaultLimit;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("Receipt maintenance limit must be a positive integer.");
  }
  return Math.min(value, receiptMaintenanceMaximumLimit);
}

function receiptMaintenanceLeaseDuration(value: number | undefined): number {
  if (value === undefined) return receiptMaintenanceLeaseMs;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("Receipt maintenance lease duration must be positive.");
  }
  return value;
}

function receiptMaintenanceNextAttempt(attemptedAt: Date, attempts: number): Date {
  const exponent = Math.max(0, Math.min(attempts - 1, 20));
  const delay = Math.min(
    receiptMaintenanceBaseBackoffMs * (2 ** exponent),
    receiptMaintenanceMaximumBackoffMs
  );
  return new Date(attemptedAt.getTime() + delay);
}

function receiptMaintenanceLeaseLost(): never {
  throw new Error("Procurement receipt maintenance lease was lost.");
}

function storageErrorCode(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code).toUpperCase()
    : "STORAGE_DELETE_FAILED";
  return /^[A-Z0-9_]{1,64}$/u.test(code) ? code : "STORAGE_DELETE_FAILED";
}

function maintenanceErrorCode(error: unknown): string {
  if (error instanceof ApiError) return storageErrorCode({ code: error.code });
  return storageErrorCode(error);
}

function storedRupeesToPaise(value: unknown): number {
  try {
    if (typeof value !== "number") procurementLineageConflict();
    return rupeesToPaise(value);
  } catch {
    procurementLineageConflict();
  }
}

function requiredStoredText(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) procurementLineageConflict();
  return value.trim();
}

function optionalStoredText(value: unknown): string | undefined {
  return value == null ? undefined : requiredStoredText(value);
}

function optionalStoredEnum<const T extends string>(
  value: unknown,
  options: readonly T[]
): T | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string" || !options.includes(value as T)) procurementLineageConflict();
  return value as T;
}

function optionalStoredPositiveInteger(value: unknown): number | undefined {
  if (value == null) return undefined;
  if (!Number.isSafeInteger(value) || Number(value) < 1) procurementLineageConflict();
  return Number(value);
}

function optionalStoredScale(value: unknown): number | undefined {
  if (value == null) return undefined;
  if (!Number.isSafeInteger(value) || Number(value) < 0 || Number(value) > 3) procurementLineageConflict();
  return Number(value);
}

function optionalStoredAmountPaise(value: unknown): number | null {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || Number(value) < 0) procurementLineageConflict();
  return Number(value);
}

function requiredText(
  value: unknown,
  field: string,
  maximum: number,
  minimum = 1
): string {
  if (typeof value !== "string") {
    throw validationError(field, `Enter ${field}.`);
  }
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw validationError(field, `Enter ${field} using ${minimum}-${maximum} characters.`);
  }
  return normalized;
}

function optionalText(
  value: unknown,
  field: string,
  maximum: number
): string | null {
  if (value == null || value === "") return null;
  return requiredText(value, field, maximum);
}

function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function validDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(value as never);
  if (Number.isNaN(date.getTime())) financeStateCorrupt();
  return date;
}

function firstDuplicate(values: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return null;
}

async function procurementSnapshotRead<T>(
  operation: (session: ClientSession) => Promise<T>
): Promise<T> {
  const result = await mongoose.connection.transaction(operation, {
    readConcern: { level: "snapshot" },
    readPreference: "primary"
  });
  if (result === undefined) financeStateCorrupt();
  return result;
}

function validationError(field: string, message: string): ApiError {
  return new ApiError(
    400,
    "VALIDATION_ERROR",
    "Request validation failed.",
    { [field]: message }
  );
}

function forbidden(): never {
  throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "Resource not found.");
}

function procurementLineageConflict(): never {
  throw new ApiError(
    409,
    "PROCUREMENT_APPROVAL_SOURCE_CONFLICT",
    "The procurement workspace does not match one immutable approved Estimate."
  );
}

async function assertCurrentQuotationProcurementSource(estimate: Row, session: ClientSession): Promise<CurrentQuotationApproval | null> {
  if (estimate.estimation?.workflowVersion !== 3) return null;
  const approval = await resolveCurrentQuotationApproval(estimate, session);
  if (!approval.currentQuotationApproved || !approval.currentQuotationApproval) procurementLineageConflict();
  return approval.currentQuotationApproval;
}

function financeStateCorrupt(): never {
  throw new ApiError(
    500,
    "FINANCE_STATE_INVALID",
    "The stored project finance state is invalid."
  );
}

export function procurementPreparationProjectFilter(): Row {
  return { $or: [{ status: "active" }, { status: "planning", estimationWorkflowVersion: { $in: [2, 3] } }] };
}
export function procurementPreparationProjectAllowed(project: Row | null): boolean {
  return !!project && (project.status === "active" || project.status === "planning" && [2, 3].includes(project.estimationWorkflowVersion));
}
function procurementEstimateEligibilityFilter(): Row {
  return { status: "client_approved", $or: [{ "estimation.workflowVersion": { $in: [2, 3] }, "estimation.preApproval.reviewRoundId": { $type: "string" } },
    { "estimation.workflowVersion": { $nin: [2, 3] }, designPlanStatus: "approved" }] };
}
function procurementEstimateEligible(estimate: Row): boolean {
  return estimate.status === "client_approved" && (isCollaborativeEstimate(estimate)
    ? !!estimate.estimation.preApproval : estimate.designPlanStatus === "approved");
}
function collaborativeProcurementSnapshot(estimate: Row, frozen: Awaited<ReturnType<typeof resolveEstimationPreparationSource>>): ApprovedProcurementSnapshot {
  const snapshot = frozen.snapshot;
  const baseline = projectFinanceBaseline({ subtotalRupees: snapshot.subtotal, gstRupees: snapshot.gst, totalRupees: snapshot.total,
    subtotalPaise: snapshot.subtotalPaise, gstPaise: snapshot.gstPaise, totalPaise: snapshot.totalPaise, roundOffPaise: snapshot.roundOffPaise });
  const allLineItems = approvedSnapshotLines(snapshot.lineItems, String(estimate._id), frozen.source.estimateVersion);
  const design = estimate.designPlanStatus === "approved" && Number.isSafeInteger(estimate.designPlanVersion) &&
    estimate.designPlanVersion > 0 && estimate.designPlanApprovedAt && estimate.designPlanApprovedById
    ? { designPlanVersion: Number(estimate.designPlanVersion), occurredAt: validDate(estimate.designPlanApprovedAt),
      openedById: requiredStoredText(estimate.designPlanApprovedById) } : null;
  return { preparationSource: frozen.source, estimateId: frozen.source.estimateId, estimateVersion: frozen.source.estimateVersion,
    estimateReviewRoundId: frozen.source.estimateReviewRoundId, designPlanVersion: design?.designPlanVersion ?? 0,
    designPlanApprovedAt: design?.occurredAt ?? null, designPlanApprovedById: design?.openedById ?? null,
    subtotalRupees: baseline.approvedSubtotalPaise / 100, gstRupees: baseline.approvedGstPaise / 100,
    totalRupees: baseline.approvedContractTotalPaise / 100, subtotalPaise: baseline.approvedSubtotalPaise,
    gstPaise: baseline.approvedGstPaise, totalPaise: baseline.approvedContractTotalPaise,
    ...(baseline.approvedRoundOffPaise === undefined ? {} : { roundOffPaise: baseline.approvedRoundOffPaise }),
    allLineItems, lineItems: allLineItems.filter((line): line is ApprovedProcurementLine => line.included && line.amountPaise !== null),
    mainBasketClassifications: approvedMainBasketClassifications(snapshot) };
}
