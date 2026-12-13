import { Dialog } from "../../components/ui/Dialog";
import { ExecutionReplyPhotoUpload } from "./ExecutionReplyPhotoUpload";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UNSAFE_DataRouterContext, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { Field, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { VendorWorkPhotos } from "../vendor/VendorWorkPhotos";
import { procurementError } from "../procurement/procurementPresentation";
import { executionApi, executionKeys, type ExecutionCommand, type ExecutionReportAction, type ExecutionReportReviewState, type ExecutionWork } from "./executionApi";
import { executionTime } from "./executionPresentation";
import "./executionReportReview.css";

export const reportReviewLabels: Record<ExecutionReportReviewState, string> = { pending: "Pending review", approved: "Approved", queried: "Query raised", reply_pending: "Reply awaiting review", unreviewed: "No review recorded" };
const actionLabels: Record<ExecutionReportAction, string> = { approve_report: "Approve update", query_report: "Raise query", reply_report: "Send reply" };
type Draft = { action: ExecutionReportAction; reportId: string; revision: number; version: number; note: string; imageIds: string[] };

/** Report decisions never share the completion verification form or its submission ID. */
type Props = {
  work: ExecutionWork; vendor: boolean; disabled: boolean; onSaved: (work: ExecutionWork) => Promise<void>;
  onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void;
};
export function ExecutionReportReview(props: Props) {
  if (!props.work.reportReviewCounts && !props.work.latestVendorReport?.review) return null;
  return <ReportReviewContent {...props} />;
}
function ReportReviewContent({ work, vendor, disabled, onSaved, onDirty, onBusy }: Props) {
  const auth = useAuth();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const routeGuarded = Boolean(useContext(UNSAFE_DataRouterContext)) && !vendor;
  const linkedReport = params.get("report");
  const previousLink = useRef(linkedReport);
  const [pendingNavigation, setPendingNavigation] = useState<{ reportId: string | null } | null>(null);
  const [selected, setSelected] = useState<string | null>(linkedReport);
  const [showAll, setShowAll] = useState(false);
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [validation, setValidation] = useState("");
  const responseForm = useRef<HTMLFormElement>(null);
  const actionGroup = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  const receipt = useRef({ signature: "", key: "" });
  const identity = `${auth.user?.id}:${auth.reviewSession?.id}`;
  const available = !disabled && Boolean(work.reportReviewCounts || work.latestVendorReport?.review || linkedReport);
  const reportId = selected ?? work.latestVendorReport?.eventId;
  const query = useQuery({ queryKey: executionKeys.reports(work.id, { reportId }, identity), queryFn: ({ signal }) => executionApi.reports(work.id, { reportId }, signal), enabled: available && Boolean(reportId), retry: false });
  const listQuery = { limit: 5, offset, ...(showAll ? {} : { state: "open" as const }) };
  const list = useQuery({ queryKey: executionKeys.reports(work.id, listQuery, identity), queryFn: ({ signal }) => executionApi.reports(work.id, listQuery, signal), enabled: available, retry: false });
  const denied = [query.error, list.error].some(error => error instanceof ApiError && [401, 403, 404].includes(error.status));
  const report = !disabled && !denied ? query.data?.items.find(item => item.eventId === reportId) : undefined;
  const stale = Boolean(draft && (draft.version !== work.version || report && draft.revision !== report.review.revision));
  const blocked = Boolean(pendingNavigation) || disabled || denied || query.isError || list.isError || !report || !work.sourceAvailable;
  const mutation = useMutation({
    mutationFn: (input: ExecutionCommand) => vendor ? executionApi.vendorCommand(work.id, input) : executionApi.staffCommand(work.projectId, work.id, input),
    onSuccess: async updated => {
      setDraft(null); setValidation(""); receipt.current = { signature: "", key: "" }; setNotice("Report review saved.");
      await onSaved(updated);
      await Promise.all([client.invalidateQueries({ queryKey: executionKeys.all }), client.invalidateQueries({ queryKey: ["project-manager"] }), client.invalidateQueries({ queryKey: ["vendor-work"] }), client.invalidateQueries({ queryKey: ["notifications"] })]);
    },
    onError: error => { if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) void client.invalidateQueries({ queryKey: executionKeys.all }); }
  });
  useEffect(() => {
    if (previousLink.current === linkedReport) return;
    previousLink.current = linkedReport;
    if (draft && !routeGuarded) setPendingNavigation({ reportId: linkedReport });
    else { setDraft(null); setSelected(linkedReport); setPendingNavigation(null); setNotice(""); }
  }, [linkedReport, draft, routeGuarded]);
  function keepCurrentReport() {
    const currentReport = draft?.reportId ?? selected;
    previousLink.current = currentReport;
    setParams(old => { const next = new URLSearchParams(old); currentReport ? next.set("report", currentReport) : next.delete("report"); return next; }, { replace: true });
    setPendingNavigation(null);
  }
  useEffect(() => { onDirty(Boolean(draft)); }, [draft, onDirty]);
  useEffect(() => { onBusy(mutation.isPending || uploadBusy); }, [mutation.isPending, uploadBusy, onBusy]);
  useEffect(() => () => { onDirty(false); onBusy(false); }, [onDirty, onBusy]);
  useEffect(() => {
    if (draft) responseForm.current?.querySelector<HTMLElement>("textarea, button[type='submit']")?.focus();
    else if (restoreFocus.current) { (actionGroup.current?.querySelector<HTMLElement>("button") ?? title.current)?.focus(); restoreFocus.current = false; }
  }, [draft?.action, draft?.reportId]);
  function choose(action: ExecutionReportAction) {
    if (!report) return;
    restoreFocus.current = true;
    setDraft({ action, reportId: report.eventId, revision: report.review.revision, version: work.version, note: "", imageIds: [] });
    setNotice(""); setValidation(""); mutation.reset();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || !report || blocked || stale || mutation.isPending || uploadBusy) return;
    if (!report.allowedActions.includes(draft.action)) return setValidation("This report action is no longer available. Refresh before continuing.");
    if (draft.action !== "approve_report" && !draft.note.trim()) return setValidation("Enter a clear query or response before saving.");
    if (draft.imageIds.some(id => !work.imageIds.includes(id))) return setValidation("A selected photo is no longer available. Review the evidence.");
    const input: Omit<ExecutionCommand, "idempotencyKey"> = { action: draft.action, reportId: draft.reportId, expectedVersion: draft.version, expectedReportRevision: draft.revision,
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}), ...(draft.action === "reply_report" ? { imageIds: draft.imageIds } : {}) };
    const signature = JSON.stringify(input);
    if (signature !== receipt.current.signature) receipt.current = { signature, key: crypto.randomUUID() };
    mutation.mutate({ ...input, idempotencyKey: receipt.current.key });
  }
  if (!work.reportReviewCounts && !work.latestVendorReport?.review && !linkedReport) return null;
  return <section className="execution-report" aria-label="Progress report review">
    {pendingNavigation ? <Dialog title="Open another report?" eyebrow="Unsaved response" description="Your unsaved response belongs to the currently displayed report." role="alertdialog" busy={mutation.isPending || uploadBusy} onClose={keepCurrentReport}><div className="ui-dialog__actions"><Button data-dialog-initial-focus variant="secondary" disabled={mutation.isPending || uploadBusy} onClick={keepCurrentReport}>Keep editing this report</Button><Button variant="destructive" disabled={mutation.isPending || uploadBusy} onClick={() => { setDraft(null); setSelected(pendingNavigation.reportId); setPendingNavigation(null); mutation.reset(); setValidation(""); }}>Discard response and open report</Button></div></Dialog> : null}
    <h3 ref={title} tabIndex={-1}>{vendor ? "Your reports and queries" : "Review vendor update"}</h3>
    {denied ? <InlineMessage tone="warning">Report access is unavailable. Refresh the assignment.</InlineMessage> : disabled ? <InlineMessage tone="warning">Refresh the assignment before reviewing reports.</InlineMessage> : <>
      {query.isPending && reportId ? <p role="status">Loading report…</p> : null}
      {query.isError || list.isError ? <InlineMessage tone="error">Reports could not be refreshed. Your inputs are preserved.<Button type="button" size="compact" onClick={() => { void query.refetch(); void list.refetch(); }}>Retry reports</Button></InlineMessage> : null}
      {report ? <>
        <div className="execution-report__heading"><strong>{reportReviewLabels[report.review.state]}</strong><time dateTime={report.reportedAt}>{executionTime(report.reportedAt, work.timezone)}</time></div>
        <p>{report.note}</p>{report.reason && report.reason !== report.note ? <p>Reason: {report.reason}</p> : null}{report.nextAction ? <p>Next step: {report.nextAction}</p> : null}
        <VendorWorkPhotos work={work} imageIds={report.imageIds} />
        {report.review.history.length ? <section aria-label="Query and reply history" className="execution-report__history">{report.review.history.map(entry => <article key={entry.revision}><strong>{entry.action === "query_report" ? "Manager query" : entry.action === "reply_report" ? "Vendor response" : "Update approved"}</strong><p className="execution__muted">{entry.actorId} · {executionTime(entry.occurredAt, work.timezone)}</p>{entry.note ? <p>{entry.note}</p> : null}{entry.imageIds.length ? <VendorWorkPhotos work={work} imageIds={entry.imageIds} /> : null}</article>)}</section> : null}
        {!draft ? <div ref={actionGroup} className="execution__actions execution-report__actions">{report.allowedActions.filter(action => vendor ? action === "reply_report" : action !== "reply_report").map(action => <Button key={action} disabled={blocked || mutation.isPending} variant={action === "query_report" ? "secondary" : "primary"} onClick={() => choose(action)}>{action === "reply_report" ? "Reply to query" : actionLabels[action]}</Button>)}</div> : null}
      </> : !query.isPending && !query.isError && reportId ? <p>This report is no longer available.</p> : null}
    </>}
    {draft ? <form ref={responseForm} aria-label="Respond to progress report" onSubmit={submit}>
      <fieldset disabled={blocked || mutation.isPending || !report?.allowedActions.includes(draft.action)}>
        {draft.action === "approve_report" ? <p>Approve this update after checking its work description and photos. Completion verification remains separate.</p> : <Field id={`report-response-${work.id}`} label={draft.action === "query_report" ? "What needs clarification?" : "Your response"} required>{props => <Textarea {...props} maxLength={2000} rows={3} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} />}</Field>}
        {draft.action === "reply_report" ? <ExecutionReplyPhotoUpload work={work} reportId={draft.reportId} revision={draft.revision} disabled={blocked || stale || mutation.isPending} onBusy={setUploadBusy} onUploaded={() => {}} /> : null}
        {draft.action === "reply_report" && work.imageIds.length ? <fieldset><legend>Attach current-round photos (optional)</legend>{work.imageIds.map((id, index) => <label className="execution-report__photo-choice" key={id}><input type="checkbox" checked={draft.imageIds.includes(id)} onChange={event => setDraft({ ...draft, imageIds: event.target.checked ? [...draft.imageIds, id] : draft.imageIds.filter(value => value !== id) })} />Include photo {index + 1}</label>)}</fieldset> : null}
        <Button type="submit" busy={mutation.isPending} disabled={stale || uploadBusy}>{actionLabels[draft.action]}</Button>
      </fieldset>
      <Button type="button" variant="quiet" disabled={mutation.isPending || uploadBusy} onClick={() => { setDraft(null); setValidation(""); mutation.reset(); }}>Cancel response</Button>
      {stale ? <InlineMessage tone="warning">This report or assignment changed. Your response is preserved. Review the latest report before saving.<Button type="button" variant="secondary" disabled={blocked || mutation.isPending} onClick={() => { if (report) setDraft({ ...draft, version: work.version, revision: report.review.revision }); }}>Use reviewed report version</Button></InlineMessage> : null}
    </form> : null}
    {validation ? <InlineMessage tone="error">{validation}</InlineMessage> : null}{mutation.isError ? <InlineMessage tone="error">{procurementError(mutation.error, "The report response could not be saved. Your inputs are preserved.")}</InlineMessage> : null}{notice ? <p role="status">{notice}</p> : null}
    {!disabled && !denied ? <div className="execution-report__list"><div className="execution__actions"><h4>{showAll ? "Report history" : "Outstanding reports and queries"}</h4><Button type="button" variant="quiet" size="compact" disabled={Boolean(draft) || mutation.isPending} onClick={() => { setShowAll(value => !value); setOffset(0); }}>{showAll ? "Show outstanding" : "Show all reports"}</Button></div>
      {list.isPending ? <p role="status">Loading reports…</p> : !list.isError && list.data ? <>{list.data.items.length ? <ul>{list.data.items.map(item => <li key={item.eventId}><Button type="button" variant="quiet" disabled={Boolean(draft) || mutation.isPending} aria-pressed={reportId === item.eventId} onClick={() => { setSelected(item.eventId); setNotice(""); }}>{executionTime(item.reportedAt, work.timezone)} · {reportReviewLabels[item.review.state]}</Button>{reportId !== item.eventId ? <p>{item.note}</p> : null}</li>)}</ul> : <p>{showAll ? "No reports yet." : "No outstanding reports or queries."}</p>}<div className="execution__actions">{offset > 0 ? <Button size="compact" variant="secondary" disabled={Boolean(draft)} onClick={() => setOffset(value => Math.max(0, value - 5))}>Previous reports</Button> : null}{offset + list.data.items.length < list.data.total ? <Button size="compact" variant="secondary" disabled={Boolean(draft)} onClick={() => setOffset(value => value + 5)}>Next reports</Button> : null}</div></> : null}
    </div> : null}
  </section>;
}
