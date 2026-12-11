import { calculateEstimateSellingAmountPaise, calculateEstimateStandardSellingAmountPaise, readEstimateLowQuantityPolicy, type EstimateProfitPricing, type EstimateProfitScope } from "./estimate-profit.js";
import { calculateEstimatePmcPayable, readEstimatePmcPricing, type EstimatePmcPricing } from "./estimate-pmc-payable.js";
import { isKnowledgeModeTier } from "./ai-estimator-knowledge-mode-tiers.js";
import { hasInHouseComponents, selectedInHouseComponents, selectedInHouseBaseRate, type InHouseComponentRate } from "./ai-estimator-knowledge-in-house-components.js";

export { calculateEstimateSellingAmountPaise, type EstimateProfitPricing } from "./estimate-profit.js";

export const ESTIMATE_PRICING_MODES = ["pmc", "sub_vendor", "in_house"] as const;
export const ESTIMATE_RATE_SOURCES = ["configuration", "manual", "designer_approved"] as const;
export type EstimatePricingMode = (typeof ESTIMATE_PRICING_MODES)[number];
export type EstimateRateSource = (typeof ESTIMATE_RATE_SOURCES)[number];
export type EstimateModeBaseRatesPaise = Record<EstimatePricingMode, number | null>;

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** Split In-house settings take precedence, even when one of them is incomplete. */
export function estimateModeBaseRatesPaise(payload: unknown): EstimateModeBaseRatesPaise {
  const scopes = object(object(payload)?.modeCalculations);
  const base = (value: unknown): number | null => {
    const rate = object(value)?.baseRatePaise;
    return typeof rate === "number" && Number.isSafeInteger(rate) && rate >= 0 ? rate : null;
  };
  let inHouse = base(scopes?.in_house);
  if (scopes && (Object.hasOwn(scopes, "in_house_labor") || Object.hasOwn(scopes, "in_house_material"))) {
    const labor = base(scopes.in_house_labor);
    const material = base(scopes.in_house_material);
    inHouse = labor !== null && material !== null && Number.isSafeInteger(labor + material)
      ? labor + material : null;
  }
  return { pmc: base(scopes?.pmc), sub_vendor: base(scopes?.sub_vendor), in_house: hasInHouseComponents(payload) ? null : inHouse };
}

export function readEstimateProfitPricing(payload: unknown, quantityScale?: number): EstimateProfitPricing {
  const settings = object(payload);
  const scopes = object(settings?.modeCalculations);
  const profitScope = (baseRatePaise: unknown, profitBps: unknown, limit: number, settings: unknown): EstimateProfitScope | undefined => {
    if (typeof baseRatePaise !== "number" || !Number.isSafeInteger(baseRatePaise) || baseRatePaise < 0 ||
      typeof profitBps !== "number" || !Number.isSafeInteger(profitBps) || profitBps < 0 || profitBps > limit) return undefined;
    const lowQuantity = readEstimateLowQuantityPolicy(settings, quantityScale);
    return lowQuantity ? { baseRatePaise, profitBps, lowQuantity } : undefined;
  };
  const subVendor = profitScope(object(scopes?.sub_vendor)?.baseRatePaise, settings?.subVendorMarginBps, 9_500, scopes?.sub_vendor);
  const pricing: EstimateProfitPricing = { sub_vendor: subVendor ? [subVendor] : [] };
  if (!scopes || hasInHouseComponents(payload)) return pricing;
  const inHouseKeys = Object.hasOwn(scopes, "in_house_labor") || Object.hasOwn(scopes, "in_house_material")
    ? ["in_house_labor", "in_house_material"] : ["in_house"];
  const inHouse = inHouseKeys.map(key => {
    const cost = object(scopes[key]);
    return profitScope(cost?.baseRatePaise, cost?.startingMarkupBps, 9_999, cost);
  });
  pricing.in_house = inHouse.every(scope => scope !== undefined) ? inHouse : [];
  return pricing;
}

/** PMC publishes the vendor base. Other modes expose the unit selling price before GST. */
export function estimateModeSellingRatesPaise(payload: unknown, pmcPricing: EstimatePmcPricing | null | undefined = readEstimatePmcPricing(payload, 3), quantityScale?: number): EstimateModeBaseRatesPaise {
  const pricing = readEstimateProfitPricing(payload, quantityScale);
  return {
    pmc: pmcPricing?.baseRatePaise ?? null,
    sub_vendor: calculateEstimateStandardSellingAmountPaise(pricing.sub_vendor, 1, 0),
    in_house: calculateEstimateStandardSellingAmountPaise(pricing.in_house, 1, 0)
  };
}

export function estimatePricingMetadataIsValid(line: {
  classification?: unknown; pricingMode?: unknown; rateSource?: unknown; modeTier?: unknown;
}): boolean {
  const modeValid = line.pricingMode === undefined ||
    ESTIMATE_PRICING_MODES.some((mode) => mode === line.pricingMode);
  const sourceValid = line.rateSource === undefined ||
    ESTIMATE_RATE_SOURCES.some((source) => source === line.rateSource);
  return modeValid && sourceValid && (line.modeTier === undefined || isKnowledgeModeTier(line.modeTier)) &&
    (line.rateSource !== "configuration" || line.pricingMode !== undefined) &&
    (line.pricingMode === undefined || line.classification === "special" || line.pricingMode === "sub_vendor");
}

/** Missing configured prices match only null, never zero or an entered historical rate. */
export function estimateConfigurationRateMatches(line: {
  classification?: unknown; pricingMode?: unknown; rateSource?: unknown; modeTier?: unknown; ratePaise?: unknown; selectedInHouseComponentIds?: unknown;
}, bases: EstimateModeBaseRatesPaise, components?: readonly InHouseComponentRate[]): boolean {
  if (!estimatePricingMetadataIsValid(line)) return false;
  const hasSelection = Array.isArray(line.selectedInHouseComponentIds) && line.selectedInHouseComponentIds.length > 0;
  if (line.pricingMode !== "in_house" && hasSelection) return false;
  if (line.pricingMode === "in_house" && components !== undefined) {
    const selected = selectedInHouseComponents(components, line.selectedInHouseComponentIds);
    if (!selected || selected.some((component) => component.unavailableReason != null)) return false;
    if (line.rateSource !== "configuration") return true;
    const base = selectedInHouseBaseRate(components, line.selectedInHouseComponentIds);
    return base !== null && (line.rateSource !== "configuration" || line.ratePaise === base);
  }
  if (hasSelection) return false;
  return line.rateSource !== "configuration" || line.ratePaise === bases[line.pricingMode as EstimatePricingMode];
}

/** Validate PMC against the measured quantity, including legacy drafts with a manual rate. */
export function currentEstimateLineRateMatches(line: Parameters<typeof estimateConfigurationRateMatches>[0] & {
  quantity?: unknown; amountPaise?: unknown; pmcPaymentSplit?: unknown; pmcVendorPayable?: unknown;
}, pricing: { modeBaseRatesPaise: EstimateModeBaseRatesPaise; inHouseComponents?: readonly InHouseComponentRate[]; pmcPricing?: EstimatePmcPricing; profitPricing?: EstimateProfitPricing }, quantityScale: number): boolean {
  if (line.pricingMode !== "pmc") {
    const scopes = line.pricingMode === "sub_vendor" || line.pricingMode === "in_house" ? pricing.profitPricing?.[line.pricingMode] : undefined;
    if (scopes && line.rateSource === "configuration" &&
      (typeof line.quantity !== "number" || calculateEstimateSellingAmountPaise(scopes, line.quantity, quantityScale) !== line.amountPaise)) return false;
    return estimateConfigurationRateMatches(line, pricing.modeBaseRatesPaise, pricing.inHouseComponents);
  }
  if (line.rateSource !== "configuration" || typeof line.quantity !== "number") return false;
  const payable = calculateEstimatePmcPayable(pricing.pmcPricing, line.quantity, quantityScale);
  const split = object(line.pmcPaymentSplit);
  return !!payable && line.pmcVendorPayable === true && split?.version === 2 && split.marginBps === payable.pmcMarginBps &&
    split.vendorAmountPaise === payable.finalVendorChargesPaise && line.amountPaise === payable.lisnoFeePaise && line.ratePaise === payable.lisnoUnitRatePaise &&
    estimateConfigurationRateMatches(line, { ...pricing.modeBaseRatesPaise, pmc: payable.lisnoUnitRatePaise });
}
