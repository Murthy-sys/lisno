import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CumulativeCompletionChart, DashboardKeyInsights, StageDistributionChart, cumulativeCompletionDataset, dashboardReferenceInsights } from "./DashboardReferenceCharts";
import { DashboardDataChart, createDashboardDataChartOption } from "./DashboardDataChart";
import { periodActivityComparisonDataset } from "./dashboardChartData";
import { superAdminDashboardOverviewFixture } from "./dashboardFixtures";
import type { SuperAdminDashboardOverview } from "./superAdminDashboardApi";
import type { DashboardChartTheme } from "./echarts/types";
vi.mock("./echarts/DashboardEChart", () => ({ DashboardEChart: () => <div role="img" aria-label="Completion history chart" /> }));
const fixture = () => structuredClone(superAdminDashboardOverviewFixture) as SuperAdminDashboardOverview;
const completeDays = () => {
  const data = fixture();
  data.trends = Array.from({ length: 30 }, (_, i) => ({ ...data.trends[0], date: `2026-08-${String(i + 1).padStart(2, "0")}`, projectsCompleted: i === 2 ? 2 : i === 7 ? 3 : 0 }));
  return data;
};
const theme = { series: ["green", "gray"], status: {}, text: "black", mutedText: "gray", grid: "gray", surface: "white" } as unknown as DashboardChartTheme;

describe("reference dashboard analytics", () => {
  it("identifies previous-only bars when current observations are unavailable", () => {
    const dataset = periodActivityComparisonDataset(fixture(), true);
    dataset.rows = dataset.rows.map(row => ({ ...row, values: [null, 3] }));
    render(<DashboardDataChart dataset={dataset} presentation="overview" />);
    expect(screen.getByText("Previous period only. Current period unavailable.")).toBeVisible();
  });

  it("accumulates actual completion events without using current portfolio percentage", () => {
    const data = completeDays();
    data.projects.completed = 100;
    const rows = cumulativeCompletionDataset(data).rows;
    expect(rows[0].values).toEqual([0]);
    expect(rows[2].values).toEqual([2]);
    expect(rows[7].values).toEqual([5]);
    expect(rows.at(-1)?.values).toEqual([5]);
  });
  it("retains unknown cumulative totals after missing days and exposes a partial notice", () => {
    const data = completeDays();
    data.trends.splice(4, 1);
    const dataset = cumulativeCompletionDataset(data);
    expect(dataset.rows[3].values).toEqual([2]);
    expect(dataset.rows.slice(4).every((row) => row.values[0] === null)).toBe(true);
    render(<CumulativeCompletionChart data={data} />);
    expect(screen.getByText(/Cumulative totals are unavailable from the first missing/, { selector: "figcaption" })).toBeVisible();
  });
  it("does not suppress completions when only creation history is unavailable", () => {
    const data = completeDays();
    data.dataQuality.unavailableMetricKeys = ["trends.projectsCreated"];
    expect(cumulativeCompletionDataset(data).rows.at(-1)?.values).toEqual([5]);
    data.dataQuality.unavailableMetricKeys = ["trends.projectsCompleted"];
    expect(cumulativeCompletionDataset(data).rows.every((row) => row.values[0] === null)).toBe(true);
  });
  it("shows reconciled unequal stage values in an accessible table", async () => {
    const data = fixture();
    Object.assign(data.projects, { total: 10, planning: 6, active: 3, onHold: 0, completed: 1 });
    render(<StageDistributionChart data={data} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Show values" }));
    expect(screen.getByRole("cell", { name: "60.0%" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "30.0%" })).toBeVisible();
  });
  it("keeps tiny nonzero segments proportional and zero stages in the legend", () => {
    const data = fixture();
    Object.assign(data.projects, { total: 200, planning: 159, active: 40, onHold: 0, completed: 1 });
    const { container } = render(<StageDistributionChart data={data} />);
    const completed = container.querySelector('.dashboard-stage-segment[data-stage="completed"]');
    expect(completed).toHaveStyle({ width: "0.5%" });
    expect(completed).toBeEmptyDOMElement();
    expect(screen.getByText("On hold (0)")).toBeVisible();
  });
  it("opens the matching detail with a focus origin and keeps unavailable insights static", async () => {
    const data = fixture(), activate = vi.fn(), user = userEvent.setup();
    data.comparison!.metrics.projects_created.currentStatus = "unavailable";
    data.comparison!.metrics.estimates_approved.currentStatus = "available";
    data.comparison!.metrics.estimates_approved.current = 14;
    render(<DashboardKeyInsights data={data} showComparison onActivate={activate} />);
    expect(screen.queryByRole("button", { name: /Projects created/ })).toBeNull();
    const estimates = screen.getByRole("button", { name: /Estimates approved/ });
    await user.tab();
    expect(estimates).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(activate).toHaveBeenCalledWith({ tab: "estimation", moduleStatus: "client_approved" }, estimates.id);
    const risk = screen.getByRole("button", { name: /Live overdue projects/ });
    await user.click(risk);
    expect(activate).toHaveBeenCalledWith({ tab: "risk", riskFactor: "schedule", sort: "deadline_asc" }, risk.id);
  });
  it("does not manufacture shares from inconsistent totals", () => {
    const data = fixture();
    data.projects.total = 999;
    render(<StageDistributionChart data={data} />);
    expect(screen.getByText(/Category values do not reconcile/)).toBeVisible();
    expect(document.querySelector(".dashboard-stage-segment")).toBeNull();
  });
  it("handles zero comparison denominators and comparison disabled", () => {
    const data = fixture();
    Object.assign(data.comparison!.metrics.projects_created, { current: 4, previous: 0, currentStatus: "available", previousStatus: "available" });
    expect(dashboardReferenceInsights(data, true)[0]).toMatchObject({ value: "New activity", detail: "4 vs 0 in previous period" });
    expect(dashboardReferenceInsights(data, false)[0]).toMatchObject({ value: "4", detail: "4 in the selected period" });
    data.comparison!.metrics.projects_created.previousStatus = "unavailable";
    expect(dashboardReferenceInsights(data, true)[0].detail).toBe("Previous-period count unavailable.");
  });
  it("changes only opted-in bar orientation and keeps stable categories", () => {
    const dataset = periodActivityComparisonDataset(fixture());
    const standard = createDashboardDataChartOption(dataset, theme) as { xAxis: { type: string }; yAxis: { type: string } };
    const reference = createDashboardDataChartOption(dataset, theme, "overview") as { xAxis: { type: string; data: string[] }; yAxis: { type: string } };
    expect(standard.xAxis.type).toBe("value");
    expect(reference.xAxis.type).toBe("category");
    expect(reference.yAxis.type).toBe("value");
    expect(reference.xAxis.data).toEqual(dataset.rows.map((row) => row.id));
  });
});
