import { ClientPaymentPanels } from "./ClientPaymentPanels";
import { KeyCollectionHeader } from "../workflow/KeyCollectionHeader";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { ProjectId } from "../../components/projects/ProjectId";
import { ProjectChatNavigation } from "../messages";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { PageHeader } from "../../components/ui/PageHeader";
import { EstimateReviewPanel } from "../estimates/EstimateReviewPanel";
import { ClientEstimateDesignReview } from "../estimates/ClientEstimateDesignReview";
import { clientRenderReviewScope } from "../leads/renderPdfApi";
import { estimateDesignKeys } from "../leads/estimateDesignApi";
import type { EstimateQueueItem } from "../estimates/estimateWorkflowApi";
import { Button } from "../../components/ui/Button";
import { ClientEstimateQueryProvider, useClientEstimates } from "../estimates/clientEstimateQuery";
import type { ClientDesignVersion } from "../../api/types";
import { FilePreview } from "../../components/ui/FilePreview";
import { AsyncState } from "../../components/ui/AsyncState";
import { clientKeys, getClientProject, getClientVersions } from "./clientApi";
import { DesignSectionReview } from "./DesignSectionReview";
import { ProjectWorkflowPanel } from "../workflow/ProjectWorkflowPanel";
import { ClientVendorWorkReview } from "./ClientVendorWorkReview";
import { ClientSiteCompletionReview } from "./ClientSiteCompletionReview";
import { ClientEstimationWorkspace } from "./ClientEstimationWorkspace";
import { ClientProjectPhasePanel } from "./ClientProjectPhasePanel";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import { useDesignWorkflowQuery } from "../workflow/useDesignWorkflowQuery";
import { SalesFeedback } from "./SalesFeedback";
import { ClientDesignSignoffSection, useClientDesignSignoff } from "../workflow/ClientDesignSignoffSection";
import "./clientWorkflow.css";

export function ClientProject() {
  return <ClientEstimateQueryProvider><ProjectContent /></ClientEstimateQueryProvider>;
}

function ProjectContent() {
  const { projectId = "" } = useParams();
  const location = useLocation();
  const renderOnly = location.hash === "#render-review";
  const queryClient = useQueryClient();
  const projectQuery = useQuery({ queryKey: clientKeys.project(projectId), queryFn: () => getClientProject(projectId), enabled: Boolean(projectId) });
  const versionsQuery = useQuery({ queryKey: clientKeys.versions(projectId), queryFn: () => getClientVersions(projectId), enabled: Boolean(projectId) });
  const requiresPublication = projectQuery.data?.estimationWorkflowVersion === 2 || projectQuery.data?.estimationWorkflowVersion === 3;
  const reviews = useClientEstimates();
  const { data: workflow } = useDesignWorkflowQuery(projectId);
  const spacePlanning = workflow?.projectStages?.find(stage => stage.type === "space_planning_tentative_look_feel")?.operational?.spacePlanning;
  const pendingRender = spacePlanning?.reviewStatus === "awaiting_client_render_approval" ? spacePlanning : undefined;
  const handoff = workflow?.designerHandoff;
  const initialApproved = handoff?.initialEstimateApproved === true;
  const designSignoff = useClientDesignSignoff(projectId, initialApproved);
  const signedOff = !designSignoff.isError && (Boolean(designSignoff.data?.clientSignoff) || designSignoff.data?.state === "signed_off");
  if (projectQuery.isPending) return <AsyncState state="loading" message="Loading your project…" />;
  if (projectQuery.isError) return <AsyncState state="error" message="We couldn't load this project." actionLabel="Try again" onAction={() => void projectQuery.refetch()} />;
  const project = projectQuery.data;
  const sharedEstimation = project.estimationWorkflowVersion === 3;
  const matchingReviews = reviews.isSuccess ? (reviews.data ?? []).filter(estimate => estimate.projectId === projectId) : [];
  const showSubmittedSections = !requiresPublication || matchingReviews.length === 1 && Boolean(matchingReviews[0]!.publishedReview) && !matchingReviews[0]!.reviewSourceIssue;
  const versions = (versionsQuery.data ?? []).filter((version) => version.approvalStatus === "approved" && version.clientVisible);
  const refreshDesignReview = async () => {
    const [refreshed] = await Promise.all([
      reviews.refetch(),
      queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow(projectId) }, { throwOnError: true })
    ]);
    if (!refreshed.isSuccess) return false;
    const matching = refreshed.data.filter(estimate => estimate.projectId === projectId);
    if (matching.length !== 1) return false;
    const estimateId = matching[0]!.id;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(estimateId) }),
      queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimateId) }),
      queryClient.invalidateQueries({ queryKey: clientRenderReviewScope(estimateId) }, { throwOnError: true })
    ]);
    return true;
  };
  return <section className="client-page client-page--project" data-theme="sidebar" aria-labelledby="client-project-title">
    <PageHeader id="client-project-title" title={project.name} description={project.location} breadcrumb={<Link className="client-project-back" to="/client">Back to projects</Link>} metadata={<><ProjectId projectNumber={project.projectNumber} /><span className="client-project-status">{project.status.replaceAll("_", " ")}</span></>} actions={<div className="project-status-header-actions">{sharedEstimation ? <ProjectChatNavigation projectId={projectId} overviewTo={`/client/projects/${projectId}`} presentation="client-project" showStatus={false} /> : null}<KeyCollectionHeader projectId={project.id} projectName={project.name} /><ProjectStatusButton projectId={project.id} projectName={project.name} presentation="chip" /></div>} />
    {!sharedEstimation ? <ProjectChatNavigation projectId={projectId} overviewTo={`/client/projects/${projectId}`} showStatus={false} /> : null}
    <ClientProjectPhasePanel key={`estimation-phase-${projectId}`} title="Estimation" enabled={initialApproved}>
    {project.estimationWorkflowVersion === 3 ? <ClientEstimationWorkspace key={`quotation-${projectId}`} projectId={projectId} showDesignReview={false} />
      : <EstimateReviewPanel key={`estimate-${projectId}`} projectId={projectId} showDesignReview={false} />}
    </ClientProjectPhasePanel>
    <ClientProjectPhasePanel key={`design-phase-${projectId}`} title="Design flow" enabled={initialApproved} initiallyOpen closeKey={signedOff ? projectId : undefined} revealKey={["#key-collection", "#design-review", "#render-review"].includes(location.hash) || location.hash.startsWith("#material-selection") ? location.key : undefined}>
    <ProjectWorkflowPanel showAppointmentTimer={false} key={projectId} projectId={projectId} presentation="client" showDesignRequirements={showSubmittedSections} />
    <ProjectDesignReview key={`design-review-${projectId}:${renderOnly}`} renderOnly={renderOnly} estimate={matchingReviews.length === 1 ? matchingReviews[0]! : null}
      pendingRender={pendingRender} loading={reviews.isPending} refreshing={reviews.isFetching}
      error={reviews.isError ? "Submitted design access could not be verified. Refresh before reviewing."
        : matchingReviews.length > 1 ? "The current design for this project could not be verified. Refresh or contact your Sales team." : null}
      onRefresh={refreshDesignReview} revealKey={renderOnly || location.hash === "#design-review" ? location.key : undefined} />
    {initialApproved ? <ClientDesignSignoffSection projectId={projectId} /> : null}
    {project.floors.length ? <details key={`floors-${projectId}`} className="ui-expansion-panel client-project-disclosure">
      <summary className="ui-expansion-trigger">Floors <span>{project.floors.length} {project.floors.length === 1 ? "floor" : "floors"}</span></summary>
      <section className="client-floor-progress" aria-label="Floors">
        {project.floors.slice().sort((left, right) => left.order - right.order).map((floor) => <article key={floor.id} className="client-floor-card"><div><p>Floor {floor.number}</p><h3>{floor.name}</h3></div></article>)}
      </section>
    </details> : null}
    <DesignSectionReview key={`reviews-${projectId}`} projectId={projectId} mode="client" hideWhenEmpty collapsible />
    {versionsQuery.isError ? <div className="client-project-secondary-state" role="status"><p>Approved documents could not be {versions.length ? "refreshed. Saved documents are available below." : "loaded."}</p><button className="secondary-button" type="button" disabled={versionsQuery.isFetching} onClick={() => void versionsQuery.refetch()}>Retry approved documents</button></div> : null}
    {versions.length ? <ApprovedDocuments key={`documents-${projectId}`} versions={versions} /> : null}
    </ClientProjectPhasePanel>
    {initialApproved && !designSignoff.isError && designSignoff.data?.clientSignoff
      ? <SalesFeedback key={designSignoff.data.clientSignoff.id} projectId={projectId} /> : null}
    <ClientProjectPhasePanel key={`execution-phase-${projectId}`} title="Execution" enabled={initialApproved} revealKey={["#pmc-payments", "#pmc-awards"].includes(location.hash) ? location.key : signedOff ? projectId : undefined}>
      {initialApproved ? <><details className="client-execution-disclosure client-execution-progress" open>
        <summary><h3 id="client-work-progress-title">Work progress</h3></summary>
        <section aria-labelledby="client-work-progress-title" className="client-execution-disclosure__body">
        {handoff?.executionAvailable ? <>
        <p>{Number.isFinite(project.progress) && project.progress >= 0 && project.progress <= 100
          ? `${project.progress}% complete` : "Execution released"}</p>
        <ClientSiteCompletionReview key={`site-completion-${projectId}`} projectId={projectId} />
        <ClientVendorWorkReview key={`vendor-work-${projectId}`} projectId={projectId} />
        </> : <p>{handoff?.state === "source_issue" ? "Execution availability could not be confirmed. Refresh the project to try again."
          : designSignoff.data?.state === "awaiting_designer_signoff" ? "Awaiting Designer signoff."
          : signedOff ? "Awaiting release for execution."
          : "Work progress will appear here once the project is released for execution."}</p>}
        </section>
      </details>
      <ClientPaymentPanels projectId={projectId} showLisno={Boolean(sharedEstimation || signedOff || handoff?.executionAvailable)} />
      </> : null}
    </ClientProjectPhasePanel>
  </section>;
}

function ProjectDesignReview({ estimate, pendingRender, loading, refreshing, error, onRefresh, revealKey, renderOnly }: {
  estimate: EstimateQueueItem | null;
  pendingRender?: Parameters<typeof ClientEstimateDesignReview>[0]["pendingRender"];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => Promise<boolean>;
  renderOnly: boolean;
  revealKey?: string;
}) {
  const destination = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<{ key: string; state: "ready" | "error" }>();
  const [retry, setRetry] = useState(0);
  const requestKey = revealKey ? `${revealKey}:${retry}` : undefined;
  const latestRefresh = useRef(onRefresh);
  latestRefresh.current = onRefresh;
  useEffect(() => {
    if (!requestKey) return;
    let cancelled = false;
    void latestRefresh.current().then(ready => {
      if (!cancelled) setRequest({ key: requestKey, state: ready ? "ready" : "error" });
    }).catch(() => {
      if (!cancelled) setRequest({ key: requestKey, state: "error" });
    });
    const frame = window.requestAnimationFrame(() => {
      destination.current?.scrollIntoView?.({ block: "start" });
      destination.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [requestKey]);
  const intentState = request?.key === requestKey ? request?.state : undefined;
  const retryAccess = () => {
    if (requestKey) setRetry(value => value + 1);
    else void onRefresh().catch(() => {});
  };
  return <div id={renderOnly ? "render-review" : "design-review"} role="region" ref={destination} tabIndex={-1}
    aria-label={renderOnly ? "Submitted render review" : "Submitted design drawings"}>
    {loading ? <p role="status">Loading submitted design drawings…</p>
      : error ? <div role="alert"><p>{error}</p><Button variant="secondary" disabled={refreshing} onClick={retryAccess}>Retry design access</Button></div>
        : renderOnly && intentState === "error" ? <div role="alert">
          <p>The current render review could not be verified.</p>
          <Button variant="secondary" onClick={retryAccess}>Retry render review</Button>
        </div>
        : renderOnly && intentState !== "ready" ? <p role="status">Checking render review…</p>
        : estimate ? <>
          {refreshing ? <p role="status">Checking the latest submitted design…</p> : null}
          <div aria-busy={refreshing || undefined}><ClientEstimateDesignReview key={`${estimate.id}:${estimate.designPlanVersion ?? 0}`} estimate={estimate} pendingRender={pendingRender} renderOnly={renderOnly} previewRequestKey={renderOnly ? revealKey : undefined} /></div>
        </> : pendingRender ? <div role="alert">
          <p>The pending render review could not be linked to this project. Refresh design access to try again.</p>
          <Button variant="secondary" disabled={refreshing} onClick={retryAccess}>Retry design access</Button>
        </div> : <p>No submitted design is linked to this project yet.</p>}
  </div>;
}

function ApprovedDocuments({ versions }: { versions: ClientDesignVersion[] }) {
  const [open, setOpen] = useState(false);
  return <details className="ui-expansion-panel client-project-disclosure" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="ui-expansion-trigger">Approved documents <span>{versions.length} {versions.length === 1 ? "document" : "documents"}</span></summary>
    {open ? <section className="client-approved-documents" aria-label="Approved documents">
      {versions.map((version) => <VisibleVersion key={version.id} version={version} />)}
    </section> : null}
  </details>;
}

function VisibleVersion({ version }: { version: ClientDesignVersion }) {
  return <article className="client-version"><div className="client-version__identity"><strong>{version.originalFilename}</strong><p>Approved{version.approvedAt ? ` ${formatDate(version.approvedAt)}` : " · Approval date unavailable"} · Version {version.versionNumber}</p></div><FilePreview version={version} /></article>;
}

const date = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
function formatDate(value: string) { return date.format(new Date(value)); }
