import { reconnectRecommendationQuantity } from "./estimateQuantityResolver";
import { quantityUnitKind } from "../../../../shared/estimation/roomMeasurements";
import {
  buildConfiguredLines, configuredLineCanInclude, configuredLowQuantityPolicyUnavailable, configuredModeBaseRate,
  updateConfiguredLinePricing, configuredLineKey, createConfiguredLine,
  deselectConfiguredRecommendationSources, type ConfiguredEstimateRoom, type ConfiguredLineDraft
} from "./configuredEstimate";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { EstimateClassification } from "./leadsApi";
import { recommendationLines, type RecommendationReason, type RoomRecommendationView } from "./roomRecommendations";

interface Recovery {
  key: string;
  roomId: string;
  roomName: string;
  basketName: string | null;
  itemName: string;
  reason: string;
  sources: { id: string; name: string }[];
  choices: ConfiguredLineDraft[];
}

interface Requirement {
  key: string;
  name: string;
  basketName: string | null;
  reasons: RecommendationReason[];
}

export interface EstimatorRequiredSelection {
  recovery: readonly Recovery[];
  lines: readonly ConfiguredLineDraft[];
  addedBasketIds: ReadonlySet<string>;
  issues: readonly string[];
}

/** Apply only verified relationships. A later source read resolves newly added descendants. */
export function reconcileEstimatorRequiredSelection({ catalogue, rooms, lines, views, classifications, pricingModeEditable = false }: {
  catalogue: EstimationCatalogue;
  rooms: readonly ConfiguredEstimateRoom[];
  lines: readonly ConfiguredLineDraft[];
  views: ReadonlyMap<string, RoomRecommendationView>;
  classifications: ReadonlyMap<string, EstimateClassification>;
  pricingModeEditable?: boolean;
}): EstimatorRequiredSelection {
  let next = lines;
  const issues: string[] = [];
  const recovery: Recovery[] = [];
  const addedBasketIds = new Set<string>();
  for (const room of rooms) {
    const view = views.get(room.id);
    if (!view) continue;
    const report = (target: Requirement, reason: string, choices: ConfiguredLineDraft[] = []) => {
      const sources = new Map(target.reasons.filter(reason => reason.requirement === "must")
        .map(reason => [reason.sourceId, reason.sourceName]));
      recovery.push({ key: target.key, roomId: room.id, roomName: room.label, itemName: target.name,
        basketName: target.basketName, reason, choices, sources: Array.from(sources, ([id, name]) => ({ id, name })) });
    };
    if (view.stale || view.historicalSources.length) {
      recovery.push({ key: "stale", roomId: room.id, roomName: room.label,
        itemName: view.stale ? "Required items need refresh" : "Saved requirements",
        basketName: null, reason: "Refresh available items to verify the latest requirements.", choices: [],
        sources: [...view.historicalSources, ...(view.staleSources ?? [])].map(source => ({ id: source.mainLineId, name: source.name })) });
      issues.push(`${room.label}: required items need review. Refresh available items.`);
      continue;
    }
    for (const decision of view.decisions) {
      if (decision.requirement === "must" && (!decision.available || decision.unavailableChildCount > 0 || decision.kind === "sub_basket" && !decision.children.length)) {
        report(decision, decision.unavailableReason === "room_incompatible"
          ? "This requirement does not apply to the selected room. Review the source item."
          : decision.unavailableReason === "price_not_configured"
            ? "A valid price is required. Retry once pricing is available."
            : decision.unavailableChildCount > 0
              ? "Some required items are unavailable. Check their room eligibility and pricing."
              : "This item is unavailable for selection. Review the source or retry after setup is complete.");
        issues.push(`${room.label}: ${decision.name} is required and needs review. Refresh available items.`);
      }
    }
    for (const target of recommendationLines(view.decisions).filter(item => item.requirement === "must")) {
      const sourceIds = [...new Set(target.reasons.filter(reason => reason.requirement === "must" &&
        reason.sourceId !== target.target.mainLineId && next.some(line => line.included && line.roomId === room.id && line.mainLineId === reason.sourceId))
        .map(reason => reason.sourceId))].sort();
      if (!sourceIds.length) continue;
      const key = configuredLineKey(room.id, target.target.mainLineId);
      const existing = next.find(line => line.key === key);
      if (existing?.included) {
        // Independent selections stay independent, even when another line requires them.
        if (!existing.recommendationSourceMainLineIds?.length) continue;
        const origins = [...new Set([...existing.recommendationSourceMainLineIds, ...sourceIds])].sort();
        if (origins.join("\0") !== [...existing.recommendationSourceMainLineIds].sort().join("\0")) {
          const unit = quantityUnitKind(existing.uomName);
          // A newly added compatible source makes the inferred parent ambiguous.
          const needsChoice = existing.quantityBasis === "parent" && unit && next.some(candidate =>
            candidate.included && candidate.roomId === room.id && origins.includes(candidate.mainLineId) &&
            !existing.recommendationSourceMainLineIds?.includes(candidate.mainLineId) && quantityUnitKind(candidate.uomName) === unit);
          next = next.map(line => line.key === key ? {
            ...line, recommendationSourceMainLineIds: origins,
            ...(needsChoice ? { quantityParentId: undefined } : {})
          } : line);
        }
        continue;
      }
      const fresh = createConfiguredLine(catalogue, room, target.target);
      if (!fresh || existing && (existing.mainBasketId !== fresh.mainBasketId || existing.subBasketId !== fresh.subBasketId || existing.itemType !== fresh.itemType)) {
        report(target, "Item grouping or availability changed. Refresh before adding this item.");
        issues.push(`${room.label}: ${target.name} is required and its Configuration needs review.`);
        continue;
      }
      const refreshed = buildConfiguredLines(catalogue, [room], new Set([target.target.basketId]), [existing ?? fresh])[0];
      if (!refreshed || !configuredLineCanInclude(refreshed)) {
        const choices: ConfiguredLineDraft[] = [];
        if (refreshed && !refreshed.sourceMissing && !refreshed.roomMismatch && !refreshed.uomNeedsQuantityReview) {
          const classification = refreshed.classification ?? classifications.get(target.target.basketId) ?? "standard";
          const methods: Pick<ConfiguredLineDraft, "pricingMode" | "classification">[] = [
            { pricingMode: refreshed.pricingMode, classification }
          ];
          // Excluded rows have no PMC switch. Offer the same explicit switch off
          // as the builder, without changing the saved selection during refresh.
          if (pricingModeEditable && classification === "special" && refreshed.pricingMode === "pmc") {
            methods.push({ pricingMode: "sub_vendor", classification: "standard" });
          }
          for (const modeTier of refreshed.applicableTiers ?? ["signature" as const]) {
            // Refresh with the chosen tier so an unavailable saved tier cannot
            // erase a valid legacy Signature projection or leave an old price.
            const option = buildConfiguredLines(catalogue, [room], new Set([target.target.basketId]),
              [{ ...refreshed, modeTier, classification }])[0];
            if (!option) continue;
            for (const method of methods) {
              const updated = updateConfiguredLinePricing(option, {
                ...method, included: true, modeTier, tierPending: false, rateSource: "configuration",
                recommendationSourceMainLineIds: sourceIds
              }, classification);
              if (!updated.included || updated.modeTier !== modeTier || !configuredLineCanInclude(updated)) continue;
              if (method.pricingMode !== refreshed.pricingMode &&
                ((configuredModeBaseRate(updated, "sub_vendor") ?? 0) <= 0 || configuredLowQuantityPolicyUnavailable(updated))) continue;
              choices.push(reconnectRecommendationQuantity(updated, next));
            }
          }
        }
        report(target, choices.length ? "Choose an available tier and pricing method for this item."
          : "The selected tier or pricing method is unavailable. Review the source or retry after pricing is available.", choices);
        issues.push(`${room.label}: ${target.name} is required. Configure its selected tier and pricing method.`);
        continue;
      }
      const selected = reconnectRecommendationQuantity({ ...refreshed, included: true, recommendationSourceMainLineIds: sourceIds,
        classification: refreshed.classification ?? classifications.get(target.target.basketId) ?? "standard" }, next);
      next = existing ? next.map(line => line.key === key ? selected : line) : [...next, selected];
      addedBasketIds.add(target.target.basketId);
    }
  }
  return { lines: next, addedBasketIds, issues, recovery };
}

/** Removing the last independent root may remove a cycle; surviving roots still enforce their edges. */
export function estimatorRequiredRemovalSources(lines: readonly ConfiguredLineDraft[], views: ReadonlyMap<string, RoomRecommendationView>,
  removedKeys: ReadonlySet<string>): string[] {
  const remaining = deselectConfiguredRecommendationSources(lines, removedKeys);
  const survivingKeys = new Set(remaining.filter(line => line.included).map(line => line.key));
  const sources = new Set<string>();
  for (const [roomId, view] of views) {
    if (view.stale) continue;
    for (const target of recommendationLines(view.decisions)) {
      if (target.requirement !== "must" || !removedKeys.has(configuredLineKey(roomId, target.target.mainLineId))) continue;
      for (const reason of target.reasons) if (reason.requirement === "must" &&
        reason.sourceId !== target.target.mainLineId && survivingKeys.has(configuredLineKey(roomId, reason.sourceId))) sources.add(reason.sourceName);
    }
  }
  return [...sources];
}

export function estimatorRequiredBy(lines: readonly ConfiguredLineDraft[], views: ReadonlyMap<string, RoomRecommendationView>): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, readonly string[]>();
  for (const line of lines) if (line.included) {
    const names = estimatorRequiredRemovalSources(lines, views, new Set([line.key]));
    if (names.length) result.set(line.key, names);
  }
  return result;
}
