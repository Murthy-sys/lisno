import type { ClientSession } from "mongoose";
import { estimateDimensionSnapshotValid } from "../domain/estimate-dimension-snapshot.js";
import { isCustomCostLine } from "../domain/estimate-custom-costing.js";
import { calculateEstimateSellingAmountPaise, estimatePricingMetadataIsValid } from "../domain/estimate-mode-pricing.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateExistingItemRevisionModel } from "../models/EstimateExistingItemRevision.js";
import { resolveEstimateInHouseSelection } from "./estimate-component-pricing.service.js";
import type { CustomCostSource } from "./estimate-custom-costing-pricing.js";
import { estimatorCatalogueTierPricing } from "./estimator-catalogue.service.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";

type Row = Record<string, any>;

export function invalidRevisionCustomPrice() {
  return new ApiError(400, "ESTIMATE_REVISION_CUSTOM_PRICE_INVALID", "Enter a valid Custom unit rate for the selected approved item.");
}

export function revisionCustomApprovalId(line: Row): string | undefined {
  const id = line.customCostApproval?.decisionId;
  return typeof id === "string" && id.startsWith("estimate-revision-") ? id : undefined;
}

export function revisionCustomPriceFingerprint(estimateId: string, line: Row, proposedUnitRatePaise: number): string {
  return quotationSnapshotDigest({
    estimateId, proposedUnitRatePaise, lineId: line.id, roomId: line.roomId, mainLineId: line.mainLineId,
    itemType: line.itemType, customizationType: line.customizationType, revisionId: line.revisionId,
    sourceItemVersion: line.sourceItemVersion, sourceRevisionVersion: line.sourceRevisionVersion,
    uomId: line.uomId, uomDecimalScale: line.uomDecimalScale, quantity: line.quantity,
    pricingMode: line.pricingMode, modeTier: line.modeTier ?? "signature", classification: line.classification ?? "standard",
    dimensions: line.dimensions ?? null, dimensionRule: line.dimensionRule ?? null,
    components: [...(line.selectedInHouseComponentIds ?? [])].sort(), ratePaise: line.ratePaise, amountPaise: line.amountPaise,
    pmcVendorPayable: line.pmcVendorPayable === true, pmcMarginSnapshot: line.pmcMarginSnapshot ?? null
  });
}

/** Prices a proposed revision only. The assigned reviewer supplies the separate approval evidence. */
export function priceRevisionCustomConversion(line: Row, proposedUnitRatePaise: number, source: CustomCostSource): Row {
  if (!isCustomCostLine(line) || !line.included || !line.id || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
      !Number.isSafeInteger(proposedUnitRatePaise) || proposedUnitRatePaise <= 0 || !estimateDimensionSnapshotValid(line) ||
      line.mainLineId !== source.line.mainLineId || line.revisionId !== source.line.revisionId ||
      line.sourceItemVersion !== source.line.itemVersion || line.sourceRevisionVersion !== source.line.revisionVersion ||
      line.uomId !== source.line.uom.id || line.uomDecimalScale !== source.line.uom.decimalScale ||
      !estimatePricingMetadataIsValid({ ...line, rateSource: "designer_approved" })) throw invalidRevisionCustomPrice();

  const tier = estimatorCatalogueTierPricing(source.line, line.modeTier ?? "signature");
  if (!tier) throw invalidRevisionCustomPrice();

  if (line.pricingMode === "pmc") {
    const payable = tier.pmcPricing && calculateEstimatePmcPayable({ ...tier.pmcPricing, baseRatePaise: proposedUnitRatePaise },
      line.quantity, source.line.uom.decimalScale);
    if (!payable) throw invalidRevisionCustomPrice();
    return { rateSource: "designer_approved", ratePaise: payable.lisnoUnitRatePaise, rate: payable.lisnoUnitRatePaise / 100,
      amountPaise: payable.lisnoFeePaise, amount: payable.lisnoFeePaise / 100, pmcVendorPayable: true,
      pmcMarginSnapshot: { pmcMarginBps: payable.pmcMarginBps, vendorAmountPaise: payable.finalVendorChargesPaise,
        vendorUnitRatePaise: payable.revisedUnitRatePaise, pmcMarginAmountPaise: payable.pmcMarginAmountPaise } };
  }

  if (line.pricingMode === "in_house" && tier.inHouseComponents) {
    resolveEstimateInHouseSelection(source, line.modeTier ?? "signature", line.selectedInHouseComponentIds);
  }
  if (line.pricingMode !== "sub_vendor" && line.pricingMode !== "in_house") throw invalidRevisionCustomPrice();
  const amountPaise = calculateEstimateSellingAmountPaise([{ baseRatePaise: proposedUnitRatePaise, profitBps: 0 }],
    line.quantity, source.line.uom.decimalScale);
  if (amountPaise === null) throw invalidRevisionCustomPrice();
  return { rateSource: "designer_approved", ratePaise: proposedUnitRatePaise, rate: proposedUnitRatePaise / 100,
    amountPaise, amount: amountPaise / 100 };
}

/** Recover a selling rate only from the exact, internally reviewed revision. */
export async function approvedRevisionCustomSelling(estimateId: string, line: Row, source: CustomCostSource,
  session?: ClientSession): Promise<Row | null> {
  const requestId = revisionCustomApprovalId(line);
  if (!requestId) return null;
  const query = EstimateExistingItemRevisionModel.findOne({ _id: requestId, estimateId, lineId: line.id,
    status: { $in: ["approved", "awaiting_client"] }, reviewedAt: { $type: "date" }, reviewerId: { $type: "string" },
    proposedCustomUnitRatePaise: { $gt: 0 } }).select("+proposal");
  if (session) query.session(session);
  const request = await query.lean();
  const proposed = request?.proposal?.lineItems?.find((candidate: Row) => candidate.id === line.id);
  const rate = request?.proposedCustomUnitRatePaise;
  if (!proposed || rate == null || proposed.customCostApproval?.decisionId !== requestId ||
      proposed.customCostApproval?.sourceFingerprint !== line.customCostApproval.sourceFingerprint) return null;
  try {
    const selling = priceRevisionCustomConversion(line, rate, source);
    const fingerprint = revisionCustomPriceFingerprint(estimateId, { ...line, ...selling }, rate);
    if (fingerprint !== line.customCostApproval.sourceFingerprint ||
        fingerprint !== revisionCustomPriceFingerprint(estimateId, proposed, rate)) return null;
    return { ...selling, customCostApproval: line.customCostApproval };
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}
