import * as browser from "../../shared/estimation/roomMeasurements.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertMeasurementQuantities, mergeMeasuredRooms, quantityFields } from "../src/domain/estimate-quantities.js";
import { automaticQuantity, roomGeometry } from "../src/domain/room-measurements.js";
import { validateQuantityLinks } from "../src/services/estimate-quantity-links.js";
import * as catalogue from "../src/services/estimator-catalogue.service.js";

const room = { id: "r", length: 25, width: 10, height: 10, openings: [
  { id: "d", kind: "door" as const, width: 3, height: 7, count: 2 },
  { id: "w", kind: "window" as const, width: 4, height: 4, count: 2 }
] };
const ceiling = { source: "configuration", roomId: "r", mainLineId: "ceiling", quantity: 250, included: true,
  quantityBasis: "ceiling", uomDecimalScale: 2, uomName: "Sq Ft" };
const paint = { ...ceiling, mainLineId: "paint", quantityBasis: "parent", quantityParentId: "ceiling",
  recommendationSourceMainLineIds: ["ceiling"] };

afterEach(() => { vi.restoreAllMocks(); });

describe("estimate room quantities", () => {
  it("uses the same calculation functions in the browser and on the server", () => {
    expect(browser.automaticQuantity).toBe(automaticQuantity);
    expect(browser.roomGeometry).toBe(roomGeometry);
  });

  it("derives areas and perimeter without rounding until the item unit boundary", () => {
    expect(roomGeometry(room)).toMatchObject({ floor: 250, perimeter: 70, walls: 626, deductions: 74, error: null });
    expect(automaticQuantity({ length: 10.005, width: 1 }, "floor", "sq ft", 2)).toBe(10.01);
    expect(automaticQuantity(room, "perimeter", "rft", 0)).toBe(70);
    expect(automaticQuantity(room, "perimeter", "nos", 0)).toBeNull();
    expect(automaticQuantity(room, "floor", "sq ft", 4)).toBeNull();
  });

  it("retains measurements for old consumers and supports explicit clearing", () => {
    expect(mergeMeasuredRooms([{ id: room.id, width: 8 }], [room])).toEqual([{ ...room, width: 8, sqft: 200 }]);
    expect(mergeMeasuredRooms([{ ...room, height: null, openings: [] }], [room])[0]).toMatchObject({ height: null, openings: [] });
    expect(quantityFields({}, paint)).toMatchObject({ quantityBasis: "parent", quantityParentId: "ceiling" });
    expect(quantityFields({ quantityBasis: "manual" }, paint).quantityParentId).toBeUndefined();
    expect(quantityFields({}, {})).toEqual({});
    const previous = { id: "r", length: 2.25, width: 3, sqft: 7 };
    expect(mergeMeasuredRooms([previous], [previous])).toEqual([previous]);
  });

  it.each([{ height: 0 }, { length: -1 }, { width: Infinity }, { openings: [room.openings[0], room.openings[0]] },
    { openings: [{ ...room.openings[0], count: 1.5 }] }, { openings: [{ ...room.openings[0], height: 20 }] },
    { openings: [{ ...room.openings[0], count: 50 }] }])("rejects invalid room %j", change => {
    expect(() => mergeMeasuredRooms([{ ...room, ...change }], [])).toThrow();
  });

  it("rejects manufactured parent relationships, loops and stale automatic values", () => {
    const validate = (rows: Parameters<typeof assertMeasurementQuantities>[1]) => assertMeasurementQuantities([room], rows);
    expect(validate([ceiling, paint])).toEqual([{ origin: "ceiling", target: "paint" }]);
    for (const change of [{ quantity: 1 }, { roomId: "other" }, { uomName: "pcs" }, { recommendationSourceMainLineIds: [] }])
      expect(() => validate([ceiling, { ...paint, ...change }])).toThrow();
    expect(() => validate([{ ...ceiling, included: false }, paint])).toThrow();
    expect(() => validate([{ ...ceiling, quantityBasis: "parent", quantityParentId: "paint", recommendationSourceMainLineIds: ["paint"] }, paint])).toThrow();
    expect(() => validate([{ ...ceiling, quantity: 200 }, paint])).toThrow();
    expect(validate([{ ...ceiling, quantityBasis: "manual", quantity: 200 }, { ...paint, quantity: 200 }])).toHaveLength(1);
  });

  it("rejects stale room-linked item dimensions even when the area is unchanged", () => {
    const measured = { ...ceiling, dimensionsMandatory: true, dimensionRule: { inputUnit: "ft" },
      dimensions: { length: "25", width: "10", height: "10" } };
    expect(assertMeasurementQuantities([room], [measured, paint])).toHaveLength(1);
    expect(() => assertMeasurementQuantities([{ ...room, height: 11 }], [measured])).toThrow();
    expect(() => assertMeasurementQuantities([{ ...room, length: 10, width: 25 }], [measured])).toThrow();
    expect(() => assertMeasurementQuantities([room], [{ ...measured, dimensions: undefined }])).toThrow();
    expect(() => assertMeasurementQuantities([room], [{ ...measured, quantityBasis: "manual" }])).not.toThrow();
  });

  it("accepts exact mandatory parent dimensions while rejecting unrelated room sizes and partial-area guesses", () => {
    const dimensions = { length: "20", width: "10", height: "9" };
    const measured = { dimensionsMandatory: true, dimensionRule: { inputUnit: "ft", quantityUnit: "sq_ft" }, dimensions, quantity: 200 };
    const parent = { ...ceiling, ...measured, quantityBasis: "manual" };
    const finish = { ...paint, ...measured };
    expect(assertMeasurementQuantities([room], [finish, parent])).toHaveLength(1);
    const fractional = { ...dimensions, length: "20.025" };
    const wholeUnits = { ...parent, uomDecimalScale: 0, dimensions: fractional };
    expect(assertMeasurementQuantities([room], [{ ...finish, dimensions: fractional, quantity: 200.25 }, wholeUnits])).toHaveLength(1);
    expect(() => assertMeasurementQuantities([room], [{ ...finish, dimensions: fractional }, wholeUnits])).toThrow();
    expect(() => assertMeasurementQuantities([room], [finish, { ...parent, quantity: 250 }])).toThrow();
    expect(() => assertMeasurementQuantities([room], [{ ...finish, dimensions: { ...dimensions, height: "10" } }, parent])).toThrow();
    expect(() => assertMeasurementQuantities([room], [finish, { ...ceiling, quantity: 200, quantityBasis: "manual" }])).toThrow();
    expect(() => assertMeasurementQuantities([room], [{ ...finish, quantity: 250 }, parent])).toThrow();
    expect(assertMeasurementQuantities([room], [ceiling, { ...finish, quantity: 250,
      dimensions: { length: "25", width: "10", height: "10" } }])).toHaveLength(1);
  });

  it("checks current direct and sub-basket rules instead of trusting supplied source IDs", async () => {
    const lookup = vi.spyOn(catalogue, "readEstimatorCatalogueRecommendations");
    for (const rule of [{ available: true, targetKind: "main_line", targetMainLineId: "paint" },
      { available: true, targetKind: "sub_basket", children: [{ available: true, mainLineId: "paint" }] }]) {
      lookup.mockResolvedValueOnce({ sources: [{ available: true, mainLineId: "ceiling", rules: [rule] }] } as never);
      await expect(validateQuantityLinks([room], [ceiling, paint])).resolves.toBeUndefined();
    }
    lookup.mockResolvedValueOnce({ sources: [], unpricedTargetMainLineIds: [] });
    await expect(validateQuantityLinks([room], [ceiling, paint])).rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_PARENT_INVALID" });
  });
});
