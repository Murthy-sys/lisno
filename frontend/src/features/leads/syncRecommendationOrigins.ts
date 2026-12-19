import { quantityUnitKind } from "../../../../shared/estimation/roomMeasurements";
import { configuredLineKey, type ConfiguredLineDraft } from "./configuredEstimate";
import { recommendationLines, type RoomRecommendationView } from "./roomRecommendations";

/** Keep selected recommendations attached to their current same-room sources.
 * Independent selections must never become dependents just because a rule matches. */
export function syncRecommendationOrigins(
  lines: readonly ConfiguredLineDraft[],
  views: ReadonlyMap<string, RoomRecommendationView>,
  requiredViews?: ReadonlyMap<string, RoomRecommendationView>
): readonly ConfiguredLineDraft[] {
  const selected = new Map(lines.filter(line => line.included).map(line => [line.key, line]));
  const sources = new Map<string, Set<string>>();
  const verifiedRooms = new Set<string>();
  for (const [roomId, view] of views) {
    if (view.stale || view.historicalSources.length) continue;
    const required = requiredViews?.get(roomId);
    if (requiredViews && (!required || required.stale || required.historicalSources.length)) continue;
    verifiedRooms.add(roomId);
    // An obsolete optional basket can obscure a current requirement for the same
    // item. Recover only the independently verified decision, never the old reasons.
    const masked = new Set(view.decisions.filter(item => !item.available && item.requirement === "must").map(item => item.key));
    const recovered = required?.decisions.filter(item => item.available && item.requirement === "must" && masked.has(item.key)) ?? [];
    for (const { target, reasons } of recommendationLines([...view.decisions, ...recovered])) {
      const key = configuredLineKey(roomId, target.mainLineId);
      const item = selected.get(key);
      if (!item || item.mainBasketId !== target.basketId || item.subBasketId !== target.subBasketId) continue;
      const ids = new Set<string>();
      for (const { sourceId } of reasons) {
        if (sourceId !== target.mainLineId && selected.has(configuredLineKey(roomId, sourceId))) ids.add(sourceId);
      }
      sources.set(key, ids);
    }
  }

  let changed = false;
  const updated = lines.map(line => {
    const previous = line.recommendationSourceMainLineIds ?? [];
    const linked = line.quantityBasis === "parent";
    if (!line.included || (!previous.length && !linked)) return line;
    // Never interpret a failed, partial or outdated read as a removed relationship.
    if (!verifiedRooms.has(line.roomId)) return line;
    const ids = sources.get(line.key);
    const origins = ids ? [...ids].sort() : [];
    const unit = quantityUnitKind(line.uomName);
    const compatible = linked && unit ? origins.filter(id =>
      quantityUnitKind(selected.get(configuredLineKey(line.roomId, id))!.uomName) === unit) : [];
    const needsChoice = linked && line.quantityParentId !== undefined &&
      (!compatible.includes(line.quantityParentId) || compatible.some(id => !previous.includes(id)));
    if (!needsChoice && previous.length === origins.length && previous.every(id => ids?.has(id))) return line;
    changed = true;
    // The normal resolver clears the dependent price until Sales chooses a valid
    // source. Explicit manual quantities and independent room bases stay intact.
    return { ...line, recommendationSourceMainLineIds: origins, ...(needsChoice ? { quantityParentId: undefined } : {}) };
  });
  return changed ? updated : lines;
}
