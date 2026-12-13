import type { ExecutionProjectDeadline as Deadline } from "./executionApi";
import type { ExecutionDurationEstimate } from "../../../../shared/projects/executionDeadline";
import type { PMProject } from "../project-manager/projectManagerTypes";
import { executionDate } from "./executionPresentation";

const bands: Record<string, string> = {
  below_10_lakh: "Below ₹10 lakh", "10_to_15_lakh": "₹10 lakh to below ₹15 lakh",
  "15_to_20_lakh": "₹15 lakh to below ₹20 lakh", "20_to_25_lakh": "₹20 lakh to ₹25 lakh"
};
export function ExecutionProjectDeadline({ deadline, durationEstimate: legacyEstimate, preview }: {
  deadline?: Deadline;
  durationEstimate?: ExecutionDurationEstimate;
  preview?: PMProject["executionPreview"];
}) {
  const durationEstimate = preview ? preview.estimate ?? undefined : legacyEstimate;
  const calculation = deadline?.calculation;
  const awaitingStart = calculation?.state === "awaiting_start";
  const available = deadline?.status !== "unavailable" && Boolean(deadline?.date);
  const duration = deadline?.status !== "unavailable" && (available || awaitingStart) && Number.isSafeInteger(deadline?.workdays) && deadline!.workdays! >= 0 ? deadline!.workdays : null;
  const showEstimate = !available && !awaitingStart && durationEstimate !== undefined;
  const estimatedDays = showEstimate && durationEstimate.status !== "unavailable" && Number.isSafeInteger(durationEstimate.workdays) && durationEstimate.workdays! >= 0 ? durationEstimate.workdays : null;
  const finish = estimatedDays !== null && preview?.startDate ? preview.finishDate : null;
  const usesDefaults = durationEstimate?.calculation?.configurationVersion === 0;
  return <section className="execution-project-deadline" aria-label="Saved project timeline"><dl>
    {preview?.startDate ? <div><dt>Execution start</dt><dd><time dateTime={preview.startDate}>{executionDate(preview.startDate)}</time></dd></div> : null}
    <div><dt>{finish ? "Original execution deadline" : "Project execution deadline"}</dt><dd>{available ? <time dateTime={deadline!.date!}>{executionDate(deadline!.date)}{deadline!.status === "tentative" ? " (tentative)" : ""}</time> : awaitingStart ? "Awaiting execution start" : "Needs timeline review"}</dd></div>
    {duration !== null ? <div><dt>{awaitingStart ? "Estimated execution duration" : "Saved execution duration"}</dt><dd>{duration} working {duration === 1 ? "day" : "days"}{deadline!.status === "tentative" ? " (tentative)" : ""}</dd></div> : null}
    {showEstimate ? <div><dt>Estimated project duration</dt><dd>{estimatedDays === null ? "Project duration unavailable" : `${estimatedDays} working ${estimatedDays === 1 ? "day" : "days"}${durationEstimate.status === "tentative" ? " (tentative)" : ""}`}</dd></div> : null}
    {finish ? <div><dt>Estimated execution deadline</dt><dd><time dateTime={finish}>{executionDate(finish)}{durationEstimate?.status === "tentative" ? " (tentative)" : ""}</time></dd></div> : null}
  </dl>
  {estimatedDays !== null ? <p className="execution__muted">{usesDefaults ? "Estimated using built-in default timelines." : "Current configuration estimate."} This does not establish the original deadline or an approved stage plan.</p> : null}
  {showEstimate && durationEstimate.reason && durationEstimate.reason !== preview?.reason ? <p className="execution__muted">{durationEstimate.reason}</p> : null}
  {!available && preview?.reason && preview.reason !== deadline?.reason ? <p className="execution__muted">{preview.reason}</p> : null}
  {deadline?.reason ? <p className="execution__muted">{deadline.reason}</p> : !deadline ? <p className="execution__muted">The saved execution timeline is unavailable. Ask the project team to review it.</p> : null}
    {showEstimate && durationEstimate.calculation ? <details className="pm-disclosure"><summary>How this duration was estimated</summary><dl>
      <div><dt>Project value band</dt><dd>{bands[durationEstimate.calculation.band] ?? durationEstimate.calculation.band}</dd></div>
      <div><dt>Selected configuration column</dt><dd>{durationEstimate.calculation.column}%</dd></div>
      <div><dt>Execution base</dt><dd>{durationEstimate.calculation.executionBaseWorkdays} working days</dd></div>
      <div><dt>Maximum at 30%</dt><dd>{durationEstimate.calculation.maximumExecutionWorkdays} working days</dd></div>
      <div><dt>Design comparison</dt><dd>{durationEstimate.calculation.designWorkdays === null ? "Unavailable" : `${durationEstimate.calculation.designWorkdays} working days`}</dd></div>
      <div><dt>Timeline source</dt><dd>{usesDefaults ? "Built-in defaults" : `Revision ${durationEstimate.calculation.configurationVersion}`}</dd></div>
      <div><dt>Approved estimate</dt><dd>Version {durationEstimate.calculation.estimateVersion}</dd></div>
    </dl></details> : null}
    {calculation ? <details className="pm-disclosure"><summary>How this timeline was calculated</summary><dl>
      <div><dt>Project value band</dt><dd>{bands[calculation.band] ?? calculation.band}</dd></div>
      <div><dt>Selected configuration column</dt><dd>{calculation.column}%</dd></div>
      <div><dt>Execution base</dt><dd>{calculation.executionBaseWorkdays} working days</dd></div>
      <div><dt>Maximum at 30%</dt><dd>{calculation.maximumExecutionWorkdays} working days</dd></div>
      <div><dt>Design comparison</dt><dd>{calculation.designWorkdays === null ? "Unavailable" : `${calculation.designWorkdays} working days`}</dd></div>
      <div><dt>Saved configuration</dt><dd>{calculation.configurationVersion === 0 ? "Default configuration (not yet saved)" : `Revision ${calculation.configurationVersion}`}</dd></div>
      <div><dt>Approved estimate</dt><dd>Version {calculation.estimateVersion}</dd></div>
      <div><dt>Execution start</dt><dd>{calculation.startedAt ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: deadline!.timezone }).format(new Date(calculation.startedAt)) : "Not recorded"}</dd></div>
      <div><dt>Timezone</dt><dd>{deadline!.timezone}</dd></div>
    </dl><p className="execution__muted">{awaitingStart ? "This estimate uses saved configuration and approved scope. The execution deadline is recorded when execution starts." : "This baseline retains the configuration and approved scope used when it was recorded. Later configuration changes do not reschedule it."}</p></details> : null}
  </section>;
}
