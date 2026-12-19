import { describe, expect, it } from "vitest";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import type { EstimationCatalogueMainLine } from "./estimationCatalogueApi";
import { resolveQuantities, suggestedQuantityChange } from "./estimateQuantityResolver";
import { mappedPlanRows, planItemChoices, type PlanCatalogue } from "./floorPlanItems";

const room = { id: "room-1", typeId: "kitchen", label: "Kitchen", length: 9, width: 7.5 };
function source(id: string, name: string, price = 8000): EstimationCatalogueMainLine {
  const rates = { sub_vendor: price, in_house: null, pmc: null };
  return {
    id, mainLineId: id, name, revisionId: id + "-revision", displayOrder: 0,
    itemStatus: "active", revisionStatus: "active", clientVisible: true, showByDefault: false,
    basketId: "surfaces", subBasketId: "work", applicableRoomCategories: ["kitchen"],
    uom: { id: "area", code: "SQFT", name: "sq-ft", decimalScale: 2 },
    modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates)
  };
}
const ceiling = source("pop", "POP false ceiling");
function scope(...mainLines: EstimationCatalogueMainLine[]): PlanCatalogue {
  return {
    lines: [], baskets: new Set(),
    catalogue: { ineligibleLineCount: 0, items: [{
      id: "surfaces", displayOrder: 0, name: "Surfaces", subBaskets: [
        { id: "work", basketId: "surfaces", name: "Work", displayOrder: 0, mainLines }
      ]
    }] }
  };
}

function withLighting(context: PlanCatalogue) {
  const light = { ...source("lights", "Lights Supply and Installation"), itemType: "temporary" as const,
    itemVersion: 1, revisionVersion: 1, applicableRoomCategories: ["kitchen", "balcony"] as const };
  context.catalogue.readyNonActiveSupported = true;
  context.catalogue.items[0].subBaskets[0].temporaryItems = [light,
    { ...light, mainLineId: "conditional", id: "conditional", name: "False Ceiling Painting in Royal Emulsion" }];
  return context;
}

describe("measured estimate items", () => {
  it("respects explicit assignment ahead of global items, leaving unrestricted items for manual choice", () => {
    const global = { ...source("all", "Flooring"), applicableRoomCategories: [], showByDefault: true };
    const restricted = { ...source("selected", "Flooring"), applicableRoomCategories: ["bedroom"] as const };
    const context = scope(global, restricted, { ...source("other", "Lighting installation"), applicableRoomCategories: undefined });
    const master = { ...room, typeId: "master" };
    expect(planItemChoices(context, room).map(group => group.suggestedId)).toEqual([undefined, undefined]);
    expect(planItemChoices(context, master)[0].suggestedId).toBe("selected");
    expect(mappedPlanRows(context.catalogue, master, []).map(item => item.line.mainLineId)).toEqual(["selected"]);
    expect(mappedPlanRows(context.catalogue, room, [])).toEqual([]);
  });

  it("offers lighting independently of floor finishes, restores measured quantities and keeps price review", () => {
    const context = withLighting(scope(source("tiles", "Floor tiles")));
    const groups = planItemChoices(context, room);
    expect(groups.map(group => [group.work, group.suggestedId])).toEqual([
      ["floor", "tiles"], ["lighting", "lights"], ["ceilingFinish", undefined]
    ]);
    const light = groups[1].options[0];
    expect(light).toMatchObject({ itemType: "temporary", quantity: 67.5, quantityBasis: "floor" });
    const manual = { ...light, quantityBasis: "manual" as const, quantity: 32 };
    const reset = suggestedQuantityChange(manual, new Map());
    expect(resolveQuantities([{ ...manual, ...reset }], [{ ...room, width: 10 }])[0].quantity).toBe(90);
    expect(planItemChoices({ ...context, lines: [manual] }, room).map(group => group.work)).toEqual(["floor", "ceilingFinish"]);
    expect(planItemChoices(context, { ...room, typeId: "utility" }).map(group => group.work)).toEqual(["lighting"]);
  });

  it("only suppresses overlapping work for a selected ceiling package", () => {
    const context = withLighting(scope(ceiling, source("paint", "Ceiling painting")));
    expect(planItemChoices(context, room).map(group => group.work)).toEqual(["ceiling"]);
    expect(planItemChoices(context, room, ["lights"]).map(group => group.work)).toEqual(["ceiling", "ceilingFinish", "lighting"]);
    expect(planItemChoices(context, room, ["pop"]).map(group => group.work)).toEqual(["ceiling"]);
    const options = planItemChoices(withLighting(scope(ceiling, source("gypsum", "Gypsum ceiling"))), room);
    expect(options.find(group => group.work === "lighting")?.suggestedId).toBe("lights");
    const base = { ...options[0].options[0], mainLineId: "base", mainLineName: "Base coat" };
    const repaint = planItemChoices({ ...scope(source("paint", "Ceiling painting")), lines: [base] }, room);
    expect(repaint[0].suggestedId).toBeUndefined();
  });

  it("rejects legacy, unversioned and draft temporary work, fixture counts and incompatible wall rectangles", () => {
    const context = withLighting(scope());
    context.catalogue.readyNonActiveSupported = false;
    expect(planItemChoices(context, room)).toEqual([]);
    context.catalogue.readyNonActiveSupported = true;
    const basket = context.catalogue.items[0].subBaskets[0];
    const light = basket.temporaryItems![0];
    basket.temporaryItems = [{ ...light, itemVersion: undefined },
      { ...light, mainLineId: "draft", itemStatus: "draft" },
      { ...light, mainLineId: "count", uom: { id: "count", code: "NOS", name: "each", decimalScale: 0 } }];
    basket.mainLines.push({ ...source("wall", "Wall painting"), dimensionsMandatory: true,
      dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", uomId: "area", decimalScale: 2 } });
    expect(planItemChoices(context, { ...room, height: 10 })).toEqual([]);
  });

  it("finds a priced manual-picker finish with no basket selected and leaves alternative finishes for Sales", () => {
    const context = scope(ceiling, source("wall", "Wall painting"), source("floor", "Floor tiles"));
    expect(planItemChoices(context, room)).toMatchObject([
      { basis: "ceiling", suggestedId: "pop", options: [{ quantity: 67.5, quantityBasis: "ceiling" }] },
      { basis: "floor", suggestedId: "floor", options: [{ quantity: 67.5 }] }
    ]);
    expect(planItemChoices(context, { ...room, height: 9 })[1]).toMatchObject({ basis: "walls", options: [{ quantity: 297 }] });
    const alternatives = planItemChoices(scope(ceiling, source("gypsum", "Gypsum ceiling")), room);
    expect(alternatives[0].options).toHaveLength(2);
    expect(alternatives[0].suggestedId).toBeUndefined();
    expect(context.baskets.size).toBe(0);
    expect(context.lines).toEqual([]);
  });

  it("never invents prices, work, or room applicability", () => {
    const context = scope(
      { ...source("draft", "Ceiling painting"), itemStatus: "draft" },
      { ...source("old", "Flooring"), revisionStatus: "draft" },
      { ...source("inactive", "Flooring"), itemStatus: "inactive" },
      { ...source("internal", "Floor tiles"), clientVisible: false },
      source("free", "Flooring", 0), source("partial", "Accent wall painting"),
      source("fixture", "False ceiling lights"), source("repair", "Partial ceiling repair")
    );
    expect(planItemChoices(context, room)).toEqual([]);
    expect(planItemChoices(scope(ceiling), { ...room, typeId: "bedroom2" })).toEqual([]);
    expect(planItemChoices(scope(ceiling, ceiling), room)).toEqual([]);
  });

  it.each([true, false])("preserves manual edits and past exclusions (included %s)", included => {
    const item = planItemChoices(scope(ceiling), room)[0].options[0];
    const manual = { ...item, quantity: 42, quantityBasis: "manual" as const, included };
    const context = { ...scope(ceiling, source("other", "Gypsum ceiling")), lines: [manual] };
    const [choices] = planItemChoices(context, room);
    expect(choices.suggestedId).toBeUndefined();
    expect(choices.options.map(line => line.mainLineId)).toEqual(["other"]);
    expect(manual.quantity).toBe(42);
  });
});
