import { describe, expect, it } from "vitest";
import { budgetChartOption } from "./budgetChartOption";
import type { DashboardChartDataset } from "./dashboardChartData";

function budget(usage: number | null, payments: number | null): DashboardChartDataset {
  return {
    id: "dashboard-budget-history", kind: "line", title: "Budget usage over time",
    unit: "paise", column: "Date", subtitle: "UTC",
    series: [{ id: "usage", label: "Budget used" }, { id: "payments", label: "Actual vendor payments" }],
    rows: Array.from({ length: 30 }, (_, index) => ({ id: String(index), label: String(index), values: [usage, payments] }))
  };
}

function annotations(dataset: DashboardChartDataset, width: number) {
  const option = budgetChartOption(dataset);
  const series = Array.isArray(option.series) ? option.series.find(item => item.type === "custom") : undefined;
  if (!series || series.type !== "custom" || typeof series.renderItem !== "function") throw new Error("Missing budget chart annotations");
  const result = series.renderItem({} as never, {
    getWidth: () => width,
    coord: ([index, value]: number[]) => [40 + index * (width - 70) / 29, 225 - value / 60_000_000 * 180]
  } as never);
  if (result?.type !== "group" || !Array.isArray(result.children)) throw new Error("No annotation group");
  return result.children;
}

describe("Budget usage chart rendering", () => {
  it("uses rupee lakh ticks, unstacked translucent fills and two compact closing labels", () => {
    const dataset = budget(58_000_000, 34_000_000);
    const option = budgetChartOption(dataset);
    expect(option.yAxis).toMatchObject({ min: 0, max: 60_000_000, interval: 10_000_000, splitLine: { lineStyle: { type: "dashed" } } });
    for (const series of Array.isArray(option.series) ? option.series.slice(0, 2) : []) {
      expect(series).toMatchObject({ smooth: 0.4, areaStyle: { color: { type: "linear" } } });
      expect(series).not.toHaveProperty("stack");
      expect(series.data).toHaveLength(30);
    }
    const marks = annotations(dataset, 682);
    expect(marks.filter(mark => mark.type === "text")).toMatchObject([
      { style: { text: "₹5.8L" } }, { style: { text: "₹3.4L" } }
    ]);
    expect(marks.filter(mark => mark.type === "polygon")).toHaveLength(2);
    expect(marks.filter(mark => mark.type === "circle" && mark.style?.stroke)).toHaveLength(16);
  });

  it.each([[0, 0], [50_000_000, 50_000_001], [58_000_000, 55_000_000]])("separates adjacent labels at mobile width (%s and %s)", (usage, payment) => {
    const marks = annotations(budget(usage, payment), 290);
    const boxes = marks.flatMap(mark => mark.type === "rect" && mark.shape?.x != null && mark.shape.width != null ? [{ x: mark.shape.x, width: mark.shape.width }] : []);
    expect(boxes).toHaveLength(2);
    expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(290);
    expect(boxes[1].x).toBeGreaterThanOrEqual(0);
    expect(boxes[1].x + boxes[1].width).toBeLessThan(boxes[0].x);
  });

  it("does not invent an endpoint when the last day is unverified", () => {
    const dataset = budget(58_000_000, 34_000_000);
    dataset.rows.at(-1)!.values[1] = null;
    expect(annotations(dataset, 682).filter(mark => mark.type === "text"))
      .toMatchObject([{ style: { text: "₹5.8L" } }]);
  });
});
