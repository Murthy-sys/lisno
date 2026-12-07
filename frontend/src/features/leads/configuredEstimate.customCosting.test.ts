import { describe, expect, it } from "vitest";
import { configuredLineFixtures, pmcPricingFixture } from "./configuredEstimate.test-fixture";
import { buildConfiguredLines, configuredLineAmountPaise, proposedCustomLinePricing, restoreConfiguredLine, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";
import { estimateInHousePreviewInput } from "./useEstimateInHousePricing";
import type { ConfiguredEstimateLine } from "./leadsApi";
import type { EstimationCatalogue } from "./estimationCatalogueApi";

const catalogue: EstimationCatalogue = { ineligibleLineCount: 0, items: [{ id: "basket", name: "Joinery", displayOrder: 1,
  subBaskets: [{ id: "sub", basketId: "basket", name: "Cabinets", displayOrder: 1, mainLines: [{ id: "main", mainLineId: "main", basketId: "basket", subBasketId: "sub", name: "Cabinet", displayOrder: 1,
    revisionId: "revision-current", itemStatus: "active", revisionStatus: "active", itemVersion: 4, revisionVersion: 6,
    modeBaseRatesPaise: { sub_vendor: 1000, pmc: 500, in_house: 2000 }, uom: { id: "uom", code: "SQFT", name: "sq ft", decimalScale: 2 } }] }] }] };
const rooms = [{ id: "kitchen", label: "Kitchen" }, { id: "bedroom", label: "Bedroom" }];
function approvedLines() {
  return configuredLineFixtures(catalogue, rooms, new Set(["basket"])).map<ConfiguredLineDraft>((line, i) => ({ ...line,
    persistedId: `line-${i}`, included: true, customizationType: "custom", pricingMode: "sub_vendor", rateSource: "designer_approved",
    quantity: i ? 9 : 7, rateInput: i ? "125.50" : "80.25", savedCustomAmountPaise: i ? 112950 : 56175,
    customCostApproval: { decisionId: `decision-${i}`, sourceFingerprint: `source-${i}` } }));
}

describe("Custom estimate pricing authority", () => {
  it("prices a proposed revision per unit and uses a vendor rate for PMC", () => {
    const line = { ...approvedLines()[0]!, customCostApproval: undefined, rateSource: "configuration" as const,
      quantity: 2.5, rateInput: "30.25" };
    expect(proposedCustomLinePricing(line)).toEqual({ unitRatePaise: 3025, amountPaise: 7563, issue: null });
    expect(proposedCustomLinePricing({ ...line, pricingMode: "in_house" }).amountPaise).toBe(7563);
    expect(proposedCustomLinePricing({ ...line, pricingMode: "pmc", pmcPricing: pmcPricingFixture(4000) }))
      .toEqual({ unitRatePaise: 3025, amountPaise: 1513, issue: null });
    expect(proposedCustomLinePricing({ ...line, quantity: 2.555 }).amountPaise).toBeNull();
    expect(proposedCustomLinePricing({ ...line, rateInput: "0" }).unitRatePaise).toBeNull();
    expect(configuredLineAmountPaise(line)).toBeNull();
  });

  it("retains distinct Designer selling snapshots across catalogue refresh and PMC/In-house modes", () => {
    for (const mode of ["sub_vendor", "pmc", "in_house"] as const) {
      const lines = approvedLines().map(line => ({ ...line, pricingMode: mode, ...(mode === "pmc" ? { pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: line.savedCustomAmountPaise!, vendorAmountPaise: line.savedCustomAmountPaise! * 5 } } : {}) }));
      const updated = buildConfiguredLines(catalogue, rooms, new Set(["basket"]), lines);
      expect(updated.map(configuredLineAmountPaise)).toEqual([56175, 112950]);
      expect(updated.map(line => line.rateSource)).toEqual(["designer_approved", "designer_approved"]);
      expect(updated.map(line => line.rateInput)).toEqual(["80.25", "125.50"]);
    }
  });

  it("invalidates only an edited line and requires fresh approval before displaying its amount", () => {
    const lines = approvedLines();
    const edited = updateConfiguredLinePricing(lines[0]!, { quantity: 8 });
    expect(configuredLineAmountPaise(edited)).toBeNull();
    expect(edited.customCostApproval).toBeUndefined();
    expect(edited.customCostingState).toBe("stale");
    expect(configuredLineAmountPaise(lines[1]!)).toBe(112950);
    expect(configuredLineAmountPaise({ ...lines[0]!, customCostingState: "stale" })).toBeNull();
  });

  it("does not calculate pending Custom amounts or run the ordinary In-house preview", () => {
    const line = approvedLines()[0]!;
    expect(configuredLineAmountPaise({ ...line, rateSource: "configuration", customCostApproval: undefined })).toBeNull();
    expect(estimateInHousePreviewInput({ ...line, pricingMode: "in_house", inHouseUsage: "estimator", rateSource: "configuration" })).toBeNull();
  });

  it("preserves immutable historical selling amounts without fabricating approval for new publication", () => {
    const historical = approvedLines().map(line => ({ ...line, rateSource: "configuration" as const, customCostApproval: undefined }));
    expect(buildConfiguredLines(catalogue, rooms, new Set(["basket"]), historical, true).map(configuredLineAmountPaise)).toEqual([56175, 112950]);
    expect(buildConfiguredLines({ items: [], ineligibleLineCount: 0 }, rooms, new Set(["basket"]), historical, true).map(configuredLineAmountPaise)).toEqual([56175, 112950]);
    expect(buildConfiguredLines(catalogue, rooms, new Set(["basket"]), historical, false).map(configuredLineAmountPaise)).toEqual([null, null]);
  });

  it("restores saved amounts by line identity and removes custom authority when switching to Standard", () => {
    const line = approvedLines()[0]!;
    const stored = { ...line, id: "line-0", source: "configuration", unit: "sq ft", uomCode: "SQFT", ratePaise: 8025, rate: 80.25, amount: 561.75, amountPaise: 56175,
      specification: null } as ConfiguredEstimateLine;
    const restored = restoreConfiguredLine(stored);
    expect(restored.savedCustomAmountPaise).toBe(56175);
    const hydrated = buildConfiguredLines(catalogue, rooms, new Set(["basket"]), [restored])[0]!;
    expect(configuredLineAmountPaise(hydrated)).toBe(56175);
    const standard = updateConfiguredLinePricing(line, { customizationType: "standard" });
    expect(standard.customCostApproval).toBeUndefined(); expect(standard.savedCustomAmountPaise).toBeUndefined();
    expect(standard.rateSource).toBe("configuration"); expect(standard.rateInput).toBe("10");
  });
});
