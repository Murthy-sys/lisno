import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { DashboardHeadlineSparkline, DashboardHeadlineHistoryDetails, headlineSegments, headlineChange } from "./DashboardHeadlineSparkline";
import type { DashboardHeadlineHistory, HeadlineHistoryPoint } from "./superAdminDashboardApi";

function point(date: string, value: number | null): HeadlineHistoryPoint {
  return { date, observedAt: value === null ? null : `${date}T23:02:00.000Z`, partialDay: false, source: value === null ? "unavailable" : "observation", counts: { total: value, completed: value, active: value, onHold: value, liveOverdue: value }, reason: value === null ? "not_observed" : null };
}
function history(): DashboardHeadlineHistory {
  return { definitionVersion: 2, cadence: "hourly", window: { timezone: "UTC", partialFinalDay: false, current: { days: 7, startAt: "2026-12-08T00:00:00.000Z", endAt: "2026-12-15T00:00:00.000Z" }, previous: { days: 7, startAt: "2026-12-01T00:00:00.000Z", endAt: "2026-12-08T00:00:00.000Z" } }, current: Array.from({ length: 7 }, (_, i) => point(`2026-12-${String(i + 8).padStart(2, "0")}`, 4)), previous: Array.from({ length: 7 }, (_, i) => point(`2026-12-0${i + 1}`, 2)) };
}
describe("headline observation sparklines", () => {
  it("draws verified zero history flat and never bridges gaps", () => {
    const data = [point("2026-12-01", 0), point("2026-12-02", 0), point("2026-12-03", null), point("2026-12-04", 0)];
    const segments = headlineSegments(data, "total");
    expect(segments.map((segment) => segment.length)).toEqual([2, 1]);
    expect(segments.flat().map((p) => p.y)).toEqual([24, 24, 24]);
    expect(headlineSegments([data[0], data[3]], "total")).toHaveLength(2);
  });
  it("separates area fills and strokes around missing dates", () => {
    const data = history();
    data.current[1] = point("2026-12-09", 8);
    data.current[2] = point("2026-12-10", null);
    const { container } = render(<DashboardHeadlineSparkline history={data} metric="total" label="Total" />);
    const strokes = container.querySelectorAll("path[stroke]");
    expect(strokes).toHaveLength(2);
    expect(strokes[1].getAttribute("d")).toMatch(/^M50,42 /);
    expect(container.querySelectorAll('path[fill^="url"]')).toHaveLength(2);
  });
  it.each(["total", "completed", "active", "onHold", "liveOverdue"] as const)("uses %s counts independently", (metric) => {
    const data = history();
    data.current = [point("2026-12-08", null)];
    data.current[0].source = "observation";
    data.current[0].observedAt = "2026-12-08T23:00:00Z";
    data.current[0].counts[metric] = 0;
    const { container } = render(<DashboardHeadlineSparkline history={data} metric={metric} label={metric} />);
    expect(screen.getByRole("img")).toHaveAccessibleName(`${metric} history: 1 daily observations; history building. Exact values in history below.`);
    expect(container.querySelectorAll("circle")).toHaveLength(1);
    expect(container.querySelector("polyline")).toBeNull();
  });
  it("shows legacy and unavailable history without fabricated marks", () => {
    const { container } = render(<DashboardHeadlineSparkline metric="total" label="Total projects" />);
    expect(screen.getByText("History building")).toBeVisible();
    expect(container.querySelector("svg")).toBeNull();
  });
  it("reports unavailable metric history without turning null into zero", () => {
    const data = history();
    data.current.forEach((p) => { p.counts.total = null; });
    const { container } = render(<><DashboardHeadlineSparkline history={data} metric="total" label="Total" /><DashboardHeadlineHistoryDetails history={data} metric="total" label="Total" /></>);
    expect(screen.getByText("History unavailable")).toBeVisible();
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getAllByText("Source unavailable")).toHaveLength(7);
  });
  it("rejects mismatched hourly observation endpoints", () => {
    const data = history();
    data.current[6].observedAt = "2026-12-14T22:02:00.000Z";
    expect(headlineChange(data, "total", true)).toBeNull();
  });
  it("supports matched coverage only, comparison off, missing previous and zero baselines", () => {
    const data = history();
    expect(headlineChange(data, "total", true)).toBe("+100% vs previous period");
    expect(headlineChange(data, "total", false)).toBeNull();
    data.previous[2] = point("2026-12-03", null);
    expect(headlineChange(data, "total", true)).toBeNull();
    data.previous = history().previous.map((p) => point(p.date, 0));
    expect(headlineChange(data, "total", true)).toBe("Previous period ended at 0");
    data.current = data.current.map((p) => point(p.date, 0));
    expect(headlineChange(data, "total", true)).toBe("No change vs previous period");
    data.current[6].partialDay = true;
    expect(headlineChange(data, "total", true)).toBeNull();
    data.previous = [];
    expect(headlineChange(data, "total", true)).toBeNull();
  });
  it("makes exact UTC timestamps, gaps and partial days available by keyboard", async () => {
    const data = history();
    data.current = [point("2026-12-08", 4), point("2026-12-09", null)];
    data.current[0].partialDay = true;
    const { container } = render(<article><a href="/admin/dashboard">View projects</a><DashboardHeadlineHistoryDetails history={data} metric="total" label="Total projects" /></article>);
    const user = userEvent.setup();
    await user.tab(); await user.tab();
    expect(screen.getByText("History", { selector: "summary" })).toHaveFocus();
    await user.click(screen.getByText("History", { selector: "summary" }));
    expect(container.querySelector("details")).toHaveAttribute("open");
    expect(screen.getByRole("table", { name: "Total projects: daily observations" })).toBeVisible();
    expect(screen.getByText("2026-12-08 23:02:00.000 UTC (partial day)")).toBeVisible();
    expect(screen.getByText("Not observed")).toBeVisible();
    expect(container.querySelector("a details")).toBeNull();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
});
