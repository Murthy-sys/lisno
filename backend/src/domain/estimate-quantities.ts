import { z } from "zod";
import { ApiError } from "../middleware/errors.js";
import { canonicalEstimateDimensions } from "./estimate-dimensions.js";
import { automaticQuantity, linkedItemDimensions, roomGeometry } from "./room-measurements.js";

export const quantityBasisSchema = z.enum(["manual", "floor", "ceiling", "walls", "perimeter", "parent"]);
const measurement = z.number().finite().positive();
const opening = z.object({
  id: z.string().trim().min(1).max(128),
  kind: z.enum(["door", "window"]),
  count: z.number().int().positive().safe(),
  width: measurement,
  height: measurement
}).strict();
const measurements = z.object({
  length: measurement.nullish(),
  width: measurement.nullish(),
  height: measurement.nullish(),
  openings: z.array(opening).max(200).optional()
});

type Room = Record<string, unknown>;
type Line = {
  source?: string;
  included?: boolean;
  roomId?: string | null;
  mainLineId?: string | null;
  quantityBasis?: string;
  quantityParentId?: string;
  recommendationSourceMainLineIds?: readonly string[];
  quantity?: number;
  dimensionsMandatory?: boolean;
  dimensions?: unknown;
  dimensionRule?: { inputUnit?: string; quantityUnit?: string } | null;
  uomDecimalScale?: number | null;
  uomName?: string | null;
};

function invalidRoom(message: string): never {
  throw new ApiError(400, "ESTIMATE_ROOM_MEASUREMENTS_INVALID", message);
}

function conflict(): never {
  throw new ApiError(409, "ESTIMATE_QUANTITY_CONFLICT",
    "Room or source quantities changed. Review linked quantities in the estimate and save them together.");
}

function checkedMeasurements(room: Room) {
  const parsed = measurements.safeParse(room);
  if (!parsed.success) invalidRoom("Enter positive room measurements and complete each opening.");
  const value = parsed.data;
  if (value.openings && new Set(value.openings.map(o => o.id)).size !== value.openings.length)
    invalidRoom("Choose a unique ID for each opening in the room.");
  const geometry = roomGeometry(value);
  if (geometry.error) invalidRoom(geometry.error);
  return { value, geometry };
}

// Preserve fields omitted by older writers. Explicit null height and [] openings clear them.
export function mergeMeasuredRooms(incoming: Room[], saved: Room[]) {
  const previous = new Map(saved.map(room => [room.id, room]));
  return incoming.map(room => {
    const prior = previous.get(room.id);
    const merged = { ...room };
    for (const key of ["height", "openings", "length", "width"])
      if (merged[key] === undefined && prior?.[key] !== undefined) merged[key] = prior[key];
    if (merged.height === undefined && merged.openings === undefined && merged.length == null && merged.width == null)
      return merged;
    const { value, geometry } = checkedMeasurements(merged);
    // Older estimates rounded the room display area. Do not change an approved
    // setup merely because a different item is edited.
    if (prior && merged.length === prior.length && merged.width === prior.width &&
        prior.sqft !== undefined && prior.sqft === merged.sqft) return { ...merged, ...value };
    return { ...merged, ...value, ...(geometry.floor == null ? {} : { sqft: geometry.floor }) };
  });
}

export function quantityFields(line: { quantityBasis?: string; quantityParentId?: string }, prior?: Room) {
  if (line.quantityBasis === undefined) {
    if (line.quantityParentId !== undefined) conflict();
    if (prior?.quantityBasis === undefined) return {};
    if (typeof prior.quantityBasis !== "string") conflict();
    return { quantityBasis: prior.quantityBasis,
      quantityParentId: typeof prior.quantityParentId === "string" ? prior.quantityParentId : undefined };
  }
  if ((line.quantityBasis === "parent") !== (line.quantityParentId !== undefined)) conflict();
  return { quantityBasis: line.quantityBasis, quantityParentId: line.quantityParentId };
}

const key = (line: Line) => JSON.stringify([line.roomId, line.mainLineId]);

/** Validate automatic values together, including the final, server-resolved parent quantities. */
export function assertMeasurementQuantities(rooms: readonly Room[], lines: readonly Line[]) {
  const active = lines.filter(line => line.included && line.source === "configuration");
  if (!active.some(line => line.quantityBasis || line.quantityParentId)) return;
  const byId = new Map(active.map(line => [key(line), line]));
  const roomMap = new Map(rooms.map(room => [room.id, room]));
  const cache = new Map<Room, ReturnType<typeof checkedMeasurements>>();
  const parentEdges = new Map<Line, Line>();
  const links: { origin: string; target: string }[] = [];
  for (const line of active) {
    if (line.quantityBasis !== "parent" && line.quantityParentId !== undefined) conflict();
    if (!line.quantityBasis || line.quantityBasis === "manual") continue;
    const basis = quantityBasisSchema.safeParse(line.quantityBasis);
    const room = roomMap.get(line.roomId);
    if (!room || !basis.success || !line.mainLineId || !line.roomId || !line.uomName || line.uomDecimalScale == null) conflict();
    let parent;
    if (line.quantityBasis === "parent") {
      const origin = line.quantityParentId;
      if (!origin || !line.recommendationSourceMainLineIds?.includes(origin)) conflict();
      const source = byId.get(JSON.stringify([line.roomId, origin]));
      if (!source?.uomName || !source.quantity) conflict();
      parentEdges.set(line, source);
      links.push({ origin, target: line.mainLineId });
      parent = { ...source, uomName: source.uomName, quantity: source.quantity };
    }
    const checked = cache.get(room) ?? checkedMeasurements(room);
    cache.set(room, checked);
    // Equal areas can still hide a stale height, or exchanged length and width.
    let expected: number | null;
    if (line.dimensionsMandatory) {
      const dimensions = canonicalEstimateDimensions(line.dimensions);
      const linked = linkedItemDimensions(basis.data, checked.value, parent);
      if (line.dimensionRule?.inputUnit !== "ft" || !linked || !dimensions ||
          dimensions.length !== linked.length || dimensions.width !== linked.width || dimensions.height !== linked.height) conflict();
      // Round measured coverage once at the finish's precision, even if its source uses whole units.
      expected = automaticQuantity({ length: Number(linked.length), width: Number(linked.width) },
        "floor", line.uomName, line.uomDecimalScale);
    } else expected = automaticQuantity(checked.value, basis.data, line.uomName, line.uomDecimalScale, parent);
    if (expected === null || expected !== line.quantity) conflict();
  }

  const verified = new Set<Line>();
  for (const line of parentEdges.keys()) {
    if (verified.has(line)) continue;
    const path = new Set<Line>();
    let next: Line | undefined = line;
    while (next && !verified.has(next)) {
      if (path.has(next)) conflict();
      path.add(next);
      next = parentEdges.get(next);
    }
    for (const node of path) verified.add(node);
  }
  return links;
}
