import { describe, expect, it } from "vitest";
import { configuredLineKey, deselectConfiguredRecommendationSources, type ConfiguredLineDraft } from "./configuredEstimate";
import { quantityIssues, resolveQuantities, suggestedQuantityChange } from "./estimateQuantityResolver";

const room = {
  id: "living", label: "Living", length: 25, width: 10, height: 10,
  openings: [
    { id: "d", kind: "door" as const, count: 2, width: 3, height: 7 },
    { id: "w", kind: "window" as const, count: 2, width: 4, height: 4 }
  ]
};

function item(id: string, name: string, props: Partial<ConfiguredLineDraft> = {}): ConfiguredLineDraft {
  return {
    key: configuredLineKey(props.roomId ?? room.id, id), roomId: room.id, roomName: room.label,
    catalogueId: id, mainLineId: id, mainLineName: name,
    mainBasketId: "basket", mainBasketName: "Finishes", subBasketId: null, subBasketName: null,
    itemType: "main_line", revisionId: "revision", uomId: "sqft", uomName: "sq ft", uomDecimalScale: 2,
    rateInput: "150", quantity: 1, included: true, sourceMissing: false, ...props
  };
}
const ceiling = item("c", "Gypsum false ceiling");
const paint = item("p", "False ceiling painting", { recommendationSourceMainLineIds: ["c"] });

describe("linked estimate quantities", () => {
  it("resets linked overrides to a compatible parent and asks for unknown counts", () => {
    const selected = new Map([[ceiling.key, ceiling]]);
    const overridden = { ...paint, persistedId: "saved", quantity: 175, quantityBasis: "manual" as const };
    const change = suggestedQuantityChange(overridden, selected);
    expect(change).toMatchObject({ quantityBasis: "parent", quantityParentId: "c" });
    expect(resolveQuantities([ceiling, { ...overridden, ...change }], [room])[1]?.quantity).toBe(250);
    expect(suggestedQuantityChange({ ...overridden, uomName: "Nos" }, selected))
      .toMatchObject({ quantityBasis: "manual", quantity: Number.NaN });
  });

  it("uses measured surfaces only for eligible items and is referentially stable", () => {
    const lines = resolveQuantities([
      ceiling, item("f", "Vitrified flooring"), item("w", "Full wall painting"),
      item("l", "Full perimeter cove", { uomName: "running ft" }),
      item("accent", "Accent wall painting"), item("cab", "Cabinet"), item("x", "Gypsum ceiling", { included: false })
    ], [room]);
    expect(lines.map(l => l.quantity)).toEqual([250, 250, 626, 70, Number.NaN, Number.NaN, 1]);
    expect(resolveQuantities(lines, [room])).toBe(lines);
    expect(quantityIssues(lines, [room])).toEqual([
      "Living · Accent wall painting: Enter the quantity in sq ft.",
      "Living · Cabinet: Enter the quantity in sq ft."
    ]);
  });

  it("uses the measured basis for direct items with a material or paint finish", () => {
    const lines = resolveQuantities([
      item("ceiling", "False Ceiling Painting in Royal Emulsion", { uomName: "sq-ft" }),
      item("board", "False Ceiling in Gypsum"),
      item("walls", "Interior wall painting with acrylic emulsion"),
      item("floor", "Flooring in vitrified tiles")
    ], [room]);
    expect(lines.map(line => [line.quantityBasis, line.quantity])).toEqual([
      ["ceiling", 250], ["ceiling", 250], ["walls", 626], ["floor", 250]
    ]);
    expect(resolveQuantities(lines, [{ ...room, length: 20 }]).map(line => line.quantity)).toEqual([200, 200, 526, 200]);
  });

  it("requires confirmation for ambiguous direct items without overwriting actual choices", () => {
    const lines = resolveQuantities([
      item("cove", "Cove in Gypsum", { uomName: "Rft" }),
      item("portion", "Perimeter cove section", { uomName: "Rft" }),
      item("repair", "Full perimeter cove repair", { uomName: "Rft" }),
      item("lighting", "False Ceiling Lights", { uomName: "nos" }),
      item("kit", "Ceiling Lighting", { uomName: "sq-ft" }),
      item("panels", "Gypsum ceiling panels", { uomName: "pcs" }),
      item("feature", "Feature wall painting in Royal Emulsion"),
      item("partial", "Ceiling painting in one corner"),
      item("wrong-unit", "Full wall painting", { uomName: "sq m" })
    ], [room]);
    expect(lines.every(line => line.quantityBasis === "manual" && Number.isNaN(line.quantity))).toBe(true);
    expect(quantityIssues(lines, [room])).toHaveLength(lines.length);
    expect(resolveQuantities(lines, [room])).toBe(lines);
    const confirmed = lines.map(line => ({ ...line, quantity: 1 }));
    expect(resolveQuantities(confirmed, [{ ...room, length: 15 }])).toBe(confirmed);
    const measuredCove = resolveQuantities([{ ...lines[0]!, quantityBasis: "perimeter" }], [room]);
    expect(measuredCove[0]?.quantity).toBe(70);
  });

  it("does not price a new direct item at one unit in an unmeasured room", () => {
    const unmeasured = { id: room.id };
    const lines = resolveQuantities([
      ceiling, item("unit", "Ceiling light", { uomName: "nos" }),
      item("measured", "Gypsum ceiling", { quantity: 120 }),
      item("count", "Panels", { uomName: "pcs", quantity: 3 }),
      item("manual", "Gypsum ceiling", { quantityBasis: "manual", quantity: 1 }),
      item("existing", "Gypsum ceiling", { persistedId: "saved" })
    ], [unmeasured]);
    expect(lines.map(line => line.quantity)).toEqual([Number.NaN, Number.NaN, 120, 3, 1, 1]);
    expect(quantityIssues(lines, [unmeasured])).toHaveLength(2);
    expect(resolveQuantities(lines, [room]).map(line => line.quantity)).toEqual([250, Number.NaN, 120, 3, 1, 1]);
  });

  it("propagates quantities in either order, preserving overrides until reset", () => {
    const top = item("top", "Top coat", { recommendationSourceMainLineIds: ["p"] });
    const linked = resolveQuantities([top, paint, ceiling], [room]);
    expect(linked.map(l => l.quantity)).toEqual([250, 250, 250]);
    const changed = resolveQuantities(linked, [{ ...room, length: 20 }]);
    expect(changed.map(l => l.quantity)).toEqual([200, 200, 200]);
    const manual = { ...changed[1]!, quantityBasis: "manual" as const, quantityParentId: undefined, quantity: 175 };
    const held = resolveQuantities([changed[0]!, manual, changed[2]!], [room]);
    expect(held.map(l => l.quantity)).toEqual([175, 175, 250]);
    expect(resolveQuantities([held[0]!, paint, held[2]!], [room])[0]!.quantity).toBe(250);
  });

  it("uses the selected parent in the same room even with repeated names", () => {
    const other = { ...room, id: "second", width: 12 };
    const lines = resolveQuantities([ceiling, paint, item("c", "Gypsum ceiling", { roomId: other.id }),
      item("p", "False ceiling painting", { roomId: other.id, recommendationSourceMainLineIds: ["c"] })], [room, other]);
    expect(lines.map(l => l.quantity)).toEqual([250, 250, 300, 300]);
    const missing = resolveQuantities(lines.slice(1), [room, other]);
    expect(missing[0]!.quantity).toBeNaN();
    expect(quantityIssues(missing, [room, other])).toHaveLength(1);
    expect(resolveQuantities([ceiling, ...missing], [room, other])[1]!.quantity).toBe(250);
  });

  it("requires explicit counts and lengths and does not confuse units", () => {
    const lines = resolveQuantities([ceiling,
      item("lights", "Lights", { uomName: "pcs", recommendationSourceMainLineIds: ["c"] }),
      item("l", "Cove", { uomName: "ft", recommendationSourceMainLineIds: ["c"] }),
      item("panels", "Inspection panels", { uomName: "nos", quantity: 2, quantityBasis: "manual", recommendationSourceMainLineIds: ["c"] })],
    [room]);
    expect(lines.map(l => l.quantity)).toEqual([250, Number.NaN, Number.NaN, 2]);
    expect(quantityIssues(lines, [room])).toHaveLength(2);
    expect(resolveQuantities(lines, [room])).toBe(lines);
  });

  it("does not default paint from a count to one square foot", () => {
    const source = { ...ceiling, uomName: "nos", quantityBasis: "manual" as const };
    const result = resolveQuantities([source, paint], [{ id: "living" }]);
    expect(result[1]!.quantity).toBeNaN();
    expect(quantityIssues(result, [{ id: "living" }])).toHaveLength(1);
  });

  it("requires a parent choice when two eligible sources are present and rejects cycles", () => {
    const other = item("alt", "Alternate ceiling", { quantity: 45, quantityBasis: "manual" });
    const ambiguous = resolveQuantities([ceiling, other, { ...paint, recommendationSourceMainLineIds: ["c", "alt"] }], [room]);
    expect(ambiguous[2]!.quantity).toBeNaN();
    expect(resolveQuantities([ceiling, other, { ...ambiguous[2]!, quantityParentId: "alt" }], [room])[2]!.quantity).toBe(45);
    const cycle = resolveQuantities([{ ...ceiling, recommendationSourceMainLineIds: ["p"] }, paint], [room]);
    expect(cycle.every(l => Number.isNaN(l.quantity))).toBe(true);
    expect(resolveQuantities(cycle, [room])).toBe(cycle);
  });

  it("leaves legacy quantities alone, clears invalid automatic values and rejects impossible geometry", () => {
    const old = { ...ceiling, persistedId: "old", quantity: 41.4 };
    expect(resolveQuantities([old], [room])[0]).toBe(old);
    const measured = resolveQuantities([ceiling, paint], [room]);
    const cleared = resolveQuantities(measured, [{ ...room, width: null }]);
    expect(cleared.every(l => Number.isNaN(l.quantity))).toBe(true);
    expect(quantityIssues(measured, [{ ...room, height: 2 }])).toHaveLength(1);
  });

  it("keeps automatic mandatory measurements and children linked across resize, reload and clearing", () => {
    const mandatory = { ...ceiling, dimensionsMandatory: true, quantity: Number.NaN,
      dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: "sqft" } as const };
    const initial = resolveQuantities([paint, mandatory], [room]);
    expect(initial[1]).toMatchObject({ quantityBasis: "ceiling", quantity: 250 });
    expect(resolveQuantities(initial, [room])).toBe(initial);
    const saved = initial.map(line => ({ ...line, persistedId: line.key }));
    const resized = resolveQuantities(saved, [{ ...room, length: 20, height: 9 }]);
    expect(resized.map(line => line.quantity)).toEqual([200, 200]);
    expect(resized[1]?.dimensions).toEqual({ length: "20", width: "10", height: "9" });
    const cleared = resolveQuantities(resized, [{ ...room, height: null }]);
    expect(cleared.every(line => Number.isNaN(line.quantity))).toBe(true);
    expect(resolveQuantities(cleared, [{ ...room, height: null }])).toBe(cleared);
    expect(resolveQuantities(cleared, [room]).map(line => line.quantity)).toEqual([250, 250]);
    const manual = { ...resized[1]!, quantityBasis: "manual" as const };
    expect(resolveQuantities([manual, paint], [room]).map(line => line.quantity)).toEqual([200, 200]);
    const invalid = { ...manual, dimensions: { ...manual.dimensions!, height: "" } };
    expect(resolveQuantities([invalid, paint], [room])[1]?.quantity).toBeNaN();
  });

  it("keeps excluded saved rows serializable after a room field is cleared, including cascaded paint", () => {
    const mandatory = { ...ceiling, persistedId: "ceiling", quantityBasis: "ceiling" as const, dimensionsMandatory: true,
      dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: "sqft" } as const };
    const initial = resolveQuantities([mandatory, { ...paint, persistedId: "paint", quantityBasis: "parent", quantityParentId: "c" }], [room]);
    const saved = initial.map(line => ({ ...line, id: line.persistedId }));
    const cleared = resolveQuantities(initial, [{ ...room, height: null }], saved);
    expect(cleared.every(line => Number.isNaN(line.quantity))).toBe(true);
    const excluded = deselectConfiguredRecommendationSources(cleared, new Set([ceiling.key]));
    const restored = resolveQuantities(excluded, [{ ...room, length: 20 }], saved);
    expect(restored.map(line => [line.included, line.quantity])).toEqual([[false, 250], [false, 250]]);
    expect(restored[0]?.dimensions).toEqual(saved[0]?.dimensions);
    expect(resolveQuantities(restored, [room], saved)).toBe(restored);
    expect(resolveQuantities([{ ...restored[0]!, included: true }], [{ ...room, length: 20 }], saved)[0]?.quantity).toBe(200);
  });

  it("inherits the parent dimensions for a required finish, including after resize, reload and manual edits", () => {
    const measured = { dimensionsMandatory: true, dimensionRule: {
      formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: "sqft"
    } as const };
    const dimensions = { length: "20", width: "10", height: "9" };
    const parent = { ...ceiling, ...measured, quantityBasis: "manual" as const, dimensions, quantity: 200 };
    const finish = { ...paint, ...measured, quantity: Number.NaN };
    const initial = resolveQuantities([finish, parent], [room]);
    expect(initial[0]).toMatchObject({ dimensions, quantity: 200, quantityBasis: "parent", quantityParentId: "c" });
    const restored = { ...initial[0]!, persistedId: "saved" };
    const changed = { ...parent, dimensions: { ...dimensions, length: "18" }, quantity: 180 };
    const resized = resolveQuantities([restored, changed], [{ ...room, length: 30 }]);
    expect(resized[0]).toMatchObject({ dimensions: changed.dimensions, quantity: 180 });
    expect(resolveQuantities(resized, [room])).toBe(resized);
    const manual = { ...restored, quantityBasis: "manual" as const, quantityParentId: undefined };
    expect(resolveQuantities([manual, changed], [room])[0]).toBe(manual);
    const unmeasured = { ...ceiling, quantityBasis: "manual" as const, quantity: 200 };
    const pending = resolveQuantities([restored, unmeasured], [room]);
    expect(pending[0]?.quantity).toBeNaN();
    expect(pending[0]?.dimensions?.length).toBeFalsy();
    expect(resolveQuantities(pending, [room])).toBe(pending);
    expect(resolveQuantities([finish, ceiling], [room])[0]).toMatchObject({ quantityBasis: "parent", quantity: 250 });
  });

  it("can prefill a compatible mandatory line but leaves hand-entered dimensions alone", () => {
    const mandatory = { ...ceiling, dimensionsMandatory: true, quantity: Number.NaN,
      dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: "sqft" } as const };
    expect(resolveQuantities([mandatory], [room])[0]).toMatchObject({ quantity: 250, dimensions: { length: "25", width: "10", height: "10" } });
    const custom = { ...mandatory, dimensions: { length: "14", width: "10", height: "9" }, quantity: 140 };
    expect(resolveQuantities([custom], [room])[0]).toBe(custom);
  });
});
