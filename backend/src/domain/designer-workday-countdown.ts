import type { DesignerAssignmentDesignTiming, DesignerDesignCountdown } from "../contracts/designer-assignment.js";
import { executionCutoff, nextExecutionDate } from "./vendor-execution.js";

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

interface WorkPeriod { working: boolean; endsAt: number }

/** Local weekday periods use elapsed hours, including offset changes at their boundaries. */
export function designWorkdayCalendar(timezone: string) {
  if (typeof timezone !== "string" || !timezone.trim()) return null;
  let localDate: Intl.DateTimeFormat;
  try {
    localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }

  const midnights = new Map<string, number>();
  function periodAt(at: number): WorkPeriod {
    const date = localDate.format(at);
    const nextDate = nextWorkPeriodDate(date);
    let endsAt = midnights.get(nextDate);
    if (endsAt === undefined) {
      endsAt = executionCutoff(nextDate, "00:00", timezone).getTime();
      midnights.set(nextDate, endsAt);
    }
    return { working: isWeekday(calendarDay(date)), endsAt };
  }

  function elapsed(from: number, to: number, limit = Number.POSITIVE_INFINITY): number {
    let total = 0;
    for (let start = from; start < to && total < limit;) {
      const period = periodAt(start);
      const end = Math.min(period.endsAt, to);
      if (period.working) total += end - start;
      start = end;
    }
    return total;
  }

  function advance(from: number, duration: number): number {
    while (duration > 0) {
      const period = periodAt(from);
      if (period.working) {
        const available = period.endsAt - from;
        if (duration <= available) return from + duration;
        duration -= available;
      }
      from = period.endsAt;
    }
    return from;
  }

  return { periodAt, elapsed, advance };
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
  const calendar = designWorkdayCalendar(timing.timezone);
  if (!calendar) return result;
  result.workdays = workdays;
  result.tentative = timing.duration.status === "tentative";
  if (complete) return result;

  const at = Math.max(start, now.getTime());
  const allowance = workdays * DAY_MS;
  result.remainingMs = Math.max(0, allowance - calendar.elapsed(start, at, allowance));
  if (!result.remainingMs) {
    result.status = "overdue";
    return result;
  }

  const period = calendar.periodAt(at);
  result.status = period.working ? "running" : "paused";
  result.nextTransitionAt = new Date(period.working ? Math.min(period.endsAt, at + result.remainingMs) : period.endsAt).toISOString();
  return result;
}
