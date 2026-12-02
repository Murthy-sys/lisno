import type mongoose from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { estimateWorkingCopyEditable } from "../domain/estimation-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";

type Row = Record<string, any>;

export interface SalesEstimateRevisionRequest {
  lineId: string;
  reason: string;
  designerId: string;
  salesId: string;
  baselineRoundId: string;
  baselineVersion: number;
  estimateVersion: number;
  requirementsVersion: number;
  requestedAt: Date;
}

export function salesEstimateRevisionBaseline(estimate: Row) {
  return estimate.estimation?.finalApproval ?? estimate.estimation?.preApproval ?? null;
}

export function salesEstimateRevisionDesignerAllowed(estimate: Row, project: Row | null, designerId: string): boolean {
  return estimate.estimation?.workflowVersion === 3 && estimate.estimation.phase === "post" &&
    Boolean(estimate.estimation.preApproval) && estimateWorkingCopyEditable(estimate) &&
    project?.estimationWorkflowVersion === 3 && project.primaryDesignerId === designerId &&
    estimate.designPlanDesignerId === designerId && project.assignedEstimatorId === estimate.ownerId;
}

export function currentSalesEstimateRevisionRequest(estimate: Row, project: Row | null): SalesEstimateRevisionRequest | null {
  const request = estimate.salesRevisionRequest as SalesEstimateRevisionRequest | undefined;
  if (!request || !salesEstimateRevisionDesignerAllowed(estimate, project, request.designerId)) return null;
  const baseline = salesEstimateRevisionBaseline(estimate);
  return request.estimateVersion === estimate.version && request.requirementsVersion === estimate.estimation.requirementsVersion &&
    request.salesId === estimate.ownerId && request.baselineRoundId === baseline?.reviewRoundId &&
    request.baselineVersion === baseline.estimateVersion ? request : null;
}

export function requireSalesEstimateRevisionRequest(estimate: Row, project: Row | null, actorId: string): SalesEstimateRevisionRequest {
  const request = currentSalesEstimateRevisionRequest(estimate, project);
  if (!request || request.salesId !== actorId) {
    throw new ApiError(403, "ESTIMATE_SALES_REVISION_REQUEST_REQUIRED", "The assigned Designer must request this Sales revision.");
  }
  return request;
}

async function approvedSnapshot(estimate: Row, session: mongoose.ClientSession) {
  const baseline = salesEstimateRevisionBaseline(estimate);
  const round = await EstimateClientReviewRoundModel.findOne({
    _id: baseline?.reviewRoundId, estimateId: estimate._id ?? estimate.id, projectId: estimate.projectId,
    leadId: estimate.leadId, estimateVersion: baseline?.estimateVersion, workflowVersion: 3,
    status: "approved", decision: "approve"
  }).select({ estimateSnapshot: 1 }).session(session).lean();
  if (!round?.estimateSnapshot) throw new ApiError(409, "ESTIMATE_SOURCE_CONFLICT", "The approved quotation is unavailable.");
  return round.estimateSnapshot;
}

// Compare scope and figures while allowing current Configuration presentation metadata to refresh.
function otherLines(estimate: Row, requestedLineId: string) {
  return (estimate.lineItems ?? []).filter((line: Row) => line.included === true && line.id !== requestedLineId)
    .map((line: Row) => ({
      id: line.id, mainLineId: line.mainLineId ?? line.catalogueId, itemType: line.itemType, roomId: line.roomId, roomName: line.roomName,
      classification: line.classification ?? "standard", customizationType: line.customizationType ?? "standard",
      modeTier: line.modeTier, pricingMode: line.pricingMode, quantity: line.quantity, unit: line.uomId ?? line.unit,
      dimensions: line.dimensions, components: line.selectedInHouseComponentIds, specification: line.specification ?? null,
      estimateNotes: line.estimateNotes ?? null, rate: line.ratePaise ?? line.rate, amount: line.amountPaise ?? line.amount,
      pmcVendorPayable: line.pmcVendorPayable === true, pmcPricing: line.pmcPaymentSplit ? {
        version: line.pmcPaymentSplit.version, marginBps: line.pmcPaymentSplit.marginBps,
        vendorAmountPaise: line.pmcPaymentSplit.vendorAmountPaise, lisnoAmountPaise: line.pmcPaymentSplit.lisnoAmountPaise,
        discountAmountPaise: line.pmcPaymentSplit.discountAmountPaise ?? 0
      } : null
    })).sort((left: Row, right: Row) => String(left.id).localeCompare(String(right.id)));
}

function setup(estimate: Row) {
  return { propertyType: estimate.propertyType, bedroomCount: estimate.bedroomCount ?? null,
    rooms: estimate.rooms ?? [], scopes: estimate.scopes ?? [], baskets: estimate.selectedMainBasketIds ?? [],
    classifications: (estimate.selectedMainBasketIds ?? []).map((id: string) =>
      estimate.selectedMainBasketClassifications?.find((entry: Row) => entry.mainBasketId === id)?.classification ?? "standard") };
}

export async function assertSalesEstimateRevisionScope(baselineEstimate: Row, revisedEstimate: Row, lineId: string,
  session: mongoose.ClientSession) {
  const baseline = await approvedSnapshot(baselineEstimate, session);
  const originalLine = baseline.lineItems.find((line: Row) => line.id === lineId && line.included);
  const revisedLine = revisedEstimate.lineItems?.find((line: Row) => line.id === lineId);
  if (!originalLine || revisedLine?.included !== true ||
    (originalLine.mainLineId ?? originalLine.catalogueId) !== (revisedLine.mainLineId ?? revisedLine.catalogueId) ||
    originalLine.roomId !== revisedLine.roomId || !isDeepStrictEqual(setup(baseline), setup(revisedEstimate)) ||
    !isDeepStrictEqual(otherLines(baseline, lineId), otherLines(revisedEstimate, lineId))) {
    throw new ApiError(409, "ESTIMATE_SALES_REVISION_SCOPE_CHANGED", "Only the requested item can change in this Sales revision.");
  }
}

export function validSalesRevisionSubmitter(round: Row, estimate: Row, project: Row | null): boolean {
  const request = round.salesRevisionRequest as SalesEstimateRevisionRequest | undefined;
  const baseline = salesEstimateRevisionBaseline(estimate);
  return Boolean(request && baseline && project?.primaryDesignerId === request.designerId &&
    estimate.designPlanDesignerId === request.designerId && project.assignedEstimatorId === request.salesId &&
    estimate.ownerId === request.salesId && round.submittedById === request.salesId && request.estimateVersion === round.estimateVersion &&
    request.requirementsVersion === round.requirementsVersion && request.baselineRoundId === baseline.reviewRoundId &&
    request.baselineVersion === baseline.estimateVersion);
}
