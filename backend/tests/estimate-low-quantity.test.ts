import { calculateEstimateComponentPricing } from "../src/services/estimate-component-pricing.service.js";
import { projectKnowledgeModeTierSection } from "../src/domain/ai-estimator-knowledge-mode-tiers.js";
import { describe, expect, it } from "vitest";
import { calculateEstimateSellingBreakdown, calculateEstimateSellingAmountPaise, calculateEstimateStandardSellingAmountPaise, readEstimateLowQuantityPolicy, type EstimateProfitScope } from "../src/domain/estimate-profit.js";
import { readEstimateProfitPricing, estimateModeSellingRatesPaise } from "../src/domain/estimate-mode-pricing.js";
import { calculateKnowledgeSubVendorPrice, calculateKnowledgeInHousePrice } from "../src/domain/ai-estimator-knowledge-mode-calculation.js";
import { calculateEstimatePmcPayable } from "../src/domain/estimate-pmc-payable.js";
import { estimatePriceIncludingGst } from "../src/domain/estimate-gst-presentation.js";

describe("estimate low quantity impact", () => {
  it.each([
    [20000, 1500, 23529, 2000, 25882, 30541],
    [7500, 3500, 11538, 750, 12692, 14977]
  ])("matches Configuration base %i with gross margin %i before GST", (baseRatePaise, profitBps, baseSellingPaise, lowQuantityImpactPaise, totalPaise, grossPaise) => {
    const scopes = [{ baseRatePaise, profitBps, lowQuantity: { limit: "12", impactBps: 1000 } }];
    expect(calculateEstimateSellingBreakdown(scopes, 1, 0)).toEqual({ baseSellingPaise, lowQuantityImpactPaise, totalPaise });
    expect(estimatePriceIncludingGst(totalPaise)).toBe(grossPaise);
    expect(calculateEstimateStandardSellingAmountPaise(scopes, 1, 0)).toBe(baseSellingPaise);
  });
  it("matches Configuration adjusted-unit and quantity rounding before gross margin", () => {
    // Configuration rounds adjusted unit 3 × 1.3 to 4, then extends 0.5 to 2 paise.
    expect(calculateEstimateSellingBreakdown([{ baseRatePaise: 3, profitBps: 5000,
      lowQuantity: { limit: "1.0", impactBps: 3000 } }], 0.5, 1)).toEqual({ baseSellingPaise: 4, lowQuantityImpactPaise: 0, totalPaise: 4 });
    expect(calculateEstimateSellingBreakdown([{ baseRatePaise: 10, profitBps: 5000,
      lowQuantity: { limit: "1.0", impactBps: 1000 } }], 0.5, 1)).toEqual({ baseSellingPaise: 10, lowQuantityImpactPaise: 1, totalPaise: 12 });
    expect(calculateEstimateSellingBreakdown([{ baseRatePaise: 0, profitBps: 9500,
      lowQuantity: { limit: "12", impactBps: 1000 } }], 1, 0)).toEqual({ baseSellingPaise: 0, lowQuantityImpactPaise: 0, totalPaise: 0 });
  });
  it.each([[0, 0, 0, 0], [1, 13333, 1500, 15333], [2.5, 33333, 3750, 38333], [2.501, 33347, 0, 33347]])("uses entered fractional quantity and inclusive limit: %s", (quantity, baseSellingPaise, lowQuantityImpactPaise, totalPaise) => {
    const scopes = [{ baseRatePaise: 10000, profitBps: 2500, lowQuantity: { limit: "2.500", impactBps: 1500 } }];
    expect(calculateEstimateSellingBreakdown(scopes, quantity, 3)).toEqual({ baseSellingPaise, lowQuantityImpactPaise, totalPaise });
    expect(calculateEstimateStandardSellingAmountPaise(scopes, 1, 0)).toBe(13333);
    expect(calculateKnowledgeSubVendorPrice({ baseRatePaise: 10000, subVendorMarginBps: 2500, lowQuantityLimit: "2.500", impactBps: 1500, quantity: String(quantity), quantityScale: 3 }).totalPaise).toBe(totalPaise);
  });
  it("uses each scope gross margin and its own adjusted base", () => {
    const scopes = [{ baseRatePaise: 101, profitBps: 2500, lowQuantity: { limit: "3", impactBps: 1500 } },
      { baseRatePaise: 202, profitBps: 1500, lowQuantity: { limit: "2", impactBps: 2500 } }];
    expect(calculateEstimateSellingBreakdown(scopes, 3, 0)).toEqual({ baseSellingPaise: 1117, lowQuantityImpactPaise: 45, totalPaise: 1177 });
    expect(estimatePriceIncludingGst(1177)).toBe(1389);
  });
  it("uses gross margin with zero impact and preserves zero-profit manual arithmetic", () => {
    expect(calculateEstimateSellingAmountPaise([{ baseRatePaise: 101, profitBps: 0 }], 3, 0)).toBe(303);
    expect(calculateEstimateSellingAmountPaise([{ baseRatePaise: 101, profitBps: 2500 }], 3, 0)).toBe(404);
    expect(calculateEstimateSellingAmountPaise([{ baseRatePaise: 101, profitBps: 2500, lowQuantity: { limit: "100", impactBps: 0 } }], 3, 0)).toBe(404);
  });
  it.each([null, {}, { limit: "3" }, { limit: "3", impactBps: null }, { limit: "3", impactBps: -1 }, { limit: "3.1", impactBps: 1000 }, { limit: "oops", impactBps: 1000 }])("fails closed for malformed explicit policy %j", lowQuantity => {
    expect(calculateEstimateSellingAmountPaise([{ baseRatePaise: 100, profitBps: 2000, lowQuantity } as EstimateProfitScope], 1, 0)).toBeNull();
  });
  it("normalizes omitted Configuration impact, but rejects missing required limit and unsafe amounts", () => {
    expect(readEstimateLowQuantityPolicy({ lowQuantityLimit: "2" })).toEqual({ limit: "2", impactBps: 1000 });
    expect(readEstimateProfitPricing({ subVendorMarginBps: 2000, modeCalculations: { sub_vendor: { baseRatePaise: 100 } } }).sub_vendor).toEqual([]);
    expect(calculateEstimateSellingAmountPaise([{ baseRatePaise: Number.MAX_SAFE_INTEGER, profitBps: 0, lowQuantity: { limit: "2", impactBps: 1 } }], 1, 0)).toBeNull();
  });
  it.each(["signature", "premium", "functional"] as const)("uses %s's exact policy for all non-PMC scopes and preserves standard rates", mode => {
    const values = { signature: [2, 1000], premium: [3, 2000], functional: [4, 3000] };
    const make = (limit: number, impactBps: number) => ({ subVendorMarginBps: 2500, modeCalculations: {
      sub_vendor: { baseRatePaise: 10000, lowQuantityLimit: String(limit), impactBps },
      in_house_labor: { baseRatePaise: 4000, startingMarkupBps: 2500, lowQuantityLimit: String(limit), impactBps },
      in_house_material: { baseRatePaise: 6000, startingMarkupBps: 2500, lowQuantityLimit: String(limit), impactBps } } });
    const [limit, impact] = values[mode]!;
    const section = { sectionKey: "advanced", applicability: "configured", payload: { ...make(2, 1000), tierConfigurations: { premium: { applicability: "configured", payload: make(3, 2000) }, functional: { applicability: "configured", payload: make(4, 3000) } } } };
    const payload = projectKnowledgeModeTierSection(section, mode).payload;
    for (const delivery of ["sub_vendor", "in_house"] as const) for (const quantity of [limit! - 1, limit!, limit! + 1]) {
      const scopes = readEstimateProfitPricing(payload, 0)[delivery];
      const settings = make(limit!, impact!).modeCalculations;
      const expected = delivery === "sub_vendor"
        ? calculateKnowledgeSubVendorPrice({ ...settings.sub_vendor, subVendorMarginBps: 2500, quantity: String(quantity), quantityScale: 0 }).totalPaise
        : calculateKnowledgeInHousePrice({ labor: { ...settings.in_house_labor, minimumMarkupBps: 0 }, material: { ...settings.in_house_material, minimumMarkupBps: 0 }, quantity: String(quantity), quantityScale: 0 }).totalPaise;
      expect(calculateEstimateSellingAmountPaise(scopes, quantity, 0)).toBe(expected);
      expect(estimateModeSellingRatesPaise(payload)[delivery]).toBe(13333);
    }
  });
  it("prices unequal component scopes once and emits only base-cost impact", () => {
    const configuration = [{ id: "component-a", basketId: "basket-a", subBasketId: "sub-a", inclusions: [], exclusions: [],
      labor: { baseRatePaise: 10000, lowQuantityLimit: "2", impactBps: 1000, startingMarkupBps: 2000, minimumMarkupBps: 1000 },
      material: { baseRatePaise: 20000, lowQuantityLimit: "1", impactBps: 3000, startingMarkupBps: 2500, minimumMarkupBps: 1000 } }];
    const source = { mainBasketName: "Basket A", subBasketName: "Sub A", line: { mainLineId: "line-a", revisionId: "revision-a", itemVersion: 1, revisionVersion: 1,
      applicableTiers: ["signature"], uom: { id: "uom-a", code: "EA", name: "Each", decimalScale: 0 },
      tierPricing: { signature: { modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null }, inHouseComponents: [{ id: "component-a", basketId: "basket-a", subBasketId: "sub-a", basketName: "Basket A", subBasketName: "Sub A", baseRatePaise: 30000 }] } } }
    } as unknown as Parameters<typeof calculateEstimateComponentPricing>[0];
    const small = calculateEstimateComponentPricing(source, "signature", 1, ["component-a"], configuration);
    const larger = calculateEstimateComponentPricing(source, "signature", 2, ["component-a"], configuration);
    expect(small).toMatchObject({ totalPaise: 48417, lowQuantityImpactPaise: 7000 });
    expect(larger).toMatchObject({ totalPaise: 80833, lowQuantityImpactPaise: 2000 });
    expect(larger.inputFingerprint).not.toBe(small.inputFingerprint);
    expect(JSON.stringify(larger)).not.toMatch(/impactBps|baseRatePaise|startingMarkup|lowQuantityLimit/);
    expect(estimatePriceIncludingGst(small.totalPaise)! + estimatePriceIncludingGst(larger.totalPaise)!).toBe(152515);
  });
  it.each([1, 2, 3])("PMC applies impact once while retaining additive fee split at quantity %s", quantity => {
    const result = calculateEstimatePmcPayable({ baseRatePaise: 10000, lowQuantityLimit: "2", impactBps: 1500, pmcMarginBps: 2000 }, quantity, 0)!;
    const vendor = quantity * (quantity <= 2 ? 11500 : 10000);
    expect(result.finalVendorChargesPaise).toBe(vendor);
    expect(result.lisnoFeePaise).toBe(vendor * .2);
    expect(result.totalPaise).toBe(vendor * 1.2);
    expect(estimatePriceIncludingGst(result.lisnoFeePaise)).toBe(Math.round(vendor * .2 * 1.18));
  });
});
