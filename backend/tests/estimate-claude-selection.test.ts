import { describe, expect, it } from "vitest";
import type { ClaudeDraftOutput, ClaudeDraftSelection } from "../src/contracts/estimate-claude.js";
import type { EstimateDraftEligibility } from "../src/contracts/estimate-draft-eligibility.js";
import { validateClaudeSelections as validate } from "../src/services/estimate-claude-selection.js";

const room = { id: "first", label: "Guest room", length: 25, width: 10, height: 10,
  openings: [{ id: "doors", kind: "door", width: 3, height: 7, count: 2 },
    { id: "windows", kind: "window", width: 4, height: 4, count: 2 }] };
const estimate = { rooms: [room, { ...room, id: "second" }], lineItems: [] };
const choice = { modeTier: "signature", pricingMode: "sub_vendor" } as const;
const eligibility: EstimateDraftEligibility = {
  candidates: [{ mainLineId: "paint", name: "Painting", basketId: "finishes", subBasketId: null, revisionId: "active",
    roomIds: ["first", "second"], choices: [choice, { modeTier: "premium", pricingMode: "pmc" }],
    unit: "sq ft", decimalScale: 2, dimensionsMandatory: false }],
  eligibleCount: 1, manualAvailable: 1, manualUnavailable: 0, excluded: [], fingerprint: "synthetic"
};
const output: ClaudeDraftOutput = { suggestions: [{ roomId: "first", mainLineId: "paint", unit: "sq ft",
  ...choice, basis: "walls", quantity: 626, rationale: "Wall finish" }], unknowns: [] };
const selection: ClaudeDraftSelection = { index: 0, ...choice, basis: "walls", quantity: 626 };
const invalid = expect.objectContaining({ status: 422, code: "CLAUDE_SELECTION_INVALID" });

describe("reviewed Claude selections", () => {
  it("reconciles measured openings, ceilings, and changes of allowed tier and price mode without mutating the draft", () => {
    const before = structuredClone({ estimate, eligibility, output });
    expect(validate(estimate, eligibility, output, [selection])).toEqual([{ ...output.suggestions[0], ...selection }]);
    expect(validate(estimate, eligibility, output, [{ ...selection, modeTier: "premium", pricingMode: "pmc", basis: "ceiling", quantity: 250 }]))
      .toMatchObject([{ roomId: "first", modeTier: "premium", quantity: 250, basis: "ceiling" }]);
    expect({ estimate, eligibility, output }).toEqual(before);
  });

  it("requires explicit positive whole counts for units that do not have a measurement basis", () => {
    const items = structuredClone(eligibility), results = structuredClone(output);
    Object.assign(items.candidates[0]!, { unit: "Nos", decimalScale: 0 });
    Object.assign(results.suggestions[0]!, { unit: "Nos", basis: "manual", quantity: null });
    expect(() => validate(estimate, items, results, [selection])).toThrow(invalid);
    for (const quantity of [0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1])
      expect(() => validate(estimate, items, results, [{ ...selection, quantity, basis: "manual" }])).toThrow(invalid);
    expect(validate(estimate, items, results, [{ ...selection, basis: "manual", quantity: 4 }])).toMatchObject([{ quantity: 4 }]);
  });

  it("requires exact current geometry, a valid room and a measured shape for mandatory dimensions", () => {
    const items = structuredClone(eligibility);
    items.candidates[0]!.dimensionsMandatory = true;
    const measured: ClaudeDraftSelection = { ...selection, basis: "ceiling", quantity: 250 };
    expect(validate(estimate, items, output, [measured])).toMatchObject([{ quantity: 250 }]);
    for (const edit of [selection, { ...selection, basis: "manual" as const }]) {
      expect(() => validate(estimate, items, output, [edit])).toThrow(invalid);
    }
    for (const rooms of [[], [room, room], [{ ...room, height: undefined }], [{ id: room.id, sqft: 250 }],
      [{ ...room, width: 8 }], [{ ...room, openings: [room.openings[0], room.openings[0]] }]]) {
      expect(() => validate({ rooms }, items, output, [measured])).toThrow(invalid);
    }
  });

  it("rejects duplicates, stale item or room identity, incompatible units and invalid selection edits", () => {
    expect(() => validate(estimate, eligibility, output, [])).toThrow(invalid);
    expect(() => validate(estimate, eligibility, output, [selection, selection])).toThrow(invalid);
    const repeated = { ...output, suggestions: [...output.suggestions, ...output.suggestions] };
    expect(() => validate(estimate, eligibility, repeated, [selection, { ...selection, index: 1 }])).toThrow(invalid);
    for (const change of [{ mainLineId: "removed" }, { unit: "Rft" }, { roomId: "other" }]) {
      const result = { ...output, suggestions: [{ ...output.suggestions[0]!, ...change }] };
      expect(() => validate(estimate, eligibility, result, [selection])).toThrow(invalid);
    }
    for (const change of [{ index: 1 }, { index: -1 }, { index: 0.5 }, { quantity: 700 }, { basis: "manual", quantity: 0.123 },
      { modeTier: "premium" }, { pricingMode: "in_house" }, { basis: "perimeter", quantity: 70 }]) {
      expect(() => validate(estimate, eligibility, output, [{ ...selection, ...change } as ClaudeDraftSelection])).toThrow(invalid);
    }
    const filtered = structuredClone(eligibility);
    filtered.candidates[0]!.roomIds = ["second"];
    expect(() => validate(estimate, filtered, output, [selection])).toThrow(invalid);
  });

  it.each([true, false])("never overwrites saved custom or manual items (included=%s), even with duplicate room names", included => {
    const line = { roomId: "first", mainLineId: "paint", included, customizationType: "custom", quantityBasis: "manual" };
    expect(() => validate({ ...estimate, lineItems: [line] }, eligibility, output, [selection])).toThrow(invalid);
    expect(validate({ ...estimate, lineItems: [{ ...line, roomId: "second" }] }, eligibility, output, [selection])).toHaveLength(1);
  });
});
