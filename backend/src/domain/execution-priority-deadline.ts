import { executionCutoff, executionLocalDate, nextExecutionDate } from "./vendor-execution.js";

import { PRIORITY_WORKING_DAYS, type ExecutionPriority } from "./execution-priority-targets.js";

export function executionPriorityCutoff(start: Date, priority: ExecutionPriority, timezone: string): Date {
  let date = executionLocalDate(start, timezone);
  let remaining: number = PRIORITY_WORKING_DAYS[priority];
  while (remaining > 0) {
    date = nextExecutionDate(date);
    const weekday = new Date(date).getUTCDay();
    if (weekday > 0 && weekday < 6) remaining--;
  }
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(start);
  return new Date(executionCutoff(date, time, timezone).getTime() + start.getUTCSeconds() * 1000 + start.getUTCMilliseconds());
}

export function executionPriorityStatus(dueAt: Date, completedAt: Date | null, now: Date) {
  if (completedAt) return completedAt < dueAt ? "completed_on_time" as const : "completed_late" as const;
  return now < dueAt ? "on_track" as const : "overdue" as const;
}
