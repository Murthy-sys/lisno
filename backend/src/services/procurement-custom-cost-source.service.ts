import type { ClientSession } from "mongoose";
import type { CustomCostInputs } from "../contracts/estimate-custom-costing.js";
import { customCostInputsSchema } from "../domain/estimate-custom-costing.js";
import type { EstimateClientReviewSnapshot } from "../domain/estimate-client-review.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { EstimateCustomCostDecisionModel } from "../models/EstimateCustomCostDecision.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimateExistingItemRevisionModel } from "../models/EstimateExistingItemRevision.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";
import type { ApprovedProcurementSourceLine } from "./procurement.service.js";

interface ProcurementCustomCostSource {
  estimateId: string;
  allLineItems: readonly Pick<ApprovedProcurementSourceLine, "key" | "roomId" | "mainLineId" | "approvedPricingMode" | "customizationType" | "customCostApproval">[];
}

/** Resolve only approval evidence pinned by the current frozen Procurement source. */
export async function resolveApprovedProcurementCustomCosts(
  source: ProcurementCustomCostSource, session: ClientSession
): Promise<ReadonlyMap<string, CustomCostInputs>> {
  const decisionIds = new Set(source.allLineItems.flatMap(line =>
    line.customizationType === "custom" && line.customCostApproval ? [line.customCostApproval.decisionId] : []));
  const costs = new Map<string, CustomCostInputs>();
  if (decisionIds.size === 0) return costs;

  const decisions = await EstimateCustomCostDecisionModel.find({
    _id: { $in: [...decisionIds] }, estimateId: source.estimateId, action: "approved"
  }).select({ _id: 1, lineId: 1, roomId: 1, mainLineId: 1, sourceFingerprint: 1, costs: 1 }).session(session).lean().exec();
  const decisionsById = new Map(decisions.map(decision => [String(decision._id), decision]));
  for (const line of source.allLineItems) {
    const reference = line.customCostApproval;
    if (line.customizationType !== "custom" || !reference || !line.roomId || !line.mainLineId) continue;
    const decision = decisionsById.get(reference.decisionId);
    if (!decision || decision.lineId !== line.key || decision.roomId !== line.roomId ||
        decision.mainLineId !== line.mainLineId || decision.sourceFingerprint !== reference.sourceFingerprint) continue;
    const parsed = customCostInputsSchema.safeParse(decision.costs);
    if (parsed.success && usableCustomCost(parsed.data)) costs.set(line.key, parsed.data);
  }
  const pmcConversions = source.allLineItems.filter(line => line.customizationType === "custom" &&
    line.approvedPricingMode === "pmc" && line.customCostApproval?.decisionId.startsWith("estimate-revision-"));
  if (!pmcConversions.length) return costs;

  // Only PMC proposals record a vendor base rate. A selling rate cannot supply a Procurement cost.
  const conversions = await EstimateExistingItemRevisionModel.find({
    _id: { $in: pmcConversions.map(line => line.customCostApproval!.decisionId) },
    estimateId: source.estimateId, status: "awaiting_client", proposedCustomUnitRatePaise: { $gt: 0 },
    reviewedAt: { $type: "date" }, reviewerId: { $type: "string" }, clientReviewRoundId: { $type: "string" }
  }).select("lineId projectId clientReviewRoundId proposedCustomUnitRatePaise").session(session).lean();
  const conversionById = new Map(conversions.map(request => [String(request._id), request]));
  const approvedRounds = await EstimateClientReviewRoundModel.find({
    _id: { $in: conversions.map(request => request.clientReviewRoundId) },
    estimateId: source.estimateId, status: "approved", decision: "approve"
  }).select("projectId existingItemRevisionEvidence sourceDigest estimateSnapshot").session(session).lean();
  const roundById = new Map(approvedRounds.filter(round => round.sourceDigest === quotationSnapshotDigest(round.estimateSnapshot))
    .map(round => [String(round._id), round]));
  for (const line of pmcConversions) {
    const reference = line.customCostApproval!;
    const request = conversionById.get(reference.decisionId);
    if (!request || request.lineId !== line.key || typeof request.proposedCustomUnitRatePaise !== "number") continue;
    const round = roundById.get(String(request.clientReviewRoundId));
    if (!round || round.projectId !== request.projectId || round.existingItemRevisionEvidence?.requestId !== reference.decisionId) continue;
    const snapshot = round.estimateSnapshot as EstimateClientReviewSnapshot;
    const historicalLine = snapshot.lineItems.find(row => row.id === line.key && row.included);
    if (historicalLine?.pricingMode !== "pmc" || historicalLine.customizationType !== "custom" ||
        historicalLine.roomId !== line.roomId || historicalLine.mainLineId !== line.mainLineId ||
        historicalLine.customCostApproval?.decisionId !== reference.decisionId ||
        historicalLine.customCostApproval.sourceFingerprint !== reference.sourceFingerprint) continue;
    const cost = { kind: "unit" as const, baseCostPaise: request.proposedCustomUnitRatePaise };
    if (Number.isSafeInteger(cost.baseCostPaise) && usableCustomCost(cost)) costs.set(line.key, cost);
  }
  return costs;
}

function usableCustomCost(cost: CustomCostInputs): boolean {
  const usablePaise = (value: number | null) => value !== null && value > 0 && value <= MAX_FINANCE_AMOUNT_PAISE;
  return cost.kind === "unit" ? usablePaise(cost.baseCostPaise)
    : cost.components.every(component => usablePaise(component.laborCostPaise) && usablePaise(component.materialCostPaise));
}
