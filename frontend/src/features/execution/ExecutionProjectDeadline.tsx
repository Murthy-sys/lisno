import type { ExecutionProjectDeadline as Deadline } from "./executionApi";
import { executionDate } from "./executionPresentation";
export function ExecutionProjectDeadline({ deadline }: { deadline?: Deadline }) {
  return <div className="execution-project-deadline"><dl><div><dt>Project execution deadline</dt><dd>{deadline?.date ? <time dateTime={deadline.date}>{executionDate(deadline.date)}{deadline.status === "tentative" ? " (tentative)" : ""}</time> : "Needs timeline review"}</dd></div></dl>{deadline?.reason ? <p className="execution__muted">{deadline.reason}</p> : !deadline ? <p className="execution__muted">The saved execution timeline is unavailable. Ask the project team to review it.</p> : null}</div>;
}
