import type { ClientSession } from "mongoose";
import type { CustomCostInputs } from "../contracts/estimate-custom-costing.js";
import { customCostInputsSchema } from "../domain/estimate-custom-costing.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { EstimateCustomCostDecisionModel } from "../models/EstimateCustomCostDecision.js";
import type { ApprovedProcurementSourceLine } from "./procurement.service.js";

interface ProcurementCustomCostSource {
  estimateId: string;
  allLineItems: readonly Pick<ApprovedProcurementSourceLine, "key" | "roomId" | "mainLineId" | "customizationType" | "customCostApproval">[];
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
  return costs;
}

function usableCustomCost(cost: CustomCostInputs): boolean {
  const usablePaise = (value: number | null) => value !== null && value > 0 && value <= MAX_FINANCE_AMOUNT_PAISE;
  return cost.kind === "unit" ? usablePaise(cost.baseCostPaise)
    : cost.components.every(component => usablePaise(component.laborCostPaise) && usablePaise(component.materialCostPaise));
}
