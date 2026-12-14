import { Field, Input } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import type { ExecutionAction, ExecutionChecklist, ExecutionWork } from "./executionApi";
import { executionDate, executionTime } from "./executionPresentation";
import "./executionSchedule.css";

export const acknowledgementDeclarations = [
  ["scopeReviewed", "I have reviewed the awarded scope, quantities and specifications."],
  ["requirementsReviewed", "I have reviewed the applicable drawings, material requirements and site dependencies."],
  ["resourcesPlanned", "I can arrange the resources needed for the dates proposed below."]
] as const;
export function declarationsFor(work: ExecutionWork) {
  return acknowledgementDeclarations.map(([key, label]) => [key, key === "resourcesPlanned" && work.dateMode === "reference" ? "I can arrange the resources needed for the awarded work." : label] as const);
}
export function referenceDateValidation(start: string, finish: string): string | null {
  const valid = (value: string) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid(start) || !valid(finish)) return "Enter a valid date or leave it blank.";
  return start && finish && finish < start ? "Tentative completion cannot be before the start date." : null;
}
export function ExecutionReferenceDates({ work }: { work: ExecutionWork }) {
  if (work.dateMode !== "reference") return null;
  return <section aria-label="Vendor reference dates"><h3>Vendor reference dates</h3><dl className="execution__facts"><div><dt>Start date</dt><dd>{work.referenceDates?.startDate ? executionDate(work.referenceDates.startDate) : "Not provided"}</dd></div><div><dt>Tentative completion date</dt><dd>{work.referenceDates?.finishDate ? executionDate(work.referenceDates.finishDate) : "Not provided"}</dd></div></dl><p className="execution__muted">Optional reference information. These dates do not change project deadlines or require approval.</p></section>;
}
export type ChecklistDraft = Record<typeof acknowledgementDeclarations[number][0], boolean>;
export const emptyChecklist = (): ChecklistDraft => ({ scopeReviewed: false, requirementsReviewed: false, resourcesPlanned: false });
export const isScheduleAction = (action: ExecutionAction) => ["acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision"].includes(action);
export function scheduleBlocker(work: ExecutionWork): string | null {
  if (work.dateMode === "reference") return null;
  if (work.dateMode !== "schedule") return "Execution date settings are unavailable. Refresh the assignment.";
  const bounds = work.scheduleConstraints;
  if (!bounds || bounds.status === "unavailable" || !bounds.earliestStartDate || !bounds.latestFinishDate) return bounds?.blockers.join(" ") || "Execution timing needs review by the project team before dates can be submitted or approved.";
  if (bounds.blockers.length) return bounds.blockers.join(" ");
  if (bounds.earliestStartDate > bounds.latestFinishDate) return "The permitted execution window has expired. The project team must review the original deadlines.";
  return null;
}
export function scheduleValidation(work: ExecutionWork, start: string, finish: string): string | null {
  if (work.dateMode === "reference") return referenceDateValidation(start, finish);
  const blocker = scheduleBlocker(work);
  if (blocker) return blocker;
  const bounds = work.scheduleConstraints!;
  if (!start || !finish || finish < start) return "Choose a start date and a completion date on or after it.";
  if (start < bounds.earliestStartDate!) return `Start date must be on or after ${executionDate(bounds.earliestStartDate)}.`;
  if (finish > bounds.latestFinishDate!) return `Completion must be on or before ${executionDate(bounds.latestFinishDate)}.`;
  return null;
}
export function completedChecklist(value: ChecklistDraft): ExecutionChecklist | null {
  return acknowledgementDeclarations.every(([key]) => value[key]) ? { version: 1, scopeReviewed: true, requirementsReviewed: true, resourcesPlanned: true } : null;
}
export const vendorScheduleReviewMessage = "Scheduling is pending Project Manager review.";
type TimingAudience = "vendor" | "internal";
export function scheduleErrorMessage(message: string, audience: TimingAudience): string {
  const internalTimingMessages = [
    "Project execution timing needs setup.",
    "The approved execution duration is unavailable.",
    "The Main Line priority deadline is unavailable.",
    "Project start or commitment is unavailable."
  ];
  return audience === "vendor" && internalTimingMessages.some(prefix => message.startsWith(prefix)) ? vendorScheduleReviewMessage : message;
}
export function scheduleBlockerMessage(work: ExecutionWork, audience: TimingAudience): string | null {
  const blocker = scheduleBlocker(work);
  if (!blocker || audience === "internal") return blocker;
  const bounds = work.scheduleConstraints;
  if (bounds?.blockers.length) return [...new Set(bounds.blockers.map(message => scheduleErrorMessage(message, audience)))].join(" ");
  if (!bounds || bounds.status === "unavailable" || !bounds.earliestStartDate || !bounds.latestFinishDate) return vendorScheduleReviewMessage;
  return blocker;
}
export function ExecutionTimingSummary({ work, audience }: { work: ExecutionWork; audience: TimingAudience }) {
  if (work.dateMode === "reference") return null;
  const bounds = work.scheduleConstraints;
  const blocker = scheduleBlockerMessage(work, audience);
  return <div className="execution-schedule__timing">
    {bounds ? <><dl>
      {audience === "internal" ? <><div><dt>Priority{work.priorityDeadline ? ` (${work.priorityDeadline.priority.toUpperCase()})` : ""}</dt><dd>{bounds.priorityDueDate ? executionDate(bounds.priorityDueDate) : "Unavailable"}</dd></div>
      <div><dt>Project execution deadline</dt><dd>{bounds.calculatedProjectDueDate ? executionDate(bounds.calculatedProjectDueDate) : "Unavailable"}{bounds.status === "tentative" ? " (tentative)" : ""}</dd></div></> : null}
      {bounds.plannedProjectDueDate ? <div><dt>Project commitment</dt><dd>{executionDate(bounds.plannedProjectDueDate)}</dd></div> : null}
      <div><dt>Latest permitted completion</dt><dd>{bounds.latestFinishDate ? executionDate(bounds.latestFinishDate) : "Unavailable"}</dd></div>
    </dl><p className="execution__muted">{bounds.timezone} · Working-day deadlines{audience === "internal" && bounds.workdays !== null ? ` · ${bounds.workdays} project execution days` : ""}</p></> : null}
    {blocker ? <InlineMessage tone="warning">{blocker}</InlineMessage> : null}
  </div>;
}
export function ExecutionAcknowledgementRecord({ work }: { work: ExecutionWork }) {
  const evidence = work.acknowledgementChecklist;
  return evidence ? <div className="execution-schedule__evidence"><strong>Vendor acknowledgement</strong><ul>{declarationsFor(work).map(([key, label]) => <li key={key}>{evidence[key] ? label : "Declaration unavailable"}</li>)}</ul><p className="execution__muted">{work.vendorName} · Recorded {executionTime(evidence.acknowledgedAt, work.timezone)}</p></div>
    : work.acknowledgedAt ? <p className="execution__muted">Earlier acknowledgement is retained. No checklist was recorded with it.</p> : null;
}
export function ExecutionScheduleFields({ work, audience, action, checklist, onChecklist, startDate, finishDate, onStart, onFinish, prefix = "execution" }: {
  work: ExecutionWork; audience: TimingAudience; action: ExecutionAction; checklist: ChecklistDraft; onChecklist: (value: ChecklistDraft) => void;
  startDate: string; finishDate: string; onStart: (value: string) => void; onFinish: (value: string) => void; prefix?: string;
}) {
  const reference = work.dateMode === "reference";
  const review = action === "confirm_schedule" || action === "request_schedule_revision";
  const needsChecklist = !review && (action === "acknowledge" || !work.acknowledgementChecklist);
  const bounds = work.scheduleConstraints;
  return <div className="execution-schedule">
    <ExecutionTimingSummary work={work} audience={audience} />
    {!reference && work.proposedSchedule?.revisionRequest ? <InlineMessage tone="warning">Project Manager requested revised dates: {work.proposedSchedule.revisionRequest.reason}</InlineMessage> : null}
    {needsChecklist ? <fieldset className="execution-schedule__checklist"><legend>Confirm before submitting</legend>{declarationsFor(work).map(([key, label]) => <label key={key}><input type="checkbox" required checked={checklist[key]} onChange={event => onChecklist({ ...checklist, [key]: event.target.checked })} /><span>{label}</span></label>)}</fieldset> : <ExecutionAcknowledgementRecord work={work} />}
    {review && !work.proposedSchedule?.revision ? <InlineMessage tone="warning">This earlier proposal has no review version. The vendor must resubmit dates before Project Manager review.</InlineMessage> : null}
    {review ? <p className="execution__muted">Review the exact dates proposed by {work.vendorName}{work.proposedSchedule?.submittedAt ? ` on ${executionTime(work.proposedSchedule.submittedAt, work.timezone)}` : ""}.</p> : null}
    {reference ? <p className="execution__muted">Both dates are optional and saved for reference only. They do not change project deadlines or require approval.</p> : null}
    <div className="execution__form-row">
      <Field id={`${prefix}-start`} label={reference ? "Start date (optional)" : "Start date"} required={!reference}>{props => <Input {...props} type="date" readOnly={review} min={reference ? undefined : bounds?.earliestStartDate ?? undefined} max={reference ? undefined : bounds?.latestFinishDate ?? undefined} value={startDate} onChange={event => onStart(event.target.value)} />}</Field>
      <Field id={`${prefix}-finish`} label={reference ? "Tentative completion date (optional)" : "Tentative completion date"} required={!reference}>{props => <Input {...props} type="date" readOnly={review} min={reference ? undefined : startDate || bounds?.earliestStartDate || undefined} max={reference ? undefined : bounds?.latestFinishDate ?? undefined} value={finishDate} onChange={event => onFinish(event.target.value)} />}</Field>
    </div>
    {!reference && work.schedule ? <p className="execution__muted">Confirmed commitment: {executionDate(work.schedule.startDate)} to {executionDate(work.schedule.finishDate)}. These dates stay in effect until a replacement is approved.</p> : null}
    {!reference && work.proposedSchedule?.reason ? <p className="execution__muted">Vendor reason: {work.proposedSchedule.reason}</p> : null}
  </div>;
}
