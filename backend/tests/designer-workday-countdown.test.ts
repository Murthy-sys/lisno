import { describe, expect, it } from "vitest";
import type { DesignerAssignmentDesignTiming } from "../src/contracts/designer-assignment.js";
import { projectDesignWorkdayCountdown } from "../src/domain/designer-workday-countdown.js";

const hour = 3_600_000;
const timing: DesignerAssignmentDesignTiming = { duration: { workdays: 1, status: "tentative" }, timezone: "Asia/Kolkata" };
const accepted = "2026-12-04T06:30:00.000Z"; // Friday noon in Kolkata.
const countdown = (at: string, complete = false) => projectDesignWorkdayCountdown(accepted, timing, new Date(at), complete);

describe("Designer assignment workday countdown", () => {
  it("pauses at the project’s local Saturday and resumes on Monday", () => {
    expect(countdown("2026-12-04T17:30:00Z")).toMatchObject({
      status: "running", workdays: 1, tentative: true, remainingMs: 13 * hour, nextTransitionAt: "2026-12-04T18:30:00.000Z"
    });
    expect(countdown("2026-12-05T21:00:00Z")).toMatchObject({
      status: "paused", remainingMs: 12 * hour, nextTransitionAt: "2026-12-06T18:30:00.000Z"
    });
    expect(countdown("2026-12-07T00:30:00Z")).toMatchObject({
      status: "running", remainingMs: 6 * hour, nextTransitionAt: "2026-12-07T06:30:00.000Z"
    });
  });

  it("keeps the elapsed countdown consistent across a weekday daylight-saving change", () => {
    const jerusalem: DesignerAssignmentDesignTiming = {
      duration: { workdays: 3, status: "calculated" }, timezone: "Asia/Jerusalem"
    };
    const start = "2026-03-26T10:00:00.000Z";
    const friday = projectDesignWorkdayCountdown(start, jerusalem, new Date("2026-03-27T20:00:00Z"), false);
    const saturday = projectDesignWorkdayCountdown(start, jerusalem, new Date("2026-03-27T21:00:00Z"), false);
    expect(friday).toMatchObject({ status: "running", nextTransitionAt: "2026-03-27T21:00:00.000Z", remainingMs: 38 * hour });
    expect(saturday).toMatchObject({ status: "paused", remainingMs: 37 * hour });
  });

  it("reports overdue at expiry and complete after signoff", () => {
    expect(countdown("2026-12-07T06:30:00Z")).toMatchObject({ status: "overdue", remainingMs: 0, nextTransitionAt: null });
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
