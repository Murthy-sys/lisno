import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PM_QUERY_CATEGORIES, type PMWorkflowCheck, type PMWorkflowQuery, type PMWorkflowView } from "../../../../shared/projects/managerWorkflow";
import { Button } from "../../components/ui/Button";
import { useMainLineDraft, useLifecycleDraftReset, useLifecycleNavigation } from "../procurement/ProcurementMainLineContext";
import { PMBadge, PMEvidenceUpload, pmDate, pmLabel } from "./PMShared";
import { PMEvidenceLinks } from "./PMVendorPanel";
import { pmError, pmRecordId } from "./projectManagerApi";
import type { WorkflowSubmit } from "./PMWorkflow";

type Props = { view: PMWorkflowView; submit: WorkflowSubmit; disabled: boolean };
const sectionLabels = { inspection: "Site Inspection & Assessment", mobilization: "Mobilization Checklist", quality: "Final Main Line quality checks" };
const stamp = (view: PMWorkflowView) => `${view.version}:${view.sourceToken}`;
function Changed({ onReload }: { onReload: () => void }) {
  return <p role="alert">The workflow changed while you were editing. Your draft is retained. <Button type="button" variant="secondary" size="compact" onClick={onReload}>Discard draft and load current values</Button></p>;
}

export function PMWorkflowChecks(props: Props & { sections: PMWorkflowCheck["section"][] }) {
  const reset = useLifecycleDraftReset();
  return <ChecklistEditor key={`${props.view.projectId}:${props.sections.join()}:${reset}`} {...props} />;
}
function ChecklistEditor({ view, submit, disabled, sections }: Props & { sections: PMWorkflowCheck["section"][] }) {
  const source = view.checks.filter(check => sections.includes(check.section));
  const [draft, setDraft] = useState<{ source: string; checks: PMWorkflowCheck[] } | null>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const [generation, setGeneration] = useState(0);
  const checks = draft?.checks ?? source;
  const changed = draft !== null && draft.source !== stamp(view);
  const blocked = disabled || saving || uploading.length > 0 || changed || !view.allowedActions.includes("save_checks");
  useMainLineDraft(draft !== null, saving || uploading.length > 0);
  function edit(id: string, patch: Partial<PMWorkflowCheck>) { setDraft(current => ({ source: current?.source ?? stamp(view), checks: (current?.checks ?? source).map(check => check.id === id ? { ...check, ...patch } : check) })); setMessage(""); }
  return <form className="pm-form pm-workflow__checks" onSubmit={async event => {
    event.preventDefault(); if (blocked || !draft) return;
    setSaving(true); setError(null);
    try {
      const answers = checks.filter((check): check is PMWorkflowCheck & { answer: "pass" | "fail" } => {
        const previous = source.find(row => row.id === check.id);
        return check.answer !== null && (check.answer !== previous?.answer || check.remarks !== previous?.remarks || JSON.stringify(check.evidenceIds) !== JSON.stringify(previous?.evidenceIds));
      }).map(({ id, answer, remarks, evidenceIds }) => ({ id, answer, remarks, evidenceIds }));
      if (!answers.length) throw new Error("Record at least one checklist answer.");
      await submit({ action: "save_checks", answers }); setDraft(null); setGeneration(value => value + 1); setMessage("Checklist saved.");
    } catch (cause) { setError(cause); } finally { setSaving(false); }
  }}>
    {changed ? <Changed onReload={() => { setDraft(null); setGeneration(value => value + 1); setError(null); }} /> : null}
    {sections.map(section => <fieldset key={section} disabled={disabled || saving || changed || !view.allowedActions.includes("save_checks")}><legend>{sectionLabels[section]}</legend>
      {!checks.some(check => check.section === section) ? <p>No current checklist is available for this section.</p> : checks.filter(check => check.section === section).map(check => <details className="pm-workflow__check" key={check.id}>
        <summary>{check.label} · {check.answer === "pass" ? "Completed" : check.answer === "fail" ? "Needs attention" : "Not recorded"}</summary>
        <label>{check.label}{check.required ? " (required)" : ""}<select value={check.answer ?? ""} onChange={event => edit(check.id, { answer: event.target.value as "pass" | "fail" })}>
          <option value="" disabled>Not recorded</option><option value="pass">Completed / pass</option><option value="fail">Needs attention / fail</option>
        </select></label>
        <label>Remarks for {check.label}<textarea maxLength={2000} rows={2} value={check.remarks} onChange={event => edit(check.id, { remarks: event.target.value })} /></label>
        <PMEvidenceLinks projectId={view.projectId} ids={check.evidenceIds} />
        <PMEvidenceUpload key={`${check.id}:${generation}:${check.recordedAt ?? "new"}`} projectId={view.projectId} entityId={check.id} existingIds={check.evidenceIds} disabled={disabled || saving || changed} onChange={ids => edit(check.id, { evidenceIds: ids })} onBusyChange={busy => setUploading(current => busy ? [...new Set([...current, check.id])] : current.filter(id => id !== check.id))} />
        {check.recordedAt ? <small>Recorded {pmDate(check.recordedAt)}</small> : null}
      </details>)}
    </fieldset>)}
    {error ? <p role="alert">{pmError(error)}</p> : null}{message ? <p role="status">{message}</p> : null}
    <Button type="submit" disabled={blocked || !draft} busy={saving}>Save checklist</Button>
  </form>;
}

type DecisionAction = "acknowledge_handover" | "acknowledge_readiness" | "sign_off";
export function PMWorkflowDecisionForm(props: Props & { action: DecisionAction }) {
  const reset = useLifecycleDraftReset();
  return <DecisionForm key={`${props.view.projectId}:${props.action}:${reset}`} {...props} />;
}
function DecisionForm({ view, submit, disabled, action }: Props & { action: DecisionAction }) {
  const decision = action === "acknowledge_handover" ? view.handover.acknowledgement : action === "acknowledge_readiness" ? view.readiness : view.signoff;
  const label = action === "acknowledge_handover" ? "Acknowledge design handover" : action === "acknowledge_readiness" ? "Acknowledge site readiness" : "Complete Project Manager sign-off";
  const [comments, setComments] = useState(""); const [evidenceIds, setEvidence] = useState<string[]>([]);
  const [baseline, setBaseline] = useState<string | null>(null); const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<unknown>(null); const [message, setMessage] = useState(""); const [generation, setGeneration] = useState(0);
  const changed = baseline !== null && baseline !== stamp(view);
  const blocked = disabled || busy || uploading || changed || !view.allowedActions.includes(action);
  useMainLineDraft(Boolean(comments || evidenceIds.length || confirmed), busy || uploading);
  const touch = () => setBaseline(value => value ?? stamp(view));
  const reset = () => { setComments(""); setEvidence([]); setConfirmed(false); setBaseline(null); setError(null); setGeneration(value => value + 1); };
  return <section className="pm-workflow__decision" aria-label={label}>
    {decision ? <p>Recorded by {decision.actorName} · {new Date(decision.at).toLocaleString()}{decision.comments ? ` · ${decision.comments}` : ""}</p> : null}
    {decision ? <PMEvidenceLinks projectId={view.projectId} ids={decision.evidenceIds} /> : null}
    {!view.allowedActions.includes(action) ? <p>{decision ? "The recorded decision remains in workflow history." : "Complete the required stage conditions before recording this decision."}</p> : <form className="pm-form" onSubmit={async event => {
      event.preventDefault(); if (blocked || !confirmed) return; setBusy(true); setError(null);
      try { await submit(action === "acknowledge_handover" ? { action, comments } : { action, comments, evidenceIds }); reset(); setMessage("Decision recorded."); } catch (cause) { setError(cause); } finally { setBusy(false); }
    }}>
      {changed ? <Changed onReload={reset} /> : null}
      <label>{action === "acknowledge_handover" ? "Acknowledgement comments" : "Sign-off comments"}<textarea required={action !== "acknowledge_handover"} minLength={action !== "acknowledge_handover" ? 3 : undefined} maxLength={2000} value={comments} onChange={event => { touch(); setComments(event.target.value); }} disabled={disabled || busy} /></label>
      {action !== "acknowledge_handover" ? <PMEvidenceUpload key={generation} projectId={view.projectId} entityId={`${view.projectId}:${action === "sign_off" ? "signoff" : "readiness"}`} existingIds={evidenceIds} disabled={blocked} onChange={ids => { touch(); setEvidence(ids); }} onBusyChange={setUploading} /> : null}
      <label><input type="checkbox" checked={confirmed} disabled={blocked} onChange={event => { touch(); setConfirmed(event.target.checked); }} />{action === "acknowledge_handover" ? "I reviewed the submitted handover and its approved documents." : action === "acknowledge_readiness" ? "I confirm the site is ready for work." : "I reviewed final quality checks and verified the outstanding snag status."}</label>
      <Button type="submit" disabled={blocked || !confirmed} busy={busy}>{label}</Button>
    </form>}
    {error ? <p role="alert">{pmError(error)}</p> : null}{message ? <p role="status">{message}</p> : null}
  </section>;
}

export function PMWorkflowQueries(props: Props) {
  const reset = useLifecycleDraftReset();
  const [params] = useSearchParams();
  const target = params.get("query");
  const [creating, setCreating] = useState(false);
  return <section className="pm-workflow__queries" aria-label="Execution queries and dependencies"><div className="pm-section-heading"><h3>Queries & dependencies</h3>{props.view.allowedActions.includes("create_query") && !creating ? <Button type="button" disabled={props.disabled} onClick={() => setCreating(true)}>Raise query</Button> : null}</div>
    {target && !props.view.queries.some(query => query.id === target) ? <p role="status">The requested query is no longer available in this project workflow.</p> : null}
    {creating ? <QueryCreate key={`${props.view.projectId}:${reset}`} {...props} onSaved={() => setCreating(false)} /> : null}
    {!props.view.queries.length ? <p>No execution queries recorded.</p> : props.view.queries.map(query => <QueryRecord key={`${query.id}:${reset}`} {...props} query={query} targeted={target === query.id} />)}
  </section>;
}
function QueryCreate({ view, submit, disabled, onSaved }: Props & { onSaved: () => void }) {
  const navigate = useLifecycleNavigation();
  const [id] = useState(() => pmRecordId("query")); const [baseline, setBaseline] = useState(stamp(view));
  const [title, setTitle] = useState(""); const [description, setDescription] = useState("");
  const [category, setCategory] = useState<PMWorkflowQuery["category"]>("site_technical"); const [priority, setPriority] = useState<PMWorkflowQuery["priority"]>("normal");
  const [assignedToId, setOwner] = useState(""); const [mandatory, setMandatory] = useState(true);
  const [evidenceIds, setEvidence] = useState<string[]>([]); const [dependencyIds, setDependencies] = useState<string[]>([]); const [sourceId, setSource] = useState("");
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false); const [error, setError] = useState<unknown>(null);
  const dirty = Boolean(title || description || assignedToId || evidenceIds.length || dependencyIds.length || sourceId);
  const changed = dirty && baseline !== stamp(view);
  const blocked = disabled || busy || uploading || changed || !view.allowedActions.includes("create_query");
  useMainLineDraft(dirty, busy || uploading);
  return <form className="pm-form pm-workflow__form" aria-label="Raise execution query" onSubmit={async event => {
    event.preventDefault(); if (blocked) return; setBusy(true); setError(null);
    try { await submit({ action: "create_query", recordId: id, title, description, category, assignedToId, priority, mandatory, evidenceIds, dependencyIds, sourceId: sourceId || null }); onSaved(); } catch (cause) { setError(cause); } finally { setBusy(false); }
  }}>
    {changed ? <p role="alert">The workflow changed. Review current records, then <Button type="button" size="compact" onClick={() => setBaseline(stamp(view))}>Keep draft and review against current workflow</Button></p> : null}
    <label>Query title<input required maxLength={300} value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>Description<textarea required minLength={3} maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} /></label>
    <label>Category<select value={category} onChange={e => setCategory(e.target.value as PMWorkflowQuery["category"])}>{PM_QUERY_CATEGORIES.map(value => <option key={value} value={value}>{pmLabel(value)}</option>)}</select></label>
    <label>Assigned to<select required value={assignedToId} onChange={e => setOwner(e.target.value)}><option value="">Choose a project member</option>{view.people.map(person => <option key={person.id} value={person.id}>{person.name} · {pmLabel(person.role)}</option>)}</select></label>
    <label>Priority<select value={priority} onChange={e => setPriority(e.target.value as PMWorkflowQuery["priority"])}>{["low", "normal", "high", "critical"].map(value => <option key={value}>{value}</option>)}</select></label>
    <label><input type="checkbox" checked={mandatory} onChange={e => setMandatory(e.target.checked)} />Required before stage completion</label>
    <label>Related Main Line<select value={sourceId} onChange={e => setSource(e.target.value)}><option value="">Project-wide query</option>{view.handover.scope.map(line => <option key={line.id} value={line.id}>{line.label}</option>)}</select></label>
    {view.queries.length ? <fieldset><legend>Required query dependencies</legend>{view.queries.map(query => <label key={query.id}><input type="checkbox" checked={dependencyIds.includes(query.id)} onChange={e => setDependencies(ids => e.target.checked ? [...ids, query.id] : ids.filter(value => value !== query.id))} />{query.title}</label>)}</fieldset> : null}
    <PMEvidenceUpload projectId={view.projectId} entityId={id} disabled={blocked} onChange={setEvidence} onBusyChange={setUploading} />
    {error ? <p role="alert">{pmError(error)}</p> : null}<div className="pm-actions"><Button type="submit" disabled={blocked} busy={busy}>Create query</Button><Button type="button" variant="secondary" disabled={busy || uploading} onClick={() => navigate(onSaved)}>Cancel</Button></div>
  </form>;
}
function QueryRecord({ view, query, submit, disabled, targeted }: Props & { query: PMWorkflowQuery; targeted: boolean }) {
  const navigate = useLifecycleNavigation();
  const element = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!targeted) return;
    element.current?.scrollIntoView?.({ block: "center" });
    element.current?.focus({ preventScroll: true });
  }, [targeted, query.id]);
  const [editing, setEditing] = useState(false); const [status, setStatus] = useState(query.status); const [owner, setOwner] = useState(query.assignedToId);
  const [remarks, setRemarks] = useState(""); const [evidence, setEvidence] = useState(query.evidenceIds); const [baseline, setBaseline] = useState(stamp(view));
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false); const [error, setError] = useState<unknown>(null);
  const changed = editing && baseline !== stamp(view); const blocked = disabled || busy || uploading || changed || !view.allowedActions.includes("act_query");
  useMainLineDraft(editing && Boolean(remarks || status !== query.status || owner !== query.assignedToId || evidence.length !== query.evidenceIds.length), busy || uploading);
  const person = (id: string) => view.people.find(row => row.id === id)?.name ?? "Project member unavailable";
  return <article ref={element} id={`pm-query-${query.id}`} className="pm-record" tabIndex={targeted ? -1 : undefined} data-targeted={targeted || undefined} aria-label={query.title}><header className="pm-record__head"><h4>{query.title}</h4><PMBadge value={query.status} /></header><p>{query.description}</p><p>{pmLabel(query.category)} · {pmLabel(query.priority)} priority · {query.mandatory ? "Mandatory" : "Optional"}</p><p>Raised by {person(query.raisedById)} · Assigned to {person(query.assignedToId)}</p><p>Created {pmDate(query.createdAt)}{query.resolvedAt ? ` · Resolved ${pmDate(query.resolvedAt)}` : ""}</p>
    {query.resolutionRemarks ? <p>{query.resolutionRemarks}</p> : null}{query.dependencyIds.length ? <p>Depends on: {query.dependencyIds.map(id => view.queries.find(row => row.id === id)?.title ?? "Unavailable dependency").join(", ")}</p> : null}<PMEvidenceLinks projectId={view.projectId} ids={query.evidenceIds} />
    {!editing && view.allowedActions.includes("act_query") ? <Button type="button" size="compact" variant="secondary" disabled={disabled} onClick={() => { setEditing(true); setBaseline(stamp(view)); setStatus(query.status); setOwner(query.assignedToId); setEvidence(query.evidenceIds); }}>Update query: {query.title}</Button> : null}
    {editing ? <form className="pm-form" aria-label={`Update ${query.title}`} onSubmit={async event => { event.preventDefault(); if (blocked) return; setBusy(true); setError(null); try { await submit({ action: "act_query", queryId: query.id, queryVersion: query.version, status, remarks, assignedToId: owner, evidenceIds: evidence }); setEditing(false); setRemarks(""); } catch (cause) { setError(cause); } finally { setBusy(false); } }}>
      {changed ? <Changed onReload={() => { setEditing(false); setRemarks(""); setError(null); }} /> : null}
      <label>Query status<select value={status} onChange={e => setStatus(e.target.value as PMWorkflowQuery["status"])}><option value="open">Open / reopen</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Formally closed</option></select></label>
      <label>Assigned to<select value={owner} onChange={e => setOwner(e.target.value)}>{view.people.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Resolution / update remarks<textarea required minLength={3} maxLength={2000} value={remarks} onChange={e => setRemarks(e.target.value)} /></label>
      <PMEvidenceUpload projectId={view.projectId} entityId={query.id} existingIds={evidence} disabled={blocked} onChange={setEvidence} onBusyChange={setUploading} />
      {error ? <p role="alert">{pmError(error)}</p> : null}<div className="pm-actions"><Button type="submit" disabled={blocked} busy={busy}>Save query update</Button><Button type="button" variant="secondary" disabled={busy || uploading} onClick={() => navigate(() => { setEditing(false); setRemarks(""); setError(null); })}>Cancel update</Button></div>
    </form> : null}
  </article>;
}
