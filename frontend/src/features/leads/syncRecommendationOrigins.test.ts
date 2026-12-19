import { describe, expect, it } from "vitest";
import { createConfiguredLine, type ConfiguredLineDraft } from "./configuredEstimate";
import { resolveQuantities } from "./estimateQuantityResolver";
import type { EstimationCatalogue, EstimationRecommendationRule } from "./estimationCatalogueApi";
import { reconcileEstimatorRequiredSelection } from "./estimatorRecommendationSelection";
import { buildRoomRecommendations, type RoomRecommendationView } from "./roomRecommendations";
import { syncRecommendationOrigins } from "./syncRecommendationOrigins";

const room = { id: "kitchen", label: "Kitchen", typeId: "kitchen" };
const catalogue: EstimationCatalogue = { ineligibleLineCount: 0, items: [{
  id: "finish", name: "Finish", displayOrder: 1, subBaskets: [{
    id: "ceiling", basketId: "finish", name: "Ceiling", displayOrder: 1,
    mainLines: ["a", "b", "paint"].map(id => ({
      id, mainLineId: id, name: id, revisionId: "rev-" + id, revisionVersion: 1, itemVersion: 1,
      basketId: "finish", subBasketId: "ceiling", displayOrder: 1,
      uom: { id: "sqft", code: "SQFT", name: "sq ft", decimalScale: 2 },
      modeBaseRatesPaise: { pmc: null, sub_vendor: 1000, in_house: null }
    }))
  }]
}] };
const line = (mainLineId: string, quantity: number): ConfiguredLineDraft => ({
  ...createConfiguredLine(catalogue, room, { mainLineId, basketId: "finish", subBasketId: "ceiling" })!,
  included: true, quantityBasis: "manual", quantity
});
const paint: ConfiguredLineDraft = {
  ...line("paint", 250), quantityBasis: "parent", quantityParentId: "a", recommendationSourceMainLineIds: ["a"]
};
const lines = [line("a", 250), line("b", 190), paint];
const required: EstimationRecommendationRule = {
  id: "required", requirement: "must", reason: "Ceiling finish", targetKind: "main_line",
  targetBasketId: "finish", targetSubBasketId: "ceiling", targetMainLineId: "paint",
  targetRevisionId: "rev-paint", targetRevisionVersion: 1, targetItemVersion: 1, available: true, completionRequired: false
};
const optional: EstimationRecommendationRule = { ...required, id: "optional", requirement: "can" };
const obsolete = { ...optional, available: false, targetBasketId: "old", targetSubBasketId: "old-paint",
  targetRevisionId: null, targetRevisionVersion: null, targetItemVersion: null };
const views = (includeProbable: boolean, rule = optional) => new Map([[room.id, buildRoomRecommendations({
  catalogue, lines, roomId: room.id, includeProbable,
  recommendations: { sources: lines.map(({ mainLineId, revisionId }) => ({
    mainLineId, revisionId, revisionVersion: 1, itemVersion: 1, available: true, guidance: [],
    rules: mainLineId === "a" ? [required] : mainLineId === "b" ? [rule] : []
  })) }
})]]);
const combined = views(true, obsolete);
const requiredOnly = views(false, obsolete);

describe("synchronising selected recommendation sources", () => {
  it("keeps a verified required quantity when an obsolete optional basket masks the same target", () => {
    expect(combined.get(room.id)).toMatchObject({ stale: false, decisions: [{ available: false }] });
    expect(requiredOnly.get(room.id)).toMatchObject({ stale: false, decisions: [{ available: true }] });
    const synced = syncRecommendationOrigins(lines, combined, requiredOnly);
    const selection = reconcileEstimatorRequiredSelection({
      catalogue, rooms: [room], lines: synced, views: requiredOnly, classifications: new Map()
    });
    const resolved = resolveQuantities([...selection.lines], [room]);
    expect(resolved[2]).toMatchObject({ quantity: 250, quantityParentId: "a", recommendationSourceMainLineIds: ["a"] });
    expect(synced).toBe(lines);
  });

  it("counts each compatible source once and preserves a subsequent explicit choice", () => {
    const current = views(true);
    const synced = syncRecommendationOrigins(lines, current, requiredOnly);
    expect(synced[2]).toMatchObject({ quantityParentId: undefined, recommendationSourceMainLineIds: ["a", "b"] });
    const chosen = synced.map(item => item.mainLineId === "paint" ? { ...item, quantityParentId: "b" } : item);
    expect(syncRecommendationOrigins(chosen, current, requiredOnly)).toBe(chosen);
  });

  it("leaves a manual independent selection alone", () => {
    const independent = [lines[0]!, lines[1]!, line("paint", 175)];
    expect(syncRecommendationOrigins(independent, combined, requiredOnly)).toBe(independent);
  });

  it("does not change a link from incomplete, stale or historical room data", () => {
    const prior = [lines[0]!, lines[1]!,
      { ...paint, quantity: 190, quantityParentId: "b", recommendationSourceMainLineIds: ["b"] }];
    const stale = (view: RoomRecommendationView) => new Map([[room.id, { ...view, stale: true }]]);
    expect(syncRecommendationOrigins(prior, stale(combined.get(room.id)!), requiredOnly)).toBe(prior);
    expect(syncRecommendationOrigins(prior, combined, stale(requiredOnly.get(room.id)!))).toBe(prior);
    expect(syncRecommendationOrigins(prior, combined, new Map())).toBe(prior);
    const historical = { ...requiredOnly.get(room.id)!, historicalSources: [{ mainLineId: "a", name: "A" }] };
    expect(syncRecommendationOrigins(prior, combined, new Map([[room.id, historical]]))).toBe(prior);
  });

  it("does not restore an unavailable link using another room's requirement", () => {
    const requiredElsewhere = new Map([[room.id, combined.get(room.id)!], ["bedroom", requiredOnly.get(room.id)!]]);
    const synced = syncRecommendationOrigins(lines, combined, requiredElsewhere);
    expect(synced[2]).toMatchObject({ quantityParentId: undefined, recommendationSourceMainLineIds: [] });
    expect(resolveQuantities([...synced], [room])[2]?.quantity).toBeNaN();
  });
});
