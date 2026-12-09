import { useEffect, useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Field";
import { PageState } from "../../components/ui/PageState";
import { ProjectId } from "../../components/projects/ProjectId";
import { executionApi, executionKeys, type VendorProjectsQuery } from "../execution/executionApi";
import { VendorExecutionIcon } from "./VendorExecutionIcon";
import "./vendorWork.css";
import "./vendorProjects.css";

export function VendorProjectsPage() {
  const { user, authorization, reviewSession } = useAuth();
  const allowed = user?.role === "vendor" && user.vendorId && hasFrontendPermission(authorization, "procurement.vendor_work.read") && hasFrontendPermission(authorization, "execution.tracker.read");
  if (!allowed) return <PageState state="error" message="You do not have access to vendor projects." />;
  const identity = `${user.id}:${user.vendorId}:${reviewSession?.id ?? ""}`;
  return <ProjectList key={identity} identity={identity} />;
}

function ProjectList({ identity }: { identity: string }) {
  const id = useId();
  const [filters, setFilters] = useState<VendorProjectsQuery>({ limit: 20, offset: 0, activity: "all" });
  const query = useQuery({ queryKey: executionKeys.vendorProjects(identity, filters), queryFn: ({ signal }) => executionApi.vendorProjects(filters, signal), retry: false, placeholderData: keepPreviousData, refetchInterval: 15_000, refetchIntervalInBackground: false });
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const data = denied ? undefined : query.data;
  useEffect(() => {
    if (!data || query.isFetching || query.isError || data.offset !== filters.offset || data.limit <= 0) return;
    const lastOffset = data.total ? Math.floor((data.total - 1) / data.limit) * data.limit : 0;
    if (data.offset > lastOffset) setFilters(old => ({ ...old, offset: lastOffset }));
  }, [data, query.isFetching, query.isError, filters.offset]);
  return <section className="vendor-projects vendor-execution-reference" aria-labelledby={`${id}-title`} aria-busy={query.isFetching}>
    <header className="vendor-projects__header vendor-reference__heading"><span className="vendor-reference__heading-icon"><VendorExecutionIcon name="package" /></span><div><h1 id={`${id}-title`}>All Projects</h1><p>Projects with your assigned work.</p></div><Button className="vendor-reference__refresh" size="compact" disabled={query.isFetching} onClick={() => void query.refetch()}><VendorExecutionIcon name="refresh" />Refresh projects</Button></header>
    <details className="vendor-reference__section" open>
      <summary className="vendor-reference__section-header"><VendorExecutionIcon name="chevron" /><VendorExecutionIcon name="package" /><span>Project List</span><span className="vendor-reference__count">{query.isPending ? "Loading" : query.isError || !data ? "Unavailable" : `${data.total} ${data.total === 1 ? "Project" : "Projects"}`}</span></summary>
      <div className="vendor-reference__body">
    <div className="vendor-projects__filters vendor-reference__filters">
      <div className="vendor-reference__search"><VendorExecutionIcon name="search" /><label className="sr-only" htmlFor={`${id}-search`}>Search projects</label><Input id={`${id}-search`} type="search" maxLength={200} placeholder="Project name or ID" value={filters.q ?? ""} onChange={event => setFilters(old => ({ ...old, q: event.target.value, offset: 0 }))} /></div>
      <Field id={`${id}-activity`} label="Show">{props => <Select {...props} value={filters.activity} onChange={event => setFilters(old => ({ ...old, activity: event.target.value as "all" | "active", offset: 0 }))}><option value="all">All Projects</option><option value="active">Active work</option></Select>}</Field>
    </div>
    {query.isPending ? <PageState state="loading" message="Loading your projects…" /> : denied ? <PageState state="error" message="Your projects are unavailable. Refresh your access before continuing." /> : query.isError ? <PageState state="error" message="Projects could not be refreshed. Try again before opening project details." action={{ label: "Try again", onAction: () => void query.refetch() }} /> : data ? <>
      {data.items.length ? <div className="vendor-projects__table-wrap" role="region" aria-label="Your projects" tabIndex={0}><table><thead><tr><th scope="col">Project</th><th scope="col">Your work</th><th scope="col">Execution</th><th scope="col">Action</th></tr></thead><tbody>{data.items.map(project => <tr key={project.projectId}>
        <th scope="row"><strong>{project.projectName}</strong><small><ProjectId projectNumber={project.projectNumber} /></small></th>
        <td>{project.workCount} {project.workCount === 1 ? "Main Line" : "Main Lines"}</td>
        <td><div className="vendor-projects__states"><span>{project.counts.open} open</span><span>{project.counts.awaitingVerification} awaiting verification</span><span>{project.counts.verified} site verified</span><span>{project.counts.clientAccepted} Client accepted</span></div></td>
        <td><Link className="vendor-projects__details" to={`/vendor/projects/${encodeURIComponent(project.projectId)}`} aria-label={`View Details: ${project.projectName}`}>View Details</Link></td>
      </tr>)}</tbody></table></div> : <PageState state="empty" message={filters.q || filters.activity === "active" ? "No projects match these filters." : "No assigned projects yet."} />}
      <nav className="vendor-projects__pagination vendor-reference__pagination" aria-label="Project pages"><span>{data.total} {data.total === 1 ? "project" : "projects"}</span><Button size="compact" variant="secondary" disabled={!data.offset || query.isFetching} onClick={() => setFilters(old => ({ ...old, offset: Math.max(0, data.offset - data.limit) }))}>Previous projects</Button><span>Page {data.total ? Math.floor(data.offset / data.limit) + 1 : 0} of {Math.ceil(data.total / data.limit)}</span><Button size="compact" variant="secondary" disabled={query.isFetching || data.offset + data.limit >= data.total} onClick={() => setFilters(old => ({ ...old, offset: data.offset + data.limit }))}>Next projects</Button></nav>
    </> : null}
      </div>
    </details>
  </section>;
}
