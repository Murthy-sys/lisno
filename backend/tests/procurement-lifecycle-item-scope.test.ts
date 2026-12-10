import { describe, expect, it } from "vitest";
import { itemMatchesScope, lifecycleItemScopes } from "../src/services/procurement-lifecycle/item-scope.js";
import type { ApprovedProcurementSnapshot } from "../src/services/procurement.service.js";

const snapshot = { estimateId: "estimate-a", estimateVersion: 3, estimateReviewRoundId: "round-a",
  allLineItems: [
    { key: "room-a:line", included: true, mainLineId: "paint", mainLineName: "Emulsion", mainBasketId: "painting", roomId: "a", roomName: "Room A" },
    { key: "room-b:line", included: true, mainLineId: "paint", mainLineName: "Emulsion", mainBasketId: "painting", roomId: "b", roomName: "Room B" },
    { key: "excluded", included: false }
  ] } as ApprovedProcurementSnapshot;
describe("approved Main Line occurrence identity", () => {
  it("does not accept the same source key without proven current issued lineage", () => {
    const scope = lifecycleItemScopes("project-a", snapshot)[0]!;
    expect(itemMatchesScope({ sourceLineItemKey: scope.sourceLineItemKey }, scope)).toBe(false);
    expect(itemMatchesScope({ sourceLineItemKey: scope.sourceLineItemKey, scopeId: "older-source" }, scope)).toBe(false);
    expect(itemMatchesScope({ sourceLineItemKey: scope.sourceLineItemKey, scopeId: scope.id }, scope)).toBe(true);
  });
  it("distinguishes identical Main Lines in different rooms and excludes unapproved scope", () => {
    const scopes = lifecycleItemScopes("project-a", snapshot);
    expect(scopes).toHaveLength(2); expect(scopes[0]!.id).not.toBe(scopes[1]!.id);
    expect(scopes.map(scope => scope.roomName)).toEqual(["Room A", "Room B"]);
  });
  it("keeps identity stable across label changes but never carries it across project/source revisions", () => {
    const original = lifecycleItemScopes("project-a", snapshot)[0]!.id;
    const renamed = { ...snapshot, allLineItems: snapshot.allLineItems.map(line => ({ ...line, mainLineName: "Renamed" })) };
    expect(lifecycleItemScopes("project-a", renamed)[0]!.id).toBe(original);
    expect(lifecycleItemScopes("project-b", snapshot)[0]!.id).not.toBe(original);
    expect(lifecycleItemScopes("project-a", { ...snapshot, estimateVersion: 4 })[0]!.id).not.toBe(original);
    expect(lifecycleItemScopes("project-a", { ...snapshot, estimateReviewRoundId: "round-b" })[0]!.id).not.toBe(original);
  });
});
