import { KeyCollectionHeader } from "../workflow/KeyCollectionHeader";
import { ProjectId } from "../../components/projects/ProjectId";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useInRouterContext, useLocation, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageState } from "../../components/ui/PageState";
import { procurementError } from "../procurement/procurementPresentation";
import { executionApi, executionKeys, type ExecutionCounts, type ExecutionQuery, type ExecutionWork } from "./executionApi";
import { useExecutionConnection } from "./ExecutionLiveProvider";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { ExecutionPriorityDeadlineSummary, ExecutionUnissuedPriorityDeadlines } from "./ExecutionPriorityDeadlineSummary";
import { ExecutionDetailPanel } from "./ExecutionDetailPanel";
import { VendorAccessPanel } from "./VendorAccessPanel";
import { ExecutionPolicyPanel } from "./ExecutionPolicyPanel";
import { executionPageDeadlineRefreshInterval, executionDate, executionLabel, executionStatusLabels, executionTime } from "./executionPresentation";
import { SiteManagerProjectPage } from "../site-manager/SiteManagerProjectPage";
import { AssignedProjectOverview } from "../projects/AssignedProjectOverview";
import { useAssignedProject } from "../projects/projectReadQueries";
import { ProjectWorkflowPanel } from "../workflow/ProjectWorkflowPanel";
import { VendorExecutionSummary } from "../vendor/VendorExecutionSummary";
import { VendorExecutionIcon } from "../vendor/VendorExecutionIcon";
import { VendorAssignmentList } from "../vendor/VendorAssignmentList";
import "./execution.css";

export type ExecutionConnectionState = "live" | "connecting" | "polling" | "offline" | "denied";
export function ExecutionConnection({ state }: { state: ExecutionConnectionState }) {
  const labels: Record<ExecutionConnectionState, string> = { live: "Live updates", connecting: "Connecting to updates", polling: "Refreshing every 15 seconds", offline: "Offline · updates may be stale", denied: "Live access unavailable" };
  return <span className="execution__connection" data-state={state} role="status">{labels[state]}</span>;
}

export function ExecutionSummary({ counts }: { counts: ExecutionCounts }) {
  return <dl className="execution__counts" aria-label="Execution counts">
    {([ ["Open", counts.open], ["Missing updates", counts.missing], ["Blocked", counts.blocked], ["Overdue", counts.overdue], ["Awaiting verification", counts.awaitingVerification], ["Site verified", counts.verified], ["Client accepted", counts.clientAccepted], ["Needs setup", counts.setupRequired] ] as const).map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function ExecutionPagination({ offset, count, total, busy, onChange }: { offset: number; count: number; total: number; busy: boolean; onChange: (offset: number) => void }) {
  return <div className="execution__pagination"><span>{total ? `${offset + 1}–${offset + count} of ${total}` : "0 results"}</span><div><Button size="compact" variant="secondary" disabled={offset === 0 || busy} onClick={() => onChange(Math.max(0, offset - 25))}>Previous</Button><Button size="compact" variant="secondary" disabled={offset + count >= total || busy} onClick={() => onChange(offset + count)}>Next</Button></div></div>;
}

type LegacyRenderer = (id: string, close: () => void) => ReactNode;
interface WorkspaceProps {
  projectId?: string;
  projectName?: string;
  showProjectIdentity?: boolean;
  vendor?: boolean;
  connection?: ExecutionConnectionState;
  renderLegacy?: LegacyRenderer;
}

function ExecutionWorkspace({ projectId, projectName, showProjectIdentity = false, vendor = false, connection: suppliedConnection, renderLegacy }: WorkspaceProps) {
  const liveConnection = useExecutionConnection();
  const connection = suppliedConnection ?? liveConnection;
  const routed = useInRouterContext();
  const id = useId();
  const [filters, setFilters] = useState<ExecutionQuery>({ limit: 25, offset: 0, ...(vendor ? { sort: "due_asc" as const } : {}) });
  const [selected, setSelected] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const query = useQuery({ queryKey: vendor ? executionKeys.mine(filters) : executionKeys.project(projectId!, filters), queryFn: ({ signal }) => vendor ? executionApi.mine(filters, signal) : executionApi.project(projectId!, filters, signal), enabled: vendor || Boolean(projectId), refetchInterval: current => {
    if (connection === "denied" || (current.state.error instanceof ApiError && [401, 403].includes(current.state.error.status))) return false;
    return connection === "live" ? executionPageDeadlineRefreshInterval(current.state.data) : 15_000;
  }, refetchIntervalInBackground: false });
  const denied = query.error instanceof ApiError && [401,403].includes(query.error.status);
  const data = denied ? undefined : query.data;
  function filter(key: keyof ExecutionQuery, value: string) { setFilters(old => ({ ...old, [key]: value || undefined, offset: 0 })); }
  if (vendor) return <section className="execution vendor-execution-reference" aria-label="Vendor execution workspace">
    {routed ? <NotificationSelection onSelect={setSelected} /> : null}
    <header className="vendor-reference__heading">
      <span className="vendor-reference__heading-icon"><VendorExecutionIcon name="package" /></span>
      <div><h1>Execution &amp; Work Summary</h1><p>Track works, execution status and pending actions</p></div>
      <Button className="vendor-reference__refresh" busy={query.isFetching} onClick={() => void query.refetch()}><VendorExecutionIcon name="refresh" />Refresh</Button>
    </header>
    {["offline", "denied"].includes(connection) ? <ExecutionConnection state={connection} /> : null}
    <details className="vendor-reference__section" open>
      <summary className="vendor-reference__section-header"><VendorExecutionIcon name="chevron" /><VendorExecutionIcon name="package" /><span>Work Execution List{data ? ` (${data.total})` : ""}</span><span className="vendor-reference__count">{data ? `${data.total} Works` : query.isPending ? "Loading" : "Unavailable"}</span></summary>
      <div className="vendor-reference__body">
        <VendorExecutionSummary summary={query.isError ? undefined : data?.vendorSummary} loading={query.isPending} unavailable={query.isError || (!query.isPending && !data?.vendorSummary)} />
        <div className="execution__filters vendor-reference__filters">
          <div className="vendor-reference__search"><VendorExecutionIcon name="search" /><label className="sr-only" htmlFor={`${id}-search`}>Search Main Lines</label><Input id={`${id}-search`} type="search" placeholder="Search by work / main line / room..." value={filters.q ?? ""} onChange={event => filter("q", event.target.value)} /></div>
          <Field id={`${id}-status`} label="Execution Status">{props => <Select {...props} value={filters.status ?? ""} onChange={event => filter("status", event.target.value)}><option value="">All Status</option>{Object.entries(executionStatusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</Select>}</Field>
          <Field id={`${id}-flag`} label="Needs Attention">{props => <Select {...props} value={filters.flag ?? ""} onChange={event => filter("flag", event.target.value)}><option value="">All</option><option value="missing_update">Missing update</option><option value="overdue">Overdue work</option><option value="blocked">Blocked</option><option value="setup_required">Needs setup</option></Select>}</Field>
          <Field id={`${id}-sort`} label="Sort by">{props => <Select {...props} value={filters.sort ?? "due_asc"} onChange={event => filter("sort", event.target.value)}><option value="due_asc">Due Date (Earliest)</option><option value="due_desc">Due Date (Latest)</option><option value="work_name_asc">Work Name (A–Z)</option></Select>}</Field>
        </div>
        {query.isPending ? <PageState state="loading" message="Loading Main Line assignments…" /> : denied ? <PageState state="error" message="You no longer have access to this execution tracker." /> : !data ? <PageState state="error" message={procurementError(query.error,"Assignments could not be loaded.")} action={{ label: "Try again", onAction: () => void query.refetch() }} /> : <>
          {query.isError ? <InlineMessage tone="warning">Refresh failed. The assignments shown may be out of date. Retry before making a decision.</InlineMessage> : null}
          {data.items.length ? <VendorAssignmentList items={data.items} offset={data.offset} onOpen={setSelected} /> : <PageState state="empty" message={filters.q || filters.flag || filters.status ? "No assignments match these filters." : "No issued Main Line work is available here yet."} />}
          <div className="execution__pagination vendor-reference__pagination"><span>Showing {data.total ? `${data.offset + 1} – ${data.offset + data.items.length} of ${data.total}` : "0 of 0"}</span>{data.offset > 0 || data.offset + data.items.length < data.total ? <div><Button size="compact" variant="secondary" disabled={data.offset === 0 || query.isFetching} onClick={() => setFilters(old => ({ ...old, offset: Math.max(0, data.offset - 25) }))}>Previous</Button><Button size="compact" variant="secondary" disabled={data.offset + data.items.length >= data.total || query.isFetching} onClick={() => setFilters(old => ({ ...old, offset: data.offset + data.items.length }))}>Next</Button></div> : null}</div>
        </>}
      </div>
    </details>
    {selected && !denied ? <ExecutionDetailPanel key={selected} assignmentId={selected} vendor timezone={data?.policy?.timezone} onClose={() => setSelected(null)} renderLegacy={renderLegacy} /> : null}
  </section>;
  return <section className="execution" aria-label={vendor ? "Vendor execution workspace" : `${projectName ?? "Project"} execution tracker`}>
    {routed ? <NotificationSelection onSelect={setSelected} /> : null}
    <div className="execution__heading"><div>{!vendor ? <h2>Execution tracker</h2> : null}{showProjectIdentity && projectId && data?.project?.id === projectId ? <p>{data.project.name} · <ProjectId projectNumber={data.project.projectNumber} /></p> : null}{!vendor ? <p>Vendor reports, Project Manager verification and Client acceptance remain separate.</p> : null}</div><div className="execution__actions">{!vendor || ["offline", "denied"].includes(connection) ? <ExecutionConnection state={connection} /> : null}<Button size="compact" variant="secondary" busy={query.isFetching} onClick={() => void query.refetch()}>Refresh</Button>{data?.canManagePolicy && projectId ? <Button size="compact" variant="secondary" onClick={() => setPolicyOpen(true)}>Reporting schedule</Button> : null}</div></div>
    {data ? <ExecutionSummary counts={data.counts} /> : null}

    <div className="execution__toolbar"><div className="execution__filters">
      <Field id={`${id}-search`} label="Search Main Lines">{props => <Input {...props} type="search" placeholder={vendor ? "Work, project, room…" : "Main Line, vendor, room, order…"} value={filters.q ?? ""} onChange={event => filter("q", event.target.value)} />}</Field>
      <Field id={`${id}-status`} label="Execution status">{props => <Select {...props} value={filters.status ?? ""} onChange={event => filter("status", event.target.value)}><option value="">All statuses</option>{Object.entries(executionStatusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</Select>}</Field>
      <Field id={`${id}-flag`} label="Needs attention">{props => <Select {...props} value={filters.flag ?? ""} onChange={event => filter("flag", event.target.value)}><option value="">All assignments</option><option value="missing_update">Missing update</option><option value="overdue">Overdue work</option><option value="blocked">Blocked</option><option value="setup_required">Needs setup</option></Select>}</Field>
    </div></div>
    {query.isPending ? <PageState state="loading" message="Loading Main Line assignments…" /> : denied ? <PageState state="error" message="You no longer have access to this execution tracker." /> : query.isError && !data ? <PageState state="error" message={procurementError(query.error,"Assignments could not be loaded.")} action={{ label: "Try again", onAction: () => void query.refetch() }} /> : data ? <>
      {query.isError ? <InlineMessage tone="warning">Refresh failed. The assignments shown may be out of date. Retry before making a decision.</InlineMessage> : null}
      {!vendor && data.policy ? <p className="execution__policy-summary">{data.policy.timezone} · Reminder {data.policy.reminderTime} · Update deadline {data.policy.deadlineTime} · Escalation {data.policy.escalationTime}</p> : null}
      {!vendor ? <ExecutionUnissuedPriorityDeadlines items={data.unissuedPriorityDeadlines} /> : null}
      {data.items.length ? <div className="execution__table-wrap" role="region" aria-label="Main Line assignments" tabIndex={0}><table className="execution__table"><thead><tr><th scope="col">Main Line / issued scope</th><th scope="col">Vendor</th><th scope="col">Execution</th><th scope="col">Daily update</th><th scope="col">Commitment</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.items.map(work => <WorkRow key={work.id} work={work} vendor={false} onOpen={() => setSelected(work.id)} />)}</tbody></table></div>
        : <PageState state="empty" message={filters.q || filters.flag || filters.status ? "No assignments match these filters." : "No issued Main Line work is available here yet."} />}
      <ExecutionPagination offset={data.offset} count={data.items.length} total={data.total} busy={query.isFetching} onChange={offset => setFilters(old => ({ ...old, offset }))} />
    </> : null}
    {selected && !denied ? <ExecutionDetailPanel key={selected} assignmentId={selected} vendor={vendor} timezone={data?.policy?.timezone} onClose={() => setSelected(null)} renderLegacy={renderLegacy} /> : null}
    {policyOpen && data?.canManagePolicy && projectId ? <ExecutionPolicyPanel projectId={projectId} onClose={() => setPolicyOpen(false)} /> : null}
  </section>;
}

function WorkRow({ work, vendor, onOpen }: { work: ExecutionWork; vendor: boolean; onOpen: () => void }) {
  const timezone = work.timezone;
  return <tr><td><strong>{work.itemName}</strong><small>{[work.mainBasketName,work.subBasketName,work.roomName].filter(Boolean).join(" · ")}</small><small>{work.orderNumber} · Revision {work.orderRevision}{work.quantityMilliUnits !== null && work.uomCode ? ` · ${work.quantityMilliUnits / 1000} ${work.uomCode}` : " · Issued quantity unavailable"}</small>{!work.sourceAvailable ? <small>Configuration link unavailable</small> : null}</td><td>{vendor ? <>{work.projectName}<small><ProjectId projectNumber={work.projectNumber} /></small></> : work.vendorName}<small>Next: {executionLabel(work.nextOwner)}</small></td><td><span className="execution__status" data-status={work.status}>{work.tracking === "legacy_review" && work.legacyStatus === "submitted_for_client" ? "With Client (existing review)" : executionStatusLabels[work.status]}</span><small>{work.progress}% vendor reported</small>{work.verification ? <small>Site verified {executionDate(work.verification.verifiedAt)}</small> : null}{work.flags.map(flag => <span className="execution__flag" key={flag}>{executionLabel(flag)}</span>)}</td><td>{executionLabel(work.daily.state)}<small>{work.daily.dueAt ? `Due ${executionTime(work.daily.dueAt,timezone)} (${timezone})` : "No daily report due"}</small><small>{executionTime(work.latestReportAt,timezone)}</small></td><td>{work.schedule ? executionDate(work.schedule.finishDate) : "Schedule not confirmed"}<small>Issued target: {work.originalTargetDate ? executionDate(work.originalTargetDate) : "Not set"}</small><ExecutionPriorityDeadlineSummary deadline={work.priorityDeadline} />{work.hold ? <small>On hold until review {executionDate(work.hold.reviewDate)}</small> : null}</td><td><Button size="compact" variant="secondary" onClick={onOpen} aria-label={`Open ${work.itemName}, ${work.orderNumber}, ${work.roomName || work.vendorName}`}>Open</Button></td></tr>;
}

export function VendorExecutionWorkspace({ renderLegacy, connection }: { renderLegacy?: LegacyRenderer; connection?: ExecutionConnectionState }) { return <ExecutionWorkspace vendor renderLegacy={renderLegacy} connection={connection} />; }
export function ProjectExecutionTracker({ projectId, projectName, connection, showProjectIdentity = false }: { projectId: string; projectName?: string; connection?: ExecutionConnectionState; showProjectIdentity?: boolean }) { return <ExecutionWorkspace projectId={projectId} projectName={projectName} connection={connection} showProjectIdentity={showProjectIdentity} />; }
export function ProjectExecutionPage({ projectId: suppliedProjectId, embedded = false, showProjectDeadline = true }: { projectId?: string; embedded?: boolean; showProjectDeadline?: boolean }) {
  const auth = useAuth();
  const { projectId: routeProjectId } = useParams();
  const projectId = suppliedProjectId ?? routeProjectId;
  const details = useAssignedProject(projectId ?? "", auth.user?.role === "site_manager");
  return <div className="execution">{!embedded ? <PageHeader id="project-execution-title" eyebrow="Project execution" title={details.project?.name ?? (auth.user?.role === "site_manager" ? "Work monitoring" : "Main Line workflow")} description={auth.user?.role === "site_manager" ? "Review vendor photos, work status and completed work." : "Track commitments, daily reports and verified completion."} metadata={details.project ? <ProjectId projectNumber={details.project.projectNumber} /> : undefined} actions={projectId ? <div className="project-status-header-actions">{details.project ? <KeyCollectionHeader projectId={details.project.id} projectName={details.project.name} /> : null}<ProjectStatusButton projectId={projectId} projectName={details.project?.name} presentation="chip" /></div> : undefined} /> : null}
    {details.project ? <><AssignedProjectOverview project={details.project} />{hasFrontendPermission(auth.authorization, "projects.design_workflow.read") ? <ProjectWorkflowPanel showAppointmentTimer={false} projectId={details.project.id} showInitialPayment={false} /> : null}</>
      : details.canRead && details.query.isPending ? <PageState state="loading" message="Loading project details…" />
        : details.canRead && details.query.isError ? <PageState state="error" message={procurementError(details.query.error, "Project details could not be loaded.")} action={{ label: "Retry project details", onAction: () => void details.query.refetch() }} /> : null}
    {projectId ? <>{auth.user?.role === "site_manager" ? <SiteManagerProjectPage projectId={projectId} embedded showProjectDeadline={showProjectDeadline} showProjectIdentity={!embedded && !details.project} /> : <ProjectExecutionTracker projectId={projectId} showProjectIdentity={!embedded && !details.project} />}<VendorAccessPanel projectId={projectId} /></> : <PageState state="error" message="A project is required to open this tracker." />}</div>;
}

export function ExecutionPortfolioPage() {
  const connection = useExecutionConnection();
  const [filters,setFilters] = useState<ExecutionQuery>({ limit: 25, offset: 0 });
  const projects = useQuery({ queryKey: executionKeys.projects(filters), queryFn: ({ signal }) => executionApi.projects(filters, signal), refetchInterval: connection === "live" || connection === "denied" ? false : 15_000 });
  const denied = projects.error instanceof ApiError && [401,403].includes(projects.error.status);
  const data = denied ? undefined : projects.data;
  return <section className="execution"><PageHeader id="execution-portfolio-title" eyebrow="Execution oversight" title="Project execution" description="Assigned projects, reporting exceptions and completion reviews." /><div className="execution__toolbar"><Field id="execution-project-search" label="Search projects">{props => <Input {...props} type="search" value={filters.q ?? ""} onChange={event => setFilters(old => ({ ...old, q: event.target.value, offset: 0 }))} />}</Field><ExecutionConnection state={connection} /><Button variant="secondary" size="compact" busy={projects.isFetching} onClick={() => void projects.refetch()}>Refresh projects</Button></div>
    {data?.deliveryHealth ? <div className="execution__delivery-health" aria-label="Execution delivery status">
      <span>Automatic invitations: {data.deliveryHealth.accessDeliveryEnabled ? "Enabled" : "Paused"}</span>
      <span>Daily reminders: {data.deliveryHealth.schedulerEnabled ? "Enabled" : "Paused"}</span>
      {data.deliveryHealth.schedulerEnabled ? <span>Last reminder check: {data.deliveryHealth.lastSchedulerSuccessAt ? executionTime(data.deliveryHealth.lastSchedulerSuccessAt,"Asia/Kolkata") : "Not yet completed"}</span> : null}
      {data.deliveryHealth.pendingEmails > 0 ? <span>{data.deliveryHealth.pendingEmails} emails awaiting delivery</span> : null}
      {data.deliveryHealth.failedEmails > 0 ? <span role="status">{data.deliveryHealth.failedEmails} email deliveries need attention</span> : null}
      {data.deliveryHealth.lastSchedulerFailureCode ? <span role="status">The reminder service needs attention.</span> : null}
    </div> : null}
    {projects.isPending ? <PageState state="loading" message="Loading projects…" /> : denied ? <PageState state="error" message="You do not have access to execution oversight." /> : !data ? <PageState state="error" message={procurementError(projects.error,"Projects could not be loaded.")} action={{ label: "Try again", onAction: () => void projects.refetch() }} /> : <>{projects.isError ? <InlineMessage tone="warning">Refresh failed. Project counts may be out of date.</InlineMessage> : null}{data.items.length ? <div className="execution__table-wrap" role="region" aria-label="Project execution" tabIndex={0}><table className="execution__table"><thead><tr><th scope="col">Project</th><th scope="col">Open</th><th scope="col">Missing</th><th scope="col">Blocked / overdue</th><th scope="col">To verify</th><th scope="col">Site verified</th><th scope="col">Needs setup</th><th scope="col"><span className="sr-only">Open project</span></th></tr></thead><tbody>{data.items.map(project => <tr key={project.id}><td><strong>{project.name}</strong><small><ProjectId projectNumber={project.projectNumber} /></small><small>{executionLabel(project.status)}</small></td><td>{project.counts.open}</td><td>{project.counts.missing}</td><td>{project.counts.blocked} / {project.counts.overdue}</td><td>{project.counts.awaitingVerification}</td><td>{project.counts.verified}</td><td>{project.counts.setupRequired}</td><td><Link to={`/projects/${encodeURIComponent(project.id)}/execution`} aria-label={`Open ${project.name} execution`}>Open project</Link></td></tr>)}</tbody></table></div> : <PageState state="empty" message="No projects match this execution view." />}<ExecutionPagination offset={data.offset} count={data.items.length} total={data.total} busy={projects.isFetching} onChange={offset => setFilters(old => ({ ...old, offset }))} /></>}
  </section>;
}

function NotificationSelection({ onSelect }: { onSelect: (id: string) => void }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const assignment = params.get("assignment");
  useEffect(() => { if (assignment) onSelect(assignment); },[assignment,location.key,onSelect]);
  return null;
}
