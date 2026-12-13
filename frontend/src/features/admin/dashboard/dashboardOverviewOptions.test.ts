import { describe, expect, it } from "vitest";
import { createDashboardDataChartOption } from "./DashboardDataChart";
import { lifecycleDataset, periodActivityComparisonDataset, projectActivityDataset } from "./dashboardChartData";
import { cumulativeCompletionDataset } from "./DashboardReferenceCharts";
import { superAdminDashboardOverviewFixture } from "./dashboardFixtures";
import { OVERVIEW_COLORS, overviewSeriesColor, overviewStageColor } from "./dashboardOverviewPalette";
import type { DashboardChartTheme } from "./echarts/types";
const theme = { series: ["#123456", "#654321"], status: {}, text: "#172d20", mutedText: "#555", grid: "#ddd", surface: "#fff" } as unknown as DashboardChartTheme;
const fixture = () => structuredClone(superAdminDashboardOverviewFixture);
const options = (dataset: Parameters<typeof createDashboardDataChartOption>[0], overview = true) => createDashboardDataChartOption(dataset, theme, overview ? "overview" : undefined) as any;
describe("overview reference chart options", () => {
  it("uses stable colors when unavailable series or stages are omitted", () => {
    expect(overviewSeriesColor("dashboard-period-activity", "previous-period")).toBe(OVERVIEW_COLORS.sage);
    expect(overviewSeriesColor("dashboard-project-activity", "completed")).toBe(OVERVIEW_COLORS.gold);
    const data = lifecycleDataset(fixture());
    data.rows = data.rows.filter((row) => row.id === "active");
    data.total = data.rows[0].values[0];
    expect(options(data).series[0].data[0].itemStyle.color).toBe(OVERVIEW_COLORS.gold);
    expect(overviewStageColor("completed")).toBe(OVERVIEW_COLORS.green);
  });
  it("adds solid monotone curves and area fades without bridging gaps or changing defaults", () => {
    const data = projectActivityDataset(fixture());
    data.rows[2].values = [null, null];
    const option = options(data);
    expect(option.series[0]).toMatchObject({ smooth: 0.4, smoothMonotone: "x", connectNulls: false, symbolSize: 8, showAllSymbol: true });
    expect(option.series[0].data[2].value).toBeNull();
    expect(option.series[0].itemStyle).toMatchObject({ color: OVERVIEW_COLORS.olive, borderColor: "#fff" });
    expect(option.series[1].lineStyle.type).toBeUndefined();
    expect(option.series[1].areaStyle.color.colorStops[0].color).toBe(`${OVERVIEW_COLORS.gold}70`);
    expect(options(data, false).series[0].smooth).toBe(false);
    expect(options(data, false).series[1].lineStyle.type).toBe("dashed");
  });
  it("keeps isolated points and annotates a single observed value per edge", () => {
    const data = projectActivityDataset(fixture());
    data.rows = [[2, 2], [null, null], [0, null], [null, null], [1, 8]].map((values, i) => ({
      id: String(i), label: String(i), values
    }));
    const [created, completed] = options(data).series;
    expect(created.data[0].label.formatter).toBe("2");
    expect(completed.data[0].label).toBeUndefined();
    expect(created.data[2].symbolSize).toBeGreaterThan(0);
    expect(created.data[4].label).toBeUndefined();
    expect(completed.data[4].label.formatter).toBe("8");
    expect(completed.data[4].label.backgroundColor).toBe(overviewSeriesColor(data.id, "completed"));
    data.rows = [data.rows[0]];
    expect(options(data).series.filter((series: any) => series.data[0].label)).toHaveLength(1);
  });
  it("labels truthful donut shares and omits zero or tiny labels", () => {
    const data = fixture();
    Object.assign(data.projects, { total: 100, planning: 60, active: 35, onHold: 0, completed: 5 });
    const series = options(lifecycleDataset(data)).series[0];
    expect(series.minAngle).toBe(0);
    expect(series.radius).toEqual(["51%", "96%"]);
    expect(series.label.formatter({ value: 60 })).toBe("60%");
    expect(series.label.formatter({ value: 5 })).toBe("5%");
    expect(series.label.formatter({ value: 0 })).toBe("");
    expect(series.label.formatter({ value: 1 })).toBe("");
    data.projects.total = 200;
    expect(options(lifecycleDataset(data)).series[0].label.show).toBe(false);
  });
  it("uses themed grouped bars with headroom and labels with comparison off", () => {
    const option = options(periodActivityComparisonDataset(fixture()));
    expect(option.series[0].data[0].itemStyle.color).toBe(OVERVIEW_COLORS.olive);
    expect(option.series[1].data[0].itemStyle.color).toBe(OVERVIEW_COLORS.sage);
    expect(option.yAxis.max({ max: 12 })).toBeGreaterThan(12);
    expect(option.media[0].option.xAxis.axisLabel.formatter("design_plans_approved", 3)).toBe("Plans\napproved");
    expect(option.media[1].option.xAxis.axisLabel.formatter("design_plans_approved", 3)).toBe("Design\nplans\napproved");
    expect(options(periodActivityComparisonDataset(fixture(), false)).series[0].label.show).toBe(true);
    const previousOnly = periodActivityComparisonDataset(fixture());
    previousOnly.series = [previousOnly.series[1]];
    previousOnly.rows = previousOnly.rows.map((row) => ({ ...row, values: [row.values[1]] }));
    expect(options(previousOnly).series[0].data[0].itemStyle.color).toBe(OVERVIEW_COLORS.sage);
  });
  it("labels only a known final cumulative observation", () => {
    const data = cumulativeCompletionDataset(fixture());
    data.rows = [{ id: "2026-08-01", label: "1 Aug", values: [2] }, { id: "2026-08-02", label: "2 Aug", values: [3] }];
    data.unavailableReason = undefined;
    data.partialReason = undefined;
    expect(options(data).series[0].itemStyle.color).toBe(OVERVIEW_COLORS.teal);
    expect(options(data).series[0].data[1].label.formatter).toBe("3");
    data.rows[1].values = [null];
    expect(options(data).series[0].data.every((datum: { label?: unknown }) => !datum.label)).toBe(true);
    data.rows[1].values = [0];
    expect(options(data).series[0].data[1].label.formatter).toBe("0");
  });
});
