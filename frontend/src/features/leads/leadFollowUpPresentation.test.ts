import { describe, expect, it } from "vitest";

import {
  daysInStage, daysInStageLabel, formatLeadDate, formatLeadDateTime, indiaToday, nextActionDateWindow, nextActionMaxDaysAhead,
  propertyAndLocation, timeInStageLabel
} from "./leadFollowUpPresentation";

describe("lead follow-up presentation", () => {
  it("formats dates and follow-up times in India time", () => {
    expect(formatLeadDate("2026-12-16T18:30:00.000Z")).toBe("17 Dec 2026");
    expect(formatLeadDateTime("2026-12-17T11:00:00.000Z")).toBe("17 Dec 2026, 4:30 pm");
    expect(formatLeadDateTime("2026-12-17T03:35:00.000Z")).toBe("17 Dec 2026, 9:05 am");
    for (const missing of [null, undefined, "", "not a date"]) {
      expect(formatLeadDate(missing)).toBeNull();
      expect(formatLeadDateTime(missing)).toBeNull();
    }
  });

  it("opens the next-action window on the India calendar day, including across the day boundary and month end", () => {
    // 23:45 on 16 Dec in India.
    expect(nextActionDateWindow(new Date("2026-12-16T18:15:00.000Z"))).toEqual({ min: "2026-12-16", max: "2026-12-23" });
    // 00:15 on 17 Dec in India, still 16 Dec in UTC.
    expect(indiaToday(new Date("2026-12-16T18:45:00.000Z"))).toBe("2026-12-17");
    expect(nextActionDateWindow(new Date("2026-12-27T06:00:00.000Z"))).toEqual({ min: "2026-12-27", max: "2027-01-03" });
  });

  it("counts whole days in stage and never invents a count", () => {
    const now = new Date("2026-12-17T12:00:00.000Z");
    expect(daysInStage("2026-12-17T11:59:00.000Z", now)).toBe(0);
    expect(daysInStage("2026-12-16T12:00:00.000Z", now)).toBe(1);
    expect(daysInStage("2026-12-18T12:00:00.000Z", now)).toBe(0);
    expect(daysInStage(null, now)).toBeNull();
    expect(timeInStageLabel("2026-12-17T11:59:00.000Z", now)).toBe("In this stage 0 days");
    expect(timeInStageLabel("2026-12-16T11:00:00.000Z", now)).toBe("In this stage 1 day");
    expect(daysInStageLabel("2026-12-10T11:00:00.000Z", now)).toBe("7 days in stage");
    expect(timeInStageLabel(null, now)).toBe("Stage date not recorded");
    expect(daysInStageLabel(undefined, now)).toBe("Stage date not recorded");
  });

  it("widens the next-action window to 30 days only for a lead that ends up in Nurture", () => {
    const now = new Date("2026-12-10T06:00:00.000Z");
    expect(nextActionMaxDaysAhead("nurture")).toBe(30);
    for (const stage of ["new_lead", "contacted", "negotiation", "estimate_sent"] as const) expect(nextActionMaxDaysAhead(stage)).toBe(7);
    expect(nextActionDateWindow(now, nextActionMaxDaysAhead("nurture"))).toEqual({ min: "2026-12-10", max: "2027-01-09" });
    expect(nextActionDateWindow(now, nextActionMaxDaysAhead("contacted"))).toEqual({ min: "2026-12-10", max: "2026-12-17" });
    expect(nextActionDateWindow(now)).toEqual({ min: "2026-12-10", max: "2026-12-17" });
  });

  it("joins property type and location without leaving a dangling separator", () => {
    expect(propertyAndLocation("1BHK", "Mysuru")).toBe("1BHK · Mysuru");
    expect(propertyAndLocation("1BHK", "")).toBe("1BHK");
    expect(propertyAndLocation("1BHK", "   ")).toBe("1BHK");
    expect(propertyAndLocation("", "Mysuru")).toBe("Mysuru");
    expect(propertyAndLocation(null, undefined)).toBe("");
  });
});
