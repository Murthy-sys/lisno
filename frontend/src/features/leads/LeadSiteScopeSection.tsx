import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";

import type { LeadFloorPlanSummary } from "../../../../shared/projects/projectInitiation";
import { ApiError } from "../../api/client";
import type { Lead } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { downloadLeadFloorPlan, removeLeadFloorPlan, uploadLeadFloorPlan } from "./leadFloorPlanApi";
import { LeadSiteScopeDialog } from "./LeadSiteScopeDialog";
import {
  LEAD_FLOOR_PLAN_ACCEPT,
  NOT_CAPTURED,
  capturedText,
  floorPlanFileError,
  formatCalendarDate,
  formatCarpetArea,
  formatFileSize,
  leadBudgetLabel,
  leadTemperatureLabel,
  roomsInScopeLabel
} from "./leadSiteScopePresentation";
import { leadKeys } from "./leadsApi";

/**
 * Opens the stored floor plan through the authenticated endpoint, the same way other
 * protected files are opened: the blob is saved through a short-lived object URL that
 * the button revokes. Render it only for a reader who holds the floor plan read permission.
 */
export function LeadFloorPlanViewButton({ leadId, floorPlan }: { leadId: string; floorPlan: LeadFloorPlanSummary }) {
  return <DownloadButton
    className="secondary-button lead-floor-plan__view"
    label="View floor plan"
    loadingLabel="Opening floor plan…"
    errorMessage="The floor plan could not be opened. Try again."
    fallbackFilename={floorPlan.fileName}
    getFile={() => downloadLeadFloorPlan(leadId)}
  />;
}

interface PlanReviewAction {
  startEstimate: boolean;
  disabled: boolean;
  open: (plan: LeadFloorPlanSummary) => void;
}

type FloorPlanFailure = { action: "upload"; file: File; message: string } | { action: "remove"; message: string };

const failureMessage = (cause: unknown, fallback: string) =>
  cause instanceof ApiError && cause.status > 0 && cause.status < 500 && cause.message ? `${fallback} ${cause.message}` : fallback;

export function LeadFloorPlan({ leadId, floorPlan, canView, canManage, onUploaded, review }: {
  leadId: string;
  floorPlan: LeadFloorPlanSummary | null;
  canView: boolean;
  canManage: boolean;
  onUploaded?: (plan: LeadFloorPlanSummary, file: File) => void;
  review?: PlanReviewAction;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [failure, setFailure] = useState<FloorPlanFailure | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Covers the lead list, this lead's detail and Quick review.
  const refresh = () => queryClient.invalidateQueries({ queryKey: leadKeys.all });

  const upload = useMutation({
    mutationFn: (file: File) => uploadLeadFloorPlan(leadId, file),
    onSuccess: refresh,
    onError: (cause, file) => setFailure({ action: "upload", file, message: failureMessage(cause, "The floor plan was not saved.") })
  });
  const remove = useMutation({
    mutationFn: () => removeLeadFloorPlan(leadId),
    onSuccess: refresh,
    onError: (cause) => {
      setFailure({ action: "remove", message: failureMessage(cause, "The floor plan was not removed.") });
      // The file may already be gone (removed elsewhere); show what the server has now.
      void refresh();
    }
  });
  const busy = upload.isPending || remove.isPending;

  const startUpload = (file: File) => {
    setSelectionError(null);
    setFailure(null);
    // This callback runs after the lead refresh and only while this uploader is still mounted.
    upload.mutate(file, { onSuccess: plan => onUploaded?.(plan, file) });
  };
  const startRemove = () => { setConfirmRemove(false); setSelectionError(null); setFailure(null); remove.mutate(); };
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Lets the same file be chosen again after a rejection.
    event.target.value = "";
    if (!file || busy) return;
    const error = floorPlanFileError(file);
    if (error) { setFailure(null); setSelectionError(error); return; }
    startUpload(file);
  };

  return <div className="lead-floor-plan">
    {floorPlan
      ? <p className="lead-floor-plan__file"><span>{floorPlan.fileName}</span> <small>{formatFileSize(floorPlan.sizeBytes)}</small></p>
      : <p className="lead-floor-plan__file">{NOT_CAPTURED}</p>}
    {(floorPlan && canView) || canManage ? <div className="lead-floor-plan__actions">
      {floorPlan && canView ? <LeadFloorPlanViewButton leadId={leadId} floorPlan={floorPlan} /> : null}
      {floorPlan && canView && canManage && review && <Button type="button" size="compact" variant="secondary"
        disabled={busy || review.disabled} onClick={() => review.open(floorPlan)}>
        {review.startEstimate ? "Start estimate and review plan" : "Read measurements"}
      </Button>}
      {canManage ? <>
        <input ref={inputRef} className="sr-only" type="file" tabIndex={-1} aria-label="Floor plan file" aria-hidden="true"
          accept={LEAD_FLOOR_PLAN_ACCEPT} disabled={busy} onChange={choose} />
        <Button type="button" variant="secondary" size="compact" disabled={busy} busy={upload.isPending} busyLabel="Uploading…"
          aria-describedby="lead-floor-plan-hint" onClick={() => inputRef.current?.click()}>
          {floorPlan ? "Replace floor plan" : "Upload floor plan"}
        </Button>
        {floorPlan ? <Button type="button" variant="destructive-outline" size="compact" disabled={busy} busy={remove.isPending} busyLabel="Removing…"
          onClick={() => setConfirmRemove(true)}>Remove floor plan</Button> : null}
      </> : null}
    </div> : null}
    {canManage ? <p className="lead-floor-plan__hint" id="lead-floor-plan-hint">One PDF, JPG or PNG file.{floorPlan ? " Replacing removes the current file." : ""}</p> : null}
    {floorPlan && review?.startEstimate && !busy &&
      <p className="lead-floor-plan__hint">Start the estimate to review room sizes and suggested items from this plan.</p>}
    {upload.isPending ? <p role="status">Uploading floor plan…</p> : remove.isPending ? <p role="status">Removing floor plan…</p> : null}
    {selectionError ? <p className="lead-floor-plan__error" role="alert">{selectionError}</p> : null}
    {failure && !busy ? <div className="lead-floor-plan__error" role="alert">
      <p>{failure.message}</p>
      {failure.action === "upload"
        ? <Button type="button" variant="secondary" size="compact" onClick={() => startUpload(failure.file)}>Retry upload</Button>
        : floorPlan ? <Button type="button" variant="secondary" size="compact" onClick={startRemove}>Retry remove</Button> : null}
    </div> : null}
    {confirmRemove && floorPlan ? <Dialog title="Remove floor plan?" eyebrow="Floor plan" role="alertdialog" tone="danger"
      description={`${floorPlan.fileName} will be deleted from this lead. This cannot be undone.`} onClose={() => setConfirmRemove(false)}>
      <div className="modal__actions">
        <Button variant="secondary" onClick={() => setConfirmRemove(false)}>Keep floor plan</Button>
        <Button variant="destructive" onClick={startRemove}>Remove</Button>
      </div>
    </Dialog> : null}
  </div>;
}

/**
 * The lead page "Site and scope" section. The caller decides who may edit the values and
 * who may open or change the floor plan; the server enforces the same rules.
 */
export function LeadSiteScopeSection({ lead, canEdit, canViewFloorPlan, canManageFloorPlan, reviewPlan }: {
  lead: Lead;
  canEdit: boolean;
  canViewFloorPlan: boolean;
  canManageFloorPlan: boolean;
  reviewPlan?: PlanReviewAction;
}) {
  const [editing, setEditing] = useState(false);
  const [uploaded, setUploaded] = useState<LeadFloorPlanSummary>();
  // An upload invalidates the estimate and the lead. Wait for current access
  // and stage before navigating, even if Sales picked a file during a refresh.
  useEffect(() => {
    if (!uploaded || reviewPlan?.disabled) return;
    setUploaded(undefined);
    if (reviewPlan && !reviewPlan.startEstimate) reviewPlan.open(uploaded);
  }, [uploaded, reviewPlan]);
  const possession = formatCalendarDate(lead.possessionDate);
  const values: Array<[string, ReactNode]> = [
    ["Site address", capturedText(lead.siteAddress)],
    ["Builder / project", capturedText(lead.builder)],
    ["Carpet area", formatCarpetArea(lead.areaSqft)],
    ["Possession / key date", possession && lead.possessionDate ? <time dateTime={lead.possessionDate}>{possession}</time> : null],
    ["Rooms in scope", roomsInScopeLabel(lead.roomsInScope)],
    ["Decision makers", capturedText(lead.decisionMakers)],
    ["Referred by", capturedText(lead.referredByName)],
    ["Lead temperature", leadTemperatureLabel(lead.leadTemperature)],
    ["Budget", leadBudgetLabel(lead)]
  ];

  return <section className="lead-site-scope" aria-labelledby="lead-site-scope-title">
    <header className="lead-site-scope__header">
      <h2 id="lead-site-scope-title">Site and scope</h2>
      {canEdit ? <Button type="button" variant="secondary" aria-label="Edit site and scope" onClick={() => setEditing(true)}>Edit</Button> : null}
    </header>
    <dl className="lead-site-scope__values">
      {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? NOT_CAPTURED}</dd></div>)}
      <div>
        <dt>Floor plan</dt>
        <dd><LeadFloorPlan leadId={lead.id} floorPlan={lead.floorPlan ?? null} canView={canViewFloorPlan} canManage={canManageFloorPlan}
          review={reviewPlan} onUploaded={reviewPlan && !reviewPlan.startEstimate ? setUploaded : undefined} /></dd>
      </div>
    </dl>
    {editing && canEdit ? <LeadSiteScopeDialog lead={lead} onClose={() => setEditing(false)} /> : null}
  </section>;
}
