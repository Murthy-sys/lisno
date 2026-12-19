import { describe, expect, it } from "vitest";
import { parsePlanLayout, type PlanText } from "./floorPlanDimensions";
import { detectPlanFurniture } from "./planFurnitureDetection";

const text = (text: string, cx: number, cy: number, width = text.length * 5): PlanText =>
  ({ text, x: cx - width / 2, y: cy - 6, width, height: 12 });

function rooms() {
  return parsePlanLayout([
    text("Bedroom 1 12' x 11'", 80, 110),
    text("Living 12' x 14'", 295, 110),
    text("Dining 10' x 12'", 520, 110)
  ], 1).rooms;
}

// Small, synthetic CAD strokes in page coordinates. No browser canvas, OCR
// worker, client artwork or external services are needed for these tests.
function drawing(ink = [75, 164, 196, 255]) {
  const width = 640, height = 240;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const point = (x: number, y: number) => data.set(ink, (y * width + x) * 4);
  const box = (x: number, y: number, w: number, h: number) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
      if (Math.min(i, j, w - 1 - i, h - 1 - j) < 3) point(x + i, y + j);
    }
  };
  const circle = (x: number, y: number, r: number) => {
    for (let i = -r - 1; i <= r + 1; i++) for (let j = -r - 1; j <= r + 1; j++) {
      if (Math.abs(Math.hypot(i, j) - r) <= 1.5) point(x + i, y + j);
    }
  };
  const bed = (x: number, y: number) => {
    box(x, y, 74, 96);
    box(x, y, 74, 22);
  };
  const dining = () => {
    circle(520, 110, 36);
    box(506, 47, 29, 32);
    box(506, 142, 29, 32);
    box(457, 96, 32, 29);
    box(552, 96, 32, 29);
  };
  return { image: { data, width, height } as ImageData, box, circle, bed, dining };
}

describe("floor plan furniture detection", () => {
  it.each([
    { layer: "colour", ink: [75, 164, 196, 255] },
    { layer: "monochrome", ink: [39, 39, 39, 255] }
  ])("assigns individual symbols to nearby rooms on a $layer plan", ({ ink }) => {
    const plan = drawing(ink);
    plan.bed(43, 62);
    plan.box(235, 40, 120, 30);
    plan.box(235, 40, 30, 150);
    plan.circle(310, 119, 20);
    plan.dining();
    const found = rooms();
    detectPlanFurniture(found, [], plan.image);
    expect(found.map(room => room.dimension.furniture)).toEqual([
      [{ kind: "bed", quantity: 1 }],
      [{ kind: "sofa", quantity: 1 }, { kind: "coffeeTable", quantity: 1 }],
      [{ kind: "diningTable", quantity: 1 }, { kind: "chair", quantity: 4 }]
    ]);
  });

  it("counts separate bed symbols and rejects a bed-shaped mark in a different room category", () => {
    const plan = drawing();
    plan.bed(3, 64);
    plan.bed(90, 64);
    plan.bed(271, 64);
    const found = rooms();
    detectPlanFurniture(found, [], plan.image);
    expect(found[0].dimension.furniture).toEqual([{ kind: "bed", quantity: 2 }]);
    expect(found[1].dimension.furniture).toBeUndefined();
  });

  it("never derives beds from room names, plain rectangles or transparent strokes, nor tables from circles alone", () => {
    const plan = drawing();
    plan.box(45, 62, 74, 96);
    plan.circle(295, 110, 20);
    plan.circle(520, 110, 36);
    const hidden = drawing([0, 0, 0, 0]);
    hidden.bed(43, 62);
    for (const image of [plan.image, hidden.image, undefined]) {
      const found = rooms();
      detectPlanFurniture(found, [], image);
      expect(found.every(room => room.dimension.furniture === undefined)).toBe(true);
    }
  });

  it("preserves printed piece counts and joins adjacent annotation words without counting room labels", () => {
    const layout = parsePlanLayout([
      text("BED ROOM-1", 80, 100), text("13' x 10'", 80, 120), text("Wardrobe × 2", 80, 147),
      text("Living 15' x 14'", 290, 100), text("Couch", 290, 143), text("1 x centre table", 290, 170),
      text("Dining 12' x 9'", 520, 100), text("Dining table", 520, 132),
      text("6", 476, 165), text("dining", 499, 165), text("chairs", 534, 165)
    ], 2);
    detectPlanFurniture(layout.rooms, layout.notes);
    expect(layout.rooms.map(room => room.dimension.furniture)).toEqual([
      [{ kind: "wardrobe", quantity: 2 }],
      [{ kind: "sofa", quantity: 1 }, { kind: "coffeeTable", quantity: 1 }],
      [{ kind: "diningTable", quantity: 1 }, { kind: "chair", quantity: 6 }]
    ]);
  });

  it("gives embedded text precedence over OCR and graphics without dropping other symbols in the same room", () => {
    const plan = drawing();
    plan.dining();
    const found = rooms();
    detectPlanFurniture(found, [text("8 chairs", 520, 148)], plan.image, [text("6 chairs", 520, 148)]);
    expect(found[2].dimension.furniture).toHaveLength(2);
    expect(found[2].dimension.furniture).toEqual(expect.arrayContaining([
      { kind: "chair", quantity: 6 }, { kind: "diningTable", quantity: 1 }
    ]));
  });

  it("ignores ambiguous, distant, uncounted plural, out-of-range and descriptive annotations", () => {
    const found = rooms();
    detectPlanFurniture(found, [
      text("Desk", 187.5, 110), text("Chair", 520, 237), text("Sofa 6' x 3'", 295, 124),
      text("Chairs", 520, 130), text("0 chairs", 520, 150), text("100 chairs", 520, 175),
      text("2 chairs x 3", 520, 190), text("Sofa fabric", 295, 147)
    ]);
    expect(found.every(room => room.dimension.furniture === undefined)).toBe(true);
  });
});
