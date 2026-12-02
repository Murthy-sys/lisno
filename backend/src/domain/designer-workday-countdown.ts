import type { DesignerAssignmentDesignTiming, DesignerDesignCountdown } from "../contracts/designer-assignment.js";
import { executionCutoff, executionLocalDate, nextExecutionDate } from "./vendor-execution.js";

const DAY_MS = 86_400_000;
const calendarDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
function isWeekday(day: number): boolean {
  const weekday = ((day + 4) % 7 + 7) % 7;
  return weekday >= 1 && weekday <= 5;
}

function nextWorkPeriodDate(date: string): string {
  const working = isWeekday(calendarDay(date));
  do {
    date = nextExecutionDate(date);
  } while (isWeekday(calendarDay(date)) === working);
  return date;
}

/** Weekday allowance uses elapsed hours inside local Monday-to-Friday intervals. */
export function projectDesignWorkdayCountdown(
  acceptedAt: string,
  timing: DesignerAssignmentDesignTiming | undefined,
  now: Date,
  complete: boolean
): DesignerDesignCountdown {
  const result: DesignerDesignCountdown = {
    workdays: null, tentative: false, status: complete ? "complete" : "unavailable",
    remainingMs: 0, serverNow: now.toISOString(), nextTransitionAt: null
  };
  const workdays = timing?.duration.workdays;
  const start = Date.parse(acceptedAt);
  if (!timing || timing.duration.status === "unavailable" || typeof workdays !== "number" ||
      !Number.isSafeInteger(workdays) || workdays < 1 || !Number.isSafeInteger(workdays * DAY_MS) || !Number.isFinite(start)) return result;
  result.workdays = workdays;
  result.tentative = timing.duration.status === "tentative";
  if (complete) return result;

  const at = Math.max(start, now.getTime());
  const from = executionLocalDate(new Date(start), timing.timezone);
  const today = executionLocalDate(new Date(at), timing.timezone);
  const running = isWeekday(calendarDay(today));
  const midnight = (date: string) => executionCutoff(date, "00:00", timing.timezone).getTime();
  let remaining = workdays * DAY_MS;
  let periodDate = from;
  let periodStart = start;
  while (periodStart < at && remaining > 0) {
    const nextDate = nextWorkPeriodDate(periodDate);
    const periodEnd = nextDate <= today ? midnight(nextDate) : at;
    if (isWeekday(calendarDay(periodDate))) remaining -= Math.min(periodEnd, at) - periodStart;
    periodDate = nextDate;
    periodStart = periodEnd;
  }
  result.remainingMs = Math.max(0, remaining);
  if (!result.remainingMs) {
    result.status = "overdue";
    return result;
  }

  const boundary = midnight(nextWorkPeriodDate(today));
  result.status = running ? "running" : "paused";
  result.nextTransitionAt = new Date(running ? Math.min(boundary, at + result.remainingMs) : boundary).toISOString();
  return result;
}
