import { z } from "zod";
import { PM_STAGES, type PMStageAllocation, type PMWorkingCalendar } from "../../contracts/project-manager-workflow.js";

const DAY = 86_400_000;
const MIN_DATE = "1900-01-01";
const MAX_DATE = "9999-12-31";
export const MAX_STAGE_WORKDAYS = 5840;

export function isWorkingCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || value < MIN_DATE || value > MAX_DATE) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export const workingCalendarDateSchema = z.string().refine(isWorkingCalendarDate, "Use a valid date between 1900 and 9999.");
export const workingCalendarFieldsSchema = z.object({
  timezone: z.string().trim().min(1).max(100).refine(value => {
    try { new Intl.DateTimeFormat("en-CA", { timeZone: value }).format(0); return true; } catch { return false; }
  }, "Use a valid timezone."),
  excludedWeekdays: z.array(z.number().int().min(0).max(6)).max(6)
    .refine(values => new Set(values).size === values.length, "Excluded weekdays must be unique."),
  holidays: z.array(workingCalendarDateSchema).max(10000)
    .refine(values => new Set(values).size === values.length, "Holiday dates must be unique.")
}).strict();
export const updateWorkingCalendarSchema = workingCalendarFieldsSchema.extend({
  expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  reason: z.string().trim().min(3).max(2000)
}).strict();
export type UpdateWorkingCalendar = z.infer<typeof updateWorkingCalendarSchema>;

export function defaultWorkingCalendar(): PMWorkingCalendar {
  return { version: 0, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [], updatedAt: null, updatedById: null };
}
export function localWorkingDate(at: Date, timezone: string): string {
  if (!Number.isFinite(at.getTime())) throw new RangeError("A valid timestamp is required.");
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  const result = `${part("year")}-${part("month")}-${part("day")}`;
  if (!isWorkingCalendarDate(result)) throw new RangeError("The local date is outside the supported range.");
  return result;
}
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00.000Z`) / DAY;
const dateString = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
function includedDate(calendar: PMWorkingCalendar) {
  const fields = workingCalendarFieldsSchema.parse({ timezone: calendar.timezone, excludedWeekdays: calendar.excludedWeekdays, holidays: calendar.holidays });
  const excluded = new Set(fields.excludedWeekdays), holidays = new Set(fields.holidays);
  return (day: number) => !excluded.has(((day + 4) % 7 + 7) % 7) && !holidays.has(dateString(day));
}

/** Included local dates in [start,end). No elapsed-hour or daylight-saving arithmetic. */
export function workingDaysBetween(start: string, end: string, calendar: PMWorkingCalendar): number {
  workingCalendarDateSchema.parse(start); workingCalendarDateSchema.parse(end);
  const included = includedDate(calendar);
  const endDay = dayNumber(end);
  let days = 0;
  for (let day = dayNumber(start); day < endDay; day++) if (included(day)) days++;
  return days;
}

export function allocateStagePlan(totalDays: number, startDate: string, calendar: PMWorkingCalendar): { effectiveStartDate: string; stages: PMStageAllocation[] } {
  if (!Number.isSafeInteger(totalDays) || totalDays < 6 || totalDays > MAX_STAGE_WORKDAYS) throw new RangeError(`Project duration must be between 6 and ${MAX_STAGE_WORKDAYS} whole working days.`);
  workingCalendarDateSchema.parse(startDate);
  const included = includedDate(calendar);
  const mobilization = Math.max(1, Math.floor(totalDays / 10 + 0.5));
  const days = [2, mobilization, totalDays - 4 - mobilization, 2];
  if (days[2]! < 1) throw new RangeError("At least one execution working day is required.");
  // Integer tenths avoid floating-point rounding disagreements in the UI.
  const tenths = days.map(value => Math.floor(value * 1000 / totalDays));
  const ranked = days.map((value, index) => ({ index, remainder: value * 1000 % totalDays }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const spare = 1000 - tenths.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < spare; index++) tenths[ranked[index]!.index]!++;
  let cursor = dayNumber(startDate);
  const max = dayNumber(MAX_DATE);
  const nextIncluded = () => {
    while (cursor <= max && !included(cursor)) cursor++;
    if (cursor > max) throw new RangeError("The schedule exceeds the supported date range.");
    return cursor;
  };
  const effectiveStartDate = dateString(nextIncluded());
  const stages = PM_STAGES.map((key, index): PMStageAllocation => {
    const start = dateString(nextIncluded());
    let end = cursor;
    for (let count = 0; count < days[index]!; count++) { end = nextIncluded(); cursor++; }
    return { key, days: days[index]!, percentage: tenths[index]! / 10, startDate: start, endDate: dateString(end) };
  });
  return { effectiveStartDate, stages };
}
