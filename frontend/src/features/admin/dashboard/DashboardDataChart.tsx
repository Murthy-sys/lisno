import { useState } from "react";
import { budgetChartOption } from "./budgetChartOption";
import { ChartFigure, type ChartLegendEntry } from "../../../components/charts";
import { chartDatasetTable, chartDatasetTotal, formatChartValue, getVisibleDashboardChartDataset, type DashboardChartDataset } from "./dashboardChartData";
import { DashboardChartHeadingIcon } from "./DashboardChartHeadingIcon";
import { overviewChartKind, overviewSeriesColor, overviewStageColor } from "./dashboardOverviewPalette";
import { DashboardEChart } from "./echarts/DashboardEChart";
import type { DashboardChartTheme, DashboardEChartOption } from "./echarts/types";

const shortNumber = (value: number, unit: DashboardChartDataset["unit"]) => unit === "bps" ? `${value / 100}%` : new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1, ...(unit === "paise" ? { style: "currency", currency: "INR" } : {}) }).format(unit === "paise" ? value / 100 : value);
const seriesColor = (dataset: DashboardChartDataset, theme: Readonly<DashboardChartTheme>, index: number, overview = false) => overview ? overviewSeriesColor(dataset.id, dataset.series[index]?.id ?? "") : dataset.id === "dashboard-period-activity" && dataset.series[index]?.id === "previous-period" ? "#aec8b6" : theme.series[index % theme.series.length];
const rowColor = (dataset: DashboardChartDataset, theme: Readonly<DashboardChartTheme>, index: number, overview = false) => {
  if (overview && dataset.id === "dashboard-project-status") return overviewStageColor(dataset.rows[index].id);
  const status = dataset.rows[index]?.status;
  return status ? theme.status[status] : dataset.kind === "donut" ? theme.series[index % theme.series.length] : theme.series[0];
};

// The Overview palette uses six-digit hex colors. Select the higher-contrast ink
// so that both pale gold and deep olive segments can carry their own values.
function labelInk(fill: string) {
  const channels = [1, 3, 5].map(start => parseInt(fill.slice(start, start + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? "#11170a" : "#fff";
}

function overviewPoint(dataset: DashboardChartDataset, index: number, seriesIndex: number, color: string) {
  const { rows, unit } = dataset;
  const row = rows[index];
  const value = row.values[seriesIndex];
  if (value === null) return {};
  const first = index === 0;
  const last = index === rows.length - 1;
  // Keep isolated observations visible when either side of a gap is missing.
  const isolated = rows[index - 1]?.values[seriesIndex] == null && rows[index + 1]?.values[seriesIndex] == null;
  const marker = { symbolSize: first || last ? 9 : isolated ? 7 : 0 };
  if (!last && !(first && dataset.id === "dashboard-project-activity")) return marker;
  // At shared endpoints only the highest observation gets a callout. Every
  // series remains available in the axis tooltip and the exact values table.
  const highest = Math.max(...row.values.map(amount => amount ?? -Infinity));
  if (seriesIndex !== row.values.indexOf(highest)) return marker;
  return {
    ...marker,
    label: {
      show: true, position: "top", align: first && !last ? "left" : "right",
      distance: 5, padding: [4, 6], fontSize: 12, fontWeight: 700,
      color: labelInk(color), backgroundColor: color, borderRadius: 3,
      formatter: shortNumber(value, unit)
    }
  };
}

const compactEvents: Record<string, string> = {
  projects_created: "Projects\ncreated",
  projects_completed: "Projects\nfinished",
  estimates_approved: "Quotes\napproved",
  design_plans_approved: "Plans\napproved",
  execution_tasks_completed: "Tasks\nfinished"
};

export function createDashboardDataChartOption(dataset: DashboardChartDataset, theme: Readonly<DashboardChartTheme>, presentation?: "overview"): DashboardEChartOption {
  const overview = presentation === "overview";
  const cumulative = overview && dataset.id === "dashboard-cumulative-completions";
  const total = chartDatasetTotal(dataset);
  const verticalBars = overview && dataset.kind === "bar";
  const hasNegative = dataset.rows.some((row) => row.values.some((value) => value !== null && value < 0));
  const kind = dataset.kind === "donut" && hasNegative ? "bar" : dataset.kind;
  const tooltip = {
    trigger: kind === "line" ? "axis" : "item",
    backgroundColor: theme.surface, borderColor: theme.grid, borderWidth: 1,
    textStyle: { color: theme.text, fontSize: 12 },
    formatter: (params: unknown) => {
      const entries = Array.isArray(params) ? params : [params];
      return entries.map((entry) => {
        const item = entry as { dataIndex?: number; seriesIndex?: number };
        const row = dataset.rows[item.dataIndex ?? 0];
        const series = dataset.series[item.seriesIndex ?? 0];
        return row && series ? `${row.label}\n${kind === "line" || verticalBars || dataset.series.length > 1 ? `${series.label}: ` : ""}${formatChartValue(row.values[item.seriesIndex ?? 0] ?? null, dataset.unit)}${row.context ? `\n${row.context}` : ""}` : "Not available";
      }).join("\n");
    }
  };
  const base = { animation: false, tooltip };
  if (overview && dataset.id === "dashboard-budget-history") return { ...base, ...budgetChartOption(dataset) } as DashboardEChartOption;
  if (kind === "donut") return {
    ...base,
    series: [{
      id: dataset.series[0].id, name: dataset.title, type: "pie", radius: overview ? ["51%", "96%"] : ["61%", "83%"], center: ["50%", "50%"],
      stillShowZeroSum: false, minAngle: 0, label: { show: overview && total !== null && total > 0, position: "inside", fontSize: overview ? 12 : 10, fontWeight: 700, color: "#fff", textBorderColor: "rgba(0,0,0,0.35)", textBorderWidth: 2, formatter: (params: { value?: number }) => total && typeof params.value === "number" && params.value > 0 && params.value / total >= 0.045 ? `${Math.round(params.value / total * 100)}%` : "" }, labelLayout: { hideOverlap: true }, labelLine: { show: false },
      itemStyle: { borderColor: theme.surface, borderWidth: overview ? 1 : 2, borderRadius: 0 },
      emphasis: { scale: false, label: { show: false } },
      data: dataset.rows.map((row, index) => ({ id: row.id, name: row.label, groupId: row.metricKey ?? row.id, value: row.values[0], itemStyle: { color: rowColor(dataset, theme, index, overview) }, ...(overview ? { label: { color: labelInk(overviewStageColor(row.id)), textBorderWidth: 0 } } : {}) }))
    }]
  } as DashboardEChartOption;

  const valueAxis = {
    type: "value", min: hasNegative ? undefined : 0,
    ...(dataset.unit === "bps" ? { max: Math.max(10_000, ...dataset.rows.flatMap((row) => row.values.map((value) => value ?? 0))) } : {}),
    ...(dataset.unit === "count" ? { minInterval: 1 } : {}),
    ...(overview ? { splitNumber: verticalBars ? 5 : 3, max: (extent: { max: number }) => Math.max(1, Math.ceil(extent.max * 1.1)) } : {}),
    axisLine: { show: false }, axisTick: { show: false },
    splitLine: { lineStyle: { color: theme.grid, type: overview ? "solid" : "dashed", opacity: overview ? 0.65 : 1 } },
    axisLabel: { color: theme.mutedText, fontSize: overview ? 11 : 10, formatter: (value: number) => shortNumber(value, dataset.unit) }
  };
  const categoryLabel = (_value: string, index: number) => verticalBars
    ? dataset.rows[index].label.replaceAll(" ", "\n")
    : dataset.rows[index].label.replace(/ \d{4}$/, "");
  return {
    ...base,
    ...(verticalBars ? { media: [
      { query: { maxWidth: 390 }, option: { xAxis: { axisLabel: {
        fontSize: 10,
        formatter: (id: string, index: number) => compactEvents[id] ?? categoryLabel(id, index)
      } } } },
      { option: { xAxis: { axisLabel: { fontSize: 11, formatter: categoryLabel } } } }
    ] } : {}),
    grid: { left: overview ? 4 : 8, right: verticalBars ? 4 : 16, top: overview && kind === "line" ? 28 : 18, bottom: 8, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    xAxis: kind === "bar" && !verticalBars ? valueAxis : {
      type: "category", boundaryGap: verticalBars, data: dataset.rows.map((row) => row.id),
      axisLine: { lineStyle: { color: theme.grid } }, axisTick: { show: false },
      axisLabel: { color: overview ? theme.text : theme.mutedText, fontSize: overview ? 11 : 10, lineHeight: overview ? 13 : undefined, hideOverlap: true, interval: verticalBars ? 0 : "auto", formatter: categoryLabel }
    },
    yAxis: kind === "line" || verticalBars ? valueAxis : {
      type: "category", inverse: true, data: dataset.rows.map((row) => row.label),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: theme.text, fontSize: 10, width: 130, overflow: "truncate" }
    },
    series: dataset.series.map((series, seriesIndex) => ({
      id: series.id, name: series.label, type: kind, animation: false,
      ...(kind === "line" ? {
        smooth: overview && !cumulative ? 0.4 : false, smoothMonotone: overview ? "x" : undefined, connectNulls: false, symbol: "circle", symbolSize: overview ? 8 : 5, showSymbol: overview || dataset.rows.length < 32, showAllSymbol: overview ? true : undefined,
        lineStyle: { color: seriesColor(dataset, theme, seriesIndex, overview), width: seriesIndex === 0 ? 2.8 : 2, ...(!overview && dataset.area && seriesIndex > 0 ? { type: "dashed" } : {}) },
        itemStyle: { color: seriesColor(dataset, theme, seriesIndex, overview), ...(overview ? { borderColor: theme.surface, borderWidth: 1.5 } : {}) },
        ...((dataset.area && (overview || seriesIndex === 0)) || (dataset.unit === "paise" && dataset.series.length === 1) ? { areaStyle: { color: overview ? { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${seriesColor(dataset, theme, seriesIndex, overview)}70` }, { offset: 1, color: `${seriesColor(dataset, theme, seriesIndex, overview)}05` }] } : seriesColor(dataset, theme, seriesIndex, overview), opacity: overview ? 1 : 0.16 } } : {})
      } : { barMaxWidth: overview ? 42 : 18, barGap: overview ? "12%" : "20%", itemStyle: { borderRadius: overview ? [3, 3, 0, 0] : 0 }, label: { show: overview || dataset.series.length > 1, position: verticalBars ? "top" : "right", color: theme.text, fontSize: overview ? 12 : 10, fontWeight: overview ? 600 : undefined, formatter: (params: { value?: number | null }) => typeof params.value === "number" ? shortNumber(params.value, dataset.unit) : "" } }),
      emphasis: { scale: false },
      data: dataset.rows.map((row, index) => ({
        id: row.id, name: row.id, groupId: row.metricKey ?? row.id, value: row.values[seriesIndex],
        ...(overview && kind === "line" ? overviewPoint(dataset, index, seriesIndex, seriesColor(dataset, theme, seriesIndex, overview)) : {}),
        ...(kind === "bar" ? { itemStyle: { color: (overview && dataset.id === "dashboard-period-activity") || dataset.series.length > 1
          ? seriesColor(dataset, theme, seriesIndex, overview)
          : rowColor(dataset, theme, index, overview) } } : {})
      }))
    }))
  } as DashboardEChartOption;
}

export function DashboardDataChart({ dataset: source, onActivate, plotHeight, presentation }: { dataset: DashboardChartDataset; onActivate?: (id: string) => void; plotHeight?: number; presentation?: "overview" }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = getVisibleDashboardChartDataset(source);
  const dataset = visible && presentation === "overview" ? { ...visible, partialReason: source.partialReason } : visible;
  if (!dataset) return null;
  const omitted = presentation === "overview" && dataset.series.length === 1
    ? source.series.find(series => series.id !== dataset.series[0].id)
    : undefined;
  const selectedRow = dataset.rows.find((row) => row.id === selectedId);
  const table = chartDatasetTable(dataset);
  const total = chartDatasetTotal(dataset);
  const isDonut = dataset.kind === "donut";
  const empty = dataset.rows.length === 0 || (isDonut && !dataset.partialReason && dataset.rows.every((row) => row.values[0] === 0));
  const hasNegative = dataset.rows.some((row) => row.values.some((value) => value !== null && value < 0));
  const overview = presentation === "overview";
  const legend: ChartLegendEntry[] = isDonut ? dataset.rows.map((row, index) => ({
    label: row.label, color: overview ? overviewStageColor(row.id) : row.status ? `var(--chart-status-${row.status})` : `var(--chart-series-${index + 1})`,
    value: `${formatChartValue(row.values[0], dataset.unit)}${total !== null && total > 0 && row.values[0] !== null ? ` · ${(row.values[0] / total * 100).toFixed(1)}%` : ""}`
  })) : dataset.series.map((series, index) => ({ label: series.label, color: overview ? overviewSeriesColor(dataset.id, series.id) : dataset.id === "dashboard-period-activity" && series.id === "previous-period" ? "#aec8b6" : `var(--chart-series-${index + 1})`, mark: overview && dataset.kind === "bar" ? "swatch" as const : "line" as const }));
  const interactionItems = dataset.rows.flatMap((row, dataIndex) => dataset.series.flatMap((series, seriesIndex) => row.values[seriesIndex] === null ? [] : [{
    id: dataset.series.length === 1 ? row.id : `${series.id}-${row.id}`,
    rowId: row.id, seriesId: series.id, dataIndex,
    announcement: `${row.label}, ${series.label}, ${formatChartValue(row.values[seriesIndex], dataset.unit)}${row.context ? `. ${row.context}` : ""}`
  }]));
  const height = plotHeight ?? (presentation === "overview" ? 210 : undefined) ?? (isDonut ? 266 : dataset.kind === "bar" ? Math.max(150, dataset.rows.length * (dataset.series.length > 1 ? 48 : 34) + 54) : 260);
  return <ChartFigure
    title={dataset.title}
    headingIcon={overview ? <DashboardChartHeadingIcon kind={dataset.id === "dashboard-project-status" ? "stage" : dataset.id === "dashboard-period-activity" ? "comparison" : dataset.id === "dashboard-cumulative-completions" ? "cumulative" : "activity"} /> : undefined}
    subtitle={omitted ? `${dataset.series[0].label} only. ${omitted.label} unavailable.` : dataset.subtitle}
    actions={dataset.totalLabel && !(overview && isDonut && total !== null && total > 0) ? <span className="dashboard-chart-total"><span>{dataset.totalLabel}</span><strong>{formatChartValue(dataset.total ?? null, dataset.unit)}</strong></span> : undefined}
    legend={isDonut ? undefined : legend}
    table={{ caption: `${dataset.title}: exact values.`, columns: table.columns, rows: table.rows.map((row) => ({ header: String(row[0]), cells: row.slice(1).map((value, index) => value === null ? "Not available" : typeof value === "number" && index < dataset.series.length ? formatChartValue(dataset.unit === "count" ? value : value * 100, dataset.unit) : typeof value === "number" && table.columns[index + 1] === "Share (%)" ? `${value}%` : value) })) }}
    unavailableReason={dataset.unavailableReason}
    empty={empty}
    emptyMessage={isDonut ? "No recorded entries in this population yet." : "No dated observations in the selected period."}
    footnote={[dataset.footnote, dataset.partialReason ? `Partial data: ${dataset.partialReason}${isDonut ? " Shares are unavailable when the population is incomplete." : ""}` : undefined, hasNegative && isDonut ? "Signed amounts are shown as bars." : undefined].filter(Boolean).join(" · ") || undefined}
    className={`dashboard-reference-chart dashboard-reference-chart--${dataset.kind}${presentation === "overview" ? ` dashboard-reference-chart--compact dashboard-reference-chart--${overviewChartKind(dataset.id)}` : ""}`}
  >
    <div className={isDonut ? "dashboard-chart-donut-layout" : undefined}>
    <div className={isDonut ? "dashboard-chart-donut-stage" : undefined}>
    <DashboardEChart
      chartId={dataset.id}
      height={height}
      motion="disabled"
      className="dashboard-echart--reference"
      description={`${dataset.title}. ${overview && isDonut && total !== null ? `${formatChartValue(total, dataset.unit)} projects. ` : ""}${dataset.rows.length} ${dataset.kind === "line" ? "UTC observations" : "categories"}. ${dataset.partialReason ? "Partial data; unavailable values are omitted." : "Exact values are available in the table."}`}
      interaction={{
        orientation: isDonut ? "radial" : dataset.kind === "bar" && presentation !== "overview" ? "vertical" : "horizontal",
        items: interactionItems,
        onActivate: (id) => {
          const rowId = interactionItems.find((item) => item.id === id)?.rowId;
          if (!rowId) return;
          setSelectedId(rowId);
          onActivate?.(rowId);
        }
      }}
      createOption={(theme) => createDashboardDataChartOption(dataset, theme, presentation)}
    />
    {isDonut && total !== null ? <div className="dashboard-chart-donut-center" aria-hidden="true"><strong>{shortNumber(total, dataset.unit)}</strong><span>{dataset.totalLabel ?? "Total"}</span></div> : null}
    </div>
    {isDonut ? <ul className="dashboard-chart-category-list">
      {dataset.rows.map((row, index) => <li key={row.id}>
        {onActivate ? <button type="button" id={dataset.id === "dashboard-project-status" ? `dashboard-lifecycle-${row.id}` : undefined} onClick={() => onActivate(row.id)} aria-label={`View ${row.label.toLowerCase()} projects`}>
          <span className="dashboard-chart-category-dot" style={{ background: legend[index].color }} aria-hidden="true" />
          <span>{row.label}</span><strong>{formatChartValue(row.values[0], dataset.unit)}</strong>
          {total !== null && total > 0 && row.values[0] !== null ? <small>{(row.values[0] * 100 / total).toFixed(0)}%</small> : null}
        </button> : <span className="dashboard-chart-category-value"><span className="dashboard-chart-category-dot" style={{ background: legend[index].color }} aria-hidden="true" /><span>{row.label}</span><strong>{legend[index].value}</strong></span>}
      </li>)}
    </ul> : null}
    </div>
    {onActivate && !isDonut ? <div className="dashboard-chart-drilldown-actions" aria-label={`${dataset.title} details`}>
      {dataset.rows.map((row) => <button type="button" key={row.id} id={dataset.id === "dashboard-period-activity" ? `dashboard-comparison-${row.id}` : dataset.id === "dashboard-project-status" ? `dashboard-lifecycle-${row.id}` : undefined} onClick={() => onActivate(row.id)}>{row.label}<span aria-hidden="true"> ›</span></button>)}
    </div> : null}
    {selectedRow && !onActivate ? <p className="dashboard-chart-selected-value" role="status"><strong>{selectedRow.label}</strong>{dataset.series.map((series, index) => selectedRow.values[index] === null ? null : <span key={series.id}>{series.label}: {formatChartValue(selectedRow.values[index], dataset.unit)}</span>)}</p> : null}
  </ChartFigure>;
}
