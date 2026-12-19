import { calculateEstimateSellingAmountPaise, calculateEstimateSellingBreakdown } from "../../../../shared/estimation/estimateProfit";
import { allocateEstimatePayables } from "../../../../shared/estimation/estimateGstPresentation";
import { calculateEstimatePmcPayable } from "../../../../shared/estimation/estimatePmcPayable";
import { isMainLineApplicableToRoom } from "../../../../shared/estimation/estimateRoomOptions";
import { estimateAggregatePricingMatchesLine, readEstimateAggregatePricing, toEstimateAggregatePricing, type EstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";
import { ESTIMATE_COMPONENT_PRICING_BASIS, estimateComponentPricingMatchesLine, readEstimateComponentPricing, type EstimateComponentPricing } from "../../../../shared/estimation/estimateComponentPricing";
import { calculateDimensionQuantity, estimateDimensionRulesEqual, type EstimateDimensions, type EstimateDimensionRule } from "../../../../shared/estimation/estimateDimensions";
import type { KnowledgeModeTier } from "../../../../shared/knowledge/knowledgeModeTiers";
import type { CustomCostApprovalReference, CustomCostingLineState } from "../../../../shared/estimation/estimateCustomCosting";
import type { EstimationCatalogue, EstimationCatalogueBasket, EstimationCatalogueMainLine, EstimationCatalogueSubBasket, EstimationCatalogueTemporaryItem, EstimationModeBaseRatesPaise, EstimationInHouseComponent, EstimationTierPricing, EstimationBasePriceAvailability } from "./estimationCatalogueApi";
import type { ConfiguredEstimateLine, EstimateClassification, EstimateCustomizationType, EstimatePricingMode, EstimateRateSource } from "./leadsApi";
import { estimationLinePricingMode, isEstimationLinePriceVisible, isEstimationTierBaseAvailable, isPositiveConfiguredPrice } from "./estimationCatalogueVisibility";

export interface ConfiguredEstimateRoom {
  id: string;
  label: string;
  typeId?: string;
}

export interface ConfiguredLineDraft {
  temporaryPricePending?: boolean;
  key: string;
  persistedId?: string;
  pmcPricing?: EstimationTierPricing["pmcPricing"];
  pmcVendorPayable?: true;
  pmcMarginSnapshot?: ConfiguredEstimateLine["pmcMarginSnapshot"];
  savedPmcAmountPaise?: number | null;
  savedStandardAmountPaise?: number | null;
  roomMismatch?: boolean;
  roomId: string;
  roomName: string;
  catalogueId: string;
  mainBasketId: string;
  mainBasketName: string;
  itemType: "main_line" | "temporary";
  classification?: EstimateClassification;
  customizationType?: EstimateCustomizationType;
  customCostApproval?: CustomCostApprovalReference;
  customCostingState?: CustomCostingLineState;
  savedCustomAmountPaise?: number | null;
  customCostHistorical?: boolean;
  pricingMode?: EstimatePricingMode;
  modeTier?: KnowledgeModeTier;
  applicableTiers?: KnowledgeModeTier[];
  tierPricing?: Partial<Record<KnowledgeModeTier, EstimationTierPricing>>;
  tierDetails?: EstimationCatalogueMainLine["tierDetails"];
  tierDescriptions?: EstimationCatalogueMainLine["tierDescriptions"];
  selectedInHouseComponentIds?: string[];
  rateSource?: EstimateRateSource;
  pricingBasis?: typeof ESTIMATE_COMPONENT_PRICING_BASIS;
  componentPricing?: EstimateComponentPricing;
  aggregatePricing?: EstimateAggregatePricing;
  inHouseUsage?: "estimator" | "execution" | null;
  inHousePricingState?: "ready" | "incomplete" | "invalid";
  configurationPricingChanged?: boolean;
  configurationPriceRefreshSource?: string;
  configurationPricingIssue?: string;
  componentPricingState?: "loading" | "ready" | "incomplete" | "error";
  componentPricingIssue?: string;
  componentPricingRetry?: () => void;
  componentPricingRefresh?: () => void;
  subBasketId: string | null;
  subBasketName: string | null;
  mainLineId: string;
  recommendationSourceMainLineIds?: string[];
  quantityBasis?: import("../../../../shared/estimation/roomMeasurements").QuantityBasis;
  quantityParentId?: string;
  tierPending?: boolean;
  mainLineName: string;
  hasConfiguredBasePrice?: boolean;
  basePriceAvailability?: EstimationBasePriceAvailability;
  estimateNotes?: string[];
  revisionId: string;
  itemStatus?: "draft" | "active" | "inactive";
  revisionStatus?: "draft" | "active";
  itemVersion?: number;
  revisionVersion?: number;
  sourceItemStatus?: "draft" | "active" | "inactive";
  sourceRevisionStatus?: "draft" | "active";
  sourceItemVersion?: number;
  sourceRevisionVersion?: number;
  uomId: string;
  uomName: string;
  uomDecimalScale: number;
  inHouseBaseRatePaise?: number | null;
  inHouseComponents?: EstimationInHouseComponent[];
  modeBaseRatesPaise?: EstimationModeBaseRatesPaise;
  dimensionsMandatory?: boolean;
  dimensionRule?: EstimateDimensionRule | null;
  dimensions?: EstimateDimensions;
  dimensionsNeedReview?: boolean;
  quantity: number;
  rateInput: string;
  included: boolean;
  sourceMissing: boolean;
  uomNeedsQuantityReview?: boolean;
  previousUomName?: string;
}

export function configuredLineKey(roomId: string, mainLineId: string): string {
  return JSON.stringify([roomId, mainLineId]);
}

export const configuredLineIsCustom = (line: Pick<ConfiguredLineDraft, "itemType" | "customizationType">) => line.itemType === "main_line" && line.customizationType === "custom";
export const configuredCustomPriceIsCurrent = (line: ConfiguredLineDraft) => configuredLineIsCustom(line) && line.rateSource === "designer_approved" &&
  (line.pricingMode !== "pmc" || line.customCostHistorical || line.pmcMarginSnapshot?.vendorAmountPaise !== undefined) &&
  Boolean(line.customCostApproval?.decisionId && line.customCostApproval.sourceFingerprint) &&
  (line.customCostingState === undefined || line.customCostingState === "approved" || line.customCostingState === "not_required") &&
  !line.configurationPricingChanged && !line.sourceMissing && !line.uomNeedsQuantityReview;

export const estimatePricingModeLabels: Record<EstimatePricingMode, string> = {
  pmc: "PMC", sub_vendor: "Sub-Vendor", in_house: "In-house"
};

type TierPricingSource = Pick<ConfiguredLineDraft, "modeTier" | "applicableTiers" | "tierPricing" | "pmcPricing" | "modeBaseRatesPaise" | "inHouseComponents" | "basePriceAvailability" | "hasConfiguredBasePrice" | "inHouseUsage" | "inHousePricingState">;

/** Tier selection is independent of whether its current pricing method is ready. */
export function configuredTierSelectionUnavailableReason(
  line: Pick<ConfiguredLineDraft, "applicableTiers"> & Partial<Pick<ConfiguredLineDraft, "sourceMissing">>,
  modeTier: KnowledgeModeTier
): string | null {
  if (line.sourceMissing) return "Current Configuration unavailable";
  return (line.applicableTiers ?? ["signature"]).includes(modeTier) ? null : "Not applicable";
}

/** Only legacy Signature may read the pre-tier catalogue fields. */
export function configuredTierPricing(line: TierPricingSource, modeTier: KnowledgeModeTier = line.modeTier ?? "signature"): EstimationTierPricing | undefined {
  if (!(line.applicableTiers ?? ["signature"]).includes(modeTier)) return undefined;
  if (line.tierPricing !== undefined) return line.tierPricing[modeTier];
  if (modeTier !== "signature") return undefined;
  return { pmcPricing: line.pmcPricing, modeBaseRatesPaise: line.modeBaseRatesPaise ?? { pmc: null, sub_vendor: null, in_house: null }, inHouseComponents: line.inHouseComponents, inHouseUsage: line.inHouseUsage, inHousePricingState: line.inHousePricingState };
}

function withSelectedTierPricing(line: ConfiguredLineDraft): ConfiguredLineDraft {
  const pricing = configuredTierPricing(line);
  const governed = pricing?.inHouseUsage !== undefined || pricing?.inHousePricingState !== undefined;
  return { ...line, pmcPricing: pricing?.pmcPricing, modeBaseRatesPaise: pricing?.modeBaseRatesPaise, inHouseComponents: governed ? undefined : pricing?.inHouseComponents,
    inHouseUsage: pricing?.inHouseUsage, inHousePricingState: pricing?.inHousePricingState,
    ...(governed ? { selectedInHouseComponentIds: undefined, componentPricing: undefined } : {}),
    inHouseBaseRatePaise: pricing?.modeBaseRatesPaise.in_house ?? null };
}

export function configuredTierUnavailableReason(line: TierPricingSource, modeTier: KnowledgeModeTier, mode?: EstimatePricingMode): string | null {
  if (!(line.applicableTiers ?? ["signature"]).includes(modeTier)) return "Not applicable";
  const pricing = configuredTierPricing(line, modeTier);
  if (!pricing) return "Not configured";
  const available = (selectedMode: EstimatePricingMode) => isEstimationTierBaseAvailable(line, modeTier, selectedMode) &&
    (selectedMode === "in_house" && pricing.inHousePricingState !== undefined ? pricing.inHousePricingState === "ready" : selectedMode === "in_house" && pricing.inHouseComponents !== undefined
      ? pricing.inHouseComponents.some(component => !component.unavailableReason && isPositiveConfiguredPrice(component.baseRatePaise))
      : isPositiveConfiguredPrice(pricing.modeBaseRatesPaise[selectedMode]) ||
        selectedMode !== "pmc" && pricing.modeBaseRatesPaise[selectedMode] === 0 &&
        pricing.profitPricing?.[selectedMode]?.some(scope => isPositiveConfiguredPrice(scope.baseRatePaise)));
  return (mode ? available(mode) : (["pmc", "sub_vendor", "in_house"] as const).some(available)) ? null : "Price not configured";
}

export function configuredLineCanInclude(line: ConfiguredLineDraft): boolean {
  const mode = estimationLinePricingMode(line);
  if (configuredLineIsCustom(line)) return !line.roomMismatch && !line.sourceMissing && Boolean(mode) &&
    configuredTierSelectionUnavailableReason(line, line.modeTier ?? "signature") === null;
  return !line.roomMismatch && !line.sourceMissing && isEstimationLinePriceVisible(line, mode) &&
    configuredTierUnavailableReason(line, line.modeTier ?? "signature", mode) === null;
}

export function configuredModeBaseRate(line: TierPricingSource & Pick<ConfiguredLineDraft, "selectedInHouseComponentIds"> & Partial<Pick<ConfiguredLineDraft, "quantity" | "uomDecimalScale">>, mode: EstimatePricingMode): number | null {
  const pricing = configuredTierPricing(line);
  if (!pricing) return null;
  if (mode === "pmc" && line.quantity !== undefined && line.uomDecimalScale !== undefined) {
    return calculateEstimatePmcPayable(pricing.pmcPricing, line.quantity, line.uomDecimalScale)?.lisnoUnitRatePaise ?? null;
  }
  if (mode === "in_house" && (pricing.inHouseUsage !== undefined || pricing.inHousePricingState !== undefined)) return null;
  if (mode === "in_house" && pricing.inHouseComponents !== undefined) {
    const selected = line.selectedInHouseComponentIds ?? [];
    if (!selected.length || new Set(selected).size !== selected.length) return null;
    let total = 0;
    for (const id of selected) {
      const matches = pricing.inHouseComponents.filter((component) => component.id === id);
      const rate = matches.length === 1 && !matches[0]!.unavailableReason ? matches[0]!.baseRatePaise : null;
      if (rate === null || !Number.isSafeInteger(rate) || rate < 0) return null;
      total += rate;
      if (!Number.isSafeInteger(total)) return null;
    }
    return total;
  }
  const rate = pricing.modeBaseRatesPaise[mode];
  return typeof rate === "number" && Number.isSafeInteger(rate) && rate >= 0 ? rate : null;
}

export function configuredInHouseSelectionIssue(line: Pick<ConfiguredLineDraft, "pricingMode" | "inHouseComponents" | "selectedInHouseComponentIds" | "modeBaseRatesPaise" | "rateSource" | "modeTier" | "tierPricing" | "applicableTiers" | "inHouseUsage" | "inHousePricingState">): string | null {
  if (configuredInHouseGoverned(line)) return line.inHousePricingState && line.inHousePricingState !== "ready" ? "Configure the included In-house price in Configuration." : null;
  if (line.pricingMode !== "in_house" || line.inHouseComponents === undefined) return null;
  if (!line.selectedInHouseComponentIds?.length) return "Choose at least one In-house component.";
  const selected = line.selectedInHouseComponentIds;
  if (new Set(selected).size !== selected.length || selected.some((id) => line.inHouseComponents!.filter((component) => component.id === id && !component.unavailableReason).length !== 1)) return "Review unavailable selected In-house components.";
  return line.rateSource === "configuration" && configuredModeBaseRate(line, "in_house") === null ? "Configure costs for the selected In-house components in Configuration." : null;
}

export function configuredDimensionsIssue(line: Pick<ConfiguredLineDraft, "dimensionsMandatory" | "dimensionRule" | "dimensions" | "dimensionsNeedReview">): string | null {
  if (!line.dimensionsMandatory) return null;
  if (!line.dimensionRule) return "Configure a matching area unit before entering dimensions.";
  if (line.dimensionsNeedReview) return "Review and confirm dimensions for the current measurement rule.";
  return calculateDimensionQuantity(line.dimensionRule, line.dimensions) ? null : "Enter valid length, width and height before saving.";
}

/** Only deliberate mode/type changes adopt a configured rate. Historical prices stay manual. */
export function updateConfiguredLinePricing(
  line: ConfiguredLineDraft,
  change: Partial<ConfiguredLineDraft>,
  inheritedClassification: EstimateClassification = "standard"
): ConfiguredLineDraft {
  if (change.customizationType !== undefined && Object.keys(change).every(key => key === "customizationType")) {
    if ((line.customizationType ?? "standard") === change.customizationType) return line;
    const next = { ...line, customizationType: change.customizationType, customCostApproval: undefined,
      savedCustomAmountPaise: undefined, savedPmcAmountPaise: undefined, componentPricing: undefined,
      aggregatePricing: undefined, pricingBasis: undefined, customCostingState: undefined };
    return change.customizationType === "custom" ? { ...next, rateSource: "configuration", rateInput: "" }
      : updateConfiguredLinePricing(next, { rateSource: "configuration" }, inheritedClassification);
  }
  // Prices can only change through an explicit Configuration choice, never rate entry.
  if (configuredInHouseGoverned(line)) {
    const { selectedInHouseComponentIds: _ignoredSelection, ...governedChange } = change;
    change = governedChange;
  }
  const { rateInput: _ignoredRate, rateSource: _ignoredOrigin, ...allowedChange } = change;
  change = { ...allowedChange, ...(change.rateSource === "configuration" ? { rateSource: "configuration" as const } : {}) };
  if (!Object.keys(change).length) return line;
  if (line.dimensionsMandatory) {
    const measured = change.dimensions !== undefined || change.dimensionsNeedReview === false;
    const { quantity: _ignoredQuantity, ...rest } = change;
    change = { ...rest, ...(measured ? { quantity: calculateDimensionQuantity(line.dimensionRule, change.dimensions ?? line.dimensions)?.quantity ?? line.quantity } : {}) };
  }
  const classification = line.classification ?? inheritedClassification;
  const explicitTypeOrMode = change.classification !== undefined || change.pricingMode !== undefined;
  if (change.modeTier !== undefined) change = { ...change, tierPending: false };
  const tierChanged = change.modeTier !== undefined && change.modeTier !== (line.modeTier ?? "signature");
  const nextMode = change.classification === "standard" ? "sub_vendor" : change.pricingMode ??
    (classification === "standard" ? "sub_vendor" : line.pricingMode);
  if (change.modeTier !== undefined && (!nextMode || configuredTierSelectionUnavailableReason(line, change.modeTier))) return line;
  const pricingInputsChanged = ["quantity", "dimensions", "dimensionsNeedReview", "modeTier", "pricingMode", "classification", "selectedInHouseComponentIds", "rateInput", "included"].some(key => Object.hasOwn(change, key));
  const excludesSavedLine = line.persistedId && change.included === false && Object.keys(change).every(key => key === "included");
  const next = withSelectedTierPricing({ ...line, savedStandardAmountPaise: undefined, savedPmcAmountPaise: undefined, pmcVendorPayable: undefined, pmcMarginSnapshot: undefined, ...(explicitTypeOrMode ? { classification } : {}), ...change,
    ...(pricingInputsChanged && !excludesSavedLine ? { pricingBasis: undefined, componentPricing: undefined, aggregatePricing: undefined, componentPricingState: undefined, componentPricingIssue: undefined } : {}),
    ...(tierChanged ? { selectedInHouseComponentIds: [] } : {}) });
  if (configuredLineIsCustom(next)) {
    if (excludesSavedLine) return { ...next, customCostApproval: line.customCostApproval, savedCustomAmountPaise: line.savedCustomAmountPaise, pmcMarginSnapshot: line.pmcMarginSnapshot };
    return pricingInputsChanged ? { ...next, rateInput: "", rateSource: "configuration", customCostApproval: undefined,
      savedCustomAmountPaise: undefined, customCostingState: line.customCostApproval ? "stale" : undefined } : { ...next, pmcMarginSnapshot: line.pmcMarginSnapshot };
  }
  if (tierChanged || change.modeTier !== undefined && change.rateSource === "configuration") {
    const pricingMode = next.pricingMode ?? (classification === "standard" ? "sub_vendor" : undefined);
    const available = pricingMode && !configuredTierUnavailableReason(next, next.modeTier ?? "signature", pricingMode);
    return { ...next, pricingMode, rateSource: "configuration", rateInput: formatRateInput(available ? configuredModeBaseRate(next, pricingMode) : null) };
  }
  const mode = change.classification === "standard" && classification === "special"
    ? "sub_vendor"
    : change.pricingMode !== undefined && change.pricingMode !== line.pricingMode ? change.pricingMode : undefined;
  if (mode) return { ...next, pricingMode: mode, rateSource: "configuration", rateInput: formatRateInput(configuredModeBaseRate(next, mode)) };
  if (change.selectedInHouseComponentIds !== undefined && next.pricingMode === "in_house") {
    return { ...next, rateSource: "configuration", rateInput: formatRateInput(configuredModeBaseRate(next, "in_house")) };
  }
  if (next.pricingMode && (change.rateSource === "configuration" || next.pricingMode === "pmc" && pricingInputsChanged)) {
    return { ...next, rateSource: "configuration", rateInput: formatRateInput(configuredModeBaseRate(next, next.pricingMode)) };
  }
  return next;
}

export interface ConfiguredTierGroupScope {
  roomId: string;
  mainBasketId: string;
  subBasketId: string | null;
}
export type ConfiguredTierGroupChoice = "mode" | KnowledgeModeTier;
export const configuredTierGroupKey = (scope: ConfiguredTierGroupScope) =>
  JSON.stringify([scope.roomId, scope.mainBasketId, scope.subBasketId]);
export const configuredLineInTierGroup = (line: ConfiguredLineDraft, scope: ConfiguredTierGroupScope) =>
  line.included && line.roomId === scope.roomId && line.mainBasketId === scope.mainBasketId && line.subBasketId === scope.subBasketId;

/** Mode retains the editing session's original per-line choices; optional tiers adopt current Configuration. */
export function applyConfiguredGroupTier(lines: readonly ConfiguredLineDraft[], scope: ConfiguredTierGroupScope,
  choice: ConfiguredTierGroupChoice, baselines: ReadonlyMap<string, ConfiguredLineDraft>,
  inheritedClassification: EstimateClassification = "standard"
): { lines: ConfiguredLineDraft[]; baselines: Map<string, ConfiguredLineDraft> } | null {
  const group = lines.filter(line => configuredLineInTierGroup(line, scope));
  if (!group.length || choice !== "mode" && group.some(line => line.sourceMissing || configuredTierUnavailableReason(
    line, choice, line.pricingMode ?? ((line.classification ?? inheritedClassification) === "standard" ? "sub_vendor" : undefined)
  ))) return null;
  const nextBaselines = new Map(baselines);
  if (choice !== "mode") for (const line of group) if (!nextBaselines.has(line.key)) nextBaselines.set(line.key, line);
  return { baselines: nextBaselines, lines: lines.map(line => {
    if (!configuredLineInTierGroup(line, scope)) return line;
    if (choice !== "mode") return updateConfiguredLinePricing(line, { modeTier: choice, rateSource: "configuration" }, inheritedClassification);
    const original = nextBaselines.get(line.key);
    if (!original) return line;
    const restored = updateConfiguredLinePricing(line, { modeTier: original.modeTier ?? "signature" }, inheritedClassification);
    // Restore selection identities, but recompute against the current tier's Configuration and current quantity.
    const selected = updateConfiguredLinePricing(restored, { selectedInHouseComponentIds: original.selectedInHouseComponentIds?.slice(),
      rateSource: original.rateSource ?? "manual" }, inheritedClassification);
    return original.rateSource === "configuration" ? selected
      : { ...selected, rateSource: original.rateSource, rateInput: original.rateInput };
  }) };
}

export function deselectConfiguredRecommendationSources(
  lines: readonly ConfiguredLineDraft[],
  sourceKeys: ReadonlySet<string>
): ConfiguredLineDraft[] {
  const included = lines.filter(line => line.included && !sourceKeys.has(line.key));
  const reachable = new Set(included.filter(line => !line.recommendationSourceMainLineIds?.length).map(line => line.key));
  let changed = true;
  while (changed) {
    changed = false;
    for (const line of included) if (!reachable.has(line.key) && line.recommendationSourceMainLineIds?.some(id =>
      reachable.has(configuredLineKey(line.roomId, id)))) {
      reachable.add(line.key);
      changed = true;
    }
  }
  return lines.map(line => {
    if (!line.included) return line;
    if (!reachable.has(line.key)) return { ...line, included: false, recommendationSourceMainLineIds: [] };
    const origins = line.recommendationSourceMainLineIds?.filter(id => reachable.has(configuredLineKey(line.roomId, id)));
    return origins && origins.length !== line.recommendationSourceMainLineIds?.length
      ? { ...line, recommendationSourceMainLineIds: origins } : line;
  });
}

export function formatRateInput(ratePaise: number | null): string {
  if (ratePaise === null) return "";
  const whole = Math.floor(ratePaise / 100);
  const fraction = ratePaise % 100;
  return fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, "0").replace(/0$/u, "")}`;
}

export type ParsedRate =
  | { kind: "blank"; paise: null }
  | { kind: "invalid"; paise: null }
  | { kind: "value"; paise: number };

export function parseSellingRate(input: string): ParsedRate {
  const value = input.trim();
  if (!value) return { kind: "blank", paise: null };
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/u.test(value)) return { kind: "invalid", paise: null };
  const [rupees, fraction = ""] = value.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise)
    ? { kind: "value", paise }
    : { kind: "invalid", paise: null };
}

export function configuredInHouseGoverned(line: Pick<ConfiguredLineDraft, "pricingMode" | "inHouseUsage" | "inHousePricingState" | "aggregatePricing">): boolean {
  return line.pricingMode === "in_house" && (line.inHouseUsage !== undefined || line.inHousePricingState !== undefined || line.aggregatePricing !== undefined);
}

export function configuredAggregatePricing(line: ConfiguredLineDraft): EstimateAggregatePricing | null {
  return configuredInHouseGoverned(line) && !line.configurationPricingChanged && estimateAggregatePricingMatchesLine({ ...line, source: "configuration" })
    ? readEstimateAggregatePricing(line.aggregatePricing) : null;
}

export function configuredUsesComponentPricing(line: Pick<ConfiguredLineDraft, "pricingMode" | "rateSource" | "inHouseComponents" | "pricingBasis" | "inHouseUsage" | "inHousePricingState" | "aggregatePricing">): boolean {
  return line.pricingMode === "in_house" && line.rateSource === "configuration" &&
    (configuredInHouseGoverned(line) || line.inHouseComponents !== undefined || line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS);
}

export function configuredComponentPricing(line: ConfiguredLineDraft): EstimateComponentPricing | null {
  return !configuredInHouseGoverned(line) && configuredUsesComponentPricing(line) && estimateComponentPricingMatchesLine({ ...line, source: "configuration" })
    ? readEstimateComponentPricing(line.componentPricing) : null;
}

/** Attribution follows component targets, while source rows keep their catalogue identity. */
export function configuredAttributedAmountPaise(lines: readonly ConfiguredLineDraft[], basketId: string, subBasketId?: string | null, payables?: ReadonlyMap<string, number>): number | null {
  let total = 0n;
  const matches = (basket: string, subBasket: string | null) => basket === basketId && (subBasketId === undefined || subBasket === subBasketId);
  for (const line of lines) {
    if (!line.included) continue;
    if (!configuredUsesComponentPricing(line) || configuredInHouseGoverned(line)) {
      if (!matches(line.mainBasketId, line.subBasketId)) continue;
      const amount = payables ? payables.get(line.key) ?? null : configuredLineAmountPaise(line);
      if (amount === null) return null;
      total += BigInt(amount);
    } else {
      const pricing = configuredComponentPricing(line);
      if (!pricing) {
        const selected = line.inHouseComponents?.filter(component => line.selectedInHouseComponentIds?.includes(component.id));
        if (selected?.some(component => matches(component.basketId, component.subBasketId)) ||
            (!selected?.length && matches(line.mainBasketId, line.subBasketId))) return null;
        continue;
      }
      const linePayable = payables?.get(line.key);
      if (payables && linePayable === undefined) return null;
      const amounts = linePayable === undefined ? pricing.components.map(component => component.totalPaise)
        : allocateEstimatePayables(pricing.components.map(component => component.totalPaise), {
          subtotalPaise: pricing.totalPaise, gstPaise: linePayable - pricing.totalPaise
        });
      pricing.components.forEach((component, index) => {
        if (matches(component.basketId, component.subBasketId)) total += BigInt(amounts[index]!);
      });
    }
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  }
  return Number(total);
}

export function configuredPmcMargin(line: ConfiguredLineDraft) {
  if (line.pricingMode !== "pmc" || !line.included) return null;
  if (configuredLineIsCustom(line)) return line.customCostHistorical || configuredCustomPriceIsCurrent(line) ? line.pmcMarginSnapshot ?? null : null;
  if (line.savedPmcAmountPaise !== undefined) return line.pmcMarginSnapshot ?? null;
  if (line.sourceMissing || line.roomMismatch || line.uomNeedsQuantityReview || configuredDimensionsIssue(line)) return null;
  const pricing = calculateEstimatePmcPayable(configuredTierPricing(line)?.pmcPricing, line.quantity, line.uomDecimalScale);
  return pricing && { pmcMarginBps: pricing.pmcMarginBps, pmcMarginAmountPaise: pricing.pmcMarginAmountPaise, vendorAmountPaise: pricing.finalVendorChargesPaise };
}

export function configuredLineAmountPaise(line: ConfiguredLineDraft): number | null {
  if (!line.included) return 0;
  return configuredLinePreviewAmountPaise(line);
}

/** Estimate the selected conversion locally using the same quantity and pricing rules as its server preview. */
export function proposedCustomLinePricing(line: ConfiguredLineDraft): {
  unitRatePaise: number | null;
  amountPaise: number | null;
  issue: string | null;
} {
  const rate = parseSellingRate(line.rateInput);
  const unitRatePaise = rate.kind === "value" && rate.paise > 0 ? rate.paise : null;
  const unavailable = (issue: string) => ({ unitRatePaise, amountPaise: null, issue });
  if (unitRatePaise === null) return unavailable(rate.kind === "blank"
    ? "Enter a proposed Custom unit rate to calculate the total."
    : "Enter a positive unit rate with up to two decimal places.");
  if (line.sourceMissing || line.roomMismatch) return unavailable("Review this item's Configuration before previewing the change.");
  if (line.uomNeedsQuantityReview || configuredDimensionsIssue(line) ||
    configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) === null) {
    return unavailable("Enter valid measurements and quantity for this unit to calculate the total.");
  }
  if (line.pricingMode === "pmc") {
    const policy = configuredTierPricing(line)?.pmcPricing;
    if (!policy) return unavailable("The selected tier has no PMC pricing configuration.");
    const result = calculateEstimatePmcPayable({ ...policy, baseRatePaise: unitRatePaise }, line.quantity, line.uomDecimalScale);
    return result ? { unitRatePaise, amountPaise: result.lisnoFeePaise, issue: null }
      : unavailable("The total is unavailable for this vendor rate and quantity.");
  }
  if (line.pricingMode !== "sub_vendor" && line.pricingMode !== "in_house")
    return unavailable("Choose an available pricing mode before previewing.");
  const amountPaise = calculateEstimateSellingAmountPaise([{ baseRatePaise: unitRatePaise, profitBps: 0 }], line.quantity, line.uomDecimalScale);
  return amountPaise === null
    ? unavailable("The total is unavailable for this rate and quantity.")
    : { unitRatePaise, amountPaise, issue: null };
}

export function configuredLowQuantityPolicyUnavailable(line: ConfiguredLineDraft): boolean {
  if (line.itemType !== "main_line" || configuredLineIsCustom(line) || line.savedStandardAmountPaise !== undefined || line.rateSource !== "configuration" ||
    !["sub_vendor", "in_house"].includes(line.pricingMode ?? "") || configuredUsesComponentPricing(line)) return false;
  const scopes = configuredTierPricing(line)?.profitPricing?.[line.pricingMode as "sub_vendor" | "in_house"];
  return !scopes?.length || scopes.some(scope => scope.lowQuantity === undefined) ||
    calculateEstimateSellingBreakdown(scopes, 0, line.uomDecimalScale) === null;
}

export function configuredLinePreviewAmountPaise(line: ConfiguredLineDraft): number | null {
  if (line.tierPending) return null;
  if (configuredLineIsCustom(line) && line.customCostHistorical) return line.savedCustomAmountPaise ?? null;
  if (configuredLineIsCustom(line)) return configuredCustomPriceIsCurrent(line) && !configuredDimensionsIssue(line)
    ? line.savedCustomAmountPaise ?? null : null;
  if (line.savedPmcAmountPaise !== undefined && line.pricingMode === "pmc") return line.savedPmcAmountPaise;
  if (line.savedStandardAmountPaise !== undefined) return line.savedStandardAmountPaise;
  if (line.uomNeedsQuantityReview || configuredDimensionsIssue(line) || configuredLowQuantityPolicyUnavailable(line)) return null;
  if (line.pricingMode === "pmc") {
    if (configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) === null) return null;
    return calculateEstimatePmcPayable(configuredTierPricing(line)?.pmcPricing, line.quantity, line.uomDecimalScale)?.lisnoFeePaise ?? null;
  }
  if (configuredUsesComponentPricing(line)) return configuredAggregatePricing(line)?.totalPaise ?? configuredComponentPricing(line)?.totalPaise ?? null;
  const tierPricing = configuredTierPricing(line);
  const pricing = line.pricingMode && line.rateSource === "configuration"
    ? tierPricing?.profitPricing?.[line.pricingMode] : undefined;
  if (line.rateSource === "configuration" && tierPricing?.profitPricing !== undefined && !pricing) return null;
  if (pricing) {
    if (line.sourceMissing || line.roomMismatch || configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) === null) return null;
    return calculateEstimateSellingAmountPaise(pricing, line.quantity, line.uomDecimalScale);
  }
  const rate = parseSellingRate(line.rateInput);
  if (rate.kind !== "value") return null;
  const units = configuredQuantityUnits(line.quantity, line.uomDecimalScale, true);
  if (units === null) return null;
  const divisor = BigInt(10 ** line.uomDecimalScale);
  const amount = (BigInt(rate.paise) * BigInt(units) + divisor / 2n) / divisor;
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

/** Impact is read from the same priced line, never inferred for recorded historical totals. */
export function configuredLowQuantityImpact(line: ConfiguredLineDraft): { amountPaise: number; scope: "line" | "lisno_fee" } | null {
  if (!line.included || configuredDimensionsIssue(line) || line.uomNeedsQuantityReview) return null;
  const evidence = configuredAggregatePricing(line) ?? configuredComponentPricing(line);
  if (evidence?.lowQuantityImpactPaise !== undefined) return { amountPaise: evidence.lowQuantityImpactPaise, scope: "line" };
  if (configuredLineIsCustom(line) || line.savedStandardAmountPaise !== undefined || line.savedPmcAmountPaise !== undefined ||
    line.rateSource !== "configuration" || line.sourceMissing || line.roomMismatch || configuredUsesComponentPricing(line) || configuredLowQuantityPolicyUnavailable(line)) return null;
  const pricing = configuredTierPricing(line);
  if (line.pricingMode === "pmc") {
    if (!pricing?.pmcPricing) return null;
    const actual = calculateEstimatePmcPayable(pricing.pmcPricing, line.quantity, line.uomDecimalScale);
    const standard = calculateEstimatePmcPayable({ ...pricing.pmcPricing, impactBps: 0 }, line.quantity, line.uomDecimalScale);
    return actual && standard ? { amountPaise: actual.lisnoFeePaise - standard.lisnoFeePaise, scope: "lisno_fee" } : null;
  }
  const scopes = line.pricingMode ? pricing?.profitPricing?.[line.pricingMode] : undefined;
  const result = calculateEstimateSellingBreakdown(scopes, line.quantity, line.uomDecimalScale);
  return result ? { amountPaise: result.lowQuantityImpactPaise, scope: "line" } : null;
}

export function configuredQuantityUnits(quantity: number, decimalScale: number, included: boolean): number | null {
  if (!Number.isFinite(quantity) || quantity < 0 || (included && quantity === 0)) return null;
  const value = String(quantity);
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimalScale) return null;
  const units = Number(whole) * 10 ** decimalScale + Number(fraction.padEnd(decimalScale, "0"));
  return Number.isSafeInteger(units) ? units : null;
}

export function restoreConfiguredLine(line: ConfiguredEstimateLine): ConfiguredLineDraft {
  return {
    key: configuredLineKey(line.roomId, line.mainLineId),
    persistedId: line.id,
    ...(line.pricingMode !== "pmc" && line.customizationType !== "custom" ? { savedStandardAmountPaise: line.amountPaise } : {}),
    ...(line.pricingMode === "pmc" ? { savedPmcAmountPaise: line.amountPaise, pmcVendorPayable: line.pmcVendorPayable, pmcMarginSnapshot: line.pmcMarginSnapshot } : {}),
    roomMismatch: line.roomMismatch,
    roomId: line.roomId,
    roomName: line.roomName,
    catalogueId: line.catalogueId,
    mainBasketId: line.mainBasketId,
    mainBasketName: line.mainBasketName,
    itemType: line.itemType ?? "main_line",
    classification: line.classification ?? "standard",
    ...(line.itemType !== "temporary" ? { customizationType: line.customizationType ?? "standard" } : {}),
    customCostApproval: line.customCostApproval,
    ...(line.customizationType === "custom" ? { savedCustomAmountPaise: line.amountPaise } : {}),
    pricingMode: line.pricingMode,
    modeTier: line.modeTier ?? "signature",
    selectedInHouseComponentIds: line.selectedInHouseComponentIds,
    rateSource: line.rateSource ?? "manual",
    pricingBasis: line.pricingBasis,
    componentPricing: line.aggregatePricing || line.inHouseUsage !== undefined ? undefined : readEstimateComponentPricing(line.componentPricing) ?? undefined,
    aggregatePricing: readEstimateAggregatePricing(line.aggregatePricing) ?? undefined,
    inHouseUsage: line.inHouseUsage, inHousePricingState: line.inHousePricingState,
    configurationPricingChanged: line.configurationPricingChanged, configurationPricingIssue: line.configurationPricingIssue,
    subBasketId: line.subBasketId,
    subBasketName: line.subBasketName,
    mainLineId: line.mainLineId,
    recommendationSourceMainLineIds: line.recommendationSourceMainLineIds,
    quantityBasis: line.quantityBasis,
    quantityParentId: line.quantityParentId,
    mainLineName: line.mainLineName,
    estimateNotes: line.estimateNotes,
    revisionId: line.revisionId,
    sourceItemStatus: line.sourceItemStatus,
    sourceRevisionStatus: line.sourceRevisionStatus,
    sourceItemVersion: line.sourceItemVersion,
    sourceRevisionVersion: line.sourceRevisionVersion,
    uomId: line.uomId,
    uomName: line.uomName,
    uomDecimalScale: line.uomDecimalScale,
    dimensionsMandatory: line.dimensionsMandatory,
    dimensionRule: line.dimensionRule,
    dimensions: line.dimensions ? { ...line.dimensions } : undefined,
    dimensionsNeedReview: line.dimensionsNeedReview ?? line.configurationDimensionsChanged,
    quantity: line.quantity,
    rateInput: formatRateInput(line.ratePaise),
    included: line.included,
    sourceMissing: true,
    uomNeedsQuantityReview: line.configurationUomChanged === true,
    previousUomName: line.configurationUomChanged === true ? line.previousUomName ?? line.uomName : undefined
  };
}

function newLine(
  room: ConfiguredEstimateRoom,
  basket: EstimationCatalogueBasket,
  subBasket: EstimationCatalogueSubBasket | null,
  mainLine: EstimationCatalogueMainLine | EstimationCatalogueTemporaryItem
): ConfiguredLineDraft {
  const inHouseBaseRatePaise = typeof mainLine.inHouseBaseRatePaise === "number" &&
    Number.isSafeInteger(mainLine.inHouseBaseRatePaise) && mainLine.inHouseBaseRatePaise >= 0
    ? mainLine.inHouseBaseRatePaise : null;
  const modeTier = (["signature", "premium", "functional"] as const).find(tier => !configuredTierUnavailableReason(mainLine, tier, "sub_vendor")) ?? "signature";
  return withSelectedTierPricing({
    key: configuredLineKey(room.id, mainLine.mainLineId),
    roomId: room.id,
    roomName: room.label,
    catalogueId: mainLine.mainLineId,
    mainBasketId: basket.id,
    mainBasketName: basket.name,
    itemType: mainLine.itemType ?? "main_line",
    ...(mainLine.itemType !== "temporary" ? { customizationType: "standard" } : {}),
    subBasketId: subBasket?.id ?? null,
    subBasketName: subBasket?.name ?? null,
    mainLineId: mainLine.mainLineId,
    mainLineName: mainLine.name,
    hasConfiguredBasePrice: mainLine.hasConfiguredBasePrice,
    basePriceAvailability: mainLine.basePriceAvailability,
    estimateNotes: mainLine.estimateNotes,
    revisionId: mainLine.revisionId,
    itemStatus: mainLine.itemStatus,
    revisionStatus: mainLine.revisionStatus,
    itemVersion: mainLine.itemVersion,
    revisionVersion: mainLine.revisionVersion,
    uomId: mainLine.uom.id,
    uomName: mainLine.uom.name,
    uomDecimalScale: mainLine.uom.decimalScale,
    modeTier,
    applicableTiers: mainLine.applicableTiers,
    tierPricing: mainLine.tierPricing,
    tierDetails: mainLine.tierDetails,
    tierDescriptions: mainLine.tierDescriptions,
    inHouseBaseRatePaise,
    inHouseComponents: mainLine.inHouseComponents,
    inHouseUsage: mainLine.inHouseUsage, inHousePricingState: mainLine.inHousePricingState,
    ...(mainLine.inHouseComponents !== undefined ? { selectedInHouseComponentIds: [] } : {}),
    pmcPricing: mainLine.pmcPricing,
    modeBaseRatesPaise: mainLine.modeBaseRatesPaise,
    pricingMode: "sub_vendor",
    rateSource: "configuration",
    dimensionsMandatory: mainLine.dimensionsMandatory,
    dimensionRule: mainLine.dimensionRule,
    quantity: mainLine.dimensionsMandatory ? Number.NaN : 1,
    rateInput: formatRateInput(configuredModeBaseRate({ ...mainLine, modeTier }, "sub_vendor")),
    included: false,
    sourceMissing: false
  });
}

/** Materialize only the item explicitly chosen for one room. */
function findConfiguredSource(
  catalogue: EstimationCatalogue,
  target: { mainLineId: string; basketId: string; subBasketId: string | null }
) {
  const basket = catalogue.items.find(item => item.id === target.basketId);
  if (!basket) return null;
  const subBasket = target.subBasketId === null ? null : basket.subBaskets.find(item => item.id === target.subBasketId);
  if (target.subBasketId !== null && !subBasket) return null;
  const items = subBasket ? [...subBasket.mainLines, ...(subBasket.temporaryItems ?? [])] : basket.directTemporaryItems ?? [];
  const item = items.find(item => item.mainLineId === target.mainLineId);
  return item ? { basket, subBasket: subBasket ?? null, item } : null;
}

export function createConfiguredLine(catalogue: EstimationCatalogue, room: ConfiguredEstimateRoom,
  target: { mainLineId: string; basketId: string; subBasketId: string | null }): ConfiguredLineDraft | null {
  const source = findConfiguredSource(catalogue, target);
  return source && isMainLineApplicableToRoom(source.item.applicableRoomCategories, room.typeId)
    ? newLine(room, source.basket, source.subBasket, source.item) : null;
}

/** Local acknowledgement of one exact saved Configuration scope; never sent as pricing authority. */
export function configuredPricingSourceKey(line: Pick<ConfiguredLineDraft, "revisionId" | "itemVersion" | "revisionVersion" | "modeTier">): string {
  return JSON.stringify([line.revisionId, line.itemVersion, line.revisionVersion, line.modeTier ?? "signature"]);
}

/** Refresh existing project drafts without creating rows for the available catalogue. */
export function buildConfiguredLines(
  catalogue: EstimationCatalogue,
  rooms: readonly ConfiguredEstimateRoom[],
  selectedMainBasketIds: ReadonlySet<string>,
  previous: readonly ConfiguredLineDraft[],
  preservePersisted = false
): ConfiguredLineDraft[] {
  const roomById = new Map(rooms.map(room => [room.id, room]));
  return [...new Map(previous.map(line => [line.key, line])).values()].flatMap<ConfiguredLineDraft>(saved => {
    const room = roomById.get(saved.roomId);
    if (!room) return [];
    const source = selectedMainBasketIds.has(saved.mainBasketId)
      ? findConfiguredSource(catalogue, { mainLineId: saved.mainLineId, basketId: saved.mainBasketId, subBasketId: saved.subBasketId })
      : null;
    if (source && !preservePersisted && saved.itemType === (source.item.itemType ?? "main_line") &&
      !isMainLineApplicableToRoom(source.item.applicableRoomCategories, room.typeId)) {
      return [{ ...saved, roomMismatch: true, sourceMissing: false }];
    }
    const fresh = source ? newLine(room, source.basket, source.subBasket, source.item) : null;
    if (!fresh) return [{ ...saved, ...(preservePersisted && saved.persistedId && configuredLineIsCustom(saved) ? { customCostHistorical: true } : {}), ...(preservePersisted ? {} : { savedStandardAmountPaise: undefined, savedPmcAmountPaise: undefined, pmcMarginSnapshot: undefined }), roomMismatch: undefined, sourceMissing: true, modeBaseRatesPaise: undefined, tierPricing: {}, tierDetails: undefined, tierDescriptions: undefined, inHouseComponents: undefined }];
    const sourceMissing = saved.mainBasketId !== fresh.mainBasketId ||
      saved.subBasketId !== fresh.subBasketId || saved.itemType !== fresh.itemType;
    const selectedFresh = withSelectedTierPricing({ ...fresh, modeTier: saved.modeTier ?? "signature" });
    const governed = saved.pricingMode === "in_house" && (selectedFresh.inHouseUsage !== undefined || selectedFresh.inHousePricingState !== undefined || saved.aggregatePricing !== undefined);
    const storedPricing = saved.aggregatePricing ?? saved.componentPricing;
    const refreshAccepted = saved.configurationPriceRefreshSource === configuredPricingSourceKey(selectedFresh);
    const pricingChanged = Boolean(saved.configurationPricingChanged || !configuredLineIsCustom(saved) && governed && saved.persistedId && !refreshAccepted && (!storedPricing ||
      storedPricing.revisionId !== fresh.revisionId || storedPricing.sourceItemVersion !== fresh.itemVersion || storedPricing.sourceRevisionVersion !== fresh.revisionVersion));
    if (preservePersisted && saved.persistedId) return {
      ...saved,
      ...(configuredLineIsCustom(saved) ? { customCostHistorical: true } : {}),
      roomMismatch: undefined,
      configurationPricingChanged: undefined,
      configurationPricingIssue: undefined,
      hasConfiguredBasePrice: fresh.hasConfiguredBasePrice,
      basePriceAvailability: fresh.basePriceAvailability,
      applicableTiers: fresh.applicableTiers,
      tierPricing: fresh.tierPricing,
      tierDetails: sourceMissing ? undefined : fresh.tierDetails,
      tierDescriptions: sourceMissing ? undefined : fresh.tierDescriptions,
      modeBaseRatesPaise: selectedFresh.modeBaseRatesPaise,
      inHouseBaseRatePaise: selectedFresh.inHouseBaseRatePaise,
      // Historical amounts use their saved pricing basis, never newly available live components.
      inHouseComponents: undefined,
      inHouseUsage: selectedFresh.inHouseUsage, inHousePricingState: selectedFresh.inHousePricingState,
      ...(governed ? { selectedInHouseComponentIds: undefined, componentPricing: undefined,
        aggregatePricing: saved.aggregatePricing ?? (saved.componentPricing ? toEstimateAggregatePricing(saved.componentPricing) : undefined) } : {}),
      sourceMissing
    };
    const uomChanged = saved.uomId !== fresh.uomId || Boolean(fresh.dimensionsMandatory && saved.uomDecimalScale !== fresh.uomDecimalScale);
    const dimensionsNeedReview = Boolean(fresh.dimensionsMandatory && (saved.dimensionsNeedReview ||
      saved.dimensionsMandatory !== true || !estimateDimensionRulesEqual(saved.dimensionRule, fresh.dimensionRule)));
    const measuredQuantity = fresh.dimensionsMandatory && !dimensionsNeedReview
      ? calculateDimensionQuantity(fresh.dimensionRule, saved.dimensions)?.quantity : undefined;
    return {
      ...selectedFresh,
      tierDetails: sourceMissing ? undefined : selectedFresh.tierDetails,
      tierDescriptions: sourceMissing ? undefined : selectedFresh.tierDescriptions,
      persistedId: saved.persistedId,
      pricingBasis: saved.pricingBasis,
      configurationPricingChanged: pricingChanged,
      configurationPriceRefreshSource: refreshAccepted ? saved.configurationPriceRefreshSource : undefined,
      configurationPricingIssue: pricingChanged ? "Configuration changed. Refresh price." : undefined,
      componentPricing: selectedFresh.inHouseUsage !== undefined || selectedFresh.inHousePricingState !== undefined ? undefined : saved.componentPricing,
      aggregatePricing: saved.aggregatePricing ?? ((selectedFresh.inHouseUsage !== undefined || selectedFresh.inHousePricingState !== undefined) && saved.componentPricing ? toEstimateAggregatePricing(saved.componentPricing) : undefined),
      dimensions: saved.dimensions ? { ...saved.dimensions } : undefined,
      dimensionRule: fresh.dimensionsMandatory ? fresh.dimensionRule : saved.dimensions ? saved.dimensionRule ?? fresh.dimensionRule : fresh.dimensionRule,
      dimensionsNeedReview,
      quantity: measuredQuantity ?? saved.quantity,
      pricingMode: saved.pricingMode,
      selectedInHouseComponentIds: selectedFresh.inHouseUsage !== undefined || selectedFresh.inHousePricingState !== undefined ? undefined : saved.selectedInHouseComponentIds,
      rateSource: configuredLineIsCustom(saved) ? saved.rateSource ?? "configuration" : saved.pricingMode === "pmc" && saved.included ? "configuration" : saved.rateSource ?? "manual",
      rateInput: configuredLineIsCustom(saved) ? saved.rateInput : saved.pricingMode === "pmc" && (saved.included || saved.rateSource === "configuration") ? formatRateInput(configuredModeBaseRate({ ...selectedFresh, quantity: measuredQuantity ?? saved.quantity }, "pmc"))
        : saved.rateSource === "configuration" && saved.pricingMode &&
        !configuredTierUnavailableReason(selectedFresh, saved.modeTier ?? "signature", saved.pricingMode)
        ? formatRateInput(configuredModeBaseRate({ ...selectedFresh, selectedInHouseComponentIds: saved.selectedInHouseComponentIds }, saved.pricingMode)) : saved.rateInput,
      included: saved.included,
      recommendationSourceMainLineIds: saved.recommendationSourceMainLineIds,
      tierPending: saved.tierPending,
      quantityBasis: saved.quantityBasis,
      quantityParentId: saved.quantityParentId,
      classification: saved.classification,
      ...(saved.itemType === "main_line" ? { customizationType: saved.customizationType ?? "standard" } : {}),
      customCostApproval: saved.customCostApproval,
      pmcMarginSnapshot: configuredLineIsCustom(saved) ? saved.pmcMarginSnapshot : undefined,
      savedCustomAmountPaise: saved.savedCustomAmountPaise,
      customCostingState: saved.customCostingState,
      customCostHistorical: undefined,
      sourceItemStatus: fresh.itemStatus,
      sourceRevisionStatus: fresh.revisionStatus,
      sourceItemVersion: fresh.itemVersion,
      sourceRevisionVersion: fresh.revisionVersion,
      sourceMissing,
      uomNeedsQuantityReview: Boolean(saved.uomNeedsQuantityReview || uomChanged),
      previousUomName: uomChanged ? saved.uomName : saved.previousUomName
    };
  });
}
