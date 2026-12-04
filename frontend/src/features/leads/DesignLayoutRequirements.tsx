import { useId, useRef, useState, type RefObject } from "react";
import { useMutation } from "@tanstack/react-query";

import {
  DESIGN_LAYOUT_LABELS,
  isDesignLayoutType,
  type ClassifyDesignLayoutCommand,
  type DesignLayoutCoverage,
  type DesignLayoutRequirements,
  type DesignLayoutType
} from "../../../../shared/projects/designLayoutRequirements";
import { ApiError } from "../../api/client";
import type { EstimateDesignUpload } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Select } from "../../components/ui/Field";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { classifyEstimateDesignUpload, uploadEstimateDesign } from "./estimateDesignApi";
import "./designLayoutRequirements.css";

export const designLayoutLabel = (type: unknown) => isDesignLayoutType(type) ? DESIGN_LAYOUT_LABELS[type] : "Layout type not set";

export function layoutSubmissionBlocker(requirements: DesignLayoutRequirements | null): string | null {
  if (!requirements || requirements.status === "unavailable") return "Layout requirements are unavailable. Refresh design plans before continuing.";
  if (requirements.status === "waiting_for_choice") return "Waiting for the Client to choose an execution path";
  if (requirements.status === "not_applicable" || requirements.coverageComplete) return null;
  if (requirements.blockingReasons.length) return requirements.blockingReasons.join(" ");
  if (requirements.unclassifiedUploadIds.length) return "Set the layout type for existing draft files before submitting.";
  return requirements.missingTypes.map(type => `${DESIGN_LAYOUT_LABELS[type]} missing`).join(". ") || "Layout review is incomplete.";
}

function coverageLabel(coverage: DesignLayoutCoverage) {
  const label = DESIGN_LAYOUT_LABELS[coverage.layoutType];
  if (coverage.state === "missing") return `${label} missing`;
  if (coverage.state === "processing") return `${label} processing`;
  if (coverage.state === "review_pending") return `${label} uploaded; drawing review pending`;
  return `${label} present; drawing and PDF checks still apply`;
}

const layoutUploadTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/tiff", "image/heic", "image/heif"];
const layoutUploadAccept = [...layoutUploadTypes, ".heif"].join(",");

const layoutIcons: Record<string, string> = {
  layers: "m3 7 9-5 9 5-9 5-9-5zm0 5 9 5 9-5M3 17l9 5 9-5",
  layout_2d: "M4 4h16v16H4zm0 8h9m0-8v8m0 3v5",
  layout_3d: "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9",
  selections: "M4 4h16v16H4zm4 8 3 3 5-6",
  renders: "M4 4h16v16H4zm0 12 5-5 5 5 2-2 4 4M15 8h1",
  upload: "M12 16V5m-4 4 4-4 4 4M5 15v4h14v-4"
};

function LayoutIcon({ name }: { name: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={layoutIcons[name] ?? layoutIcons.layers} />
  </svg>;
}

export function RequiredLayoutUploads({
  estimateId, requirements, loading, refreshing, failed, readOnly, showUploadControls, onChanged, onRefresh, designerPresentation = false
}: {
  estimateId: string;
  requirements: DesignLayoutRequirements | null;
  loading: boolean;
  refreshing: boolean;
  failed: boolean;
  readOnly: boolean;
  showUploadControls: boolean;
  designerPresentation?: boolean;
  onChanged: () => Promise<unknown>;
  onRefresh: () => Promise<unknown>;
}) {
  const titleId = useId();
  const selected = requirements?.status === "selected";
  const blocker = layoutSubmissionBlocker(requirements);
  const includesRenders = requirements?.allowedTypes.includes("renders");
  const additionalReasons = requirements?.blockingReasons.filter(reason =>
    !requirements.missingTypes.some(type => {
      const normalized = reason.replace(/[.!]$/, "");
      return normalized === `${DESIGN_LAYOUT_LABELS[type]} missing` || normalized === `${DESIGN_LAYOUT_LABELS[type]} is required before Client review`;
    })
  ) ?? [];
  return <section className={`design-layout-requirements${designerPresentation ? " design-layout-requirements--designer" : ""}`} aria-labelledby={titleId}>
    <header>
      <h3 id={titleId}>{designerPresentation ? <LayoutIcon name="layers" /> : null}{includesRenders ? "Layouts and renders" : "Required layouts"}</h3>
      <Button variant="secondary" size="compact" disabled={loading || refreshing} onClick={() => void onRefresh()}>Refresh layout requirements</Button>
    </header>
    {loading ? <p role="status">Loading layout requirements…</p> : failed ? <p role="alert">Layout requirements could not be refreshed. Refresh before uploading or submitting.</p> : null}
    {!loading && selected ? <>
      {designerPresentation ? <>
        <div className="design-layout-requirements__sequence">
          <strong className="design-layout-requirements__option">{requirements.choice!.optionLabel}</strong>
          <ol aria-label="Execution sequence">
            {requirements.choice!.phases.filter(phase => phase.id !== "production").map((phase, index) => {
              const missing = isDesignLayoutType(phase.id) && requirements.missingTypes.includes(phase.id);
              return <li key={phase.id}>
                {index > 0 ? <span aria-hidden="true" className="design-layout-requirements__arrow">→</span> : null}
                <span className={`design-layout-requirements__phase${missing ? " design-layout-requirements__phase--missing" : ""}`}>
                  <LayoutIcon name={phase.id} />{phase.label}
                  {missing ? <span aria-label="Missing layout" role="img">!</span> : null}
                </span>
              </li>;
            })}
          </ol>
        </div>
        {requirements.missingTypes.length ? <div className="design-layout-requirements__missing">
          <strong>{includesRenders ? "Missing files" : "Missing layouts"}</strong>
          <ul aria-label="Missing layouts">{requirements.missingTypes.map(type =>
            <li key={type}>{DESIGN_LAYOUT_LABELS[type]} missing</li>
          )}</ul>
        </div> : null}
        {requirements.coverage.some(coverage => coverage.state !== "missing") ? <ul className="design-layout-requirements__status" aria-label="Required layout status">
          {requirements.coverage.filter(coverage => coverage.state !== "missing").map(coverage =>
            <li key={coverage.layoutType}>{coverageLabel(coverage)}</li>
          )}
        </ul> : null}
      </> : <>
        <p>{requirements.choice!.optionLabel}: {requirements.choice!.phases.map(phase => phase.label).join(" → ")}</p>
        <ul aria-label="Required layout status">
          {requirements.coverage.map(coverage => <li key={coverage.layoutType}>{coverageLabel(coverage)}</li>)}
        </ul>
      </>}
      {requirements.unclassifiedUploadIds.length ? <p>Existing draft files need a layout type. Label each file once in the upload list below.</p> : null}
      {additionalReasons.map(reason => <p key={reason}>{reason}</p>)}
      {refreshing ? <p role="status">Checking the latest layout requirements…</p> : null}
      {!readOnly && showUploadControls ? <div className="design-layout-requirements__uploads">
        {requirements.allowedTypes.map(layoutType => <LayoutFileUpload
          key={layoutType} estimateId={estimateId} layoutType={layoutType}
          disabled={failed || refreshing} onChanged={onChanged} designerPresentation={designerPresentation}
        />)}
      </div> : null}
    </> : !loading && blocker ? <p role="status">{blocker}</p> : null}
  </section>;
}

function LayoutFileUpload({ estimateId, layoutType, disabled, onChanged, designerPresentation }: {
  estimateId: string; layoutType: DesignLayoutType; disabled: boolean; designerPresentation: boolean; onChanged: () => Promise<unknown>;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [file, setFile] = useState<File>();
  const [selectionError, setSelectionError] = useState<string>();
  const [progress, setProgress] = useState<number>();
  const label = DESIGN_LAYOUT_LABELS[layoutType];
  const upload = useMutation({
    mutationFn: (selected: File) => uploadEstimateDesign(estimateId, selected, setProgress, layoutType),
    retry: false,
    onSuccess: async () => {
      setFile(undefined);
      if (input.current) input.current.value = "";
      await onChanged();
    },
    onError: async () => { await onChanged(); },
    onSettled: () => { inFlight.current = false; setProgress(undefined); }
  });
  const selectFiles = (files: FileList | null) => {
    if (disabled || inFlight.current || upload.isPending) return;
    upload.reset();
    const selected = files?.[0];
    const claimedType = selected?.type.toLowerCase();
    const unsupported = designerPresentation && claimedType &&
      !["application/octet-stream", "text/plain", ...layoutUploadTypes].includes(claimedType);
    const issue = (files?.length ?? 0) > 1 ? "Choose one file per layout." :
      unsupported ? "Choose a PDF, PNG, JPEG, WebP, TIFF or HEIC/HEIF file." : undefined;
    if (issue && input.current) input.current.value = "";
    setFile(issue ? undefined : selected);
    setSelectionError(issue);
  };
  const fileInput = <input ref={input} id={inputId} aria-label={`${label} file`} type="file"
    accept={layoutUploadAccept} disabled={disabled || upload.isPending}
    onChange={event => selectFiles(event.target.files)} />;
  return <form className="design-layout-upload" aria-label={`${label} upload`} onSubmit={event => {
    event.preventDefault();
    if (!file || disabled || inFlight.current) return;
    inFlight.current = true;
    setProgress(0);
    upload.mutate(file);
  }}>
    {designerPresentation ? <>
      <div className="design-layout-upload__heading">
        <LayoutIcon name={layoutType} />
        <div><h4>{label}</h4><p>{layoutType === "layout_2d" ? "Upload the 2D floor plan" : layoutType === "layout_3d" ? "Upload the 3D layout" : "Upload the final renders"}</p></div>
      </div>
      <label className="design-layout-upload__drop" data-disabled={disabled || upload.isPending}
        htmlFor={inputId}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = disabled || upload.isPending ? "none" : "copy"; }}
        onDrop={event => {
          event.preventDefault();
          if (disabled || upload.isPending || inFlight.current) return;
          if (input.current) input.current.value = "";
          selectFiles(event.dataTransfer.files);
        }}>
        {fileInput}
        <LayoutIcon name="upload" />
        <span>Drag and drop a file or <strong>Browse</strong></span>
        <small>PDF, PNG, JPEG, WebP, TIFF or HEIC/HEIF</small>
      </label>
    </> : <><label htmlFor={inputId}>{label}</label>{fileInput}</>}
    {selectionError ? <p role="alert">{selectionError}</p> : null}
    {file ? <p className="design-layout-upload__file"><span>{file.name}</span><small>{file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`}</small></p> : null}
    <Button type="submit" disabled={disabled || !file} busy={upload.isPending} busyLabel="Uploading…">Upload {label}</Button>
    {progress !== undefined ? <ProgressBar value={progress} label={`Uploading ${label}`} /> : null}
    {upload.isError ? <p role="alert">{upload.error instanceof ApiError ? `The plan could not be uploaded. ${upload.error.message}` : "The upload result could not be confirmed. Review the refreshed upload list before trying the file again."}</p> : null}
  </form>;
}

export function ClassifyLayoutDialog({ upload, requirements, disabled, onChanged, onClose, fallbackFocusRef }: {
  upload: EstimateDesignUpload;
  requirements: DesignLayoutRequirements | null;
  disabled: boolean;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const selectId = useId();
  const [layoutType, setLayoutType] = useState<DesignLayoutType | "">("");
  const [command, setCommand] = useState<ClassifyDesignLayoutCommand>();
  const saving = useRef(false);
  const classify = useMutation({
    mutationFn: (next: ClassifyDesignLayoutCommand) => classifyEstimateDesignUpload(upload.id, next),
    retry: false,
    onSuccess: async () => { await onChanged(); onClose(); },
    onError: async () => { await onChanged(); },
    onSettled: () => { saving.current = false; }
  });
  const available = !disabled && upload.canClassifyLayoutType === true && !upload.layoutType && requirements?.status === "selected";
  const stale = command && command.expectedDesignPlanVersion !== requirements?.designPlanVersion;
  const savedType = isDesignLayoutType(upload.layoutType) ? upload.layoutType : null;
  const allowed = requirements?.status === "selected" ? requirements.allowedTypes : [];
  return <Dialog title="Set layout type permanently?" description="This label cannot be changed after saving." busy={classify.isPending} onClose={onClose} fallbackFocusRef={fallbackFocusRef}>
    <div className="ui-dialog__form">
      <div className="ui-dialog__body">
        <p className="design-layout-upload__file">{upload.originalFilename}</p>
        <label htmlFor={selectId}>Layout type</label>
        <Select id={selectId} value={layoutType} disabled={!available || classify.isPending || Boolean(command)} onChange={event => {
          if (isDesignLayoutType(event.target.value)) setLayoutType(event.target.value);
        }}>
          <option value="" disabled>Choose a layout type</option>
          {allowed.map(type => <option key={type} value={type}>{DESIGN_LAYOUT_LABELS[type]}</option>)}
        </Select>
        <p>Confirm what this file contains. A file can count as only one layout type. Saving the label reuses the existing file.</p>
        {savedType ? <p role="status">Saved layout type: {DESIGN_LAYOUT_LABELS[savedType]}. This label is permanent.</p> : !available || stale ? <p role="status">{upload.classificationBlockedReason ?? "This draft can no longer be labeled with the current selection. Refresh its details before continuing."}</p> : null}
        {classify.isError && !savedType ? <p role="alert">{classify.error instanceof ApiError ? classify.error.message : "The save result could not be confirmed. Retry to check the same saved choice."}</p> : null}
      </div>
      <div className="ui-dialog__actions">
        <Button variant="secondary" disabled={classify.isPending} onClick={onClose}>{savedType ? "Close" : "Cancel"}</Button>
        {!savedType ? <Button disabled={!available || !layoutType || Boolean(stale) || !allowed.includes(layoutType as DesignLayoutType)} busy={classify.isPending} busyLabel="Saving…" onClick={() => {
          if (!available || !layoutType || stale || saving.current || !requirements) return;
          saving.current = true;
          const next = command ?? { layoutType, expectedDesignPlanVersion: requirements.designPlanVersion, idempotencyKey: crypto.randomUUID() };
          setCommand(next);
          classify.mutate(next);
        }}>{classify.isError ? "Retry saving layout type" : "Confirm layout type"}</Button> : null}
      </div>
    </div>
  </Dialog>;
}
