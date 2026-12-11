import { describe, expect, it, vi } from "vitest";
import { createSuperAdminDashboardService } from "../src/services/super-admin-dashboard.service.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { dashboardComparisonWindow } from "../src/domain/super-admin-dashboard.js";
import { dashboardHeadlineHistory } from "../src/domain/dashboard-headline-history.js";
import { createDashboardHeadlineHistoryScheduler } from "../src/services/dashboard-history-scheduler.js";

const at = "2026-12-11T12:20:00.000Z";
describe("headline observations", () => {
  it("keeps overview reads read-only and degrades failed history independently", async () => {
    const repo = createMemoryRepository();
    const collect = vi.spyOn(repo, "collectDashboardHeadlineObservation");
    const actor = (await repo.findUserById("user-super-admin"))!;
    const service = createSuperAdminDashboardService(repo, () => new Date(at));
    const overview = await service.overview(actor, 7);
    expect(overview.headlineHistory!.current.every(point => point.reason === "not_observed")).toBe(true);
    expect(collect).not.toHaveBeenCalled();
    vi.spyOn(repo, "listDashboardHeadlineObservations").mockRejectedValueOnce(new Error("storage unavailable"));
    const unavailable = await service.overview(actor, 7);
    expect(unavailable.projects).toEqual(overview.projects);
    expect(unavailable.headlineHistory!.current.every(point => point.reason === "source_unavailable" && point.counts.total === null)).toBe(true);
  });

  it("reconciles five canonical counts and preserves first concurrent observation", async () => {
    const seed = structuredClone(demoSeedData);
    seed.projects[0]!.status = "active"; seed.projects[0]!.plannedEndAt = "2026-12-10T00:00:00.000Z";
    seed.projects[1]!.status = "completed"; seed.projects[1]!.plannedEndAt = "2026-12-01T00:00:00.000Z";
    const repo = createMemoryRepository(seed);
    await Promise.all([repo.collectDashboardHeadlineObservation(at), repo.collectDashboardHeadlineObservation("2026-12-11T12:50:00.000Z")]);
    const rows = await repo.listDashboardHeadlineObservations("2026-12-01T00:00:00.000Z", at);
    expect(rows).toHaveLength(1); expect(rows[0]!.observedAt).toBe(at);
    const overview = await repo.readSuperAdminDashboardOverview({ observedAt: at, startAt: "2026-12-05T00:00:00.000Z", endAt: at, periodDays: 7 });
    for (const key of ["total", "completed", "active", "onHold", "liveOverdue"] as const) expect(rows[0]!.counts[key]).toBe(overview.projects[key]);
    const history = dashboardHeadlineHistory(dashboardComparisonWindow(new Date(at), 7), rows);
    expect(history.current).toHaveLength(7); expect(history.current[0]!.counts.total).toBeNull();
    expect(history.previous.every(point => point.reason === "not_observed")).toBe(true);
    expect(history.current.at(-1)).toMatchObject({ observedAt: at, partialDay: true, source: "observation" });
  });
  it("retains real zeros, latest daily timestamp, missed days and previous elapsed cutoff", async () => {
    const seed = structuredClone(demoSeedData); seed.projects = [];
    const repo = createMemoryRepository(seed);
    for (const time of ["2026-12-04T12:00:00.000Z", "2026-12-04T13:00:00.000Z", "2026-12-09T10:00:00.000Z", "2026-12-09T11:00:00.000Z"]) await repo.collectDashboardHeadlineObservation(time);
    const rows = await repo.listDashboardHeadlineObservations("2026-11-28T00:00:00.000Z", at);
    const history = dashboardHeadlineHistory(dashboardComparisonWindow(new Date(at), 7), rows);
    expect(history.previous.at(-1)!.observedAt).toBe("2026-12-04T12:00:00.000Z");
    expect(history.current[4]!.observedAt).toBe("2026-12-09T11:00:00.000Z");
    expect(history.current[4]!.counts.total).toBe(0); expect(history.current[5]!.counts.total).toBeNull();
  });
  it("collects on hourly timers, preserves delayed-run gaps, and stops during a recurring collection", async () => {
    vi.useFakeTimers();
    const repo = createMemoryRepository();
    let observedAt = new Date(at);
    const collect = vi.spyOn(repo, "collectDashboardHeadlineObservation");
    const scheduler = createDashboardHeadlineHistoryScheduler({ repository: repo, now: () => observedAt });
    try {
      await scheduler.start();
      expect(collect.mock.calls).toEqual([[at]]);
      await vi.advanceTimersByTimeAsync(39 * 60_000);
      expect(collect).toHaveBeenCalledTimes(1);
      observedAt = new Date("2026-12-11T13:00:00.000Z");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(collect).toHaveBeenLastCalledWith(observedAt.toISOString());
      expect(collect).toHaveBeenCalledTimes(2);

      // A suspended process resumes after missing several wall-clock collection slots.
      observedAt = new Date("2026-12-11T16:15:00.000Z");
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(collect).toHaveBeenCalledTimes(3);
      const rows = await repo.listDashboardHeadlineObservations(at, observedAt.toISOString());
      expect(rows.map(row => row.observedAt)).toEqual([at, "2026-12-11T13:00:00.000Z", "2026-12-11T16:15:00.000Z"]);
      expect(rows.map(row => row.slot)).toEqual(["2026-12-11T12:00:00.000Z", "2026-12-11T13:00:00.000Z", "2026-12-11T16:00:00.000Z"]);

      let release!: () => void;
      collect.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
      observedAt = new Date("2026-12-11T17:00:00.000Z");
      await vi.advanceTimersByTimeAsync(45 * 60_000);
      expect(collect).toHaveBeenCalledTimes(4);
      expect(collect).toHaveBeenLastCalledWith(observedAt.toISOString());
      let stopped = false;
      const stop = scheduler.stop().then(() => { stopped = true; });
      await Promise.resolve();
      expect(stopped).toBe(false);
      await vi.advanceTimersByTimeAsync(2 * 3_600_000);
      expect(collect).toHaveBeenCalledTimes(4);
      release(); await stop;
      expect(stopped).toBe(true);
      await vi.advanceTimersByTimeAsync(2 * 3_600_000);
      expect(collect).toHaveBeenCalledTimes(4);
      expect(vi.getTimerCount()).toBe(0);
    } finally { await scheduler.stop(); vi.useRealTimers(); }
  });
  it("starts immediately, avoids overlap, reports errors, and awaits shutdown", async () => {
    vi.useFakeTimers();
    try {
      const repo = createMemoryRepository(); let release!: () => void;
      const collect = vi.spyOn(repo, "collectDashboardHeadlineObservation").mockImplementation(() => new Promise<void>(resolve => { release = resolve; }));
      const onError = vi.fn(); const scheduler = createDashboardHeadlineHistoryScheduler({ repository: repo, now: () => new Date(at), onError });
      const start = scheduler.start(); await Promise.resolve();
      const duplicate = scheduler.runOnce(); expect(collect).toHaveBeenCalledTimes(1);
      let stopped = false; const stop = scheduler.stop().then(() => { stopped = true; });
      await Promise.resolve(); expect(stopped).toBe(false); release(); await Promise.all([start, duplicate, stop]);
      await vi.advanceTimersByTimeAsync(7_200_000); expect(collect).toHaveBeenCalledTimes(1);
      collect.mockRejectedValueOnce(new Error("private source details")); await scheduler.runOnce(); expect(onError).toHaveBeenCalledWith();
    } finally { vi.useRealTimers(); }
  });
});
