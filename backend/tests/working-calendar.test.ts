import { describe, expect, it } from "vitest";
import { allocateStagePlan, defaultWorkingCalendar, localWorkingDate, updateWorkingCalendarSchema, workingDaysBetween } from "../src/domain/project-manager/working-calendar.js";

describe("PM working-date calendar", () => {
  it.each([[6, [2, 1, 1, 2]], [10, [2, 1, 5, 2]], [15, [2, 2, 9, 2]], [25, [2, 3, 18, 2]], [40, [2, 4, 32, 2]], [5840, [2, 584, 5252, 2]]] as const)("allocates %i days without losing time", (total, expected) => {
    const plan = allocateStagePlan(total, "2026-12-14", defaultWorkingCalendar());
    expect(plan.stages.map(stage => stage.days)).toEqual(expected);
    expect(plan.stages.reduce((sum, stage) => sum + stage.days, 0)).toBe(total);
    expect(plan.stages.reduce((sum, stage) => sum + Math.round(stage.percentage * 10), 0)).toBe(1000);
    expect(plan.stages[0]).toMatchObject({ startDate: "2026-12-14", endDate: "2026-12-15" });
  });
  it("preserves totals across supported durations and deterministic percentage ties", () => {
    for (let total = 6; total <= 100; total++) {
      const plan = allocateStagePlan(total, "2026-12-14", defaultWorkingCalendar());
      expect(plan.stages.reduce((sum, stage) => sum + Math.round(stage.percentage * 10), 0)).toBe(1000);
    }
    expect(allocateStagePlan(6, "2026-12-14", defaultWorkingCalendar()).stages.map(stage => stage.percentage)).toEqual([33.3, 16.7, 16.7, 33.3]);
  });
  it.each([0, 5, -1, 6.5, NaN, Infinity, 5841])("rejects invalid duration %s", value => {
    expect(() => allocateStagePlan(value, "2026-12-14", defaultWorkingCalendar())).toThrow();
  });
  it("advances a nonworking requested start through holidays and year boundaries", () => {
    const calendar = { ...defaultWorkingCalendar(), holidays: ["2026-12-28", "2026-12-29", "2027-01-01"] };
    const plan = allocateStagePlan(6, "2026-12-26", calendar);
    expect(plan.effectiveStartDate).toBe("2026-12-30");
    expect(plan.stages.map(stage => [stage.startDate, stage.endDate])).toEqual([
      ["2026-12-30", "2026-12-31"], ["2027-01-04", "2027-01-04"], ["2027-01-05", "2027-01-05"], ["2027-01-06", "2027-01-07"]
    ]);
    expect(workingDaysBetween("2026-12-26", "2027-01-08", calendar)).toBe(6);
  });
  it("supports alternative weekends and counts end-exclusive dates", () => {
    const calendar = { ...defaultWorkingCalendar(), excludedWeekdays: [5, 6] };
    expect(allocateStagePlan(6, "2026-12-11", calendar).effectiveStartDate).toBe("2026-12-13");
    expect(workingDaysBetween("2026-12-13", "2026-12-13", calendar)).toBe(0);
    expect(workingDaysBetween("2026-12-13", "2026-12-14", calendar)).toBe(1);
    expect(workingDaysBetween("2026-12-14", "2026-12-13", calendar)).toBe(0);
  });
  it("resolves local dates independently of UTC and daylight saving hours", () => {
    const at = new Date("2026-12-31T20:00:00.000Z");
    expect(localWorkingDate(at, "Asia/Kolkata")).toBe("2027-01-01");
    expect(localWorkingDate(at, "America/New_York")).toBe("2026-12-31");
    const calendar = { ...defaultWorkingCalendar(), timezone: "America/New_York", excludedWeekdays: [] };
    expect(workingDaysBetween("2026-03-07", "2026-03-10", calendar)).toBe(3);
  });
  it("rejects impossible dates, unusable weeks and duplicate calendar entries", () => {
    const base = { expectedVersion: 0, reason: "Annual policy", timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [] };
    for (const patch of [{ timezone: "Mars/Test" }, { excludedWeekdays: [0, 1, 2, 3, 4, 5, 6] }, { excludedWeekdays: [0, 0] }, { holidays: ["2026-02-30"] }, { holidays: ["2026-12-25", "2026-12-25"] }]) {
      expect(updateWorkingCalendarSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
    expect(() => allocateStagePlan(6, "2026-02-30", defaultWorkingCalendar())).toThrow();
    expect(() => allocateStagePlan(6, "9999-12-31", defaultWorkingCalendar())).toThrow();
  });
});
