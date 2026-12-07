import { useEffect, useRef } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { useDesignWorkflowQuery } from "./useDesignWorkflowQuery";
import { useAuth } from "../../auth/AuthProvider";
import { projectReadDenied } from "../projects/projectReadQueries";

import { Button } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import { ProjectInitialPaymentStatus } from "../finance/DesignPaymentConfirmations";
import { ProjectDesignRequirementsPanel } from "./ProjectDesignRequirementsPanel";
import { ProjectClientActions } from "./ProjectClientActions";
import { ProjectWorkflowProgress } from "./ProjectWorkflowProgress";
import { ExistingFurnitureDisclosure } from "./ExistingFurnitureDisclosure";
import { WorkflowStageActions } from "./WorkflowStageActions";
import { currentProjectWorkflowStage } from "./projectWorkflowSelectors";
import { isRetiredDesignWorkflowAction, type DesignWorkflowStage } from "./projectWorkflowApi";
import { SalesDesignHandoff } from "./SalesDesignHandoff";
import { DesignerHandoff } from "./DesignerHandoff";
import { ProjectExecutionChoice } from "./ProjectExecutionChoice";
import { ProjectMaterialSelectionsPanel } from "./ProjectMaterialSelectionsPanel";
import "./clientDesignFlow.css";

interface ProjectWorkflowPanelProps {
  projectId: string;
  onOpenTask?: (taskId: string) => void;
  timelineContainer?: HTMLElement | null;
  presentation?: "full" | "client" | "designer";
  showInitialPayment?: boolean;
  showDesignRequirements?: boolean;
  showAppointmentTimer?: boolean;
}

export function ProjectWorkflowPanel(props: ProjectWorkflowPanelProps) {
  const routed = useInRouterContext();
  return routed ? <RoutedWorkflowPanel {...props} /> : <WorkflowPanelContent {...props} />;
}

function RoutedWorkflowPanel(props: ProjectWorkflowPanelProps) {
  const location = useLocation();
  return <WorkflowPanelContent {...props} keyCollectionFocusKey={location.hash === "#key-collection" ? location.key : undefined} />;
}

function WorkflowPanelContent({ projectId, onOpenTask, timelineContainer, presentation = "full", showInitialPayment = true, showDesignRequirements = true, showAppointmentTimer = true, keyCollectionFocusKey }: ProjectWorkflowPanelProps & { keyCollectionFocusKey?: string }) {
  const { user } = useAuth();
  const { query: workflow, data, canRead } = useDesignWorkflowQuery(projectId);
  const container = useRef<HTMLDivElement>(null);
  const keyCollectionSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!keyCollectionFocusKey || !data) return;
    const frame = requestAnimationFrame(() => {
      const target = keyCollectionSection.current ?? container.current;
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [keyCollectionFocusKey, Boolean(data)]);
  const currentStage = data ? currentProjectWorkflowStage(data) : undefined;
  const observer = user?.role === "procurement" || user?.role === "site_manager";
  const showProjectProgress = Boolean(data && user?.role === "designer" && presentation !== "client");
  const showStageActions = data?.estimateApprovalStatus === "approved" && !observer;
  const initialStageId = keyCollectionFocusKey ? data?.projectStages?.find(stage => stage.type === "key_collection")?.id : presentation !== "client" && timelineContainer !== undefined && currentStage?.type === "space_planning_tentative_look_feel"
    ? undefined : currentStage?.id;

  const kickoffStage = user?.role === "client" || user?.role === "designer"
    ? data?.projectStages?.find(stage => stage.type === "client_kickoff") : undefined;
  const projectFurnitureStage = data?.projectStages?.find(stage => stage.type === "existing_furniture_dimensions");
  const furnitureStage = kickoffStage ? projectFurnitureStage : undefined;
  const furnitureReview = projectFurnitureStage?.operational?.furnitureReview;
  const spacePlanning = presentation === "client"
    ? data?.projectStages?.find(stage => stage.type === "space_planning_tentative_look_feel")?.operational?.spacePlanning
    : undefined;

  function renderStageActions(stage: DesignWorkflowStage) {
    if (!data) return null;
    return <>{stage.type === "internal_kickoff" && user?.role === "designer" ? <SalesDesignHandoff audience="designer" projectId={projectId} /> : null}
      <WorkflowStageActions key={`${data.projectId}:${stage.id}`} workflow={data} stage={stage} expandKickoff={stage.type === "internal_kickoff"} presentation={presentation} refreshError={workflow.isError} refreshing={workflow.isFetching} />
      {stage.type === "client_kickoff" && (presentation !== "client" || !stage.operational?.submittedDocument) ? <a href="#material-selections">Open material selections</a> : null}</>;
  }

  function standaloneActions(stage: DesignWorkflowStage, floor?: { id: string; name: string }) {
    if (!floor && stage === furnitureStage) return null;
    const kickoffFurniture = !floor && stage === kickoffStage ? furnitureStage : undefined;
    const operational = stage.operational;
    const linkedKeys = !floor && Boolean(keyCollectionFocusKey) && stage.type === "key_collection";
    const hasAction = operational?.availableActions.some(action =>
      !isRetiredDesignWorkflowAction(action.id) && action.id !== "execution_path_select" && action.id !== "furniture_proceed");
    const document = operational?.submittedDocument;
    const sharedKickoffDocument = document && user?.role === "client" && stage.type === "internal_kickoff" &&
      data?.projectStages?.some(other => other.type === "client_kickoff" && other.operational?.submittedDocument?.eventId === document.eventId);
    const hasFurnitureReview = stage.type === "existing_furniture_dimensions" &&
      (operational?.furniture?.evidence?.length || operational?.rooms?.some(room => room.dimensions));
    const hasEvidence = (document && !sharedKickoffDocument) || hasFurnitureReview ||
      (presentation !== "client" && operational?.history.some(event => event.proofAvailable || event.mediaFiles?.length));
    const hasSubmittedDesign = presentation === "client" && Boolean(operational?.spacePlanning?.reviewRoundId);
    const showOwnContent = hasAction || hasEvidence || hasSubmittedDesign || linkedKeys || Boolean(operational?.clientKickoffChecklist || operational?.furnitureReview);
    if (!showOwnContent && !kickoffFurniture?.operational) return null;
    const title = floor ? `${floor.name} · ${stage.name}` : stage.name;
    return <section key={JSON.stringify([user?.id, projectId, floor?.id, stage.id])} aria-label={title}
      className={presentation === "client" ? "client-design-flow__stage" : undefined}
      ref={linkedKeys ? keyCollectionSection : undefined} tabIndex={linkedKeys ? -1 : undefined}>
      <h4>{title}</h4>
      {linkedKeys && !hasAction && operational?.blockingReasons[0] ? <p>{operational.blockingReasons[0]}</p> : null}
      {showOwnContent ? renderStageActions(stage) : null}
      {kickoffFurniture?.operational ? <ExistingFurnitureDisclosure clientLayout={presentation === "client"}
        needsReview={kickoffFurniture.operational.availableActions.some(action => action.id === "furniture_scope_review")}>
        {renderStageActions(kickoffFurniture)}
      </ExistingFurnitureDisclosure> : null}
    </section>;
  }
  const independentActions = !showProjectProgress && showStageActions && data ? [
    ...(data.projectStages ?? []).map(stage => standaloneActions(stage)),
    ...data.floors.flatMap(floor => floor.stages.map(stage => standaloneActions(stage, floor)))
  ].filter(Boolean) : [];

  return (
    <div className={presentation === "client" ? "project-workflow-panel client-design-flow" : "project-workflow-panel"} id="key-collection" ref={container} tabIndex={-1}>
      {!canRead ? <Surface as="section" aria-label="Project workflow"><p>Project stages are unavailable for your current access.</p></Surface> : workflow.isPending ? (
        <Surface as="section" aria-label="Project workflow">
          <p role="status">Loading project stages and deadlines…</p>
        </Surface>
      ) : (workflow.isError && !data) || (workflow.isSuccess && !data) ? (
        <Surface as="section" aria-label="Project workflow">
          <p role="alert">Project stages could not be refreshed. Reload to see current deadlines and status.</p>
          <Button variant="secondary" onClick={() => void workflow.refetch()}>
            Reload workflow
          </Button>
        </Surface>
      ) : (
        <>
          {workflow.isError ? <p role="alert">The latest workflow refresh failed. Saved information is shown; your open form has been kept. <Button variant="secondary" size="compact" onClick={() => void workflow.refetch()}>Retry refresh</Button></p> : null}
          {data ? <DesignerHandoff workflow={data} presentation={presentation} refreshing={workflow.isFetching} refreshError={workflow.isError} showTimer={showAppointmentTimer} /> : null}
          {data ? <ProjectExecutionChoice designerPresentation={presentation === "designer"} workflow={data} refreshing={workflow.isFetching} refreshError={workflow.isError} onRefresh={async () => {
            const result = await workflow.refetch();
            return result.isSuccess ? result.data ?? null : null;
          }} /> : null}
          {showInitialPayment && presentation === "full" && data?.initialPayment ? <ProjectInitialPaymentStatus key={`payment-${projectId}`} workflow={data} /> : null}
          {presentation === "full" && data?.notices?.length ? <section className="workflow-live-notices" aria-label="Project notifications"><h3>Project updates</h3><ul>{data.notices.map((notice) => <li key={notice.id}>{notice.message}</li>)}</ul></section> : null}
          {presentation === "full" && data?.projectStages?.some((stage) => stage.operational?.reminders?.length) ? <section className="workflow-live-notices" aria-label="Stage SLA reminders"><h3>Stage SLA reminders</h3><ul>{data.projectStages.flatMap((stage) => stage.operational?.reminders?.map((reminder) => <li key={reminder.id}><strong>{stage.name}</strong><span>{reminder.label}</span><time dateTime={reminder.dueAt}>{new Date(reminder.dueAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time></li>) ?? [])}</ul><p>Due reminders refresh while this project is open.</p></section> : null}
          {showProjectProgress && data?.estimateApprovalStatus === "source_issue" ? <p role="status">The estimate source needs attention. Project progress is available; workflow actions are unavailable.</p> : null}
          {showProjectProgress && data?.estimateApprovalStatus === "awaiting_approval" ? <p role="status">Estimate approval is pending. Project progress is available for review.</p> : null}
          {furnitureReview && (showProjectProgress || user?.role === "client" && !showStageActions && furnitureReview.status === "source_issue") ? <p role="status">{furnitureReview.status === "source_issue"
            ? furnitureReview.reason ?? "The approved estimate source must be resolved before reviewing existing furniture."
            : "Awaiting Client furniture confirmation"}</p> : null}
          {showProjectProgress ? <ProjectWorkflowProgress key={`workflow-${user?.id}-${projectId}-${keyCollectionFocusKey ?? "default"}`} workflow={data!} onOpenTask={showStageActions ? onOpenTask : undefined} timelineContainer={timelineContainer}
            initialStageId={initialStageId} presentation={presentation}
            renderStageActions={showStageActions ? renderStageActions : undefined} /> : null}
          {independentActions.length > 0 && <div><h3 className="sr-only">Project actions</h3>{independentActions}</div>}
        </>
      )}
      {showDesignRequirements && canRead && data && !projectReadDenied(workflow.error) ? <ProjectDesignRequirementsPanel key={`requirements-${user?.id}-${projectId}`} projectId={projectId} identity={`${user?.id}:${user?.role}`} /> : null}
      {canRead && data && !projectReadDenied(workflow.error) ? <ProjectMaterialSelectionsPanel projectId={projectId} identity={`${user?.id}:${user?.role}`} presentation={presentation} /> : null}
      {canRead && data && !projectReadDenied(workflow.error) ? <ProjectClientActions key={`${user?.id}-${projectId}`} projectId={projectId} hideWhenEmpty={presentation !== "full"} pendingRender={spacePlanning?.reviewStatus === "awaiting_client_render_approval" ? spacePlanning : undefined} /> : null}
    </div>
  );
}
