import type { FurnitureCount, PlanFurnitureKind } from "./planFurniture";
import type { PlanDimension, PlanText } from "./floorPlanDimensions";

export type LocatedRoom = { dimension: PlanDimension; anchor: PlanText };
type Box = { x: number; y: number; width: number; height: number };
type Mark = Box & { xs: number[]; ys: number[]; density: number };
type Layer = { width: number; height: number; mask: Uint8Array };
const midX = (box: Box) => box.x + box.width / 2;
const midY = (box: Box) => box.y + box.height / 2;
const longSide = (box: Box) => Math.max(box.width, box.height);
const shortSide = (box: Box) => Math.min(box.width, box.height);

// Use the long, parallel strokes of a furniture symbol. Collapse the width of
// each stroke into a single position so the test is independent of pen weight.
function strokes(counts: Uint32Array, span: number) {
  const positions: number[] = [];
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] < span * .54) continue;
    const start = i;
    while (counts[i + 1] >= span * .54) i++;
    positions.push((i + start + 1) / (2 * counts.length));
  }
  return positions;
}

function components({ width, height, mask }: Layer, ink: number, minimum: number) {
  const marks: Mark[] = [];
  const queue = new Uint32Array(ink);
  for (let p = 0; p < mask.length; p++) {
    if (mask[p] !== 1) continue;
    mask[p] = 2;
    queue[0] = p;
    let n = 1, left = width, top = height, right = 0, bottom = 0;
    for (let i = 0; i < n; i++) {
      const at = queue[i], x = at % width, y = Math.floor(at / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let row = at - width; row <= at + width; row += width) {
        for (let q = row - Number(x > 0); q <= row + Number(x + 1 < width); q++) {
          if (mask[q] !== 1) continue;
          mask[q] = 2;
          queue[n++] = q;
        }
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    const density = n / (w * h);
    if (Math.min(w, h) < minimum || Math.min(w, h) < .45 * Math.max(w, h) ||
        density < .012 || density > .48 || w > width * .8 || h > height * .8) continue;
    const columns = new Uint32Array(w), rows = new Uint32Array(h);
    for (let i = 0; i < n; i++) {
      columns[queue[i] % width - left]++;
      rows[Math.floor(queue[i] / width) - top]++;
    }
    marks.push({ x: left, y: top, width: w, height: h, density,
      xs: strokes(columns, h), ys: strokes(rows, w) });
    if (marks.length > 500) return [];
  }
  return marks;
}

function opposing(lines: number[]) {
  return lines.length >= 2 && lines[0] < .21 && lines[lines.length - 1] > .79;
}

function bed(mark: Mark) {
  if (!opposing(mark.xs) || !opposing(mark.ys) || shortSide(mark) < .55 * longSide(mark)) return false;
  // The bed outline also needs a parallel pillow/headboard division.
  return [mark.xs, mark.ys].some(lines => lines.slice(1, -1).some(x => {
    const gap = Math.min(x - lines[0], lines[lines.length - 1] - x);
    return gap > .065 && gap < .34;
  }));
}

function couch(mark: Mark) {
  // A sectional has two adjacent backs and two inset seat edges. An arc,
  // plain rectangular wall or run of cabinets does not establish a sofa.
  const arm = (lines: number[], span: number) => {
    if (lines.length !== 2 || opposing(lines)) return 0;
    const depth = lines[1] - lines[0];
    return (lines[0] < .1 || lines[1] > .9) && depth >= .12 && depth <= .48 ? depth * span : 0;
  };
  const a = arm(mark.xs, mark.width), b = arm(mark.ys, mark.height);
  return a > 0 && b > 0 && Math.min(a, b) > .7 * Math.max(a, b);
}

function inkAt(layer: Layer, x: number, y: number) {
  const col = Math.round(x), row = Math.round(y);
  return col >= 0 && col < layer.width && row >= 0 && row < layer.height && layer.mask[row * layer.width + col] !== 0;
}

const directions = Array.from({ length: 48 }, (_, i) => {
  const angle = i * Math.PI / 24;
  return [Math.cos(angle), Math.sin(angle)];
});

// Look for an actual circular rim with an empty interior. Nearby text can
// interrupt the outline, so require support in most angular directions.
function ring(layer: Layer, x: number, y: number, r: number) {
  let hits = 0, inside = 0;
  for (const [dx, dy] of directions) {
    if (inkAt(layer, x + dx * r * .55, y + dy * r * .55)) inside++;
    if (inkAt(layer, x + dx * r, y + dy * r) ||
        inkAt(layer, x + dx * r * .94, y + dy * r * .94) ||
        inkAt(layer, x + dx * r * 1.06, y + dy * r * 1.06)) hits++;
  }
  return inside < 7 && hits >= 39 ? hits : 0;
}

function dining(layer: Layer, mark: Mark) {
  // Search around the centre since text can detach a chair from the table.
  const span = longSide(mark);
  let best = 0, radius = 0, x = 0, y = 0;
  for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
    const cx = midX(mark) + dx * span * .03, cy = midY(mark) + dy * span * .03;
    for (let step = 10; step <= 17; step++) {
      const r = step * .02 * span;
      const hits = ring(layer, cx, cy, r);
      if (hits > best) { best = hits; radius = r; x = cx; y = cy; }
    }
  }
  if (!best) return 0;
  let chairs = 0;
  // Count each seat separately only when two rails and an outer back
  // extend beyond the rim. Never assume four places from a circle.
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const stroke = (out: number, across: number) =>
      inkAt(layer, x + radius * (dx * out - dy * across), y + radius * (dy * out + dx * across));
    let left = 0, right = 0, back = 0;
    for (let i = 0; i < 12; i++) {
      const out = 1.14 + i * .043, across = (i - 5.5) / 20;
      for (let j = 0; j <= 14; j++) {
        const offset = .26 + j * .025;
        if (stroke(out, -offset)) { left++; break; }
      }
      for (let j = 0; j <= 14; j++) {
        if (stroke(out, .26 + j * .025)) { right++; break; }
      }
      for (let j = 0; j <= 25; j++) {
        if (stroke(1.48 + j * .025, across)) { back++; break; }
      }
    }
    if (left >= 6 && right >= 6 && back >= 8) chairs++;
  }
  return chairs >= 2 ? chairs : 0;
}

function nearby(rooms: LocatedRoom[], box: Box, limit: number) {
  let first: LocatedRoom | undefined, distance = Infinity, second = Infinity;
  for (const room of rooms) {
    const d = Math.hypot(midX(box) - midX(room.anchor), midY(box) - midY(room.anchor));
    if (d < distance) { second = distance; distance = d; first = room; }
    else if (d < second) second = d;
  }
  return distance <= limit && distance < second * .82 ? first : undefined;
}

type Counts = Map<LocatedRoom, Map<PlanFurnitureKind, number>>;
function add(counts: Counts, room: LocatedRoom, kind: PlanFurnitureKind, quantity = 1) {
  const byKind = counts.get(room) ?? new Map<PlanFurnitureKind, number>();
  byKind.set(kind, (byKind.get(kind) ?? 0) + quantity);
  counts.set(room, byKind);
}

function symbols(image: ImageData, rooms: LocatedRoom[], colored: boolean): Counts {
  const { width, height, data } = image;
  const mask = new Uint8Array(width * height);
  const counts: Counts = new Map();
  let ink = 0;
  for (let i = 0; i < mask.length; i++) {
    const r = data[4 * i], g = data[4 * i + 1], b = data[4 * i + 2];
    const high = Math.max(r, g, b), low = Math.min(r, g, b);
    if (data[4 * i + 3] < 128 || !(colored ? high - low >= 42 : high - low < 42 && high <= 160)) continue;
    mask[i] = 1;
    ink++;
  }
  // Avoid photos, solid fills and pages with no useful line work.
  if (ink < 50 || ink > mask.length * .32) return counts;
  const small = Math.min(...rooms.map(room => room.anchor.height));
  const marks = components({ width, height, mask }, ink, Math.max(12, small * 1.25));
  const layer = { width, height, mask };
  const coffee: Array<{room: LocatedRoom; mark: Mark}> = [];
  const seating = new Map<LocatedRoom, Mark[]>();
  for (const mark of marks) {
    const room = nearby(rooms, mark, 1.45 * longSide(mark));
    if (!room) continue;
    const name = room.dimension.label.toLowerCase();
    const size = shortSide(mark) / room.anchor.height;
    if (size > 26 || size < 1.5) continue;
    const living = /living|lounge|drawing|hall|family/.test(name);
    if (size > 3 && /bed|\bbr\b/.test(name) && !/bath|balcony|toilet/.test(name) && bed(mark)) {
      add(counts, room, "bed");
    } else if (living && size > 2.5 && couch(mark)) {
      add(counts, room, "sofa");
      seating.set(room, [...(seating.get(room) ?? []), mark]);
    } else if (mark.xs.length === 0 && mark.ys.length === 0 && (living || /dining/.test(name))) {
      if (size > 3 && shortSide(mark) > longSide(mark) * .65) {
        const chairs = dining(layer, mark);
        if (chairs) { add(counts, room, "diningTable"); add(counts, room, "chair", chairs); continue; }
      }
      if (living && shortSide(mark) > longSide(mark) * .88 && ring(layer, midX(mark), midY(mark), longSide(mark) * .46))
        coffee.push({ room, mark });
    }
  }
  for (const { room, mark } of coffee) {
    if (seating.get(room)?.some(sofa => longSide(mark) < .55 * longSide(sofa) &&
      Math.abs(midX(mark) - midX(sofa)) <= sofa.width / 2 && Math.abs(midY(mark) - midY(sofa)) <= sofa.height / 2))
      add(counts, room, "coffeeTable");
  }
  return counts;
}

const annotations: Record<string, PlanFurnitureKind> = {
  bed: "bed", sofa: "sofa", couch: "sofa", "dining table": "diningTable",
  chair: "chair", "dining chair": "chair", "coffee table": "coffeeTable", "centre table": "coffeeTable",
  "center table": "coffeeTable", wardrobe: "wardrobe", desk: "desk", "side table": "sideTable"
};

// Restrict annotation matching to a whole label beside a room. Room names,
// dimensions, schedules and model descriptions must not generate quantities.
function labels(rooms: LocatedRoom[], words: PlanText[]) {
  const counts: Counts = new Map();
  for (const line of words) {
    const label = line.text.trim().toLowerCase().replace(/\s+/g, " ");
    const match = /^(?:([1-9]\d?)\s*(?:x|×)?\s+)?([a-z]+(?: [a-z]+)?)(?:\s*(?:x|×|:)\s*([1-9]\d?))?$/.exec(label);
    if (!match || match[1] && match[3]) continue;
    const noun = match[2].replace(/s$/, "");
    if (!Object.hasOwn(annotations, noun) || (!match[1] && !match[3] && match[2] !== noun)) continue;
    const room = nearby(rooms, line, 9 * line.height);
    if (!room || annotations[noun] === "bed" && !/bed|\bbr\b/i.test(room.dimension.label)) continue;
    add(counts, room, annotations[noun], Number(match[1] ?? match[3] ?? 1));
  }
  return counts;
}

export function detectPlanFurniture(rooms: LocatedRoom[], words: PlanText[], image?: ImageData, native?: PlanText[]) {
  if (!rooms.length || rooms.length > 150) return;
  // Use one source per kind so native PDF text, OCR and symbols cannot count a piece twice.
  const sources = native ? [labels(rooms, native), labels(rooms, words)] : [labels(rooms, words)];
  if (image && image.width * image.height <= 5_100_000)
    sources.push(symbols(image, rooms, true), symbols(image, rooms, false));
  for (const room of rooms) {
    const furniture: FurnitureCount[] = [];
    for (const source of sources) for (const [kind, quantity] of source.get(room) ?? []) {
      if (quantity <= 99 && !furniture.some(item => item.kind === kind)) furniture.push({ kind, quantity });
    }
    if (furniture.length) room.dimension.furniture = furniture;
  }
}
