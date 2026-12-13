import type { DesignerAssignmentDesignTiming, DesignerDesignCountdown } from "../contracts/designer-assignment.js";
import { executionCutoff, nextExecutionDate } from "./vendor-execution.js";

const DAY_MS = 86_400_000;
const calendarDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
function dayOfWeek(day: number): number {
  return ((day + 4) % 7 + 7) % 7;
}
function isWeekday(day: number): boolean {
  const weekday = dayOfWeek(day);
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
  return workdayCalendar(timezone, "00:00");
}

/** Designer clocks include Saturday morning. Execution still uses weekday-only periods. */
export function designerWeekendCalendar(timezone: string) {
  return workdayCalendar(timezone, "13:00");
}

function workdayCalendar(timezone: string, saturdayCutoff: "00:00" | "13:00") {
  if (typeof timezone !== "string" || !timezone.trim()) return null;
  let localDate: Intl.DateTimeFormat;
  try {
    localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }

  const cutoffs = new Map<string, number>();
  function boundary(date: string) {
    let endsAt = cutoffs.get(date);
    if (endsAt === undefined) {
      const time = dayOfWeek(calendarDay(date)) === 6 ? saturdayCutoff : "00:00";
      endsAt = executionCutoff(date, time, timezone).getTime();
      cutoffs.set(date, endsAt);
    }
    return endsAt;
  }
  function periodAt(at: number): WorkPeriod {
    const date = localDate.format(at);
    const day = calendarDay(date);
    if (isWeekday(day)) return { working: true, endsAt: boundary(nextWorkPeriodDate(date)) };
    if (saturdayCutoff !== "00:00" && dayOfWeek(day) === 6) {
      const endsAt = boundary(date);
      if (at < endsAt) return { working: true, endsAt };
    }
    return { working: false, endsAt: boundary(nextWorkPeriodDate(date)) };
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

/** Each allocated Design day consumes 24 hours of counted time. */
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
  const calendar = designerWeekendCalendar(timing.timezone);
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
