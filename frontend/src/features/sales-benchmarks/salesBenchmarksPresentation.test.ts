import { describe, expect, it } from "vitest";

import {
  budgetBandLabel,
  emptyPastDealForm,
  formatCalendarDate,
  formatDays,
  formatRate,
  formatRupees,
  indiaToday,
  notEnough,
  pastDealFormFrom,
  pastDealInputFrom,
  stageLabel,
  validatePastDeal,
  type PastDealForm
} from "./salesBenchmarksPresentation";
import { lostDeal, wonDeal } from "./salesBenchmarks.test-fixtures";

const TODAY = "2026-12-17";
const valid = (changes: Partial<PastDealForm> = {}): PastDealForm => ({
  ...emptyPastDealForm(),
  outcome: "won",
  source: "Instagram",
  propertyType: "3BHK",
  closedDate: "2026-12-10",
  ...changes,
  stageDates: { ...emptyPastDealForm().stageDates, new_lead: "2026-11-01", ...changes.stageDates }
});

describe("sales benchmark presentation", () => {
  it("formats figures the way the page shows them", () => {
    expect(formatCalendarDate("2026-12-17")).toBe("17 Dec 2026");
    expect(formatCalendarDate("2026-12-03")).toBe("3 Dec 2026");
    expect(formatCalendarDate("not-a-date")).toBe("not-a-date");
    expect(formatRupees(1250000)).toBe("₹12,50,000");
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(4.5)).toBe("4.5 days");
    expect(formatRate(62.5)).toBe("62.5%");
    expect(notEnough(2, 5)).toBe("Not enough closed deals yet (2 of 5)");
  });

  it("labels known keys and shows unknown keys as they are", () => {
    expect(stageLabel("estimate_sent")).toBe("Estimate sent");
    expect(stageLabel("nurture")).toBe("Nurture");
    expect(budgetBandLabel("20_30l")).toBe("₹20–30 L");
    expect(budgetBandLabel("legacy_band")).toBe("legacy_band");
    expect(budgetBandLabel("toString")).toBe("toString");
  });

  it("takes today from the India calendar, not the browser's", () => {
    expect(indiaToday(new Date("2026-12-16T18:29:59.000Z"))).toBe("2026-12-16");
    expect(indiaToday(new Date("2026-12-16T18:30:00.000Z"))).toBe("2026-12-17");
  });
});

describe("past deal rules", () => {
  it("accepts a complete deal", () => {
    expect(validatePastDeal(valid(), TODAY)).toEqual({});
    expect(validatePastDeal(valid({ closedDate: TODAY, stageDates: { ...emptyPastDealForm().stageDates, negotiation: TODAY } }), TODAY)).toEqual({});
  });

  it("requires outcome, source, property type and closed date", () => {
    expect(validatePastDeal(emptyPastDealForm(), TODAY)).toEqual({
      outcome: "Choose whether the deal was won or lost.",
      source: "Enter the source.",
      propertyType: "Enter the property type.",
      closedDate: "Choose the closed date.",
      stageDates: "Enter the date for at least one stage."
    });
    expect(validatePastDeal(valid({ source: "   ", propertyType: " " }), TODAY)).toEqual({ source: "Enter the source.", propertyType: "Enter the property type." });
  });

  it("limits source to 200 and property type to 60 characters", () => {
    expect(validatePastDeal(valid({ source: "s".repeat(200), propertyType: "p".repeat(60) }), TODAY)).toEqual({});
    expect(validatePastDeal(valid({ source: "s".repeat(201), propertyType: "p".repeat(61) }), TODAY)).toEqual({
      source: "Source must be 200 characters or fewer.",
      propertyType: "Property type must be 60 characters or fewer."
    });
  });

  it("requires at least one stage date", () => {
    expect(validatePastDeal({ ...valid(), stageDates: emptyPastDealForm().stageDates }, TODAY)).toEqual({ stageDates: "Enter the date for at least one stage." });
  });

  it("keeps stage dates in stage order, skipping stages the deal did not pass through", () => {
    const stageDates = { ...emptyPastDealForm().stageDates, new_lead: "2026-11-05", site_visit: "2026-11-05", estimate_sent: "2026-11-04" };
    expect(validatePastDeal(valid({ stageDates }), TODAY)).toEqual({ "stageDates.estimate_sent": "This cannot be before the Site visit date." });
  });

  it("rejects a stage date after the closed date or in the future", () => {
    const stageDates = { ...emptyPastDealForm().stageDates, new_lead: "2026-11-01", contacted: "2026-12-11", negotiation: "2026-12-18" };
    expect(validatePastDeal(valid({ stageDates }), TODAY)).toEqual({
      "stageDates.contacted": "A stage date cannot be after the closed date.",
      "stageDates.negotiation": "A stage date cannot be in the future."
    });
    expect(validatePastDeal(valid({ closedDate: "2026-12-18" }), TODAY)).toEqual({ closedDate: "The closed date cannot be in the future." });
  });

  it("rejects dates that are not on the calendar", () => {
    const stageDates = { ...emptyPastDealForm().stageDates, new_lead: "2026-02-30" };
    expect(validatePastDeal(valid({ closedDate: "2026-13-01", stageDates }), TODAY)).toEqual({
      closedDate: "Enter a valid calendar date.",
      "stageDates.new_lead": "Enter a valid calendar date."
    });
  });

  it("requires a lost reason only when Lost", () => {
    expect(validatePastDeal(valid({ outcome: "lost" }), TODAY)).toEqual({ lostReason: "Choose why the deal was lost." });
    expect(validatePastDeal(valid({ outcome: "lost", lostReason: "other" }), TODAY)).toEqual({});
  });

  it.each(["-1", "1.5", "12,000", "abc", "9".repeat(17)])("rejects a deal value of %s", (dealValueRupees) => {
    expect(validatePastDeal(valid({ dealValueRupees }), TODAY)).toEqual({ dealValueRupees: "Enter the deal value as a whole number of rupees, 0 or more." });
  });

  it("accepts zero and ignores a value left on a Lost deal", () => {
    expect(validatePastDeal(valid({ dealValueRupees: "0" }), TODAY)).toEqual({});
    expect(validatePastDeal(valid({ outcome: "lost", lostReason: "other", dealValueRupees: "-1" }), TODAY)).toEqual({});
  });

  it("builds the request from keys, sending rupees as entered and never a hidden field", () => {
    expect(pastDealInputFrom(valid({ source: " Instagram ", budgetBand: "20_30l", dealValueRupees: " 1850000 ", lostReason: "other" }))).toEqual({
      outcome: "won", source: "Instagram", propertyType: "3BHK", budgetBand: "20_30l",
      stageDates: { new_lead: "2026-11-01" }, closedDate: "2026-12-10", lostReason: null, dealValueRupees: 1850000
    });
    expect(pastDealInputFrom(valid({ outcome: "lost", lostReason: "price_too_high", dealValueRupees: "5" }))).toMatchObject({
      outcome: "lost", budgetBand: null, lostReason: "price_too_high", dealValueRupees: null
    });
    expect(pastDealInputFrom(emptyPastDealForm())).toBeNull();
  });

  it("round-trips a saved deal through the form", () => {
    expect(pastDealInputFrom(pastDealFormFrom(wonDeal))).toEqual({
      outcome: "won", source: "Instagram", propertyType: "3BHK", budgetBand: "20_30l",
      stageDates: { new_lead: "2025-01-02", site_visit: "2025-01-10" }, closedDate: "2026-12-17", lostReason: null, dealValueRupees: 1850000
    });
    expect(pastDealFormFrom(lostDeal)).toMatchObject({ budgetBand: "", lostReason: "price_too_high", dealValueRupees: "" });
  });
});
