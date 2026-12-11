import { configuredLineFixtures, pmcPricingFixture, zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import { describe, expect, it } from "vitest";

import { configuredInHouseSelectionIssue, configuredModeBaseRate, configuredTierUnavailableReason, configuredTierSelectionUnavailableReason, buildConfiguredLines, configuredLineAmountPaise, configuredLineKey, configuredLinePreviewAmountPaise, configuredQuantityUnits, createConfiguredLine, deselectConfiguredRecommendationSources, parseSellingRate, restoreConfiguredLine, updateConfiguredLinePricing } from "./configuredEstimate";
import { isEstimationLinePriceVisible } from "./estimationCatalogueVisibility";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { ConfiguredEstimateLine } from "./leadsApi";
import { componentDraftFixture } from "./estimateComponentPricing.testFixtures";

const catalogue: EstimationCatalogue = {
  ineligibleLineCount: 0,
  items: [{ id: "basket-a", name: "Joinery", displayOrder: 1, subBaskets: [{
    id: "sub-a", basketId: "basket-a", name: "Wardrobes", displayOrder: 1,
    mainLines: [{ id: "line-a", mainLineId: "line-a", basketId: "basket-a", subBasketId: "sub-a", name: "Wardrobe carcass", displayOrder: 1, revisionId: "rev-new", itemStatus: "draft", revisionStatus: "draft", itemVersion: 7, revisionVersion: 3, uom: { id: "uom-a", code: "SQFT", name: "sq ft", decimalScale: 2 } }]
  }] }]
};

describe("configured estimate line state", () => {
  it("requires Designer costing after selecting Custom across every pricing mode", () => {
    const inHouse = componentDraftFixture();
    const lines = [
      { ...inHouse, pricingMode: "sub_vendor" as const, classification: "standard" as const, rateInput: "72.15", pricingBasis: undefined, componentPricing: undefined },
      { ...inHouse, pricingMode: "pmc" as const, rateInput: "14.73", pricingBasis: undefined, componentPricing: undefined,
        savedPmcAmountPaise: 2971, pmcVendorPayable: true as const, pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 594 } },
      inHouse
    ];
    for (const line of lines) {
      const custom = updateConfiguredLinePricing(line, { customizationType: "custom" });
      expect(custom).toMatchObject({ customizationType: "custom", rateInput: "", rateSource: "configuration" });
      expect(configuredLineAmountPaise(custom)).toBeNull();
      expect(custom.componentPricing).toBeUndefined();
      expect(custom.savedPmcAmountPaise).toBeUndefined();
      expect(updateConfiguredLinePricing(custom, { customizationType: "standard" })).toMatchObject({ customizationType: "standard", rateSource: "configuration", customCostApproval: undefined });
    }
  });

  it("defaults and restores customization independently of classification and room", () => {
    const rooms = [{ id: "room-a", label: "Bedroom" }, { id: "room-b", label: "Other bedroom" }];
    const baskets = new Set(["basket-a"]);
    const initial = configuredLineFixtures(catalogue, rooms, baskets);
    expect(initial.map(line => line.customizationType)).toEqual(["standard", "standard"]);
    const customized = initial.map((line, index) => ({ ...line, included: true, persistedId: `saved-${index}`,
      customizationType: index ? "standard" as const : "custom" as const }));
    for (const preservePersisted of [false, true]) {
      const refreshed = buildConfiguredLines(catalogue, rooms, baskets, customized, preservePersisted);
      expect(refreshed.map(line => line.customizationType)).toEqual(["custom", "standard"]);
    }
    const removed = deselectConfiguredRecommendationSources(customized, new Set([customized[0]!.key]));
    expect(removed[0]).toMatchObject({ customizationType: "custom", included: false });
    expect(updateConfiguredLinePricing(removed[0]!, { included: true })).toMatchObject({ customizationType: "custom", included: true });
    expect(updateConfiguredLinePricing(customized[0]!, { quantity: 8 }).customizationType).toBe("custom");
    const saved = { ...customized[0]!, id: "saved-0", source: "configuration", unit: "sq ft", uomCode: "SQFT", ratePaise: 2100,
      rate: 21, amount: 21, amountPaise: 2100, specification: null } as ConfiguredEstimateLine;
    expect(restoreConfiguredLine(saved).customizationType).toBe("custom");
    expect(restoreConfiguredLine({ ...saved, customizationType: undefined }).customizationType).toBe("standard");
  });

  it("refreshes tier descriptions and specifications without changing selected values or another Main Line", () => {
    const current = structuredClone(catalogue);
    const first = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    first.tierDetails = {
      signature: { specifications: [{ id: "same-spec", name: "Signature board", brands: [{ id: "same-brand", name: "Signature brand" }] }] },
      premium: { specifications: [{ id: "same-spec", name: "Premium board", brands: [{ id: "same-brand", name: "Premium brand" }] }] },
      functional: null
    };
    first.tierDescriptions = { signature: "Signature finish.", premium: "Premium finish.", functional: "Mode finish without specifications." };
    current.items[0]!.subBaskets[0]!.mainLines.push({ ...first, id: "line-b", mainLineId: "line-b",
      tierDescriptions: { signature: "Other Main Line finish." },
      tierDetails: { signature: { specifications: [{ id: "same-spec", name: "Other line board", brands: [{ id: "same-brand", name: "Other line brand" }] }] } } });
    const rooms = [{ id: "room-a", label: "Bedroom" }], baskets = new Set(["basket-a"]);
    const initial = configuredLineFixtures(current, rooms, baskets);
    expect(initial[0]!.tierDetails).toEqual(first.tierDetails);
    expect(initial[0]!.tierDescriptions).toEqual(first.tierDescriptions);
    expect(initial[1]!.tierDescriptions?.signature).toBe("Other Main Line finish.");
    expect(initial[1]!.tierDetails!.signature!.specifications[0]!.name).toBe("Other line board");
    const saved = { ...initial[0]!, persistedId: "saved-a", included: true, modeTier: "premium" as const,
      quantity: 3, rateSource: "configuration" as const, rateInput: "80.05" };
    first.tierDetails = { premium: { specifications: [{ id: "same-spec", name: "Renamed premium board", brands: [{ id: "same-brand", name: "Renamed brand" }] }] }, functional: { specifications: [] } };
    first.tierDescriptions = { premium: "Updated premium finish.", functional: null };
    for (const preservePersisted of [false, true]) {
      const refreshed = buildConfiguredLines(current, rooms, baskets, [saved, initial[1]!], preservePersisted);
      expect(refreshed[0]).toMatchObject({ tierDetails: first.tierDetails, tierDescriptions: first.tierDescriptions, modeTier: "premium", included: true,
        quantity: 3, rateInput: "80.05", sourceMissing: false });
      expect(refreshed[0]!.tierDetails).not.toHaveProperty("signature");
      expect(refreshed[0]!.tierDescriptions).not.toHaveProperty("signature");
      expect(refreshed[1]!.tierDetails!.signature!.specifications[0]!.name).toBe("Other line board");
      expect(refreshed[1]!.tierDescriptions?.signature).toBe("Other Main Line finish.");
    }
  });

  it.each([false, true])("clears tier details and descriptions when a current source is missing, incompatible, or uses an older API (preserve saved: %s)", preservePersisted => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.tierDetails = { signature: { specifications: [{ id: "spec", name: "Current board", brands: [] }] } };
    source.tierDescriptions = { signature: "Current finish." };
    const rooms = [{ id: "room-a", label: "Bedroom" }], baskets = new Set(["basket-a"]);
    const saved = { ...configuredLineFixtures(current, rooms, baskets)[0]!, persistedId: "saved-a", included: true };
    const missing = buildConfiguredLines({ items: [], ineligibleLineCount: 0 }, rooms, baskets, [saved], preservePersisted)[0]!;
    expect(missing.sourceMissing).toBe(true);
    expect(missing.tierDetails).toBeUndefined();
    expect(missing.tierDescriptions).toBeUndefined();
    const incompatible = buildConfiguredLines(current, rooms, baskets, [{ ...saved, itemType: "temporary" }], preservePersisted)[0]!;
    expect(incompatible.sourceMissing).toBe(true);
    expect(incompatible.tierDetails).toBeUndefined();
    expect(incompatible.tierDescriptions).toBeUndefined();
    delete source.tierDetails;
    delete source.tierDescriptions;
    const legacy = buildConfiguredLines(current, rooms, baskets, [saved], preservePersisted)[0]!;
    expect(legacy.sourceMissing).toBe(false);
    expect(legacy.tierDetails).toBeUndefined();
    expect(legacy.tierDescriptions).toBeUndefined();
  });

  it("preserves a saved configured price when its source or selected basket disappears", () => {
    const rooms = [{ id: "room-a", label: "Bedroom" }];
    const line = { ...configuredLineFixtures(catalogue, rooms, new Set(["basket-a"]))[0]!,
      persistedId: "saved-configured", included: false, rateSource: "configuration" as const, rateInput: "80.05" };
    const cases: Array<[EstimationCatalogue, ReadonlySet<string>]> = [
      [{ items: [], ineligibleLineCount: 0 }, new Set(["basket-a"])], [catalogue, new Set<string>()]
    ];
    for (const [current, baskets] of cases) {
      expect(buildConfiguredLines(current, rooms, baskets, [line])[0]).toMatchObject({ persistedId: "saved-configured",
        included: false, sourceMissing: true, rateInput: "80.05", rateSource: "configuration", tierPricing: {} });
    }
  });

  it.each([true, false, undefined])("carries authoritative base-price visibility %s without making a real source missing", flag => {
    const current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = flag;
    const line = createConfiguredLine(current, { id: "room-a", label: "Bedroom" }, {
      mainLineId: "line-a", basketId: "basket-a", subBasketId: "sub-a"
    })!;
    expect(line).toMatchObject({ mainLineId: "line-a", sourceMissing: false });
    expect(line.hasConfiguredBasePrice).toBe(flag);
    expect(isEstimationLinePriceVisible(line)).toBe(false);
    expect(line.rateInput).toBe("");
  });

  it("preserves selected manual and historical values when current base-price visibility changes", () => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.hasConfiguredBasePrice = false;
    const rooms = [{ id: "room-a", label: "Bedroom" }, { id: "room-b", label: "Living" }];
    const selected = new Set(["basket-a"]);
    const existing = configuredLineFixtures(current, rooms, selected).map((line, index) => ({
      ...line, persistedId: `saved-${index}`, hasConfiguredBasePrice: true, included: true,
      quantity: index + 2, rateInput: index ? "11.25" : "90", rateSource: "manual" as const
    }));
    for (const preservePersisted of [false, true]) {
      const refreshed = buildConfiguredLines(current, rooms, selected, existing, preservePersisted);
      expect(refreshed.map(line => ({ id: line.persistedId, included: line.included, quantity: line.quantity,
        rate: line.rateInput, amount: configuredLineAmountPaise(line), missing: line.sourceMissing, flag: line.hasConfiguredBasePrice })))
        .toEqual([
          { id: "saved-0", included: true, quantity: 2, rate: "90", amount: 18000, missing: false, flag: false },
          { id: "saved-1", included: true, quantity: 3, rate: "11.25", amount: 3375, missing: false, flag: false }
        ]);
      source.hasConfiguredBasePrice = true;
      expect(buildConfiguredLines(current, rooms, selected, refreshed, preservePersisted).map(line => line.hasConfiguredBasePrice)).toEqual([true, true]);
      source.hasConfiguredBasePrice = false;
    }
  });

  it("refreshes customer notes in editable scope while retaining submitted notes", () => {
    const current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.mainLines[0]!.estimateNotes = ["Maintain removable access"];
    const rooms = [{ id: "room-a", label: "Bedroom" }], selected = new Set(["basket-a"]);
    const draft = configuredLineFixtures(current, rooms, selected, [])[0]!;
    expect(draft.estimateNotes).toEqual(["Maintain removable access"]);
    const saved = { ...draft, persistedId: "line-saved", estimateNotes: ["Original agreed access"] };
    expect(buildConfiguredLines(current, rooms, selected, [saved])[0]?.estimateNotes).toEqual(["Maintain removable access"]);
    expect(buildConfiguredLines(current, rooms, selected, [saved], true)[0]?.estimateNotes).toEqual(["Original agreed access"]);
  });
  it("removes recommendation-only descendants but retains shared, manual, and other-room lines", () => {
    const source = configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!;
    const line = (roomId: string, mainLineId: string, sources?: string[]) => ({
      ...source, key: configuredLineKey(roomId, mainLineId), roomId, mainLineId,
      included: true, quantity: 2, rateInput: "42",
      recommendationSourceMainLineIds: sources
    });
    const lines = [
      line("room-a", "pop"), line("room-a", "functional"),
      line("room-a", "paint", ["pop", "functional"]),
      line("room-a", "cove", ["paint"]),
      line("room-a", "manual"), line("room-b", "paint", ["pop"]), line("room-b", "pop")
    ];
    const oneSourceRemoved = deselectConfiguredRecommendationSources(lines, new Set([configuredLineKey("room-a", "pop")]));
    expect(oneSourceRemoved.find((item) => item.mainLineId === "paint" && item.roomId === "room-a"))
      .toMatchObject({ included: true, recommendationSourceMainLineIds: ["functional"] });
    expect(oneSourceRemoved.find((item) => item.mainLineId === "cove")?.included).toBe(true);
    expect(oneSourceRemoved.find((item) => item.mainLineId === "paint" && item.roomId === "room-b")?.included).toBe(true);

    const bothRemoved = deselectConfiguredRecommendationSources(oneSourceRemoved,
      new Set([configuredLineKey("room-a", "functional")]));
    expect(bothRemoved.find((item) => item.mainLineId === "paint" && item.roomId === "room-a"))
      .toMatchObject({ included: false, recommendationSourceMainLineIds: [], quantity: 2, rateInput: "42" });
    expect(bothRemoved.find((item) => item.mainLineId === "cove"))
      .toMatchObject({ included: false, recommendationSourceMainLineIds: [] });
    expect(bothRemoved.find((item) => item.mainLineId === "manual")?.included).toBe(true);
    expect(bothRemoved.find((item) => item.mainLineId === "paint" && item.roomId === "room-b")?.included).toBe(true);
  });

  it("keeps saved recommendation origin through restore and catalogue refresh", () => {
    const source = configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!;
    const saved = restoreConfiguredLine({
      id: "saved-line", source: "configuration", catalogueId: source.mainLineId, roomId: source.roomId,
      roomName: source.roomName, mainBasketId: source.mainBasketId, mainBasketName: source.mainBasketName,
      subBasketId: source.subBasketId, subBasketName: source.subBasketName, mainLineId: source.mainLineId,
      mainLineName: source.mainLineName, revisionId: source.revisionId, uomId: source.uomId,
      uomName: source.uomName, uomCode: "SQFT", uomDecimalScale: source.uomDecimalScale, unit: source.uomName,
      specification: null, rate: 42, ratePaise: 4200, amount: 42, amountPaise: 4200,
      quantity: 1, included: true, recommendationSourceMainLineIds: ["source-line"]
    });
    expect(buildConfiguredLines(catalogue, [{ id: "room-a", label: "Bedroom" }],
      new Set(["basket-a"]), [saved])[0]?.recommendationSourceMainLineIds).toEqual(["source-line"]);
  });
  it("restores historical Standard and retains an explicit line type through refresh and basket reselection", () => {
    const rooms = [{ id: "room-a", label: "Bedroom" }];
    const selected = new Set(["basket-a"]);
    const fresh = configuredLineFixtures(catalogue, rooms, selected, [])[0]!;
    expect(fresh.classification).toBeUndefined();
    const chosen = { ...fresh, classification: "special" as const, included: true };
    const refreshed = buildConfiguredLines(catalogue, rooms, selected, [chosen])[0]!;
    expect(refreshed.classification).toBe("special");
    const removed = buildConfiguredLines(catalogue, rooms, new Set<string>(), [{ ...refreshed, included: false }]);
    expect(removed[0]?.classification).toBe("special");
    expect(buildConfiguredLines(catalogue, rooms, selected, removed)[0]?.classification).toBe("special");

    const historicalRecord = {
      id: "saved-line", source: "configuration", catalogueId: "line-a", roomId: "room-a", roomName: "Bedroom",
      mainBasketId: "basket-a", mainBasketName: "Joinery", subBasketId: "sub-a", subBasketName: "Wardrobes",
      mainLineId: "line-a", mainLineName: "Wardrobe carcass", revisionId: "rev-new", uomId: "uom-a", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2,
      unit: "sq ft", specification: null, rate: 80, ratePaise: 8000, quantity: 1, amount: 80, amountPaise: 8000, included: true
    } as const;
    const historical = restoreConfiguredLine(historicalRecord);
    expect(historical.classification).toBe("standard");
    expect(restoreConfiguredLine({ ...historicalRecord, classification: "special" }).classification).toBe("special");
  });

  it("prefills Sub-Vendor and refreshes only configuration-derived selling rates", () => {
    const priced = { ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{
      ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{
        ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, inHouseBaseRatePaise: 125_000, modeBaseRatesPaise: { pmc: 90_000, sub_vendor: 105_000, in_house: 125_000 }, tierPricing: zeroImpactTierPricingFixture({ pmc: 90_000, sub_vendor: 105_000, in_house: 125_000 })
      }]
    }] }] };
    const rooms = [{ id: "room-a", label: "Bedroom" }];
    const selected = new Set(["basket-a"]);
    const first = configuredLineFixtures(priced, rooms, selected, [])[0]!;
    expect(first).toMatchObject({ pricingMode: "sub_vendor", rateSource: "configuration", inHouseBaseRatePaise: 125_000, rateInput: "1050" });
    expect(configuredLineAmountPaise({ ...first, included: true, quantity: 1.25 })).toBe(131_250);

    const changed = { ...priced, items: [{ ...priced.items[0]!, subBaskets: [{
      ...priced.items[0]!.subBaskets[0]!, mainLines: [{
        ...priced.items[0]!.subBaskets[0]!.mainLines[0]!, inHouseBaseRatePaise: 135_000, modeBaseRatesPaise: { pmc: 95_000, sub_vendor: 120_000, in_house: 135_000 }, tierPricing: zeroImpactTierPricingFixture({ pmc: 95_000, sub_vendor: 120_000, in_house: 135_000 })
      }]
    }] }] };
    const refreshed = buildConfiguredLines(changed, rooms, selected, [{ ...first, included: true }])[0]!;
    expect(refreshed).toMatchObject({ rateInput: "1200", inHouseBaseRatePaise: 135_000 });
    const edited = buildConfiguredLines(changed, rooms, selected, [{ ...first, rateInput: "1100", rateSource: "manual" }])[0]!;
    expect(edited.rateInput).toBe("1100");
    expect(edited.inHouseBaseRatePaise).toBe(135_000);

    const zero = configuredLineFixtures({ ...priced, items: [{ ...priced.items[0]!, subBaskets: [{
      ...priced.items[0]!.subBaskets[0]!, mainLines: [{
        ...priced.items[0]!.subBaskets[0]!.mainLines[0]!, modeBaseRatesPaise: { pmc: 900, sub_vendor: 0, in_house: 800 }, tierPricing: zeroImpactTierPricingFixture({ pmc: 900, sub_vendor: 0, in_house: 800 })
      }]
    }] }] }, rooms, selected, [])[0]!;
    expect(zero.rateInput).toBe("0");
    expect(configuredLineFixtures(catalogue, rooms, selected, [])[0]?.rateInput).toBe("");
  });

  it("distinguishes blank from zero and calculates rounded paise at the UOM precision", () => {
    const line = { ...configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!, rateSource: "manual" as const };
    expect(parseSellingRate("")).toEqual({ kind: "blank", paise: null });
    expect(parseSellingRate("0")).toEqual({ kind: "value", paise: 0 });
    expect(parseSellingRate("80.05")).toEqual({ kind: "value", paise: 8005 });
    expect(parseSellingRate("80.005").kind).toBe("invalid");
    expect(configuredLineAmountPaise({ ...line, included: true, rateInput: "", quantity: 1.25 })).toBeNull();
    expect(configuredLineAmountPaise({ ...line, included: true, rateInput: "0", quantity: 1.25 })).toBe(0);
    expect(configuredLineAmountPaise({ ...line, included: true, rateInput: "80.05", quantity: 1.25 })).toBe(10006);
    expect(configuredQuantityUnits(1.234, 2, true)).toBeNull();
    expect(configuredQuantityUnits(0, 2, true)).toBeNull();
  });

  it("refreshes editable PMC fees across room rebuilds, deselection and reselection", () => {
    const rooms = [{ id: "room-a", label: "Bedroom" }, { id: "room-b", label: "Living" }];
    const selected = new Set(["basket-a"]);
    const priced: EstimationCatalogue = { ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{
      ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!,
        pmcPricing: pmcPricingFixture(8005), modeBaseRatesPaise: { pmc: 8005, sub_vendor: 10500, in_house: 12000 }, tierPricing: zeroImpactTierPricingFixture({ pmc: 8005, sub_vendor: 10500, in_house: 12000 }) }]
    }] }] };
    const first = configuredLineFixtures(priced, rooms, selected, []);
    const special = updateConfiguredLinePricing(first[0]!, { included: true, classification: "special" });
    expect(special).toMatchObject({ pricingMode: "sub_vendor", rateInput: "105", rateSource: "configuration" });
    const pmc = updateConfiguredLinePricing(special, { pricingMode: "pmc", quantity: 1.25 });
    expect(configuredLineAmountPaise(pmc)).toBe(2001);
    const manual = { ...pmc, rateInput: "91.17", rateSource: "manual" as const };
    expect(updateConfiguredLinePricing(manual, { pricingMode: "pmc" })).toMatchObject({ rateInput: "16.01", rateSource: "configuration" });
    const rebuilt = buildConfiguredLines(priced, rooms, selected, [manual, { ...first[1]!, included: true, quantity: 3 }]);
    expect(rebuilt[0]).toMatchObject({ pricingMode: "pmc", rateSource: "configuration", rateInput: "16.01" });
    expect(rebuilt[1]).toMatchObject({ pricingMode: "sub_vendor", rateInput: "105" });
    expect(configuredLineAmountPaise(rebuilt[0]!)).toBe(2001);
    expect(configuredLineAmountPaise(rebuilt[1]!)).toBe(31500);
    const deselected = buildConfiguredLines(priced, rooms, new Set(), [{ ...rebuilt[0]!, included: false }]);
    expect(buildConfiguredLines(priced, rooms, selected, deselected)[0]).toMatchObject({ pricingMode: "pmc", rateSource: "configuration", rateInput: "16.01" });
    expect(updateConfiguredLinePricing(manual, { pricingMode: "in_house" })).toMatchObject({ rateInput: "120", rateSource: "configuration" });
    expect(updateConfiguredLinePricing(manual, { classification: "standard" })).toMatchObject({ pricingMode: "sub_vendor", rateInput: "105", rateSource: "configuration" });
  });

  it("preserves historical prices until an explicit mode or Special-to-Standard choice", () => {
    const fresh = configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!;
    const historical = { ...fresh, persistedId: "saved", classification: "standard" as const,
      pricingMode: undefined, rateSource: "manual" as const, rateInput: "99.15",
      modeBaseRatesPaise: { pmc: 8000, sub_vendor: 12000, in_house: 15000 } };
    const special = updateConfiguredLinePricing(historical, { classification: "special" });
    expect(special).toMatchObject({ pricingMode: undefined, rateSource: "manual", rateInput: "99.15" });
    expect(updateConfiguredLinePricing(special, { pricingMode: "sub_vendor" })).toMatchObject({ rateInput: "120", rateSource: "configuration" });
    expect(updateConfiguredLinePricing(special, { classification: "standard" })).toMatchObject({ pricingMode: "sub_vendor", rateInput: "120" });
  });

  it("keeps untouched rows inheritable but locks explicit pre-inclusion modes and inherited Special-to-Standard choices", () => {
    const fresh = configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!;
    const line = { ...fresh, pmcPricing: pmcPricingFixture(8005), modeBaseRatesPaise: { pmc: 8005, sub_vendor: 12000, in_house: 15000 } };
    const quantityOnly = updateConfiguredLinePricing(line, { quantity: 2 }, "special");
    expect(quantityOnly.classification).toBeUndefined();
    const pmc = updateConfiguredLinePricing(quantityOnly, { pricingMode: "pmc" }, "special");
    expect(pmc).toMatchObject({ included: false, classification: "special", pricingMode: "pmc", rateInput: "16.01", rateSource: "configuration" });
    const manual = { ...pmc, rateInput: "91.17", rateSource: "manual" as const };
    expect(updateConfiguredLinePricing(manual, { included: true }, "standard"))
      .toMatchObject({ classification: "special", pricingMode: "pmc", rateSource: "configuration", rateInput: "16.01", included: true });
    const inheritedManual = updateConfiguredLinePricing(line, { rateInput: "177.35" }, "special");
    expect(inheritedManual.classification).toBeUndefined();
    expect(updateConfiguredLinePricing(inheritedManual, { classification: "standard" }, "special"))
      .toMatchObject({ classification: "standard", pricingMode: "sub_vendor", rateSource: "configuration", rateInput: "120", included: false });
  });

  it("refreshes saved configuration prices but freezes manual and read-only selling values", () => {
    const rooms = [{ id: "room-a", label: "Bedroom" }];
    const selected = new Set(["basket-a"]);
    const fresh = configuredLineFixtures(catalogue, rooms, selected, [])[0]!;
    const saved = { ...fresh, persistedId: "saved", classification: "special" as const, pricingMode: "pmc" as const, rateInput: "90" };
    const next: EstimationCatalogue = { ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{
      ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!,
        pmcPricing: pmcPricingFixture(10101), modeBaseRatesPaise: { pmc: 10101, sub_vendor: null, in_house: 0 } }]
    }] }] };
    expect(buildConfiguredLines(next, rooms, selected, [saved])[0]).toMatchObject({ rateInput: "20.2", pricingMode: "pmc", rateSource: "configuration" });
    const manual = { ...saved, rateInput: "107", rateSource: "manual" as const };
    expect(buildConfiguredLines(next, rooms, selected, [manual])[0]).toMatchObject({ rateInput: "107", modeBaseRatesPaise: { pmc: 10101 } });
    expect(buildConfiguredLines(next, rooms, selected, [saved], true)[0]).toMatchObject({ rateInput: "90", modeBaseRatesPaise: { pmc: 10101 } });
    expect(buildConfiguredLines(catalogue, rooms, selected, [saved])[0]?.rateInput).toBe("");
    const refreshed = buildConfiguredLines(next, rooms, selected, [saved])[0]!;
    expect(updateConfiguredLinePricing(refreshed, { pricingMode: "sub_vendor" })).toMatchObject({ rateInput: "", pricingMode: "sub_vendor" });
    expect(updateConfiguredLinePricing(refreshed, { pricingMode: "in_house" })).toMatchObject({ rateInput: "0", pricingMode: "in_house" });
  });

  it.each([null, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN])("never uses a missing or invalid Sub-Vendor base (%s) or falls back to legacy In-house", (rate) => {
    const next: EstimationCatalogue = { ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{
      ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!,
        inHouseBaseRatePaise: 9000, modeBaseRatesPaise: { pmc: 7000, sub_vendor: rate, in_house: 9000 } }]
    }] }] };
    expect(configuredLineFixtures(next, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]?.rateInput).toBe("");
    delete next.items[0]!.subBaskets[0]!.mainLines[0]!.modeBaseRatesPaise;
    expect(configuredLineFixtures(next, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]?.rateInput).toBe("");
  });

  it("previews quantity times price without including an unchecked line in totals", () => {
    const line = { ...configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!, rateSource: "manual" as const };
    const entered = { ...line, quantity: 100, rateInput: "60" };
    expect(entered.included).toBe(false);
    expect(configuredLinePreviewAmountPaise(entered)).toBe(600_000);
    expect(configuredLineAmountPaise(entered)).toBe(0);
    expect(configuredLineAmountPaise({ ...entered, included: true })).toBe(600_000);
    expect(configuredLinePreviewAmountPaise({ ...entered, included: true })).toBe(600_000);
  });

  it("uses each UOM's precision and rounds fractional paise half up", () => {
    const line = { ...configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!, rateSource: "manual" as const };
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 1.25, rateInput: "80.05" })).toBe(10_006);
    expect(configuredLinePreviewAmountPaise({ ...line, uomName: "Rft", uomDecimalScale: 0, quantity: 1, rateInput: "60" })).toBe(6_000);
    expect(configuredLinePreviewAmountPaise({ ...line, uomName: "each", uomDecimalScale: 0, quantity: 1.5, rateInput: "60" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, uomDecimalScale: 1, quantity: 0.5, rateInput: "0.01" })).toBe(1);
  });

  it("distinguishes zero rate from incomplete, invalid, and unsafe previews", () => {
    const line = { ...configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]!, rateSource: "manual" as const };
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 2, rateInput: "0" })).toBe(0);
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 2, rateInput: "" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 2, rateInput: "bad" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 2, rateInput: "60.001" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 0, rateInput: "60" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: -1, rateInput: "60" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 1.234, rateInput: "60" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: Number.POSITIVE_INFINITY, rateInput: "60" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 1_000, rateInput: "1000000000000" })).toBeNull();
    expect(configuredLinePreviewAmountPaise({ ...line, quantity: 100_000_000_000_000, rateInput: "60" })).toBeNull();
    expect(configuredLineAmountPaise({ ...line, included: true, quantity: 2, rateInput: "" })).toBeNull();
    expect(configuredLineAmountPaise({ ...line, included: false, quantity: 0, rateInput: "" })).toBe(0);
  });

  it("updates a saved line from current Configuration and preserves its selling rate", () => {
    const saved = restoreConfiguredLine({
      id: "saved-line", source: "configuration", catalogueId: "line-a", roomId: "room-a", roomName: "Bedroom",
      mainBasketId: "basket-a", mainBasketName: "Original Joinery", subBasketId: "sub-a", subBasketName: "Original Wardrobes",
      mainLineId: "line-a", mainLineName: "Original carcass", revisionId: "rev-old", sourceItemStatus: "inactive", sourceRevisionStatus: "active", sourceItemVersion: 5, sourceRevisionVersion: 2, uomId: "uom-a", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2,
      unit: "sq ft", specification: null, rate: 80.05, ratePaise: 8005, quantity: 1.25, amount: 100.06, amountPaise: 10006, included: true
    });
    const current = buildConfiguredLines(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [saved])[0]!;
    expect(current).toMatchObject({ persistedId: "saved-line", mainBasketName: "Joinery", mainLineName: "Wardrobe carcass", revisionId: "rev-new", sourceItemStatus: "draft", sourceRevisionStatus: "draft", sourceItemVersion: 7, sourceRevisionVersion: 3, rateInput: "80.05", quantity: 1.25, sourceMissing: false });
    const approved = buildConfiguredLines(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [saved], true)[0]!;
    expect(approved).toMatchObject({ mainLineName: "Original carcass", revisionId: "rev-old", rateInput: "80.05", sourceMissing: false });
    const removed = buildConfiguredLines({ items: [], ineligibleLineCount: 1 }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [current])[0]!;
    expect(removed).toMatchObject({ persistedId: "saved-line", included: true, sourceItemStatus: "draft", sourceItemVersion: 7, sourceMissing: true });
  });

  it("takes each new line's exact source versions from its catalogue row", () => {
    const [line] = configuredLineFixtures(catalogue, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), []);
    expect(line).toMatchObject({ itemStatus: "draft", revisionStatus: "draft", itemVersion: 7, revisionVersion: 3 });
    expect(line?.persistedId).toBeUndefined();
    const refreshed = buildConfiguredLines({ ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{ ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, revisionVersion: 4 }] }] }] }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [{ ...line!, included: true, rateInput: "42", rateSource: "manual", quantity: 1.5 }])[0]!;
    expect(refreshed).toMatchObject({ revisionVersion: 4, rateInput: "42", quantity: 1.5, included: true, uomNeedsQuantityReview: false });
    const stillNeedsReview = buildConfiguredLines({ ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{ ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, revisionVersion: 4 }] }] }] }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [refreshed])[0]!;
    expect(stillNeedsReview.uomNeedsQuantityReview).toBe(false);
    const precisionChanged = buildConfiguredLines({ ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{ ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, revisionVersion: 4, uom: { id: "uom-a", code: "SQFT", name: "sq ft", decimalScale: 0 } }] }] }] }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [stillNeedsReview])[0]!;
    expect(precisionChanged).toMatchObject({ uomDecimalScale: 0, uomNeedsQuantityReview: false });
    expect(configuredLineAmountPaise(precisionChanged)).toBeNull();
    const changedUom = buildConfiguredLines({ ...catalogue, items: [{ ...catalogue.items[0]!, subBaskets: [{ ...catalogue.items[0]!.subBaskets[0]!, mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, uom: { id: "uom-rft", code: "RFT", name: "Running foot", decimalScale: 2 } }] }] }] }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [refreshed])[0]!;
    expect(changedUom).toMatchObject({ uomId: "uom-rft", uomNeedsQuantityReview: true, previousUomName: "sq ft" });
    expect(configuredLineAmountPaise(changedUom)).toBeNull();
    const unavailable = buildConfiguredLines({ items: [{ ...catalogue.items[0]!, subBaskets: [{ ...catalogue.items[0]!.subBaskets[0]!, mainLines: [] }] }], ineligibleLineCount: 1 }, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [{ ...line!, rateInput: "42", rateSource: "manual", quantity: 1.5 }])[0]!;
    expect(unavailable).toMatchObject({ sourceMissing: true, included: false, rateInput: "42", quantity: 1.5 });
    expect(unavailable.persistedId).toBeUndefined();
  });

  it("builds direct and grouped temporary items for every room without inventing a Sub Basket", () => {
    const temporaryCatalogue: EstimationCatalogue = {
      ineligibleLineCount: 0,
      items: [{
        ...catalogue.items[0]!,
        directTemporaryItems: [{ id: "direct-a", mainLineId: "direct-a", basketId: "basket-a", subBasketId: null, itemType: "temporary", name: "Site protection", displayOrder: 1, revisionId: "rev-direct", uom: { id: "uom-each", code: "NOS", name: "each", decimalScale: 0 } }],
        subBaskets: [{
          ...catalogue.items[0]!.subBaskets[0]!,
          temporaryItems: [{ id: "temporary-a", mainLineId: "temporary-a", basketId: "basket-a", subBasketId: "sub-a", itemType: "temporary", name: "Extra shelf", displayOrder: 2, revisionId: "rev-temporary", uom: { id: "uom-each", code: "NOS", name: "each", decimalScale: 0 } }]
        }]
      }]
    };
    const rooms = [{ id: "room-a", label: "Bedroom" }, { id: "room-b", label: "Living room" }];
    const lines = configuredLineFixtures(temporaryCatalogue, rooms, new Set(["basket-a"]), []);
    expect(lines).toHaveLength(6);
    expect(lines.filter((line) => line.roomId === "room-a")).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "direct-a", itemType: "temporary", subBasketId: null, subBasketName: null, mainBasketName: "Joinery" }),
      expect.objectContaining({ mainLineId: "temporary-a", itemType: "temporary", subBasketId: "sub-a", subBasketName: "Wardrobes" }),
      expect.objectContaining({ mainLineId: "line-a", itemType: "main_line", subBasketId: "sub-a" })
    ]));
    expect(new Set(lines.map((line) => line.key)).size).toBe(6);

    const savedDirect = restoreConfiguredLine({
      id: "saved-direct", source: "configuration", itemType: "temporary", catalogueId: "direct-a", roomId: "room-a", roomName: "Bedroom",
      mainBasketId: "basket-a", mainBasketName: "Original Joinery", subBasketId: null, subBasketName: null,
      mainLineId: "direct-a", mainLineName: "Original protection", revisionId: "rev-saved", uomId: "uom-each", uomCode: "NOS", uomName: "each", uomDecimalScale: 0,
      unit: "each", specification: null, rate: 12.34, ratePaise: 1234, quantity: 2, amount: 24.68, amountPaise: 2468, included: true
    });
    const rebuilt = buildConfiguredLines(temporaryCatalogue, rooms, new Set(["basket-a"]), [savedDirect]);
    expect(rebuilt.find((line) => line.key === savedDirect.key)).toMatchObject({ persistedId: "saved-direct", itemType: "temporary", subBasketId: null, mainLineName: "Site protection", revisionId: "rev-direct", rateInput: "12.34", sourceMissing: false });

    const moved = buildConfiguredLines({ ...temporaryCatalogue, items: [{ ...temporaryCatalogue.items[0]!, directTemporaryItems: [], subBaskets: [{
      ...temporaryCatalogue.items[0]!.subBaskets[0]!, temporaryItems: [{ ...temporaryCatalogue.items[0]!.directTemporaryItems![0]!, subBasketId: "sub-a" }]
    }] }] }, rooms, new Set(["basket-a"]), [savedDirect]);
    expect(moved.find((line) => line.key === savedDirect.key)).toMatchObject({ persistedId: "saved-direct", itemType: "temporary", subBasketId: null, subBasketName: null, sourceMissing: true });
  });
});

describe("In-house estimate component selection", () => {
  const components = [
    { id: "labor", basketId: "basket-a", basketName: "Joinery", subBasketId: "sub-a", subBasketName: "Wardrobes", baseRatePaise: 1200 },
    { id: "finish", basketId: "paint", basketName: "Painting", subBasketId: "finish", subBasketName: "Finish", baseRatePaise: 800 }
  ];
  function line() {
    const catalog = structuredClone(catalogue);
    catalog.items[0]!.subBaskets[0]!.mainLines[0]!.inHouseComponents = components;
    catalog.items[0]!.subBaskets[0]!.mainLines[0]!.modeBaseRatesPaise = { pmc: null, sub_vendor: null, in_house: 99999 };
    return { catalog, draft: configuredLineFixtures(catalog, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [])[0]! };
  }
  it("requires explicit selection and sums only the selected configured rates", () => {
    const { draft } = line();
    const inHouse = updateConfiguredLinePricing(draft, { pricingMode: "in_house" });
    expect(inHouse.selectedInHouseComponentIds).toEqual([]);
    expect(inHouse.rateInput).toBe("");
    const one = updateConfiguredLinePricing(inHouse, { selectedInHouseComponentIds: ["labor"] });
    expect(one.rateInput).toBe("12");
    const both = updateConfiguredLinePricing(one, { selectedInHouseComponentIds: ["labor", "finish"] });
    expect(both.rateInput).toBe("20");
    expect(updateConfiguredLinePricing(both, { selectedInHouseComponentIds: [] }).rateInput).toBe("");
  });
  it("preserves explicit selection through catalog refresh and never selects a newly added component", () => {
    const { catalog, draft } = line();
    const chosen = updateConfiguredLinePricing(updateConfiguredLinePricing(draft, { pricingMode: "in_house" }), { selectedInHouseComponentIds: ["labor"] });
    catalog.items[0]!.subBaskets[0]!.mainLines[0]!.inHouseComponents = [...components, { ...components[0]!, id: "new", baseRatePaise: 10000 }];
    const refreshed = buildConfiguredLines(catalog, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [chosen])[0]!;
    expect(refreshed.selectedInHouseComponentIds).toEqual(["labor"]);
    expect(refreshed.rateInput).toBe("12");
    catalog.items[0]!.subBaskets[0]!.mainLines[0]!.inHouseComponents = [components[1]!];
    const removed = buildConfiguredLines(catalog, [{ id: "room-a", label: "Bedroom" }], new Set(["basket-a"]), [refreshed])[0]!;
    expect(removed.selectedInHouseComponentIds).toEqual(["labor"]);
    expect(removed.rateInput).toBe("");
  });
  it("allows manual pricing for selected blank costs but still rejects missing, unknown, or duplicate IDs", () => {
    const { draft } = line();
    const manual = { ...draft, pricingMode: "in_house" as const, rateSource: "manual" as const, rateInput: "75", inHouseComponents: [{ ...components[0]!, baseRatePaise: null }], selectedInHouseComponentIds: ["labor"] };
    expect(configuredInHouseSelectionIssue(manual)).toBeNull();
    expect(configuredInHouseSelectionIssue({ ...manual, rateSource: "configuration" })).toMatch(/Configure costs/);
    expect(configuredInHouseSelectionIssue({ ...manual, selectedInHouseComponentIds: [] })).toMatch(/Choose/);
    expect(configuredInHouseSelectionIssue({ ...manual, selectedInHouseComponentIds: ["removed"] })).toMatch(/unavailable/);
    expect(configuredInHouseSelectionIssue({ ...manual, selectedInHouseComponentIds: ["labor", "labor"] })).toMatch(/unavailable/);
    expect(updateConfiguredLinePricing(manual, { selectedInHouseComponentIds: [] })).toMatchObject({ rateInput: "", rateSource: "configuration" });
  });
});


describe("configured estimate tiers", () => {
  function fixture() {
    const current = structuredClone(catalogue);
    const line = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    line.applicableTiers = ["signature", "premium", "functional"];
    line.modeBaseRatesPaise = { pmc: 1000, sub_vendor: 2000, in_house: 3000 };
    line.pmcPricing = pmcPricingFixture(1000);
    line.tierPricing = {
      signature: { pmcPricing: line.pmcPricing, modeBaseRatesPaise: line.modeBaseRatesPaise },
      premium: { modeBaseRatesPaise: { pmc: 1500, sub_vendor: 2500, in_house: null }, inHouseComponents: [
        { id: "premium-component", basketId: "basket-a", basketName: "Joinery", subBasketId: "sub-a", subBasketName: "Wardrobes", baseRatePaise: 4500 }
      ] }
    };
    const rooms = [{ id: "room-a", label: "Bedroom" }], selected = new Set(["basket-a"]);
    return { current, rooms, selected, line: configuredLineFixtures(current, rooms, selected, [])[0]! };
  }
  it("defaults legacy lines to Signature and adopts only the deliberately selected tier's configured price", () => {
    const { line } = fixture();
    expect(line.modeTier).toBe("signature"); expect(line.rateInput).toBe("20");
    const manual = { ...line, rateInput: "99", rateSource: "manual" as const };
    expect(updateConfiguredLinePricing(manual, { modeTier: "signature" }).rateInput).toBe("99");
    const premium = updateConfiguredLinePricing(manual, { modeTier: "premium" });
    expect(premium).toMatchObject({ modeTier: "premium", rateSource: "configuration", rateInput: "25", quantity: 1 });
    expect(line.rateInput).toBe("20");
    expect(updateConfiguredLinePricing(premium, { modeTier: "signature" }).rateInput).toBe("20");
  });
  it("never falls back to Signature for missing or deselected tiers", () => {
    const { line } = fixture();
    const functional = updateConfiguredLinePricing(line, { modeTier: "functional" });
    expect(functional).toMatchObject({ modeTier: "functional", pricingMode: "sub_vendor", rateInput: "", rateSource: "configuration" }); expect(configuredModeBaseRate({ ...line, modeTier: "functional" }, "sub_vendor")).toBeNull();
    expect(configuredTierUnavailableReason(line, "functional", "sub_vendor")).toBe("Not configured");
    expect(configuredModeBaseRate({ ...line, applicableTiers: [] }, "sub_vendor")).toBeNull();
    expect(configuredModeBaseRate({ ...line, tierPricing: {}, modeBaseRatesPaise: { pmc: 1, sub_vendor: 2, in_house: 3 } }, "sub_vendor")).toBeNull();
  });
  it.each(["pmc", "sub_vendor"] as const)("retains %s while an applicable tier is unpriced and restores its exact configured rate", pricingMode => {
    const { current, rooms, selected, line } = fixture();
    current.items[0]!.subBaskets[0]!.mainLines[0]!.tierPricing!.premium!.modeBaseRatesPaise[pricingMode] = null;
    const original = { ...buildConfiguredLines(current, rooms, selected, [line])[0]!, included: true, pricingMode,
      classification: pricingMode === "pmc" ? "special" as const : "standard" as const };
    expect(configuredTierSelectionUnavailableReason(original, "premium")).toBeNull();
    const premium = updateConfiguredLinePricing(original, { modeTier: "premium", rateSource: "configuration" });
    expect(premium).toMatchObject({ modeTier: "premium", pricingMode, rateInput: "", rateSource: "configuration", quantity: original.quantity });
    expect(configuredLineAmountPaise(premium)).toBeNull();
    expect(buildConfiguredLines(current, rooms, selected, [premium])[0]).toMatchObject({ modeTier: "premium", pricingMode, rateInput: "" });
    expect(updateConfiguredLinePricing(premium, { modeTier: "signature", rateSource: "configuration" })).toMatchObject({
      modeTier: "signature", pricingMode, rateInput: pricingMode === "pmc" ? "2" : "20"
    });
    const missing = { ...original, sourceMissing: true };
    expect(updateConfiguredLinePricing(missing, { modeTier: "premium" })).toBe(missing);
    const inapplicable = { ...original, applicableTiers: ["signature" as const] };
    expect(configuredTierSelectionUnavailableReason(inapplicable, "premium")).toBe("Not applicable");
    expect(updateConfiguredLinePricing(inapplicable, { modeTier: "premium" })).toBe(inapplicable);
  });
  it("adopts configured Signature pricing for a historical manual Standard line without a recorded mode", () => {
    const { line } = fixture();
    const historical = { ...line, modeTier: undefined, pricingMode: undefined, rateSource: "manual" as const, rateInput: "99" };
    const selected = updateConfiguredLinePricing(historical, { modeTier: "signature", rateSource: "configuration" });
    expect(selected).toMatchObject({ modeTier: "signature", pricingMode: "sub_vendor", rateSource: "configuration", rateInput: "20" });
    expect(historical).toMatchObject({ rateSource: "manual", rateInput: "99" });
    const special = updateConfiguredLinePricing({ ...historical, classification: "special" }, { modeTier: "signature", rateSource: "configuration" });
    expect(special).toMatchObject({ pricingMode: undefined, rateInput: "99", rateSource: "manual" });
  });
  it("resets component identities on tier change and requires explicit destination selection", () => {
    const { line } = fixture();
    const premium = updateConfiguredLinePricing({ ...line, pricingMode: "in_house", selectedInHouseComponentIds: ["old-component"] }, { modeTier: "premium" });
    expect(premium.selectedInHouseComponentIds).toEqual([]); expect(premium.rateInput).toBe("");
    expect(premium.inHouseComponents?.map(row => row.id)).toEqual(["premium-component"]);
    expect(configuredInHouseSelectionIssue(premium)).toBe("Choose at least one In-house component.");
    expect(updateConfiguredLinePricing(premium, { selectedInHouseComponentIds: ["premium-component"] }).rateInput).toBe("45");
  });
  it("restores and reconciles selected tier prices while preserving manual and published prices", () => {
    const { current, rooms, selected, line } = fixture();
    const premium = { ...updateConfiguredLinePricing(line, { modeTier: "premium" }), persistedId: "saved" };
    current.items[0]!.subBaskets[0]!.mainLines[0]!.tierPricing!.premium!.modeBaseRatesPaise.sub_vendor = 3500;
    expect(buildConfiguredLines(current, rooms, selected, [premium])[0]).toMatchObject({ modeTier: "premium", rateInput: "35" });
    expect(buildConfiguredLines(current, rooms, selected, [premium], true)[0]).toMatchObject({ modeTier: "premium", rateInput: "25" });
    expect(buildConfiguredLines(current, rooms, selected, [{ ...premium, rateSource: "manual", rateInput: "77" }])[0]).toMatchObject({ modeTier: "premium", rateInput: "77" });
    const restored = restoreConfiguredLine({ ...premium, id: "saved", source: "configuration", ratePaise: 2500, uomCode: "SQFT", unit: "sq ft", specification: null, rate: 25, amount: 25, amountPaise: 2500 });
    expect(restored.modeTier).toBe("premium");
    expect(buildConfiguredLines(current, rooms, selected, [restored])[0]).toMatchObject({ modeTier: "premium", rateInput: "35" });
  });
  it("selects zero-price tiers as incomplete and preserves historical prices when a tier becomes unavailable", () => {
    const { current, rooms, selected, line } = fixture();
    current.items[0]!.subBaskets[0]!.mainLines[0]!.tierPricing!.premium!.modeBaseRatesPaise.sub_vendor = 0;
    const currentLine = buildConfiguredLines(current, rooms, selected, [line])[0]!;
    expect(updateConfiguredLinePricing(currentLine, { modeTier: "premium" })).toMatchObject({ modeTier: "premium", pricingMode: "sub_vendor", rateInput: "" });
    expect(configuredTierUnavailableReason(currentLine, "premium", "sub_vendor")).toBe("Price not configured");
    const premium = { ...line, modeTier: "premium" as const, rateInput: "25" };
    current.items[0]!.subBaskets[0]!.mainLines[0]!.applicableTiers = ["signature"];
    expect(buildConfiguredLines(current, rooms, selected, [{ ...premium, persistedId: "saved" }])[0]).toMatchObject({ modeTier: "premium", rateInput: "25" });
  });
});
