import { recordedEstimateRequest } from "./estimate-change-request.js";
import { estimatePmcPaymentsAreValid, readEstimatePmcPaymentSplit, readEstimatePmcPaymentSummary } from "../domain/estimate-pmc-payment-split.js";
import { estimateTotalsReconcile } from "../domain/estimate-total-rounding.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS, readEstimateComponentPricing } from "../domain/estimate-component-pricing.js";
import { estimateDimensionSnapshotFields, estimateDimensionSnapshotValid } from "../domain/estimate-dimension-snapshot.js";
import { effectiveCommercialStatus, isQuotationEstimate } from "../domain/estimation-lifecycle.js";
import { estimateProposalSchema } from "../domain/estimate-proposal.js";
import type { EstimatePricingMode, EstimateRateSource } from "../domain/estimate-mode-pricing.js";
import type { KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import type mongoose from "mongoose";

import {
  type ConfiguredEstimateSourceItemStatus,
  type ConfiguredEstimateSourceRevisionStatus,
  type EstimateClientReviewDetail,
  type EstimateClientReviewListItem,
  type EstimateClientReviewSnapshot,
  type EstimateClientReviewStatus,
  type EstimateClientReviewSummary,
  type EstimateClientFeedback,
  type ReviewAssignee,
  type StoredDownload
} from "../domain/estimate-client-review.js";
import { normalizeEmail } from "../domain/email.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientResponseProofModel } from "../models/EstimateClientResponseProof.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectAccessGrantModel } from "../models/ProjectAccessGrant.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import type { PageResult, PaginationInput } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import type { EstimateClientReviewStorage } from "./estimate-client-review-storage.js";
import { presentClientEstimateWithVisibility } from "./estimate-client-presentation.js";
import { createClientQuotationProjectionService, type ClientQuotationProjectionService } from "./client-quotation-projection.service.js";
import type { ClientQuotationRenditionService, ClientQuotationRenditionRound } from "./client-quotation-rendition.service.js";

type Pipeline = Record<string, unknown>[];
type Row = Record<string, unknown>;

export interface EstimateClientReviewService {
  listClientEstimates(actor: PublicUser, estimateId?: string): Promise<Record<string, any>[]>;
  currentClientFeedbackForEstimate(actor: PublicUser, estimateId: string, authorizedEstimate?: Row): Promise<EstimateClientFeedback | null>;
  resolveReviewAssignee(
    projectId: string | null,
    session: mongoose.ClientSession
  ): Promise<ReviewAssignee>;
  currentSummaryForEstimate(
    actor: PublicUser,
    estimateId: string
  ): Promise<EstimateClientReviewSummary | null>;
  currentRoundForClientEstimate(
    actor: PublicUser,
    estimateId: string
  ): Promise<{ id: string; version: number } | null>;
  list(
    actor: PublicUser,
    filters: { status?: EstimateClientReviewStatus },
    pagination: PaginationInput
  ): Promise<PageResult<EstimateClientReviewListItem>>;
  detail(actor: PublicUser, roundId: string): Promise<EstimateClientReviewDetail>;
  readPdf(actor: PublicUser, roundId: string): Promise<StoredDownload>;
  readClientPdf(actor: PublicUser, roundId: string): Promise<StoredDownload>;
  readProof(actor: PublicUser, roundId: string): Promise<StoredDownload>;
  requireDecisionScope(
    actor: PublicUser,
    roundId: string,
    session?: mongoose.ClientSession
  ): Promise<void>;
  requireRetryScope(
    actor: PublicUser,
    estimateId: string,
    roundId: string
  ): Promise<void>;
}

export function createEstimateClientReviewService(input: {
  storage: EstimateClientReviewStorage;
  projection?: ClientQuotationProjectionService;
  renditions?: ClientQuotationRenditionService;
}): EstimateClientReviewService {
  const projection = input.projection ?? createClientQuotationProjectionService();
  async function listClientEstimates(actor: PublicUser, estimateId?: string): Promise<Record<string, any>[]> {
    if (!["client", "super_admin"].includes(actor.role)) notFound();
    const rows = await aggregateRows(EstimateModel, [
      ...(estimateId ? [{ $match: { _id: estimateId } }] : []),
      ...activeActorStages(actor, "activeActor", actor.role === "client"
        ? { emailNormalized: normalizeEmail(actor.email) } : {}),
      { $lookup: {
        from: LeadModel.collection.name, localField: "leadId", foreignField: "_id", as: "leadRows"
      } },
      { $set: { clientLead: { $arrayElemAt: ["$leadRows", 0] } } },
      { $match: { "clientLead._id": { $exists: true } } },
      ...(actor.role === "client" ? clientProjectMembershipStages("activeActor") : []),
      ...(actor.role === "client" ? [{ $match: { $expr: { $eq: [
        { $toLower: { $trim: { input: "$clientLead.clientEmail" } } }, normalizeEmail(actor.email)
      ] } } }] : []),
      { $lookup: {
        from: EstimateClientReviewRoundModel.collection.name,
        let: { currentEstimateId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$estimateId", "$$currentEstimateId"] } } },
          { $sort: { sendGeneration: -1, _id: 1 } }, { $limit: 1 }
        ], as: "publishedRounds"
      } },
      { $lookup: { from: EstimateClientReviewRoundModel.collection.name,
        let: { preRoundId: "$estimation.preApproval.reviewRoundId", currentEstimateId: "$_id" },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ["$_id", "$$preRoundId"] }, { $eq: ["$estimateId", "$$currentEstimateId"] }] }, status: "approved", decision: "approve" } }],
        as: "preApprovedRounds"
      } },
      { $sort: { updatedAt: -1, _id: 1 } }
    ]);
    const result: Record<string, any>[] = [];
    for (const row of rows) {
      const value = await presentClientEstimateWithVisibility(projection, actor, row, recordField(row, "clientLead"), arrayField(row, "publishedRounds")[0] ?? null, row.clientProject as Record<string, any> | undefined,
        arrayField(row, "preApprovedRounds")[0] ?? null);
      if (value) result.push(value);
    }
    return result;
  }

  async function currentClientFeedbackForEstimate(actor: PublicUser, estimateId: string, authorizedEstimate?: Row): Promise<EstimateClientFeedback | null> {
    await requireEstimateReader(actor, estimateId);
    const rounds = await aggregateRows(EstimateClientReviewRoundModel, [
      { $match: { estimateId } }, { $sort: { sendGeneration: -1, _id: 1 } }, { $limit: 1 },
      { $project: { _id: 1, leadId: 1, projectId: 1, status: 1, decision: 1, decisionNote: 1, decidedAt: 1 } }
    ]);
    if (rounds[0]) {
      const round = rounds[0];

      const estimate = authorizedEstimate ?? await EstimateModel.findById(estimateId).lean();
      if (!estimate || String(estimate.leadId) !== String(round.leadId) ||
        (estimate.projectId != null && round.projectId != null && estimate.projectId !== round.projectId)) return null;
      const routed = recordedEstimateRequest(estimate, round);
      if (routed) {
        if (actor.role !== "super_admin" && actor.role !== routed.recipientRole) return null;
        if (actor.role === "designer" && !await ProjectModel.exists({ _id: estimate.projectId,
          ...(isQuotationEstimate(estimate) ? { primaryDesignerId: actor.id } : { assignedDesignerIds: actor.id }) })) return null;
        return { note: String(routed.note), occurredAt: isoField(routed, "occurredAt"), reviewRoundId: stringField(round, "_id") };
      }
      if (round.status !== "changes_requested" || round.decision !== "request_changes") return null;
      return { note: typeof round.decisionNote === "string" ? round.decisionNote : "",
        occurredAt: isoField(round, "decidedAt"), reviewRoundId: stringField(round, "_id") };
    }
    const estimate = authorizedEstimate ?? await EstimateModel.findById(estimateId).lean() as Record<string, any> | null;
    if (!estimate || !["client_changes_requested", "draft", "pending_manager_assignment", "pending_designer_approval", "designer_changes_requested", "ready_for_client"].includes(effectiveCommercialStatus(estimate))) return null;
    const review = [...(estimate.reviews ?? [])].reverse().find((item: Record<string, unknown>) => item.action === "client_changes_requested");
    return review ? { note: String(review.note ?? ""), occurredAt: isoField(review, "occurredAt"), reviewRoundId: null } : null;
  }

  async function resolveReviewAssignee(
    projectId: string | null,
    session: mongoose.ClientSession
  ): Promise<ReviewAssignee> {
    if (projectId !== null) {
      const initiators = await aggregateWithSession(
        ProjectAccessGrantModel,
        [
          {
            $match: {
              projectId,
              module: "projects",
              source: "admin_initiator",
              active: true
            }
          },
          {
            $lookup: {
              from: UserModel.collection.name,
              let: { adminId: "$userId" },
              pipeline: [
                {
                  $match: {
                    $expr: { $eq: ["$_id", "$$adminId"] },
                    role: { $in: ["admin", "super_admin"] },
                    active: true, deletedAt: null
                  }
                },
                { $project: { _id: 1 } },
                { $limit: 1 }
              ],
              as: "eligibleAdmins"
            }
          },
          { $match: { "eligibleAdmins.0": { $exists: true } } },
          { $project: { _id: 0, assignedAdminId: "$userId" } },
          { $limit: 2 }
        ],
        session
      );
      if (initiators.length > 1) assignmentConflict();
      if (initiators.length === 1) {
        return {
          assignedAdminId: stringField(initiators[0], "assignedAdminId"),
          source: "admin_initiator"
        };
      }
    }

    const superAdmins = await aggregateWithSession(
      UserModel,
      [
        { $match: { role: "super_admin", active: true, deletedAt: null } },
        { $project: { _id: 1 } },
        { $limit: 1 }
      ],
      session
    );
    if (!superAdmins.length) assignmentInvariant();
    return {
      assignedAdminId: null,
      source: "super_admin_fallback"
    };
  }

  async function currentSummaryForEstimate(
    actor: PublicUser,
    estimateId: string
  ): Promise<EstimateClientReviewSummary | null> {
    await requireEstimateReader(actor, estimateId);
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      { $match: { estimateId } },
      { $sort: { sendGeneration: -1, _id: 1 } },
      { $limit: 1 },
      {
        $project: {
          _id: 0,
          id: "$_id",
          sendGeneration: 1,
          estimateVersion: 1,
          version: 1,
          deliveryStatus: 1,
          deliveryAttemptCount: 1,
          portalAvailableAt: 1,
          deliveredAt: 1,
          status: 1
        }
      }
    ]);
    return rows[0] ? mapSummary(rows[0]) : null;
  }

  async function currentRoundForClientEstimate(
    actor: PublicUser,
    estimateId: string
  ): Promise<{ id: string; version: number } | null> {
    if (actor.role !== "client") notFound();
    await requireClientEstimateReader(actor, estimateId);
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      { $match: { estimateId } },
      { $sort: { sendGeneration: -1, _id: 1 } },
      { $limit: 1 },
      ...activeActorStages(actor, "clientActor", {
        emailNormalized: normalizeEmail(actor.email)
      }),
      ...clientLeadScopeStages("clientActor", false),
      {
        $project: {
          _id: 0,
          id: "$_id",
          version: 1,
          scopeMatches: {
            $and: [
              {
                $eq: [
                  "$recipientEmailNormalized",
                  "$clientActor.emailNormalized"
                ]
              },
              {
                $eq: [
                  "$clientLead.clientEmailNormalized",
                  "$clientActor.emailNormalized"
                ]
              }
            ]
          }
        }
      }
    ]);
    if (!rows[0]) return null;
    if (!booleanField(rows[0], "scopeMatches")) notFound();
    return {
      id: stringField(rows[0], "id"),
      version: numberField(rows[0], "version")
    };
  }

  async function list(
    actor: PublicUser,
    filters: { status?: EstimateClientReviewStatus },
    pagination: PaginationInput
  ): Promise<PageResult<EstimateClientReviewListItem>> {
    const pipeline = roundScopePipeline(actor, {
      ...(filters.status ? { status: filters.status } : {})
    });
    pipeline.push({
      $facet: {
        items: [
          {
            $set: {
              pendingRank: {
                $cond: [{ $eq: ["$status", "pending"] }, 0, 1]
              }
            }
          },
          { $sort: { pendingRank: 1, createdAt: -1, _id: 1 } },
          { $skip: pagination.offset },
          { $limit: pagination.limit },
          ...roundPresentationStages(false)
        ],
        count: [{ $count: "total" }]
      }
    });
    const [page] = await aggregateRows(EstimateClientReviewRoundModel, pipeline);
    const result = page ?? {};
    const items = arrayField(result, "items").map(mapListItem);
    const countRows = arrayField(result, "count");
    return {
      items,
      total: countRows[0] ? numberField(countRows[0], "total") : 0
    };
  }

  async function detail(
    actor: PublicUser,
    roundId: string
  ): Promise<EstimateClientReviewDetail> {
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      ...roundScopePipeline(actor, { _id: roundId }),
      ...roundPresentationStages(true)
    ]);
    if (!rows[0]) notFound();
    return mapDetail(rows[0]);
  }

  async function readPdf(
    actor: PublicUser,
    roundId: string
  ): Promise<StoredDownload> {
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      ...roundScopePipeline(actor, { _id: roundId }),
      {
        $project: {
          _id: 0,
          storageReference: "$pdfStorageReference",
          filename: "$pdfFilename",
          mimeType: "$pdfMimeType"
        }
      }
    ]);
    return readAuthorizedDownload(rows[0]);
  }

  async function readClientPdf(
    actor: PublicUser,
    roundId: string
  ): Promise<StoredDownload> {
    if (!["client", "super_admin"].includes(actor.role)) notFound();
    if (actor.role === "super_admin") {
      const rows = await aggregateRows(EstimateClientReviewRoundModel, [
        ...roundScopePipeline(actor, { _id: roundId }),
        { $project: { _id: 1, estimateId: 1, estimateVersion: 1, recipientEmail: 1, estimateSnapshot: 1 } }
      ]);
      return readClientRendition(rows[0]);
    }
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      { $match: { _id: roundId } },
      ...activeActorStages(actor, "clientActor", {
        emailNormalized: normalizeEmail(actor.email)
      }),
      ...clientLeadScopeStages("clientActor"),
      {
        $match: {
          $expr: {
            $eq: ["$recipientEmailNormalized", "$clientActor.emailNormalized"]
          }
        }
      },
      {
        $lookup: {
          from: EstimateClientReviewRoundModel.collection.name,
          let: { currentEstimateId: "$estimateId" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$estimateId", "$$currentEstimateId"] }
              }
            },
            { $sort: { sendGeneration: -1, _id: 1 } },
            { $limit: 1 },
            { $project: { _id: 1 } }
          ],
          as: "latestRounds"
        }
      },
      { $set: { latestRound: { $arrayElemAt: ["$latestRounds", 0] } } },
      { $match: { $expr: { $or: [{ $eq: ["$latestRound._id", "$_id"] }, { $in: ["$phase", ["pre", "post"]] }] } } },
      {
        $project: {
          _id: 1,
          estimateId: 1,
          estimateVersion: 1,
          recipientEmail: 1,
          estimateSnapshot: 1
        }
      }
    ]);
    return readClientRendition(rows[0]);
  }

  async function readClientRendition(row: Row | undefined): Promise<StoredDownload> {
    if (!row) notFound();
    if (!input.renditions) throw new ApiError(503, "QUOTATION_RENDITION_UNAVAILABLE", "The client quotation document is temporarily unavailable.");
    return input.renditions.readForRound(row as unknown as ClientQuotationRenditionRound);
  }

  async function readProof(
    actor: PublicUser,
    roundId: string
  ): Promise<StoredDownload> {
    const scope = proofReaderScopePipeline(actor, roundId);
    const rows = await aggregateRows(EstimateClientReviewRoundModel, [
      ...scope,
      {
        $lookup: {
          from: EstimateClientResponseProofModel.collection.name,
          let: { scopedRoundId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$reviewRoundId", "$$scopedRoundId"] }
              }
            },
            {
              $project: {
                _id: 0,
                storageReference: 1,
                filename: "$originalFilename",
                mimeType: 1
              }
            },
            { $limit: 1 }
          ],
          as: "proofRows"
        }
      },
      { $set: { proof: { $arrayElemAt: ["$proofRows", 0] } } },
      { $match: { "proof.storageReference": { $type: "string" } } },
      {
        $project: {
          _id: 0,
          storageReference: "$proof.storageReference",
          filename: "$proof.filename",
          mimeType: "$proof.mimeType"
        }
      }
    ]);
    return readAuthorizedDownload(rows[0]);
  }

  async function requireDecisionScope(
    actor: PublicUser,
    roundId: string,
    session?: mongoose.ClientSession
  ): Promise<void> {
    const rows = await aggregateWithOptionalSession(
      EstimateClientReviewRoundModel,
      [
        ...roundScopePipeline(actor, { _id: roundId }),
        { $project: { _id: 1 } },
        { $limit: 1 }
      ],
      session
    );
    if (!rows[0]) notFound();
  }

  async function requireRetryScope(
    actor: PublicUser,
    estimateId: string,
    roundId: string
  ): Promise<void> {
    if (!["estimator_sales", "designer", "super_admin"].includes(actor.role)) notFound();
    const estimateMatch: Row = { _id: estimateId };
    if (actor.role === "estimator_sales") estimateMatch.ownerId = actor.id;
    if (actor.role === "designer") Object.assign(estimateMatch, { "estimation.workflowVersion": { $in: [2, 3] }, "estimation.phase": "post", designPlanDesignerId: actor.id });
    const rows = await aggregateRows(EstimateModel, [
      { $match: estimateMatch },
      ...activeActorStages(actor, "activeActor"),
      {
        $lookup: {
          from: EstimateClientReviewRoundModel.collection.name,
          let: {
            estimateId: "$_id",
            roundId: { $literal: roundId }
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$roundId"] },
                    { $eq: ["$estimateId", "$$estimateId"] }
                  ]
                }
              }
            },
            { $project: { _id: 1 } },
            { $limit: 1 }
          ],
          as: "retryRounds"
        }
      },
      { $match: { "retryRounds.0": { $exists: true } } },
      { $project: { _id: 1 } },
      { $limit: 1 }
    ]);
    if (!rows[0]) notFound();
  }

  async function requireEstimateReader(
    actor: PublicUser,
    estimateId: string
  ): Promise<void> {
    if (!["estimator_sales", "designer", "super_admin"].includes(actor.role)) notFound();
    const match: Row = { _id: estimateId };
    if (actor.role === "estimator_sales") match.ownerId = actor.id;
    if (actor.role === "designer") Object.assign(match, { "estimation.workflowVersion": { $in: [2, 3] }, "estimation.phase": "post", designPlanDesignerId: actor.id });
    const rows = await aggregateRows(EstimateModel, [
      { $match: match },
      ...activeActorStages(actor, "activeActor"),
      { $project: { _id: 1 } },
      { $limit: 1 }
    ]);
    if (!rows[0]) notFound();
  }

  async function requireClientEstimateReader(
    actor: PublicUser,
    estimateId: string
  ): Promise<void> {
    const rows = await aggregateRows(EstimateModel, [
      { $match: { _id: estimateId } },
      ...activeActorStages(actor, "clientActor", {
        emailNormalized: normalizeEmail(actor.email)
      }),
      {
        $lookup: {
          from: LeadModel.collection.name,
          let: { estimateLeadId: "$leadId" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$_id", "$$estimateLeadId"] }
              }
            },
            {
              $set: {
                clientEmailNormalized: {
                  $toLower: { $trim: { input: "$clientEmail" } }
                }
              }
            },
            {
              $match: {
                clientEmailNormalized: normalizeEmail(actor.email)
              }
            },
            { $project: { _id: 1, projectId: 1 } },
            { $limit: 1 }
          ],
          as: "clientLeadRows"
        }
      },
      { $match: { "clientLeadRows.0": { $exists: true } } },
      { $set: { clientLead: { $arrayElemAt: ["$clientLeadRows", 0] } } },
      ...clientProjectMembershipStages("clientActor"),
      { $project: { _id: 1 } },
      { $limit: 1 }
    ]);
    if (!rows[0]) notFound();
  }

  async function readAuthorizedDownload(row: Row | undefined): Promise<StoredDownload> {
    if (!row) notFound();
    const storageReference = stringField(row, "storageReference");
    const filename = stringField(row, "filename");
    const mimeType = stringField(row, "mimeType") as StoredDownload["mimeType"];
    const bytes = await input.storage.read(storageReference);
    return { filename, mimeType, bytes };
  }

  return {
    listClientEstimates,
    currentClientFeedbackForEstimate,
    resolveReviewAssignee,
    currentSummaryForEstimate,
    currentRoundForClientEstimate,
    list,
    detail,
    readPdf,
    readClientPdf,
    readProof,
    requireDecisionScope,
    requireRetryScope
  };
}

function roundScopePipeline(actor: PublicUser, initialMatch: Row): Pipeline {
  if (actor.role === "super_admin") {
    return [
      { $match: initialMatch },
      ...activeActorStages(actor, "activeActor")
    ];
  }
  if (actor.role !== "admin") notFound();
  return [
    {
      $match: {
        ...initialMatch,
        assignedAdminId: actor.id,
        projectId: { $type: "string" }
      }
    },
    ...activeActorStages(actor, "activeActor"),
    {
      $lookup: {
        from: ProjectAccessGrantModel.collection.name,
        let: { roundProjectId: "$projectId" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$projectId", "$$roundProjectId"] },
              userId: actor.id,
              source: "admin_initiator",
              module: "projects",
              active: true
            }
          },
          { $project: { _id: 1 } },
          { $limit: 1 }
        ],
        as: "currentInitiatorGrants"
      }
    },
    { $match: { "currentInitiatorGrants.0": { $exists: true } } }
  ];
}

function proofReaderScopePipeline(actor: PublicUser, roundId: string): Pipeline {
  if (actor.role === "admin" || actor.role === "super_admin") {
    return roundScopePipeline(actor, { _id: roundId });
  }
  if (actor.role !== "estimator_sales") notFound();
  return [
    { $match: { _id: roundId } },
    ...activeActorStages(actor, "activeActor"),
    {
      $lookup: {
        from: EstimateModel.collection.name,
        let: { roundEstimateId: "$estimateId" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", "$$roundEstimateId"] },
              ownerId: actor.id
            }
          },
          { $project: { _id: 1 } },
          { $limit: 1 }
        ],
        as: "ownedEstimates"
      }
    },
    { $match: { "ownedEstimates.0": { $exists: true } } }
  ];
}

// Inside publication, this is the latest round. Reuse the client PDF scope.
export async function portalRecipientEligible(roundId: string, session: mongoose.ClientSession) {
  const rows = await aggregateWithOptionalSession(EstimateClientReviewRoundModel, [
    { $match: { _id: roundId } },
    { $lookup: { from: UserModel.collection.name, localField: "recipientEmailNormalized", foreignField: "emailNormalized",
      pipeline: [{ $match: { role: "client", active: true, deletedAt: null } }, { $project: { emailNormalized: 1 } }],
      as: "clientActor" } },
    { $unwind: "$clientActor" },
    ...clientLeadScopeStages("clientActor"),
    { $project: { _id: 1 } }, { $limit: 1 }
  ], session);
  return rows.length > 0;
}

function activeActorStages(
  actor: PublicUser,
  alias: string,
  extraMatch: Row = {}
): Pipeline {
  return [
    {
      $lookup: {
        from: UserModel.collection.name,
        let: { actorId: { $literal: actor.id } },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", "$$actorId"] },
              role: actor.role,
              active: true,
              deletedAt: null,
              ...extraMatch
            }
          },
          { $project: { _id: 1, emailNormalized: 1 } },
          { $limit: 1 }
        ],
        as: `${alias}Rows`
      }
    },
    { $set: { [alias]: { $arrayElemAt: [`$${alias}Rows`, 0] } } },
    { $match: { [`${alias}._id`]: { $exists: true } } }
  ];
}

function clientLeadScopeStages(
  clientAlias: string,
  requireMatch = true
): Pipeline {
  const stages: Pipeline = [
    {
      $lookup: {
        from: LeadModel.collection.name,
        let: { roundLeadId: "$leadId" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", "$$roundLeadId"] }
            }
          },
          {
            $set: {
              clientEmailNormalized: {
                $toLower: { $trim: { input: "$clientEmail" } }
              }
            }
          },
          { $project: { _id: 1, clientEmailNormalized: 1, projectId: 1 } },
          { $limit: 1 }
        ],
        as: "clientLeadRows"
      }
    },
    { $set: { clientLead: { $arrayElemAt: ["$clientLeadRows", 0] } } }
  ];
  if (requireMatch) {
    stages.push({
      $match: {
        $expr: {
          $eq: [
            "$clientLead.clientEmailNormalized",
            `$${clientAlias}.emailNormalized`
          ]
        }
      }
    });
  }
  stages.push(...clientProjectMembershipStages(clientAlias));
  return stages;
}

function clientProjectMembershipStages(clientAlias: string): Pipeline {
  return [
    { $set: { clientScopeProjectId: { $ifNull: ["$projectId", "$clientLead.projectId"] } } },
    { $lookup: { from: ProjectModel.collection.name, localField: "clientScopeProjectId", foreignField: "_id", as: "clientProjects" } },
    { $set: { clientProject: { $arrayElemAt: ["$clientProjects", 0] } } },
    { $match: { $expr: { $or: [
      { $and: [{ $or: [{ $eq: [{ $ifNull: ["$clientProject.clientId", null] }, null] }, { $eq: ["$clientProject.clientId", `$${clientAlias}._id`] }] },
        { $not: [{ $in: [{ $ifNull: ["$clientProject.estimationWorkflowVersion", 0] }, [2, 3]] }] }, { $not: [{ $in: [{ $ifNull: ["$estimation.workflowVersion", 0] }, [2, 3]] }] }, { $eq: [{ $ifNull: ["$phase", null] }, null] }] },
      { $and: [{ $in: ["$clientProject.estimationWorkflowVersion", [2, 3]] }, { $eq: ["$clientProject.clientId", `$${clientAlias}._id`] }, { $eq: ["$clientLead.projectId", "$projectId"] }] }
    ] } } }
  ];
}

function roundPresentationStages(includeDetail: boolean): Pipeline {
  const projection: Row = {
    _id: 0,
    id: "$_id",
    version: 1,
    sendGeneration: 1,
    project: {
      $cond: [
        { $eq: ["$projectId", null] },
        null,
        { id: "$project._id", name: "$project.name" }
      ]
    },
    client: {
      name: "$estimateSnapshot.clientName",
      email: "$recipientEmail"
    },
    estimate: {
      id: "$estimateId",
      version: "$estimateVersion",
      total: { $cond: [{ $eq: ["$estimateSnapshot.pmcPaymentSummary.version", 1] },
        { $divide: ["$estimateSnapshot.pmcPaymentSummary.customerTotalPayablePaise", 100] }, "$estimateSnapshot.total"] }
    },
    assignedAdmin: { $cond: [
      { $ne: [{ $ifNull: ["$assignedAdminId", null] }, null] },
      { id: "$assignedAdminId", name: "$assignedAdmin.name" }, null
    ] },
    deliveryStatus: 1,
    deliveryAttemptCount: 1,
    deliveryAttemptedAt: 1,
    deliveredAt: 1,
    status: 1,
    decision: 1,
    proofAvailable: { $ne: ["$proof", null] },
    createdAt: 1
  };
  if (includeDetail) {
    projection.estimateSnapshot = 1;
    projection.pdf = {
      filename: "$pdfFilename",
      mimeType: "$pdfMimeType",
      byteSize: "$pdfByteSize",
      sha256: "$pdfSha256"
    };
    projection.decisionSource = 1;
    projection.decisionNote = 1;
    projection.decidedBy = {
      $cond: [
        { $eq: [{ $type: "$decidedBy._id" }, "string"] },
        { id: "$decidedBy._id", name: "$decidedBy.name" },
        null
      ]
    };
    projection.decidedAt = 1;
  }
  return [
    {
      $lookup: {
        from: ProjectModel.collection.name,
        localField: "projectId",
        foreignField: "_id",
        pipeline: [{ $project: { _id: 1, name: 1 } }],
        as: "projectRows"
      }
    },
    {
      $lookup: {
        from: UserModel.collection.name,
        localField: "assignedAdminId",
        foreignField: "_id",
        pipeline: [{ $project: { _id: 1, name: 1 } }],
        as: "assignedAdminRows"
      }
    },
    {
      $lookup: {
        from: EstimateClientResponseProofModel.collection.name,
        let: { roundId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$reviewRoundId", "$$roundId"] } } },
          { $project: { _id: 1 } },
          { $limit: 1 }
        ],
        as: "proofRows"
      }
    },
    ...(includeDetail
      ? [
          {
            $lookup: {
              from: UserModel.collection.name,
              localField: "decidedById",
              foreignField: "_id",
              pipeline: [{ $project: { _id: 1, name: 1 } }],
              as: "decidedByRows"
            }
          }
        ]
      : []),
    {
      $set: {
        project: { $arrayElemAt: ["$projectRows", 0] },
        assignedAdmin: { $arrayElemAt: ["$assignedAdminRows", 0] },
        proof: { $arrayElemAt: ["$proofRows", 0] },
        ...(includeDetail
          ? { decidedBy: { $arrayElemAt: ["$decidedByRows", 0] } }
          : {})
      }
    },
    { $project: projection }
  ];
}

async function aggregateRows(
  model: { aggregate(pipeline: never[]): mongoose.Aggregate<unknown[]> },
  pipeline: Pipeline
): Promise<Row[]> {
  return (await model.aggregate(pipeline as never[]).exec()) as Row[];
}

async function aggregateWithSession(
  model: { aggregate(pipeline: never[]): mongoose.Aggregate<unknown[]> },
  pipeline: Pipeline,
  session: mongoose.ClientSession
): Promise<Row[]> {
  return (await model
    .aggregate(pipeline as never[])
    .session(session)
    .exec()) as Row[];
}

async function aggregateWithOptionalSession(
  model: { aggregate(pipeline: never[]): mongoose.Aggregate<unknown[]> },
  pipeline: Pipeline,
  session?: mongoose.ClientSession
): Promise<Row[]> {
  const aggregate = model.aggregate(pipeline as never[]);
  if (session) aggregate.session(session);
  return (await aggregate.exec()) as Row[];
}

function mapSummary(row: Row): EstimateClientReviewSummary {
  return {
    id: stringField(row, "id"),
    sendGeneration: numberField(row, "sendGeneration"),
    estimateVersion: numberField(row, "estimateVersion"),
    version: numberField(row, "version"),
    deliveryStatus: stringField(row, "deliveryStatus") as EstimateClientReviewSummary["deliveryStatus"],
    deliveryAttemptCount: numberField(row, "deliveryAttemptCount"),
    ...(row.portalAvailableAt ? { portalAvailableAt: nullableIsoField(row, "portalAvailableAt") } : {}),
    deliveredAt: nullableIsoField(row, "deliveredAt"),
    status: stringField(row, "status") as EstimateClientReviewStatus
  };
}

function mapListItem(row: Row): EstimateClientReviewListItem {
  const project = nullableRecordField(row, "project");
  const client = recordField(row, "client");
  const estimate = recordField(row, "estimate");
  const assignedAdmin = nullableRecordField(row, "assignedAdmin");
  return {
    id: stringField(row, "id"),
    version: numberField(row, "version"),
    sendGeneration: numberField(row, "sendGeneration"),
    project: project
      ? { id: stringField(project, "id"), name: stringField(project, "name") }
      : null,
    client: {
      name: stringField(client, "name"),
      email: stringField(client, "email")
    },
    estimate: {
      id: stringField(estimate, "id"),
      version: numberField(estimate, "version"),
      total: numberField(estimate, "total")
    },
    assignedAdmin: assignedAdmin ? {
      id: stringField(assignedAdmin, "id"),
      name: stringField(assignedAdmin, "name")
    } : null,
    deliveryStatus: stringField(row, "deliveryStatus") as EstimateClientReviewListItem["deliveryStatus"],
    deliveryAttemptCount: numberField(row, "deliveryAttemptCount"),
    deliveryAttemptedAt: nullableIsoField(row, "deliveryAttemptedAt"),
    deliveredAt: nullableIsoField(row, "deliveredAt"),
    status: stringField(row, "status") as EstimateClientReviewStatus,
    decision: nullableStringField(row, "decision") as EstimateClientReviewListItem["decision"],
    proofAvailable: booleanField(row, "proofAvailable"),
    createdAt: isoField(row, "createdAt")
  };
}

function mapDetail(row: Row): EstimateClientReviewDetail {
  const list = mapListItem(row);
  const pdf = recordField(row, "pdf");
  const decidedBy = nullableRecordField(row, "decidedBy");
  return {
    id: list.id,
    version: list.version,
    sendGeneration: list.sendGeneration,
    project: list.project,
    client: list.client,
    estimate: list.estimate,
    assignedAdmin: list.assignedAdmin,
    deliveryStatus: list.deliveryStatus,
    deliveryAttemptCount: list.deliveryAttemptCount,
    deliveryAttemptedAt: list.deliveryAttemptedAt,
    deliveredAt: list.deliveredAt,
    status: list.status,
    decision: list.decision,
    proofAvailable: list.proofAvailable,
    createdAt: list.createdAt,
    estimateSnapshot: mapSnapshot(recordField(row, "estimateSnapshot")),
    pdf: {
      filename: stringField(pdf, "filename"),
      mimeType: "application/pdf",
      byteSize: numberField(pdf, "byteSize"),
      sha256: stringField(pdf, "sha256")
    },
    decisionSource: nullableStringField(row, "decisionSource") as EstimateClientReviewDetail["decisionSource"],
    decisionNote: nullableStringField(row, "decisionNote"),
    decidedBy: decidedBy
      ? {
          id: stringField(decidedBy, "id"),
          name: stringField(decidedBy, "name")
        }
      : null,
    decidedAt: nullableIsoField(row, "decidedAt")
  };
}

function mapSnapshot(row: Row): EstimateClientReviewSnapshot {
  if (!estimatePmcPaymentsAreValid(row as any)) throw new Error("Published PMC payments do not reconcile.");
  if ([row.subtotalPaise, row.gstPaise, row.totalPaise, row.roundOffPaise].some(value => value !== undefined) &&
    !estimateTotalsReconcile(row)) throw new Error("Published estimate totals do not reconcile.");
  if (row.roundOffPaise !== undefined && (
    row.subtotal !== Number(row.subtotalPaise) / 100 || row.gst !== Number(row.gstPaise) / 100 ||
    row.total !== Number(row.totalPaise) / 100)) {
    throw new Error("Published estimate totals do not reconcile.");
  }
  return {
    ...(row.proposal === undefined ? {} : { proposal: estimateProposalSchema.parse(row.proposal) }),
    ...(row.pmcPaymentSummary === undefined ? {} : { pmcPaymentSummary: readEstimatePmcPaymentSummary(row.pmcPaymentSummary)! }),
    clientName: stringField(row, "clientName"),
    projectName: stringField(row, "projectName"),
    location: stringField(row, "location"),
    propertyType: stringField(row, "propertyType"),
    ...(Array.isArray(row.rooms) ? { rooms: row.rooms as Record<string, unknown>[] } : {}),
    ...(Array.isArray(row.scopes) ? { scopes: row.scopes as string[] } : {}),
    ...(row.bedroomCount === undefined ? {} : { bedroomCount: row.bedroomCount === null ? null : numberField(row, "bedroomCount") }),
    lineItems: arrayField(row, "lineItems").map((lineItem) => {
      if (!estimateDimensionSnapshotValid(lineItem)) throw new Error("Published dimensions or calculated quantity are invalid.");
      const common = {
        ...(lineItem.id === undefined ? {} : { id: nullableStringField(lineItem, "id") }),
        ...(lineItem.clientVisible === undefined ? {} : { clientVisible: booleanField(lineItem, "clientVisible") }),
        catalogueId: stringField(lineItem, "catalogueId"),
        roomName: stringField(lineItem, "roomName"),
        unit: stringField(lineItem, "unit"),
        quantity: numberField(lineItem, "quantity"),
        included: booleanField(lineItem, "included"),
      };
      return lineItem.source === "configuration" ? {
        ...common,
        source: "configuration" as const,
        ...(lineItem.itemType === undefined ? {} : { itemType: stringField(lineItem, "itemType") as "main_line" | "temporary" }),
        classification: lineItem.classification === "special" ? "special" as const : "standard" as const,
        ...(lineItem.modeTier === undefined ? {} : { modeTier: stringField(lineItem, "modeTier") as KnowledgeModeTier }),
        ...estimateDimensionSnapshotFields(lineItem),
        ...(lineItem.pricingMode === undefined ? {} : { pricingMode: stringField(lineItem, "pricingMode") as EstimatePricingMode }),
        ...(lineItem.pmcVendorPayable === undefined ? {} : { pmcVendorPayable: true as const }),
        ...(lineItem.pmcPaymentSplit === undefined ? {} : { pmcPaymentSplit: readEstimatePmcPaymentSplit(lineItem.pmcPaymentSplit)! }),
        ...(lineItem.rateSource === undefined ? {} : { rateSource: stringField(lineItem, "rateSource") as EstimateRateSource }),
        ...(lineItem.customizationType === undefined ? {} : { customizationType: lineItem.customizationType as "standard" | "custom" }),
        ...(lineItem.customCostApproval === undefined ? {} : { customCostApproval: lineItem.customCostApproval as import("../contracts/estimate-custom-costing.js").CustomCostApprovalReference }),
        ...(lineItem.selectedInHouseComponentIds === undefined ? {} : { selectedInHouseComponentIds: lineItem.selectedInHouseComponentIds as string[] }),
        ...(lineItem.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS ? { pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricing: readEstimateComponentPricing(lineItem.componentPricing)! } : {}),
        specification: null,
        rate: lineItem.rate === null ? null : numberField(lineItem, "rate"),
        amount: lineItem.amount === null ? null : numberField(lineItem, "amount"),
        roomId: stringField(lineItem, "roomId"),
        mainBasketId: stringField(lineItem, "mainBasketId"),
        subBasketId: lineItem.subBasketId === null ? null : stringField(lineItem, "subBasketId"),
        mainLineId: stringField(lineItem, "mainLineId"),
        revisionId: stringField(lineItem, "revisionId"),
        ...(lineItem.sourceItemStatus === undefined ? {} : { sourceItemStatus: stringField(lineItem, "sourceItemStatus") as ConfiguredEstimateSourceItemStatus }),
        ...(lineItem.sourceRevisionStatus === undefined ? {} : { sourceRevisionStatus: stringField(lineItem, "sourceRevisionStatus") as ConfiguredEstimateSourceRevisionStatus }),
        ...(lineItem.sourceItemVersion === undefined ? {} : { sourceItemVersion: numberField(lineItem, "sourceItemVersion") }),
        ...(lineItem.sourceRevisionVersion === undefined ? {} : { sourceRevisionVersion: numberField(lineItem, "sourceRevisionVersion") }),
        uomId: stringField(lineItem, "uomId"),
        ...(lineItem.uomCode === undefined ? {} : { uomCode: stringField(lineItem, "uomCode") }),
        ...(lineItem.uomDecimalScale === undefined ? {} : { uomDecimalScale: numberField(lineItem, "uomDecimalScale") }),
        mainBasketName: stringField(lineItem, "mainBasketName"),
        subBasketName: lineItem.subBasketName === null ? null : stringField(lineItem, "subBasketName"),
        mainLineName: stringField(lineItem, "mainLineName"),
        uomName: stringField(lineItem, "uomName"),
        ...(Array.isArray(lineItem.estimateNotes) ? { estimateNotes: [...lineItem.estimateNotes] as string[] } : {}),
        ratePaise: lineItem.ratePaise === null ? null : numberField(lineItem, "ratePaise"),
        amountPaise: lineItem.amountPaise === null ? null : numberField(lineItem, "amountPaise")
      } : {
        ...common,
        ...(lineItem.source === "legacy" ? { source: "legacy" as const } : {}),
        specification: stringField(lineItem, "specification"),
        rate: numberField(lineItem, "rate"),
        amount: numberField(lineItem, "amount")
      };
    }),
    subtotal: numberField(row, "subtotal"),
    gst: numberField(row, "gst"),
    total: numberField(row, "total"),
    ...(row.subtotalPaise === undefined ? {} : { subtotalPaise: numberField(row, "subtotalPaise") }),
    ...(row.gstPaise === undefined ? {} : { gstPaise: numberField(row, "gstPaise") }),
    ...(row.totalPaise === undefined ? {} : { totalPaise: numberField(row, "totalPaise") }),
    ...(row.roundOffPaise === undefined ? {} : { roundOffPaise: numberField(row, "roundOffPaise") }),
    ...(Array.isArray(row.selectedMainBasketIds) ? {
      selectedMainBasketIds: row.selectedMainBasketIds.map(String),
      selectedMainBasketClassifications: row.selectedMainBasketIds.map((id) => ({
        mainBasketId: String(id),
        classification: arrayField(row, "selectedMainBasketClassifications").some((entry) =>
          entry.mainBasketId === String(id) && entry.classification === "special") ? "special" as const : "standard" as const
      }))
    } : {})
  };
}

function recordField(row: Row, field: string): Row {
  const value = row[field];
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Row
    : {};
}

function nullableRecordField(row: Row, field: string): Row | null {
  return row[field] === null ? null : recordField(row, field);
}

function arrayField(row: Row, field: string): Row[] {
  const value = row[field];
  return Array.isArray(value)
    ? value.filter(
        (item): item is Row =>
          item !== null && typeof item === "object" && !Array.isArray(item)
      )
    : [];
}

function stringField(row: Row, field: string): string {
  return String(row[field]);
}

function nullableStringField(row: Row, field: string): string | null {
  return row[field] === null || row[field] === undefined
    ? null
    : String(row[field]);
}

function numberField(row: Row, field: string): number {
  return Number(row[field]);
}

function booleanField(row: Row, field: string): boolean {
  return Boolean(row[field]);
}

function isoField(row: Row, field: string): string {
  const value = row[field];
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableIsoField(row: Row, field: string): string | null {
  return row[field] === null || row[field] === undefined
    ? null
    : isoField(row, field);
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

function assignmentConflict(): never {
  throw new ApiError(
    409,
    "REVIEW_ASSIGNMENT_CONFLICT",
    "A review assignee could not be resolved."
  );
}

function assignmentInvariant(): never {
  throw new ApiError(
    500,
    "REVIEW_ASSIGNMENT_INVARIANT",
    "A review assignee could not be resolved."
  );
}
