import type { ClientSession } from "mongoose";
import type { EstimateItemReview } from "../contracts/estimate-item-reviews.js";
import { multiplyMoneyByQuantity, parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS } from "../domain/estimate-component-pricing.js";
import { customCostDigest as digest } from "../domain/estimate-custom-costing.js";
import { estimateDimensionSnapshotValid } from "../domain/estimate-dimension-snapshot.js";
import { estimateDimensionRulesEqual } from "../domain/estimate-dimensions.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { calculateEstimateSellingAmountPaise } from "../domain/estimate-profit.js";
import { currentEstimateLineRateMatches } from "../domain/estimate-mode-pricing.js";
import { isMainLineApplicableToRoom } from "../domain/estimate-room-options.js";
import { currentEstimateComponentPricingMatches } from "./estimate-component-pricing.service.js";
import { estimatorCatalogueTierPricing, type EstimatorCatalogueLine, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";

type Row = Record<string, any>;
type Sources = Awaited<ReturnType<typeof resolveEstimatorCatalogueLines>>;
export const temporary = (line: Row) => line.itemType === "temporary" && line.included !== false;
export const roomFor = (estimate: Row, roomId: string) => (estimate.rooms as Row[] | undefined)?.find(room => room.id === roomId);
export const scopeMatches = (estimate: Row, review: Row) =>
  (estimate._id ?? estimate.id) === review.estimateId && estimate.ownerId === review.requesterId &&
  estimate.leadId === review.leadId && (review.projectId == null || review.projectId === estimate.projectId);

export function roomDetails(room: Row) {
  return { roomId: room.id, roomName: room.label ?? room.name ?? room.id, roomTypeId: room.typeId };
}

function pricedMatch(source: EstimatorCatalogueLine, quantity: number) {
  return source.applicableTiers.some(modeTier => {
    const tier = estimatorCatalogueTierPricing(source, modeTier);
    if (!tier) return false;
    const available = source.basePriceAvailability[modeTier];
    const scale = source.uom.decimalScale;
    return available.sub_vendor && (calculateEstimateSellingAmountPaise(tier.profitPricing?.sub_vendor, quantity, scale) ?? 0) > 0 ||
      available.pmc && (calculateEstimatePmcPayable(tier.pmcPricing, quantity, scale)?.lisnoFeePaise ?? 0) > 0 ||
      available.in_house && (tier.inHousePricingState === "ready" ||
        (calculateEstimateSellingAmountPaise(tier.profitPricing?.in_house, quantity, scale) ?? 0) > 0);
  });
}
export function currentMatch(source: EstimatorCatalogueLine | undefined, details: Row) {
  if (!source || source.itemStatus !== "active" || source.revisionStatus !== "active" ||
      !isMainLineApplicableToRoom(source.applicableRoomCategories, details.roomTypeId) ||
      !source.name.trim() || source.dimensionsMandatory && !source.dimensionRule || !pricedMatch(source, details.quantity ?? 1)) return;
  if (details.unit && ![source.uom.id, source.uom.code, source.uom.name].some(unit => unit.toLowerCase() === details.unit.toLowerCase())) return;
  if (details.quantity != null) {
    try { parseScaledDecimal(String(details.quantity), source.uom.decimalScale); }
    catch { return; }
  }
  return { mainLineId: source.mainLineId, mainLineName: source.name, basketId: source.basketId,
    subBasketId: source.subBasketId, revisionId: source.revisionId, itemVersion: source.itemVersion,
    revisionVersion: source.revisionVersion, uomId: source.uom.id };
}

// Deliberately omit the estimate version, labels and unrelated rows. Saved row identity and
// measured inputs must survive unchanged, even if an edit happens to leave the total unchanged.
function savedBasis(line: Row, room: Row) {
  const fields = ["id", "source", "itemType", "roomId", "mainLineId", "catalogueId", "mainBasketId", "subBasketId",
    "revisionId", "sourceItemVersion", "sourceRevisionVersion", "sourceItemStatus", "sourceRevisionStatus",
    "unit", "uomId", "uomCode", "uomDecimalScale", "quantity", "quantityBasis", "quantityParentId", "dimensions",
    "dimensionRule", "dimensionsMandatory", "specification", "classification", "customizationType", "rateSource",
    "pricingMode", "modeTier", "pricingBasis", "selectedInHouseComponentIds", "componentPricing",
    "pmcVendorPayable", "ratePaise", "amountPaise"];
  // Tax allocation can move by a paise when unrelated rows change. Bind the reviewed
  // commercial split, not the estimate-wide tax basis carried on every PMC row.
  const pmc = line.pmcPaymentSplit;
  const split = pmc ? { version: pmc.version, marginBps: pmc.marginBps, vendorAmountPaise: pmc.vendorAmountPaise,
    lisnoAmountPaise: pmc.lisnoAmountPaise, discountAmountPaise: pmc.discountAmountPaise ?? 0 } : null;
  return { roomTypeId: room.typeId ?? null, split, ...Object.fromEntries(fields.map(key => [key, line[key] ?? null])) };
}

export function savedReviewCurrent(estimate: Row, review: Row) {
  const room = roomFor(estimate, review.details.roomId);
  if (!room || room.typeId !== review.details.roomTypeId || !scopeMatches(estimate, review)) return false;
  if (review.kind === "missing") return true;
  const line = (estimate.lineItems as Row[]).find(row => row.id === review.details.lineId);
  return !!line && temporary(line) && !!review.pricingInputs?.saved && digest(savedBasis(line, room)) === digest(review.pricingInputs.saved);
}

export async function priceEvidence(estimate: Row, line: Row, sources: Sources, session?: ClientSession) {
  const room = roomFor(estimate, line.roomId);
  const source = sources.get(line.mainLineId);
  const live = source?.line;
  if (!room || !line.id || !temporary(line) || line.source !== "configuration" || line.rateSource !== "configuration" ||
      !source || !live || live.itemType !== "temporary" || !live.name.trim() || line.catalogueId !== live.mainLineId ||
      !isMainLineApplicableToRoom(live.applicableRoomCategories, room.typeId) ||
      line.revisionId !== live.revisionId || line.sourceItemVersion !== live.itemVersion ||
      line.sourceRevisionVersion !== live.revisionVersion || line.sourceItemStatus !== live.itemStatus ||
      line.sourceRevisionStatus !== live.revisionStatus || line.mainBasketId !== live.basketId ||
      (line.subBasketId ?? null) !== live.subBasketId || line.unit !== live.uom.name || line.uomId !== live.uom.id ||
      line.uomCode !== live.uom.code || line.uomDecimalScale !== live.uom.decimalScale ||
      (line.dimensionsMandatory === true) !== live.dimensionsMandatory ||
      live.dimensionsMandatory && !estimateDimensionRulesEqual(line.dimensionRule, live.dimensionRule) ||
      !estimateDimensionSnapshotValid(line) || !Number.isSafeInteger(line.amountPaise) || line.amountPaise <= 0 ||
      !Number.isFinite(line.quantity) || line.quantity <= 0) return;
  const modeTier = line.modeTier ?? "signature";
  const tier = estimatorCatalogueTierPricing(live, modeTier);
  if (!tier) return;
  const components = line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS;
  if (components ? !await currentEstimateComponentPricingMatches(line, source, session)
    : !Number.isSafeInteger(line.ratePaise) || line.ratePaise <= 0 ||
      !currentEstimateLineRateMatches(line, tier, live.uom.decimalScale)) return;
  let adjustmentPaise = 0;
  if (!components) {
    try { adjustmentPaise = line.amountPaise - multiplyMoneyByQuantity(line.ratePaise, String(line.quantity), live.uom.decimalScale); }
    catch { return; }
  }
  const price: NonNullable<EstimateItemReview["price"]> = { ratePaise: line.ratePaise ?? null,
    amountPaise: line.amountPaise, adjustmentPaise, modeTier, pricingMode: line.pricingMode, revisionId: live.revisionId,
    sourceItemVersion: live.itemVersion, sourceRevisionVersion: live.revisionVersion,
    ...(line.dimensions && { dimensions: line.dimensions }),
    ...(line.pricingMode === "pmc" && { vendorAmountPaise: line.pmcPaymentSplit.vendorAmountPaise }) };
  const pricingInputs = { saved: savedBasis(line, room), price,
    policy: line.pricingMode === "pmc" ? tier.pmcPricing : line.pricingMode === "sub_vendor" ? tier.profitPricing?.sub_vendor : tier.profitPricing?.in_house };
  return { pricingInputs, fingerprint: digest(pricingInputs), details: { ...roomDetails(room), lineId: line.id,
    mainLineId: live.mainLineId, description: live.name, quantity: line.quantity, unit: line.unit, price } };
}

export async function reviewCurrent(estimate: Row, review: Row, sources: Sources, session?: ClientSession): Promise<boolean> {
  if (!savedReviewCurrent(estimate, review)) return false;
  if (review.kind === "missing") {
    if (review.status !== "matched") return true;
    const match = review.history.at(-1)?.match;
    return !!match && digest(currentMatch(sources.get(match.mainLineId)?.line, review.details) ?? null) === digest(match);
  }
  const line = (estimate.lineItems as Row[]).find(row => row.id === review.details.lineId)!;
  const evidence = await priceEvidence(estimate, line, sources, session);
  return !!evidence && !!review.details.price && evidence.fingerprint === review.fingerprint &&
    digest(review.pricingInputs) === review.fingerprint && digest(review.details.price) === digest(evidence.details.price);
}
