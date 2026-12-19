import { canonicalEstimateDimensions, resolveEstimateDimensionRule, type EstimateDimensions } from "./estimate-dimensions.js";

export type QuantityBasis = "floor" | "ceiling" | "walls" | "perimeter" | "parent" | "manual";
export interface RoomOpening {
  id: string;
  kind: "door" | "window";
  width: number;
  height: number;
  count: number;
}
export interface RoomMeasurements {
  length?: number | null;
  width?: number | null;
  height?: number | null;
  openings?: RoomOpening[];
}

const scale = 1_000_000n;
const square = scale * scale;
function fixed(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 ||
      value > Number.MAX_SAFE_INTEGER / Number(scale)) return null;
  const units = Math.round(value * Number(scale));
  return units / Number(scale) === value ? BigInt(units) : null;
}

function measures(room: RoomMeasurements) {
  const length = fixed(room.length), width = fixed(room.width), height = fixed(room.height);
  const floor = length && width ? length * width : null;
  const perimeter = length && width ? 2n * (length + width) : null;
  const gross = perimeter && height ? perimeter * height : null;
  const ids = new Set<string>();
  let deductions = 0n;
  const invalid = (error: string) => ({ floor, perimeter, deductions, walls: null, error });
  if ((room.length != null && !length) || (room.width != null && !width) || (room.height != null && !height))
    return invalid("Enter positive room dimensions with up to six decimal places.");
  if (room.openings != null && !Array.isArray(room.openings)) return invalid("Check the list of openings.");
  for (const opening of room.openings ?? []) {
    if (!opening || typeof opening.id !== "string" || !opening.id.trim() || ids.has(opening.id) ||
        !["door", "window"].includes(opening.kind)) return invalid("Each opening needs a unique ID and type.");
    ids.add(opening.id);
    const w = fixed(opening.width), h = fixed(opening.height);
    if (!w || !h || !Number.isSafeInteger(opening.count) || opening.count < 1)
      return invalid("Enter positive opening dimensions and a whole count.");
    if ((height && h > height) || (length && width && w > length && w > width))
      return invalid("An opening exceeds the wall dimensions.");
    deductions += w * h * BigInt(opening.count);
  }
  if (gross && deductions >= gross) return invalid("Openings must leave a positive wall area.");
  return { floor, perimeter, deductions, walls: gross ? gross - deductions : null, error: null };
}

export function roomGeometry(room: RoomMeasurements) {
  const { floor, perimeter, walls, deductions, error } = measures(room);
  return {
    floor: floor === null ? null : Number(floor) / Number(square),
    perimeter: perimeter === null ? null : Number(perimeter) / Number(scale),
    walls: walls === null ? null : Number(walls) / Number(square),
    deductions: Number(deductions) / Number(square), error
  };
}

export function quantityUnitKind(name: string): "length" | "area" | null {
  if (resolveEstimateDimensionRule({ id: "room", name, decimalScale: 0 })?.quantityUnit === "sq_ft") return "area";
  return /^(ft|feet|foot|rft|runningft|runningfeet|runningfoot|linearft|linearfeet|lf)$/i.test(
    name.replace(/[\s._-]+/g, "")) ? "length" : null;
}

interface DimensionSource {
  quantity?: number;
  uomName?: string | null;
  uomDecimalScale?: number | null;
  dimensionsMandatory?: boolean;
  dimensions?: unknown;
  dimensionRule?: { inputUnit?: string; quantityUnit?: string } | null;
}

/** A partial area cannot establish the shape of a measured finish. */
export function linkedItemDimensions(basis: QuantityBasis, room: RoomMeasurements, parent?: DimensionSource): EstimateDimensions | null {
  if (basis === "parent") {
    if (!parent?.uomName || quantityUnitKind(parent.uomName) !== "area" || !fixed(parent.quantity)) return null;
    if (parent.dimensionsMandatory) {
      if (parent.dimensionRule?.inputUnit !== "ft" || parent.dimensionRule.quantityUnit !== "sq_ft") return null;
      const dimensions = canonicalEstimateDimensions(parent.dimensions);
      if (!dimensions || parent.uomDecimalScale == null) return null;
      const measured = automaticQuantity({ length: Number(dimensions.length), width: Number(dimensions.width) },
        "floor", parent.uomName, parent.uomDecimalScale);
      return measured === parent.quantity ? dimensions : null;
    }
    // A quantity-only source can use the room rectangle only for full coverage.
    const area = automaticQuantity(room, "floor", parent.uomName, parent.uomDecimalScale ?? 3);
    if (area !== parent.quantity) return null;
  } else if (basis !== "floor" && basis !== "ceiling") return null;
  return canonicalEstimateDimensions({ length: String(room.length), width: String(room.width), height: String(room.height) });
}

// Calculate in millionths of a foot. Round once to the target UOM precision.
export function automaticQuantity(room: RoomMeasurements, basis: QuantityBasis, uomName: string,
  decimalScale: number, parent?: { quantity: number; uomName: string }): number | null {
  if (!Number.isInteger(decimalScale) || decimalScale < 0 || decimalScale > 3) return null;
  const unit = quantityUnitKind(uomName);
  if (!unit) return null;
  const geometry = measures(room);
  let raw: bigint | null;
  let divisor = square;
  if (basis === "parent") {
    if (!parent || quantityUnitKind(parent.uomName) !== unit) return null;
    raw = fixed(parent.quantity);
    divisor = scale;
  } else if (basis === "perimeter" && unit === "length") {
    raw = geometry.perimeter;
    divisor = scale;
  } else if (unit === "area" && (basis === "ceiling" || basis === "floor")) {
    raw = geometry.floor;
  } else if (unit === "area" && basis === "walls") {
    raw = geometry.walls;
  } else return null;
  if (!raw) return null;
  const precision = 10n ** BigInt(decimalScale);
  const rounded = (raw * precision + divisor / 2n) / divisor;
  return rounded > 0n && rounded <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(rounded) / Number(precision) : null;
}
