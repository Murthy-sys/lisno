import { StaffSignoffAgreements } from "../workflow/SignoffAgreementPanel";
import { DesignerSignoffReceiptStatus } from "../workflow/SignoffPaymentPanel";
import { SidebarIcon } from "../../components/layout/SidebarIcon";
import { DesignSignoffSection } from "../workflow/DesignSignoffSection";
import { KeyCollectionHeader } from "../workflow/KeyCollectionHeader";
import { ProjectId } from "../../components/projects/ProjectId";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import type { DesignPlanStatus, DesignPlanTask } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { PageHeader } from "../../components/ui/PageHeader";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge, type StatusTone } from "../../components/ui/StatusBadge";
import { Surface } from "../../components/ui/Surface";
import {
  EstimateDesignUploads,
  type EstimateDesignItemOption,
  type EstimateDesignPlacementOption
} from "../leads/EstimateDesignUploads";
import { estimateBuilderSections } from "../leads/estimateBuilderCatalogue";
import { EstimatePlanChangeRequests } from "../leads/EstimatePlanChangeRequests";
import { currentQuotationIsApproved } from "../estimates/quotationApproval";
import {
  estimatePlanChangeRequestKeys,
  getEstimatePlanChangeRequests,
  planDocumentKeys,
  startDesignRenders
} from "../leads/estimateDesignApi";
import {
  getDesignerPlanTasks,
  reconcileDesignPlanScope,
  type DesignWorkflowStage,
  type DesignWorkflowView,
  projectWorkflowKeys
} from "../workflow/projectWorkflowApi";
import { useDesignWorkflowQuery } from "../workflow/useDesignWorkflowQuery";
import { ProjectWorkflowPanel } from "../workflow/ProjectWorkflowPanel";
import { currentProjectWorkflowStage, workflowStageNextStep, workflowStageStatus, workflowTimingIsAccessPaused } from "../workflow/projectWorkflowSelectors";
import { refreshEstimateCollaboration } from "../leads/estimateCollaborationQueries";
import { DesignTeamPicker } from "./DesignTeamPicker";
import { DesignerEstimateChangeDrawer } from "./DesignerEstimateChangeDrawer";
import { DesignerAssignmentCountdown } from "./DesignerAssignmentCountdown";

const statusLabels: Record<DesignPlanStatus, string> = {
  pending_assignment: "Awaiting assignment",
  assigned: "Assigned",
  in_progress: "Extraction in progress",
  ready_for_client: "Awaiting Client design review",
  changes_requested: "Changes requested",
  approved: "Design review complete"
};

const statusTones: Record<DesignPlanStatus, StatusTone> = {
  pending_assignment: "neutral",
  assigned: "info",
  in_progress: "warning",
  ready_for_client: "info",
  changes_requested: "danger",
  approved: "success"
};

function designAction(status: DesignPlanStatus) {
  if (status === "pending_assignment") return "Await Designer assignment";
  if (status === "changes_requested") return "Update and resubmit the design";
  if (status === "ready_for_client") return "Awaiting Client design review";
  if (status === "approved") return "View reviewed design images";
  if (status === "in_progress") return "Review extracted images";
  return "Upload the design plan";
}

function stageAction(workflow: DesignWorkflowView, stage: DesignWorkflowStage | undefined, status: DesignPlanStatus, estimateId: string) {
  if (workflow.initialPayment && ![2, 3].includes(workflow.initialPayment.workflowVersion ?? 0) && !workflow.initialPayment.confirmedAt) {
    return workflow.initialPayment.status === "awaiting_estimate_approval" ? "Await estimate approval" : "Await initial payment confirmation";
  }
  if (!stage) {
    if (!workflow.projectStages?.length) return "Configure the project workflow";
    return status === "ready_for_client" || status === "approved" ? designAction(status) : "Review project designs";
  }
  if (stage.type === "space_planning_tentative_look_feel") {
    const operational = stage.operational;
    if (!workflow.initialPayment) return "Initial payment status is unavailable";
    if (!operational) return "Project stage availability is unavailable";
    if (operational.blockingReasons.length) return operational.blockingReasons[0]!;
    if (!operational.spacePlanning || operational.spacePlanning.estimateId !== estimateId) return "Project design source is unavailable for this estimate";
    if (workflowTimingIsAccessPaused(operational.timing)) return "Project work is paused";
    if (operational.timing.state === "waiting" || !["in_progress", "in_review"].includes(operational.status)) {
      return "Await project stage availability";
    }
    return designAction(status);
  }
  const actions = stage.operational?.availableActions ?? [];
  const pendingStep = workflowStageNextStep(stage);
  if (pendingStep) return pendingStep;
  const enabled = actions.filter((action) => !action.disabledReason);
  const completion = enabled.find((action) => action.id.endsWith("_complete"));
  if (completion) return completion.label;
  if (enabled.length) return enabled[0]!.label;
  if (stage.operational?.blockingReasons.length) return stage.operational.blockingReasons[0]!;
  return `Await completion of ${stage.name}`;
}

export function DesignerDesignPlanTasksPage() {
  const { user, reviewSession } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [timelineContainer, setTimelineContainer] = useState<HTMLDivElement | null>(null);
  const [activeEstimateDrawer, setActiveEstimateDrawer] = useState<string | null>(null);
  const estimateDrawerTrigger = useRef<HTMLButtonElement>(null);
  const projectTitle = useRef<HTMLHeadingElement>(null);
  const tasks = useQuery({
    queryKey: [...projectWorkflowKeys.designerPlans, user?.id ?? null, user?.role ?? null, reviewSession?.id],
    queryFn: getDesignerPlanTasks,
    refetchOnMount: "always",
    refetchInterval: query => query.state.data?.some(task => task.designSignoff?.state === "awaiting_client_signoff") ? 30_000 : false
  });
  const requestedEstimateId = searchParams.get("estimate");
  const requestedProjectId = searchParams.get("projectId");
  const requestedTask = requestedEstimateId ?? requestedProjectId;
  const task = requestedTask ? tasks.data?.find((item) => requestedEstimateId ? item.estimateId === requestedEstimateId : item.projectId === requestedProjectId) : undefined;
  const workspaceKey = task ? `${user?.id}:${reviewSession?.id ?? ""}:${task.projectId}:${task.estimateId}` : undefined;
  // This observer shares the panel's query; its polling updates upload eligibility and next action together.
  const { query: workflow, data: savedWorkflow } = useDesignWorkflowQuery(task?.projectId ?? "");
  const openPlanRequests = useQuery({
    queryKey: estimatePlanChangeRequestKeys.queue(task?.estimateId),
    queryFn: () => getEstimatePlanChangeRequests({ estimateId: task!.estimateId, status: "open" }),
    enabled: task?.status === "changes_requested"
  });

  const renderDraft = useMutation({
    mutationFn: ({ estimateId, version }: { estimateId: string; version: number }) => startDesignRenders(estimateId, version),
    onSuccess: async () => {
      await Promise.all([
        refreshEstimateCollaboration(queryClient),
        queryClient.invalidateQueries({ queryKey: planDocumentKeys.all })
      ]);
    }
  });

  if (tasks.isPending) {
    return <PageState state="loading" message="Loading your design-plan tasks…" />;
  }
  if (tasks.isError) {
    return (
      <PageState
        state="error"
        message="We couldn't load your design-plan tasks."
        action={{ label: "Try again", onAction: () => void tasks.refetch() }}
      />
    );
  }

  const currentStage = savedWorkflow ? currentProjectWorkflowStage(savedWorkflow) : undefined;
  const uploadStage = savedWorkflow?.projectStages?.find((stage) => stage.type === "space_planning_tentative_look_feel");
  const uploadOperational = uploadStage?.operational;
  const quotationApprovalState = task?.estimationWorkflowVersion === 3
    ? task.quotationApprovalState ?? "source_issue"
    : undefined;
  const estimateDrawerKey = task ? JSON.stringify([user?.id, reviewSession?.id, task.projectId, task.estimateId, task.leadId]) : null;
  const canOpenEstimateDrawer = quotationApprovalState !== undefined &&
    ["initial_current", "revision_draft", "revision_changes_requested"].includes(quotationApprovalState);
  const currentQuotationApproved = task?.estimationWorkflowVersion !== 3 || currentQuotationIsApproved(task);
  const uploadStageReady = Boolean(uploadOperational?.spacePlanning?.estimateId === task?.estimateId &&
    ([2, 3].includes(savedWorkflow?.initialPayment?.workflowVersion ?? 0) ? savedWorkflow?.initialPayment?.designStartedAt : savedWorkflow?.initialPayment?.confirmedAt) &&
    currentQuotationApproved && uploadOperational &&
    ["in_progress", "in_review"].includes(uploadOperational.status) && uploadOperational.blockingReasons.length === 0 &&
    (uploadOperational.timing.state !== "waiting" || currentStage?.type === "existing_furniture_dimensions") &&
    !workflowTimingIsAccessPaused(uploadOperational.timing));
  // Furniture review can continue while the Designer prepares the upload.
  const canPrepareDuringFurnitureReview = currentStage?.type === "existing_furniture_dimensions" && uploadStageReady;
  const atUploadStage = Boolean(uploadStage && (currentStage?.id === uploadStage.id || canPrepareDuringFurnitureReview));
  const renderStatus = uploadOperational?.spacePlanning?.reviewStatus;
  const awaitingRenders = task?.designSignoff?.state === "awaiting_designer_renders" || renderStatus === "awaiting_designer_renders";
  const reviewPending = renderStatus === "awaiting_client_render_approval" ? "Awaiting Client render review" :
    renderStatus === "awaiting_client_layout_review" ? "Awaiting Client layout review" : "Awaiting Client design review";
  const showDesignSection = Boolean(awaitingRenders || (uploadStage && (atUploadStage || workflowStageStatus(uploadStage) === "completed")));
  const canWorkOnUploadStage = atUploadStage && uploadStageReady && !workflow.isError && !workflow.isFetching && !tasks.isFetching;
  const canStartRenders = Boolean(awaitingRenders && canWorkOnUploadStage && task?.status === "approved");
  const canEditDesign = Boolean(canWorkOnUploadStage && task && ["assigned", "in_progress", "changes_requested"].includes(task.status));
  const canWithdrawRenderReview = Boolean(task?.status === "ready_for_client" &&
    ((canWorkOnUploadStage && !canPrepareDuringFurnitureReview) || (uploadOperational?.spacePlanning?.estimateId === task.estimateId &&
      (renderStatus === "awaiting_client_render_approval" || renderStatus === "awaiting_client_layout_review") &&
      uploadOperational.blockingReasons.length === 0 && !workflowTimingIsAccessPaused(uploadOperational.timing) &&
      currentQuotationApproved && !workflow.isError && !workflow.isFetching && !tasks.isFetching)));
  const workflowNextAction = !task ? "" : workflow.isError ? "Refresh the project workflow" : !savedWorkflow ? "Loading project workflow…" :
    workflow.isFetching || tasks.isFetching ? "Checking the latest project workflow…" :
      task.designSignoff?.state === "awaiting_client_signoff" ? "Awaiting Client signoff" :
        awaitingRenders || renderStatus === "draft_renders" ? "Create and submit renders" :
          task.status === "ready_for_client" ? reviewPending : stageAction(savedWorkflow, currentStage, task.status, task.estimateId);
  const commercialNextAction = task?.estimationWorkflowVersion !== 3 || currentQuotationApproved
    ? workflowNextAction
    : quotationApprovalState === "revision_draft"
      ? task.canEditQuotation ? "Submit the revised quotation for Client approval" : "Await the primary Designer's revised quotation"
      : quotationApprovalState === "revision_pending_client"
        ? "Await Client approval of the revised quotation"
        : quotationApprovalState === "revision_changes_requested"
          ? task.canEditQuotation ? "Revise the quotation and resubmit it" : "Await the primary Designer's quotation revision"
          : "Refresh the quotation approval status";

  const nextAction = task?.status === "approved" && !awaitingRenders && task.designSignoff?.state !== "signed_off"
    ? task.designSignoff?.canSignOff ? "Review Designer sign-off" : task.designSignoff?.blockers[0]?.message ?? (task.designSignoff ? "Await designer signoff" : "Refresh designer signoff status")
    : commercialNextAction;

  return (
    <section
      className="designer-plan-page"
      aria-labelledby="design-plan-tasks-title"
    >
      <PageHeader
        id="design-plan-tasks-title"
        eyebrow="Assigned design work"
        title="Design plan workspace"
        description="Complete each project stage, then upload and review the designs for Client approval."
        breadcrumb={(
          <Link to="/designer" className="back-link">
            <ArrowLeft aria-hidden="true" /> Back to dashboard
          </Link>
        )}
      />

      {!task ? (
        <PageState
          state={requestedTask !== null ? "error" : "empty"}
          message={requestedTask !== null
            ? "This project is unavailable. Return to your dashboard to choose an assigned project."
            : tasks.data.length
              ? "Select a project from your dashboard"
              : "No approved estimates are assigned to you for design planning."}
        />
      ) : (
        <div className="designer-plan-layout">
          {savedWorkflow && task.status !== "pending_assignment" ? (
            <DesignerAssignmentCountdown
              key={`timing:${workspaceKey}`}
              timing={savedWorkflow.designerHandoff?.designCountdown}
              receivedAt={savedWorkflow.receivedAt}
              signedOff={task.designSignoff?.state === "signed_off"}
            />
          ) : null}
          <div className="designer-plan-progress" ref={setTimelineContainer} />

          <section
            key={workspaceKey}
            className="designer-plan-workspace"
            id="designer-plan-workspace"
            aria-label="Selected project workspace"
          >
            <Surface
              as="section"
              className="designer-plan-project"
              aria-labelledby="designer-plan-project-title"
            >
              <div className="designer-plan-project__heading">
                <div className="designer-plan-project__identity">
                  <span className="designer-plan-project__symbol"><SidebarIcon destination="/designer/design-plans" name="organization" /></span>
                  <div>
                    <p className="eyebrow">Design flow</p>
                    <h2 id="designer-plan-project-title" ref={projectTitle} tabIndex={-1}>{task.projectName}</h2>
                    <ProjectId projectNumber={task.projectNumber} />
                  </div>
                </div>
                <div className="project-status-header-actions designer-plan-project__actions">
                  {task.status === "assigned"
                    ? <span className="ui-status designer-plan-project__assignment">{statusLabels.assigned}</span>
                    : <StatusBadge tone={statusTones[task.status]} label={task.designSignoff?.clientSignoff ? "Design approved" : awaitingRenders ? "Renders pending" : task.status === "ready_for_client" ? reviewPending : statusLabels[task.status]} />}
                  {task.projectId ? <><KeyCollectionHeader projectId={task.projectId} projectName={task.projectName} /><ProjectStatusButton projectId={task.projectId} projectName={task.projectName} presentation="chip" showTaskCount /></> : null}
                  {task.estimationWorkflowVersion === 2 && task.leadId ? <Link className="designer-plan-project__estimate ui-button ui-button--secondary" to={`/estimator-sales/leads/${encodeURIComponent(task.leadId)}/estimate`}>Review and edit post-estimate</Link> : null}
                  {task.estimationWorkflowVersion === 3 && task.canEditQuotation && task.leadId && !tasks.isFetching && tasks.isFetchedAfterMount
                    ? canOpenEstimateDrawer
                      ? <Button className="designer-plan-project__estimate" ref={estimateDrawerTrigger} aria-haspopup="dialog"
                          onClick={() => setActiveEstimateDrawer(estimateDrawerKey)}>Add / edit estimate items</Button>
                      : <Link className="designer-plan-project__estimate ui-button ui-button--primary" to={`/estimator-sales/leads/${encodeURIComponent(task.leadId)}/estimate`}>View estimate</Link>
                    : null}
                  {task.estimationWorkflowVersion === 3 && !task.canEditQuotation ? <Link className="designer-plan-project__estimate ui-button ui-button--secondary" to={`/projects/${encodeURIComponent(task.projectId)}/quotation`}>View saved estimation</Link> : null}
                </div>
              </div>
              <dl className="designer-plan-project__facts">
                <div><dt><SidebarIcon destination="/designer/design-plans" name="people" />Client</dt><dd>{task.clientName}</dd></div>
                <div><dt><SidebarIcon destination="/designer/design-plans" name="access" />Next action</dt><dd>{nextAction}</dd></div>
                {task.estimateChangeRequestNote && <div className="designer-plan-project__change-request"><dt>Client estimate change request</dt><dd>{task.estimateChangeRequestNote}</dd></div>}
              </dl>
              {task.estimationWorkflowVersion === 3 ? <QuotationApprovalNotice state={quotationApprovalState!} current={currentQuotationApproved} /> : null}
              {task.estimationWorkflowVersion === 2 ? <p className="designer-plan-workspace__notice">Design starts after pre-estimate approval. Initial payment is confirmed after design and final estimate approval.</p> : null}
              {task.scopeReconciliation?.required ? <DesignScopeReconciliation key={`${task.id}:${task.designPlanVersion}:${task.scopeReconciliation.designScopeRevision}`} task={task} /> : null}
            </Surface>
            {task.estimationWorkflowVersion === 3 && task.canEditQuotation && task.leadId && activeEstimateDrawer !== null &&
              activeEstimateDrawer === estimateDrawerKey
              ? <DesignerEstimateChangeDrawer key={activeEstimateDrawer} leadId={task.leadId} projectId={task.projectId} estimateId={task.estimateId}
                onClose={() => setActiveEstimateDrawer(null)}
                  returnFocusRef={estimateDrawerTrigger} fallbackFocusRef={projectTitle} />
              : null}

            {task.estimationWorkflowVersion === 3 ? <DesignTeamPicker key={`team-${task.projectId}`} projectId={task.projectId} /> : null}

            <ProjectWorkflowPanel showAppointmentTimer={false} key={`workflow-${task.projectId}`} projectId={task.projectId} timelineContainer={timelineContainer} presentation="designer" />

            {(task.status === "approved" && !awaitingRenders) || task.designSignoff?.signoff ? <><DesignSignoffSection actorId={user?.id ?? ""} projectId={task.projectId} view={task.designSignoff} onRefresh={() => tasks.refetch({ throwOnError: true })}
              materialReview={task.estimationWorkflowVersion === 3} />
              <StaffSignoffAgreements projectId={task.projectId} />
              <DesignerSignoffReceiptStatus projectId={task.projectId} />
            </> : null}

            {awaitingRenders ? <section aria-labelledby="create-renders-title">
              <h2 id="create-renders-title">Create and submit renders</h2>
              <Button disabled={!canStartRenders || renderDraft.isPending} onClick={() => renderDraft.mutate({
                estimateId: task.estimateId, version: task.designPlanVersion
              })}>{renderDraft.isPending ? "Starting render upload…" : "Start render upload"}</Button>
              {renderDraft.isError ? <p role="alert">{renderDraft.error instanceof ApiError ? renderDraft.error.message : "The render draft could not be opened. Try again."}</p> : null}
            </section> : null}

            {showDesignSection && task.status === "changes_requested" ? (
              <EstimatePlanChangeRequests key={`requests-${task.estimateId}`} estimateId={task.estimateId} />
            ) : null}
            {showDesignSection && task.status === "ready_for_client" ? (
              <p className="designer-plan-workspace__notice" role="status">
                Submitted to the Client. Other edits are read-only while review is pending.
              </p>
            ) : null}
            {showDesignSection ? <EstimateDesignUploads
              key={task.estimateId}
              estimateId={task.estimateId}
              rooms={roomOptions(task)}
              scopes={scopeOptions(task)}
              items={itemOptions(task)}
              variant="designer"
              title={canEditDesign ? (renderStatus === "draft_renders" ? "Upload renders" : "Upload design") : task.status === "approved" ? "Reviewed design" : "Design review"}
              designPlanVersion={task.designPlanVersion}
              planChangeRequestState={task.status !== "changes_requested"
                ? "none"
                : openPlanRequests.isPending
                  ? "loading"
                  : openPlanRequests.isError
                    ? "error"
                    : openPlanRequests.data.length
                      ? "open"
                      : "none"}
              readOnly={!canEditDesign}
              workflowSubmissionBlocker={canPrepareDuringFurnitureReview
                ? uploadOperational?.spacePlanning?.completionBlockingReasons?.[0] ?? "Complete furniture review before submitting drawings for Client review."
                : undefined}
              allowDeletion={canWithdrawRenderReview || (canEditDesign && !canPrepareDuringFurnitureReview)}
            /> : null}
          </section>
        </div>
      )}
    </section>
  );
}

function QuotationApprovalNotice({ state, current }: { state: NonNullable<DesignPlanTask["quotationApprovalState"]>; current: boolean }) {
  const message = current
    ? state === "initial_current"
      ? "Initial estimate approved. No quotation changes require Client review."
      : "The revised quotation is approved. Continue the design tasks below."
    : state === "revision_draft"
      ? "Client approval is required for the revised quotation before design work continues."
      : state === "revision_pending_client"
        ? "The revised quotation is awaiting Client approval."
        : state === "revision_changes_requested"
          ? "The Client requested quotation changes. Revise and resubmit before design work continues."
          : "The current quotation approval could not be verified. Refresh before continuing design work.";
  return <p className={`designer-plan-workspace__notice${current ? " designer-plan-workspace__notice--approved" : ""}`} role={state === "source_issue" ? "alert" : "status"}>{message}</p>;
}

function DesignScopeReconciliation({ task }: { task: DesignPlanTask }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const action = useMutation({
    mutationFn: () => reconcileDesignPlanScope(task.projectId, { expectedDesignPlanVersion: task.designPlanVersion, expectedScopeRevision: task.scopeReconciliation!.designScopeRevision }),
    onSuccess: async () => { setOpen(false); await refreshEstimateCollaboration(queryClient); },
    onError: async (error) => {
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) { setConflict(true); await refreshEstimateCollaboration(queryClient); }
    }
  });
  return <div className="designer-plan-workspace__notice"><p>The estimate scope changed after design approval. Reconcile the design with the new scope before the final estimate can be submitted.</p>
    <Button ref={triggerRef} variant="secondary" onClick={() => { action.reset(); setConflict(false); setOpen(true); }}>Reconcile design scope</Button>
    {open ? <Dialog title="Reconcile design with changed scope?" eyebrow="Design review" onClose={() => setOpen(false)} busy={action.isPending} initialFocusRef={cancelRef} returnFocusRef={triggerRef}>
      <div className="ui-dialog__body"><p>This reopens the design for the current estimate scope. Existing uploads and approval history are retained. Review the affected design and submit it for client approval again.</p>
        {action.isError ? <p role="alert">{action.error instanceof ApiError ? action.error.message : "The design scope could not be reconciled."}{conflict ? " Close this dialog and review the refreshed project before trying again." : ""}</p> : null}
      </div><div className="ui-dialog__actions"><Button ref={cancelRef} variant="secondary" disabled={action.isPending} onClick={() => setOpen(false)}>Cancel</Button><Button busy={action.isPending} disabled={conflict} onClick={() => action.mutate()}>Reopen design review</Button></div>
    </Dialog> : null}
  </div>;
}

function normalizePlacementValue(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("en").replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function roomOptions(task: DesignPlanTask): EstimateDesignPlacementOption[] {
  const seen = new Set<string>();
  return task.rooms.flatMap((room) => {
    const id = typeof room.id === "string" ? room.id : "";
    const label = typeof room.label === "string" ? room.label : "";
    if (!id || !label || seen.has(id)) return [];
    seen.add(id);
    return [{ id, label }];
  });
}

function scopeOptions(task: DesignPlanTask): EstimateDesignPlacementOption[] {
  const options = task.scopes.map((id) => ({
    id,
    label: estimateBuilderSections.find((section) => section.id === id)?.label ?? id
  }));
  for (const line of task.lineItems) {
    if (line.source !== "configuration" || !line.included || !line.mainBasketId) continue;
    if (!options.some((option) => option.id === line.mainBasketId)) {
      options.push({ id: line.mainBasketId, label: line.mainBasketName ?? "Configured Main Basket" });
    }
  }
  return options;
}

function itemOptions(task: DesignPlanTask): EstimateDesignItemOption[] {
  const rooms = roomOptions(task);
  return task.lineItems.flatMap((line) => {
    if (!line.included) return [];
    if (line.source === "configuration") {
      const room = rooms.find((item) => item.id === line.roomId);
      if (!room || !line.mainBasketId || !line.mainLineId) return [];
      return [{
        roomId: room.id,
        catalogueId: line.mainLineId,
        label: line.mainLineName ?? (line.itemType === "temporary" ? "Temporary item" : "Configured Main Line"),
        scopeLabel: line.mainBasketName ?? "Configured Main Basket"
      }];
    }
    const sourceRoom = task.rooms.find((room) => {
      const id = typeof room.id === "string" ? room.id : "";
      const label = typeof room.label === "string" ? room.label : "";
      const aliases = Array.isArray(room.aliases)
        ? room.aliases.filter((alias): alias is string => typeof alias === "string")
        : [];
      const terms = [id, label, ...aliases].map(normalizePlacementValue).filter(Boolean);
      const roomName = normalizePlacementValue(line.roomName);
      return terms.includes(roomName);
    });
    const room = sourceRoom
      ? rooms.find((item) => item.id === sourceRoom.id)
      : undefined;
    const section = estimateBuilderSections.find((candidate) =>
      candidate.rows.some((row) => row.id === line.catalogueId)
    );
    const row = section?.rows.find((candidate) => candidate.id === line.catalogueId);
    if (!room || !section) return [];
    return [{
      roomId: room.id,
      catalogueId: line.catalogueId,
      label: `${line.catalogueId} · ${row?.description ?? line.specification ?? "Item"}`,
      scopeLabel: section.label
    }];
  });
}
