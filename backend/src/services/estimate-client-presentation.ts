import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import { currentFurnitureVisitQuote } from "./furniture-visit-quotation.service.js";
import { clientEstimateRequestState } from "./estimate-change-request.js";
import { estimatePmcPaymentsAreValid, readEstimatePmcPaymentSplit, readEstimatePmcPaymentSummary } from "../domain/estimate-pmc-payment-split.js";
import { presentEstimateInHouseResponse } from "./estimate-in-house-presentation.js";
import { estimateTotalsReconcile } from "../domain/estimate-total-rounding.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS, estimateComponentLineAmountIsValid, readEstimateComponentPricing, type EstimateComponentPricing } from "../domain/estimate-component-pricing.js";
import { estimateDimensionSnapshotValid } from "../domain/estimate-dimension-snapshot.js";
import { canonicalEstimateDimensions, readEstimateDimensionRule, type EstimateDimensions, type EstimateDimensionRule } from "../domain/estimate-dimensions.js";
import { effectiveCommercialStatus, isCollaborativeEstimate, isEstimationWorkflowVersion } from "../domain/estimation-lifecycle.js";
import { KNOWLEDGE_MODE_TIERS } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { ESTIMATE_PRICING_MODES, ESTIMATE_RATE_SOURCES, estimatePricingMetadataIsValid } from "../domain/estimate-mode-pricing.js";
import { z } from "zod";
import { estimateProposalSchema } from "../domain/estimate-proposal.js";

import { configuredEstimateParentIsValid, type ClientPublishedEstimateReview, type EstimateClientReviewSnapshot } from "../domain/estimate-client-review.js";
import type { ClientQuotationProjection, ClientQuotationProjectionService } from "./client-quotation-projection.service.js";
import { estimatePdfTax, recordedEstimateGrossRate, recordedPaise } from "./estimate-pdf-pricing.js";
import { readProjectNumber } from "../domain/project-number.js";
import { normalizeEmail } from "../domain/email.js";
import { EstimateExistingItemRevisionModel } from "../models/EstimateExistingItemRevision.js";
import type { PublicUser } from "./auth.service.js";
import { isDeepStrictEqual } from "node:util";
import type mongoose from "mongoose";
import { quotationApprovalPublicFields, resolveCurrentQuotationApproval } from "./quotation-approval-state.service.js";

type Row = Record<string, any>;
const money = z.number().finite().nonnegative();
const paise = z.number().int().safe().nonnegative();
const commonLine = {
  id: z.string().nullable().optional(), catalogueId: z.string().min(1),
  roomName: z.string().min(1), unit: z.string().min(1),
  rate: money, quantity: money, included: z.boolean(), amount: money,
  clientVisible: z.boolean().optional()
};
const legacyLine = z.object({ ...commonLine, source: z.literal("legacy").optional(), specification: z.string().min(1) });
const configuredLine = z.object({
  ...commonLine, rate: money.nullable(), amount: money.nullable(),
  source: z.literal("configuration"), specification: z.null(),
  estimateNotes: z.array(z.string().max(4000)).max(4).optional(),
  itemType: z.enum(["main_line", "temporary"]).optional(),
  classification: z.enum(["standard", "special"]).optional(),
  customCostApproval: z.object({ decisionId: z.string().min(1), sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/u) }).strict().optional(),
  customizationType: z.enum(["standard", "custom"]).optional(),
  modeTier: z.enum(KNOWLEDGE_MODE_TIERS).optional(),
  dimensionsMandatory: z.boolean().optional(),
  dimensions: z.custom<EstimateDimensions>(value => canonicalEstimateDimensions(value) !== null).optional(),
  dimensionRule: z.custom<EstimateDimensionRule>(value => readEstimateDimensionRule(value) !== null).nullable().optional(),
  pricingMode: z.enum(ESTIMATE_PRICING_MODES).optional(),
  pmcVendorPayable: z.literal(true).optional(),
  pmcPaymentSplit: z.unknown().transform((value, ctx) => {
    const parsed = readEstimatePmcPaymentSplit(value);
    if (!parsed) { ctx.addIssue({ code: "custom", message: "Invalid PMC payment split." }); return z.NEVER; }
    return parsed;
  }).optional(),
  rateSource: z.enum(ESTIMATE_RATE_SOURCES).optional(),
  pricingBasis: z.literal(ESTIMATE_COMPONENT_PRICING_BASIS).optional(),
  componentPricing: z.custom<EstimateComponentPricing>(value => readEstimateComponentPricing(value) !== null).optional(),
  sourceItemVersion: z.number().int().positive().safe().optional(),
  sourceRevisionVersion: z.number().int().positive().safe().optional(),
  selectedInHouseComponentIds: z.array(z.string().min(1).max(128)).max(50).refine((ids) => new Set(ids).size === ids.length).optional(),
  roomId: z.string().min(1), mainBasketId: z.string().min(1),
  subBasketId: z.string().min(1).nullable(), mainLineId: z.string().min(1),
  revisionId: z.string().min(1), uomId: z.string().min(1),
  uomCode: z.string().min(1).optional(), uomDecimalScale: z.number().int().nonnegative().optional(),
  mainBasketName: z.string().min(1), subBasketName: z.string().min(1).nullable(),
  mainLineName: z.string().min(1), uomName: z.string().min(1),
  ratePaise: paise.nullable(), amountPaise: paise.nullable()
}).refine((line) => estimateDimensionSnapshotValid(line) && configuredEstimateParentIsValid(line) && estimatePricingMetadataIsValid(line) && line.catalogueId === line.mainLineId &&
  (line.pmcVendorPayable === undefined || line.pricingMode === "pmc" && (line.rateSource === "configuration" || line.rateSource === "designer_approved")) &&
  (line.pricingBasis === undefined || estimateComponentLineAmountIsValid(line)) &&
  (!line.included || line.ratePaise !== null && line.amountPaise !== null || estimateComponentLineAmountIsValid(line))).transform(line => {
    if (line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS || line.pmcPaymentSplit !== undefined) return line;
    const { sourceItemVersion: _itemVersion, sourceRevisionVersion: _revisionVersion, ...legacy } = line;
    return legacy;
  });
const snapshotSchema = z.object({
  proposal: estimateProposalSchema.optional(),
  pmcPaymentSummary: z.unknown().transform((value, ctx) => {
    const parsed = readEstimatePmcPaymentSummary(value);
    if (!parsed) { ctx.addIssue({ code: "custom", message: "Invalid PMC payment summary." }); return z.NEVER; }
    return parsed;
  }).optional(),
  rooms: z.array(z.record(z.unknown())).optional(), bedroomCount: z.number().int().nullable().optional(), scopes: z.array(z.string()).optional(),
  clientName: z.string().min(1), projectName: z.string().min(1),
  location: z.string(), propertyType: z.string().min(1),
  lineItems: z.array(z.union([configuredLine, legacyLine])).min(1),
  subtotal: money, gst: money, total: money,
  subtotalPaise: paise.optional(), gstPaise: paise.optional(), totalPaise: paise.optional(),
  roundOffPaise: z.number().int().min(-50).max(49).optional(),
  selectedMainBasketIds: z.array(z.string().min(1)).optional(),
  selectedMainBasketClassifications: z.array(z.object({
    mainBasketId: z.string().min(1), classification: z.enum(["standard", "special"])
  })).optional()
}).superRefine((snapshot, ctx) => {
  if (!estimatePmcPaymentsAreValid(snapshot)) ctx.addIssue({ code: "custom", message: "Published PMC payments must reconcile." });
  if (snapshot.selectedMainBasketClassifications !== undefined) {
    const selectedIds = snapshot.selectedMainBasketIds ?? [];
    const classifiedIds = snapshot.selectedMainBasketClassifications.map((entry) => entry.mainBasketId);
    if (classifiedIds.length !== selectedIds.length ||
      new Set(classifiedIds).size !== classifiedIds.length ||
      classifiedIds.some((id) => !selectedIds.includes(id))) {
      ctx.addIssue({ code: "custom", message: "Published basket classifications do not match selected Main Baskets." });
    }
  }
  if (!snapshot.lineItems.some((line) => line.source === "configuration") && snapshot.roundOffPaise === undefined) {
    if ([snapshot.subtotalPaise, snapshot.gstPaise, snapshot.totalPaise].some(value => value !== undefined) &&
      !estimateTotalsReconcile(snapshot)) {
      ctx.addIssue({ code: "custom", message: "Published estimate totals must reconcile in paise." });
    }
    return;
  }
  if (snapshot.subtotalPaise === undefined || snapshot.gstPaise === undefined || snapshot.totalPaise === undefined ||
    !estimateTotalsReconcile(snapshot) ||
    snapshot.subtotal !== snapshot.subtotalPaise / 100 || snapshot.gst !== snapshot.gstPaise / 100 ||
    snapshot.total !== snapshot.totalPaise / 100) {
    ctx.addIssue({ code: "custom", message: "Configured review totals require exact paise." });
  }
});

function timestamp(value: unknown): string | null {
  if (!(typeof value === "string" || value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function parseClientQuotationSource(value: unknown): EstimateClientReviewSnapshot | null {
  const parsed = snapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Frozen visibility is also enforced for decision eligibility and historical readers. */
function clientScreenSnapshot(snapshot: z.infer<typeof snapshotSchema>) {
  return {
    ...snapshot,
    lineItems: snapshot.lineItems.filter((line) => line.clientVisible !== false).map((line) => line.source === "configuration"
      ? { ...line, classification: line.classification ?? "standard" as const }
      : line),
    selectedMainBasketClassifications: snapshot.selectedMainBasketIds?.map((mainBasketId) => ({
      mainBasketId,
      classification: snapshot.selectedMainBasketClassifications?.find((entry) =>
        entry.mainBasketId === mainBasketId)?.classification ?? "standard" as const
    })) ?? []
  };
}

/** Attach the same pre-filter GST shares used by the PDF rendition. */
function clientProjectedSnapshot({ snapshot, includedPayablesPaise }: ClientQuotationProjection): EstimateClientReviewSnapshot {
  if (!includedPayablesPaise) return snapshot;
  let includedIndex = 0;
  const tax = estimatePdfTax(snapshot);
  return {
    ...snapshot,
    lineItems: snapshot.lineItems.map(line => {
      if (!line.included) return line;
      const taxInclusiveAmountPaise = includedPayablesPaise[includedIndex++];
      return {
        ...line,
        taxInclusiveAmountPaise,
        ...(line.ratePaise != null || line.rate != null
          ? { taxInclusiveRatePaise: isFurnitureVisitFeeLine(line) ? taxInclusiveAmountPaise : recordedEstimateGrossRate(recordedPaise(line.ratePaise, line.rate), tax) } : {})
      };
    })
  };
}

const requestedItemProofSchema = z.object({
  requestId: z.string().min(1), baselineRoundId: z.string().min(1), baselineVersion: z.number().int().safe().positive(),
  proposalDigest: z.string().regex(/^[a-f0-9]{64}$/u), estimateVersion: z.number().int().safe().positive(),
  requirementsVersion: z.number().int().safe().nonnegative(), designerId: z.string().min(1), salesId: z.string().min(1),
  reviewerId: z.string().min(1), role: z.enum(["estimator_sales", "super_admin"])
});

async function readRequestedItemChange(
  review: ClientPublishedEstimateReview,
  round: Row,
  session?: mongoose.ClientSession
): Promise<ClientPublishedEstimateReview["requestedItemChange"]> {
  if (review.workflowVersion !== 3 || review.phase !== "post" || review.status !== "pending" || !review.canDecide ||
    typeof round.projectId !== "string" || !round.projectId || typeof round.leadId !== "string" || !round.leadId ||
    typeof round.estimateId !== "string" || !round.estimateId) return;
  const parsed = requestedItemProofSchema.safeParse(round.existingItemRevisionEvidence);
  if (!parsed.success) return;
  const proof = parsed.data;
  if (proof.estimateVersion !== review.estimateVersion || proof.requirementsVersion !== review.requirementsVersion) return;

  const query = EstimateExistingItemRevisionModel.findOne({
    _id: proof.requestId, projectId: round.projectId, estimateId: round.estimateId, leadId: round.leadId,
    status: "awaiting_client", clientReviewRoundId: review.id, publicationEstimateVersion: review.estimateVersion,
    baselineRoundId: proof.baselineRoundId, baselineVersion: proof.baselineVersion, proposalDigest: proof.proposalDigest,
    requirementsVersion: proof.requirementsVersion, designerId: proof.designerId, salesId: proof.salesId,
    reviewerId: proof.reviewerId, approverRole: proof.role
  }).select({ _id: 0, lineId: 1, changeKind: 1 }).lean();
  if (session) query.session(session);
  const request = await query;
  if (!request || typeof request.lineId !== "string" || !request.lineId.trim()) return;
  const kind = request.changeKind === undefined ? "edit" : request.changeKind;
  if (kind !== "add" && kind !== "edit") return;
  const sourceLines = round.estimateSnapshot.lineItems.filter((line: Row) => line.id === request.lineId);
  const projectedLines = review.snapshot.lineItems.filter(line => line.id === request.lineId);
  const item = projectedLines[0];
  if (sourceLines.length !== 1 || sourceLines[0].included !== true || sourceLines[0].clientVisible === false ||
    projectedLines.length !== 1 || !item?.included ||
    item.clientVisible === false || isFurnitureVisitFeeLine(item)) return;
  return { lineId: request.lineId, kind };
}

/** All client-facing readers must resolve current Configuration before presentation. */
export async function presentClientEstimateWithVisibility(
  projection: ClientQuotationProjectionService,
  actor: PublicUser,
  estimate: Row,
  lead: Row,
  round: Row | null,
  project?: Row | null,
  preRound?: Row | null,
  session?: mongoose.ClientSession
): Promise<Row | null> {
  // Authorize and validate lineage before querying Configuration for this quotation.
  const readable = presentClientEstimate(actor, estimate, lead, round, project, preRound);
  if (!readable) return null;
  const quotationApproval = estimate.estimation?.workflowVersion === 3
    ? await resolveCurrentQuotationApproval(estimate, session)
    : null;
  const current = readable.publishedReview && round
    ? clientProjectedSnapshot(await projection.project(round.estimateSnapshot, session)) : undefined;
  const pre = readable.preApprovedReview && preRound
    ? clientProjectedSnapshot(await projection.project(preRound.estimateSnapshot, session)) : undefined;
  const presented = presentClientEstimate(actor, estimate, lead, round, project, preRound, { current, pre });
  const review: ClientPublishedEstimateReview | null | undefined = presented?.publishedReview;
  if (presented && review && round && actor.role === "client" && quotationApproval?.quotationApprovalState === "revision_pending_client") {
    const requestedItemChange = await readRequestedItemChange(review, round, session);
    if (requestedItemChange) presented.publishedReview = { ...review, requestedItemChange };
  }
  const feeQuote = presented && await currentFurnitureVisitQuote(estimate, quotationApproval, session);
  const adjusted = feeQuote && (actor.role === "super_admin" || feeQuote.recipientEmailNormalized === normalizeEmail(actor.email))
    ? clientProjectedSnapshot(await projection.project(feeQuote.snapshot, session)) : undefined;
  return presentEstimateInHouseResponse(presented && quotationApproval
    ? { ...presented, ...quotationApprovalPublicFields(quotationApproval),
      ...(adjusted && feeQuote ? {
        currentFurnitureVisitQuote: { sourceReviewRoundId: feeQuote.sourceReviewRoundId, estimateVersion: feeQuote.estimateVersion, snapshot: adjusted },
        lineItems: adjusted.lineItems, subtotal: adjusted.subtotal, gst: adjusted.gst, total: adjusted.total,
        subtotalPaise: adjusted.subtotalPaise, gstPaise: adjusted.gstPaise, totalPaise: adjusted.totalPaise,
        roundOffPaise: adjusted.roundOffPaise, pmcPaymentSummary: adjusted.pmcPaymentSummary
      } : {}) }
    : presented, session);
}

/** Only the immutable published proposal supplies Client commercial fields. */
export function presentClientEstimate(
  actor: PublicUser,
  estimate: Row,
  lead: Row,
  round: Row | null,
  project?: Row | null,
  preRound?: Row | null,
  projections?: { current?: EstimateClientReviewSnapshot; pre?: EstimateClientReviewSnapshot }
): Row | null {
  const collaborative = isCollaborativeEstimate(estimate);
  if (actor.role === "client" && project?.clientId != null && project.clientId !== actor.id) return null;
  if ((collaborative || isEstimationWorkflowVersion(project?.estimationWorkflowVersion)) && actor.role !== "super_admin" &&
      (!project || project.clientId !== actor.id || String(project._id ?? project.id) !== estimate.projectId || lead.projectId !== estimate.projectId)) return null;
  estimate = { ...estimate, status: effectiveCommercialStatus(estimate) };
  const email = normalizeEmail(actor.email);
  if (actor.role !== "super_admin" && (
    normalizeEmail(String(lead.clientEmail ?? "")) !== email ||
    (round && round.recipientEmailNormalized !== email)
  )) return null;
  if (!round && !["sent_to_client", "client_changes_requested", "client_approved"].includes(estimate.status)) {
    return null;
  }

  const projectIds = [estimate.projectId, lead.projectId, round?.projectId]
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  const projectConflict = new Set(projectIds).size > 1;
  const projectId = projectConflict ? null : projectIds[0] ?? null;
  const version = Number(estimate.version);
  const submittedAt = timestamp(round?.createdAt);
  const parsed = snapshotSchema.safeParse(round?.estimateSnapshot);
  const salesRevision = ["draft", "pending_manager_assignment", "pending_designer_approval", "designer_changes_requested", "ready_for_client"].includes(estimate.status);
  // Design feedback can return the estimate to Sales without deciding its commercial round.
  const pendingRoundReadable = round?.status === "pending" && round.decision == null && (
    (estimate.status === "sent_to_client" && round.estimateVersion === version) ||
    (estimate.status === "client_changes_requested" && round.estimateVersion <= version) ||
    (salesRevision && round.estimateVersion < version)
  );
  const roundStateMatches = round && (
    pendingRoundReadable ||
    (round.status === "approved" && round.decision === "approve" && (collaborative
      ? [estimate.estimation.preApproval?.reviewRoundId, estimate.estimation.finalApproval?.reviewRoundId].includes(String(round._id ?? round.id))
      : estimate.status === "client_approved" && round.estimateVersion + 1 === version)) ||
    (collaborative && round.status === "superseded" && round.estimateVersion < version) ||
    (round.status === "changes_requested" && round.decision === "request_changes" &&
      (estimate.status === "client_changes_requested" || salesRevision) &&
      round.estimateVersion < version)
  );
  const sourceConflict = projectConflict || (round && (
    typeof (round._id ?? round.id) !== "string" || !(round._id ?? round.id).trim() ||
    String(round.estimateId) !== String(estimate._id ?? estimate.id) ||
    String(round.leadId) !== String(lead._id ?? lead.id) ||
    String(estimate.leadId) !== String(lead._id ?? lead.id) ||
    !roundStateMatches || !submittedAt ||
    !Number.isSafeInteger(round.version) || round.version < 1 ||
    !Number.isSafeInteger(round.estimateVersion) || round.estimateVersion < 1 ||
    !Number.isSafeInteger(round.sendGeneration) || round.sendGeneration < 1
  ));
  const reviewSourceIssue = sourceConflict ? "source_conflict" : !parsed.success ? "missing_snapshot" : null;
  const snapshot = reviewSourceIssue === null && parsed.success ? projections?.current ?? clientScreenSnapshot(parsed.data) : null;
  const publishedReview: ClientPublishedEstimateReview | null = snapshot && round ? {
    ...(collaborative ? { phase: round.phase, requirementsVersion: round.requirementsVersion,
      workflowVersion: round.workflowVersion ?? estimate.estimation.workflowVersion } : {}),
    id: String(round._id ?? round.id), version: round.version,
    estimateVersion: round.estimateVersion, sendGeneration: round.sendGeneration,
    status: round.status, submittedAt: submittedAt!, snapshot,
    decisionNote: typeof round.decisionNote === "string" ? round.decisionNote : null,
    decidedAt: timestamp(round.decidedAt),
    canDecide: actor.role === "client" && round.status === "pending" && estimate.status === "sent_to_client" &&
      round.estimateVersion === version && (collaborative ? !estimate.estimation.editClosedAt && estimate.estimation.pendingReviewRoundId === String(round._id ?? round.id) : estimate.designFrozenAt == null)
  } : null;
  const stableDrawingMetadata = snapshot && (
    ["sent_to_client", "client_approved"].includes(estimate.status) ||
    (estimate.status === "client_changes_requested" && round?.status === "pending" && round.estimateVersion === version)
  );
  const preSnapshot = snapshotSchema.safeParse(preRound?.estimateSnapshot);
  const preApprovedReview = collaborative && preRound && preSnapshot.success && preRound.status === "approved" &&
    preRound.decision === "approve" && String(preRound._id ?? preRound.id) === estimate.estimation.preApproval?.reviewRoundId &&
    preRound.estimateVersion === estimate.estimation.preApproval?.estimateVersion &&
    String(preRound.leadId) === String(estimate.leadId) && (actor.role === "super_admin" || preRound.recipientEmailNormalized === email) &&
    preRound.projectId === projectId && String(preRound.estimateId) === String(estimate._id ?? estimate.id)
    ? { reviewRoundId: String(preRound._id ?? preRound.id), estimateVersion: preRound.estimateVersion, snapshot: projections?.pre ?? clientScreenSnapshot(preSnapshot.data) }
    : null;
  return {
    id: String(estimate._id ?? estimate.id), leadId: String(estimate.leadId), projectId,
    projectNumber: projectId && projectId === lead.projectId ? readProjectNumber(lead.projectNumber) : null,
    ownerId: estimate.ownerId, version, status: estimate.status,
    ...(collaborative ? { workflowVersion: estimate.estimation.workflowVersion, estimation: estimate.estimation, preApprovedReview,
      changesFromPre: preApprovedReview && snapshot ? comparePublishedEstimateSnapshots(preApprovedReview.snapshot, snapshot) : null } : {}),
    propertyType: snapshot?.propertyType ?? "", lineItems: snapshot?.lineItems ?? [],
    subtotal: snapshot?.subtotal ?? 0, gst: snapshot?.gst ?? 0, total: snapshot?.total ?? 0,
    subtotalPaise: snapshot?.subtotalPaise ?? null,
    gstPaise: snapshot?.gstPaise ?? null,
    totalPaise: snapshot?.totalPaise ?? null,
    ...(snapshot?.pmcPaymentSummary === undefined ? {} : { pmcPaymentSummary: snapshot.pmcPaymentSummary }),
    ...(snapshot?.roundOffPaise === undefined ? {} : { roundOffPaise: snapshot.roundOffPaise }),
    selectedMainBasketIds: stableDrawingMetadata ? snapshot?.selectedMainBasketIds ?? [] : [],
    selectedMainBasketClassifications: stableDrawingMetadata ? snapshot?.selectedMainBasketClassifications ?? [] : [],
    rooms: snapshot?.rooms ?? [],
    scopes: snapshot?.scopes ?? [],
    bedroomCount: snapshot?.bedroomCount ?? null,
    approvalRequired: estimate.approvalRequired ?? false,
    assignedManagerId: estimate.assignedManagerId ?? null,
    assignedDesignerId: estimate.assignedDesignerId ?? null,
    designLifecycleVersion: estimate.designLifecycleVersion ?? 0,
    designFrozenAt: timestamp(estimate.designFrozenAt),
    designPlanStatus: estimate.designPlanStatus ?? null,
    designPlanVersion: estimate.designPlanVersion ?? 0,
    designPlanDesignerId: estimate.designPlanDesignerId ?? null,
    designPlanAssignedById: estimate.designPlanAssignedById ?? null,
    designPlanAssignedAt: timestamp(estimate.designPlanAssignedAt),
    designPlanSubmittedAt: timestamp(estimate.designPlanSubmittedAt),
    designPlanApprovedAt: timestamp(estimate.designPlanApprovedAt),
    designPlanApprovedById: estimate.designPlanApprovedById ?? null,
    designPlanApprovalSource: estimate.designPlanApprovalSource ?? null,
    submittedAt, sentToClientAt: submittedAt,
    clientDecisionAt: publishedReview?.decidedAt ?? null,
    reviews: [], notifications: [],
    lead: {
      _id: String(lead._id ?? lead.id), id: String(lead._id ?? lead.id), projectId,
      clientName: snapshot?.clientName ?? String(lead.clientName ?? ""),
      projectName: snapshot?.projectName ?? String(lead.projectName ?? ""),
      location: snapshot?.location ?? String(lead.location ?? "")
    },
    ...(publishedReview && round ? { changeRequest: clientEstimateRequestState(estimate, round, project) } : {}),
    publishedReview, reviewSourceIssue
  };
}

export function comparePublishedEstimateSnapshots(before: Row, after: Row) {
  const previous = new Map<string, Row>((before.lineItems ?? []).filter((line: Row) => line.included).map((line: Row) => [String(line.id), line]));
  const current = new Map<string, Row>((after.lineItems ?? []).filter((line: Row) => line.included).map((line: Row) => [String(line.id), line]));
  const addedLineIds = [...current.keys()].filter((id) => !previous.has(id));
  const removedLineIds = [...previous.keys()].filter((id) => !current.has(id));
  const fields = ["roomId", "roomName", "specification", "mainLineName", "mainBasketId", "unit", "quantity", "rate", "amount", "estimateNotes", "selectedInHouseComponentIds", "pricingBasis", "componentPricing", "dimensions", "dimensionRule", "pmcPaymentSplit"];
  const changedLineIds = [...current.keys()].filter((id) => previous.has(id) && (
    fields.some((field) => !isDeepStrictEqual(previous.get(id)![field] ?? null, current.get(id)![field] ?? null)) ||
    (previous.get(id)!.modeTier ?? "signature") !== (current.get(id)!.modeTier ?? "signature") ||
    (previous.get(id)!.dimensionsMandatory ?? false) !== (current.get(id)!.dimensionsMandatory ?? false)));
  const scopeChanged = ["propertyType", "bedroomCount", "rooms", "scopes", "selectedMainBasketIds"].some((field) =>
    !isDeepStrictEqual(before[field] ?? null, after[field] ?? null));
  const beforeTotal = before.pmcPaymentSummary?.version === 1 ? before.pmcPaymentSummary.customerTotalPayablePaise / 100 : before.total;
  const afterTotal = after.pmcPaymentSummary?.version === 1 ? after.pmcPaymentSummary.customerTotalPayablePaise / 100 : after.total;
  return { addedLineIds, removedLineIds, changedLineIds, scopeChanged,
    noChanges: !addedLineIds.length && !removedLineIds.length && !changedLineIds.length && !scopeChanged && beforeTotal === afterTotal &&
      isDeepStrictEqual(before.pmcPaymentSummary ?? null, after.pmcPaymentSummary ?? null) &&
      (before.roundOffPaise ?? 0) === (after.roundOffPaise ?? 0),
    beforeTotal, afterTotal };
}
