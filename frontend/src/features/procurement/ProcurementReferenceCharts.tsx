import { useId, useState } from "react";
import { Link } from "react-router-dom";
import type { ProcurementDashboardProject } from "../../../../shared/procurement/dashboard";
import { DashboardEChart } from "../admin/dashboard/echarts/DashboardEChart";
import type { DashboardChartTheme, DashboardEChartOption } from "../admin/dashboard/echarts/types";
import "./procurementReferenceCharts.css";

export interface ChartBucket { id: string; label: string; projectIds: string[]; }
interface ChartProps { buckets: ChartBucket[]; projects: ReadonlyMap<string, ProcurementDashboardProject>; }

const colors: Record<string, string> = {
  procurement_ready: "#24b845", procurement_in_progress: "#147957", procurement_complete: "#57776b",
  purchase_order: "#9149df", estimation: "#329449", estimation_approval: "#2298e9",
  design_approval: "#2298e9", initial_payment: "#e6a319", completed: "#8e97a8",
  needs_review: "#bd7338", other: "#687d93"
};
export const procurementStageColor = (id: string) => colors[id] ?? colors.other;
const distributionColor = (id: string) => id === "design_approval" ? "#2298e9" : procurementStageColor(id);
const pipelineColor = (id: string) => id === "design_approval" ? "#8546df" : procurementStageColor(id);
const count = (bucket: ChartBucket) => bucket.projectIds.length;
const extent = (buckets: ChartBucket[]) => Math.max(1, ...buckets.map(count)) + 1;

export function procurementActivityOption(buckets: ChartBucket[], theme: DashboardChartTheme): DashboardEChartOption {
  return {
    animation: false,
    grid: { left: 34, right: 18, top: 38, bottom: 43 },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", boundaryGap: true, data: buckets.map(bucket => bucket.label.replace(/[–—]/, "–\n")), axisLabel: { interval: 0, fontSize: 11, color: theme.mutedText }, axisTick: { show: false }, axisLine: { lineStyle: { color: theme.grid } } },
    yAxis: { type: "value", min: 0, max: extent(buckets), minInterval: 1, axisLabel: { color: theme.mutedText }, splitLine: { lineStyle: { color: theme.grid } } },
    series: [{ id: "weeks", name: "Projects handled", type: "line", data: buckets.map(count), smooth: true, smoothMonotone: "x", symbol: "circle", symbolSize: 8,
      lineStyle: { width: 2.5, color: "#268b36" }, itemStyle: { color: "#268b36" },
      areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(53,156,65,.36)" }, { offset: 1, color: "rgba(53,156,65,.04)" }] } },
      label: { show: true, position: "top", distance: 5, formatter: "{value|{c}}\n{tail|▼}", align: "center", rich: {
        value: { color: "#fff", backgroundColor: "#1b5c2a", borderRadius: 3, padding: [4, 9], fontWeight: 600, fontSize: 12, lineHeight: 22 },
        tail: { color: "#1b5c2a", fontSize: 8, lineHeight: 5, align: "center" }
      } },
      emphasis: { scale: false }
    }]
  };
}

export function procurementPipelineOption(buckets: ChartBucket[], theme: DashboardChartTheme): DashboardEChartOption {
  return {
    animation: false,
    grid: { left: 5, right: 30, top: 12, bottom: 30 },
    tooltip: { trigger: "item" },
    xAxis: { type: "value", min: 0, max: extent(buckets), minInterval: 1, axisLabel: { color: theme.mutedText }, splitLine: { lineStyle: { color: theme.grid } }, axisLine: { show: true, lineStyle: { color: theme.grid } } },
    yAxis: { type: "category", inverse: true, data: buckets.map(bucket => bucket.label), axisLabel: { show: false }, axisTick: { show: false }, axisLine: { show: false } },
    series: [{ id: "pipeline", name: "Projects", type: "bar", barWidth: 18, data: buckets.map(bucket => ({ name: bucket.label, value: count(bucket), itemStyle: { color: pipelineColor(bucket.id), borderRadius: [0, 2, 2, 0] } })),
      label: { show: true, position: "right", color: theme.text, fontWeight: 600, fontSize: 12 }, emphasis: { disabled: true }
    }]
  };
}

export function procurementStageOption(buckets: ChartBucket[], theme: DashboardChartTheme): DashboardEChartOption {
  return {
    animation: false,
    tooltip: { trigger: "item", formatter: "{b}: {c} projects ({d}%)" },
    series: [{ id: "stages", name: "Projects", type: "pie", radius: ["61%", "85%"], center: ["50%", "50%"], startAngle: 90, clockwise: true,
      stillShowZeroSum: false, showEmptyCircle: true, emptyCircleStyle: { color: theme.track },
      label: { show: false }, labelLine: { show: false }, emphasis: { scale: false },
      data: buckets.map(bucket => ({ name: bucket.label, value: count(bucket), itemStyle: { color: distributionColor(bucket.id), borderColor: theme.surface, borderWidth: 2 } }))
    }]
  };
}

function StageIcon({ id }: { id: string }) {
  return <span className="procurement-reference-chart__stage-icon" style={{ color: pipelineColor(id) }} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
    {id === "estimation_approval" ? <><circle cx="12" cy="12" r="8" /><path d="m8 12 3 3 5-6" /></> : id === "initial_payment" ? <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18m-6 4h6m-4 3h1" /></> : <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" /></>}
  </svg></span>;
}

function BucketDetails({ buckets, projects, selectedId, onSelect, title, id }: ChartProps & { selectedId: string | null; onSelect: (id: string | null) => void; title: string; id: string }) {
  const selected = buckets.find(bucket => bucket.id === selectedId);
  return <>
    <details className="procurement-reference-chart__values">
      <summary>Show values</summary>
      <ul aria-label={`${title} data`}>
        {buckets.map(bucket => <li key={bucket.id}><button type="button" aria-expanded={selected?.id === bucket.id} aria-controls={`${id}-detail`} onClick={() => onSelect(selected?.id === bucket.id ? null : bucket.id)}><span>{bucket.label}</span><strong>{count(bucket).toLocaleString("en-IN")}</strong></button></li>)}
      </ul>
    </details>
    <div id={`${id}-detail`} className="procurement-reference-chart__detail" hidden={!selected}>
      {selected ? <><h3>{selected.label}</h3>{selected.projectIds.length ? <ul>{selected.projectIds.map(projectId => {
        const project = projects.get(projectId);
        return project ? <li key={project.id}>{project.canOpen ? <Link to={`/procurement/projects/${encodeURIComponent(project.id)}`}>{project.name}</Link> : project.name}</li> : null;
      })}</ul> : <p>No projects in this group.</p>}</> : null}
    </div>
  </>;
}

export function ProcurementStageChart({ buckets, projects, total }: ChartProps & { total: number }) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const title = "Projects by stage";
  const reconciled = Number.isSafeInteger(total) && total >= 0 && buckets.reduce((sum, bucket) => sum + count(bucket), 0) === total;
  return <section className="procurement-reference-chart procurement-reference-chart--stages" aria-labelledby={`${id}-title`}>
    <header><h2 id={`${id}-title`}>{title}</h2><p>Distribution of projects across procurement stages.</p></header>
    {reconciled ? <div className="procurement-reference-chart__distribution">
      <div className="procurement-reference-chart__donut">
        <DashboardEChart chartId={`${id}-chart`} height={250} description={`${title}. ${total} projects.`} motion="disabled" createOption={theme => procurementStageOption(buckets, theme)} interaction={{ orientation: "radial", items: buckets.map((bucket, index) => ({ id: bucket.id, seriesId: "stages", dataIndex: index, announcement: `${bucket.label}, ${count(bucket)} projects` })), onActivate: setSelectedId }} />
        <div className="procurement-reference-chart__donut-center" aria-hidden="true"><strong>{total.toLocaleString("en-IN")}</strong><span>Projects</span></div>
      </div>
      <ul className="procurement-reference-chart__legend" aria-label="Stage distribution">
        {buckets.map(bucket => <li key={bucket.id}><button type="button" onClick={() => setSelectedId(selectedId === bucket.id ? null : bucket.id)} aria-expanded={selectedId === bucket.id} aria-controls={`${id}-detail`}><i style={{ backgroundColor: distributionColor(bucket.id) }} aria-hidden="true" /><span>{bucket.label}</span><strong>{count(bucket)}</strong><small>{total ? Math.round(count(bucket) / total * 100) : 0}%</small></button></li>)}
      </ul>
    </div> : <p role="status">Stage distribution is unavailable because the counts do not reconcile.</p>}
    <BucketDetails {...{ buckets, projects, selectedId, title, id }} onSelect={setSelectedId} />
  </section>;
}

function ActivityOrPipeline({ buckets, projects, kind }: ChartProps & { kind: "weeks" | "pipeline" }) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const title = kind === "weeks" ? "Projects handled · last 28 days" : "Upcoming projects";
  const chart = <DashboardEChart chartId={`${id}-chart`} height={224} description={title} motion="disabled" createOption={theme => kind === "weeks" ? procurementActivityOption(buckets, theme) : procurementPipelineOption(buckets, theme)} interaction={{ orientation: kind === "weeks" ? "horizontal" : "vertical", items: buckets.map((bucket, index) => ({ id: bucket.id, seriesId: kind, dataIndex: index, announcement: `${bucket.label}, ${count(bucket)} projects` })), onActivate: setSelectedId }} />;
  return <section className={`procurement-reference-chart procurement-reference-chart--${kind}`} aria-labelledby={`${id}-title`}>
    <header><h2 id={`${id}-title`}>{title}</h2><p>{kind === "weeks" ? "Projects with a submitted award, issued work order or recorded inspection." : "Projects grouped by the current step before Procurement."}</p></header>
    {kind === "pipeline" ? <div className="procurement-reference-chart__pipeline"><ul aria-label="Pipeline stages">{buckets.map(bucket => <li key={bucket.id}><StageIcon id={bucket.id} /><span>{bucket.label}</span></li>)}</ul>{chart}</div> : chart}
    <BucketDetails {...{ buckets, projects, selectedId, title, id }} onSelect={setSelectedId} />
  </section>;
}
export const ProcurementActivityChart = (props: ChartProps) => <ActivityOrPipeline {...props} kind="weeks" />;
export const ProcurementPipelineChart = (props: ChartProps) => <ActivityOrPipeline {...props} kind="pipeline" />;
