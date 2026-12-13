import { describe, expect, it } from "vitest";
import type { DesignerAssignmentDesignTiming } from "../src/contracts/designer-assignment.js";
import { designerWeekendCalendar, designWorkdayCalendar, projectDesignWorkdayCountdown } from "../src/domain/designer-workday-countdown.js";

const hour = 3_600_000;
const timing: DesignerAssignmentDesignTiming = { duration: { workdays: 1, status: "tentative" }, timezone: "Asia/Kolkata" };
const accepted = "2026-12-04T06:30:00.000Z"; // Friday noon in Kolkata.
const countdown = (at: string, complete = false) => projectDesignWorkdayCountdown(accepted, timing, new Date(at), complete);

describe("Designer assignment workday countdown", () => {
  it("counts Saturday until 13:00 local and resumes at Monday midnight without losing time", () => {
    const start = "2026-12-05T07:00:00Z"; // Saturday 12:30 in Kolkata.
    const read = (at: string) => projectDesignWorkdayCountdown(start, timing, new Date(at), false);
    expect(read("2026-12-05T07:29:59Z")).toMatchObject({
      status: "running", workdays: 1, tentative: true, remainingMs: 23.5 * hour + 1000, nextTransitionAt: "2026-12-05T07:30:00.000Z"
    });
    for (const at of ["2026-12-05T07:30:00Z", "2026-12-06T18:29:59Z"]) {
      expect(read(at)).toMatchObject({ status: "paused", remainingMs: 23.5 * hour, nextTransitionAt: "2026-12-06T18:30:00.000Z" });
    }
    expect(read("2026-12-06T18:30:00Z")).toMatchObject({
      status: "running", remainingMs: 23.5 * hour, nextTransitionAt: "2026-12-07T18:00:00.000Z"
    });
    expect(read("2026-12-06T19:00:00Z").remainingMs).toBe(23 * hour);
  });

  it("advances and measures multiple weekends without changing the execution calendar", () => {
    const project = designWorkdayCalendar("Asia/Kolkata")!;
    const designer = designerWeekendCalendar("Asia/Kolkata")!;
    const start = Date.parse("2026-12-04T18:30:00Z"); // Local Saturday midnight.
    const end = Date.parse("2026-12-20T18:30:00Z"); // Monday after three weekends.
    expect(designer.elapsed(start, end)).toBe((10 * 24 + 3 * 13) * hour);
    expect(project.elapsed(start, end)).toBe(10 * 24 * hour);
    expect(designer.advance(start, 13 * hour)).toBe(start + 13 * hour);
    expect(designer.advance(start, (13 + 120 + 13 + 1) * hour)).toBe(Date.parse("2026-12-13T19:30:00Z"));
    expect(project.advance(start, hour)).toBe(Date.parse("2026-12-06T19:30:00Z"));
  });

  it("keeps the elapsed countdown consistent across a weekday daylight-saving change", () => {
    const jerusalem: DesignerAssignmentDesignTiming = {
      duration: { workdays: 3, status: "calculated" }, timezone: "Asia/Jerusalem"
    };
    const start = "2026-03-26T10:00:00.000Z";
    const friday = projectDesignWorkdayCountdown(start, jerusalem, new Date("2026-03-27T20:00:00Z"), false);
    const saturday = projectDesignWorkdayCountdown(start, jerusalem, new Date("2026-03-27T21:00:00Z"), false);
    expect(friday).toMatchObject({ status: "running", nextTransitionAt: "2026-03-28T10:00:00.000Z", remainingMs: 38 * hour });
    expect(saturday).toMatchObject({ status: "running", remainingMs: 37 * hour });
  });

  it("reports overdue at expiry and complete after signoff", () => {
    expect(countdown("2026-12-05T06:30:00Z")).toMatchObject({ status: "overdue", remainingMs: 0, nextTransitionAt: null });
    expect(countdown("2026-12-06T06:30:00Z").status).toBe("overdue");
    expect(countdown("2026-12-07T07:30:00Z", true)).toMatchObject({ status: "complete", workdays: 1, remainingMs: 0, nextTransitionAt: null });
  });

  it("preserves unavailable durations and pauses for weekend acceptance", () => {
    const now = new Date("2026-12-06T06:30:00Z");
    expect(projectDesignWorkdayCountdown(now.toISOString(), undefined, now, false)).toMatchObject({
      status: "unavailable", workdays: null
    });
    expect(projectDesignWorkdayCountdown(now.toISOString(), timing, now, false)).toMatchObject({
      status: "paused", remainingMs: 24 * hour, nextTransitionAt: "2026-12-06T18:30:00.000Z"
    });
  });
});
