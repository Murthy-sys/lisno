import { describe, expect, it } from "vitest";
import { projectExecutionDeadline } from "../src/services/execution-report-reviews.js";
const snapshot = { actualStartAt: "2026-10-01T00:00:00Z", executionTiming: { startedAt: "2026-10-01T00:00:00Z", calculatedDueAt: "2026-10-12T00:00:00Z", timezone: "Asia/Kolkata", duration: { status: "calculated", workdays: 8 } } };
describe("project execution deadline projection", () => {
  it("projects saved calculated and tentative dates without consulting line priority or commitment", () => {
    expect(projectExecutionDeadline(snapshot, "UTC")).toMatchObject({ date: "2026-10-12", status: "ready", timezone: "Asia/Kolkata", workdays: 8 });
    expect(projectExecutionDeadline({ ...snapshot, executionTiming: { ...snapshot.executionTiming, duration: { status: "tentative", workdays: 8 } } }, "UTC").status).toBe("tentative");
  });
  it("keeps missing and malformed snapshot data unavailable", () => {
    for (const timing of [null, {}, { ...snapshot.executionTiming, duration: null }, { ...snapshot.executionTiming, duration: { status: "calculated", workdays: NaN } }, { ...snapshot.executionTiming, timezone: "Invalid/Zone" }, { ...snapshot.executionTiming, startedAt: "2026-10-02" }, { ...snapshot.executionTiming, calculatedDueAt: "invalid" }]) {
      expect(projectExecutionDeadline({ ...snapshot, executionTiming: timing }, "UTC")).toMatchObject({ date: null, status: "unavailable" });
    }
  });
});
