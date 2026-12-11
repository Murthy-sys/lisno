import { ChartFigure } from "../../../components/charts";
import { DashboardDataChart } from "./DashboardDataChart";
import { DashboardChartHeadingIcon } from "./DashboardChartHeadingIcon";
import { overviewStageColor } from "./dashboardOverviewPalette";
import { chartDatasetTotal, formatChartValue, lifecycleDataset, periodActivityComparisonDataset, projectActivityDataset, type DashboardChartDataset } from "./dashboardChartData";
import { dashboardMetricUnavailableReason, isDashboardMetricUnavailable } from "./dashboardPresentation";
import type { SuperAdminDashboardOverview } from "./superAdminDashboardApi";

/** An unknown day makes that day's cumulative total and every subsequent total unknown. */
export function cumulativeCompletionDataset(data: SuperAdminDashboardOverview): DashboardChartDataset {
  const source = projectActivityDataset(data);
  const suppressed = isDashboardMetricUnavailable(data.dataQuality, "trends.projectsCompleted");
  let sum: number | null = 0;
  const rows = source.rows.map((row) => {
    const value = row.values[1];
    sum = suppressed || sum === null || value === null || value < 0 || !Number.isSafeInteger(value) || !Number.isSafeInteger(sum + value) ? null : sum + value;
    return { id: row.id, label: row.label, values: [sum] };
  });
  const missing = rows.some((row) => row.values[0] === null);
  const unavailableReason = suppressed ? dashboardMetricUnavailableReason(data.dataQuality, "trends.projectsCompleted") : rows.length > 0 && rows.every((row) => row.values[0] === null) ? "Daily completion history is incomplete; cumulative totals cannot be verified." : undefined;
  return {
    id: "dashboard-cumulative-completions", title: "Cumulative projects completed in selected period",
    subtitle: "Running total of recorded project completions, starting at zero for this period.",
    kind: "line", unit: "count", column: "Date (UTC)", area: true,
    series: [{ id: "cumulative-completed", label: "Projects completed" }], rows,
    unavailableReason,
    partialReason: missing ? "Cumulative totals are unavailable from the first missing completion day." : undefined,
    footnote: source.footnote
  };
}

export function CumulativeCompletionChart({ data }: { data: SuperAdminDashboardOverview }) {
  const dataset = cumulativeCompletionDataset(data);
  if (dataset.unavailableReason) return <ChartFigure title={dataset.title} subtitle={dataset.subtitle} table={{ caption: "Cumulative completion history", columns: ["Date", "Completed"], rows: [] }} unavailableReason={dataset.unavailableReason}>{null}</ChartFigure>;
  return <DashboardDataChart dataset={dataset} presentation="overview" />;
}

export function StageDistributionChart({ data }: { data: SuperAdminDashboardOverview }) {
  const dataset = lifecycleDataset(data);
  const total = chartDatasetTotal(dataset);
  const valid = total !== null && total >= 0 && dataset.rows.every((row) => row.values[0] !== null && row.values[0]! >= 0);
  return <ChartFigure
    title="Project distribution by stage" subtitle="Project count and share by current stage."
    headingIcon={<DashboardChartHeadingIcon kind="distribution" />}
    className="dashboard-reference-chart dashboard-reference-chart--distribution"
    table={{ caption: "Current project stage distribution", columns: ["Stage", "Projects", "Share"], rows: dataset.rows.map((row) => ({ header: row.label, cells: [formatChartValue(row.values[0], "count"), valid && total > 0 ? `${(row.values[0]! * 100 / total).toFixed(1)}%` : "Not available"] })) }}
    unavailableReason={!valid ? dataset.unavailableReason ?? dataset.partialReason ?? "Stage counts cannot be reconciled to the project total." : undefined}
    empty={valid && total === 0} emptyMessage="No projects in the current portfolio."
  >
    <div className="dashboard-stage-distribution" aria-hidden="true">
      {valid && total > 0 ? dataset.rows.filter((row) => row.values[0]! > 0).map((row) => {
        const share = row.values[0]! * 100 / total;
        return <span key={row.id} className="dashboard-stage-segment" data-stage={row.id} style={{ width: `${share}%`, background: overviewStageColor(row.id) }}>{share >= 4 ? <span className="dashboard-stage-segment__label">{Math.round(share)}%</span> : null}</span>;
      }) : null}
    </div>
    <ul className="dashboard-stage-legend">{dataset.rows.map((row) => <li key={row.id} data-stage={row.id}><span aria-hidden="true" style={{ background: overviewStageColor(row.id) }} /><span>{row.label} ({formatChartValue(row.values[0], "count")})</span></li>)}</ul>
  </ChartFigure>;
}

export function dashboardReferenceInsights(data: SuperAdminDashboardOverview, showComparison: boolean) {
  const comparison = periodActivityComparisonDataset(data, showComparison);
  const result = ["projects_created", "estimates_approved"].map((id) => {
    const row = comparison.rows.find((candidate) => candidate.id === id)!;
    const current = row.values[0];
    const previous = showComparison ? row.values[1] : null;
    const available = typeof current === "number" && current >= 0;
    const comparisonAvailable = available && typeof previous === "number" && previous >= 0;
    const delta = comparisonAvailable ? current - previous : null;
    const value = !available ? "Not available" : !showComparison ? String(current) : !comparisonAvailable ? String(current) : previous === 0 ? current === 0 ? "No change" : "New activity" : `${delta! > 0 ? "+" : ""}${Math.round(delta! / previous * 100)}%`;
    const detail = !available ? "Current-period count unavailable." : !showComparison ? `${current} in the selected period` : !comparisonAvailable ? "Previous-period count unavailable." : `${current} vs ${previous} in previous period`;
    return { id, label: row.label, value, detail, tone: delta !== null && delta > 0 ? "positive" : "neutral" };
  });
  const overdue = data.projects.liveOverdue;
  const available = !isDashboardMetricUnavailable(data.dataQuality, "projects.liveOverdue") && Number.isSafeInteger(overdue) && overdue >= 0;
  result.push({ id: "live_overdue", label: "Live overdue projects", value: available ? String(overdue) : "Not available", detail: available ? overdue === 0 ? "No current overdue deadlines" : "Current overdue deadlines" : "Current overdue count unavailable.", tone: available && overdue > 0 ? "danger" : "neutral" });
  return result;
}

export function DashboardKeyInsights({ data, showComparison }: { data: SuperAdminDashboardOverview; showComparison: boolean }) {
  return <section className="dashboard-key-insights" aria-label="Key insights"><h3><DashboardChartHeadingIcon kind="insights" />Key insights</h3><ul>{dashboardReferenceInsights(data, showComparison).map((item) => <li key={item.id} className="dashboard-insight" data-tone={item.tone}><strong>{item.value}</strong><span>{item.label}</span><small>{item.detail}</small></li>)}</ul></section>;
}
