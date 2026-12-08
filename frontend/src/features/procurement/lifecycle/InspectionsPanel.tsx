import { MaterialVerificationPanel } from "./MaterialVerificationPanel";
import { useId, useRef, useState, type ReactNode } from "react";
import { SidebarIcon } from "../../../components/layout/SidebarIcon";
import { Button } from "../../../components/ui/Button";
import { Field, Select, Textarea } from "../../../components/ui/Field";
import { lifecycleApi, type LifecycleSummary, type ProcurementInspectionPage, type ProcurementInspectionVisit } from "./lifecycleApi";
import { Blockers, EvidenceField, isoInputDate, lifecycleDate, LifecycleHistoryList, localInputDate, MutationNotice, newRecordId, Pager, ReadEvidence, ReadState, TargetRecord, useLifecycleQuery, useLifecycleWrite, type LifecyclePanelProps } from "./LifecycleShared";
import { DelayFields, type DelayDraft } from "./DelayFields";

function InspectionPlanForm({ data, onClose, ...props }: LifecyclePanelProps & { data: ProcurementInspectionPage; onClose: () => void }) {
  const [count, setCount] = useState<2 | 3>(data.plan?.count ?? data.requiredCount as 2 | 3); const [version] = useState(data.plan?.version ?? 0); const [source] = useState(data.sourceDigest); const [reason, setReason] = useState("");
  const [windows, setWindows] = useState(() => Array.from({ length: 3 }, (_, index) => { const slot = data.plan?.slots[index]; return { id: slot?.id ?? newRecordId("slot"), startsAt: slot ? localInputDate(slot.startsAt) : "", endsAt: slot ? localInputDate(slot.endsAt) : "", complete: Boolean(slot?.visitId) }; }));
  const command = useLifecycleWrite(value => lifecycleApi(props.projectId, props.audience).planInspections(value), onClose);
  const stale = props.disabled || source !== data.sourceDigest || version !== (data.plan?.version ?? 0);
  return <form className="lc-form" onSubmit={event => { event.preventDefault(); command.mutate({ expectedVersion: version, sourceDigest: source, count, windows: windows.slice(0, count).map(window => { const original = data.plan?.slots.find(slot => slot.id === window.id); return { id: window.id, startsAt: original && localInputDate(original.startsAt) === window.startsAt ? original.startsAt : isoInputDate(window.startsAt), endsAt: original && localInputDate(original.endsAt) === window.endsAt ? original.endsAt : isoInputDate(window.endsAt) }; }), reason }); }}><fieldset disabled={stale || command.isPending}><legend>{data.plan ? "Review inspection plan" : "Plan project inspections"}</legend><p>Choose non-overlapping windows. Lisno chooses a random time in each window and retains it. Completed visits and original dates remain in history.</p><label>Required project visits<select value={count} onChange={event => setCount(Number(event.target.value) as 2 | 3)}><option value={2} disabled={data.completedCount > 0 && data.plan?.count === 3}>2 visits</option><option value={3}>3 visits</option></select></label>
    {windows.slice(0, count).map((window, index) => <fieldset key={window.id} disabled={window.complete}><legend>Visit {index + 1} window{window.complete ? " · already completed" : ""}</legend><div className="lc-fields"><label>Starts at<input type="datetime-local" required value={window.startsAt} onChange={event => setWindows(current => current.map((item, i) => i === index ? { ...item, startsAt: event.target.value } : item))} /></label><label>Ends at<input type="datetime-local" required value={window.endsAt} onChange={event => setWindows(current => current.map((item, i) => i === index ? { ...item, endsAt: event.target.value } : item))} /></label></div></fieldset>)}
    <label>Plan or reschedule reason<textarea required minLength={3} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label><Button type="submit" busy={command.isPending}>Save inspection plan</Button></fieldset>{stale ? <p role="alert">This plan changed. Reopen it to review current dates.</p> : null}<MutationNotice error={command.error} /><Button variant="quiet" onClick={onClose}>Close plan</Button></form>;
}
interface FindingDraft { id: string; itemId: string; title: string; note: string; ownerId: string; dueAt: string; }
export function InspectionForm({ data, summary, visit, recurring, embedded, onClose, ...props }: LifecyclePanelProps & { data: ProcurementInspectionPage; summary: LifecycleSummary; visit?: ProcurementInspectionVisit; recurring?: boolean; embedded?: boolean; onClose: () => void }) {
  const [recordId] = useState(() => newRecordId(visit ? "inspection-correction" : "inspection")); const [version] = useState(visit?.revision ?? data.plan?.version ?? 0); const [source] = useState(data.sourceDigest);
  const [scheduleVersion] = useState(recurring ? data.schedule?.version : undefined);
  const [taskId] = useState(recurring ? data.schedule?.nextTask?.id : undefined);
  const [slotId, setSlotId] = useState(visit?.slotId ?? (recurring ? "" : data.plan?.slots.find(slot => !slot.visitId)?.id ?? "")); const [inspectedAt, setInspectedAt] = useState(localInputDate(visit?.inspectedAt ?? new Date().toISOString()));
  const [itemIds, setItemIds] = useState<string[]>(visit?.itemIds ?? []); const [notes, setNotes] = useState(visit?.notes ?? ""); const [reason, setReason] = useState("");
  const [delay, setDelay] = useState<DelayDraft>({ delayed: visit?.delayed ?? false, delayReason: visit?.delayReason ?? "", responsibleParty: visit?.responsibleParty ?? "", recoveryAction: visit?.recoveryAction ?? "", recoveryDate: visit?.recoveryDate ?? "" });
  const [uploading, setUploading] = useState(false);
  const [evidenceIds, setEvidenceIds] = useState<string[]>([]); const [findings, setFindings] = useState<FindingDraft[]>([]);
  const api = lifecycleApi(props.projectId, props.audience); const command = useLifecycleWrite(value => visit ? api.correctInspection(visit.id, value) : api.recordInspection(value), onClose);
  const changed = source !== data.sourceDigest || (!visit && version !== (data.plan?.version ?? 0)) ||
    (recurring && (!taskId || scheduleVersion !== data.schedule?.version || taskId !== data.schedule?.nextTask?.id || !data.allowedActions.includes("record_scheduled")));
  const stale = props.disabled || changed;
  const pmPresentation = Boolean(embedded && props.audience === "pm");
  const selectedItems = summary.source.items.filter(item => itemIds.includes(item.id));
  const contextItem = selectedItems.length === 1 ? selectedItems[0] : undefined;
  const icon = (name: "access" | "projects" | "estimates" | "people" | "calendar" | "layers") => <span className="lc-pm-icon">{name === "calendar" ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 2v6M17 2v6M3 10h18" /></svg> : name === "layers" ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="m3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5" /></svg> : <SidebarIcon destination="/project-manager" name={name} />}</span>;
  const editFinding = (id: string, patch: Partial<FindingDraft>) => setFindings(current => current.map(finding => finding.id === id ? { ...finding, ...patch } : finding));
  return <form className={`lc-form${pmPresentation ? " lc-pm-inspection-form" : ""}`} onSubmit={event => { event.preventDefault(); if (stale || command.isPending || uploading) return; command.mutate({ expectedVersion: version, sourceDigest: source, ...(visit ? { correctionId: recordId, reason } : { visitId: recordId, slotId: slotId || null }), ...(taskId ? { taskId, scheduleVersion } : {}), inspectedAt: visit?.inspectedAt ?? isoInputDate(inspectedAt), itemIds, notes, delayed: delay.delayed, delayReason: delay.delayed ? delay.delayReason : null, responsibleParty: delay.delayed ? delay.responsibleParty : null, recoveryAction: delay.delayed ? delay.recoveryAction : null, recoveryDate: delay.delayed ? delay.recoveryDate : null, evidenceIds,
    findings: findings.map(finding => ({ ...finding, itemId: finding.itemId || null, dueAt: isoInputDate(finding.dueAt), evidenceIds })) }); }}><fieldset disabled={stale || command.isPending}><legend className={pmPresentation ? "sr-only" : undefined}>{visit ? "Append inspection correction" : "Record physical inspection"}</legend>{pmPresentation ? <header className="lc-pm-inspection-heading">{icon("access")}<div><h3>Project Inspection</h3><p>One visit may cover several vendors and items. The visit counts once for the project; any findings remain open until verified.</p></div>{selectedItems.length ? <div className="lc-pm-inspection-context">{icon("projects")}<span>{contextItem ? <><strong>{contextItem.roomName} · {contextItem.vendorName}</strong><small>{contextItem.itemName}</small></> : <strong>{selectedItems.length} items selected</strong>}</span></div> : null}</header> : null}{!pmPresentation ? <p>One visit may cover several vendors and items. The visit counts once for the project; any findings remain open until verified.</p> : null}<div className={pmPresentation ? "lc-fields lc-pm-time-band" : "lc-fields"}>{pmPresentation ? icon("calendar") : null}{!visit && props.audience !== "pm" ? <label>Planned visit<select value={slotId} onChange={event => setSlotId(event.target.value)}><option value="">{recurring ? "Do not count toward a planned visit" : "Additional corrective visit"}</option>{data.plan?.slots.map((slot, index) => <option key={slot.id} value={slot.id} disabled={Boolean(slot.visitId)}>Visit {index + 1} · {lifecycleDate(slot.plannedAt, summary.state?.policy.timezone)}{slot.visitId ? " · recorded" : ""}</option>)}</select></label> : null}<label><span>Actual inspection time</span><input type="datetime-local" required disabled={Boolean(visit)} value={inspectedAt} onChange={event => setInspectedAt(event.target.value)} /></label></div>
    <div className={pmPresentation ? "lc-pm-inspection-columns" : undefined}><fieldset className="lc-item-selection"><legend>{pmPresentation ? icon("layers") : null}Items physically inspected</legend>{summary.source.items.map(item => <label className="lc-checkbox" key={item.id}><input type="checkbox" checked={itemIds.includes(item.id)} onChange={event => setItemIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /><span>{item.itemName}<small>{item.roomName} · {item.vendorName} · {item.priority ?? "Priority not set"}</small></span></label>)}</fieldset>
    <label className={pmPresentation ? "lc-pm-notes" : undefined}><span>{pmPresentation ? icon("estimates") : null}Inspection notes</span><textarea placeholder={pmPresentation ? "Add inspection notes…" : undefined} required maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label></div><DelayFields value={delay} onChange={setDelay} inspectionPresentation={pmPresentation} />
    {visit ? <p className="lc-muted">The original occurrence time and evidence remain in history. Attach evidence for this correction separately.</p> : null}<EvidenceField {...props} entityId={recordId} purpose="inspection" value={evidenceIds} onChange={setEvidenceIds} label={embedded ? "Inspection images (optional)" : undefined} inspectionPresentation={pmPresentation} onUploadingChange={setUploading} disabled={stale || command.isPending} />
    {findings.map((finding, index) => <fieldset key={finding.id}><legend>Corrective finding {index + 1}</legend><label>Title<input required maxLength={180} value={finding.title} onChange={event => editFinding(finding.id, { title: event.target.value })} /></label><label>Notes and corrective action<textarea required maxLength={2000} value={finding.note} onChange={event => editFinding(finding.id, { note: event.target.value })} /></label><div className="lc-fields"><label>Related inspected item<select value={finding.itemId} onChange={event => editFinding(finding.id, { itemId: event.target.value })}><option value="">Project-wide</option>{summary.source.items.filter(item => itemIds.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.itemName} · {item.roomName}</option>)}</select></label><label>Responsible person<select required value={finding.ownerId} onChange={event => editFinding(finding.id, { ownerId: event.target.value })}><option value="">Choose assigned person</option>{summary.findingOwners.map(person => <option key={person.id} value={person.id}>{person.name} · {person.role.replaceAll("_", " ")}</option>)}</select></label><label>Corrective action due<input type="datetime-local" required value={finding.dueAt} onChange={event => editFinding(finding.id, { dueAt: event.target.value })} /></label></div><Button variant="quiet" onClick={() => setFindings(current => current.filter(item => item.id !== finding.id))}>Remove finding {index + 1}</Button></fieldset>)}
    <div className={pmPresentation ? "lc-pm-inspection-footer" : undefined}><Button variant="secondary" leadingIcon={pmPresentation ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg> : undefined} disabled={findings.length >= 30 || !summary.findingOwners.length} onClick={() => setFindings(current => [...current, { id: newRecordId("finding"), itemId: "", title: "", note: "", ownerId: "", dueAt: "" }])}>Add corrective finding</Button>
    {visit ? <label>Correction reason<textarea required minLength={3} value={reason} onChange={event => setReason(event.target.value)} /></label> : null}<div className="lc-actions">{pmPresentation ? <Button variant="secondary" disabled={uploading || command.isPending} onClick={onClose}>Cancel</Button> : null}<Button type="submit" leadingIcon={pmPresentation ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 12 4 4L19 6" /></svg> : undefined} busy={command.isPending} disabled={!itemIds.length || uploading}>{visit ? "Submit inspection correction" : "Submit inspection"}</Button></div></div></fieldset>{changed ? <><p role="alert">The inspection source changed. Review the current plan and appointments before recording.</p>{embedded ? <Button variant="secondary" disabled={props.disabled || uploading} onClick={onClose}>Reload inspection form</Button> : null}</> : null}<MutationNotice error={command.error} />{!embedded ? <Button variant="quiet" disabled={uploading || command.isPending} onClick={onClose}>Close inspection</Button> : null}</form>;
}
function ScheduleForm({ data, onClose, ...props }: LifecyclePanelProps & { data: ProcurementInspectionPage; onClose: () => void }) {
  const id = useId();
  const [version] = useState(data.schedule?.version ?? 0);
  const [sourceDigest] = useState(data.sourceDigest);
  const [intervalDays, setIntervalDays] = useState<2 | 3>(data.schedule?.intervalDays ?? 2);
  const [ownerId] = useState(data.ownerChoices?.[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const save = useLifecycleWrite(value => lifecycleApi(props.projectId, props.audience).configureInspectionSchedule(value), onClose);
  const validOwner = data.ownerChoices?.some(owner => owner.id === ownerId);
  const stale = sourceDigest !== data.sourceDigest || version !== (data.schedule?.version ?? 0) ||
    Boolean(data.ownerChoices?.length && !validOwner);
  const locked = props.disabled || !data.allowedActions.includes("configure_schedule");
  return <form className="lc-form lc-inspection-schedule__form" onSubmit={event => {
    event.preventDefault();
    if (!stale && !locked && !save.isPending && validOwner) save.mutate({ expectedVersion: version, sourceDigest, intervalDays, ownerId, reason });
  }}><fieldset disabled={stale || locked || save.isPending}>
    <legend className="sr-only">Inspection schedule</legend>
    <div className="lc-inspection-schedule__controls">
      <Field id={`${id}-interval`} label="Inspection interval" required>
        {field => <Select {...field} value={intervalDays} onChange={event => setIntervalDays(event.target.value === "2" ? 2 : 3)}>
          <option value={2}>Every 2 days</option><option value={3}>Every 3 days</option>
        </Select>}
      </Field>
      <Field id={`${id}-owner`} label="Inspection owner" required>
        {field => <Select {...field} disabled value={validOwner ? ownerId : ""}>
          {!validOwner ? <option value="">Project Manager required</option> : null}
          {data.ownerChoices?.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
        </Select>}
      </Field>
      <ScheduleStatus data={data} />
    </div>
    <Field id={`${id}-reason`} label="Reason" required>
      {field => <Textarea {...field} minLength={3} maxLength={2000} placeholder="Enter reason for inspection (e.g. quality check, material verification)." value={reason} onChange={event => setReason(event.target.value)} />}
    </Field>
    <div className="lc-inspection-schedule__actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!validOwner}>Save</Button></div>
  </fieldset>
    {stale ? <p role="alert">The schedule changed. Your draft is retained. Load the current schedule before saving.</p> : null}
    <MutationNotice error={save.error} />
    {!data.ownerChoices?.length ? <p role="status">Assign an active Project Manager before saving the inspection schedule.</p> : null}
    {stale ? <Button variant="secondary" disabled={props.disabled} onClick={onClose}>Load current schedule</Button> : null}
  </form>;
}

const scheduleLabels = {
  pending_issue: "Starts when the first work order is issued",
  scheduled: "Scheduled",
  overdue: "Overdue",
  reassignment_required: "Inspection owner needs reassignment",
  completed: "Project completed"
};
const inspectionDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatInspectionDate = (date: string) => inspectionDate.format(new Date(date));

function VisitHistory({ legacy, total, children }: { legacy: boolean; total: number; children: ReactNode }) {
  if (legacy) return <><h4>Visit history</h4>{children}</>;
  return <details className="ui-expansion-panel lc-inspection-disclosure"><summary className="ui-expansion-trigger">Visit history<span className="lc-inspection-disclosure__meta">{total ? `${total} recorded` : "No physical inspection recorded yet."}</span></summary><div className="lc-inspection-disclosure__body">{children}</div></details>;
}

function ScheduleStatus({ data }: { data: ProcurementInspectionPage }) {
  return <div className="lc-inspection-schedule__status">
    <div><span>Next inspection</span><strong>{data.schedule?.nextTask ? <time dateTime={data.schedule.nextTask.dueDate}>{formatInspectionDate(data.schedule.nextTask.dueDate)}</time> : "Not scheduled"}</strong></div>
    <div><span>Status</span><strong className="lc-inspection-schedule__badge" data-state={data.schedule?.state}>{data.schedule ? scheduleLabels[data.schedule.state] : "Not scheduled"}</strong></div>
  </div>;
}

export function InspectionsPanel({ summary, scheduleDisabled, legacy = false, ...props }: LifecyclePanelProps & { summary: LifecycleSummary; scheduleDisabled?: boolean; legacy?: boolean }) {
  const [offset, setOffset] = useState(0);
  const [formRevision, setFormRevision] = useState(0);
  const [editing, setEditing] = useState<"plan" | "new" | ProcurementInspectionVisit | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const edit = (selection: typeof editing, button: HTMLElement) => { trigger.current = button; setEditing(selection); };
  const closeEditor = () => { setEditing(null); trigger.current?.focus(); };
  const query = useLifecycleQuery(props, "inspections", () => lifecycleApi(props.projectId, props.audience).inspections({ limit: 10, offset }), { offset });
  return <section className={`lc-inspections${legacy ? "" : " lc-inspections--compact"}`}>{legacy ? <h3>Planned project visits</h3> : null}{legacy && summary.materialVerificationAccess ? <MaterialVerificationPanel {...props} stage="before_delivery" mayRecord={summary.materialVerificationAccess.mayRecord} /> : null}<ReadState query={query}>{(data, stale) => {
    const latestVisit = data.visits.find(visit => visit.id === data.schedule?.latestVisitId);
    return <>
    {!legacy && data.schedule !== undefined ? <section className="lc-inspection-schedule">
      <header className="lc-inspection-schedule__heading"><span className="lc-inspection-schedule__icon"><SidebarIcon destination="" name="access" /></span><div><h3>Inspection Schedule</h3><p>Set inspection frequency, assign owner and track inspection history.</p></div></header>
      {data.allowedActions.includes("configure_schedule") || ((props.audience ?? "procurement") === "procurement" && !data.ownerChoices?.length && data.schedule?.state !== "completed") ? <ScheduleForm key={formRevision} {...props} data={data} disabled={scheduleDisabled || stale} onClose={() => setFormRevision(value => value + 1)} /> : null}
      {!data.allowedActions.includes("configure_schedule") && !((props.audience ?? "procurement") === "procurement" && !data.ownerChoices?.length && data.schedule?.state !== "completed") ? <ScheduleStatus data={data} /> : null}
      {data.schedule ? <dl className="lc-inspection-schedule__summary">
        <div><dt>Interval</dt><dd>Every {data.schedule.intervalDays} days</dd></div>
        <div><dt>Owner</dt><dd>{data.ownerChoices?.find(owner => owner.id === data.schedule?.ownerId)?.name ?? "Owner unavailable"}</dd></div>
        <div><dt>Next inspection</dt><dd>{data.schedule.nextTask ? <time dateTime={data.schedule.nextTask.dueDate}>{formatInspectionDate(data.schedule.nextTask.dueDate)}</time> : "Not scheduled"}</dd>
          {data.schedule.nextTask && data.schedule.nextTask.originalDueDate !== data.schedule.nextTask.dueDate ?
            <dd>Original due date <time dateTime={data.schedule.nextTask.originalDueDate}>{formatInspectionDate(data.schedule.nextTask.originalDueDate)}</time></dd> : null}
        </div>
        <div><dt>Latest completed visit</dt><dd>{latestVisit ? lifecycleDate(latestVisit.inspectedAt, data.schedule.timezone) : data.schedule.latestVisitId ? "Recorded in visit history" : "No visit recorded"}</dd></div>
      </dl> : <p>No inspection scheduled yet.</p>}
      {data.schedule?.changes?.length ? <details className="ui-expansion-panel lc-inspection-disclosure" open>
        <summary className="ui-expansion-trigger">Recent schedule changes ({data.schedule.changes.length})</summary>
        <ol className="lc-history">{data.schedule.changes.map(change => <li key={change.version}>
          <strong>Every {change.intervalDays} days · {change.ownerName ?? "Previous owner unavailable"}</strong>
          <span>{lifecycleDate(change.at, data.schedule?.timezone)} · {change.dueDate ? `Due ${formatInspectionDate(change.dueDate)}` : "Awaiting first issue"}</span>
          {change.originalDueDate && change.originalDueDate !== change.dueDate ? <span>Original due date {formatInspectionDate(change.originalDueDate)}</span> : null}
          <p>{change.reason}</p>
        </li>)}</ol>
      </details> : null}
    </section> : null}
    {legacy ? <><p>{data.completedCount} of {data.requiredCount} planned project visits recorded. Additional corrective visits are retained separately.</p><Blockers blockers={data.blockers} />
    {data.plan ? <ol className="lc-inspection-slots">{data.plan.slots.map((slot, index) => <TargetRecord as="li" key={slot.id} id={slot.id}><strong>Visit {index + 1}</strong><span>{lifecycleDate(slot.plannedAt, summary.state?.policy.timezone)}</span><span>{slot.visitId ? "Recorded" : slot.late ? "Overdue" : "Scheduled"}</span>{slot.plannedAt !== slot.originalPlannedAt ? <small>Original: {lifecycleDate(slot.originalPlannedAt, summary.state?.policy.timezone)}</small> : null}</TargetRecord>)}</ol> : null}
    <div className="lc-actions">{data.allowedActions.includes("plan") ? <Button variant="secondary" disabled={props.disabled || stale} onClick={event => edit("plan", event.currentTarget)}>{data.plan ? "Review inspection plan" : "Plan inspections"}</Button> : null}{data.allowedActions.includes("record") ? <Button disabled={props.disabled || stale} onClick={event => edit("new", event.currentTarget)}>Record inspection</Button> : null}</div>
    {editing === "plan" ? <InspectionPlanForm {...props} data={data} disabled={props.disabled || stale} onClose={closeEditor} /> :
        editing ? <InspectionForm key={typeof editing === "string" ? editing : editing.id} {...props} data={data} summary={summary}
          visit={typeof editing === "object" ? editing : undefined} disabled={props.disabled || stale} onClose={closeEditor} /> : null}
    </> : null}
    <VisitHistory legacy={legacy} total={data.total}>{data.visits.length ? data.visits.map(visit => <TargetRecord id={visit.id} key={visit.id}><div className="lc-row-head"><h5>{visit.slotId ? "Planned inspection" : visit.taskId ? "Scheduled inspection" : "Additional corrective visit"} · Revision {visit.revision}</h5><span>{visit.late ? "Late" : "Recorded"}</span></div><p>{visit.inspectorName} · Inspected {lifecycleDate(visit.inspectedAt, summary.state?.policy.timezone)} · Recorded {lifecycleDate(visit.recordedAt, summary.state?.policy.timezone)}</p><p>{visit.notes}</p><p>Coverage: {visit.items.map(item => `${item.itemName} (${item.roomName}, ${item.vendorName})`).join("; ")}</p>{visit.delayed ? <p className="lc-error">{visit.delayReason} · {visit.responsibleParty}. Recovery: {visit.recoveryAction} by {visit.recoveryDate}.</p> : null}{visit.findings.length ? <ul>{visit.findings.map(finding => <li key={finding.id}>{finding.title} · Corrective action due {lifecycleDate(finding.dueAt)}. Follow its verified status in Quality, Delivery & Handover.</li>)}</ul> : null}{visit.correctionReason ? <p>Correction: {visit.correctionReason}</p> : null}<ReadEvidence {...props} entityId={visit.id} purpose="inspection" ids={visit.evidenceIds} />{legacy && data.allowedActions.includes("correct") && !data.visits.some(other => other.correctionOf === visit.id) ? <Button variant="secondary" disabled={props.disabled || stale} onClick={event => edit(visit, event.currentTarget)}>Correct inspection</Button> : null}</TargetRecord>) : <p>No physical inspection recorded yet.</p>}<Pager offset={offset} limit={10} total={data.total} onChange={setOffset} label="Inspection history pages" /></VisitHistory><details className={legacy ? "ui-expansion-panel" : "ui-expansion-panel lc-inspection-disclosure"}><summary className="ui-expansion-trigger">Inspection plan and action history{!legacy ? <span className="lc-inspection-disclosure__meta">{data.history.length ? `${data.history.length} records` : "No activity recorded yet."}</span> : null}</summary><div className="lc-inspection-disclosure__body"><LifecycleHistoryList items={data.history} /></div></details>
  </>}}</ReadState></section>;
}
