/** Overview charts use the reference palette; application and other chart themes stay unchanged. */
export const OVERVIEW_COLORS = {
  olive: "#57791e", gold: "#edbb35", sage: "#c8d99b",
  amber: "#c17e25", green: "#98b944", teal: "#276a73"
} as const;

export function overviewStageColor(id: string): string {
  return ({ planning: OVERVIEW_COLORS.olive, active: OVERVIEW_COLORS.gold, on_hold: OVERVIEW_COLORS.amber, completed: OVERVIEW_COLORS.green } as Record<string, string>)[id] ?? "#697383";
}

export function overviewSeriesColor(datasetId: string, seriesId: string): string {
  if (datasetId === "dashboard-budget-history") return seriesId === "payments" ? "#E9AF00" : "#50751B";
  if (datasetId === "dashboard-cumulative-completions") return OVERVIEW_COLORS.teal;
  if (datasetId === "dashboard-period-activity") return seriesId === "previous-period" ? OVERVIEW_COLORS.sage : OVERVIEW_COLORS.olive;
  return seriesId === "completed" ? OVERVIEW_COLORS.gold : OVERVIEW_COLORS.olive;
}

export function overviewChartKind(id: string): string {
  return ({ "dashboard-project-activity": "activity", "dashboard-project-status": "status", "dashboard-period-activity": "comparison", "dashboard-cumulative-completions": "cumulative" } as Record<string, string>)[id] ?? "other";
}
