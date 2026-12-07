import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Drawer } from "../../components/ui/Drawer";
import { currentQuotationApprovalState } from "../estimates/quotationApproval";
import { designerDraftKey, discardDesignerDraft, getDesignerDraft, getLeadEstimate, type DesignerPrivateDraft } from "../leads/leadsApi";
import { EstimateRevisionStatus } from "../leads/EstimateRevisionApprovals";
import { LeadEstimateWorkspace, SavedDraftEstimateSummary } from "../leads/LeadEstimateWorkspace";
import "./designerEstimateChangeDrawer.css";

type ChangeMode = "add" | "edit";

type DrawerProps = {
  leadId: string;
  projectId: string;
  estimateId: string;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
};

export function DesignerEstimateChangeDrawer(props: DrawerProps) {
  const auth = useAuth();
  return <DesignerEstimateChangeDrawerForSession
    key={JSON.stringify([auth.status, auth.user?.id, auth.user?.role, auth.reviewSession?.id, props.projectId, props.estimateId])}
    {...props}
  />;
}

function DesignerEstimateChangeDrawerForSession({ leadId, projectId, estimateId, onClose, returnFocusRef, fallbackFocusRef }: DrawerProps) {
  const id = useId();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const actorId = auth.user?.id ?? "";
  const [mode, setMode] = useState<ChangeMode>("add");
  const [change, setChange] = useState<{
    mode: ChangeMode; reason: string; resume?: boolean; resumeLineId?: string; resumeVersion?: number; resumePrivate?: DesignerPrivateDraft;
  } | null>(null);
  const privateKey = (draftMode: ChangeMode) => designerDraftKey(actorId, auth.reviewSession?.id, leadId, projectId, estimateId, draftMode);
  const [addDraftQuery, editDraftQuery] = useQueries({
    queries: (["add", "edit"] as const).map(draftMode => ({
      queryKey: privateKey(draftMode),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const draft = await getDesignerDraft(leadId, draftMode, signal);
        if (draft && (draft.projectId !== projectId || draft.estimateId !== estimateId || draft.mode !== draftMode)) {
          throw new Error("The private draft does not match this estimate and change type.");
        }
        return draft;
      },
      enabled: auth.status === "authenticated" && auth.user?.role === "designer",
      gcTime: 0,
      retry: false,
      refetchOnMount: "always" as const,
      refetchOnWindowFocus: "always" as const
    }))
  });
  const privateDraftQuery = (change?.mode ?? mode) === "add" ? addDraftQuery : editDraftQuery;
  const privateDenied = [addDraftQuery.error, editDraftQuery.error].some(
    error => error instanceof ApiError && [401, 403, 404].includes(error.status)
  );
  const storedPrivate = privateDraftQuery.isSuccess ? privateDraftQuery.data ?? undefined : undefined;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const cancelDiscard = useRef<HTMLButtonElement>(null);
  const discardTrigger = useRef<HTMLButtonElement>(null);
  const discard = useMutation({
    mutationFn: (draft: { mode: ChangeMode; version: number }) => discardDesignerDraft(leadId, draft.mode, draft.version),
    onSuccess: (_, draft) => {
      queryClient.setQueryData(privateKey(draft.mode), null);
      setConfirmDiscard(false);
      (draft.mode === "add" ? firstRadio : editRadio).current?.focus();
    },
    onError: (_, draft) => void queryClient.invalidateQueries({ queryKey: privateKey(draft.mode), exact: true })
  });
  useEffect(() => {
    if (privateDenied) setChange(null);
  }, [privateDenied]);
  const [reviewVersion, setReviewVersion] = useState<number>();
  const [closing, setClosing] = useState(false);
  const exitGuard = useRef<(() => Promise<boolean>) | null>(null);
  const registerExitGuard = useCallback((guard: (() => Promise<boolean>) | null) => { exitGuard.current = guard; }, []);
  const closeInProgress = useRef(false);
  const firstRadio = useRef<HTMLInputElement>(null);
  const editRadio = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const returningFromReview = useRef(false);
  useLayoutEffect(() => {
    if (reviewVersion !== undefined) reviewHeading.current?.focus();
    else if (returningFromReview.current) {
      returningFromReview.current = false;
      (reviewButton.current ?? firstRadio.current)?.focus();
    }
  }, [reviewVersion]);
  const draftQuery = useQuery({
    queryKey: ["designer-estimate-resume", actorId, auth.reviewSession?.id, leadId, projectId, estimateId],
    queryFn: () => getLeadEstimate(leadId),
    gcTime: 0,
    enabled: !change,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false
  });
  const draft = draftQuery.data;
  const approvalState = currentQuotationApprovalState(draft);
  const canResume = privateDraftQuery.isSuccess && !storedPrivate && editDraftQuery.isSuccess && !editDraftQuery.isFetching &&
    !editDraftQuery.data && draftQuery.isSuccess && !draftQuery.isFetching &&
    draft?.id === estimateId && draft.projectId === projectId && draft.capabilities?.canPrepareQuotationSubmission === true &&
    draft.estimation?.workflowVersion === 3 && draft.estimation.phase === "post" &&
    !draft.estimation.editClosedAt && Number.isSafeInteger(draft.version) &&
    (!draft.designerDraftContext && !draft.existingItemRevision && (approvalState === "revision_draft" || approvalState === "revision_changes_requested"));
  const feeChangeReason = draft?.furnitureVisitFeeChange === "added" ? "Client requested Lisno furniture measurement assistance."
    : draft?.furnitureVisitFeeChange === "removed" ? "Client withdrew Lisno furniture measurement assistance." : "";
  const canContinue = privateDraftQuery.isSuccess && !privateDraftQuery.isFetching && !storedPrivate;

  async function requestExit(destination: "chooser" | "close") {
    if (closeInProgress.current) return;
    closeInProgress.current = true;
    setClosing(true);
    try {
      if (change && exitGuard.current && !await exitGuard.current()) return;
      if (destination === "chooser") {
        setChange(null);
      } else {
        onClose();
      }
    } finally {
      closeInProgress.current = false;
      setClosing(false);
    }
  }

  return <Drawer id={id} open title="Add / edit estimate items" eyebrow="Design flow" variant="contextual" width="wide"
    className="designer-estimate-change-drawer" onClose={() => void requestExit("close")}
    initialFocusRef={firstRadio} returnFocusRef={returnFocusRef} fallbackFocusRef={fallbackFocusRef}>
    {change && !privateDenied ? <>
      <div className="designer-estimate-change__editor-heading">
        <Button variant="secondary" size="compact" autoFocus disabled={closing} onClick={() => void requestExit("chooser")}>Back to change options</Button>
        <p><strong>{change.mode === "add" ? "Add new item" : "Edit existing item"}</strong></p>
      </div>
      <LeadEstimateWorkspace key={change.mode} leadId={leadId} designerChange={{ ...change, projectId, estimateId,
        privateDrafts: true, privateDraft: storedPrivate, privateDraftUnavailable: privateDraftQuery.isError
      }} onExitGuardChange={registerExitGuard} />
    </> : privateDenied ? <>
      <p role="alert">Your access to this Designer draft could not be verified.</p>
      <Button variant="secondary" onClick={() => {
        setChange(null);
        void Promise.all([addDraftQuery.refetch(), editDraftQuery.refetch()]);
      }}>Refresh access</Button>
    </> : reviewVersion !== undefined ? <section className="estimate-workspace estimator-dashboard estimate-workspace--item-view" aria-labelledby={`${id}-review`}>
      <div className="estimate-panel estimate-summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${id}-review`} ref={reviewHeading} tabIndex={-1}>Saved draft review</h2>
          <Button type="button" variant="secondary" onClick={() => {
            returningFromReview.current = true;
            setReviewVersion(undefined);
          }}>Back to change options</Button>
        </div>
        {canResume && draft?.version === reviewVersion ? <>
          <p>Saved version {reviewVersion}</p>
          <SavedDraftEstimateSummary draft={draft} />
        </> : <p role="status">The saved draft is unavailable for review. Return to change options to check the latest draft.</p>}
      </div>
    </section> : <form className="designer-estimate-change__choice" onSubmit={event => {
      event.preventDefault();
      if (canContinue) setChange({ mode, reason: "",
        ...(mode === "edit" && draft?.existingItemRevision?.lineId ? { resumeLineId: draft.existingItemRevision.lineId } : {}) });
    }}>
      <fieldset>
        <legend>Do you want to add a new item or edit an existing item?</legend>
        <div className="designer-estimate-change__choices">
          <label><input ref={firstRadio} autoFocus={mode === "add"} className="ui-radio" type="radio" name={id} checked={mode === "add"} onChange={() => setMode("add")} /> Add new item</label>
          <label><input ref={editRadio} autoFocus={mode === "edit"} className="ui-radio" type="radio" name={id} checked={mode === "edit"} onChange={() => setMode("edit")} /> Edit existing item</label>
        </div>
      </fieldset>
      {draft?.id === estimateId && draft.projectId === projectId && draft.existingItemRevision
        ? <EstimateRevisionStatus revision={draft.existingItemRevision} /> : null}
      {privateDraftQuery.isPending ? <p role="status">Checking for a private draft…</p> : null}
      {privateDraftQuery.isError ? <p role="alert">The private draft could not be checked. <Button type="button" variant="secondary" onClick={() => void privateDraftQuery.refetch()}>Retry</Button></p> : null}
      {storedPrivate ? <section className="grid gap-2" aria-label="Private saved draft">
        <p role="status">{storedPrivate.legacyRecoveryRequired
          ? "An earlier draft needs recovery before it can be opened."
          : storedPrivate.stale
            ? "The estimate changed. You can review the saved draft, then discard it to start from the latest estimate."
            : "You have a private saved draft."}</p>
        {storedPrivate.legacyRecoveryItem ? <p>{storedPrivate.legacyRecoveryItem.name} · {storedPrivate.legacyRecoveryItem.quantity} {storedPrivate.legacyRecoveryItem.unit}</p> : null}
        <div className="flex flex-wrap gap-2">
          {storedPrivate.input ? <Button type="button" variant="secondary" disabled={privateDraftQuery.isFetching || discard.isPending}
            onClick={() => setChange({ mode: storedPrivate.mode, reason: storedPrivate.reason, resumePrivate: storedPrivate })}>
            {storedPrivate.stale ? "Review stale draft" : "Resume draft"}
          </Button> : null}
          {!storedPrivate.legacyRecoveryRequired ? <Button ref={discardTrigger} type="button" variant="secondary" disabled={privateDraftQuery.isFetching}
            onClick={() => { discard.reset(); setConfirmDiscard(true); }}>Discard draft</Button> : null}
        </div>
      </section> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canContinue}>Continue</Button>
        {canResume ? <Button ref={reviewButton} type="button" variant="secondary" onClick={() => setReviewVersion(draft?.version)}>Review saved draft</Button> : null}
        {canResume ? <Button type="button" variant="secondary" onClick={() => {
          setChange({ mode: draft?.capabilities?.canPreviewCostedDesignerAddition || draft?.capabilities?.designerAdditionCostingPending ? "add" : "edit",
            reason: feeChangeReason, resume: true, resumeVersion: draft?.version });
        }}>Resume draft</Button> : null}
      </div>
    </form>}
    {confirmDiscard && storedPrivate ? <Dialog title="Discard this private draft?" description="This removes your saved changes from the Designer drawer."
      busy={discard.isPending} onClose={() => setConfirmDiscard(false)} initialFocusRef={cancelDiscard} returnFocusRef={discardTrigger}>
      <div className="grid gap-2">
        {discard.isError ? <p role="alert">{discard.error.message}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button ref={cancelDiscard} variant="secondary" disabled={discard.isPending} onClick={() => setConfirmDiscard(false)}>Cancel</Button>
          <Button disabled={discard.isPending || privateDraftQuery.isFetching} onClick={() => discard.mutate(storedPrivate)}>Discard saved draft</Button>
        </div>
      </div>
    </Dialog> : null}
  </Drawer>;
}
