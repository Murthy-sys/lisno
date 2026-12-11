import type { DashboardHeadlineHistory, HeadlineHistoryPoint, HeadlineMetric } from "./superAdminDashboardApi";

export function headlineValue(point: HeadlineHistoryPoint, metric: HeadlineMetric): number | null {
  const value = point.counts[metric];
  return point.source === "observation" && point.observedAt !== null && Number.isFinite(Date.parse(point.observedAt)) && typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function headlineSegments(points: HeadlineHistoryPoint[], metric: HeadlineMetric) {
  const values = points.map((point) => headlineValue(point, metric));
  const known = values.filter((value): value is number => value !== null);
  const min = Math.min(...known), max = Math.max(...known);
  const start = Date.parse(points[0]?.date ?? ""), end = Date.parse(points.at(-1)?.date ?? "");
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  points.forEach((point, index) => {
    if (index && Date.parse(point.date) - Date.parse(points[index - 1].date) !== 86_400_000) segment = [];
    const value = values[index];
    if (value === null) { segment = []; return; }
    if (!segment.length) segments.push(segment);
    segment.push({ x: end === start ? 50 : 4 + (Date.parse(point.date) - start) / (end - start) * 92, y: max === min ? 24 : 42 - (value - min) / (max - min) * 36 });
  });
  return segments;
}

export function headlineChange(history: DashboardHeadlineHistory | undefined, metric: HeadlineMetric, enabled: boolean): string | null {
  if (!enabled || !history || history.definitionVersion !== 1 || !history.current.length || history.current.length !== history.previous.length) return null;
  const { current, previous, window } = history;
  if (current.length !== window.current.days || previous.length !== window.previous.days) return null;
  const currentStart = Date.parse(window.current.startAt), previousStart = Date.parse(window.previous.startAt);
  if (current.some((point, index) => {
    const prior = previous[index];
    return headlineValue(point, metric) === null || headlineValue(prior, metric) === null || point.partialDay !== prior.partialDay ||
      Date.parse(point.date) !== currentStart + index * 86_400_000 || Date.parse(prior.date) !== previousStart + index * 86_400_000 ||
      Math.floor((Date.parse(point.observedAt!) - currentStart) / 3_600_000) !== Math.floor((Date.parse(prior.observedAt!) - previousStart) / 3_600_000);
  })) return null;
  const value = headlineValue(current.at(-1)!, metric)!, baseline = headlineValue(previous.at(-1)!, metric)!;
  if (baseline === 0) return value === 0 ? "No change vs previous period" : "Previous period ended at 0";
  const change = (value - baseline) * 100 / baseline;
  return `${change > 0 ? "+" : ""}${change.toLocaleString("en-IN", { maximumFractionDigits: 1 })}% vs previous period`;
}

export function DashboardHeadlineSparkline({ history, metric, label }: { history?: DashboardHeadlineHistory; metric: HeadlineMetric; label: string }) {
  const points = history?.definitionVersion === 1 ? history.current : [];
  const segments = headlineSegments(points, metric);
  const unavailable = points.some((point) => point.source === "observation" || point.reason === "source_unavailable");
  const count = segments.reduce((sum, segment) => sum + segment.length, 0);
  return <span className="dashboard-headline-sparkline" data-metric={metric}>
    {count ? <svg viewBox="0 0 100 48" role="img" aria-label={`${label} history: ${count} daily observations${count === 1 ? "; history building" : ""}. Exact values in history below.`}>
      {segments.map((segment, index) => <g key={index}>
        {segment.length > 1 ? <><polygon points={`${segment[0].x},46 ${segment.map(({ x, y }) => `${x},${y}`).join(" ")} ${segment.at(-1)!.x},46`} fill="currentColor" opacity=".08" /><polyline points={segment.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" /></> : <circle cx={segment[0].x} cy={segment[0].y} r="2.5" fill="currentColor" />}
      </g>)}
    </svg> : <span className="dashboard-headline-sparkline__empty">{unavailable ? "History unavailable" : "History building"}</span>}
    {count === 1 ? <span className="dashboard-headline-sparkline__empty">History building</span> : null}
  </span>;
}

export function DashboardHeadlineHistoryDetails({ history, metric, label }: { history?: DashboardHeadlineHistory; metric: HeadlineMetric; label: string }) {
  const points = history?.definitionVersion === 1 ? history.current : [];
  return <details className="dashboard-headline-history"><summary tabIndex={0} aria-label={`${label} history`}>History</summary>
    <div className="dashboard-headline-history__content">
      <p>Latest saved observation per UTC day. Gaps are not estimated. Live counts may be newer.</p>
      {points.length ? <table><caption>{label}: daily observations</caption><thead><tr><th scope="col">Observed at (UTC)</th><th scope="col">Count</th></tr></thead><tbody>{points.map((point) => <tr key={point.date}><th scope="row">{point.observedAt ? point.observedAt.replace("T", " ").replace(/Z$/, " UTC") : point.date}{point.partialDay ? " (partial day)" : ""}</th><td>{headlineValue(point, metric) ?? (point.reason === "source_unavailable" || point.source === "observation" ? "Source unavailable" : "Not observed")}</td></tr>)}</tbody></table> : <p>History is building. No saved observations are available for this period.</p>}
    </div>
  </details>;
}
