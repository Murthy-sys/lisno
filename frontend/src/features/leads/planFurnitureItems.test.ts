import { describe, expect, it } from "vitest";
import { configuredLineAmountPaise } from "./configuredEstimate";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import type { EstimationCatalogueMainLine } from "./estimationCatalogueApi";
import type { PlanCatalogue } from "./floorPlanItems";
import { existingFurniture, furnitureLine } from "./planFurnitureItems";

const room = { id: "dining-1", typeId: "dining", label: "Dining" };
const uom = { id: "each", code: "NOS", name: "Each", decimalScale: 0 };

function item(id: string, name: string, price = 80000): EstimationCatalogueMainLine {
  const rates = { pmc: null, sub_vendor: price, in_house: null };
  return {
    id, mainLineId: id, name, basketId: "furniture", subBasketId: "loose", displayOrder: 1,
    itemStatus: "active", itemVersion: 2, revisionStatus: "active", revisionId: "rev-" + id, revisionVersion: 3,
    showByDefault: false, clientVisible: true, uom, applicableRoomCategories: ["living"],
    modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates)
  };
}

function context(...mainLines: EstimationCatalogueMainLine[]): PlanCatalogue {
  return {
    lines: [], baskets: new Set(),
    catalogue: { readyNonActiveSupported: true, ineligibleLineCount: 0, items: [{
      id: "furniture", name: "Furniture", displayOrder: 1, subBaskets: [
        { id: "loose", basketId: "furniture", name: "Loose", displayOrder: 1, mainLines }
      ]
    }] }
  };
}

describe("floor plan furniture in the Sales catalogue", () => {
  it("counts chairs and the table independently with current prices and identity", () => {
    const data = context(item("chairs", "Chairs"), item("table", "Dining Table"));
    const chairs = furnitureLine(data, room, "chair", 4)!;
    expect(chairs).toMatchObject({ roomId: room.id, roomName: room.label, included: true, quantity: 4,
      quantityBasis: "manual", mainLineId: "chairs", itemVersion: 2, revisionVersion: 3, uomName: "Each" });
    expect(configuredLineAmountPaise(chairs)).toBe(320000);
    expect(furnitureLine({ ...data, lines: [chairs] }, room, "diningTable", 1))
      .toMatchObject({ mainLineId: "table", quantity: 1 });
    expect(data.lines).toHaveLength(0);
    expect(data.baskets.size).toBe(0);
  });

  it.each([
    ["bed", "Bed"], ["sofa", "Sofa"], ["coffeeTable", "Centre table"], ["wardrobe", "Wardrobe"],
    ["desk", "Desk"], ["sideTable", "Side-table"]
  ] as const)("uses an exact %s match sold as individual pieces", (kind, label) => {
    const piece = { ...item("piece", label), uom: { ...uom, code: "PCS", name: "Pieces" } };
    expect(furnitureLine(context(piece), room, kind, 1)).toMatchObject({ mainLineId: "piece", quantity: 1 });
  });

  it("preserves active temporary item identity for the normal approval workflow", () => {
    const data = context();
    data.catalogue.items[0].directTemporaryItems = [{
      ...item("sofa", "Couch"), itemType: "temporary", subBasketId: null
    }];
    expect(furnitureLine(data, room, "sofa", 1)).toMatchObject({ itemType: "temporary", subBasketId: null });
    data.catalogue.readyNonActiveSupported = false;
    expect(furnitureLine(data, room, "sofa", 1)).toBeUndefined();
  });

  it.each([true, false])("respects prior room-specific quantities and exclusions (included %s)", included => {
    const data = context(item("bed", "Bed"));
    const prior = { ...furnitureLine(data, room, "bed", 1)!, included, persistedId: "edited", quantity: 3 };
    expect(existingFurniture([prior], room.id, "bed")).toBe(true);
    expect(furnitureLine({ ...data, lines: [prior] }, room, "bed", 2)).toBeUndefined();
    expect(prior.quantity).toBe(3);
    expect(furnitureLine({ ...data, lines: [prior] }, { ...room, id: "other" }, "bed", 2)?.quantity).toBe(2);
    const variant = { ...prior, mainLineId: "king", mainLineName: "King bed" };
    expect(furnitureLine({ ...data, lines: [variant] }, room, "bed", 2)).toBeUndefined();
  });

  it("never guesses a model, bundle, alternative or duplicate source", () => {
    const sofa = item("sofa", "Sofa");
    expect(furnitureLine(context(item("variant", "3-seater sofa")), room, "sofa", 1)).toBeUndefined();
    expect(furnitureLine(context(item("set", "Dining table set")), room, "diningTable", 1)).toBeUndefined();
    expect(furnitureLine(context(sofa, { ...item("second", "Couch"), showByDefault: true }), room, "sofa", 1)).toBeUndefined();
    expect(furnitureLine(context(sofa, sofa), room, "sofa", 1)).toBeUndefined();
  });

  it("requires positive whole counts, versioned active sources, room eligibility and a calculable price", () => {
    const sofa = item("sofa", "Sofa");
    for (const count of [0, -1, 1.3, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      expect(furnitureLine(context(sofa), room, "sofa", count)).toBeUndefined();
    }
    const excluded: EstimationCatalogueMainLine[] = [
      { ...sofa, itemStatus: "inactive" }, { ...sofa, revisionStatus: "draft" }, { ...sofa, clientVisible: false },
      { ...sofa, itemVersion: undefined }, { ...sofa, revisionVersion: 0 }, { ...sofa, revisionId: "" },
      { ...sofa, applicableRoomCategories: ["kitchen"] }, { ...sofa, dimensionsMandatory: true },
      { ...sofa, applicableRoomCategories: [] }, { ...sofa, applicableRoomCategories: undefined },
      { ...sofa, hasConfiguredBasePrice: false }, item("free", "Sofa", 0)
    ];
    for (const source of excluded) expect(furnitureLine(context(source), room, "sofa", 1)).toBeUndefined();
  });

  it.each([
    ["SQFT", "sq ft"], ["NOS", "sq ft"], ["RFT", "Each"], ["set", "Set"], ["PT", "Points"], ["kg", "kg"]
  ])("does not substitute a piece count for %s / %s", (code, name) => {
    const data = context({ ...item("bed", "Bed"), uom: { ...uom, code, name } });
    expect(furnitureLine(data, room, "bed", 2)).toBeUndefined();
  });
});
