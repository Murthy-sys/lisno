import { ExecutionReportReview } from "./ExecutionReportReview";
import { MaterialRequirements } from "../procurement/MaterialRequirements";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { ManagerWorkMonitor } from "../site-manager/ManagerWorkMonitor";
import { ProjectId } from "../../components/projects/ProjectId";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageState } from "../../components/ui/PageState";
import { procurementError } from "../procurement/procurementPresentation";
import { getVendorWorkDetail, submitVendorWork, uploadVendorWorkImage, vendorWorkKeys } from "../vendor/vendorWorkApi";
import { VendorApprovedOrder } from "../vendor/VendorApprovedOrder";
import { VendorWorkPhotos } from "../vendor/VendorWorkPhotos";
import { VendorProgressForm } from "../vendor/VendorProgressForm";
import { VendorWorkflowSummary } from "../vendor/VendorWorkflowSummary";
import { VendorReviewContext } from "../vendor/VendorReviewContext";
import { currentVendorReport, vendorWorkflowPresentation } from "../vendor/vendorWorkflowPresentation";
import { executionApi, executionKeys, type ExecutionAction, type ExecutionCommand, type ExecutionPriorityDeadline, type ExecutionWork } from "./executionApi";
import { executionActionLabel, executionDate, executionLabel, executionPriorityDeadlineLabels, priorityDeadlineRefreshInterval, executionStatusLabels, executionTime } from "./executionPresentation";

import { ExecutionReferenceDates, ExecutionTimingSummary, ExecutionScheduleFields, emptyChecklist, completedChecklist, isScheduleAction, scheduleBlocker, scheduleValidation, scheduleBlockerMessage, scheduleErrorMessage, vendorScheduleReviewMessage, type ChecklistDraft } from "./ExecutionScheduleFields";
import "../vendor/vendorWorkPanel.css";

type Draft = { checklist: ChecklistDraft; constraintsVersion?: string; proposalRevision?: number; action: ExecutionAction; version: number; note: string; reason: string; nextAction: string; progress: string; status: "not_started" | "in_progress" | "blocked"; startDate: string; finishDate: string; reviewDate: string; submissionId?: string };

function PriorityDeadlineFacts({ deadline }: { deadline: ExecutionPriorityDeadline }) {
  const { timezone } = deadline;
  return <>
    <div><dt>Priority deadline ({timezone})</dt><dd>{deadline.priority.toUpperCase()} · Due <time dateTime={deadline.originalDueAt}>{executionTime(deadline.originalDueAt, timezone)}</time></dd></div>
    <div><dt>Priority completion status</dt><dd>{executionPriorityDeadlineLabels[deadline.status]}{deadline.completedAt ? <> · <time dateTime={deadline.completedAt}>{executionTime(deadline.completedAt, timezone)}</time></> : null}</dd></div>
  </>;
}
function makeDraft(work: ExecutionWork, action: ExecutionAction): Draft {
  const schedule = work.dateMode === "reference" ? work.referenceDates : ["confirm_schedule", "request_schedule_revision"].includes(action) ? work.proposedSchedule : work.proposedSchedule ?? work.schedule;
  return { action, checklist: emptyChecklist(), constraintsVersion: work.scheduleConstraints?.version, proposalRevision: work.proposedSchedule?.revision, version: work.version, note: "", reason: "", nextAction: "", progress: String(work.progress), status: work.status === "blocked" ? "blocked" : work.progress === 0 ? "not_started" : "in_progress", startDate: schedule?.startDate ?? "", finishDate: schedule?.finishDate ?? "", reviewDate: "", submissionId: work.submission?.id };
}

export function ExecutionDetailPanel({ assignmentId, vendor, onClose, renderLegacy, compact = false, managerMonitoring = false, initialAction, expectedProjectId, contextUnavailable = false, onDirty, onBusy }: { assignmentId: string; vendor: boolean; timezone?: string; onClose: () => void; renderLegacy?: (id: string, close: () => void) => ReactNode; compact?: boolean; managerMonitoring?: boolean; initialAction?: ExecutionAction; expectedProjectId?: string; contextUnavailable?: boolean; onDirty?: (dirty: boolean) => void; onBusy?: (busy: boolean) => void }) {
  const queryClient = useQueryClient();
  const auth = useAuth();
  const scopedProjectId = vendor ? expectedProjectId : undefined;
  const detailKey = scopedProjectId ? executionKeys.vendorDetail(`${auth.user?.id}:${auth.user?.vendorId}:${auth.reviewSession?.id}`, scopedProjectId, assignmentId) : executionKeys.detail(assignmentId);
  const query = useQuery({
    queryKey: detailKey, queryFn: ({ signal }) => executionApi.detail(assignmentId, signal, scopedProjectId),
    refetchInterval: ({ state: { data, error } }) => data && (!expectedProjectId || data.projectId === expectedProjectId) &&
      !(error instanceof ApiError && [401,403,404].includes(error.status)) ? priorityDeadlineRefreshInterval([data]) : false,
    refetchIntervalInBackground: false
  });
  const readUnavailable = query.isError || contextUnavailable;
  const [draft,setDraft] = useState<Draft | null>(null);
  const [notice,setNotice] = useState("");
  const [validation,setValidation] = useState("");
  const [uploadDirty,setUploadDirty] = useState(false);
  const [uploadBusy,setUploadBusy] = useState(false);
  const [clientDirty,setClientDirty] = useState(false);
  const [clientBusy,setClientBusy] = useState(false);
  const [reportDirty,setReportDirty] = useState(false);
  const [reportBusy,setReportBusy] = useState(false);
  const [managerDirty,setManagerDirty] = useState(false);
  const [managerBusy,setManagerBusy] = useState(false);
  const [vendorDirty,setVendorDirty] = useState(false);
  const [vendorBusy,setVendorBusy] = useState(false);
  const [editingSchedule,setEditingSchedule] = useState(false);
  const actionForm = useRef<HTMLFormElement>(null);
  const clientForm = useRef<HTMLFormElement>(null);
  const receipt = useRef({ signature: "", key: "" });
  const denied = (query.error instanceof ApiError && [401,403,404].includes(query.error.status)) || Boolean(expectedProjectId && query.data && query.data.projectId !== expectedProjectId);
  const work = denied ? undefined : query.data;
  const timezone = work?.timezone;
  const reportAt = vendor && work ? currentVendorReport(work)?.reportedAt ?? null : work?.latestReportAt ?? null;
  const recommendedAction = vendor && work ? vendorWorkflowPresentation(work).primaryAction : null;
  const allowedActions: ExecutionAction[] = work?.allowedActions.filter(candidate => !["exempt_evidence", "approve_report", "query_report", "reply_report"].includes(candidate)) ?? [];
  const action = draft?.action ?? (initialAction && allowedActions.includes(initialAction) ? initialAction : recommendedAction?.kind === "execution" ? recommendedAction.action : !vendor && allowedActions.includes("confirm_schedule") ? "confirm_schedule" : allowedActions.includes("report") ? "report" : allowedActions[0]);
  const current = draft ?? (work && action ? makeDraft(work,action) : null);
  const stale = Boolean(draft && work && (draft.version !== work.version || work.dateMode !== "reference" && isScheduleAction(draft.action) && draft.constraintsVersion !== work.scheduleConstraints?.version));
  const verification = vendor && work?.verification?.executionRound !== work?.executionRound ? null : work?.verification;
  const useVendorProgress = Boolean(vendor && work?.tracking === "tracked" && (work.dateMode === "reference" || work.schedule) && (allowedActions.includes("report") || vendorDirty) && !editingSchedule);
  async function executionSaved(updated: ExecutionWork) {
    queryClient.setQueryData(detailKey,updated);
    setDraft(null); setEditingSchedule(false); setNotice("Update saved."); setValidation(""); receipt.current = { signature: "", key: "" };
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["project-manager"] }),queryClient.invalidateQueries({ queryKey: executionKeys.all }),queryClient.invalidateQueries({ queryKey: vendorWorkKeys.all }),queryClient.invalidateQueries({ queryKey: ["vendor-work"] }),queryClient.invalidateQueries({ queryKey: ["site-completion"] }), queryClient.invalidateQueries({ queryKey: ["project-workflow", "project-status"] }), queryClient.invalidateQueries({ queryKey: ["project-workflow", "operational"] }), queryClient.invalidateQueries({ queryKey: ["designer", "kpi"] }), queryClient.invalidateQueries({ queryKey: ["notifications"] })]);
  }
  const mutation = useMutation({
    mutationFn: (input: ExecutionCommand) => vendor ? executionApi.vendorCommand(assignmentId,input) : executionApi.staffCommand(work!.projectId,assignmentId,input),
    onSuccess: executionSaved,
    onError: error => { if (error instanceof ApiError && error.status === 409) void query.refetch(); }
  });
  useEffect(() => { onDirty?.(Boolean(draft || uploadDirty || clientDirty || vendorDirty || managerDirty || reportDirty)); }, [draft, uploadDirty, clientDirty, vendorDirty, managerDirty, reportDirty, onDirty]);
  useEffect(() => { onBusy?.(mutation.isPending || uploadBusy || clientBusy || vendorBusy || managerBusy || reportBusy); }, [mutation.isPending, uploadBusy, clientBusy, vendorBusy, managerBusy, reportBusy, onBusy]);
  useEffect(() => () => { onDirty?.(false); onBusy?.(false); }, [onDirty, onBusy]);
  function edit<K extends keyof Draft>(key: K, value: Draft[K]) { if (current) { setDraft({ ...current, [key]: value }); setNotice(""); setValidation(""); mutation.reset(); } }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (readUnavailable || mutation.isPending || uploadBusy || clientBusy || vendorBusy || managerBusy || reportBusy) return;
    if (!current || !work || !allowedActions.includes(current.action)) return setValidation("This action is no longer available. Refresh the assignment.");
    if (stale) return setValidation("The assignment changed. Review its latest version before retrying.");
    const input: Omit<ExecutionCommand,"idempotencyKey"> = { action: current.action, expectedVersion: current.version };
    if (current.note.trim()) input.note = current.note.trim();
    if (current.reason.trim()) input.reason = current.reason.trim();
    if (isScheduleAction(current.action)) {
      const review = current.action === "confirm_schedule" || current.action === "request_schedule_revision";
      if (work.dateMode !== "reference" && !current.constraintsVersion) return setValidation(vendor ? vendorScheduleReviewMessage : "Execution timing needs review before this action.");
      if (work.dateMode !== "reference") input.constraintsVersion = current.constraintsVersion;
      if (review) {
        if (!work.proposedSchedule || work.proposedSchedule.status !== "pending" || !current.proposalRevision || current.proposalRevision !== work.proposedSchedule.revision || current.startDate !== work.proposedSchedule.startDate || current.finishDate !== work.proposedSchedule.finishDate) return setValidation("The vendor's proposed dates changed. Refresh and review the latest proposal.");
        input.proposalRevision = current.proposalRevision;
      }
      if (current.action !== "request_schedule_revision") {
        const error = scheduleValidation(work, current.startDate, current.finishDate);
        if (error) return setValidation(scheduleBlockerMessage(work, vendor ? "vendor" : "internal") ?? error);
        input.startDate = current.startDate || null; input.finishDate = current.finishDate || null;
      }
      if (!review && (current.action === "acknowledge" || !work.acknowledgementChecklist)) {
        const checklist = completedChecklist(current.checklist);
        if (!checklist) return setValidation("Confirm all three acknowledgement declarations.");
        input.checklist = checklist;
      }
      if (work.dateMode !== "reference" && (current.action === "request_schedule_revision" || current.action === "propose_schedule" && (work.schedule || work.proposedSchedule) || current.action === "confirm_schedule" && work.schedule) && !input.reason) return setValidation("Give a reason for requesting or changing these dates.");
    }
    if (current.action === "report") {
      const progress = Number(current.progress);
      if (!current.progress.trim() || !Number.isInteger(progress) || progress < 0 || progress > 100) return setValidation("Enter a whole progress percentage from 0 to 100.");
      if (!input.note) return setValidation("Add a work note for today's report.");
      if ((progress <= work.progress || current.status === "blocked") && !input.reason) return setValidation("Give a reason for no progress, rework or a blocker.");
      if (current.status === "blocked" && !current.nextAction.trim()) return setValidation("State the next action needed to resolve this blocker.");
      input.progress = progress; input.status = current.status; input.imageIds = work.imageIds;
      if (current.nextAction.trim()) input.nextAction = current.nextAction.trim();
    }
    if (current.action === "submit") {
      if (!input.note) return setValidation("Add a completion note for the Project Manager.");
      if (work.progress !== 100) return setValidation("Save a daily update at 100% before submitting completion.");
      if (!work.imageIds.length) return setValidation("Add a photo for the current round before submitting completion.");
      input.imageIds = work.imageIds;
    }
    if (["verify","request_changes"].includes(current.action)) {
      if (!current.submissionId) return setValidation("There is no current submission to review.");
      if (current.action === "verify" && !work.submission?.imageIds.length) return setValidation("Completion requires at least one current-round photo. Request changes so the vendor can add one.");
      input.submissionId = current.submissionId;
    }
    if (["request_changes","hold","resume"].includes(current.action) && !input.reason) return setValidation("A reason is required for this action.");
    if (current.action === "hold") { if (!current.reviewDate) return setValidation("Set a hold review date."); input.reviewDate = current.reviewDate; }
    const signature = JSON.stringify(input);
    if (receipt.current.signature !== signature) receipt.current = { signature, key: crypto.randomUUID() };
    setDraft(current); setValidation(""); mutation.mutate({ ...input, idempotencyKey: receipt.current.key });
  }
  function refreshAssignment() {
    void query.refetch();
    if (vendor) void queryClient.invalidateQueries({ queryKey: vendorWorkKeys.detail(assignmentId) });
  }
  function focusNextAction() {
    const form = recommendedAction?.kind === "client_submission" ? clientForm.current : actionForm.current;
    form?.querySelector<HTMLElement>('input[type="radio"]:checked, select:not(:disabled), textarea:not(:disabled), input:not(:disabled)')?.focus();
  }
  const workflowForm = work ? (!useVendorProgress && allowedActions.length && current && current.action !== "exempt_evidence" && work.tracking !== "legacy_review" ? <form ref={actionForm} className="execution__form" aria-label="Update Main Line workflow" onSubmit={submit}>
        <h3>{current.action === "acknowledge" ? work.dateMode === "reference" ? "Acknowledge work" : "Acknowledge work and propose dates" : editingSchedule ? work.dateMode === "reference" ? "Reference dates" : "Request date change" : "Next action"}</h3><fieldset disabled={mutation.isPending || uploadBusy || clientBusy || vendorBusy || managerBusy || reportBusy || readUnavailable}>
          {!editingSchedule && allowedActions.length > 1 ? <Field id="execution-action" label="Action">{props => <Select {...props} value={current.action} onChange={event => { setDraft(makeDraft(work,event.target.value as ExecutionAction)); mutation.reset(); setValidation(""); }}>{!allowedActions.includes(current.action) ? <option value={current.action}>{executionActionLabel(current.action, work)} (no longer available)</option> : null}{allowedActions.map(value => <option key={value} value={value}>{executionActionLabel(value, work)}</option>)}</Select>}</Field> : null}
          {current.action === "setup" ? <p className="execution__muted">{work.tracking === "tracked" ? "Recover the original execution timing from saved approval and configuration history. Unproven deadlines cannot be replaced here." : "Enable tracking for this issued assignment. Earlier reports and approval history remain unchanged."}</p> : null}
          {isScheduleAction(current.action) ? <ExecutionScheduleFields work={work} audience={vendor ? "vendor" : "internal"} action={current.action} checklist={current.checklist} onChecklist={value => edit("checklist", value)} startDate={current.startDate} finishDate={current.finishDate} onStart={value => edit("startDate", value)} onFinish={value => edit("finishDate", value)} /> : null}
          {current.action === "report" ? <><div className="execution__form-row"><Field id="execution-report-status" label="Work status" required>{props => <Select {...props} value={current.status} onChange={event => edit("status",event.target.value as Draft["status"])}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option></Select>}</Field><Field id="execution-progress" label="Vendor reported progress (%)" required>{props => <Input {...props} type="number" min={0} max={100} step={1} value={current.progress} onChange={event => edit("progress",event.target.value)} />}</Field></div><p className="execution__muted">A report at 100% still requires a separate completion submission and Project Manager verification.</p></> : null}
          {["report","submit","verify"].includes(current.action) ? <Field id="execution-note" label={current.action === "submit" ? "Completion note" : current.action === "verify" ? "Verification note" : "Work note"} required={current.action !== "verify"}>{props => <Textarea {...props} rows={3} maxLength={2000} value={current.note} onChange={event => edit("note",event.target.value)} />}</Field> : null}
          {(["report","request_changes","hold","resume","request_schedule_revision"].includes(current.action) || current.action === "propose_schedule" && work.dateMode !== "reference" && Boolean(work.schedule || work.proposedSchedule) || current.action === "confirm_schedule" && Boolean(work.schedule)) ? <Field id="execution-reason" label="Reason" hint={current.action === "report" ? "Required for no progress, reduced progress or a blocker." : "Explain the requested date or workflow change."} required={current.action !== "report"}>{props => <Textarea {...props} rows={2} maxLength={2000} value={current.reason} onChange={event => edit("reason",event.target.value)} />}</Field> : null}
          {current.action === "report" && current.status === "blocked" ? <Field id="execution-next-action" label="Next action to resolve blocker" required>{props => <Textarea {...props} rows={2} maxLength={2000} value={current.nextAction} onChange={event => edit("nextAction",event.target.value)} />}</Field> : null}
          {current.action === "hold" ? <Field id="execution-hold-review" label="Hold review date" required>{props => <Input {...props} type="date" value={current.reviewDate} onChange={event => edit("reviewDate",event.target.value)} />}</Field> : null}
          {current.action === "verify" ? <InlineMessage tone="info">Verify only after checking this exact submission and its evidence. Client acceptance remains a separate decision.</InlineMessage> : null}
          <div className="execution__actions"><Button type="submit" disabled={stale || !allowedActions.includes(current.action) || ["confirm_schedule", "request_schedule_revision"].includes(current.action) && !work.proposedSchedule?.revision || isScheduleAction(current.action) && current.action !== "request_schedule_revision" && Boolean(scheduleBlocker(work))} busy={mutation.isPending}>{current.action === "setup" && work.tracking === "tracked" ? "Recover execution timing" : executionActionLabel(current.action, work)}</Button></div>
        </fieldset>
        {editingSchedule ? <Button type="button" variant="quiet" disabled={mutation.isPending} onClick={() => { setEditingSchedule(false); setDraft(null); setValidation(""); mutation.reset(); }}>{work.dateMode === "reference" ? "Cancel reference date edit" : "Cancel date change"}</Button> : null}
        {stale ? <InlineMessage tone="warning">This assignment changed while you were editing. Your inputs are preserved. Review the latest report, schedule and evidence before retrying.<Button variant="secondary" size="compact" onClick={() => { setDraft({ ...current, version: work.version, constraintsVersion: work.scheduleConstraints?.version, proposalRevision: work.proposedSchedule?.revision, submissionId: work.submission?.id, ...(["confirm_schedule", "request_schedule_revision"].includes(current.action) ? { startDate: work.proposedSchedule?.startDate ?? "", finishDate: work.proposedSchedule?.finishDate ?? "" } : {}) }); mutation.reset(); setValidation(""); }}>Use reviewed version {work.version}</Button></InlineMessage> : null}
      </form> : !vendor && work.tracking !== "legacy_review" ? <p className="execution__muted">No actions are currently available to your account for this assignment.</p> : null) : null;
  const workflowFeedback = <>{validation ? <InlineMessage tone="error">{validation}</InlineMessage> : null}{mutation.isError ? <InlineMessage tone="error">{scheduleErrorMessage(procurementError(mutation.error,"The update could not be saved. Your entered values are preserved."), vendor ? "vendor" : "internal")}</InlineMessage> : null}{notice ? <p className="execution__notice" role="status">{notice}</p> : null}</>;
  return <ContextPanel className={["execution-panel", compact && "site-execution-panel", vendor && "vendor-execution-panel"].filter(Boolean).join(" ")} title={work?.itemName ?? "Main Line assignment"} eyebrow={vendor ? undefined : "Execution detail"} headerActions={!scopedProjectId && work?.id === assignmentId ? <ProjectStatusButton projectId={work.projectId} projectName={work.projectName} presentation="chip" /> : undefined} width="wide" dirty={Boolean(draft || uploadDirty || clientDirty || vendorDirty || managerDirty || reportDirty)} busy={mutation.isPending || uploadBusy || clientBusy || vendorBusy || managerBusy || reportBusy} onClose={onClose}>
    {query.isPending ? <PageState state="loading" message="Loading assignment…" /> : denied ? <PageState state="error" message="You no longer have access to this assignment." /> : !work ? <PageState state="error" message={procurementError(query.error,"Assignment could not be loaded.")} action={{ label: "Try again", onAction: () => void query.refetch() }} /> : <div className="execution__detail">
      {readUnavailable ? <InlineMessage tone="warning">Refresh failed. This assignment may be out of date.</InlineMessage> : null}
      <div>{vendor ? <p className="execution__muted">{[work.projectName, work.roomName].filter(Boolean).join(" · ")}</p> : <><p className="execution__muted">{work.projectName} · {work.vendorName}</p><ProjectId projectNumber={work.projectNumber} /><p>{[work.mainBasketName,work.subBasketName,work.roomName].filter(Boolean).join(" · ")}</p></>}</div>
      {!vendor && !managerMonitoring && work.priorityDeadline ? <dl className="execution__facts"><PriorityDeadlineFacts deadline={work.priorityDeadline} /></dl> : null}
      {managerMonitoring && !vendor ? <><div className="execution__actions"><Button size="compact" variant="secondary" busy={query.isFetching} onClick={refreshAssignment}>Refresh assignment</Button></div><ManagerWorkMonitor work={work} disabled={readUnavailable} onSaved={executionSaved} onDirty={setManagerDirty} onBusy={setManagerBusy} reports={<ExecutionReportReview work={work} vendor={false} disabled={readUnavailable || managerBusy} onSaved={executionSaved} onDirty={setReportDirty} onBusy={setReportBusy} />} photos={<ExecutionEvidence work={work} vendor={false} managerPhotos disabled={managerBusy || readUnavailable} onDirty={setUploadDirty} onBusy={setUploadBusy} />} history={<LazyExecutionDisclosure label="Activity history"><ExecutionHistory assignmentId={assignmentId} timezone={timezone} compact showProgress={false} /></LazyExecutionDisclosure>} /></> : <>
      <div className="execution__actions">{!vendor ? <span className="execution__status" data-status={work.status}>{work.tracking === "legacy_review" && work.legacyStatus === "submitted_for_client" ? "With Client (existing review)" : executionStatusLabels[work.status]}</span> : null}<Button size="compact" variant="secondary" busy={query.isFetching} onClick={refreshAssignment}>Refresh assignment</Button></div>
      {vendor ? <><VendorWorkflowSummary section="stage" work={work} updateVisible={useVendorProgress || editingSchedule} disabled={readUnavailable || stale || mutation.isPending || uploadBusy || clientBusy || vendorBusy || managerBusy || reportBusy} onAction={focusNextAction} /><VendorReviewContext work={work} /></> : null}
      {useVendorProgress ? <VendorProgressForm work={work} disabled={readUnavailable || mutation.isPending || clientBusy} formRef={actionForm} onSaved={executionSaved} onDirty={setVendorDirty} onBusy={setVendorBusy} photos={!readUnavailable ? <VendorWorkPhotos work={work} /> : null} /> : null}
      {vendor && (work.dateMode === "reference" || work.schedule) && allowedActions.includes("propose_schedule") && !editingSchedule ? <div className="vendor-panel__requests"><Button size="compact" variant="secondary" disabled={Boolean(draft) || vendorDirty || vendorBusy || uploadBusy || clientDirty || clientBusy || mutation.isPending || readUnavailable} onClick={() => { setEditingSchedule(true); setDraft(makeDraft(work,"propose_schedule")); setNotice(""); }}>{work.dateMode === "reference" ? "Edit reference dates" : "Request date change"}</Button></div> : null}
      {!work.schedule && (!current || !isScheduleAction(current.action)) && !["client_approved", "superseded", "awaiting_client"].includes(work.status) && scheduleBlocker(work) ? <ExecutionTimingSummary work={work} audience={vendor ? "vendor" : "internal"} /> : null}
      {vendor ? workflowForm : null}
      {vendor && work.canSubmitToClient ? <ExecutionClientSubmission work={work} disabled={readUnavailable || stale || mutation.isPending || uploadBusy} formRef={clientForm} onDirty={setClientDirty} onBusy={setClientBusy} /> : null}
      {vendor ? workflowFeedback : null}
      {vendor ? <ExecutionReportReview work={work} vendor disabled={readUnavailable || vendorBusy} onSaved={executionSaved} onDirty={setReportDirty} onBusy={setReportBusy} /> : null}
      {vendor && !work.latestVendorReport?.review ? <VendorWorkflowSummary section="report" work={work} disabled={readUnavailable} onAction={focusNextAction} /> : null}
      {vendor && !useVendorProgress && !readUnavailable ? <VendorWorkPhotos work={work} /> : null}
      <VendorDetailsDisclosure vendor={vendor} reference={work.dateMode === "reference"}>
      {!compact ? <p>{work.description}</p> : null}
      {!work.sourceAvailable ? <InlineMessage tone="warning">The Configuration link is unavailable. Issued scope is retained; no replacement Main Line is assumed.</InlineMessage> : null}
      {compact ? <>
        <dl className="execution__facts"><div><dt>{vendor ? "Last work update" : "Vendor reported"}</dt><dd>{!vendor ? `${work.progress}% · ` : ""}{vendor && !reportAt ? "No report this round" : executionTime(reportAt,timezone)}</dd></div><div><dt>Site verification</dt><dd>{verification ? executionTime(verification.verifiedAt,timezone) : "Not verified"}</dd></div><div><dt>Confirmed schedule</dt><dd>{work.schedule ? `${executionDate(work.schedule.startDate)} to ${executionDate(work.schedule.finishDate)}` : "Not confirmed"}</dd></div><div><dt>{vendor ? "Workflow owner" : "Next action owner"}</dt><dd>{executionLabel(work.nextOwner)}</dd></div></dl>
        <details className="ui-expansion-panel execution__disclosure"><summary className="ui-expansion-trigger">Issued scope & reporting details</summary><p>{work.description}</p>
      <dl className="execution__facts"><div><dt>Issued order</dt><dd>{work.orderNumber} · Revision {work.orderRevision}</dd></div><div><dt>Issued quantity</dt><dd>{work.quantityMilliUnits !== null && work.uomCode ? `${work.quantityMilliUnits / 1000} ${work.uomCode}` : "Unavailable"}</dd></div><div><dt>Original issued target</dt><dd>{work.originalTargetDate ? executionDate(work.originalTargetDate) : "No issued target"}</dd></div><div><dt>Confirmed schedule</dt><dd>{work.schedule ? `${executionDate(work.schedule.startDate)} to ${executionDate(work.schedule.finishDate)} (revision ${work.schedule.revision})` : "Not confirmed"}</dd></div><div><dt>{vendor ? "Last work update" : "Vendor reported"}</dt><dd>{!vendor ? `${work.progress}% · ` : ""}{vendor && !reportAt ? "No report this round" : executionTime(reportAt,timezone)}</dd></div><div><dt>Site verification</dt><dd>{verification ? executionTime(verification.verifiedAt,timezone) : "Not verified"}</dd></div><div><dt>Daily reporting ({timezone})</dt><dd>{executionLabel(work.daily.state)}{work.daily.dueAt ? ` · Due ${executionTime(work.daily.dueAt,timezone)}` : ""}</dd></div><div><dt>Reporting starts</dt><dd>{work.reportingStartsOn ? executionDate(work.reportingStartsOn) : "Awaiting eligibility"}</dd></div><div><dt>{vendor ? "Workflow owner" : "Next action owner"}</dt><dd>{executionLabel(work.nextOwner)}</dd></div><div><dt>Execution round</dt><dd>{work.executionRound}</dd></div></dl>
        </details>
      </> : (
      <dl className="execution__facts"><div><dt>Issued order</dt><dd>{work.orderNumber} · Revision {work.orderRevision}</dd></div><div><dt>Issued quantity</dt><dd>{work.quantityMilliUnits !== null && work.uomCode ? `${work.quantityMilliUnits / 1000} ${work.uomCode}` : "Unavailable"}</dd></div><div><dt>Original issued target</dt><dd>{work.originalTargetDate ? executionDate(work.originalTargetDate) : "No issued target"}</dd></div><div><dt>Confirmed schedule</dt><dd>{work.schedule ? `${executionDate(work.schedule.startDate)} to ${executionDate(work.schedule.finishDate)} (revision ${work.schedule.revision})` : "Not confirmed"}</dd></div><div><dt>{vendor ? "Last work update" : "Vendor reported"}</dt><dd>{!vendor ? `${work.progress}% · ` : ""}{vendor && !reportAt ? "No report this round" : executionTime(reportAt,timezone)}</dd></div><div><dt>Site verification</dt><dd>{verification ? executionTime(verification.verifiedAt,timezone) : "Not verified"}</dd></div><div><dt>Daily reporting ({timezone})</dt><dd>{executionLabel(work.daily.state)}{work.daily.dueAt ? ` · Due ${executionTime(work.daily.dueAt,timezone)}` : ""}</dd></div><div><dt>Reporting starts</dt><dd>{work.reportingStartsOn ? executionDate(work.reportingStartsOn) : "Awaiting eligibility"}</dd></div><div><dt>{vendor ? "Workflow owner" : "Next action owner"}</dt><dd>{executionLabel(work.nextOwner)}</dd></div><div><dt>Execution round</dt><dd>{work.executionRound}</dd></div></dl>
      )}
      <MaterialRequirements items={work.materialRequirements} />
      <ExecutionReferenceDates work={work} />
      {work.dateMode !== "reference" && work.proposedSchedule ? <InlineMessage tone="info">Proposed schedule: {executionDate(work.proposedSchedule.startDate)} to {executionDate(work.proposedSchedule.finishDate)}.{work.proposedSchedule.reason ? ` Reason: ${work.proposedSchedule.reason}` : ""}</InlineMessage> : null}
      {!vendor && work.dateMode !== "reference" && work.schedule && !work.proposedSchedule ? <p className="execution__muted">Schedule confirmed. Any date change must first be proposed by the vendor.</p> : null}
      {work.hold ? <InlineMessage tone="warning">On hold: {work.hold.reason}. Review {executionDate(work.hold.reviewDate)}.</InlineMessage> : null}
      {!vendor ? compact ? work.latestVendorReport ? <div><h3>Latest vendor report</h3><p>{work.latestVendorReport.note}</p>{work.latestVendorReport.reason ? <p>Reported reason: {work.latestVendorReport.reason}</p> : null}{work.latestVendorReport.nextAction ? <p>Reported next action: {work.latestVendorReport.nextAction}</p> : null}</div> : null : work.latestNote ? <div><h3>Latest activity note</h3><p>{work.latestNote}</p></div> : null : null}
      {work.submission ? <div><h3>Completion submission</h3><p>{work.submission.note}</p><p className="execution__muted">Submitted {executionTime(work.submission.submittedAt,timezone)} · Version {work.submission.version}</p></div> : null}
      {!vendor ? compact ? <LazyExecutionDisclosure label={`Photos & evidence (${(work.submission?.imageIds ?? work.imageIds).length})`}><ExecutionEvidence work={work} vendor={vendor && !useVendorProgress} disabled={mutation.isPending || clientBusy || readUnavailable} onDirty={setUploadDirty} onBusy={setUploadBusy} /></LazyExecutionDisclosure> : <ExecutionEvidence work={work} vendor={vendor && !useVendorProgress} disabled={mutation.isPending || clientBusy || readUnavailable} onDirty={setUploadDirty} onBusy={setUploadBusy} /> : null}
      {work.paymentReadiness?.applicable && !work.paymentReadiness.ready ? <div role="status"><h4>Client payment required</h4><ul>{work.paymentReadiness.blockers.map((blocker, index) => <li key={`${blocker.code}:${index}`}>{blocker.message}</li>)}</ul></div> : null}
      </VendorDetailsDisclosure>
      {vendor && !readUnavailable ? <VendorApprovedOrder orderId={work.orderId} /> : null}
      {work.tracking === "legacy_review" ? <><InlineMessage tone="info">This assignment retains its existing Client review. Its saved approval history is unchanged.</InlineMessage>{vendor && !readUnavailable && renderLegacy ? renderLegacy(work.id,onClose) : null}</> : null}
      {!vendor ? workflowForm : null}

      {!vendor ? workflowFeedback : null}
      {compact || vendor ? <LazyExecutionDisclosure label="Activity history"><ExecutionHistory assignmentId={assignmentId} timezone={timezone} compact vendor={vendor} /></LazyExecutionDisclosure> : <ExecutionHistory assignmentId={assignmentId} timezone={timezone} vendor={vendor} />}
      </>}
    </div>}
  </ContextPanel>;
}

function VendorDetailsDisclosure({ vendor, reference, children }: { vendor: boolean; reference: boolean; children: ReactNode }) {
  return vendor ? <LazyExecutionDisclosure label={reference ? "Work details & reference dates" : "Work details & schedule"}>{children}</LazyExecutionDisclosure> : <>{children}</>;
}

function LazyExecutionDisclosure({ label, children }: { label: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return <details className="ui-expansion-panel execution__disclosure" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}><summary className="ui-expansion-trigger">{label}</summary>{opened ? children : null}</details>;
}

function ExecutionHistory({ assignmentId, timezone, compact = false, vendor = false, showProgress = true }: { assignmentId: string; timezone?: string; compact?: boolean; vendor?: boolean; showProgress?: boolean }) {
  const [offset,setOffset] = useState(0);
  const input = { limit: 20, offset };
  const history = useQuery({ queryKey: executionKeys.history(assignmentId,input), queryFn: ({ signal }) => executionApi.history(assignmentId,input,signal) });
  return <section className="execution__detail" aria-label="Assignment history"><h3>Activity history</h3>{history.isPending ? <p role="status">Loading history…</p> : history.isError ? <InlineMessage tone="error">History could not be loaded.<Button variant="quiet" size="compact" onClick={() => void history.refetch()}>Retry history</Button></InlineMessage> : history.data?.items.length ? <><ol className="execution__history">{history.data.items.map(event => <li key={event.id}><strong>{event.updateType ? ({ started: "Started working", progress: "In progress", hold: "On hold", completed: "Completed by vendor" }[event.updateType]) : event.dateMode === "reference" && event.action === "propose_schedule" ? "Reference dates saved" : executionLabel(event.action)}{!vendor && showProgress && event.progress !== null ? ` · ${event.progress}% reported` : ""}</strong><time dateTime={event.occurredAt}>{executionTime(event.occurredAt,timezone)}</time><small>Round {event.executionRound} · Reporting date {event.localDate}{!compact && !vendor ? ` · Actor ${event.actorId}` : ""}</small>{event.note ? <p>{event.note}</p> : null}{event.reason ? <p>Reason: {event.reason}</p> : null}{event.nextAction ? <p>Next action: {event.nextAction}</p> : null}{event.dateMode === "reference" && event.referenceDates ? <p>Reference dates: start {event.referenceDates.startDate ? executionDate(event.referenceDates.startDate) : "not provided"}; tentative completion {event.referenceDates.finishDate ? executionDate(event.referenceDates.finishDate) : "not provided"}.</p> : event.startDate && event.finishDate ? <p>Schedule: {executionDate(event.startDate)} to {executionDate(event.finishDate)}</p> : null}{event.reviewDate ? <p>Review by: {executionDate(event.reviewDate)}</p> : null}</li>)}</ol><div className="execution__actions"><Button size="compact" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0,offset - 20))}>Newer activity</Button><Button size="compact" variant="secondary" disabled={offset + history.data.items.length >= history.data.total} onClick={() => setOffset(offset + history.data!.items.length)}>Older activity</Button></div></> : <p className="execution__muted">No execution events have been recorded for this assignment.</p>}</section>;
}

function ExecutionEvidence({ work, vendor, disabled, onDirty, onBusy, managerPhotos = false }: { work: ExecutionWork; vendor: boolean; managerPhotos?: boolean; disabled: boolean; onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canUpload = vendor && hasFrontendPermission(auth.authorization,"procurement.vendor_work.media.upload") && work.allowedActions.includes("report");
  const currentImageIds = work.submission?.imageIds ?? work.imageIds;
  const [photoRetry,setPhotoRetry] = useState(0);
  const [file,setFile] = useState<File | null>(null);
  const [viewing,setViewing] = useState<string | null>(null);
  const validViewing = viewing && currentImageIds.includes(viewing) ? viewing : null;
  const [url,setUrl] = useState<{ imageId: string; url: string } | null>(null);
  useEffect(() => { setViewing(selected => selected && currentImageIds.includes(selected) ? selected : null); }, [currentImageIds]);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const uploadKey = useRef({ signature: "", key: "" });
  useEffect(() => { onDirty(Boolean(file)); },[file,onDirty]);
  const upload = useMutation({ mutationFn: async (image: File) => {
    const legacy = await getVendorWorkDetail(work.id);
    const signature = JSON.stringify([work.id,legacy.version,image.name,image.size,image.lastModified]);
    if (uploadKey.current.signature !== signature) uploadKey.current = { signature, key: crypto.randomUUID() };
    return uploadVendorWorkImage(legacy,image,uploadKey.current.key);
  }, onSuccess: async () => { setFile(null); setNotice("Photo added. Submit a daily update to record today's report."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["project-manager"] }),queryClient.invalidateQueries({ queryKey: executionKeys.all }),queryClient.invalidateQueries({ queryKey: vendorWorkKeys.all })]); } });
  useEffect(() => { onBusy(upload.isPending); },[upload.isPending,onBusy]);
  useEffect(() => {
    if (!validViewing) { setUrl(null); setError(""); return; }
    const controller = new AbortController(); let objectUrl: string | null = null;
    setUrl(null); setError("");
    void apiClient.getBlob(`/projects/${encodeURIComponent(work.projectId)}/vendor-work/${encodeURIComponent(work.id)}/images/${encodeURIComponent(validViewing)}`,{ signal: controller.signal, showGlobalLoader: false, maxBytes: 12_000_000 }).then(({blob}) => { if (!controller.signal.aborted) { objectUrl = URL.createObjectURL(blob); setUrl({ imageId: validViewing, url: objectUrl }); } }).catch((cause: unknown) => { if (!controller.signal.aborted) setError(procurementError(cause,"The photo could not be loaded.")); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  },[validViewing,work.id,work.projectId,photoRetry]);
  return <section className="execution__evidence" aria-label="Current round evidence"><h3>{managerPhotos ? "Work photos" : "Current round photos"} ({currentImageIds.length})</h3>{managerPhotos && !currentImageIds.length ? <p className="execution__muted">No photos uploaded for this round yet.</p> : null}<div className="execution__actions">{currentImageIds.map((imageId,index) => <Button key={imageId} variant="secondary" size="compact" aria-pressed={validViewing === imageId} onClick={() => setViewing(imageId)}>{managerPhotos && index === currentImageIds.length - 1 ? "View latest photo" : `View photo ${index + 1}`}</Button>)}</div>{validViewing ? <><Button variant="quiet" size="compact" onClick={() => setViewing(null)}>Close photo</Button>{url?.imageId === validViewing ? <img className="execution__image" src={url.url} alt="Vendor work photo" /> : !error ? <p role="status">Loading photo…</p> : null}</> : null}
    {canUpload ? <div className="execution__evidence-actions"><Field id={`execution-photo-${work.id}`} label="Add photo" hint="JPEG, PNG or WebP. Uploading alone does not count as a daily report.">{props => <Input {...props} type="file" accept="image/jpeg,image/png,image/webp" disabled={upload.isPending || disabled} onChange={event => { setFile(event.target.files?.[0] ?? null); setError(""); setNotice(""); }} />}</Field><Button size="compact" variant="secondary" busy={upload.isPending} disabled={!file || disabled} onClick={() => { if (!file) return; if (!["image/jpeg","image/png","image/webp"].includes(file.type)) return setError("Choose a JPEG, PNG or WebP image."); upload.mutate(file); }}>Upload photo</Button></div> : null}
    {error && validViewing ? <Button size="compact" variant="secondary" onClick={() => setPhotoRetry(value => value + 1)}>Retry photo</Button> : null}
    {error || upload.isError ? <InlineMessage tone="error">{error || procurementError(upload.error,"Photo upload failed.")}</InlineMessage> : null}{notice ? <p role="status" className="execution__notice">{notice}</p> : null}
  </section>;
}

function ExecutionClientSubmission({ work, disabled, formRef, onDirty, onBusy }: { work: ExecutionWork; disabled: boolean; formRef: RefObject<HTMLFormElement | null>; onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void }) {
  const client = useQueryClient();
  const [note,setNote] = useState("");
  const receipt = useRef({ signature: "", key: "" });
  const submit = useMutation({ mutationFn: async () => {
    const task = await getVendorWorkDetail(work.id);
    const signature = JSON.stringify([task.id,task.version,note.trim()]);
    if (receipt.current.signature !== signature) receipt.current = { signature, key: crypto.randomUUID() };
    return submitVendorWork(task,note.trim(),receipt.current.key);
  }, onSuccess: async () => { setNote(""); await Promise.all([client.invalidateQueries({queryKey:executionKeys.all}),client.invalidateQueries({queryKey:vendorWorkKeys.all}),client.invalidateQueries({queryKey:["vendor-work"]}),client.invalidateQueries({queryKey:["site-completion"]})]); } });
  useEffect(() => { onDirty(Boolean(note)); },[note,onDirty]);
  useEffect(() => { onBusy(submit.isPending); },[submit.isPending,onBusy]);
  useEffect(() => () => { onDirty(false); onBusy(false); },[onDirty,onBusy]);
  return <form ref={formRef} className="execution__form" aria-label="Send verified work to Client" onSubmit={event => { event.preventDefault(); if (note.trim() && !disabled && !submit.isPending) submit.mutate(); }}><h3>Client review</h3><p className="execution__muted">The Project Manager has verified this Main Line. Send the completed work to the Client for their separate decision.</p><Field id="execution-client-note" label="Note for Client" required>{props => <Textarea {...props} rows={3} maxLength={2000} value={note} disabled={submit.isPending || disabled} onChange={event => setNote(event.target.value)} />}</Field><Button type="submit" busy={submit.isPending} disabled={!note.trim() || disabled}>Send to Client</Button>{submit.isError ? <InlineMessage tone="error">{procurementError(submit.error,"Client review could not be started. Your note has been preserved.")}</InlineMessage> : null}</form>;
}
