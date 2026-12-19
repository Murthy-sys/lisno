import { resolveQuantities } from "./estimateQuantityResolver";
import { describe, expect, it } from "vitest";
import { configuredLineAmountPaise, createConfiguredLine, deselectConfiguredRecommendationSources, type ConfiguredLineDraft } from "./configuredEstimate";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import { estimatorRequiredBy, estimatorRequiredRemovalSources, reconcileEstimatorRequiredSelection } from "./estimatorRecommendationSelection";
import type { RecommendationDecision, RoomRecommendationView } from "./roomRecommendations";

const rooms = [{ id: "living", label: "Living", typeId: "living" }, { id: "bedroom", label: "Bedroom", typeId: "bedroom1" }];
const catalogue: EstimationCatalogue = { ineligibleLineCount: 0, items: [{ id: "basket", name: "Finish", displayOrder: 1,
  subBaskets: [{ id: "sub", basketId: "basket", name: "Surface", displayOrder: 1, mainLines: ["a", "b", "c", "d"].map(id => ({
    id, mainLineId: id, name: id.toUpperCase(), revisionId: `rev-${id}`, revisionVersion: 1, itemVersion: 1,
    basketId: "basket", subBasketId: "sub", displayOrder: 1, uom: { id: "sqft", code: "SQFT", name: "sq ft", decimalScale: 2 },
    modeBaseRatesPaise: { pmc: 500, sub_vendor: 1000, in_house: 1500 }
  })) }] }] };
const target = (id: string) => ({ mainLineId: id, basketId: "basket", subBasketId: "sub" });
const line = (id: string, origins: string[] = [], roomIndex = 0): ConfiguredLineDraft => ({
  ...createConfiguredLine(catalogue, rooms[roomIndex]!, target(id))!, included: true, recommendationSourceMainLineIds: origins
});
const decision = (id: string, sources: string[], extra: Partial<RecommendationDecision> = {}): RecommendationDecision => ({
  key: `line:${id}`, kind: "main_line", requirement: "must", name: id.toUpperCase(), basketName: "Finish", subBasketName: "Surface",
  target: target(id), children: [], available: true, selected: false, completionRequired: false, unavailableChildCount: 0,
  reasons: sources.map(sourceId => ({ ruleId: `${sourceId}-${id}`, sourceId, sourceName: sourceId.toUpperCase(), requirement: "must", reason: "Required finish" })), ...extra
});
const view = (decisions: RecommendationDecision[], extra: Partial<RoomRecommendationView> = {}): RoomRecommendationView => ({ decisions, guidance: [], historicalSources: [], stale: false, ...extra });
const reconcile = (lines: ConfiguredLineDraft[], views: ReadonlyMap<string, RoomRecommendationView>) => reconcileEstimatorRequiredSelection({
  catalogue, rooms, lines, views, classifications: new Map()
});

describe("automatic required selection", () => {
  it("adds all same-room required targets once and preserves an existing row's fields", () => {
    const existing = { ...line("b"), included: false, quantity: 7.5, modeTier: "signature" as const };
    const views = new Map([["living", view([decision("b", ["a"]), decision("c", ["a"])])]]);
    const result = reconcile([line("a"), existing, line("a", [], 1)], views);
    expect(result.issues).toEqual([]);
    expect(result.lines.filter(item => item.included)).toHaveLength(4);
    expect(result.lines.find(item => item.mainLineId === "b")).toMatchObject({ quantity: 7.5, roomId: "living", recommendationSourceMainLineIds: ["a"] });
    expect(result.lines.some(item => item.roomId === "bedroom" && item.mainLineId === "b")).toBe(false);
    expect(reconcile([...result.lines], views).addedBasketIds.size).toBe(0);
  });

  it("reattaches previously excluded automatic quantities but leaves independent counts and overrides alone", () => {
    const measured = { ...rooms[0]!, length: 25, width: 10, height: 10 };
    const source = { ...line("a"), quantity: 200, quantityBasis: "manual" as const };
    const views = new Map([["living", view([decision("b", ["a"])])]]);
    const inactive = { ...line("b"), included: false, quantity: 250, quantityBasis: "ceiling" as const };
    const restore = (entry: ConfiguredLineDraft) =>
      resolveQuantities([...reconcile([source, entry], views).lines], [measured])[1];
    for (const persistedId of [undefined, "saved"]) {
      expect(restore({ ...inactive, persistedId })).toMatchObject({ quantity: 200, quantityBasis: "parent", quantityParentId: "a" });
      expect(restore({ ...inactive, persistedId, quantityBasis: "manual", quantity: 175 })).toMatchObject({ quantity: 175, quantityBasis: "manual" });
    }
    expect(restore({ ...inactive, quantityBasis: "parent", quantityParentId: "old" }))
      .toMatchObject({ quantity: 200, quantityParentId: "a" });
    expect(restore({ ...inactive, quantityBasis: undefined, persistedId: "legacy", quantity: 76 })?.quantity).toBe(76);
  });

  it("combines shared origins but keeps a manual target independent", () => {
    const views = new Map([["living", view([decision("c", ["a", "b"])])]]);
    const shared = reconcile([line("a"), line("b"), line("c", ["a"])], views);
    expect(shared.lines[2]!.recommendationSourceMainLineIds).toEqual(["a", "b"]);
    const manual = line("c");
    expect(reconcile([line("a"), line("b"), manual], views).lines[2]).toBe(manual);
    expect(deselectConfiguredRecommendationSources([...shared.lines], new Set([line("a").key]))[2]).toMatchObject({ included: true, recommendationSourceMainLineIds: ["b"] });
  });

  it("requests a choice when another compatible source arrives, retaining manual overrides", () => {
    const views = new Map([["living", view([decision("c", ["a", "b"])])]]);
    const item = { ...line("c", ["a"]), quantityBasis: "parent" as const, quantityParentId: "a" };
    const result = reconcile([line("a"), line("b"), item], views);
    expect(result.lines[2]?.quantityParentId).toBeUndefined();
    const chosen = { ...result.lines[2]!, quantityParentId: "b" };
    expect(reconcile([line("a"), line("b"), chosen], views).lines[2]).toBe(chosen);
    const manual = { ...line("c", ["a"]), quantityBasis: "manual" as const, quantity: 175 };
    expect(reconcile([line("a"), line("b"), manual], views).lines[2]).toMatchObject({ quantityBasis: "manual", quantity: 175 });
  });

  it("prunes orphan chains and cycles but retains another room and independent roots", () => {
    const lines = [line("a"), line("b", ["a", "c"]), line("c", ["b"]), line("d"), line("b", [], 1)];
    const removed = deselectConfiguredRecommendationSources(lines, new Set([lines[0]!.key]));
    expect(removed.map(item => item.included)).toEqual([false, false, false, true, true]);
    expect(removed[1]!.recommendationSourceMainLineIds).toEqual([]);
    expect(removed[2]!.recommendationSourceMainLineIds).toEqual([]);
  });

  it("blocks a dependent removal but permits removing the only independent root of a cycle", () => {
    const lines = [line("a"), line("b", ["a", "c"]), line("c", ["b"])];
    const views = new Map([["living", view([decision("b", ["a", "c"]), decision("c", ["b"]), decision("a", ["c"])])]]);
    expect(estimatorRequiredRemovalSources(lines, views, new Set([lines[1]!.key]))).toEqual(["A"]);
    expect(estimatorRequiredRemovalSources(lines, views, new Set([lines[0]!.key]))).toEqual([]);
    expect(estimatorRequiredBy(lines, views).get(lines[1]!.key)).toEqual(["A"]);
    expect(estimatorRequiredRemovalSources(lines, views, new Set(lines.map(item => item.key)))).toEqual([]);
  });

  it("adds eligible Sub Basket children and reports missing children without selecting optional targets", () => {
    const group = decision("b", ["a"], { kind: "sub_basket", target: null, unavailableChildCount: 1,
      children: [{ target: target("b"), name: "B", selected: false, completionRequired: true }] });
    const result = reconcile([line("a")], new Map([["living", view([group, decision("c", ["a"], { requirement: "can" })])]]));
    expect(result.lines.map(item => item.mainLineId)).toEqual(["a", "b"]);
    expect(result.issues).toHaveLength(1);
  });

  it("adds verified dependencies in one room without applying stale rules from a second room", () => {
    const result = reconcile([line("a"), line("a", [], 1)], new Map([
      ["living", view([decision("b", ["a"])])],
      ["bedroom", view([decision("b", ["a"])], {
        stale: true, staleSources: [{ mainLineId: "a", name: "A" }]
      })]
    ]));
    expect(result.lines.filter(row => row.mainLineId === "b").map(row => row.roomId)).toEqual(["living"]);
    expect(result.issues).toHaveLength(1);
    expect(result.recovery).toMatchObject([{ roomId: "bedroom", choices: [], sources: [{ id: "a", name: "A" }] }]);
  });

  it("does not apply stale relationships or invent a selected tier price", () => {
    const prior = [line("a")];
    const stale = reconcile(prior, new Map([["living", view([decision("b", ["a"])], { stale: true })]]));
    expect(stale.lines).toBe(prior);
    expect(stale.issues).toHaveLength(1);
    const unavailable = { ...line("b"), included: false, modeTier: "premium" as const };
    const result = reconcile([...prior, unavailable], new Map([["living", view([decision("b", ["a"])])]]));
    expect(result.lines[1]!.included).toBe(false);
    expect(result.issues[0]).toContain("selected tier and pricing method");
    expect(result.recovery[0]).toMatchObject({ roomId: "living", basketName: "Finish",
      itemName: "B", sources: [{ id: "a", name: "A" }],
      choices: [{ modeTier: "signature", included: true, recommendationSourceMainLineIds: ["a"] }] });
  });

  it("requires an explicit permitted change from an unavailable saved PMC rate to a valid Sub-Vendor tier", () => {
    const current = structuredClone(catalogue);
    const target = current.items[0]!.subBaskets[0]!.mainLines[1]!;
    target.applicableTiers = ["signature", "premium"];
    target.tierPricing = {
      signature: zeroImpactTierPricingFixture({ pmc: null, sub_vendor: 12500, in_house: null }).signature,
      premium: zeroImpactTierPricingFixture({ pmc: 9500, sub_vendor: 16500, in_house: null }).signature
    };
    const excluded: ConfiguredLineDraft = { ...line("b"), persistedId: "saved-b", included: false,
      pricingMode: "pmc", classification: "special", modeTier: "signature", rateInput: "999", savedPmcAmountPaise: 900,
      quantityBasis: "manual", quantity: 7.5 };
    const lines = [line("a"), excluded];
    const select = (pricingModeEditable?: boolean) => reconcileEstimatorRequiredSelection({
      catalogue: current, rooms, lines, classifications: new Map(), pricingModeEditable,
      views: new Map([["living", view([decision("b", ["a"])])]])
    });
    const result = select(true);
    expect(result.lines).toBe(lines);
    expect(excluded).toMatchObject({ included: false, pricingMode: "pmc", classification: "special", rateInput: "999" });
    const choices = result.recovery[0]!.choices;
    expect(choices).toHaveLength(3);
    const replacement = choices.find(item => item.modeTier === "signature")!;
    expect(replacement).toMatchObject({ included: true, persistedId: "saved-b", quantity: 7.5, quantityBasis: "manual",
      classification: "standard", pricingMode: "sub_vendor", rateSource: "configuration", rateInput: "125",
      tierPending: false, recommendationSourceMainLineIds: ["a"] });
    expect(replacement.savedPmcAmountPaise).toBeUndefined();
    expect(configuredLineAmountPaise(replacement)).toBe(93750);
    expect(choices.filter(item => item.modeTier === "premium").map(item => item.pricingMode).sort()).toEqual(["pmc", "sub_vendor"]);
    for (const permitted of [false, undefined]) {
      expect(select(permitted).recovery[0]!.choices).toMatchObject([{ modeTier: "premium", pricingMode: "pmc", classification: "special" }]);
    }
    target.applicableTiers = ["signature"];
    expect(select(false).recovery[0]!.choices).toEqual([]);
    expect(select(true).recovery[0]!.choices).toMatchObject([{ modeTier: "signature", pricingMode: "sub_vendor", rateInput: "125" }]);
    target.tierPricing.signature = { modeBaseRatesPaise: { pmc: null, sub_vendor: 12500, in_house: null } };
    expect(select(true).recovery[0]!.choices).toEqual([]);
    target.tierPricing.signature = zeroImpactTierPricingFixture({ pmc: null, sub_vendor: null, in_house: null }).signature;
    expect(select(true).recovery[0]!.choices).toEqual([]);
  });

  it("identifies the source and missing price without offering an unavailable item", () => {
    const light = decision("b", ["a"], { available: false, unavailableReason: "price_not_configured", target: null });
    const prior = [line("a")];
    const result = reconcile(prior, new Map([["living", view([light])]]));
    expect(result.lines).toBe(prior);
    expect(result.recovery[0]).toMatchObject({ roomId: "living", basketName: "Finish",
      itemName: "B", sources: [{ id: "a", name: "A" }], choices: [] });
    expect(result.recovery[0]!.reason).toMatch(/price/);
  });
});
