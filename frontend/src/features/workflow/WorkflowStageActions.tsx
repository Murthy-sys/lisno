import { useMilestoneFeedback } from "../../components/feedback/FeedbackProvider";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";

import { CLIENT_KICKOFF_STATEMENTS } from "../../../../shared/projects/clientKickoffFields";
import { ClientKickoffChecklist } from "./ClientKickoffChecklist";
import { ApiError } from "../../api/client";
import { ROLE_LABELS } from "../../api/authorization-contract";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Checkbox, Field, FileInput, Input, Select, Textarea } from "../../components/ui/Field";
import { ProgressBar } from "../../components/ui/ProgressBar";
import {
  downloadWorkflowActionMedia, downloadWorkflowActionProof, getFurnitureUoms, isRetiredDesignWorkflowAction, performDesignWorkflowAction, projectWorkflowKeys,
  type DesignStageOperational, type DesignWorkflowAction, type DesignWorkflowActionId, type DesignWorkflowHistoricalActionId, type DesignWorkflowStage, type DesignWorkflowView
} from "./projectWorkflowApi";
import "./workflowStageActions.css";
import { WorkflowSubmittedDocument } from "./WorkflowSubmittedDocument";
import { formatEvidenceSize, MEASUREMENT_MEDIA_ACCEPT, measurementFileKey, measurementMediaKind, validateMeasurementMedia } from "./measurementMedia";
import { WorkflowMediaList } from "./WorkflowMediaList";
import { FurnitureRequirementsReview } from "./FurnitureRequirementsReview";
import { createFurnitureDimensionsDraft, formatApprovedRoomSize, FurnitureDimensionsEditor, parseFurnitureDimensionsDraft, type FurnitureDraftReveal } from "./FurnitureDimensionsEditor";
import { SpacePlanningCompletion } from "./SpacePlanningCompletion";
import { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";
import { ExistingFurnitureWorkflow } from "./ExistingFurnitureWorkflow";
export { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";

const evidenceActions = new Set<DesignWorkflowActionId>(["furniture_upload"]);
const noteActions = new Set<DesignWorkflowActionId>(["measurement_access_block", "furniture_scope_return", "furniture_dimensions_return"]);
const dimensionReviewActions = new Set<DesignWorkflowActionId>(["furniture_dimensions_approve", "furniture_dimensions_return"]);
const inlineClientFurnitureActions = new Set<DesignWorkflowActionId>(["furniture_accept", "furniture_scope_return", ...dimensionReviewActions]);
const meetingActions = new Set<DesignWorkflowActionId>(["internal_kickoff_complete", "client_kickoff_request", "client_kickoff_schedule"]);
const actionNames: Record<DesignWorkflowHistoricalActionId, string> = {
  confirm_initial_payment: "Initial payment received",
  internal_kickoff_complete: "Internal Kick off completed",
  sales_calendar_accept: "Sales calendar accepted",
  client_kickoff_request: "Client Kick off requested",
  client_kickoff_schedule: "Client meeting time confirmed",
  client_kickoff_complete: "Client Kick off completed",
  client_kickoff_checklist_save: "Client Kick off checklist saved",
  client_kickoff_not_required: "Historical Client Kick off exemption",
  key_collection_schedule: "Key collection time confirmed",
  keys_handed_over: "Keys handed over",
  keys_received: "Keys received",
  execution_path_select: "Execution choice saved permanently",
  measurement_assign: "Measurement taker assigned",
  measurement_access_block: "Site access unavailable",
  measurement_access_restore: "Site access restored",
  measurement_complete: "On Site Actual Measurement completed",
  furniture_scope: "Furniture dimensions requirement recorded",
  furniture_request: "Furniture collection requested from Client",
  furniture_choice: "Client furniture preference saved",
  furniture_scope_review: "Client furniture scope reviewed",
  furniture_fee_confirm: "Furniture visit fee acknowledged",
  furniture_accept: "Furniture dimensions request accepted",
  furniture_upload: "Furniture dimensions submitted for Client approval",
  furniture_scope_return: "Furniture requirements sent back",
  furniture_dimensions_approve: "Furniture dimensions approved",
  furniture_dimensions_return: "Furniture dimensions sent back",
  furniture_proceed: "Rooms cleared to proceed",
  space_planning_complete: "Space planning completed"
};
const actionLabel = (action: DesignWorkflowAction) => action.id === "measurement_complete" ? "Complete measurement" : action.label;
const canSubmitDimensions = (room: NonNullable<DesignStageOperational["rooms"]>[number]) => room.required && !room.canProceed && (!room.dimensions || room.dimensions.status === "changes_requested");

type WorkflowStageActionsProps = { workflow: DesignWorkflowView; stage: DesignWorkflowStage; expandKickoff?: boolean; presentation?: "full" | "client" | "designer"; refreshError?: boolean; refreshing?: boolean };

export function WorkflowStageActions(props: WorkflowStageActionsProps) {
  if (props.stage.type === "existing_furniture_dimensions" && (props.stage.operational?.workflowVersion === 3 || props.workflow.initialPayment?.workflowVersion === 3)) {
    return <ExistingFurnitureWorkflow {...props} />;
  }
  return <LegacyWorkflowStageActions {...props} />;
}

function LegacyWorkflowStageActions({ workflow, stage, expandKickoff = false, presentation = "full", refreshError = false, refreshing = false }: WorkflowStageActionsProps) {
  const id = useId();
  const checklistAction = stage.operational?.availableActions.find(action => action.id === "client_kickoff_checklist_save");
  const availableActions = (stage.operational?.availableActions ?? []).filter((action) => !isRetiredDesignWorkflowAction(action.id) && action.id !== "furniture_proceed" && action.id !== "space_planning_complete" && action.id !== "execution_path_select" && action.id !== "client_kickoff_checklist_save");
  const automaticActionId = presentation === "client" && stage.type === "client_kickoff" ? "client_kickoff_complete" : expandKickoff ? "internal_kickoff_complete" : undefined;
  const [selected, setSelected] = useState<DesignWorkflowAction | null>(() => automaticActionId
    ? availableActions.find((action) => action.id === automaticActionId && !action.disabledReason) ?? null : null);
  const selectedAction = selected && !isRetiredDesignWorkflowAction(selected.id) ? selected : null;
  const [collapsed, setCollapsed] = useState(false);
  const [focusRequested, setFocusRequested] = useState(false);
  const [success, setSuccess] = useState("");
  const [recordedVersion, setRecordedVersion] = useState(0);
  const [readyDocument, setReadyDocument] = useState<string>();
  const container = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const closeAction = () => {
    const actionId = selected?.id;
    setSelected(null);
    setCollapsed(true);
    setFocusRequested(false);
    window.requestAnimationFrame(() => (actionId ? buttons.current.get(actionId) ?? container.current : container.current)?.focus());
  };
  const operational = stage.operational;
  const document = stage.type === "internal_kickoff" || stage.type === "client_kickoff" ? operational?.submittedDocument : undefined;
  const documentReady = Boolean(document && readyDocument === `${workflow.projectId}:${document.eventId}`);
  const initialAction = automaticActionId ? availableActions.find((action) => action.id === automaticActionId && !action.disabledReason) : undefined;
  useEffect(() => {
    if (!selected && !collapsed && initialAction) setSelected(initialAction);
  }, [selected, collapsed, initialAction]);
  useEffect(() => {
    if (!selected || !isRetiredDesignWorkflowAction(selected.id)) return;
    setSelected(null);
    setCollapsed(true);
    setFocusRequested(false);
    window.requestAnimationFrame(() => container.current?.focus());
  }, [selected, selected?.id]);
  if (!operational) return null;
  return <div className={`workflow-stage-actions${presentation !== "full" ? ` workflow-stage-actions--${presentation}` : ""}`} ref={container} tabIndex={-1}>
    {success ? <p role="status" className="workflow-stage-actions__success">{success}</p> : null}
    {stage.type === "space_planning_tentative_look_feel" ? <SpacePlanningCompletion stage={stage} reviewHref={presentation === "client" && operational.spacePlanning ?
      operational.spacePlanning.reviewStatus === "awaiting_client_render_approval" ? "#render-review" : "#design-review" : undefined} /> : null}
    {stage.type === "existing_furniture_dimensions" && (presentation === "client" || operational.rooms) ? <FurnitureRequirementsReview key={`${workflow.projectId}:${stage.id}:${operational.version}`} projectId={workflow.projectId} operational={operational} /> : null}
    {document ? <WorkflowSubmittedDocument projectId={workflow.projectId} document={document} materialSelectionsLink={presentation === "client" && stage.type === "client_kickoff"} onReady={(eventId, ready) => setReadyDocument(ready ? `${workflow.projectId}:${eventId}` : undefined)} /> : stage.type === "client_kickoff" && !operational.digitalHandoff && presentation !== "designer" ? <p>The Designer’s Internal Kick off document is not available yet.</p> : null}
    {stage.type === "client_kickoff" && operational.clientKickoffChecklist && presentation !== "client" && operational.clientKickoffChecklist.answers !== undefined
      ? <ClientKickoffChecklist checklist={operational.clientKickoffChecklist} projectId={workflow.projectId} stageId={stage.id}
        version={operational.version} disabledReason={checklistAction?.disabledReason} refreshing={refreshing} refreshError={refreshError} />
      : null}
    {stage.type === "client_kickoff" && operational.clientKickoffChecklist?.clientAcknowledgedAt && presentation === "client"
      ? <p role="status">Client Kick off acknowledged.</p> : null}
    {availableActions.length > 0 || selectedAction ? <section aria-label={`${stage.name} available actions`}>
      {presentation === "full" ? <h5>{expandKickoff ? "Acknowledgement and completion" : "Available actions"}</h5> : null}
      {selectedAction ? <StageActionForm key={selectedAction.id} action={selectedAction} workflow={workflow} stage={stage} autoFocus={focusRequested} documentReady={documentReady} presentation={presentation}
        onClose={closeAction} onSaved={(version, zeroValueResolution) => { setRecordedVersion(version); setSuccess(zeroValueResolution ? "Returned zero-value rooms resolved. The earlier submission and Client response remain in history." : selectedAction.id === "furniture_scope" ? "Furniture requirements submitted. Awaiting Client approval." : selectedAction.id === "furniture_upload" ? "Dimensions submitted. Awaiting Client approval." : selectedAction.id === "furniture_dimensions_return" || selectedAction.id === "furniture_scope_return" ? "Sent back for corrections." : selectedAction.id === "furniture_dimensions_approve" ? "Selected furniture dimensions approved." : "Action recorded. The project workflow has been updated."); closeAction(); }} />
        : <div className="workflow-stage-actions__buttons">{availableActions.map((action) =>
          <div className="workflow-stage-actions__choice" key={action.id}>
            <Button ref={(element) => { if (element) buttons.current.set(action.id, element); else buttons.current.delete(action.id); }} variant="secondary" disabled={Boolean(action.disabledReason) || operational.version < recordedVersion} aria-describedby={action.disabledReason ? `${id}-${action.id}-reason` : undefined} onClick={() => { setSuccess(""); setFocusRequested(true); setSelected(action); }}>{actionLabel(action)}</Button>
            {action.disabledReason ? <p id={`${id}-${action.id}-reason`}>{action.disabledReason}</p> : null}
          </div>
        )}</div>}
    </section> : null}
    {presentation !== "client" && operational.history.length > 0 ? <details className="ui-expansion-panel workflow-stage-actions__history">
      <summary className="ui-expansion-trigger">Action history <span>{operational.history.length}</span></summary>
      <ol>{[...operational.history].reverse().map((event) => <li key={event.id}>
        <strong>{actionNames[event.action as DesignWorkflowHistoricalActionId] ?? event.action}</strong>
        <p>{event.actorName} · {ROLE_LABELS[event.actorRole as keyof typeof ROLE_LABELS] ?? event.actorRole}{event.onBehalfOfClient ? " · On behalf of Client" : ""}</p>
        <time dateTime={event.at}>{new Date(event.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
        {event.note ? <p className="workflow-stage-actions__note">{event.note}</p> : null}
        {event.proofAvailable ? <DownloadButton label="Download evidence" loadingLabel="Downloading…" errorMessage="Evidence could not be downloaded. Please try again."
          fallbackFilename="workflow-evidence" getFile={() => downloadWorkflowActionProof(workflow.projectId, event.id)} /> : null}
        {event.mediaFiles?.length ? <WorkflowHistoryMedia projectId={workflow.projectId} eventId={event.id} mediaFiles={event.mediaFiles} /> : null}
      </li>)}</ol>
    </details> : null}
  </div>;
}

function WorkflowHistoryMedia({ projectId, eventId, mediaFiles }: {
  projectId: string; eventId: string; mediaFiles: NonNullable<DesignStageOperational["history"][number]["mediaFiles"]>;
}) {
  const [downloads, setDownloads] = useState(() => new Set<string>());
  return <WorkflowMediaList items={mediaFiles} label="Site photos and videos" getKey={(media) => media.id} busy={downloads.size > 0} renderItem={(media) => <>
    <div><span className="workflow-stage-actions__media-name">{media.filename}</span><span className="workflow-stage-actions__media-meta">{media.kind === "video" ? "Video" : "Photo"} · {formatEvidenceSize(media.byteSize)}</span></div>
    <DownloadButton iconOnly label={`Download ${media.filename}`} loadingLabel={`Downloading ${media.filename}…`} errorMessage={`${media.filename} could not be downloaded. Please try again.`}
      fallbackFilename={media.filename} getFile={() => downloadWorkflowActionMedia(projectId, eventId, media.id)}
      onBusyChange={(busy) => setDownloads((current) => { const next = new Set(current); if (busy) next.add(media.id); else next.delete(media.id); return next; })} />
  </>} />;
}

function StageActionForm({ action, workflow, stage, onClose, onSaved, autoFocus = true, documentReady, presentation }: {
  action: DesignWorkflowAction; workflow: DesignWorkflowView; stage: DesignWorkflowStage; onClose: () => void; onSaved: (version: number, zeroValueResolution?: boolean) => void; autoFocus?: boolean; documentReady: boolean; presentation: "full" | "client" | "designer";
}) {
  const id = useId();
  const celebrate = useMilestoneFeedback();
  const [refreshWarning, setRefreshWarning] = useState("");
  const refresh = useRefreshDesignWorkflow();
  const isScope = action.id === "furniture_scope";
  const isDimensionEntry = isScope || action.id === "furniture_upload";
  const isScopeReview = action.id === "furniture_accept" || action.id === "furniture_scope_return";
  const [uomBusy, setUomBusy] = useState(false);
  const [version] = useState(stage.operational!.version);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [resolutionIdempotencyKey] = useState(() => crypto.randomUUID());
  const isInternalKickoff = action.id === "internal_kickoff_complete";
  const [note, setNote] = useState("");
  const [meetingAt, setMeetingAt] = useState("");
  const [designHandoverAcknowledged, setDesignHandoverAcknowledged] = useState(false);
  const [documentEventId] = useState(stage.operational?.submittedDocument?.eventId);
  const [handoffEventId] = useState(stage.operational?.digitalHandoff?.eventId);
  const [checklistVersion] = useState(stage.operational?.clientKickoffChecklist?.version);
  const [kickoffConfirmed, setKickoffConfirmed] = useState(false);
  const [designerId, setDesignerId] = useState("");
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [initialScope] = useState(() => {
    const editingScope = action.id === "furniture_scope" && stage.type === "existing_furniture_dimensions";
    return {
      roomIds: editingScope ? (stage.operational?.rooms ?? []).filter((room) => room.required && workflow.furnitureRooms?.some((option) => option.id === room.id && (!Array.isArray(option.estimateItems) || option.estimateItems.length > 0))).map((room) => room.id)
        : action.id === "furniture_upload" ? (stage.operational?.rooms ?? []).filter((room) => canSubmitDimensions(room) && workflow.furnitureRooms?.some((option) => option.id === room.id && (!Array.isArray(option.estimateItems) || option.estimateItems.length > 0))).map((room) => room.id) : [],
      noFurniture: editingScope && Boolean(stage.operational?.furniture?.notApplicable)
    };
  });
  const [roomIds, setRoomIds] = useState<string[]>(initialScope.roomIds);
  const [initialEstimateSource] = useState(() => JSON.stringify(workflow.furnitureRooms ?? []));
  const dimensionRooms = (workflow.furnitureRooms ?? []).map((room) => ({
    id: room.id, name: room.name, estimateItems: room.estimateItems ?? [], estimateDimensions: room.estimateDimensions,
    dimensions: stage.operational?.rooms?.find((saved) => saved.id === room.id)?.dimensions
  }));
  const [initialDimensions] = useState(() => isDimensionEntry ? createFurnitureDimensionsDraft(dimensionRooms, workflow.furnitureRooms ?? []) : {});
  const [dimensionDraft, setDimensionDraft] = useState(initialDimensions);
  const [reviewSubmissions] = useState(() => Object.fromEntries((stage.operational?.rooms ?? []).filter((room) => room.dimensions?.status === "pending").map((room) => [room.id, room.dimensions!.submissionEventId])));
  const [requirementsSubmissionEventId] = useState(stage.operational?.furniture?.requirementsSubmissionEventId);
  const [noFurniture, setNoFurniture] = useState(initialScope.noFurniture);
  const dimensionsNeeded = isDimensionEntry && !noFurniture && roomIds.length > 0;
  const countUnitsNeeded = dimensionsNeeded && dimensionRooms.some(room => roomIds.includes(room.id) && room.estimateItems.some(item => item.measurementType === "count"));
  const uoms = useQuery({
    queryKey: projectWorkflowKeys.furnitureUoms(workflow.projectId),
    queryFn: ({ signal }) => getFurnitureUoms(workflow.projectId, signal),
    enabled: countUnitsNeeded,
    staleTime: 60_000
  });
  const uomsUnavailable = countUnitsNeeded && (uoms.isPending || uoms.isError);
  const [file, setFile] = useState<File | null>(null);
  const submissionFile = isScope && noFurniture && !action.requiresProof ? null : file;
  const mediaByteSize = useMemo(() => mediaFiles.reduce((sum, media) => sum + media.size, 0), [mediaFiles]);
  const [validation, setValidation] = useState("");
  const [dimensionErrorTarget, setDimensionErrorTarget] = useState<FurnitureDraftReveal>();
  const validationRequest = useRef(0);
  const [progress, setProgress] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const inFlight = useRef(false);
  const resolutionInFlight = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const roomCheckboxes = useRef(new Map<string, HTMLInputElement>());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (autoFocus) heading.current?.focus(); }, [autoFocus]);
  useEffect(() => { setKickoffConfirmed(false); }, [stage.operational?.digitalHandoff?.eventId, stage.operational?.clientKickoffChecklist?.version, stage.operational?.submittedDocument?.eventId, stage.operational?.version, documentReady]);
  const mutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => performDesignWorkflowAction({
      projectId: workflow.projectId, stageId: stage.id, expectedVersion: version,
      action: action.id, data, ...(isInternalKickoff ? {} : { note: note.trim() }), file: submissionFile, mediaFiles, idempotencyKey
    }, setProgress),
    onMutate: () => ({ celebrate, action: action.id, eventKey: `${workflow.projectId}:${stage.id}` }),
    onSuccess: async (result, _, submitted) => {
      if (submitted?.action === "client_kickoff_complete") submitted.celebrate({ kind: "client_kickoff_completed", eventKey: `${submitted.eventKey}:${result.version}` });
      try { await refresh(); } catch (error) {
        if (submitted?.action !== "client_kickoff_complete") throw error;
        setRefreshWarning("Your action was saved, but project details could not be refreshed. Refresh the page to check them.");
        return;
      }
      onSaved(result.version);
    },
    onError: async (error) => {
      if (error instanceof ApiError && (error.status === 409 || action.id === "measurement_complete" && [403, 404].includes(error.status))) await refresh();
      if (countUnitsNeeded) await uoms.refetch();
    },
    onSettled: () => { inFlight.current = false; }
  });
  const returnedZeroValueRooms = action.id === "furniture_upload" && presentation === "designer" ? (stage.operational?.rooms ?? []).filter((room) =>
    room.required && room.dimensions?.status === "changes_requested" && Boolean(room.dimensions.submissionEventId)
    && workflow.furnitureRooms?.some((source) => source.id === room.id && Array.isArray(source.estimateItems) && source.estimateItems.length === 0)
  ) : [];
  const resolutionMutation = useMutation({
    mutationFn: (roomIds: string[]) => performDesignWorkflowAction({
      projectId: workflow.projectId, stageId: stage.id, expectedVersion: version, action: "furniture_upload",
      data: { resolveReturnedZeroValueRoomIds: roomIds }, idempotencyKey: resolutionIdempotencyKey
    }),
    onSuccess: async (result) => { await refresh(); onSaved(result.version, true); },
    onError: async (error) => { if (error instanceof ApiError && error.status === 409) await refresh(); },
    onSettled: () => { resolutionInFlight.current = false; }
  });
  const busy = mutation.isPending || resolutionMutation.isPending;
  const blockedReason = stage.operational?.availableActions.find((candidate) => candidate.id === action.id)?.disabledReason;
  const isClientKickoff = action.id === "client_kickoff_complete";
  const isDimensionReview = dimensionReviewActions.has(action.id);
  const kickoffEvidenceChanged = isClientKickoff && (stage.operational?.digitalHandoff?.eventId !== handoffEventId || stage.operational?.clientKickoffChecklist?.version !== checklistVersion || stage.operational?.submittedDocument?.eventId !== documentEventId);
  const kickoffEvidenceReady = Boolean(handoffEventId || documentEventId && documentReady);
  const dimensionsChanged = isDimensionReview && Object.entries(reviewSubmissions).some(([roomId, eventId]) => !stage.operational?.rooms?.some((room) => room.id === roomId && room.dimensions?.submissionEventId === eventId && room.dimensions.status === "pending"));
  const requirementsChanged = isScopeReview && stage.operational?.furniture?.requirementsSubmissionEventId !== requirementsSubmissionEventId;
  const missingRequirementsReference = isScopeReview && !requirementsSubmissionEventId && Boolean(stage.operational?.rooms?.some((room) => room.dimensions));
  const estimateItemsChanged = isDimensionEntry && JSON.stringify(workflow.furnitureRooms ?? []) !== initialEstimateSource;
  const unavailableRoomIds = dimensionsNeeded ? roomIds.filter((roomId) => !workflow.furnitureRooms?.find((room) => room.id === roomId)?.estimateItems?.length) : [];
  const unavailableItems = unavailableRoomIds.length > 0;
  const isMeasurement = action.id === "measurement_complete";
  const measurementAccessDenied = isMeasurement && mutation.error instanceof ApiError && [403, 404].includes(mutation.error.status);
  const stale = Boolean(refreshWarning) || isRetiredDesignWorkflowAction(action.id) || measurementAccessDenied || stage.operational?.version !== version || kickoffEvidenceChanged || dimensionsChanged || requirementsChanged || missingRequirementsReference || estimateItemsChanged || Boolean(blockedReason) || !stage.operational?.availableActions.some((candidate) => candidate.id === action.id);
  const needsFile = !isInternalKickoff && !isMeasurement && (action.requiresProof || evidenceActions.has(action.id) || (isScope && dimensionsNeeded));
  const hasEvidence = Boolean(submissionFile || mediaFiles.length);
  // Client decisions stay beside the submitted values and protected documents.
  const contextual = !isInternalKickoff && !isClientKickoff && !(presentation === "client" && inlineClientFurnitureActions.has(action.id));
  const scopeChanged = noFurniture !== initialScope.noFurniture || roomIds.length !== initialScope.roomIds.length || roomIds.some((roomId) => !initialScope.roomIds.includes(roomId));
  const dirty = Boolean(note || meetingAt || designerId || mediaFiles.length || (action.id === "furniture_scope" || action.id === "furniture_upload" ? scopeChanged : roomIds.length || noFurniture) || JSON.stringify(dimensionDraft) !== JSON.stringify(initialDimensions) || file || designHandoverAcknowledged || kickoffConfirmed);
  const FormHeading = presentation === "full" ? "h6" : "h5";
  const needsRooms = action.id === "furniture_scope" || action.id === "furniture_upload" || isDimensionReview;
  const rooms = action.id === "furniture_scope" ? workflow.furnitureRooms ?? [] : stage.operational?.rooms?.filter((room) => isDimensionReview ? room.required && room.dimensions?.status === "pending" : canSubmitDimensions(room)) ?? [];
  const normalUploadUnavailable = action.id === "furniture_upload" && returnedZeroValueRooms.length > 0 && rooms.length > 0 && rooms.every((room) =>
    workflow.furnitureRooms?.some((source) => source.id === room.id && Array.isArray(source.estimateItems) && source.estimateItems.length === 0)
  );
  const selectRoom = (roomId: string, checked: boolean) => setRoomIds((current) => checked ? [...current.filter((value) => value !== roomId), roomId] : current.filter((value) => value !== roomId));
  const staleMessage = refreshWarning || (measurementAccessDenied ? "Your measurement access changed. Close this form and review the current project team." : blockedReason ?? "The workflow changed while this form was open. Close it and reopen the action to review the latest state.");
  const unavailableRoomNames = unavailableRoomIds.map((roomId) => rooms.find((room) => room.id === roomId)?.name ?? roomId);
  const unavailableRoomSummary = unavailableRoomNames.slice(0, 3).join(", ") + (unavailableRoomNames.length > 3 ? ` and ${unavailableRoomNames.length - 3} more` : "");
  const entryBlocker = !isDimensionEntry || mutation.isPending ? undefined
    : stale ? { message: staleMessage, kind: "stale" as const }
    : unavailableItems ? { message: `No selected estimate items in ${unavailableRoomSummary}. Uncheck rooms that do not need measurements, or update the approved estimate.`, kind: "rooms" as const }
    : uomBusy ? { message: "Finish adding the UOM or close the Add UOM panel before submitting.", kind: "uom-busy" as const }
    : uomsUnavailable ? { message: uoms.isPending || uoms.isFetching ? "Loading configured UOMs. Please wait before submitting." : "Configured UOMs could not be loaded. Retry to continue; your entries are kept.", kind: uoms.isError ? "uom-error" as const : "uom-loading" as const }
    : undefined;
  const reviewRooms = () => {
    const firstRoom = rooms.find((room) => unavailableRoomIds.includes(room.id));
    const checkbox = firstRoom ? roomCheckboxes.current.get(firstRoom.id) : undefined;
    checkbox?.focus({ preventScroll: true });
    checkbox?.scrollIntoView?.({ block: "center", behavior: "auto" });
  };
  const renderRoomOption = (room: { id: string; name: string }) => {
    if (!isDimensionEntry) return <label key={room.id}><Checkbox checked={roomIds.includes(room.id)} onChange={(event) => selectRoom(room.id, event.target.checked)} />{room.name}</label>;
    const sourceRoom = workflow.furnitureRooms?.find((source) => source.id === room.id);
    const approvedSize = formatApprovedRoomSize(sourceRoom?.estimateDimensions);
    const estimateItems = sourceRoom?.estimateItems ?? [];
    const optionalOnly = Array.isArray(sourceRoom?.estimateItems) && estimateItems.length === 0;
    return <div key={room.id} className="workflow-stage-actions__room-option">
      <label><Checkbox ref={(element) => { if (element) roomCheckboxes.current.set(room.id, element); else roomCheckboxes.current.delete(room.id); }} checked={roomIds.includes(room.id)}
        disabled={optionalOnly}
        aria-describedby={unavailableRoomIds.includes(room.id) ? `${id}-${room.id}-unavailable` : undefined}
        aria-invalid={unavailableRoomIds.includes(room.id) || undefined}
        onChange={(event) => selectRoom(room.id, event.target.checked)} />{room.name}</label>
      {!roomIds.includes(room.id) ? <div className="workflow-stage-actions__room-estimate">
        <p>{approvedSize ? `Approved estimate room size: ${approvedSize}` : "Approved estimate room size unavailable"}</p>
        <p>{optionalOnly ? isScope ? "No approved-value items. Included as an optional room." : "No approved-value items. No measurements can be submitted for this room." : !sourceRoom?.estimateItems ? "Approved estimate items unavailable. Refresh the workflow before submission." : `${estimateItems.length} selected estimate ${estimateItems.length === 1 ? "item" : "items"}`}</p>
        {estimateItems.length ? <ul>{estimateItems.map((item) => <li key={item.id}>{item.name} · {item.quantity.toLocaleString("en-IN")} {item.uom}</li>)}</ul> : null}
      </div> : null}
      {unavailableRoomIds.includes(room.id) ? <p id={`${id}-${room.id}-unavailable`} className="workflow-stage-actions__room-warning">No selected estimate items. Uncheck if measurements are not needed, or update the approved estimate.</p> : null}
    </div>;
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || busy || stale || uomBusy || uomsUnavailable || normalUploadUnavailable) return;
    if (isInternalKickoff && !designHandoverAcknowledged) { setValidation("Acknowledge receipt of the design flow before completing Internal Kick off."); return; }
    if (isClientKickoff && (!kickoffEvidenceReady || !kickoffConfirmed)) { setValidation(handoffEventId ? "Confirm Client Kick off before completing this stage." : "Review the Designer’s submitted document and confirm your acknowledgement before completing Client Kick off."); return; }
    if (needsFile && !submissionFile) { setValidation("Choose the required evidence file."); fileRef.current?.focus(); return; }
    if (submissionFile && !/\.(pdf|png|jpe?g|webp)$/iu.test(submissionFile.name)) { setValidation("Choose a PDF, JPG, PNG or WebP file."); fileRef.current?.focus(); return; }
    if (isMeasurement) {
      const error = validateMeasurementMedia(mediaFiles, file);
      if (error) { setValidation(error); mediaRef.current?.focus(); return; }
    }
    if (needsRooms && !noFurniture && roomIds.length === 0) { setValidation("Select at least one room."); return; }
    if (noteActions.has(action.id) && !note.trim()) { setValidation("Add a reason for this action."); return; }
    const data: Record<string, unknown> = {};
    if (isInternalKickoff) data.designHandoverAcknowledged = true;
    if (isClientKickoff) {
      if (handoffEventId) {
        data.confirmedHandoffEventId = handoffEventId;
        if (checklistVersion !== undefined) data.checklistVersion = checklistVersion;
      }
      else data.reviewedDocumentEventId = documentEventId;
    }
    if (meetingActions.has(action.id)) {
      if (!meetingAt || !Number.isFinite(Date.parse(meetingAt))) { setValidation("Choose the meeting date and time."); return; }
      const date = new Date(meetingAt).toISOString();
      if (action.id === "client_kickoff_schedule") data.scheduledAt = date;
      else if (action.id === "client_kickoff_request") data.preferredAt = date;
      else data.meetingAt = date;
    }
    if (action.id === "measurement_assign") {
      if (!designerId) { setValidation("Choose a measurement taker."); return; }
      data.designerId = designerId;
    }
    if (action.id === "furniture_scope") {
      data.rooms = noFurniture ? [] : rooms.map((room) => {
        const estimateItems = workflow.furnitureRooms?.find((source) => source.id === room.id)?.estimateItems;
        return { id: room.id, required: roomIds.includes(room.id) && (!Array.isArray(estimateItems) || estimateItems.length > 0) };
      });
      data.notApplicable = noFurniture;
      if (!noFurniture) {
        const parsed = parseFurnitureDimensionsDraft(roomIds, dimensionDraft, workflow.furnitureRooms ?? [], uoms.data ?? []);
        if (parsed.error) {
          setValidation(parsed.error);
          setDimensionErrorTarget("invalidField" in parsed && parsed.invalidField ? { ...parsed.invalidField, requestId: ++validationRequest.current } : undefined);
          return;
        }
        data.dimensions = parsed.rooms;
      }
    }
    else if (action.id === "furniture_upload") {
      const parsed = parseFurnitureDimensionsDraft(roomIds, dimensionDraft, workflow.furnitureRooms ?? [], uoms.data ?? []);
      if (parsed.error) {
        setValidation(parsed.error);
        setDimensionErrorTarget("invalidField" in parsed && parsed.invalidField ? { ...parsed.invalidField, requestId: ++validationRequest.current } : undefined);
        return;
      }
      data.rooms = parsed.rooms;
    }
    else if (isScopeReview && requirementsSubmissionEventId) data.submissionEventId = requirementsSubmissionEventId;
    else if (isDimensionReview) data.submissions = roomIds.map((roomId) => ({ roomId, submissionEventId: reviewSubmissions[roomId] }));
    setValidation(""); setProgress(0); inFlight.current = true; mutation.mutate(data);
  }

  function resolveReturnedZeroValueRooms() {
    if (resolutionInFlight.current || busy || stale || returnedZeroValueRooms.length === 0) return;
    resolutionInFlight.current = true;
    resolutionMutation.mutate(returnedZeroValueRooms.map((room) => room.id));
  }

  const actions = (requestClose: () => void) => {
    const buttons = <div className="workflow-stage-actions__buttons">{!normalUploadUnavailable ? <Button type="submit" form={`${id}-action-form`} aria-describedby={entryBlocker ? `${id}-submit-blocker` : undefined} busy={mutation.isPending} busyLabel={hasEvidence && progress < 100 ? "Uploading evidence…" : "Saving action…"} disabled={busy || stale || unavailableItems || uomBusy || uomsUnavailable || (isInternalKickoff && !designHandoverAcknowledged) || (isClientKickoff && (!kickoffEvidenceReady || !kickoffConfirmed))}>{isInternalKickoff ? "Complete and save Internal Kick off" : actionLabel(action)}</Button> : null}<Button variant="destructive-outline" onClick={requestClose} disabled={busy || uomBusy}>Cancel</Button></div>;
    return isDimensionEntry ? <div className="workflow-stage-actions__submit-footer">{entryBlocker ? <div className="workflow-stage-actions__submit-blocker">
      <p id={`${id}-submit-blocker`} role={entryBlocker.kind === "stale" ? "alert" : "status"}>{entryBlocker.message}</p>
      {entryBlocker.kind === "rooms" ? <Button size="compact" variant="quiet" onClick={reviewRooms}>Review rooms</Button> : null}
      {entryBlocker.kind === "uom-error" ? <Button size="compact" variant="quiet" busy={uoms.isFetching} busyLabel="Loading UOMs…" onClick={() => void uoms.refetch()}>Retry UOMs</Button> : null}
    </div> : null}{buttons}</div> : buttons;
  };
  const form = <form id={`${id}-action-form`} className={`workflow-stage-actions__form${contextual ? " workflow-stage-actions__form--panel" : ""}`} onSubmit={submit} noValidate={isDimensionEntry} aria-label={actionLabel(action)}>
    {!contextual ? <div className={`workflow-stage-actions__form-heading${(presentation === "designer" && isInternalKickoff) || (presentation === "client" && isClientKickoff) ? " sr-only" : ""}`}><FormHeading ref={heading} tabIndex={-1}>{action.label}</FormHeading>{!isInternalKickoff && action.requiresProof && presentation !== "designer" ? <p>Supporting evidence is required and will be retained with this action.</p> : null}</div> : null}
    <fieldset disabled={busy || stale}>
      {returnedZeroValueRooms.length > 0 ? <section className="workflow-stage-actions__rooms" aria-labelledby={`${id}-zero-value-heading`}>
        <h3 id={`${id}-zero-value-heading`} style={{ margin: 0 }}>Correct returned zero-value rooms</h3>
        <p>The approved estimate now has no approved-value furniture items in these returned rooms. Resolve their dimension requirement without uploading another document. The earlier submission and Client response remain in action history.</p>
        <ul>{returnedZeroValueRooms.map((room) => <li key={room.id}>{room.name}{room.dimensions?.returnReason ? ` — Client requested: ${room.dimensions.returnReason}` : ""}</li>)}</ul>
        <Button type="button" variant="secondary" busy={resolutionMutation.isPending} busyLabel="Resolving returned rooms…" disabled={busy || stale} onClick={resolveReturnedZeroValueRooms}>Resolve {returnedZeroValueRooms.length} returned zero-value {returnedZeroValueRooms.length === 1 ? "room" : "rooms"}</Button>
        {rooms.some((room) => !returnedZeroValueRooms.some((returned) => returned.id === room.id)) ? <p>Other returned rooms still need measurements and a furniture dimensions document below.</p> : null}
      </section> : null}
      {isClientKickoff ? <div className="workflow-stage-actions__handover">
        <label><Checkbox required checked={kickoffConfirmed} disabled={!kickoffEvidenceReady || stale} onChange={(event) => setKickoffConfirmed(event.target.checked)} />{handoffEventId ? checklistVersion !== undefined ? CLIENT_KICKOFF_STATEMENTS.client : "I confirm Client Kick off is complete." : "I have reviewed the document submitted by the Designer"}</label>
      </div> : null}
      {isInternalKickoff ? <div className="workflow-stage-actions__handover">
        {presentation !== "designer" ? <strong>Design handover acknowledgement</strong> : null}
        <label><Checkbox required checked={designHandoverAcknowledged} onChange={(event) => setDesignHandoverAcknowledged(event.target.checked)} />{workflow.initialPayment?.workflowVersion === 3 ? "I acknowledge the design handover for the current Client-approved quotation." : workflow.initialPayment?.workflowVersion === 2 ? "I acknowledge the design handover following pre-estimate approval." : "I acknowledge that the design flow has been handed over to me after initial payment."}</label>
        {presentation !== "designer" ? <p>Acknowledge receipt of the design flow, then complete and save Internal Kick off. Saving stops this stage’s countdown.</p> : null}
      </div> : null}
      {meetingActions.has(action.id) ? <Field id={`${id}-meeting`} label={action.id === "internal_kickoff_complete" ? "Meeting conducted at" : "Meeting date and time"} hint="Dates use your local time zone." required>{(props) => <Input {...props} type="datetime-local" value={meetingAt} onChange={(event) => setMeetingAt(event.target.value)} />}</Field> : null}
      {action.id === "measurement_assign" ? <Field id={`${id}-designer`} label="Measurement taker" required>{(props) => <Select {...props} value={designerId} onChange={(event) => setDesignerId(event.target.value)}><option value="">Select a project Designer</option>{workflow.measurementDesigners?.map((designer) => <option key={designer.id} value={designer.id}>{designer.name}</option>)}</Select>}</Field> : null}
      {isMeasurement ? <div className="workflow-stage-actions__media">
        <Field id={`${id}-media`} label="Site photos and videos" required hint="Choose one or more photos or videos. JPG, PNG, WebP, GIF, HEIC/HEIF, TIFF, MP4, MOV or WebM. Choose files again to add more.">{(props) => <FileInput {...props} required={mediaFiles.length === 0} ref={mediaRef} multiple accept={MEASUREMENT_MEDIA_ACCEPT} onChange={(event) => {
          const additions = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (!additions.length) return;
          const next = [...mediaFiles];
          const selectedKeys = new Set(mediaFiles.map(measurementFileKey));
          for (const addition of additions) {
            const key = measurementFileKey(addition);
            if (!selectedKeys.has(key)) { next.push(addition); selectedKeys.add(key); }
          }
          const error = validateMeasurementMedia(next, file);
          if (error) { setValidation(error); return; }
          setMediaFiles(next); setValidation("");
        }} />}</Field>
        {mediaFiles.length ? <>
          <p className="workflow-stage-actions__media-summary" role="status">{mediaFiles.length} {mediaFiles.length === 1 ? "file" : "files"} selected · {formatEvidenceSize(mediaByteSize)}{file ? ` + ${formatEvidenceSize(file.size)} sketch` : ""}</p>
          <WorkflowMediaList items={mediaFiles} label="Selected site photos and videos" getKey={measurementFileKey} renderItem={(media) => <>
            <div><span className="workflow-stage-actions__media-name">{media.name}</span><span className="workflow-stage-actions__media-meta">{measurementMediaKind(media.name)} · {formatEvidenceSize(media.size)}</span></div>
            <Button size="compact" variant="quiet" aria-label={`Remove ${media.name}`} onClick={() => { setMediaFiles((current) => current.filter((candidate) => candidate !== media)); setValidation(""); mediaRef.current?.focus(); }}>Remove</Button>
          </>} />
        </> : null}
      </div> : null}
      {needsRooms && !normalUploadUnavailable ? <fieldset className="workflow-stage-actions__rooms">
        <legend>{action.id === "furniture_scope" ? "Rooms needing existing furniture dimensions" : isDimensionReview ? "Select submitted rooms to review" : "Select rooms"}</legend>
        {action.id === "furniture_scope" ? <label><Checkbox checked={noFurniture} onChange={(event) => { setNoFurniture(event.target.checked); }} />No existing furniture dimensions are needed</label> : null}
        {!noFurniture ? rooms.length ? rooms.map(renderRoomOption) : <p>{action.id === "furniture_scope" ? "Project rooms have not been configured yet. Add the rooms in the estimate before requesting room dimensions." : isDimensionReview ? "No submitted rooms are awaiting review." : "No rooms are awaiting a dimensions submission."}</p> : null}
        {isDimensionReview ? <p>Your decision applies only to the selected rooms and their current submitted dimensions.</p> : null}
      </fieldset> : null}
      {isScope && !noFurniture && !roomIds.length ? <p style={{ gridColumn: "1 / -1" }}>Select rooms above to enter dimensions for their estimate items.</p> : null}
      {isDimensionEntry && !noFurniture && !normalUploadUnavailable ? <FurnitureDimensionsEditor projectId={workflow.projectId} rooms={dimensionRooms.filter((room) => roomIds.includes(room.id))} draft={dimensionDraft} onChange={(next) => { setDimensionDraft(next); setValidation(""); setDimensionErrorTarget(undefined); }}
        uoms={uoms.data ?? []} uomsLoading={uoms.isPending} uomsError={uoms.isError ? "UOMs could not be loaded. Try again." : undefined}
        onRetryUoms={() => void uoms.refetch()} onUomBusyChange={setUomBusy} disabled={stale || busy} validationTarget={dimensionErrorTarget} validationError={validation} /> : null}
      {!normalUploadUnavailable && (needsFile || isMeasurement || isScope) ? <div hidden={isScope && !needsFile} style={{ gridColumn: "1 / -1" }}><Field id={`${id}-file`} label={isMeasurement ? "As-built on-site sketch (optional)" : (action.id === "furniture_upload" || (isScope && dimensionsNeeded)) ? "Furniture dimensions document" : "Client action proof"} hint="PDF, JPG, PNG or WebP. Evidence stays in the action history." required={needsFile}>{(props) => <><FileInput {...props} ref={fileRef} accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setValidation(""); }} />{isMeasurement && file ? <Button size="compact" variant="quiet" onClick={() => { setFile(null); if (fileRef.current) { fileRef.current.value = ""; fileRef.current.focus(); } setValidation(""); }}>Remove sketch</Button> : null}</>}</Field></div> : null}
      {!normalUploadUnavailable && !isInternalKickoff && !(presentation === "client" && isClientKickoff) ? <Field id={`${id}-note`} label={noteActions.has(action.id) ? "Reason" : action.id === "client_kickoff_schedule" ? "Client availability / note" : "Note"} hint={action.id === "furniture_scope_return" || action.id === "furniture_dimensions_return" ? "Explain what needs to be corrected. This feedback will be visible to the project team." : undefined} required={noteActions.has(action.id)}>{(props) => <Textarea {...props} rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />}</Field> : null}
    </fieldset>
    {validation ? <p role="alert">{validation}</p> : null}
    {stale && !mutation.isPending && !isDimensionEntry ? <p role="alert">{staleMessage}</p> : null}
    {mutation.isError ? <p role="alert">{mutation.error instanceof Error ? mutation.error.message : "The action could not be saved. Please try again."}</p> : null}
    {resolutionMutation.isError ? <p role="alert">{resolutionMutation.error instanceof Error ? resolutionMutation.error.message : "The returned rooms could not be resolved. Please try again."}</p> : null}
    {mutation.isPending && hasEvidence ? <div role="status"><p>{progress < 100 ? `Uploading evidence… ${progress}%` : "Saving action and evidence…"}</p><ProgressBar value={progress} label="Evidence upload progress" /></div> : null}
    {!contextual ? actions(() => { if (!busy) { if (dirty) setConfirmDiscard(true); else onClose(); } }) : null}
  </form>;
  return contextual ? <ContextPanel className={`workflow-action-panel${isDimensionEntry ? " workflow-action-panel--furniture" : ""}`} title={actionLabel(action)} eyebrow={stage.name}
    description={isMeasurement ? "Upload site photos or videos to complete the measurement. A sketch is optional." : normalUploadUnavailable ? "Resolve returned rooms whose approved estimate now has no furniture items." : isDimensionEntry ? "Select the rooms, enter measurements for their estimate items and attach a document. Submit them together for Client approval." : action.requiresProof ? "Supporting evidence is required and will be retained with this action." : undefined}
    width={needsRooms || needsFile || isMeasurement ? "wide" : "medium"}
    busy={busy}
    dirty={dirty}
    onClose={() => { if (!uomBusy) onClose(); }} footer={({ requestClose }) => actions(requestClose)}>{form}</ContextPanel> : <>{form}{confirmDiscard ? <Dialog
      title="Discard unsaved changes?" role="alertdialog" description={isInternalKickoff ? "Your Internal Kick off changes have not been saved." : "Your acknowledgement, notes, and selected evidence have not been saved."}
      busy={mutation.isPending} onClose={() => setConfirmDiscard(false)}>
      <div className="modal__actions ui-dialog__actions">
        <Button variant="secondary" data-dialog-initial-focus disabled={mutation.isPending} onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
        <Button variant="destructive" disabled={mutation.isPending} onClick={() => { if (!mutation.isPending) onClose(); }}>Discard changes</Button>
      </div>
    </Dialog> : null}</>;
}
