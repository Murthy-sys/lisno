import { isDeepStrictEqual } from "node:util";
import { assertMeasurementQuantities } from "../domain/estimate-quantities.js";
import { calculateDimensionQuantity, canonicalEstimateDimensions, type EstimateDimensions } from "../domain/estimate-dimensions.js";
import { automaticQuantity, linkedItemDimensions } from "../domain/room-measurements.js";
import { ApiError } from "../middleware/errors.js";

type Row = Record<string, any>;
type Measurement = { quantity: number; dimensions?: EstimateDimensions };

function conflict(): never {
  throw new ApiError(409, "ESTIMATE_QUANTITY_CONFLICT",
    "Complete the room dimensions or ask Sales to review the linked items before changing this room.");
}

const key = (roomId: string, mainLineId: string) => JSON.stringify([roomId, mainLineId]);

/** Return only changed inputs. Prices are resolved by the existing authorized quotation update path. */
export function quotationMeasurementChanges(previous: readonly Row[], rooms: readonly Row[], lines: readonly Row[]) {
  const changes = new Map<Row, Measurement>();
  const saved = new Map(previous.map(room => [room.id, room]));
  const resized = new Map(rooms.filter(room => {
    const prior = saved.get(room.id);
    return prior && (room.length !== prior.length || room.width !== prior.width);
  }).map(room => [room.id, room]));
  const active = lines.filter(line => line.source === "configuration" && line.included && resized.has(line.roomId));
  if (!active.some(line => line.quantityBasis && line.quantityBasis !== "manual")) return changes;

  // Reject stale, cyclic or disconnected saved links before deriving new values.
  assertMeasurementQuantities(previous, active);
  const byKey = new Map(active.map(line => [key(line.roomId, line.mainLineId), line]));
  if (byKey.size !== active.length) conflict();
  const ready: Row[] = [];
  const children = new Map<Row, Row[]>();
  for (const line of active) {
    if (line.quantityBasis !== "parent") {
      ready.push(line);
      continue;
    }
    const parent = byKey.get(key(line.roomId, line.quantityParentId));
    if (!parent) conflict();
    const dependents = children.get(parent) ?? [];
    dependents.push(line);
    children.set(parent, dependents);
  }

  // Resolve parents before their dependents without reordering persisted rows.
  for (const line of ready) {
    for (const child of children.get(line) ?? []) ready.push(child);
    if (!line.quantityBasis || line.quantityBasis === "manual") continue;
    const room = resized.get(line.roomId)!;
    const origin = line.quantityBasis === "parent" ? byKey.get(key(line.roomId, line.quantityParentId)) : undefined;
    const parent = origin && { ...origin, quantity: origin.quantity, uomName: origin.uomName, ...changes.get(origin) };
    const dimensions = line.dimensionsMandatory ? linkedItemDimensions(line.quantityBasis, room, parent) : undefined;
    if (dimensions === null) conflict();
    // Each measured child rounds the shared shape once at its own unit precision.
    const quantity = dimensions
      ? calculateDimensionQuantity(line.dimensionRule, dimensions)?.quantity
      : automaticQuantity(room, line.quantityBasis, line.uomName, line.uomDecimalScale, parent);
    if (quantity == null) conflict();
    if (quantity !== line.quantity || dimensions && !isDeepStrictEqual(dimensions, canonicalEstimateDimensions(line.dimensions))) {
      changes.set(line, dimensions ? { quantity, dimensions } : { quantity });
    }
  }
  return changes;
}
