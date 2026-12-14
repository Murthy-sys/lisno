import { useId } from "react";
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
  if (!enabled || !history || history.definitionVersion !== 2 || !history.current.length || history.current.length !== history.previous.length) return null;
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

// Horizontal Bézier handles keep each curve inside its two observed endpoints.
function observationPath(segment: ReturnType<typeof headlineSegments>[number]) {
  let path = `M${segment[0].x},${segment[0].y}`;
  for (let i = 1; i < segment.length; i++) {
    const from = segment[i - 1], to = segment[i];
    const mid = (from.x + to.x) / 2;
    path += ` C${mid},${from.y} ${mid},${to.y} ${to.x},${to.y}`;
  }
  return path;
}

export function DashboardHeadlineSparkline({ history, metric, label }: { history?: DashboardHeadlineHistory; metric: HeadlineMetric; label: string }) {
  const points = history?.definitionVersion === 2 ? history.current : [];
  const fillId = useId();
  const segments = headlineSegments(points, metric);
  const unavailable = points.some((point) => point.source === "observation" || point.reason === "source_unavailable");
  const count = segments.reduce((sum, segment) => sum + segment.length, 0);
  return <span className="dashboard-headline-sparkline" data-metric={metric}>
    {count ? <svg viewBox="0 0 100 48" role="img" aria-label={`${label} history: ${count} daily observations${count === 1 ? "; history building" : ""}. Exact values in history below.`}>
      <defs>
        <linearGradient id={fillId} gradientUnits="userSpaceOnUse" x1="0" y1="6" x2="0" y2="46">
          <stop stopColor="currentColor" stopOpacity=".42" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {segments.map((segment, index) => {
        const first = segment[0], last = segment.at(-1)!;
        if (segment.length === 1) return <circle key={index} cx={first.x} cy={first.y} r="2.5" fill="currentColor" />;
        const path = observationPath(segment);
        return <g key={index}>
          <path d={`${path} L${last.x},46 H${first.x} Z`} fill={`url(#${fillId})`} />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </g>;
      })}
    </svg> : <span className="dashboard-headline-sparkline__empty">{unavailable ? "History unavailable" : "History building"}</span>}
    {count === 1 ? <span className="dashboard-headline-sparkline__empty">History building</span> : null}
  </span>;
}

export function DashboardHeadlineHistoryDetails({ history, metric, label }: { history?: DashboardHeadlineHistory; metric: HeadlineMetric; label: string }) {
  const points = history?.definitionVersion === 2 ? history.current : [];
  return <details className="dashboard-headline-history"><summary tabIndex={0} aria-label={`${label} history`}>History</summary>
    <div className="dashboard-headline-history__content">
      <p>Latest saved observation per UTC day. Gaps are not estimated. Live counts may be newer.</p>
      {points.length ? <table><caption>{label}: daily observations</caption><thead><tr><th scope="col">Observed at (UTC)</th><th scope="col">Count</th></tr></thead><tbody>{points.map((point) => <tr key={point.date}><th scope="row">{point.observedAt ? point.observedAt.replace("T", " ").replace(/Z$/, " UTC") : point.date}{point.partialDay ? " (partial day)" : ""}</th><td>{headlineValue(point, metric) ?? (point.reason === "source_unavailable" || point.source === "observation" ? "Source unavailable" : "Not observed")}</td></tr>)}</tbody></table> : <p>History is building. No saved observations are available for this period.</p>}
    </div>
  </details>;
}
