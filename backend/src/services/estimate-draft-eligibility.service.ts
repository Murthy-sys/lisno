import type { ClientSession } from "mongoose";
import type { DraftEligibleItem, EstimateDraftEligibility } from "../contracts/estimate-draft-eligibility.js";
import { selectCurrentMainLineRevision } from "../domain/ai-estimator-knowledge-current-revision.js";
import { customCostDigest as digest } from "../domain/estimate-custom-costing.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { calculateEstimateSellingAmountPaise } from "../domain/estimate-profit.js";
import { isMainLineApplicableToRoom } from "../domain/estimate-room-options.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../models/AiEstimatorKnowledgeUom.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import type { PublicUser } from "./auth.service.js";
import { canChangeEstimatePricingMode, requireEstimateStaffActor } from "./estimate-collaboration-policy.service.js";
import { resolveEstimateComponentPricing } from "./estimate-component-pricing.service.js";
import { hasUnreleasedDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { estimatorCatalogueTierPricing, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";

export type { DraftEligibleItem, EstimateDraftEligibility } from "../contracts/estimate-draft-eligibility.js";
type Row = Record<string, any>;
type Source = Awaited<ReturnType<typeof resolveEstimatorCatalogueLines>> extends Map<string, infer T> ? T : never;
const positive = (amount: number | null | undefined) => Number.isSafeInteger(amount) && Number(amount) > 0;

// Check that the server can actually calculate a price. A positive discovery rate alone
// does not imply a complete margin, component selection or quantity policy.
async function eligibleChoices(source: Source, special: boolean, session?: ClientSession) {
  const choices: DraftEligibleItem["choices"] = [];
  const { line } = source;
  for (const modeTier of line.applicableTiers) {
    const tier = estimatorCatalogueTierPricing(line, modeTier);
    if (!tier) continue;
    const available = line.basePriceAvailability[modeTier];
    const scale = line.uom.decimalScale;
    if (available.sub_vendor && positive(tier.modeBaseRatesPaise.sub_vendor) &&
        positive(calculateEstimateSellingAmountPaise(tier.profitPricing?.sub_vendor, 1, scale))) {
      choices.push({ modeTier, pricingMode: "sub_vendor" });
    }
    if (!special) continue;
    if (available.pmc && positive(calculateEstimatePmcPayable(tier.pmcPricing, 1, scale)?.lisnoFeePaise)) {
      choices.push({ modeTier, pricingMode: "pmc" });
    }
    if (!available.in_house) continue;
    if (tier.inHouseComponents) {
      if (tier.inHousePricingState !== "ready" || tier.inHouseUsage !== "estimator") continue;
      try {
        const result = await resolveEstimateComponentPricing(source, modeTier, 1, undefined, session);
        if (!positive(result.totalPaise)) continue;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) continue;
        throw error;
      }
    } else if (!positive(tier.modeBaseRatesPaise.in_house) ||
      !positive(calculateEstimateSellingAmountPaise(tier.profitPricing?.in_house, 1, scale))) continue;
    choices.push({ modeTier, pricingMode: "in_house" });
  }
  return choices;
}

/** Call with the authorised saved estimate at generation and again before applying a reviewed draft. */
export async function estimateDraftEligibility(actor: PublicUser, estimate: Row, session?: ClientSession): Promise<EstimateDraftEligibility> {
  if (actor.role !== "estimator_sales") throw new ApiError(403, "FORBIDDEN", "Only Sales can prepare a suggested estimate.");
  await requireEstimateStaffActor(actor.id, estimate, session, actor.role);
  const tx = session ?? null;
  if (hasUnreleasedDesignerDraft(estimate) || !await LeadModel.exists({
    _id: estimate.leadId, ownerId: actor.id, projectId: estimate.projectId ?? null
  }).session(tx)) throw new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
  const project = estimate.projectId ? await ProjectModel.findById(estimate.projectId)
    .select("assignedEstimatorId estimationWorkflowVersion").session(tx).lean() : null;
  if (estimate.projectId && (!project || project.assignedEstimatorId && project.assignedEstimatorId !== actor.id))
    throw new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
  const canChooseMode = estimate.estimation?.workflowVersion !== 3 || canChangeEstimatePricingMode(actor, estimate, project);
  const special = new Set((estimate.selectedMainBasketClassifications ?? []).filter((row: Row) =>
    row.classification === "special").map((row: Row) => row.mainBasketId));
  const rooms: Row[] = (estimate.rooms ?? []).filter((room: Row) => typeof room.id === "string" && room.id);
  const baskets = await Basket.find({ status: "active" }).select("_id version").sort({ _id: 1 }).session(tx).lean();
  const rows = await MainLine.find({ basketId: { $in: baskets.map(b => b._id) }, status: { $in: ["active", "draft", "inactive"] } })
    .select("_id basketId subBasketId itemType name status version activeRevisionId draftRevisionId").sort({ _id: 1 }).session(tx).lean();
  const sources = await resolveEstimatorCatalogueLines(rows.map(row => String(row._id)), session);
  const revisionIds = rows.map(row => selectCurrentMainLineRevision(row)?.id).filter(Boolean);
  const revisions = await Revision.find({ _id: { $in: revisionIds } }).select("mainLineId status version completeness.blockers")
    .sort({ _id: 1 }).session(tx).lean();
  const byRevision = new Map(revisions.map(revision => [revision._id, revision]));
  const sections = await Section.find({ revisionId: { $in: revisionIds } })
    .select("mainLineId revisionId sectionKey version applicability").sort({ _id: 1 }).session(tx).lean();
  const units = await Uom.find({ _id: { $in: [...sources.values()].map(source => source.line.uom.id) }, status: "active" })
    .select("_id version code name decimalScale").sort({ _id: 1 }).session(tx).lean();
  const activeUnits = new Map(units.map(unit => [unit._id, unit]));
  const candidates: DraftEligibleItem[] = [];
  const excluded: EstimateDraftEligibility["excluded"] = [];
  for (const row of rows) {
    const mainLineId = String(row._id);
    const name = String(row.name ?? "").trim();
    const exclude = (reason: string) => excluded.push({ mainLineId, name: name || "Unnamed catalogue item", reason,
      ...(rooms.length === 1 ? { roomId: rooms[0].id } : {}) });
    const selection = selectCurrentMainLineRevision(row);
    if (row.status !== "active") { exclude("This item is not active. Request a current alternative."); continue; }
    if (!selection || selection.id !== row.activeRevisionId || selection.status !== "active") {
      exclude("The current and published revisions do not match. Request a review."); continue;
    }
    const source = sources.get(mainLineId);
    if (!source || !name) { exclude("Check the current item, group, unit and required catalogue details."); continue; }
    const { line } = source;
    const revision = byRevision.get(selection.id);
    if (line.revisionId !== selection.id || line.revisionStatus !== "active" || line.itemStatus !== "active" ||
        line.itemVersion !== row.version || line.revisionVersion !== revision?.version || revision.status !== "active" ||
        revision.mainLineId !== mainLineId || revision.completeness?.blockers?.length) {
      exclude("The current item revision is incomplete or changed. Request a review."); continue;
    }
    if (line.itemType === "temporary") { exclude("Add this item manually and request price approval for the saved line."); continue; }
    if (!line.clientVisible) { exclude("This item is for internal use only."); continue; }
    const unit = activeUnits.get(line.uom.id);
    if (!unit || unit.name !== line.uom.name || unit.code !== line.uom.code || unit.decimalScale !== line.uom.decimalScale ||
      !line.uom.name.trim() || !line.uom.code.trim() || line.dimensionsMandatory && !line.dimensionRule) {
      exclude("Request a valid unit or measurement rule for this item."); continue;
    }
    const roomIds = [...new Set<string>(rooms.filter(room =>
      isMainLineApplicableToRoom(line.applicableRoomCategories, room.typeId)).map(room => room.id))].sort();
    if (!roomIds.length) { exclude("No selected room supports this item. Check the saved room types."); continue; }
    const choices = await eligibleChoices(source, canChooseMode && special.has(line.basketId), session);
    if (!choices.length) { exclude("No permitted tier and pricing mode has a complete current price."); continue; }
    candidates.push({ mainLineId, name, basketId: line.basketId, subBasketId: line.subBasketId, revisionId: line.revisionId,
      unit: line.uom.name, decimalScale: line.uom.decimalScale, dimensionsMandatory: line.dimensionsMandatory, roomIds, choices });
  }
  // Include even non-candidate rule versions. A changed dependency or selection can affect
  // the reviewed result without changing the source line's own published price.
  const fingerprint = digest({ estimateId: estimate._id ?? estimate.id, candidates, excluded, baskets, rows, sections, units,
    revisions: revisions.map(item => [item._id, item.status, item.version]),
    pricing: [...sources.values()].map(({ line }) => [line.id, line.designRulesDigest, line.tierPricing, line.dimensionRule])
      .sort(([id], [other]) => String(id).localeCompare(String(other))) });
  return { manualUnavailable: rows.length - sources.size, manualAvailable: sources.size,
    eligibleCount: candidates.length, excluded, candidates, fingerprint };
}
