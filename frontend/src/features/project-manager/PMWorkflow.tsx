import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { PM_STAGES, PM_STAGE_LABELS, type PMStageKey, type PMWorkflowView, type PMWorkflowCommand } from "../../../../shared/projects/managerWorkflow";
import { Button } from "../../components/ui/Button";
import { apiClient } from "../../api/client";
import { useLifecycleNavigation, useMainLineDraft, useLifecycleDraftReset } from "../procurement/ProcurementMainLineContext";
import { PMBadge, PMQueryState, pmDate } from "./PMShared";
import { pmError, pmPath, usePMQuery, usePMCommand } from "./projectManagerApi";
import { usePMOperationKey } from "./PMVendorPanel";
import { PMExecutionTimingRecovery } from "./PMExecutionTimingRecovery";
import { PMWorkflowChecks, PMWorkflowDecisionForm, PMWorkflowQueries } from "./PMWorkflowForms";
import "./pm-workflow.css";

export type WorkflowAction = PMWorkflowCommand extends infer T ? T extends PMWorkflowCommand ? Omit<T, "expectedVersion" | "idempotencyKey" | "sourceToken"> : never : never;
export const stageDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
export type WorkflowSubmit = (action: WorkflowAction) => Promise<void>;

export function workflowStage(params: URLSearchParams): PMStageKey {
  if (params.get("detail") === "1" || params.has("assignment")) return "execution";
  const stage = params.get("stage");
  if (PM_STAGES.includes(stage as PMStageKey)) return stage as PMStageKey;
  if (["quality", "snagging"].includes(params.get("tab") ?? "")) return "quality";
  return "execution";
}

export function PMWorkflow({ projectId, execution, quality }: { projectId: string; execution: ReactNode; quality: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const stage = workflowStage(params);
  const navigate = useLifecycleNavigation();
  const reset = useLifecycleDraftReset();
  const query = usePMQuery<PMWorkflowView>(pmPath(projectId, "workflow"));
  const command = usePMCommand();
  const operationKey = usePMOperationKey();
  const [error, setError] = useState<unknown>(null);
  const submit: WorkflowSubmit = async action => {
    if (!query.data || query.isFetching || query.isError) throw new Error("Refresh the workflow before saving.");
    const body = { ...action, expectedVersion: query.data.version, sourceToken: query.data.sourceToken };
    setError(null);
    try { await command.mutateAsync({ projectId, path: "workflow", body: { ...body, idempotencyKey: operationKey(body) } }); }
    catch (cause) { setError(cause); throw cause; }
  };
  function select(next: PMStageKey) {
    navigate(() => setParams(current => {
      const result = new URLSearchParams(current); result.set("stage", next);
      for (const key of ["detail", "entity", "locate", "tabOffset", "assignment", "inspectionTask", "inspectionScope", "inspectionSchedule", "query"]) result.delete(key);
      if (next === "quality") result.set("tab", "quality"); else if (next === "execution") result.set("tab", "site"); else result.delete("tab");
      return result;
    }));
  }
  return <div className="pm-workflow">
    <nav className="pm-workflow__tabs" aria-label="Project workflow stages">{PM_STAGES.map((key, index) => <button key={key} type="button" aria-current={key === stage ? "step" : undefined} onClick={() => select(key)}>
      <span className="pm-workflow__number">0{index + 1}</span><span>{PM_STAGE_LABELS[key]}<small>{query.data?.plan?.stages.find(row => row.key === key)?.days ?? "—"} working days</small></span>
    </button>)}</nav>
    <PMQueryState query={query}>{view => <>
      {view.allowedActions.includes("recover_execution_timing") ? <PMExecutionTimingRecovery key={projectId} view={view} submit={submit} disabled={query.isFetching || query.isError || command.isPending} /> : null}
      <PMWorkflowTimeline view={view} disabled={query.isFetching || query.isError || command.isPending} submit={submit} />
      {view.historical ? <p className="pm-message">Historical project. Unrecorded stages do not change its existing completion history.</p> : null}
      {error ? <p role="alert">{pmError(error)}</p> : null}
      <section className="pm-workflow__stage" aria-label={PM_STAGE_LABELS[stage]}>
        <header className="pm-section-heading"><h2>{PM_STAGE_LABELS[stage]}</h2><PMBadge value={view.stages.find(row => row.key === stage)?.status ?? "not_started"} /></header>
        {view.plan?.stages.filter(row => row.key === stage).map(row => <p className="pm-meta" key={row.key}>{row.days} working days · {stageDate(row.startDate)} to {stageDate(row.endDate)} · Actual progress {view.stages.find(item => item.key === stage)?.progress ?? "unavailable"}{view.stages.find(item => item.key === stage)?.progress != null ? "%" : ""}</p>)}
        {view.stages.find(row => row.key === stage)?.actualCompletedAt ? <p className="pm-meta">Completed {pmDate(view.stages.find(row => row.key === stage)!.actualCompletedAt)}</p> : null}
        {view.stages.find(row => row.key === stage)?.blockers.length ? <ul className="pm-workflow__blockers">{view.stages.find(row => row.key === stage)!.blockers.map((text, i) => <li key={i}>{text}</li>)}</ul> : null}
        <div key={`${projectId}:${stage}:${reset}`}>
          {stage === "handover" ? <Handover view={view} submit={submit} disabled={query.isError || query.isFetching || command.isPending} /> : null}
          {stage === "mobilization" ? <><PMWorkflowChecks view={view} sections={["inspection", "mobilization"]} submit={submit} disabled={query.isError || query.isFetching || command.isPending} /><PMWorkflowDecisionForm view={view} action="acknowledge_readiness" submit={submit} disabled={query.isError || query.isFetching || command.isPending} /></> : null}
          {stage === "execution" ? <PMWorkflowQueries view={view} submit={submit} disabled={query.isError || query.isFetching || command.isPending} /> : null}
          {stage === "quality" ? <><PMWorkflowChecks view={view} sections={["quality"]} submit={submit} disabled={query.isError || query.isFetching || command.isPending} /><PMWorkflowDecisionForm view={view} action="sign_off" submit={submit} disabled={query.isError || query.isFetching || command.isPending} /><ol className="pm-workflow__approvals">{view.approvals.map(row => <li key={row.role}>{row.role.replaceAll("_", " ")} · {row.completed ? "Completed" : row.enabled ? "Available when checks are complete" : "Future stage"}</li>)}</ol></> : null}
        </div>
      </section>
      <details className="pm-disclosure"><summary>Workflow history</summary><ol>{view.history.map(row => <li key={row.id}>{row.action.replaceAll("_", " ")} · {row.actorName} · {new Date(row.at).toLocaleString()}{row.reason ? <p>{row.reason}</p> : null}</li>)}</ol></details>
    </>}</PMQueryState>
    {/* Existing operational views remain usable if new stage metadata cannot load. */}
    {stage === "execution" ? execution : stage === "quality" ? quality : null}
  </div>;
}

function PMWorkflowTimeline({ view, submit, disabled }: { view: PMWorkflowView; submit: WorkflowSubmit; disabled: boolean }) {
  const [editing, setEditing] = useState(false);
  const navigate = useLifecycleNavigation();
  const reset = useLifecycleDraftReset();
  const [expanded, setExpanded] = useState(() => !window.matchMedia?.("(max-width: 600px)").matches);
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 600px)");
    if (!media) return;
    const resize = () => setExpanded(!media.matches);
    media.addEventListener?.("change", resize);
    return () => media.removeEventListener?.("change", resize);
  }, []);
  return <section className="pm-workflow__timeline" aria-label="Project stage timeline">
    <div className="pm-section-heading"><div><h2>Project timeline</h2><p>{view.plan ? `${view.plan.totalDays} working days · plan revision ${view.plan.revision}` : "Stage plan not recorded"}</p></div>{view.allowedActions.includes("revise_schedule") ? <Button size="compact" variant="secondary" disabled={disabled} onClick={() => navigate(() => setEditing(value => !value))}>{editing ? "Close schedule editor" : view.plan ? "Revise stage plan" : "Set stage plan"}</Button> : null}</div>
    {view.plan ? <><div className="pm-workflow__allocation" aria-label="Working-day allocation">{view.plan.stages.map(row => <span key={row.key} style={{ flexGrow: row.days }} title={`${PM_STAGE_LABELS[row.key]}: ${row.days} days (${row.percentage}%)`} />)}</div><details className="pm-workflow__timeline-details" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}><summary>Stage dates and progress</summary><div className="pm-workflow__timeline-rows">{view.plan.stages.map(row => { const state = view.stages.find(item => item.key === row.key); return <div className="pm-workflow__timeline-row" key={row.key}>
      <strong>{PM_STAGE_LABELS[row.key]}</strong><span>{row.days} days · {row.percentage}%</span><span>{stageDate(row.startDate)} to {stageDate(row.endDate)}</span><div><label>Actual {state?.progress == null ? "unavailable" : `${state.progress}%`}{state?.progress != null ? <progress max={100} value={state.progress} aria-label={`${PM_STAGE_LABELS[row.key]} actual progress`} /> : null}</label><small>Elapsed planned time: {state?.plannedProgress ?? 0}%{state?.overdueDays ? ` · ${state.overdueDays} working days overdue` : ""}</small></div>
    </div>; })}</div><p className="pm-meta">{view.plan.calendar.timezone} · Calendar revision {view.plan.calendar.version}. Dates include working days only.{view.plan.requestedStartDate !== view.plan.effectiveStartDate ? ` Requested start ${view.plan.requestedStartDate}; first working date ${view.plan.effectiveStartDate}.` : ""}</p></details></> : <p>{view.executionDeadline?.calculation?.state === "awaiting_start" ? "The estimated execution duration is available. Start execution before recording the stage plan and its dates." : view.executionDurationEstimate ? "The current duration estimate does not establish an approved stage plan. Review the original execution timeline before recording the plan." : "Save a plan using the approved execution duration. Missing source information must be reviewed first."}</p>}
    {view.deadlineWarnings.map((warning, i) => <p key={i} className="pm-message">{warning}</p>)}
    {editing ? <ScheduleForm key={reset} view={view} submit={submit} disabled={disabled} onSaved={() => setEditing(false)} /> : null}
    {view.planHistory.length ? <details><summary>Previous plans</summary>{view.planHistory.map(plan => <p key={plan.id}>Revision {plan.revision}: {plan.totalDays} working days from {plan.effectiveStartDate} · {plan.reason}</p>)}</details> : null}
  </section>;
}

function ScheduleForm({ view, submit, disabled, onSaved }: { view: PMWorkflowView; submit: WorkflowSubmit; disabled: boolean; onSaved: () => void }) {
  const [baseline, setBaseline] = useState(() => ({ version: view.version, token: view.sourceToken, calendar: view.calendar.version, start: view.plan?.requestedStartDate ?? view.suggestedStartDate ?? "", days: String(view.plan?.totalDays ?? view.suggestedTotalDays ?? "") }));
  const [startDate, setStart] = useState(view.plan?.requestedStartDate ?? view.suggestedStartDate ?? "");
  const [days, setDays] = useState(String(view.plan?.totalDays ?? view.suggestedTotalDays ?? ""));
  const [reason, setReason] = useState(""); const [error, setError] = useState<unknown>(null);
  const stale = baseline.version !== view.version || baseline.token !== view.sourceToken || baseline.calendar !== view.calendar.version;
  const dirty = Boolean(reason) || startDate !== baseline.start || days !== baseline.days;
  useMainLineDraft(dirty);
  function reload() { const start = view.plan?.requestedStartDate ?? view.suggestedStartDate ?? "", nextDays = String(view.plan?.totalDays ?? view.suggestedTotalDays ?? ""); setBaseline({ version: view.version, token: view.sourceToken, calendar: view.calendar.version, start, days: nextDays }); setStart(start); setDays(nextDays); setReason(""); setError(null); }
  return <form className="pm-form pm-workflow__form" onSubmit={async event => { event.preventDefault(); if (disabled || stale) return; try { await submit({ action: "revise_schedule", startDate, totalDays: Number(days), calendarVersion: baseline.calendar, reason }); onSaved(); } catch (cause) { setError(cause); } }}>
    {stale ? <p role="alert">The plan or its source changed. Your draft is retained. <Button type="button" variant="secondary" onClick={reload}>Discard draft and review latest plan</Button></p> : null}
    <label>Planned execution start<input type="date" required readOnly={!view.plan} value={startDate} onChange={e => setStart(e.target.value)} /></label><label>Total working days<input type="number" min={6} max={view.executionDeadline?.calculation?.maximumExecutionWorkdays ?? 5840} step={1} required readOnly={!view.plan} value={days} onChange={e => setDays(e.target.value)} /></label>
    <label>Reason for this plan<textarea minLength={3} maxLength={2000} required value={reason} onChange={e => setReason(e.target.value)} /></label><p>Uses calendar revision {baseline.calendar}. {view.plan ? "Recorded actual dates and original execution deadlines remain in history." : "The first plan uses saved execution timing; subsequent revisions can change planned dates."}</p>{error ? <p role="alert">{pmError(error)}</p> : null}<Button type="submit" disabled={disabled || stale}>Save stage plan</Button>
  </form>;
}

function Handover({ view, submit, disabled }: { view: PMWorkflowView; submit: WorkflowSubmit; disabled: boolean }) {
  const [error, setError] = useState<unknown>(null);
  const handover = view.handover;
  async function download(href: string) { try { const file = await apiClient.getBlob(href); const url = URL.createObjectURL(file.blob); const link = document.createElement("a"); link.href = url; link.download = file.filename ?? "handover-document"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } catch (cause) { setError(cause); } }
  return <><p>{handover.submittedAt ? `Submission ${handover.submittedVersion} · ${handover.submittedBy} · ${pmDate(handover.submittedAt)}` : "Awaiting a complete Designer handover."}</p><p>Procurement receipt: {handover.procurementAcknowledgedAt ? `${handover.procurementAcknowledgedBy} · ${pmDate(handover.procurementAcknowledgedAt)}` : "Not acknowledged"}</p>
    <dl className="pm-workflow__handover">{handover.checks.map(check => <div key={check.id}><dt>{check.label}</dt><dd>{check.value}</dd></div>)}</dl>
    {handover.documents.length ? <section aria-label="Approved handover documents"><h3>Approved documents</h3>{handover.documents.map(doc => <Button key={`${doc.kind}:${doc.id}`} size="compact" variant="secondary" onClick={() => void download(doc.href)}>{doc.label}</Button>)}</section> : null}
    {handover.scope.length ? <details><summary>BOQ, scope and material specifications</summary><dl>{handover.scope.map(line => <div key={line.id}><dt>{line.label}</dt><dd>{line.detail}</dd></div>)}</dl></details> : null}
    {error ? <p role="alert">{pmError(error)}</p> : null}<PMWorkflowDecisionForm view={view} action="acknowledge_handover" submit={submit} disabled={disabled} />
  </>;
}
