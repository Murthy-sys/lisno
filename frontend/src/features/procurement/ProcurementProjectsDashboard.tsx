import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { ProcurementDashboard } from "../../../../shared/procurement/dashboard";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageState } from "../../components/ui/PageState";
import { ProcurementStageChart, ProcurementActivityChart, ProcurementPipelineChart } from "./ProcurementReferenceCharts";
import { downloadProcurementDashboardCsv } from "./procurementDashboardExport";
import "./vendorDirectory.css";
import "./procurementProjectsDashboard.css";

const procurementDashboardKey = ["procurement", "dashboard"] as const;
const stageLabels: Record<string, string> = {
  estimation: "Estimation", estimation_approval: "Estimation approval",
  design_approval: "Design approval", initial_payment: "Initial client payment"
};
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const weekLabel = (start: string, end: string) => `${shortDate.format(new Date(start))}–${shortDate.format(new Date(end))}`;

function MetricIcon({ kind }: { kind: string }) {
  const paths: Record<string, ReactNode> = {
    total: <><path d="m3 8 9-5 9 5-9 5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
    ready: <><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3M16 8l3-3"/></>,
    orders: <><path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/></>,
    waiting: <><path d="M6 3h12M6 21h12M7 3c0 6 2 7 5 9-3 2-5 3-5 9m10-18c0 6-2 7-5 9 3 2 5 3 5 9"/></>,
    complete: <><circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/></>
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{paths[kind]}</svg>;
}

function DashboardContent({ data }: { data: ProcurementDashboard }) {
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [sort, setSort] = useState<"asc" | "desc">("asc");
  const projects = new Map(data.projects.map(project => [project.id, project]));
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: data.timezone });
  const filtered = data.projects.filter(project => (stage === "all" || project.stageKey === stage) &&
    `${project.name} ${project.projectNumber ?? ""}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a,b) => (a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) * (sort === "asc" ? 1 : -1));
  const summary = data.summary;
  const cards = [
    { label: "Total projects", value: summary?.totalProjects, kind: "total" },
    { label: "Procurement ready", value: summary?.procurementReady, kind: "ready" },
    { label: "Purchase orders", value: summary?.purchaseOrders, kind: "orders", description: "Projects at the purchase-order stage" },
    { label: "In pre-procurement", value: summary?.preProcurement, kind: "waiting" },
    { label: "Completed", value: summary?.completed, kind: "complete" }
  ];
  function exportReport() {
    downloadProcurementDashboardCsv(data, filtered, { search, stage, sort });
  }
  return <>
    <header className="procurement-reference-header">
      <span className="procurement-reference-header__icon"><MetricIcon kind="orders" /></span>
      <div><div className="procurement-reference-title"><h1 id="workspace-title">Procurement dashboard</h1><span className="procurement-reference-ready">Ready for staged access</span></div>
        <p>Track procurement readiness, project pipeline and your performance.</p></div>
      <div className="procurement-reference-header__actions"><span className="procurement-reference-period">Last 28 days</span><button type="button" onClick={exportReport}>Export report</button></div>
    </header>
    <dl className="procurement-reference-metrics">{cards.map(card => <div key={card.kind} className={`procurement-reference-metric procurement-reference-metric--${card.kind}`}>
      <span className="procurement-reference-metric__icon"><MetricIcon kind={card.kind}/></span>
      <div><dt>{card.label}</dt><dd>{card.value === undefined ? "Unavailable" : card.value.toLocaleString("en-IN")}</dd><p>{card.description ?? "Current portfolio"}</p></div>
    </div>)}</dl>
    <div className="procurement-reference-main">
      <section className="procurement-insights__section" aria-labelledby="procurement-insights-projects">
        <div className="procurement-reference-projects-heading"><div><h2 id="procurement-insights-projects">Projects</h2><p>All projects and their current procurement stage.</p></div>
          <div className="procurement-reference-filters"><input type="search" aria-label="Search projects" placeholder="Search projects…" value={search} onChange={event => setSearch(event.target.value)}/>
            <select aria-label="Filter by stage" value={stage} onChange={event => setStage(event.target.value)}><option value="all">Stage: All</option>{data.stageDistribution?.map(bucket => <option key={bucket.stageKey} value={bucket.stageKey}>{bucket.label}</option>)}</select></div></div>
        {data.projects.length ? <><div className="vendor-directory__table-wrap procurement-insights__table" data-bounded={filtered.length > 10 || undefined} role="region" tabIndex={0} aria-label="Procurement projects table">
          <table className="procurement-reference-table"><thead><tr><th scope="col" aria-sort={sort === "asc" ? "ascending" : "descending"}><button type="button" onClick={() => setSort(sort === "asc" ? "desc" : "asc")}>Project <span aria-hidden="true">{sort === "asc" ? "↑" : "↓"}</span></button></th><th scope="col">Project ID</th><th scope="col">Current stage</th><th scope="col">Last procurement activity</th><th scope="col">Actions</th></tr></thead>
          <tbody>{filtered.map(project => <tr key={project.id}><th scope="row">{project.canOpen ? <Link to={`/procurement/projects/${encodeURIComponent(project.id)}`}>{project.name}</Link> : project.name}</th><td>{project.projectNumber ?? "Not assigned"}</td><td><span className={`procurement-stage-badge procurement-stage-badge--${project.stageKey}`}>{project.status}</span></td><td>{project.latestActivityAt ? <time dateTime={project.latestActivityAt}>{date.format(new Date(project.latestActivityAt))}</time> : <span aria-label="No recorded activity">—</span>}</td><td>{project.canOpen ? <Link className="procurement-reference-view" aria-label={`View ${project.name}`} to={`/procurement/projects/${encodeURIComponent(project.id)}`}>View</Link> : <span>Unavailable</span>}</td></tr>)}</tbody></table>
        </div>{!filtered.length ? <p>No projects match these filters.</p> : null}<p className="procurement-reference-count" role="status">{filtered.length} of {data.projects.length} projects</p></> : <p>No projects in your Procurement workspace yet.</p>}
      </section>
      {data.stageDistribution ? <ProcurementStageChart total={data.projects.length} buckets={data.stageDistribution.map(bucket => ({id:bucket.stageKey,label:bucket.label,projectIds:bucket.projectIds}))} projects={projects}/> : <section className="procurement-insights__section"><h2>Projects by stage</h2><p>Stage distribution is unavailable.</p></section>}
    </div>
    <div className="procurement-insights__charts"><ProcurementActivityChart buckets={data.weeks.map(week => ({...week,id:week.startsOn,label:weekLabel(week.startsOn,week.endsOn)}))} projects={projects}/><ProcurementPipelineChart buckets={data.pipeline.map(bucket => ({...bucket,id:bucket.stage,label:stageLabels[bucket.stage]}))} projects={projects}/></div>
    {data.needsReviewProjectIds.length ? <details className="procurement-insights__section"><summary>Needs review ({data.needsReviewProjectIds.length})</summary><p>Source data is incomplete for these projects.</p><ul>{data.needsReviewProjectIds.map(id => { const project=projects.get(id); return project ? <li key={id}>{project.canOpen ? <Link to={`/procurement/projects/${encodeURIComponent(id)}`}>{project.name}</Link> : project.name}</li> : null; })}</ul></details> : null}
  </>;
}

function DashboardState({children}: {children: ReactNode}) {
  return <><h1 id="workspace-title">Procurement dashboard</h1>{children}</>;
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
  if (!allowed || denied) return <DashboardState><PageState state="error" message="You do not have permission to view the Procurement dashboard." /></DashboardState>;
  if (dashboard.isPending) return <DashboardState><PageState state="loading" message="Loading Procurement dashboard…" /></DashboardState>;
  if (!dashboard.data) return <DashboardState><PageState state="error" message="The Procurement dashboard could not be loaded."
    action={{ label: "Retry dashboard", onAction: () => void dashboard.refetch() }} /></DashboardState>;
  return <div className="vendor-directory procurement-insights" aria-busy={dashboard.isFetching || undefined}>
    {dashboard.isError ? <PageState state="error" message="Showing the last loaded Procurement dashboard."
      action={{ label: "Retry dashboard", onAction: () => void dashboard.refetch() }} /> : null}
    <DashboardContent key={user.id} data={dashboard.data} />
  </div>;
}
