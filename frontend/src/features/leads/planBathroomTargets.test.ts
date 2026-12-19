import { describe, expect, it } from "vitest";
import { planBathroomDefinition, planBathroomTargets } from "./planBathroomTargets";

const dimension = (label: string, page = 1) => ({ label, page });
const pair = [dimension("TOILET"), dimension("Dining"), dimension("Toilet")];
const first = { typeId: "plan_bath_1", label: "Toilet 1", id: "one" };
const second = { typeId: "plan_bath_2", label: "Toilet 2", id: "two" };
const kitchen = { typeId: "kitchen", label: "Kitchen", id: "ki" };

describe("generic bathrooms on measured plans", () => {
  it("preserves original indices and proposes neutral names in reading order", () => {
    const result = planBathroomTargets(pair, [kitchen, { typeId: "custom", id: "storage", label: "New closet" }]);
    expect(result.definitions).toEqual([
      { typeId: "plan_bath_1", label: "Toilet 1", group: "Bathrooms", sqft: 0 },
      { typeId: "plan_bath_2", label: "Toilet 2", group: "Bathrooms", sqft: 0 }
    ]);
    expect([...result.matches]).toEqual([[0, "add-plan_bath_1"], [2, "add-plan_bath_2"]]);
  });

  it("handles a single generic bathroom and variations in spacing", () => {
    const single = planBathroomTargets([dimension("Kitchen"), dimension("Bath Room")], []);
    expect([...single.matches]).toEqual([[1, "add-plan_bath_1"]]);
    const repeated = planBathroomTargets([dimension("BATHROOM", 2), dimension("Bath room", 2)], []);
    expect([...repeated.matches]).toEqual([[0, "add-plan_bath_1"], [1, "add-plan_bath_2"]]);
  });

  it("reuses the exact numbered room IDs on another read, independently of setup order", () => {
    const result = planBathroomTargets(pair, [second, kitchen, first]);
    expect(result.definitions).toEqual([]);
    expect([...result.matches]).toEqual([[0, "room-one"], [2, "room-two"]]);
  });

  it("leaves different pages, mixed names, and explicit labels for review", () => {
    for (const labels of [
      [dimension("TOILET"), dimension("TOILET", 2)],
      [dimension("Toilet"), dimension("Bath Room")],
      [dimension("Toilet"), dimension("Common Toilet")],
      [dimension("Toilet"), dimension("Attached WC")],
      [dimension("Toilet 1"), dimension("TOILET")],
      [dimension("Bedroom 1 Bathroom")], [dimension("Kitchen")]
    ]) {
      expect(planBathroomTargets(labels, [])).toEqual({ definitions: [], matches: new Map() });
    }
  });

  it("does not overwrite assigned, conflicting, renamed, or incomplete prior rooms", () => {
    for (const rooms of [
      [first], [second], [first, first], [second, { ...first, id: "two" }],
      [first, { ...second, label: "Guest bathroom" }],
      [first, { ...second, typeId: "bath_c", label: "Common Bathroom" }],
      [{ ...first, typeId: "custom" }, second],
      [first, second, { ...first, typeId: "bath_m", id: "third" }]
    ]) {
      expect(planBathroomTargets(pair, rooms)).toEqual({ definitions: [], matches: new Map() });
    }
    expect(planBathroomTargets([pair[0]], [first, second]).matches.size).toBe(0);
  });

  it("declines invalid identifiers and oversized plans without partially matching them", () => {
    expect(planBathroomDefinition("plan_bath_50")?.label).toBe("Toilet 50");
    for (const id of ["bath_m", "bath_c", "plan_bath_0", "plan_bath_01", "plan_bath_51", "plan_bath_1a"]) {
      expect(planBathroomDefinition(id)).toBeUndefined();
    }
    expect(planBathroomTargets(Array.from({ length: 51 }, () => dimension("TOILET")), []))
      .toEqual({ definitions: [], matches: new Map() });
  });
});
