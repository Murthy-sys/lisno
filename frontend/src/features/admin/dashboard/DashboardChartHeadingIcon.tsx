type ChartHeadingKind = "activity" | "stage" | "comparison" | "cumulative" | "distribution" | "insights";

export function DashboardChartHeadingIcon({ kind }: { kind: ChartHeadingKind }) {
  return <svg className={`dashboard-chart-heading-icon dashboard-chart-heading-icon--${kind}`} aria-hidden="true" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === "activity" || kind === "comparison" ? <><path d="M3 24V15h4v9H3Zm9 0V9h4v15h-4Zm9 0V3h4v21h-4Z" /></> : null}
    {kind === "stage" ? <><path d="m10 7 4-4 10 7-5 5-4-3M18 21l-4 4-10-7 5-5 4 3M10 18l8-8" /></> : null}
    {kind === "cumulative" ? <><path d="M24 13v1a10 10 0 1 1-9-10M19 4l5-1-1 5M23 4l-9 10" /><path d="M19 13a5 5 0 1 1-5-4" /></> : null}
    {kind === "distribution" ? <><path d="m14 3 11 6-11 6L3 9l11-6ZM3 14l11 6 11-6M3 19l11 6 11-6" /></> : null}
    {kind === "insights" ? <><path d="M9 19c0-4-4-5-4-10a9 9 0 0 1 18 0c0 5-4 6-4 10H9Zm1 4h8m-6 3h4" /></> : null}
  </svg>;
}
