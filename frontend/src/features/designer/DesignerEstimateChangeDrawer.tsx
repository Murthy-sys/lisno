import { useQuery } from "@tanstack/react-query";
import { useCallback, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Button } from "../../components/ui/Button";
import { Drawer } from "../../components/ui/Drawer";
import { currentQuotationApprovalState } from "../estimates/quotationApproval";
import { getLeadEstimate } from "../leads/leadsApi";
import { LeadEstimateWorkspace, SavedDraftEstimateSummary } from "../leads/LeadEstimateWorkspace";
import "./designerEstimateChangeDrawer.css";

type ChangeMode = "add" | "edit";
const reasonLimit = 2_000;

export function DesignerEstimateChangeDrawer({ leadId, projectId, estimateId, onClose, returnFocusRef, fallbackFocusRef }: {
  leadId: string;
  projectId: string;
  estimateId: string;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const id = useId();
  const [mode, setMode] = useState<ChangeMode>("add");
  const [reason, setReason] = useState("");
  const [change, setChange] = useState<{ mode: ChangeMode; reason: string; resume?: boolean; resumeLineId?: string; resumeVersion?: number } | null>(null);
  const [reviewVersion, setReviewVersion] = useState<number>();
  const [closing, setClosing] = useState(false);
  const exitGuard = useRef<(() => Promise<boolean>) | null>(null);
  const registerExitGuard = useCallback((guard: (() => Promise<boolean>) | null) => { exitGuard.current = guard; }, []);
  const closeInProgress = useRef(false);
  const firstRadio = useRef<HTMLInputElement>(null);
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
    queryKey: ["designer-estimate-resume", leadId, projectId, estimateId],
    queryFn: () => getLeadEstimate(leadId),
    gcTime: 0,
    enabled: !change,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false
  });
  const draft = draftQuery.data;
  const approvalState = currentQuotationApprovalState(draft);
  const canResume = draftQuery.isSuccess && !draftQuery.isFetching &&
    draft?.id === estimateId && draft.projectId === projectId && draft.capabilities?.canPrepareQuotationSubmission === true &&
    draft.estimation?.workflowVersion === 3 && draft.estimation.phase === "post" &&
    !draft.estimation.editClosedAt && Number.isSafeInteger(draft.version) &&
    (Boolean(draft.designerDraftContext) || approvalState === "revision_draft" || approvalState === "revision_changes_requested");
  const savedContext = canResume ? draft?.designerDraftContext : undefined;
  const feeChangeReason = draft?.furnitureVisitFeeChange === "added" ? "Client requested Lisno furniture measurement assistance."
    : draft?.furnitureVisitFeeChange === "removed" ? "Client withdrew Lisno furniture measurement assistance." : "";
  const resumeReason = reason.trim() || feeChangeReason;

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
    {change ? <>
      <div className="designer-estimate-change__editor-heading">
        <Button variant="secondary" size="compact" autoFocus disabled={closing} onClick={() => void requestExit("chooser")}>Back to change options</Button>
        <p><strong>{change.mode === "add" ? "Add new item" : "Edit existing item"}</strong> · {change.reason}</p>
      </div>
      <LeadEstimateWorkspace leadId={leadId} designerChange={{ ...change, projectId, estimateId }} onExitGuardChange={registerExitGuard} />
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
      const submittedReason = reason.trim();
      if (submittedReason) setChange({ mode, reason: submittedReason });
    }}>
      <fieldset>
        <legend>Do you want to add a new item or edit an existing item?</legend>
        <div className="designer-estimate-change__choices">
          <label><input ref={firstRadio} autoFocus={mode === "add"} className="ui-radio" type="radio" name={id} checked={mode === "add"} onChange={() => setMode("add")} /> Add new item</label>
          <label><input autoFocus={mode === "edit"} className="ui-radio" type="radio" name={id} checked={mode === "edit"} onChange={() => setMode("edit")} /> Edit existing item</label>
        </div>
      </fieldset>
      <label className="designer-estimate-change__reason" htmlFor={`${id}-reason`}>Reason for the change
        <textarea className="ui-control ui-textarea" id={`${id}-reason`} required maxLength={reasonLimit} rows={3} value={reason} onChange={event => setReason(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!reason.trim()}>Continue</Button>
        {canResume ? <Button ref={reviewButton} type="button" variant="secondary" onClick={() => setReviewVersion(draft?.version)}>Review saved draft</Button> : null}
        {canResume && (savedContext || resumeReason) ? <Button type="button" variant="secondary" onClick={() => {
          setChange(savedContext
            ? { mode: savedContext.mode, reason: savedContext.reason, resume: true, resumeLineId: savedContext.lineId, resumeVersion: draft?.version }
            : { mode: "edit", reason: resumeReason, resume: true, resumeVersion: draft?.version });
        }}>Resume draft</Button> : null}
      </div>
    </form>}
  </Drawer>;
}
