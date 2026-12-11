/** Overview charts use the reference palette; application and other chart themes stay unchanged. */
export const OVERVIEW_COLORS = {
  blue: "#0788f5", purple: "#9638ed", lightBlue: "#a4d7fa",
  amber: "#f4a600", green: "#16b82b", orange: "#f58216"
} as const;

export function overviewStageColor(id: string): string {
  return ({ planning: OVERVIEW_COLORS.blue, active: OVERVIEW_COLORS.purple, on_hold: OVERVIEW_COLORS.amber, completed: OVERVIEW_COLORS.green } as Record<string, string>)[id] ?? "#697383";
}

export function overviewSeriesColor(datasetId: string, seriesId: string): string {
  if (datasetId === "dashboard-cumulative-completions") return OVERVIEW_COLORS.orange;
  if (datasetId === "dashboard-period-activity") return seriesId === "previous-period" ? OVERVIEW_COLORS.lightBlue : OVERVIEW_COLORS.blue;
  return seriesId === "completed" ? OVERVIEW_COLORS.purple : OVERVIEW_COLORS.blue;
}

export function overviewChartKind(id: string): string {
  return ({ "dashboard-project-activity": "activity", "dashboard-project-status": "status", "dashboard-period-activity": "comparison", "dashboard-cumulative-completions": "cumulative" } as Record<string, string>)[id] ?? "other";
}
