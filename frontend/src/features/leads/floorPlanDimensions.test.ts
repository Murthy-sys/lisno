import { describe, expect, it } from "vitest";
import { roomGeometry } from "../../../../shared/estimation/roomMeasurements";
import { parsePlanDimensions, type PlanText } from "./floorPlanDimensions";

const text = (text: string, x = 0, y = 0, width = text.length * 6, height = 12): PlanText =>
  ({ text, x, y, width, height });
const parse = (...blocks: PlanText[]) => parsePlanDimensions(blocks, 2);

describe("measured floor plans", () => {
  it("uses explicit sheet units for room sizes in separate PDF phrases", () => {
    expect(parse(
      text("Dummy room dimensions in feet. For testing only.", 48, 68),
      text("Living and Dining   25 x 10", 182, 168, 188, 16),
      text("Kitchen   12 x 8", 346, 345, 103, 15),
      text("Bedroom 1   20 x 10", 86, 345, 135, 15),
      text("Diagram not to scale", 48, 475)
    )).toEqual([
      { label: "Living and Dining", length: 25, width: 10, source: "25 x 10 feet", page: 2 },
      { label: "Bedroom 1", length: 20, width: 10, source: "20 x 10 feet", page: 2 },
      { label: "Kitchen", length: 12, width: 8, source: "12 x 8 feet", page: 2 }
    ]);
  });

  it.each([
    ["MASTER BED ROOM 12'-6\" x 10'-3\"", 12.5, 10.25],
    ["Bedroom 1 120\" x 144\"", 10, 12],
    ["Kitchen - 10 ft x 8 ft", 10, 8],
    ["Kitchen: 10’ 2” × 9′ 6″", 10.166667, 9.5],
    ["Bedroom-02 (12ft 4in X 8ft)", 12.333333, 8],
    ["Dining Room 12.5 x 8.25 feet", 12.5, 8.25],
    ["Study 3048 x 2438.4 mm", 10, 8],
    ["Common Bathroom 3.048m × 2.4384m", 10, 8],
    ["Balcony 3.1 by 1.2 metres", 10.170604, 3.937008],
    ["LIVING & DINING 17' × 13'", 17, 13],
    ["Bedroom 1 Balcony 120\" x 48\"", 10, 4],
    ["M.BED ROOM 12'-8½\" x 9'-4½\"", 12.708333, 9.375],
    ["BED ROOM-1 8' 9 1/2\" x 10' 3/4\"", 8.791667, 10.0625],
    ["Living 8'-¼\" x 9'-3⅜\"", 8.020833, 9.28125]
  ])("extracts %s as feet matching the editor's precision", (raw, length, width) => {
    const result = parse(text(raw));
    expect(result).toMatchObject([{ length, width }]);
    expect(roomGeometry(result[0]!).error).toBeNull();
  });

  it("groups OCR words by position and pairs adjacent rooms with the aligned size above or below", () => {
    expect(parse(
      text("04", 65, 61), text("KITCHEN", 212, 60), text("BED", 0, 60), text("ROOM", 26, 58),
      text("10'6\"", 60, 81), text("12'-0\"", 0, 80), text("x", 46, 80), text("9' x 8'", 215, 40)
    )).toMatchObject([
      { label: "BED ROOM 04", length: 12, width: 10.5 },
      { label: "KITCHEN", length: 9, width: 8 }
    ]);
  });

  it("keeps separate rooms with the same name and ignores a flat area", () => {
    expect(parse(
      text("TOILET", 30, 20), text("6'-4\" X 4'-0\"", 15, 39),
      text("TOILET", 20, 110), text("6'-4\" X 4'-0\"", 5, 129),
      text("1101 Sq.ft", 190, 30)
    )).toMatchObject([
      { label: "TOILET", length: 6.333333, width: 4 },
      { label: "TOILET", length: 6.333333, width: 4 }
    ]);
  });

  it("reads a multiword unit note and room names without combining neighbouring columns", () => {
    expect(parse(
      text("All dimensions", 0, 0), text("are in mm.", 90, 0),
      text("BEDROOM 1", 10, 20), text("BEDROOM 2", 110, 20),
      text("3048 x 3658", 5, 38), text("3353 x 3048", 106, 38)
    )).toMatchObject([
      { label: "BEDROOM 1", length: 10, width: 12.001312 },
      { label: "BEDROOM 2", length: 11.000656, width: 10 }
    ]);
  });

  it("keeps two closely spaced labelled dimensions in different columns distinct", () => {
    expect(parse(text("BEDROOM 1 12' x 10'", 0), text("Kitchen 9' x 8'", 125))).toMatchObject([
      { label: "BEDROOM 1", length: 12, width: 10 },
      { label: "Kitchen", length: 9, width: 8 }
    ]);
  });

  it("does not reuse dimensions or cross into a different room", () => {
    expect(parse(text("Bedroom", 10, 0), text("10' x 10'", 10, 20), text("Kitchen", 10, 40))).toEqual([]);
    expect(parse(text("Living", 0, 0), text("12' x 10'", 140, 15))).toEqual([]);
    expect(parse(text("Living", 0, 0), text("12' x 10'", 0, 250))).toEqual([]);
    expect(parse(text("Kitchen", 10, 20), text("11' x 10'", 10, 0), text("10' x 8'", 10, 40))).toEqual([]);
  });

  it.each([
    "Kitchen 123456 x 12 feet", "Kitchen 120 sq ft", "Kitchen 12 × 10", "10' × 8'", "Bedroom 1 −2' x 8'", "Kitchen 0 x 8 ft",
    "Kitchen 8'-42\" x 10'", "Kitchen 8'-4 1/0\" x 10'", "Kitchen 8'-4 3/2\" x 10'",
    "Kitchen 8'-12½\" x 10'", "Kitchen 8-4\" x 10'", "Kitchen 8'-4%\" x 10'",
    "Door 3' x 7'", "Window 5' x 4'", "Bedroom 11' x 10' x 9'", "Wall height 9 ft",
    "Bath 10' 13\" x 8'", "Kitchen 9 x 7 sqft", "Kitchen 10' x 8' x", "Kitchen 10' x 8' wardrobe",
    "Kitchen 15.5'6\" x 8'", "Scale 1:50", "Wall paint 20 x 12 ft", "Floor plan revision 01 x 2026"
  ])("does not guess dimensions for %s", raw => {
    expect(parse(text(raw))).toEqual([]);
  });

  it("does not transfer unit notes across pages or use conflicting units", () => {
    const metric = text("All dimensions are in millimetres");
    const bare = text("Kitchen 3048 x 3048", 0, 32);
    expect(parse(metric, bare)).toMatchObject([{ label: "Kitchen", length: 10, width: 10, source: "3048 x 3048 millimetres" }]);
    expect(parse(metric, text("Kitchen 3048 x 3048 x 2440", 0, 32))).toEqual([]);
    expect(parse(metric, text("Kitchen 12 x 4 sqm", 0, 32))).toEqual([]);
    expect(parse(bare)).toEqual([]);
    expect(parse(metric, text("Units: feet", 0, 16), bare)).toEqual([]);
  });

  it("ignores oversized and invalid text geometry", () => {
    expect(parse(text("Kitchen 12 x 8 ft", NaN), text("9".repeat(50000) + " x 2 ft", 0, 60))).toEqual([]);
  });
});
