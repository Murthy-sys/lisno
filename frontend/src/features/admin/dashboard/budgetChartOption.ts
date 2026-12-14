import type { CustomSeriesRenderItem } from "echarts";
import type { DashboardChartDataset } from "./dashboardChartData";
import { overviewSeriesColor } from "./dashboardOverviewPalette";
import type { DashboardEChartOption } from "./echarts/types";

const rupees = (digits: number) => new Intl.NumberFormat("en-IN", {
  notation: "compact", style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: digits
});
const compact = rupees(1);
const precise = rupees(2);
const paymentBadge = "#C9A000";
const label = (paise: number) => (paise < 100 ? precise : compact).format(paise / 100);

function scaleFor(rows: DashboardChartDataset["rows"]) {
  const peak = Math.max(0, ...rows.flatMap(row => row.values.map(value => value ?? 0)));
  // Leave headroom for the labels in the grid padding, not in the data range.
  const target = (peak || 60_000) / 6;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find(n => n * magnitude >= target) ?? 10;
  const interval = Math.max(1, Math.round(step * magnitude));
  const max = Math.max(1, Math.ceil((peak || 60_000) / interval)) * interval;
  return { max, interval };
}

function dates(rows: DashboardChartDataset["rows"], count: number, fontSize: number) {
  const last = rows.length - 1;
  const indices = new Set(Array.from({ length: count }, (_, i) => Math.round(last * i / (count - 1))));
  return { xAxis: { axisLabel: {
    fontSize, interval: (index: number) => indices.has(index),
    showMinLabel: true, showMaxLabel: true,
    formatter: (_value: string, index: number) => rows[index].label.replace(/ \d{4}$/, "")
  } } };
}

// Render markers and badges in the grid's own coordinate system. On resize
// ECharts supplies the actual pixel positions, including for a flat zero line.
function annotations(dataset: DashboardChartDataset): CustomSeriesRenderItem {
  return (_params, api) => {
    const width = api.getWidth();
    const narrow = width < 510;
    const fontSize = narrow ? 12 : 15.5;
    const height = narrow ? 21 : 25;
    const radius = narrow ? 2.9 : 3.5;
    const last = dataset.rows.length - 1;
    const count = Math.min(last, narrow ? 5 : 8);
    const markers = new Set(Array.from({ length: count }, (_, i) => Math.round(last * (i + 0.5) / (count - 0.5))));
    const badges: Array<{ x: number; y: number; text: string; fill: string }> = [];
    const rings = dataset.rows.flatMap((row, index) => dataset.series.flatMap((series, seriesIndex) => {
      const value = row.values[seriesIndex];
      if (value == null) return [];
      const isolated = dataset.rows[index - 1]?.values[seriesIndex] == null && dataset.rows[index + 1]?.values[seriesIndex] == null;
      if (!markers.has(index) && !isolated && index !== last) return [];
      const [cx, cy] = api.coord([index, value]);
      const color = overviewSeriesColor(dataset.id, series.id);
      if (index === last) badges.push({ x: cx, y: cy, text: label(value), fill: series.id === "payments" ? paymentBadge : "#58791B" });
      const coincident = seriesIndex === 0 && row.values[1] === value;
      const r = radius + (index === last ? 1.7 : 0) + (coincident ? 3.5 : 0);
      return [
        { type: "circle" as const, shape: { cx, cy, r: r + 2.6 }, style: { fill: "#FFFDF7" } },
        { type: "circle" as const, shape: { cx, cy, r }, style: { fill: "#FFFDF7", stroke: color, lineWidth: index === last ? 3 : 2.4 } }
      ];
    }));
    let right = width - 4;
    const adjacent = badges.length === 2 && Math.abs(badges[0].y - badges[1].y) < height + 14;
    // Place close labels side by side above both points, routing the lower
    // point's leader down the right so it cannot cross the other marker.
    if (adjacent) badges.sort((a, b) => b.y - a.y);
    const labels = badges.flatMap(({ x, y, text, fill }, i) => {
      const w = Math.ceil(fontSize * (0.63 * text.length + 1));
      const left = Math.max(1, Math.min(right - w, x - w * (adjacent ? 0.5 : 0.72)));
      const top = (adjacent ? badges[1].y : y) - height - 15;
      const tip = Math.min(x - 7, left + w - 7);
      const rightSide = adjacent && i === 0;
      const anchor = rightSide ? x + 10 : tip - 4;
      const pointer = adjacent ? [
        [anchor - 4, top + height - 1], [anchor + 4, top + height - 1], [anchor, top + height + 5]
      ] : [[tip - 8, top + height - 1], [tip, top + height - 1], [x - 6, y - 9]];
      if (adjacent) right = left - 5;
      return [
        { type: "rect" as const, shape: { x: left, y: top, width: w, height, r: 5 }, style: { fill } },
        { type: "polygon" as const, shape: { points: pointer }, style: { fill } },
        ...(adjacent ? [{ type: "line" as const, shape: {
          x1: anchor, y1: top + height + 3, x2: x + (rightSide ? 9 : -9), y2: y - 4
        }, style: { stroke: fill, lineWidth: 1.3 } }] : []),
        { type: "text" as const, style: { x: left + w / 2, y: top + height / 2 + 0.5,
          // Outline the white numerals for contrast against the gold badge.
          ...(fill === paymentBadge ? { stroke: "#715400", lineWidth: 1.6 } : {}),
          text, font: `700 ${fontSize}px sans-serif`, align: "center" as const, verticalAlign: "middle" as const, fill: "#fff" } }
      ];
    });
    return { type: "group", children: [...rings, ...labels] };
  };
}

export function budgetChartOption(dataset: DashboardChartDataset): DashboardEChartOption {
  const { max, interval } = scaleFor(dataset.rows);
  const axisLine = { show: true, lineStyle: { color: "#CDCEC4", width: 1 } };
  const axisLabel = { color: "#20231D", fontSize: 14, margin: 10 };
  return {
    grid: { left: "2.6%", right: "2.6%", top: 42, bottom: 6, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    media: [
      { query: { maxWidth: 325 }, option: dates(dataset.rows, 3, 10) },
      { query: { minWidth: 326, maxWidth: 449 }, option: dates(dataset.rows, 5, 11) },
      { query: { minWidth: 450, maxWidth: 579 }, option: dates(dataset.rows, 6, 12) },
      { option: dates(dataset.rows, 8, 14) }
    ],
    xAxis: { type: "category", boundaryGap: false, data: dataset.rows.map(row => row.id),
      axisLine, axisTick: { show: false }, axisLabel },
    yAxis: { type: "value", min: 0, max, interval, axisLine, axisTick: { show: false },
      splitLine: { lineStyle: { type: "dashed", color: "#DDDCD4" } },
      axisLabel: { ...axisLabel, formatter: (value: number) => precise.format(value / 100) } },
    series: [
      ...dataset.series.map((series, index) => {
        const payment = series.id === "payments";
        const color = overviewSeriesColor(dataset.id, series.id);
        return {
          id: series.id, name: series.label, type: "line" as const, showSymbol: false,
          // ECharts' default spline clamps control points to each adjacent
          // pair. Forcing horizontal tangents at every day creates ripples.
          smooth: 0.4, connectNulls: false,
          lineStyle: { color, type: payment ? "dashed" as const : "solid" as const, width: 2.7 },
          itemStyle: { color },
          areaStyle: { opacity: 1, color: {
            type: "linear" as const, x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: payment ? "#FFDD77B0" : "#ABBF5B72" },
              { offset: 1, color: payment ? "#FFE07A0A" : "#B0C26105" }
            ]
          } },
          data: dataset.rows.map(row => ({ id: row.id, name: row.id, value: row.values[index] }))
        };
      }),
      { id: "budget-annotations", type: "custom", renderItem: annotations(dataset), data: [[0, 0]],
        silent: true, clip: false, z: 8, tooltip: { show: false, trigger: "none" } }
    ]
  };
}
