import { describe, expect, it } from "vitest";
import { reviewClaudeSelection } from "./claudeSelection";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import type { ClaudeDraftOutput, ClaudeDraftSelection } from "../../../../backend/src/contracts/estimate-claude";
import type { EstimationRecommendationRule } from "./estimationCatalogueApi";

const room = { id: "lounge", label: "Lounge", typeId: "living", length: 25, width: 10, height: 10,
  openings: [{ kind: "door" as const, id: "d", width: 3, height: 7, count: 2 }, { kind: "window" as const, id: "w", width: 4, height: 4, count: 2 }] };
const mode = { modeTier: "signature", pricingMode: "sub_vendor" } as const;
const output: ClaudeDraftOutput = { suggestions: [{ roomId: room.id, mainLineId: "paint", unit: "sq ft", quantity: 626,
  ...mode, basis: "walls", rationale: "Paint the net wall area" }], unknowns: [] };
const pick: ClaudeDraftSelection = { index: 0, quantity: 626, basis: "walls", ...mode };
const rates = { sub_vendor: 1000, pmc: null, in_house: null };
const rule = (id: string, requirement: "must" | "can"): EstimationRecommendationRule => ({
  id, requirement, reason: "Surface preparation", targetKind: "main_line", targetMainLineId: id, targetBasketId: "work",
  targetSubBasketId: "wall", available: true, targetRevisionId: id + "-revision", targetRevisionVersion: 1, targetItemVersion: 1,
  completionRequired: false
});
function context(): Parameters<typeof reviewClaudeSelection>[0] {
  const candidates = ["paint", "primer", "finish"].map(id => ({ name: id, mainLineId: id, basketId: "work",
    subBasketId: "wall", revisionId: id + "-revision", unit: "sq ft", decimalScale: 2,
    roomIds: [room.id], choices: [mode], dimensionsMandatory: false }));
  const mainLines = candidates.map(item => ({ ...item, id: item.mainLineId, displayOrder: 1,
    itemVersion: 1, revisionVersion: 1, modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates),
    uom: { id: "sqft", name: "sq ft", code: "SQFT", decimalScale: 2 } }));
  return { catalogue: { ineligibleLineCount: 0, items: [{ id: "work", name: "Work", displayOrder: 1,
    subBaskets: [{ id: "wall", basketId: "work", name: "Walls", displayOrder: 1, mainLines }] }] },
    rooms: [room], lines: [], classifications: new Map(), legacyPaise: 0, pricingModeEditable: true,
    eligibility: { candidates, manualAvailable: 3, manualUnavailable: 0, excluded: [], eligibleCount: 3, fingerprint: "test" },
    rules: { sources: candidates.map(item => ({ mainLineId: item.mainLineId, available: true, revisionId: item.revisionId,
      itemVersion: 1, revisionVersion: 1, rules: [], guidance: [] })) } };
}
describe("Claude selection through the estimate pricing and rule engines", () => {
  it("uses net measurements and catalogue tax, and preserves existing lines", () => {
    const ctx = context();
    const { preview, added } = reviewClaudeSelection(ctx, output, [pick]);
    expect(preview.issues).toEqual([]);
    expect(preview.items[0]).toMatchObject({ ratePaise: 1180, amountPaise: 738680, quantity: 626 });
    expect(preview.totalPaise).toBe(738700);
    expect(added[0]).toMatchObject({ quantityBasis: "walls", rateSource: "configuration", tierPending: false });
    expect(reviewClaudeSelection({ ...ctx, lines: added }, output, [pick]).added).toEqual([]);
    expect(reviewClaudeSelection(ctx, output, [{ ...pick, quantity: 700 }]).added).toEqual([]);
    expect(reviewClaudeSelection(ctx, output, [{ ...pick, basis: "manual", quantity: 500 }]).added[0]?.quantity).toBe(500);
  });
  it("distinguishes mandatory and probable work, including circular rules", () => {
    const ctx = context();
    ctx.rules!.sources[0]!.rules.push(rule("primer", "must"), rule("finish", "can"));
    const { preview, added } = reviewClaudeSelection(ctx, output, [pick]);
    expect(preview.required).toContain("Lounge · primer");
    expect(preview.probable).toContain("Lounge · finish");
    expect(added.map(line => line.mainLineId)).toEqual(["paint"]);
    ctx.rules!.sources[1]!.rules.push(rule("paint", "must"));
    expect(reviewClaudeSelection(ctx, output, [pick]).preview.issues.join(" ")).toMatch(/circular/i);
  });
  it("does not expose a partial payable while another temporary line is awaiting approval", () => {
    const ctx = context();
    const existing = reviewClaudeSelection(ctx, output, [pick]).added[0]!;
    const pending = { ...existing, itemType: "temporary" as const, temporaryPricePending: true };
    const result = reviewClaudeSelection({ ...ctx, lines: [pending] }, { suggestions: [], unknowns: [] }, []);
    expect(result.preview.totalPaise).toBeNull();
  });
});
