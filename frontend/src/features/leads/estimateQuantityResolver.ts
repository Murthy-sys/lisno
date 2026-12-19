import {
  automaticQuantity, linkedItemDimensions, quantityUnitKind, roomGeometry,
  type QuantityBasis, type RoomMeasurements
} from "../../../../shared/estimation/roomMeasurements";
import { calculateDimensionQuantity } from "../../../../shared/estimation/estimateDimensions";
import { configuredDimensionsIssue, configuredLineKey, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";

type Room = RoomMeasurements & { id: string; label?: string };

// Whole-room lighting can be sold by area. Fixture and point counts have
// no relationship to the room dimensions.
export function isRoomAreaLighting(line: Pick<ConfiguredLineDraft, "mainLineName" | "uomName">) {
  const name = line.mainLineName.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  return quantityUnitKind(line.uomName) === "area" &&
    /^(?:(?:general|room|full room) )?(?:lights?|lighting) (?:supply and installation|installation|supply fixing)$/.test(name);
}

// Only suggest whole-room surfaces. An accent wall, partial cove, or a
// cabinet sold by area must never inherit a whole room's measurements.
export function suggestedSurface(line: Pick<ConfiguredLineDraft, "mainLineName" | "uomName">): QuantityBasis | undefined {
  const name = line.mainLineName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (quantityUnitKind(line.uomName) === "length") {
    return /\b(?:full|entire) (?:room )?perimeter\b/.test(name)
      && !/\b(partial|section|portion|half|patch|repair)\b/.test(name) ? "perimeter" : undefined;
  }
  if (quantityUnitKind(line.uomName) !== "area" || /\b(partial|feature|accent|panel|design|patch|repair|single|one|strip|border|partition)\b/.test(name)) return;
  if (/\bceiling\b/.test(name) && /\bwalls?\b/.test(name)) return;
  // Match known finishes at the end only. "False ceiling lights" and
  // descriptions of limited coverage must not become whole-room work.
  const painted = name.replace(/ (?:in|with|using) (?:(?:royale?|acrylic|premium|interior|plastic|matt|matte|luxury) )*(?:emulsion|distemper|paint|primer)$/, "");
  if (/^(?:(?:pop|gypsum|plain|false|plaster of paris|board|full|flat|standard) )*ceiling(?: painting| paint| primer| in gypsum| in pop)?$/.test(painted)) return "ceiling";
  if (/^(?:fresh |full |interior |internal )*(?:walls? (?:paint|painting|repainting|primer|putty)|painting (?:of )?(?:all )?walls|fresh painting|repainting)$/.test(painted)) return "walls";
  const floor = name.replace(/ (?:in|with) (?:wood|laminate|marble|vinyl|granite|(?:vitrified |ceramic )?tiles)$/, "");
  if (/^(?:(?:wooden|wood|laminate|laminated|marble|vinyl|tile|tiled|vitrified|granite|full) )*flooring$/.test(floor) ||
      /^floor (tiles|tiling)$/.test(floor)) return "floor";
}

export function canLinkDimensions(line: ConfiguredLineDraft) {
  return line.dimensionsMandatory && line.dimensionRule?.inputUnit === "ft" &&
    line.dimensionRule.quantityUnit === "sq_ft" && !line.dimensionsNeedReview &&
    !line.sourceMissing && !line.uomNeedsQuantityReview && !line.roomMismatch;
}

export function roomDimensionBasis(line: ConfiguredLineDraft): "ceiling" | "floor" | undefined {
  if (!canLinkDimensions(line)) return;
  const basis = line.quantityBasis === "ceiling" || line.quantityBasis === "floor" ? line.quantityBasis : suggestedSurface(line);
  return basis === "ceiling" || basis === "floor" ? basis : undefined;
}

function linkedDimensions(line: ConfiguredLineDraft, room?: Room, parent?: ConfiguredLineDraft): ConfiguredLineDraft {
  if (!canLinkDimensions(line) || !line.quantityBasis || line.quantityBasis === "manual") return line;
  const basis = line.quantityBasis;
  const linked = room && linkedItemDimensions(basis, room, parent);
  // Keep partial room input visible, but never invent a rectangle for a partial parent area.
  const dimensions = linked ?? (basis === "parent" ? { length: "", width: "", height: "" } :
    { length: String(room?.length ?? ""), width: String(room?.width ?? ""), height: String(room?.height ?? "") });
  const quantity = calculateDimensionQuantity(line.dimensionRule, dimensions)?.quantity ?? Number.NaN;
  if (Object.is(line.quantity, quantity) && line.dimensions?.length === dimensions.length &&
      line.dimensions.width === dimensions.width && line.dimensions.height === dimensions.height) return line;
  const updated = updateConfiguredLinePricing(line, { dimensions });
  return { ...updated, quantity };
}

// New rows and an explicit Sales reset share the same source selection.
export function suggestedQuantityChange(line: ConfiguredLineDraft, selected: ReadonlyMap<string, ConfiguredLineDraft>): Partial<ConfiguredLineDraft> {
  const unit = quantityUnitKind(line.uomName);
  const origins = line.recommendationSourceMainLineIds ?? [];
  const compatible = unit && origins.filter(id => {
    const source = selected.get(configuredLineKey(line.roomId, id));
    return source && quantityUnitKind(source.uomName) === unit;
  });
  if (compatible?.length) {
    return { quantityBasis: "parent", quantityParentId: compatible.length === 1 ? compatible[0] : undefined };
  }
  const surface = !line.dimensionsMandatory && isRoomAreaLighting(line) ? "floor" : suggestedSurface(line);
  return surface ? { quantityBasis: surface, quantityParentId: undefined }
    : { quantityBasis: "manual", quantityParentId: undefined, quantity: Number.NaN };
}

// Only reselecting an excluded recommendation changes an existing automatic source.
// A line that is already included independently must retain its chosen basis.
export function reconnectRecommendationQuantity(line: ConfiguredLineDraft, lines: readonly ConfiguredLineDraft[]): ConfiguredLineDraft {
  if (line.dimensionsMandatory && (!canLinkDimensions(line) || line.quantityBasis === "manual") || !line.quantityBasis ||
      line.quantityBasis === "manual" && Number.isFinite(line.quantity)) return line;
  const selected = new Map(lines.filter(item => item.included && item.roomId === line.roomId).map(item => [item.key, item]));
  const change = suggestedQuantityChange(line, selected);
  if (change.quantityBasis !== "parent" && line.quantityBasis !== "parent") return line;
  return updateConfiguredLinePricing(line, change);
}

function defaultLink(line: ConfiguredLineDraft, selected: Map<string, ConfiguredLineDraft>): ConfiguredLineDraft {
  if (line.dimensionsMandatory) {
    if (!canLinkDimensions(line) || line.quantityBasis === "manual" || line.quantityBasis === "parent" ||
        !line.quantityBasis && (line.persistedId || line.dimensions)) return line;
    const suggested = suggestedQuantityChange(line, selected);
    if (suggested.quantityBasis === "parent") return { ...line, ...suggested };
    const surface = roomDimensionBasis(line);
    return surface && !line.quantityBasis ? { ...line, quantityBasis: surface } : line;
  }
  if (line.quantityBasis || line.persistedId || line.sourceMissing || line.uomNeedsQuantityReview || line.roomMismatch) return line;
  const origins = line.recommendationSourceMainLineIds ?? [];
  // Only a new, untouched catalogue row uses 1 as its placeholder.
  if (!origins.length && line.quantity !== 1 && line.quantity > 0 && Number.isFinite(line.quantity)) return line;
  const change = suggestedQuantityChange(line, selected);
  if (change.quantityBasis !== "manual") return { ...line, ...change };
  return origins.length || line.quantity === 1 ? updateConfiguredLinePricing(line, change) : line;
}

type SavedMeasurement = Pick<ConfiguredLineDraft, "quantity" | "dimensions" | "roomId" | "mainLineId" | "uomId"> & { id?: string };

// Excluded persisted rows are still sent with the draft. A cleared room field must
// invalidate included rows, but must not leave hidden rows with an unsavable NaN.
function restoreExcludedMeasurements(lines: ConfiguredLineDraft[], saved: readonly SavedMeasurement[]) {
  const needsRestore = (line: ConfiguredLineDraft) => !line.included && line.persistedId && !Number.isFinite(line.quantity);
  if (!saved.length || !lines.some(needsRestore)) return lines;
  const byId = new Map(saved.map(item => [item.id, item]));
  let changed = false;
  const restored = lines.map(line => {
    if (!needsRestore(line)) return line;
    const prior = byId.get(line.persistedId);
    if (!prior || prior.roomId !== line.roomId || prior.mainLineId !== line.mainLineId ||
        prior.uomId !== line.uomId || !Number.isFinite(prior.quantity)) return line;
    changed = true;
    return { ...line, quantity: prior.quantity, dimensions: prior.dimensions };
  });
  return changed ? restored : lines;
}

// Resolve in dependency order without relying on insertion order. Unvisited
// lines belong to a cycle or depend on one and cannot reuse a previous price.
export function resolveQuantities(draft: ConfiguredLineDraft[], rooms: readonly Room[], saved: readonly SavedMeasurement[] = []): ConfiguredLineDraft[] {
  const lines = restoreExcludedMeasurements(draft, saved);
  const roomById = new Map(rooms.map(room => [room.id, room]));
  const selected = new Map(lines.filter(line => line.included).map(line => [line.key, line]));
  const dependents = new Map<string, string[]>();
  const ready: string[] = [];
  const pending = new Set<string>();
  for (const [key, line] of selected) {
    const room = roomById.get(line.roomId);
    const item = room ? defaultLink(line, selected) : line;
    selected.set(key, item);
    if (item.quantityBasis === "parent" && item.quantityParentId) {
      const parentKey = configuredLineKey(item.roomId, item.quantityParentId);
      if (selected.has(parentKey)) {
        const children = dependents.get(parentKey) ?? [];
        children.push(key);
        dependents.set(parentKey, children);
        pending.add(key);
        continue;
      }
    }
    ready.push(key);
  }

  function assign(item: ConfiguredLineDraft, quantity: number | null) {
    const value = quantity ?? Number.NaN;
    if (!Object.is(value, item.quantity)) selected.set(item.key, updateConfiguredLinePricing(item, { quantity: value }));
  }

  for (const key of ready) {
    const line = selected.get(key)!;
    pending.delete(key);
    const room = roomById.get(line.roomId);
    const basis = line.quantityBasis;
    if (basis && basis !== "manual") {
      const id = line.quantityParentId;
      const parent = id && line.recommendationSourceMainLineIds?.includes(id)
        ? selected.get(configuredLineKey(line.roomId, id)) : undefined;
      const source = parent && !parent.sourceMissing && !parent.roomMismatch && !parent.uomNeedsQuantityReview &&
        !configuredDimensionsIssue(parent) ? parent : undefined;
      if (line.dimensionsMandatory) selected.set(key, linkedDimensions(line, room, source));
      else assign(line, room ? automaticQuantity(room, basis, line.uomName, line.uomDecimalScale, source) : null);
    }
    for (const child of dependents.get(key) ?? []) ready.push(child);
  }
  for (const key of pending) {
    const item = selected.get(key)!;
    if (item.dimensionsMandatory) selected.set(key, linkedDimensions(item));
    else assign(item, null);
  }
  if (!lines.some(line => line.included && selected.get(line.key) !== line)) return lines;
  return lines.map(line => line.included ? selected.get(line.key)! : line);
}

export function quantityIssues(lines: ConfiguredLineDraft[], rooms: readonly Room[]): string[] {
  const errors: string[] = [];
  for (const room of rooms) {
    const { error } = roomGeometry(room);
    if (error) errors.push((room.label ?? room.id) + ": " + error);
  }
  for (const line of lines) {
    if (!line.included || line.dimensionsMandatory || !line.quantityBasis || Number.isFinite(line.quantity) && line.quantity > 0) continue;
    const issue = line.quantityBasis === "parent"
      ? "Choose a compatible source item without a circular link, or enter a manual quantity."
      : line.quantityBasis === "manual"
        ? "Enter the quantity in " + line.uomName + "."
        : "Complete the room measurements for this quantity, or enter a manual quantity.";
    errors.push(line.roomName + " · " + line.mainLineName + ": " + issue);
  }
  return errors;
}
