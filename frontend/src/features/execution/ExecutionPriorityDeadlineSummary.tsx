import { useId } from "react";
import type { ExecutionPriorityDeadline, UnissuedPriorityDeadline } from "./executionApi";
import { executionPriorityDeadlineLabels, executionTime } from "./executionPresentation";

export function ExecutionPriorityDeadlineSummary({ deadline }: {
  deadline?: ExecutionPriorityDeadline | null;
}) {
  if (!deadline) return null;
  return <small>
    {deadline.priority.toUpperCase()} · Due <time dateTime={deadline.originalDueAt}>{executionTime(deadline.originalDueAt, deadline.timezone)}</time>
    {` · ${executionPriorityDeadlineLabels[deadline.status]}`}
  </small>;
}

export function ExecutionUnissuedPriorityDeadlines({ items }: { items?: UnissuedPriorityDeadline[] }) {
  const headingId = useId();
  if (!items?.length) return null;
  return <section className="execution__unissued-priorities" aria-labelledby={headingId}>
    <h3 id={headingId}>Priority deadlines awaiting work orders</h3>
    <ul>{items.map(item => <li key={item.id}>
      <strong>{item.itemName}</strong>{item.roomName ? <span>{item.roomName}</span> : null}
      <ExecutionPriorityDeadlineSummary deadline={item.priorityDeadline} />
    </li>)}</ul>
  </section>;
}
