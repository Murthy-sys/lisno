import { describe, expect, it } from "vitest";

import {
  LEAD_FLOOR_PLAN_MAX_BYTES,
  capturedText,
  floorPlanFileError,
  formatCalendarDate,
  formatCarpetArea,
  formatFileSize,
  leadBudgetLabel,
  leadTemperatureLabel,
  roomsInScopeLabel
} from "./leadSiteScopePresentation";

describe("lead site and scope presentation", () => {
  it("formats a stored calendar date without shifting the day, and rejects anything else", () => {
    expect(formatCalendarDate("2027-03-31")).toBe("31 Mar 2027");
    expect(formatCalendarDate("2024-02-29")).toBe("29 Feb 2024");
    expect(formatCalendarDate("2027-01-01")).toBe("01 Jan 2027");
    for (const value of ["2027-02-30", "2027-03-31T00:00:00.000Z", "31/03/2027", "", null, undefined]) expect(formatCalendarDate(value)).toBeNull();
  });

  it("formats carpet area with Indian grouping", () => {
    expect(formatCarpetArea(1450)).toBe("1,450 sq ft");
    expect(formatCarpetArea(50000)).toBe("50,000 sq ft");
    expect(formatCarpetArea(100)).toBe("100 sq ft");
    for (const value of [null, undefined, Number.NaN]) expect(formatCarpetArea(value)).toBeNull();
  });

  it("labels rooms and temperature from stored keys only", () => {
    expect(roomsInScopeLabel(["master_bedroom", "bedroom_2", "balcony_utility"])).toBe("Master bedroom, Bedroom 2, Balcony / utility");
    expect(roomsInScopeLabel(["toString", "kitchen"])).toBe("Kitchen");
    for (const value of [[], null, undefined]) expect(roomsInScopeLabel(value)).toBeNull();
    expect(leadTemperatureLabel("cold")).toBe("Cold");
    for (const value of ["COLD", "constructor", "", null, undefined]) expect(leadTemperatureLabel(value)).toBeNull();
  });

  it("prefers the band, then the earlier text, then real figures, and never invents a budget", () => {
    expect(leadBudgetLabel({ budgetBand: "under_10l", tentativeBudget: "9 lakh", budgetMin: 1, budgetMax: 2 })).toBe("Under ₹10 L");
    expect(leadBudgetLabel({ budgetBand: "above_1cr" })).toBe("Above ₹1 Cr");
    expect(leadBudgetLabel({ budgetBand: "unknown_band", tentativeBudget: " 9 lakh " })).toBe("9 lakh");
    expect(leadBudgetLabel({ budgetBand: null, tentativeBudget: "  ", budgetMin: 800000, budgetMax: 1200000 })).toBe("₹8,00,000 – ₹12,00,000");
    for (const source of [{}, { budgetMin: 800000, budgetMax: null }, { budgetMin: null, budgetMax: 1200000 }, { budgetBand: "toString" }]) expect(leadBudgetLabel(source)).toBeNull();
  });

  it("keeps captured text and treats blank text as not captured", () => {
    expect(capturedText("  Mr Rao  ")).toBe("Mr Rao");
    for (const value of ["", "   ", null, undefined]) expect(capturedText(value)).toBeNull();
  });

  it("formats file sizes", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(204800)).toBe("200 KB");
    expect(formatFileSize(2_516_582)).toBe("2.4 MB");
    expect(formatFileSize(LEAD_FLOOR_PLAN_MAX_BYTES)).toBe("25 MB");
    expect(formatFileSize(Number.NaN)).toBe("Size unknown");
  });

  it("accepts PDF, JPG and PNG within the limit and rejects everything else", () => {
    const file = (name: string, type: string, size = 1024) => ({ name, type, size });
    for (const accepted of [
      file("plan.pdf", "application/pdf"), file("PLAN.JPG", "image/jpeg"), file("plan.jpeg", "image/jpeg"),
      file("plan.png", "image/png", LEAD_FLOOR_PLAN_MAX_BYTES), file("plan.png", "")
    ]) expect(floorPlanFileError(accepted)).toBeNull();
    for (const rejected of [file("plan.gif", "image/gif"), file("plan.pdf", "text/html"), file("plan.txt", "application/pdf"), file("plan", "application/pdf")]) {
      expect(floorPlanFileError(rejected)).toBe("Choose a PDF, JPG or PNG file.");
    }
    expect(floorPlanFileError(file("plan.pdf", "application/pdf", 0))).toBe("The file is empty. Choose another file.");
    expect(floorPlanFileError(file("plan.pdf", "application/pdf", LEAD_FLOOR_PLAN_MAX_BYTES + 1))).toBe("The file is larger than 25 MB. Choose a smaller file.");
  });
});
