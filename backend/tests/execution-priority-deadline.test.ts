import { describe, expect, it } from "vitest";
import { executionPriorityCutoff, executionPriorityStatus } from "../src/domain/execution-priority-deadline.js";

describe("execution priority deadlines", () => {
  const start = new Date("2026-11-27T08:30:10.250Z");
  it.each([
    ["p1", "2026-12-01T08:30:10.250Z"],
    ["p2", "2026-12-03T08:30:10.250Z"],
    ["p3", "2026-12-08T08:30:10.250Z"]
  ] as const)("counts %s working days across weekends", (priority, expected) => {
    expect(executionPriorityCutoff(start, priority, "Asia/Kolkata").toISOString()).toBe(expected);
  });
  it("preserves wall-clock time through a timezone offset change", () => {
    expect(executionPriorityCutoff(new Date("2026-03-06T16:00:00Z"), "p1", "America/New_York").toISOString()).toBe("2026-03-10T15:00:00.000Z");
  });
  it("treats the cutoff as exclusive", () => {
    const due = executionPriorityCutoff(start, "p1", "Asia/Kolkata");
    const justBefore = new Date(due.getTime() - 1);
    expect(executionPriorityStatus(due, null, justBefore)).toBe("on_track");
    expect(executionPriorityStatus(due, null, due)).toBe("overdue");
    expect(executionPriorityStatus(due, justBefore, due)).toBe("completed_on_time");
    expect(executionPriorityStatus(due, due, due)).toBe("completed_late");
  });
});
