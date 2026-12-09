import { useEffect, useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Field";
import { PageState } from "../../components/ui/PageState";
import { ProjectId } from "../../components/projects/ProjectId";
import { executionApi, executionKeys, type ExecutionQuery } from "../execution/executionApi";
import { ExecutionDetailPanel } from "../execution/ExecutionDetailPanel";
import { executionStatusLabels } from "../execution/executionPresentation";
import { VendorAssignmentList } from "./VendorAssignmentList";
import { VendorExecutionIcon } from "./VendorExecutionIcon";
import "./vendorWork.css";
import "./vendorProjects.css";

export function VendorProjectDetailPage() {
  const { projectId } = useParams();
  const { user, authorization, reviewSession } = useAuth();
  const allowed = user?.role === "vendor" && user.vendorId && hasFrontendPermission(authorization, "procurement.vendor_work.read") && hasFrontendPermission(authorization, "execution.tracker.read");
  if (!allowed || !projectId) return <PageState state="error" message="This project is not available to your account." />;
  const identity = `${user.id}:${user.vendorId}:${reviewSession?.id ?? ""}`;
  return <ProjectDetail key={`${identity}:${projectId}`} identity={identity} vendorId={user.vendorId!} projectId={projectId} />;
}

function ProjectDetail({ identity, vendorId, projectId }: { identity: string; vendorId: string; projectId: string }) {
  const id = useId();
  const [filters, setFilters] = useState<ExecutionQuery>({ limit: 20, offset: 0, sort: "due_asc" });
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({ queryKey: executionKeys.vendorProject(identity, projectId, filters), queryFn: ({ signal }) => executionApi.vendorProject(projectId, filters, signal), retry: false, placeholderData: keepPreviousData, refetchInterval: 15_000, refetchIntervalInBackground: false });
  const mismatch = Boolean(query.data && (query.data.project.projectId !== projectId || query.data.items.some(work => work.projectId !== projectId || work.vendorId !== vendorId)));
  const denied = mismatch || (query.error instanceof ApiError && [401, 403, 404].includes(query.error.status));
  const data = denied ? undefined : query.data;
  useEffect(() => {
    if (selected || !data || query.isFetching || query.isError || data.offset !== filters.offset || data.limit <= 0) return;
    const lastOffset = data.total ? Math.floor((data.total - 1) / data.limit) * data.limit : 0;
    if (data.offset > lastOffset) setFilters(old => ({ ...old, offset: lastOffset }));
  }, [data, selected, query.isFetching, query.isError, filters.offset]);
  const canOpen = !query.isFetching && !query.isError && !denied;
  return <section className="vendor-projects vendor-execution-reference" aria-labelledby={`${id}-title`} aria-busy={query.isFetching}>
    <Link className="vendor-projects__back" to="/vendor/projects">Back to All Projects</Link>
    <header className="vendor-projects__header vendor-reference__heading"><span className="vendor-reference__heading-icon"><VendorExecutionIcon name="package" /></span><div><h1 id={`${id}-title`}>{data?.project.projectName ?? "Project details"}</h1>{data ? <ProjectId projectNumber={data.project.projectNumber} /> : null}</div><Button className="vendor-reference__refresh" size="compact" disabled={query.isFetching} onClick={() => void query.refetch()}><VendorExecutionIcon name="refresh" />Refresh project</Button></header>
    <details className="vendor-reference__section" open>
      <summary className="vendor-reference__section-header"><VendorExecutionIcon name="chevron" /><VendorExecutionIcon name="package" /><h2>Your work{data && !query.isError ? ` (${data.project.workCount})` : ""}</h2><span className="vendor-reference__count">{query.isPending ? "Loading" : query.isError || !data ? "Unavailable" : `${data.project.workCount} ${data.project.workCount === 1 ? "Main Line" : "Main Lines"}`}</span></summary>
      <div className="vendor-reference__body">
    {query.isPending ? <PageState state="loading" message="Loading your project work…" /> : denied ? <PageState state="error" message="This project is not available to your account." /> : query.isError ? <PageState state="error" message="Project work could not be refreshed. Try again before updating work." action={{ label: "Try again", onAction: () => void query.refetch() }} /> : data ? <>
      <div className="vendor-projects__work-summary"><p>{data.project.counts.open} open · {data.project.counts.awaitingVerification} awaiting verification · {data.project.counts.verified} site verified · {data.project.counts.clientAccepted} Client accepted</p></div>
      <div className="vendor-projects__filters vendor-reference__filters"><div className="vendor-reference__search"><VendorExecutionIcon name="search" /><label className="sr-only" htmlFor={`${id}-search`}>Search your work</label><Input id={`${id}-search`} type="search" maxLength={200} disabled={Boolean(selected)} placeholder="Main Line, room or order" value={filters.q ?? ""} onChange={event => setFilters(old => ({ ...old, q: event.target.value, offset: 0 }))} /></div><Field id={`${id}-status`} label="Execution status">{props => <Select {...props} disabled={Boolean(selected)} value={filters.status ?? ""} onChange={event => setFilters(old => ({ ...old, status: (event.target.value || undefined) as ExecutionQuery["status"], offset: 0 }))}><option value="">All statuses</option>{Object.entries(executionStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>}</Field></div>
      {data.items.length ? <div inert={!canOpen || Boolean(selected) ? true : undefined}><VendorAssignmentList showProjectFacts items={data.items} offset={data.offset} onOpen={assignmentId => { if (canOpen && data.items.some(work => work.id === assignmentId && work.projectId === projectId && work.vendorId === vendorId)) setSelected(assignmentId); }} /></div> : <PageState state="empty" message={filters.q || filters.status ? "No work matches these filters." : "No accessible work is available in this project."} />}
      <nav className="vendor-projects__pagination vendor-reference__pagination" aria-label="Project work pages"><span>{data.total} Main Lines</span><Button variant="secondary" size="compact" disabled={!data.offset || query.isFetching || Boolean(selected)} onClick={() => setFilters(old => ({ ...old, offset: Math.max(0, data.offset - data.limit) }))}>Previous work</Button><span>Page {data.total ? Math.floor(data.offset / data.limit) + 1 : 0} of {Math.ceil(data.total / data.limit)}</span><Button variant="secondary" size="compact" disabled={query.isFetching || Boolean(selected) || data.offset + data.limit >= data.total} onClick={() => setFilters(old => ({ ...old, offset: data.offset + data.limit }))}>Next work</Button></nav>
    </> : null}
      </div>
    </details>
    {selected && !denied ? <ExecutionDetailPanel key={selected} assignmentId={selected} vendor expectedProjectId={projectId} contextUnavailable={query.isError || query.isFetching} onClose={() => setSelected(null)} /> : null}
  </section>;
}
