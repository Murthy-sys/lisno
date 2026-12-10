import { ProcurementMainLineProvider } from "./ProcurementMainLineContext";
import { MyPmcPayments } from "../pmc-payments/PmcPaymentsPanel";
import { SidebarIcon } from "../../components/layout/SidebarIcon";
import "./procurementProjectPage.css";
import { DesignSignoffNotice, designSignoffAllowed } from "../workflow/DesignSignoffSection";
import { LifecycleDisclosure, LifecycleWorkspace } from "./lifecycle/LifecycleWorkspace";
import { KeyCollectionHeader } from "../workflow/KeyCollectionHeader";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { ProjectId } from "../../components/projects/ProjectId";
import { PMCounterpartPanel } from "../project-manager/PMCounterpartPanel";
import { VendorAccessPanel } from "../execution/VendorAccessPanel";
import { ProjectChatNavigation } from "../messages";
import { useEffect, useRef } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import type { ProcurementProject } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageState } from "../../components/ui/PageState";
import { ProcurementEstimateSource } from "./ProcurementEstimateSource";
import { ProcurementBasketWorkspace } from "./ProcurementBasketWorkspace";
import { AssignedProjectOverview } from "../projects/AssignedProjectOverview";
import { projectReadDenied, useAssignedProject } from "../projects/projectReadQueries";
import { ProjectWorkflowPanel } from "../workflow/ProjectWorkflowPanel";
import { MaterialSignoffSection } from "../material-signoff/MaterialSignoffSection";
import { BiddingInductionProvider, ProjectVendorInduction } from "./WorkOrderVendorInduction";
import {
  procurementError,
  useProcurementProjects
} from "./procurementPresentation";

export function ProcurementProjectPage() {
  const { projectId = "" } = useParams();
  const { hash } = useLocation();
  const lastValidProject = useRef<{ actor: string; project: ProcurementProject } | null>(null);
  const auth = useAuth();
  const canRead = hasFrontendPermission(
    auth.authorization,
    "procurement.workspace.read"
  );
  const { query, integrityError, projects } = useProcurementProjects(canRead, true);
  const details = useAssignedProject(projectId, canRead);
  const actor = `${auth.user?.id ?? ""}:${auth.user?.role ?? ""}`;
  const project = projects?.find(
    (candidate) => candidate.projectId === projectId
  ) ?? null;
  const accessRevoked = projectReadDenied(query.error);
  if (!canRead || accessRevoked || (query.isSuccess && !project)) lastValidProject.current = null;
  if (project && query.isSuccess && !integrityError) lastValidProject.current = { actor, project };
  const retainedProject = lastValidProject.current?.actor === actor && lastValidProject.current.project.projectId === projectId ? lastValidProject.current.project : null;
  const visibleProject = accessRevoked ? null : project ?? retainedProject;
  const projectSourceStale = query.isFetching || !project || !query.isSuccess || Boolean(integrityError);
  const canReadMaterials = Boolean(details.project || visibleProject) && hasFrontendPermission(auth.authorization, "material_signoff.read");
  useEffect(() => {
    if (!canReadMaterials || hash !== "#material-signoff") return;
    document.getElementById("material-signoff")?.scrollIntoView?.({ block: "start" });
  }, [canReadMaterials, hash, projectId]);

  return (
    <section
      className="procurement-project-page"
      aria-labelledby="procurement-project-page-title"
    >
      <PageHeader
        id="procurement-project-page-title"
        eyebrow="Project procurement"
        actions={canRead && (details.project || visibleProject) ? <div className="project-status-header-actions"><KeyCollectionHeader projectId={projectId} projectName={details.project?.name ?? visibleProject?.projectName} /><ProjectStatusButton projectId={projectId} projectName={details.project?.name ?? visibleProject?.projectName} presentation="chip" icon={<SidebarIcon destination="" name="procurement" />} /></div> : undefined}
        title={canRead ? details.project?.name ?? visibleProject?.projectName ?? "Project procurement" : "Project procurement"}
        description="Appoint vendors, keep payments and inspections on schedule, and prepare each project for handover."
        breadcrumb={<Link to="/procurement"><span aria-hidden="true">←</span> Back to projects</Link>}
        titleAction={canRead && (details.project || visibleProject) ? <div className="procurement-project-identity">{details.project ? <span className="procurement-project-state" data-status={details.project.status}>{({ planning: "Planning", active: "Active", on_hold: "On hold", completed: "Completed" })[details.project.status]}</span> : null}<ProjectId projectNumber={details.project ? details.project.projectNumber : visibleProject!.projectNumber} /></div> : undefined}
      />

      {canRead && (details.project || visibleProject) ? <ProjectChatNavigation projectId={projectId} overviewTo={`/procurement/projects/${projectId}`} overviewLabel="Procurement" showStatus={false} /> : null}
      <PMCounterpartPanel projectId={projectId} icon={<SidebarIcon destination="" name="people" />} />
      {details.project ? <details className="procurement-project-details ui-expansion-panel"><summary className="ui-expansion-trigger"><span className="procurement-section-icon"><SidebarIcon destination="" name="projects" /></span>Project details & workflow</summary><AssignedProjectOverview project={details.project} />
        {hasFrontendPermission(auth.authorization, "projects.design_workflow.read") ? <ProjectWorkflowPanel showAppointmentTimer={false} projectId={projectId} showInitialPayment={false} /> : null}
      </details> : details.canRead && details.query.isPending ? <PageState state="loading" message="Loading project details…" />
        : details.canRead && details.query.isError ? <PageState state="error" message={procurementError(details.query.error, "Project details could not be loaded.")} action={{ label: "Retry project details", onAction: () => void details.query.refetch() }} /> : null}
      {canReadMaterials ? <MaterialSignoffSection key={`${actor}:${projectId}`} projectId={projectId} icon={<SidebarIcon destination="" name="access" />} /> : null}
      {!canRead ? (
        <PageState
          state="error"
          message="You do not have permission to view the procurement workspace."
        />
      ) : query.isPending ? (
        <PageState state="loading" message="Loading project procurement…" />
      ) : query.isError ? (
        <PageState
          state="error"
          message={procurementError(query.error, "Procurement projects could not be loaded.")}
          action={{ label: "Try again", onAction: () => void query.refetch() }}
        />
      ) : integrityError ? (
        <PageState
          state="error"
          message={integrityError}
          action={{ label: "Refresh procurement", onAction: () => void query.refetch() }}
        />
      ) : !project ? (
        <PageState
          state="empty"
          message={details.project ? "Procurement preparation is not available yet. You can review project details and progress while estimation and approval continue." : "This project is not available for procurement preparation."}
        />
      ) : null}
      {visibleProject ? <DesignSignoffNotice projectId={projectId} view={visibleProject.designSignoff} /> : null}
      {canRead && !accessRevoked && (visibleProject || details.project) ? <BiddingInductionProvider key={`${actor}:${projectId}`}><ProcurementMainLineProvider projectId={projectId} actorId={auth.user?.id ?? ""}><LifecycleWorkspace projectId={projectId} actorId={auth.user?.id ?? ""}
        disabled={projectSourceStale || !designSignoffAllowed(visibleProject?.designSignoff, projectId)}
        pmcPayments={<MyPmcPayments audience="procurement" projectId={projectId} />}
        scheduleDisabled={Boolean(integrityError) || details.query.isError}
        induction={<ProjectVendorInduction projectId={projectId} actorId={auth.user?.id ?? ""} />}>
      {canRead && !accessRevoked && visibleProject && hasFrontendPermission(auth.authorization, "execution.tracker.read") ? <p className="procurement-bidding-execution-link"><Link to={`/projects/${encodeURIComponent(projectId)}/execution`}>View Main Line execution</Link></p> : null}
      {canRead && !accessRevoked && visibleProject?.preparationSource ? <LifecycleDisclosure title="Estimate source & order readiness" className="procurement-bidding-disclosure" icon={<SidebarIcon destination="" name="estimates" />}>
        <ProcurementEstimateSource source={visibleProject.preparationSource} readiness={visibleProject.issueReadiness} stale={projectSourceStale} />
      </LifecycleDisclosure> : null}
      {canRead && !accessRevoked && visibleProject && auth.user?.id && hasFrontendPermission(auth.authorization, "execution.access.retry") ? <LifecycleDisclosure title="Vendor login access" className="procurement-bidding-disclosure" icon={<SidebarIcon destination="" name="key" />}>
        <VendorAccessPanel projectId={projectId} />
      </LifecycleDisclosure> : null}
      {canRead && !accessRevoked && visibleProject ? <ProcurementBasketWorkspace key={`basket-workspace-${projectId}`}
        projectId={projectId} projectName={visibleProject.projectName} projectSourceStale={projectSourceStale || !designSignoffAllowed(visibleProject.designSignoff, projectId)} issueReadiness={visibleProject.issueReadiness}
        currentEstimate={project && query.isSuccess && !integrityError ? { estimateId: project.estimateId, estimateVersion: project.estimateVersion } : undefined} /> : null}
      </LifecycleWorkspace></ProcurementMainLineProvider></BiddingInductionProvider> : null}
    </section>
  );
}
