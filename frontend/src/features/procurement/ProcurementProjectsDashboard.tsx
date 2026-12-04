import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { CustomSeriesRenderItem } from "echarts";
import type { ProcurementDashboard, ProcurementDashboardProject, ProcurementPipelineStage } from "../../../../shared/procurement/dashboard";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageState } from "../../components/ui/PageState";
import { DashboardEChart } from "../admin/dashboard/echarts/DashboardEChart";
import type { DashboardChartTheme, DashboardEChartOption } from "../admin/dashboard/echarts/types";
import "./vendorDirectory.css";
import "./procurementProjectsDashboard.css";

const procurementDashboardKey = ["procurement", "dashboard"] as const;
const stageLabels: Record<ProcurementPipelineStage, string> = {
  estimation: "Estimation",
  estimation_approval: "Estimation approval",
  design_approval: "Design approval",
  initial_payment: "Initial client payment"
};
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const weekLabel = (startsOn: string, endsOn: string) =>
  `${shortDate.format(new Date(startsOn))}–${shortDate.format(new Date(endsOn))}`;

type ChartBucket = { id: string; label: string; projectIds: string[] };
type Point = [number, number];

function spatialColumns(buckets: ChartBucket[], theme: DashboardChartTheme): DashboardEChartOption {
  const polygon = (points: Point[], fill: string) => ({ type: "polygon" as const, shape: { points }, style: { fill } });
  const renderItem: CustomSeriesRenderItem = (_params, api) => {
    const index = Number(api.value(0));
    const count = Number(api.value(1));
    const [x, y] = api.coord([index, count]);
    const [, base] = api.coord([index, 0]);
    const [next] = api.coord([index + 1, count]);
    const width = Math.min(50, Math.abs(next - x) * 0.48);
    const l = x - width / 2;
    const r = x + width / 2;
    const depth = count ? Math.min(width * 0.26, 9) : 0;
    return { type: "group", children: [
      polygon([[l, y], [r, y], [r, base], [l, base]], "#526647"),
      polygon([[r, y], [r + depth, y - depth], [r + depth, base - depth], [r, base]], "#374a34"),
      polygon([[l, y], [l + depth, y - depth], [r + depth, y - depth], [r, y]], "#819277"),
      { type: "text", x, y: y - depth - 7, style: { text: String(count), align: "center", verticalAlign: "bottom", fill: theme.text, font: "600 13px sans-serif" } }
    ] };
  };
  const maximum = Math.max(1, ...buckets.map(bucket => bucket.projectIds.length));
  return {
    animation: false,
    grid: { left: 42, right: 20, top: 26, bottom: 42 },
    xAxis: { type: "category", data: buckets.map(bucket => bucket.label.replace("–", "–\n")), axisLabel: { color: theme.mutedText, interval: 0, fontSize: 10 }, axisTick: { show: false } },
    yAxis: { type: "value", min: 0, max: maximum + Math.ceil(maximum * 0.2), minInterval: 1, axisLabel: { color: theme.mutedText }, splitLine: { lineStyle: { color: theme.grid } } },
    series: [{ id: "weeks", type: "custom", renderItem, data: buckets.map((bucket, index) => [index, bucket.projectIds.length]), encode: { x: 0, y: 1 } }]
  };
}

function pipelineBars(buckets: ChartBucket[], theme: DashboardChartTheme): DashboardEChartOption {
  const renderItem: CustomSeriesRenderItem = (_params, api) => {
    const index = Number(api.value(0));
    const count = Number(api.value(1));
    const [end, y] = api.coord([count, index]);
    const [start] = api.coord([0, index]);
    return {
      type: "group",
      children: [
        { type: "rect", shape: { x: start, y: y - 11, width: Math.max(2, end - start), height: 22 }, style: { fill: ["#576a51", "#697852", "#846441", "#416d68"][index] } },
        { type: "text", x: end + 8, y, style: { text: String(count), verticalAlign: "middle", fill: theme.text, font: "600 13px sans-serif" } }
      ]
    };
  };
  const maximum = Math.max(1, ...buckets.map(bucket => bucket.projectIds.length));
  return {
    animation: false,
    grid: { left: 34, right: 26, top: 8, bottom: 28 },
    xAxis: { type: "value", min: 0, max: maximum + Math.ceil(maximum * 0.2), minInterval: 1, axisLabel: { color: theme.mutedText }, splitLine: { lineStyle: { color: theme.grid } } },
    yAxis: { type: "category", inverse: true, data: buckets.map((_, index) => String(index + 1)), axisLabel: { color: theme.mutedText }, axisTick: { show: false } },
    series: [{ id: "pipeline", type: "custom", renderItem, data: buckets.map((bucket, index) => [index, bucket.projectIds.length]), encode: { x: 1, y: 0 } }]
  };
}

function ProjectLink({ project }: { project: ProcurementDashboardProject }) {
  return project.canOpen ? <Link to={`/procurement/projects/${encodeURIComponent(project.id)}`}>{project.name}</Link> : <>{project.name}</>;
}

function DashboardChart({ kind, title, description, buckets, projects }: {
  kind: "weeks" | "pipeline";
  title: string;
  description: string;
  buckets: ChartBucket[];
  projects: ReadonlyMap<string, ProcurementDashboardProject>;
}) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = buckets.find(bucket => bucket.id === selectedId);
  const renderOption = kind === "weeks" ? spatialColumns : pipelineBars;
  return <section className="procurement-insights__section" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    <p>{description}</p>
    <DashboardEChart chartId={`${id}-chart`} height={224} description={title} motion="disabled"
      createOption={theme => renderOption(buckets, theme)} interaction={{
        orientation: kind === "weeks" ? "horizontal" : "vertical",
        items: buckets.map((bucket, index) => ({
          id: bucket.id, seriesId: kind, dataIndex: index, announcement: `${bucket.label}, ${bucket.projectIds.length} projects`
        })),
        onActivate: setSelectedId
      }} />
    <ol className="procurement-insights__chart-keys" aria-label={`${title} data`}>
      {buckets.map(bucket => <li key={bucket.id}>
        <button type="button" aria-expanded={selected?.id === bucket.id} aria-controls={`${id}-detail`}
          onClick={() => setSelectedId(selected?.id === bucket.id ? null : bucket.id)}>
          <span>{bucket.label}</span><strong>{bucket.projectIds.length.toLocaleString("en-IN")}</strong>
        </button>
      </li>)}
    </ol>
    <div id={`${id}-detail`} hidden={!selected}>
      {selected ? <>
        <h3>{selected.label}</h3>
        {selected.projectIds.length ? <ul>
          {selected.projectIds.map(projectId => {
            const project = projects.get(projectId);
            return project ? <li key={projectId}><ProjectLink project={project} /></li> : null;
          })}
        </ul> : <p>No projects in this group.</p>}
      </> : null}
    </div>
  </section>;
}

function DashboardContent({ data }: { data: ProcurementDashboard }) {
  const projects = new Map(data.projects.map(project => [project.id, project]));
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: data.timezone });
  return <>
    <section className="procurement-insights__section" aria-labelledby="procurement-insights-projects">
      <h2 id="procurement-insights-projects">Projects</h2>
      {data.projects.length ? <div className="vendor-directory__table-wrap procurement-insights__table"
        data-bounded={data.projects.length > 10 || undefined} role="region" tabIndex={0} aria-label="Procurement projects table">
        <table className="vendor-directory__table">
          <thead><tr><th scope="col">Project</th><th scope="col">Stage</th><th scope="col">Last Procurement activity</th></tr></thead>
          <tbody>{data.projects.map(project => <tr key={project.id}>
            <th scope="row"><strong><ProjectLink project={project} /></strong>{project.projectNumber ? <small>{project.projectNumber}</small> : null}</th>
            <td>{project.status}</td>
            <td>{project.latestActivityAt ? <time dateTime={project.latestActivityAt}>{date.format(new Date(project.latestActivityAt))}</time> : "No recorded activity"}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No projects in your Procurement workspace yet.</p>}
    </section>
    <div className="procurement-insights__charts">
      <DashboardChart kind="weeks" title="Projects handled · last 28 days"
        description="Projects with a submitted award, issued work order or recorded inspection."
        buckets={data.weeks.map(week => ({ ...week, id: week.startsOn, label: weekLabel(week.startsOn, week.endsOn) }))}
        projects={projects} />
      <DashboardChart kind="pipeline" title="Upcoming projects"
        description="Projects grouped by the current step before Procurement."
        buckets={data.pipeline.map(bucket => ({ ...bucket, id: bucket.stage, label: stageLabels[bucket.stage] }))}
        projects={projects} />
    </div>
    {data.needsReviewProjectIds.length ? <details className="procurement-insights__section">
      <summary>Needs review ({data.needsReviewProjectIds.length})</summary>
      <p>Source data is incomplete for these projects.</p>
      <ul>{data.needsReviewProjectIds.map(id => {
        const project = projects.get(id);
        return project ? <li key={id}><ProjectLink project={project} /></li> : null;
      })}</ul>
    </details> : null}
  </>;
}

export function ProcurementProjectsDashboard() {
  const { user, authorization } = useAuth();
  const allowed = user?.role === "procurement" && hasFrontendPermission(authorization, "procurement.dashboard.read");
  const dashboard = useQuery({
    queryKey: [...procurementDashboardKey, user?.id, user?.role],
    queryFn: ({ signal }) => apiClient.get<ProcurementDashboard>("/procurement/dashboard", { signal, showGlobalLoader: false }),
    enabled: allowed,
    retry: false
  });
  const denied = dashboard.error instanceof ApiError && [401, 403, 404].includes(dashboard.error.status);
  if (!allowed || denied) return <PageState state="error" message="You do not have permission to view the Procurement dashboard." />;
  if (dashboard.isPending) return <PageState state="loading" message="Loading Procurement dashboard…" />;
  if (!dashboard.data) return <PageState state="error" message="The Procurement dashboard could not be loaded."
    action={{ label: "Retry dashboard", onAction: () => void dashboard.refetch() }} />;
  return <div className="vendor-directory procurement-insights" aria-busy={dashboard.isFetching || undefined}>
    {dashboard.isError ? <PageState state="error" message="Showing the last loaded Procurement dashboard."
      action={{ label: "Retry dashboard", onAction: () => void dashboard.refetch() }} /> : null}
    <DashboardContent key={user.id} data={dashboard.data} />
  </div>;
}
