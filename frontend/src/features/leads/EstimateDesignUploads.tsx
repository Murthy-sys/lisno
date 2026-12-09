import { refreshEstimateCollaboration } from "./estimateCollaborationQueries";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isDesignLayoutRequirements } from "../../../../shared/projects/designLayoutRequirements";

import { ApiError } from "../../api/client";
import type {
  CropRect,
  EstimateDesignDrawing,
  EstimateDesignRevision,
  EstimateDesignSourcePage,
  EstimateDesignUpload
} from "../../api/types";
import { CropEditor, cropIsValid } from "../../components/design/CropEditor";
import { EstimateDrawingPreviewDialog } from "../../components/design/EstimateDrawingPreviewDialog";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Input, Select, FileInput, Checkbox } from "../../components/ui/Field";
import { Dialog } from "../../components/ui/Dialog";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import { DesignerRenderPdfUpload } from "./DesignerRenderPdfUpload";
import { EstimateDrawingRow } from "./EstimateDrawingRow";
import { PlanDocuments, usePlanDocuments } from "./PlanDocuments";
import { ClassifyLayoutDialog, designLayoutLabel, layoutSubmissionBlocker, RequiredLayoutUploads } from "./DesignLayoutRequirements";
import {
  createManualEstimateDrawing,
  assignEstimateDrawingItem,
  editEstimateDrawing,
  estimateDesignKeys,
  estimateDesignRevisionImageUrl,
  estimateDesignSourcePageImageUrl,
  getEstimateDesignWorkspace,
  planDocumentKeys,
  replaceEstimateDrawing,
  removeEstimateDrawing,
  removeEstimateDesignUpload,
  retryEstimateDesignUpload,
  submitEstimateDrawings,
  uploadEstimateDesign
} from "./estimateDesignApi";

export interface EstimateDesignPlacementOption {
  id: string;
  label: string;
}

export interface EstimateDesignItemOption {
  roomId: string;
  catalogueId: string;
  label: string;
  scopeLabel: string;
}

interface EstimateDesignUploadsProps {
  estimateId: string;
  rooms: EstimateDesignPlacementOption[];
  scopes: EstimateDesignPlacementOption[];
  items: EstimateDesignItemOption[];
  variant?: "estimator" | "designer";
  readOnly?: boolean;
  allowDeletion?: boolean;
  title?: string;
  designPlanVersion?: number;
  planChangeRequestState?: "loading" | "open" | "none" | "error";
  workflowSubmissionBlocker?: string;
  onUploaded?: () => void;
  onSubmitted?: () => void;
}

type DrawingSelection = { drawing: EstimateDesignDrawing; revision: EstimateDesignRevision };
type DrawingChange = Omit<Parameters<typeof editEstimateDrawing>[1], "version">;

function latestRevisions(revisions: EstimateDesignRevision[]) {
  const latest = new Map<string, EstimateDesignRevision>();
  revisions.forEach((revision) => {
    const current = latest.get(revision.drawingId);
    if (!current || current.revisionNumber < revision.revisionNumber) latest.set(revision.drawingId, revision);
  });
  return latest;
}

// OCR retries can briefly return the same drawing twice while the workspace is
// being refreshed. Keep genuinely different drawings, but collapse records
// that point at the same source crop and mapping.
function uniqueActiveDrawings(
  drawings: EstimateDesignDrawing[],
  latest: Map<string, EstimateDesignRevision>
) {
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  return drawings.filter((drawing) => {
    if (!drawing.active || !latest.has(drawing.id) || seenIds.has(drawing.id)) return false;
    seenIds.add(drawing.id);
    const revision = latest.get(drawing.id)!;
    const crop = revision.crop;
    const fingerprint = [
      drawing.uploadId,
      drawing.sourcePageId,
      drawing.roomId ?? "",
      drawing.scopeSectionId ?? "",
      drawing.catalogueId ?? "",
      drawing.displayTitle.trim().toLocaleLowerCase("en"),
      crop.x, crop.y, crop.width, crop.height
    ].join("\u0000");
    if (seenFingerprints.has(fingerprint)) return false;
    seenFingerprints.add(fingerprint);
    return true;
  });
}

function cropIsWithinPage(crop: CropRect, page: { width: number; height: number }) {
  return crop.x >= 0 && crop.y >= 0 && crop.width > 0 && crop.height > 0 &&
    crop.x + crop.width <= page.width && crop.y + crop.height <= page.height;
}

function statusLabel(status: string) {
  if (status === "estimator_review") return "Ready for drawing review";
  if (status === "processing_failed") return "Extraction failed";
  return status.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function EstimateDesignUploads(props: EstimateDesignUploadsProps) {
  return <EstimateDesignUploadsForEstimate key={props.estimateId} {...props} />;
}

function EstimateDesignUploadsForEstimate({
  estimateId,
  rooms,
  scopes,
  items,
  variant = "estimator",
  readOnly = false,
  allowDeletion = true,
  title,
  designPlanVersion,
  planChangeRequestState,
  workflowSubmissionBlocker,
  onUploaded,
  onSubmitted
}: EstimateDesignUploadsProps) {
  const client = useQueryClient();
  const titleId = useId();
  const fileInputId = useId();
  const extractedImagesTitleId = useId();
  const readinessTitleId = useId();
  const readinessDescriptionId = useId();
  const submitStatusId = useId();
  const [file, setFile] = useState<File>();
  const [newPageUploadOpen, setNewPageUploadOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>();
  const [selection, setSelection] = useState<DrawingSelection>();
  const [mode, setMode] = useState<"preview" | "correct" | "assign" | "history" | "replace">();
  const [replacement, setReplacement] = useState<File>();
  const [verifyOnOpen, setVerifyOnOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [uploadToDelete, setUploadToDelete] = useState<EstimateDesignUpload>();
  const [uploadToClassify, setUploadToClassify] = useState<EstimateDesignUpload>();
  const classificationFallbackFocus = useRef<HTMLElement>(null);
  const [focusRevision, setFocusRevision] = useState<{
    drawingId: string;
    revisionNumber: number;
  }>();

  const workspace = useQuery({
    queryKey: estimateDesignKeys.workspace(estimateId),
    queryFn: () => getEstimateDesignWorkspace(estimateId),
    refetchInterval: (query) => query.state.data?.uploads.some((upload) =>
      upload.extractionStatus === "queued" || upload.extractionStatus === "processing"
    ) ? 1_000 : false
  });
  const refreshSubmissionReadiness = (targetEstimateId = estimateId) => Promise.all([
    client.invalidateQueries({ queryKey: planDocumentKeys.staff(targetEstimateId) }),
    client.invalidateQueries({ queryKey: estimateDesignKeys.workspace(targetEstimateId) }),
    client.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
    client.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(targetEstimateId) }),
    client.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(targetEstimateId) }),
    client.invalidateQueries({ queryKey: ["estimate-plan-change-requests"] }),
    client.invalidateQueries({ queryKey: ["estimate-plan-change-request"] })
  ]);
  const requirements = isDesignLayoutRequirements(workspace.data?.layoutRequirements) ? workspace.data.layoutRequirements : null;
  const renderSubmission = requirements?.requiredTypes.includes("renders");
  const renderPdfDraft = workspace.data?.uploads.find((item) => item.id === workspace.data?.currentRenderDraftUploadId);
  const renderReview = workspace.data?.originalRenderReview;
  const showRenderPdfUpload = variant === "designer" && ((!readOnly && renderSubmission) || Boolean(renderPdfDraft || renderReview));
  const layoutRequired = requirements?.status !== "not_applicable" && (variant === "designer" || Boolean(workspace.data?.layoutRequirements));
  const submissionBlocker = workflowSubmissionBlocker ?? (layoutRequired ? layoutSubmissionBlocker(requirements) : null);
  const upload = useMutation({
    mutationFn: (nextFile: File) => uploadEstimateDesign(estimateId, nextFile, setUploadProgress),
    onSuccess: () => {
      setFile(undefined);
      setNewPageUploadOpen(false);
      void refreshSubmissionReadiness();
      onUploaded?.();
    },
    onSettled: () => setUploadProgress(undefined)
  });
  const deleteUpload = useMutation({
    mutationFn: removeEstimateDesignUpload,
    onSuccess: async () => {
      setUploadToDelete(undefined);
      closeDialog();
      setManualOpen(false);
      setFocusRevision(undefined);
      setActionNotice("Design upload deleted.");
      await refreshSubmissionReadiness();
    },
    onError: () => {
      // Approval may have completed while the confirmation was open.
      void refreshSubmissionReadiness();
    }
  });
  const correct = useMutation({
    mutationFn: ({ drawing, revision, input }: DrawingSelection & { input: DrawingChange }) =>
      editEstimateDrawing(drawing.id, { ...input, version: revision.revisionNumber }),
    onSuccess: () => {
      closeDialog();
      void refreshSubmissionReadiness();
    }
  });
  const assign = useMutation({
    mutationFn: ({ drawing, revision, input }: DrawingSelection & {
      input: { roomId: string; catalogueId: string };
    }) => assignEstimateDrawingItem(drawing.id, {
      version: revision.revisionNumber,
      ...input
    }),
    onSuccess: () => {
      closeDialog();
      setActionNotice("Estimate item assigned.");
      void refreshSubmissionReadiness();
    }
  });
  const replace = useMutation({
    mutationFn: ({ drawing, revision, file: nextFile }: DrawingSelection & { file: File; estimateId: string }) =>
      replaceEstimateDrawing(drawing.id, revision.revisionNumber, nextFile),
    onSuccess: async (result, input) => {
      if (input.estimateId !== estimateId) { await refreshSubmissionReadiness(input.estimateId); return; }
      closeDialog();
      if ("queued" in result) {
        setActionNotice("Replacement queued for extraction.");
      } else {
        setFocusRevision({
          drawingId: input.drawing.id,
          revisionNumber: result.revision.revisionNumber
        });
        setActionNotice(`Replacement drawing created. Revision ${result.revision.revisionNumber} awaits verification.`);
      }
      await refreshSubmissionReadiness(input.estimateId);
    }
  });
  const retry = useMutation({ mutationFn: retryEstimateDesignUpload, onSuccess: () => void refreshSubmissionReadiness() });
  const createManual = useMutation({
    mutationFn: ({
      pageId,
      input
    }: {
      pageId: string;
      input: Parameters<typeof createManualEstimateDrawing>[1];
    }) => createManualEstimateDrawing(pageId, input),
    onSuccess: () => {
      setManualOpen(false);
      setActionNotice("Missing drawing added for drawing review.");
      void refreshSubmissionReadiness();
    }
  });
  const remove = useMutation({ mutationFn: ({ drawing, revision }: DrawingSelection) => removeEstimateDrawing(drawing.id, revision.revisionNumber), onSuccess: () => void refreshSubmissionReadiness() });
  const submit = useMutation({
    mutationFn: () => submitEstimateDrawings(estimateId),
    onSuccess: (result) => {
      if (result.deliveryStatus === "sent") {
        setActionNotice("Design submitted and emailed to the Client.");
      } else if (result.deliveryStatus === "failed") {
        setActionNotice(
          "Design submitted, but the Client email was not delivered. A Sales Manager can retry it."
        );
      } else if (result.deliveryStatus === "disabled") {
        setActionNotice(
          "Design submitted, but Client email is unavailable. A Sales Manager can retry it after email is configured."
        );
      } else if (
        result.deliveryStatus === "queued" ||
        result.deliveryStatus === "sending"
      ) {
        setActionNotice("Design submitted. The Client email is being delivered.");
      } else {
        setActionNotice("Drawings submitted.");
      }
      void refreshSubmissionReadiness();
      if (variant === "designer") void refreshEstimateCollaboration(client, { includeRevision: false });
      onSubmitted?.();
    },
    onError: async (error) => {
      if (variant === "designer" && error instanceof ApiError && error.status === 409) {
        await refreshSubmissionReadiness();
      }
    }
  });

  const latest = useMemo(() => latestRevisions(workspace.data?.revisions ?? []), [workspace.data?.revisions]);
  const activeDrawings = uniqueActiveDrawings(workspace.data?.drawings ?? [], latest);
  // Submission validates drawing IDs, so visually identical source crops must
  // still be listed separately when their current revisions need replacement.
  const returnedDrawings = [...new Map((workspace.data?.drawings ?? [])
    .filter((drawing) => drawing.active && latest.get(drawing.id)?.reviewStatus === "changes_requested")
    .map((drawing) => [drawing.id, drawing])).values()];
  const extractionPending = (workspace.data?.uploads ?? []).some((item) =>
    item.extractionStatus === "queued" || item.extractionStatus === "processing"
  );
  const planDocuments = usePlanDocuments(estimateId,
    variant === "designer" && !showRenderPdfUpload && Boolean(workspace.data?.drawings.some((drawing) => drawing.active)),
    !readOnly && !extractionPending,
    `${(workspace.data?.revisions ?? []).map((revision) => revision.id).join(":")}:${requirements?.revisionKey ?? ""}`);
  const roomIds = new Set(rooms.map((room) => room.id));
  const scopeIds = new Set(scopes.map((scope) => scope.id));
  const miscDrawings = activeDrawings.filter((drawing) => drawing.mappingStatus === "misc");
  const unverifiedDrawings = activeDrawings.filter((drawing) => !drawing.verified);
  const hasCompleteMapping = (drawing: EstimateDesignDrawing) =>
    Boolean(drawing.roomId && drawing.scopeSectionId && drawing.catalogueId);
  const placementDrawings = activeDrawings.filter((drawing) =>
    drawing.mappingStatus !== "misc" && (!hasCompleteMapping(drawing) || !roomIds.has(drawing.roomId!) || !scopeIds.has(drawing.scopeSectionId!))
  );
  const grouped = useMemo(() => {
    const result = new Map<string, EstimateDesignDrawing[]>();
    activeDrawings.filter((drawing) =>
      drawing.mappingStatus !== "misc" && hasCompleteMapping(drawing)
    ).forEach((drawing) => {
      const key = `${drawing.roomId}\u0000${drawing.scopeSectionId}`;
      result.set(key, [...(result.get(key) ?? []), drawing]);
    });
    return result;
  }, [activeDrawings]);
  const closeDialog = () => {
    setMode(undefined);
    setSelection(undefined);
    setReplacement(undefined);
    setFormError("");
    setVerifyOnOpen(false);
  };
  const open = (next: DrawingSelection, nextMode: NonNullable<typeof mode>, verify = false) => {
    setSelection(next);
    setMode(nextMode);
    setFormError("");
    setVerifyOnOpen(verify);
  };
  const clearDrawingFocus = useCallback(() => setFocusRevision(undefined), []);
  const row = (drawing: EstimateDesignDrawing, roomLabel: string, scopeLabel: string) => {
    const revision = latest.get(drawing.id)!;
    return <EstimateDrawingRow
      key={drawing.id}
      drawing={drawing}
      roomLabel={roomLabel}
      scopeLabel={scopeLabel}
      revisionId={revision.id}
      reviewStatus={revision.reviewStatus}
      changeSummary={revision.changeSummary}
      focusOnRender={
        focusRevision?.drawingId === drawing.id &&
        focusRevision.revisionNumber === revision.revisionNumber
      }
      onFocused={clearDrawingFocus}
      needsCorrection={false}
      readOnly={readOnly}
      onPreview={() => open({ drawing, revision }, "preview")}
      onCorrect={() => open({ drawing, revision }, "correct")}
      onVerify={() => open({ drawing, revision }, "correct", true)}
      onAssignItem={() => open({ drawing, revision }, "assign")}
      onRemove={() => remove.mutate({ drawing, revision })}
      onReplace={() => open({ drawing, revision }, "replace")}
      onHistory={() => open({ drawing, revision }, "history")}
    />;
  };
  const designerExperience = variant === "designer";
  const returnedDrawingsPending = designerExperience && !readOnly && returnedDrawings.length > 0;
  const hasOpenPlanRequest = designerExperience && planChangeRequestState === "open";
  const requestStatePending = designerExperience && planChangeRequestState === "loading";
  const requestStateFailed = designerExperience && planChangeRequestState === "error";
  const uploadButtonLabel = hasOpenPlanRequest ? "Upload new design page" : designerExperience ? "Upload design" : "Upload design plan";
  const uploadProgressLabel = hasOpenPlanRequest ? "Uploading new design page" : designerExperience ? "Uploading design" : "Uploading design plan";
  const currentUploadToDelete = workspace.data?.uploads.find((item) => item.id === uploadToDelete?.id);
  const closeDeleteDialog = () => {
    if (!deleteUpload.isPending) setUploadToDelete(undefined);
  };

  if (showRenderPdfUpload) return <DesignerRenderPdfUpload
    estimateId={estimateId} designPlanVersion={designPlanVersion} draft={renderPdfDraft} review={renderReview} readOnly={readOnly}
    refreshing={workspace.isFetching} refreshFailed={workspace.isError} onRefresh={() => void refreshSubmissionReadiness()} submissionBlocker={submissionBlocker}
    onUploaded={onUploaded} onSubmitted={onSubmitted}
  />;

  return (
    <section
      className={`estimate-design-uploads${designerExperience ? " estimate-design-uploads--designer" : ""}`}
      aria-labelledby={titleId}
    >
      <header className="estimate-design-uploads__header">
        <div className={designerExperience ? "estimate-design-uploads__identity" : undefined}>
          {designerExperience ? <span className="estimate-design-uploads__identity-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" /></svg>
          </span> : null}
          <div className={designerExperience ? "estimate-design-uploads__identity-copy" : undefined}>
            <p className="eyebrow">
              {designerExperience ? "Assigned design work" : "Plans and drawing review"}
            </p>
            <h2 id={titleId}>
              {title ?? (designerExperience ? "Upload design" : "Upload design plans")}
            </h2>
            {designerExperience && designPlanVersion !== undefined ? <p className="estimate-design-uploads__version">Design version <strong>v{designPlanVersion}</strong></p> : null}
            <p>
              {readOnly
                ? "The submitted design and extracted images remain available for review."
                : hasOpenPlanRequest
                  ? "Use the plan change request above to replace the marked page. Add a new page here only when it is separate from the Client request."
                : designerExperience
                  ? "Upload a PDF or plan image. Lisno will extract each drawing for your review."
                  : "Extracted drawings remain private until they are submitted to the client."}
            </p>
          </div>
        </div>
        {!readOnly && hasOpenPlanRequest && !newPageUploadOpen ? (
          <div className="estimate-design-uploads__new-page-gate">
            <span>Client-requested revisions belong in the request panel.</span>
            <Button variant="secondary" onClick={() => setNewPageUploadOpen(true)}>
              Add a new design page
            </Button>
          </div>
        ) : null}
        {!readOnly && requestStatePending ? (
          <p className="estimate-design-uploads__request-check" role="status">Checking for open Client requests…</p>
        ) : null}
        {!readOnly && requestStateFailed ? (
          <p className="estimate-design-uploads__request-check estimate-design-uploads__request-check--error" role="alert">Open Client requests could not be checked. Retry from the plan request panel before uploading.</p>
        ) : null}
        {!layoutRequired && !readOnly && !requestStatePending && !requestStateFailed && (!hasOpenPlanRequest || newPageUploadOpen) ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (file && !upload.isPending) {
                setUploadProgress(0);
                upload.mutate(file);
              }
            }}
          >
            <input
              className="estimate-design-uploads__file-input"
              id={fileInputId}
              aria-label={hasOpenPlanRequest ? "New design page file" : "Design plan file"}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp,image/tiff,image/heic,image/heif,.heif"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
            <label
              className="button secondary-button estimate-design-uploads__file-picker"
              htmlFor={fileInputId}
            >
              {hasOpenPlanRequest ? "Select new-page file" : designerExperience ? "Select design file" : "Choose file"}
            </label>
            {file ? (
              <p className="estimate-design-uploads__file-summary">
                <span>{file.name}</span>
                <small>{formatBytes(file.size)}</small>
              </p>
            ) : null}
            <Button
              type="submit"
              className="button button--primary"
              busy={upload.isPending}
              busyLabel="Uploading…"
              disabled={!file}
            >
              {uploadButtonLabel}
            </Button>
            {hasOpenPlanRequest ? (
              <Button
                variant="quiet"
                disabled={upload.isPending}
                onClick={() => {
                  setFile(undefined);
                  setNewPageUploadOpen(false);
                  upload.reset();
                }}
              >
                Cancel new page
              </Button>
            ) : null}
            {uploadProgress !== undefined ? (
              <div className="estimate-design-uploads__progress">
                <ProgressBar value={uploadProgress} label={uploadProgressLabel} />
              </div>
            ) : null}
          </form>
        ) : null}
      </header>
      {designerExperience && readOnly && allowDeletion ? <p role="status" className="designer-plan-workspace__notice">
        You can delete your unapproved uploads to withdraw the review and update the design.
      </p> : null}
      {layoutRequired ? <RequiredLayoutUploads
        designerPresentation={designerExperience}
        estimateId={estimateId} requirements={requirements} loading={workspace.isPending}
        refreshing={workspace.isFetching} failed={workspace.isError} readOnly={readOnly}
        showUploadControls={!requestStatePending && !requestStateFailed && (!hasOpenPlanRequest || newPageUploadOpen)}
        onChanged={async () => { await refreshSubmissionReadiness(); onUploaded?.(); }}
        onRefresh={() => refreshSubmissionReadiness()}
      /> : null}
      {layoutRequired && hasOpenPlanRequest && newPageUploadOpen ? <Button variant="quiet" onClick={() => setNewPageUploadOpen(false)}>Cancel new page</Button> : null}
      {upload.isError ? <p role="alert" className="estimate-design-uploads__error">The plan could not be uploaded. Try the selected file again.</p> : null}
      {retry.isError ? <p role="alert" className="estimate-design-uploads__error">The extraction could not be retried. Try again shortly.</p> : null}
      {remove.isError ? <p role="alert" className="estimate-design-uploads__error">The drawing could not be removed. Refresh and try again.</p> : null}
      {formError ? <p role="alert" className="estimate-design-uploads__error">{formError}</p> : null}
      {actionNotice ? <p role="status" className="estimate-notice">{actionNotice}</p> : null}
      {workspace.isPending ? <p role="status">Loading design plans…</p> : null}
      {designerExperience && !readOnly && workspace.isFetching && !workspace.isPending ? <p role="status">Refreshing design plans…</p> : null}
      {workspace.isError ? <p role="alert">{workspace.data ? "We couldn't refresh design plans. The displayed drawings may be out of date." : "We couldn't load design plans."} <button type="button" className="secondary-button" disabled={workspace.isFetching} onClick={() => void refreshSubmissionReadiness()}>Try again</button></p> : null}
      {workspace.data ? (
        <>
          {returnedDrawingsPending ? (
            <section className="estimate-design-uploads__readiness" aria-labelledby={readinessTitleId}>
              <header>
                <h3 id={readinessTitleId}>Resolve returned drawings before submitting</h3>
                <Button variant="secondary" size="compact" busy={workspace.isFetching} busyLabel="Refreshing…" onClick={() => void refreshSubmissionReadiness()}>
                  Refresh design plans
                </Button>
              </header>
              <p id={readinessDescriptionId}>
                Upload the revised file for each requested item. It replaces that item in its original position in the full plan PDF.
              </p>
              <ul aria-label="Returned drawings awaiting replacement">
                {returnedDrawings.map((drawing) => {
                  const sourceUpload = workspace.data?.uploads.find((item) => item.id === drawing.uploadId);
                  return (
                    <li key={drawing.id}>
                      <div>
                        <strong>{drawing.displayTitle}</strong>
                        {sourceUpload ? <small>{sourceUpload.originalFilename}</small> : null}
                        <small>Revision {latest.get(drawing.id)?.revisionNumber}</small>
                        {latest.get(drawing.id)?.changeSummary ? <p>{latest.get(drawing.id)?.changeSummary}</p> : null}
                      </div>
                      <Button size="compact" aria-label={`Upload revised item: ${drawing.displayTitle}`} onClick={() => open({ drawing, revision: latest.get(drawing.id)! }, "replace")}>
                        Upload revised item
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {designerExperience && activeDrawings.length > 0 ? <PlanDocuments state={planDocuments} /> : null}
          {workspace.data.uploads.length ? (
            <ul className="estimate-design-uploads__status-list" aria-label="Design upload status">
              {workspace.data.uploads.map((item) => (
                <li key={item.id} tabIndex={-1}>
                  <span>{item.originalFilename}</span>
                  <strong>{statusLabel(item.extractionStatus)}</strong>
                  <span className="design-layout-label">{designLayoutLabel(item.layoutType)}</span>
                  {!readOnly && item.canClassifyLayoutType && requirements?.status === "selected" ? <Button
                    variant="secondary" size="compact" disabled={workspace.isFetching || workspace.isError}
                    aria-label={`Set layout type for ${item.originalFilename}`} onClick={event => {
                      classificationFallbackFocus.current = event.currentTarget.closest("li");
                      setUploadToClassify(item);
                    }}
                  >Set layout type</Button> : null}
                  {!item.layoutType && item.classificationBlockedReason ? <small>{item.classificationBlockedReason}</small> : null}
                  {designerExperience && allowDeletion && item.canDelete ? (
                    <Button
                      variant="destructive-outline"
                      size="compact"
                      className="estimate-design-uploads__delete"
                      aria-label={`Delete upload ${item.originalFilename}`}
                      disabled={deleteUpload.isPending}
                      onClick={() => {
                        deleteUpload.reset();
                        setUploadToDelete(item);
                      }}
                    >
                      Delete upload
                    </Button>
                  ) : null}
                  {item.failureMessage ? <small>{item.failureMessage}</small> : null}
                  {!readOnly && item.extractionStatus === "processing_failed" && item.canRetry ? (
                    <button
                      type="button"
                      className="secondary-button estimate-design-uploads__retry"
                      disabled={retry.isPending}
                      onClick={() => retry.mutate(item.id)}
                    >
                      {retry.isPending ? "Retrying extraction…" : "Retry extraction"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="estimate-design-uploads__empty">
              Upload a PDF or plan image to extract drawings for this project.
            </p>
          )}
          {!readOnly && workspace.data.pages.length ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => setManualOpen(true)}
            >
              Add missing drawing
            </button>
          ) : null}
          {activeDrawings.length ? (
            <section
              className="estimate-design-uploads__results"
              aria-labelledby={extractedImagesTitleId}
            >
              <header className="estimate-design-uploads__results-heading">
                <div>
                  <p className="eyebrow">Extraction result</p>
                  <h3 id={extractedImagesTitleId}>Extracted images</h3>
                </div>
                <span>
                  {activeDrawings.length} image{activeDrawings.length === 1 ? "" : "s"}
                </span>
              </header>
              {placementDrawings.length ? (
                <section className="estimate-design-uploads__placement" aria-label="Needs placement">
                  <header>
                    <h3>Needs placement</h3>
                    <p>These extracted drawings need a complete estimate item assignment.</p>
                  </header>
                  {placementDrawings.map((drawing) => row(
                    drawing,
                    drawing.roomId
                      ? rooms.find((room) => room.id === drawing.roomId)?.label ?? "Unknown room"
                      : "Unassigned room",
                    drawing.scopeSectionId
                      ? scopes.find((scope) => scope.id === drawing.scopeSectionId)?.label ?? "Unknown scope"
                      : "Unassigned scope"
                  ))}
                </section>
              ) : null}
              {miscDrawings.length ? (
                <section className="estimate-design-uploads__misc" aria-label="Miscellaneous drawings">
                  <header>
                    <h3>Miscellaneous</h3>
                    <p>No exact estimate item is assigned. You can still submit this drawing.</p>
                  </header>
                  {miscDrawings.map((drawing) => row(drawing, "Miscellaneous", "Unassigned item"))}
                </section>
              ) : null}
              {rooms
                .flatMap((room) => scopes.map((scope) => ({
                  room,
                  scope,
                  drawings: grouped.get(`${room.id}\u0000${scope.id}`) ?? []
                })))
                .filter((group) => group.drawings.length)
                .map((group) => (
                  <section
                    className="estimate-design-uploads__group"
                    aria-label={`${group.room.label}, ${group.scope.label} drawings`}
                    key={`${group.room.id}:${group.scope.id}`}
                  >
                    <h3>{group.room.label} <span>→</span> {group.scope.label}</h3>
                    {group.drawings.map((drawing) => row(
                      drawing,
                      group.room.label,
                      group.scope.label
                    ))}
                  </section>
                ))}
            </section>
          ) : null}
          {activeDrawings.length ? (
            <footer className="estimate-design-uploads__footer">
              <span id={submitStatusId}>
                {readOnly
                  ? "The submitted design and extracted images are read-only."
                  : returnedDrawingsPending
                    ? `${returnedDrawings.length} returned drawing${returnedDrawings.length === 1 ? "" : "s"} must be resolved before submission.`
                  : designerExperience && workspace.isError
                    ? "Refresh design plans before submitting."
                  : submissionBlocker
                    ? submissionBlocker
                  : extractionPending
                    ? "Wait for every uploaded plan to finish extracting before submission."
                    : designerExperience && !planDocuments.ready
                      ? planDocuments.blocker
                    : unverifiedDrawings.length
                      ? `${unverifiedDrawings.length} drawing${unverifiedDrawings.length === 1 ? "" : "s"} can be submitted now. Verification is optional for this milestone.`
                      : miscDrawings.length
                        ? `${miscDrawings.length} verified Miscellaneous drawing${miscDrawings.length === 1 ? "" : "s"} can be submitted without assignment.`
                        : renderSubmission ? "Submitting completes the Designer’s render task and sends the renders for Client review." : designerExperience ? "Send the drawings for Client review." : "All drawings are verified and assigned."}
              </span>
              {!readOnly ? (
                <button
                  type="button"
                  className="button button--primary"
                  disabled={extractionPending || submit.isPending || returnedDrawingsPending || Boolean(submissionBlocker) || ((designerExperience || layoutRequired) && (workspace.isFetching || workspace.isError || (designerExperience && !planDocuments.ready)))}
                  aria-describedby={[submitStatusId, returnedDrawingsPending ? readinessDescriptionId : null].filter(Boolean).join(" ")}
                  onClick={() => submit.mutate()}
                >
                  {submit.isPending ? "Submitting…" : renderSubmission ? "Submit renders for Client review" : "Submit drawings to client"}
                </button>
              ) : null}
            </footer>
          ) : null}
          {!readOnly && submit.isError ? (
            <p role="alert" className="estimate-design-uploads__error">
              {submit.error instanceof ApiError ? submit.error.message : "The drawings could not be submitted. Try again."}
              {designerExperience && !returnedDrawingsPending ? <> <Button variant="secondary" size="compact" busy={workspace.isFetching} busyLabel="Refreshing…" onClick={() => void refreshSubmissionReadiness()}>Refresh design plans</Button></> : null}
            </p>
          ) : null}
        </>
      ) : null}
      {uploadToDelete ? (
        <Dialog
          tone="danger"
          title="Delete design upload?"
          eyebrow="Uploaded design"
          description="This removes the uploaded file and its extracted drawings from the workspace."
          role="alertdialog"
          busy={deleteUpload.isPending}
          onClose={closeDeleteDialog}
        >
          <div className="estimate-design-uploads__delete-confirmation ui-dialog__form">
            <div className="ui-dialog__body">
              <p className="estimate-design-uploads__delete-filename">{uploadToDelete.originalFilename}</p>
              <p>
                If this design is awaiting Client approval, its pending review will be withdrawn.
                You can then upload and submit an updated design.
              </p>
              {deleteUpload.isError ? (
                <p role="alert" className="estimate-design-uploads__error">
                  {deleteUpload.error instanceof ApiError
                    ? deleteUpload.error.message
                    : "The design upload could not be deleted. Try again."}
                </p>
              ) : null}
              {(!allowDeletion || !currentUploadToDelete?.canDelete) && !deleteUpload.isPending ? (
                <p role="status">
                  {!allowDeletion ? "Refresh the project workflow before changing this upload." : currentUploadToDelete?.deleteBlockedReason ?? "This upload is no longer available to delete."}
                </p>
              ) : null}
            </div>
            <div className="estimate-design-uploads__delete-actions ui-dialog__actions">
              <Button variant="destructive-outline" disabled={deleteUpload.isPending} onClick={closeDeleteDialog}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                busy={deleteUpload.isPending}
                busyLabel="Deleting…"
                disabled={!allowDeletion || !currentUploadToDelete?.canDelete}
                onClick={() => {
                  if (allowDeletion && currentUploadToDelete?.canDelete && !deleteUpload.isPending) {
                    deleteUpload.mutate(uploadToDelete.id);
                  }
                }}
              >
                Delete upload
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
      {uploadToClassify && !readOnly ? <ClassifyLayoutDialog
        key={uploadToClassify.id}
        upload={workspace.data?.uploads.find(item => item.id === uploadToClassify.id) ?? { ...uploadToClassify, canClassifyLayoutType: false }}
        requirements={requirements} disabled={workspace.isFetching || workspace.isError}
        onChanged={() => refreshSubmissionReadiness()} onClose={() => setUploadToClassify(undefined)}
        fallbackFocusRef={classificationFallbackFocus}
      /> : null}
      {selection && mode === "preview" ? <PreviewDialog selection={selection} onClose={closeDialog} /> : null}
      {!readOnly && selection && mode === "correct" ? <CorrectionDialog key={`${selection.drawing.id}:${selection.revision.id}`} selection={selection} defaultVerified={verifyOnOpen} page={workspace.data?.pages.find((page) => page.id === selection.revision.sourcePageId) ?? workspace.data?.pages.find((page) => page.id === selection.drawing.sourcePageId)} busy={correct.isPending} error={correct.isError ? "The correction was not saved." : ""} onSubmit={(input) => correct.mutate({ ...selection, input })} onClose={closeDialog} /> : null}
      {!readOnly && selection && mode === "assign" ? <EstimateItemAssignmentDialog key={`${selection.drawing.id}:${selection.revision.id}`} selection={selection} rooms={rooms} items={items} busy={assign.isPending} error={assign.isError ? "The estimate item was not assigned." : ""} onSubmit={(input) => assign.mutate({ ...selection, input })} onClose={closeDialog} /> : null}
      {selection && mode === "history" ? <HistoryDialog key={selection.drawing.id} revisions={(workspace.data?.revisions ?? []).filter((revision) => revision.drawingId === selection.drawing.id)} onClose={closeDialog} /> : null}
      {!readOnly && selection && mode === "replace" ? <ReplacementDialog key={selection.drawing.id} title={selection.drawing.displayTitle} file={replacement} busy={replace.isPending} error={replace.isError ? replace.error instanceof ApiError ? replace.error.message : "The replacement was not uploaded." : ""} onChange={setReplacement} onSubmit={() => replacement && replace.mutate({ ...selection, file: replacement, estimateId })} onClose={closeDialog} /> : null}
      {!readOnly && manualOpen && workspace.data?.pages.length ? <ManualDrawingDialog
        pages={workspace.data.pages}
        rooms={rooms}
        items={items}
        busy={createManual.isPending}
        error={createManual.isError ? "The missing drawing could not be added." : ""}
        onSubmit={(pageId, input) => createManual.mutate({ pageId, input })}
        onClose={() => setManualOpen(false)}
      /> : null}
    </section>
  );
}

function PreviewDialog({ selection, onClose }: { selection: DrawingSelection; onClose: () => void }) {
  const annotations = selection.revision.annotations ?? {
    schemaVersion: 1 as const,
    imageWidth: selection.revision.crop.width,
    imageHeight: selection.revision.crop.height,
    elements: []
  };
  return <EstimateDrawingPreviewDialog
    title={selection.drawing.displayTitle}
    imageUrl={estimateDesignRevisionImageUrl(selection.revision.id)}
    imageWidth={annotations.imageWidth}
    imageHeight={annotations.imageHeight}
    annotations={annotations}
    canAnnotate={false}
    onClose={onClose}
  />;
}

function CorrectionDialog({ selection, defaultVerified, page, busy, error, onSubmit, onClose }: { selection: DrawingSelection; defaultVerified: boolean; page?: { width: number; height: number }; busy: boolean; error: string; onSubmit: (input: DrawingChange) => void; onClose: () => void }) {
  const formId = useId();
  const [title, setTitle] = useState(selection.drawing.displayTitle);
  const [verified, setVerified] = useState(selection.drawing.verified || defaultVerified);
  const [crop, setCrop] = useState(selection.revision.crop);
  const [validation, setValidation] = useState("");
  const dirty = title !== selection.drawing.displayTitle || verified !== (selection.drawing.verified || defaultVerified) || (["x", "y", "width", "height"] as const).some((key) => crop[key] !== selection.revision.crop[key]);
  return <ContextPanel
    title={`${defaultVerified ? "Verify" : "Correct"} ${selection.drawing.displayTitle}`}
    eyebrow="Drawing correction" onClose={onClose} busy={busy} dirty={dirty}
    footer={({ requestClose }) => <><Button variant="destructive-outline" disabled={busy} onClick={requestClose}>Cancel</Button><Button type="submit" form={formId} disabled={busy}>{busy ? "Saving…" : defaultVerified ? "Verify drawing" : "Save drawing"}</Button></>}
  >
    <form id={formId} className="estimate-drawing-correction" onSubmit={(event) => {
      event.preventDefault();
      if (!title.trim()) { setValidation("Provide a drawing title."); return; }
      if (!page || !cropIsWithinPage(crop, page)) { setValidation("Crop boundaries must remain inside the source page."); return; }
      onSubmit({ displayTitle: title, crop, verified });
    }}>
      <label>Drawing title<Input disabled={busy} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <fieldset><legend>Crop boundaries</legend><div className="estimate-drawing-correction__crop">{(["x", "y", "width", "height"] as const).map((key) => <label key={key}>{key}<Input aria-label={`Crop ${key}`} type="number" disabled={busy} min={key === "width" || key === "height" ? 1 : 0} value={crop[key]} onChange={(event) => setCrop((current) => ({ ...current, [key]: Number(event.target.value) || 0 }))} /></label>)}</div></fieldset>
      <label className="estimate-drawing-correction__verify"><Checkbox disabled={busy} checked={verified} onChange={(event) => setVerified(event.target.checked)} /> Mark drawing verified</label>
      {validation || error ? <p role="alert">{validation || error}</p> : null}
    </form>
  </ContextPanel>;
}

function EstimateItemAssignmentDialog({ selection, rooms, items, busy, error, onSubmit, onClose }: { selection: DrawingSelection; rooms: EstimateDesignPlacementOption[]; items: EstimateDesignItemOption[]; busy: boolean; error: string; onSubmit: (input: { roomId: string; catalogueId: string }) => void; onClose: () => void }) {
  const formId = useId();
  const [roomId, setRoomId] = useState(selection.drawing.roomId ?? "");
  const [catalogueId, setCatalogueId] = useState(selection.drawing.catalogueId ?? "");
  const dirty = roomId !== (selection.drawing.roomId ?? "") || catalogueId !== (selection.drawing.catalogueId ?? "");
  const roomItems = items.filter((item) => item.roomId === roomId);
  const selected = roomItems.find((item) => item.catalogueId === catalogueId);
  return <ContextPanel title={`Assign ${selection.drawing.displayTitle}`} eyebrow="Exact estimate item" onClose={onClose} busy={busy} dirty={dirty}
    footer={({ requestClose }) => <><Button variant="destructive-outline" disabled={busy} onClick={requestClose}>Cancel</Button><Button type="submit" form={formId} disabled={!selected || busy}>{busy ? "Assigning…" : "Assign item"}</Button></>}
  >
    <form id={formId} className="estimate-drawing-assignment" onSubmit={(event) => { event.preventDefault(); if (roomId && selected) onSubmit({ roomId, catalogueId }); }}>
      <label>Room<Select disabled={busy} value={roomId} onChange={(event) => { setRoomId(event.target.value); setCatalogueId(""); }}><option value="">Choose room</option>{rooms.map((room) => <option value={room.id} key={room.id}>{room.label}</option>)}</Select></label>
      <label>Exact estimate item<Select value={catalogueId} disabled={!roomId || busy} onChange={(event) => setCatalogueId(event.target.value)}><option value="">Choose included item</option>{roomItems.map((item) => <option value={item.catalogueId} key={`${item.roomId}:${item.catalogueId}`}>{item.label} · {item.scopeLabel}</option>)}</Select></label>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  </ContextPanel>;
}

function HistoryDialog({ revisions, onClose }: { revisions: EstimateDesignRevision[]; onClose: () => void }) {
  return <ContextPanel title="Drawing history" eyebrow="Immutable revisions" onClose={onClose}>
    {revisions.length ? <ol className="estimate-drawing-history">{revisions.slice().reverse().map((revision) => <li key={revision.id}><strong>Revision {revision.revisionNumber} · {revision.reviewStatus.replaceAll("_", " ")}</strong>{revision.changeSummary ? <span>{revision.changeSummary}</span> : null}</li>)}</ol> : <p>No drawing revisions available.</p>}
  </ContextPanel>;
}

function ReplacementDialog({ title, file, busy, error, onChange, onSubmit, onClose }: { title: string; file?: File; busy: boolean; error: string; onChange: (file: File | undefined) => void; onSubmit: () => void; onClose: () => void }) {
  const formId = useId();
  return <ContextPanel title="Upload replacement" eyebrow="Client-requested change" onClose={onClose} busy={busy} dirty={Boolean(file)}
    footer={({ requestClose }) => <><Button variant="destructive-outline" disabled={busy} onClick={requestClose}>Cancel</Button><Button type="submit" form={formId} disabled={!file || busy}>{busy ? "Uploading…" : "Upload replacement"}</Button></>}
  >
    <form id={formId} className="estimate-drawing-replacement" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      <p><strong>{title}</strong></p>
      <p>The revised item keeps its original position in the full plan PDF. Use a file containing this drawing.</p>
      <label>Replacement drawing file<FileInput aria-label="Replacement drawing file" disabled={busy} accept="application/pdf,image/png,image/jpeg,image/webp,image/tiff,image/heic,image/heif,.heif" onChange={(event) => onChange(event.target.files?.[0])} /></label>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  </ContextPanel>;
}

function ManualDrawingDialog({
  pages,
  rooms,
  items,
  busy,
  error,
  onSubmit,
  onClose
}: {
  pages: EstimateDesignSourcePage[];
  rooms: EstimateDesignPlacementOption[];
  items: EstimateDesignItemOption[];
  busy: boolean;
  error: string;
  onSubmit: (
    pageId: string,
    input: Parameters<typeof createManualEstimateDrawing>[1]
  ) => void;
  onClose: () => void;
}) {
  const firstPage = pages[0]!;
  const [pageId, setPageId] = useState(firstPage.id);
  const [displayTitle, setDisplayTitle] = useState("");
  const [roomId, setRoomId] = useState("");
  const [catalogueId, setCatalogueId] = useState("");
  const [crop, setCrop] = useState<CropRect>({
    x: 0,
    y: 0,
    width: firstPage.width,
    height: firstPage.height
  });
  const page = pages.find((candidate) => candidate.id === pageId) ?? firstPage;
  const roomItems = items.filter((item) => item.roomId === roomId);
  const cropPage = {
    ...page,
    imageUrl: estimateDesignSourcePageImageUrl(page.id)
  };
  const valid =
    displayTitle.trim().length > 0 &&
    Boolean(roomId) &&
    Boolean(roomItems.find((item) => item.catalogueId === catalogueId)) &&
    cropIsValid(crop, cropPage);

  return (
    <Dialog
      title="Add missing drawing"
      eyebrow="Manual source-page crop"
      onClose={onClose}
      busy={busy}
    >
      <form
        className="estimate-drawing-correction ui-dialog__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onSubmit(page.id, {
            displayTitle,
            roomId,
            catalogueId,
            crop
          });
        }}
      >
        <div className="ui-dialog__body">
          <label>
            Source page
            <select
              value={page.id}
              onChange={(event) => {
                const next = pages.find(
                  (candidate) => candidate.id === event.target.value
                );
                if (!next) return;
                setPageId(next.id);
                setCrop({
                  x: 0,
                  y: 0,
                  width: next.width,
                  height: next.height
                });
              }}
            >
              {pages.map((candidate) => (
                <option value={candidate.id} key={candidate.id}>
                  Page {candidate.pageNumber}
                </option>
              ))}
            </select>
          </label>
          <label>
            Drawing title
            <input
              value={displayTitle}
              onChange={(event) => setDisplayTitle(event.target.value)}
            />
          </label>
          <label>
            Room
            <select
              value={roomId}
              onChange={(event) => { setRoomId(event.target.value); setCatalogueId(""); }}
            >
              <option value="">Choose room</option>
              {rooms.map((room) => (
                <option value={room.id} key={room.id}>{room.label}</option>
              ))}
            </select>
          </label>
          <label>
            Exact estimate item
            <select
              value={catalogueId}
              disabled={!roomId}
              onChange={(event) => setCatalogueId(event.target.value)}
            >
              <option value="">Choose included item</option>
              {roomItems.map((item) => (
                <option value={item.catalogueId} key={`${item.roomId}:${item.catalogueId}`}>{item.label} · {item.scopeLabel}</option>
              ))}
            </select>
          </label>
          <CropEditor
            label={displayTitle.trim() || "Missing drawing"}
            crop={crop}
            page={cropPage}
            onChange={setCrop}
          />
          {error ? <p role="alert">{error}</p> : null}
        </div>
        <div className="estimate-drawing-correction__actions ui-dialog__actions">
          <button type="button" className="secondary-button ui-button ui-button--destructive-outline" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="button button--primary"
            disabled={!valid || busy}
          >
            {busy ? "Adding…" : "Add drawing"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
