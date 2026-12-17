import {
  LEAD_NEXT_ACTION_MAX_DAYS_AHEAD,
  LEAD_STAGES,
  type LeadStageTransitionSource
} from "../../../../shared/leads/leadFollowUp";
import type { LeadStage } from "../../api/types";

/** The one place the web app labels lead stages. */
export const leadStageLabels: Record<LeadStage, string> = {
  new_lead: "New lead",
  contacted: "Contacted",
  site_visit: "Site visit",
  design_meeting: "Design meeting",
  estimate_in_progress: "Estimate in progress",
  estimate_sent: "Estimate sent",
  negotiation: "Negotiation",
  nurture: "Nurture",
  won: "Won",
  lost: "Lost"
};
/** Every stage in the order the stage control and the filters show them. */
export const leadStageOrder: readonly LeadStage[] = LEAD_STAGES;

/** How far ahead a follow-up may plan the next action for a lead that ends up in the given stage. */
export function nextActionMaxDaysAhead(_resultingStage: LeadStage): number {
  return LEAD_NEXT_ACTION_MAX_DAYS_AHEAD;
}

/** "2BHK · Mysuru", or whichever of the two was captured, with no dangling separator. */
export function propertyAndLocation(propertyType: string | null | undefined, location: string | null | undefined): string {
  return [propertyType, location].map((value) => value?.trim() ?? "").filter(Boolean).join(" · ");
}

/** How a stage change that was not logged as a follow-up came about. */
export const leadStageSourceLabels: Record<LeadStageTransitionSource, string> = {
  initiation: "Lead created",
  follow_up: "Follow-up",
  estimate_started: "Estimate started",
  estimate_published: "Estimate sent to client",
  estimate_decision: "Client estimate decision"
};

const INDIA = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;
const indiaDayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: INDIA, year: "numeric", month: "2-digit", day: "2-digit" });
const dateFormatter = new Intl.DateTimeFormat("en-IN", { timeZone: INDIA, day: "2-digit", month: "short", year: "numeric" });
const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: INDIA, day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true
});

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Some runtimes separate the time and day period with a narrow no-break space. */
const plainSpaces = (value: string) => value.replace(/[  ]/g, " ");

/** "17 Dec 2026" in India time, or null when the value is missing or invalid. */
export function formatLeadDate(value: string | null | undefined): string | null {
  const date = parse(value);
  return date ? plainSpaces(dateFormatter.format(date)) : null;
}

/** "17 Dec 2026, 4:30 pm" in India time, or null when the value is missing or invalid. */
export function formatLeadDateTime(value: string | null | undefined): string | null {
  const date = parse(value);
  return date ? plainSpaces(dateTimeFormatter.format(date)).replace(/\b(AM|PM)\b/, (period) => period.toLowerCase()) : null;
}

/** The Asia/Kolkata calendar date (YYYY-MM-DD) at the given instant. */
export function indiaToday(now: Date = new Date()): string {
  return indiaDayFormatter.format(now);
}

export function addCalendarDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The inclusive window in which a follow-up may schedule the next action. */
export function nextActionDateWindow(now: Date = new Date(), maxDaysAhead: number = LEAD_NEXT_ACTION_MAX_DAYS_AHEAD): { min: string; max: string } {
  const min = indiaToday(now);
  return { min, max: addCalendarDays(min, maxDaysAhead) };
}

/** Whole days since the lead entered its stage; null when no entry date was recorded. */
export function daysInStage(stageEnteredAt: string | null | undefined, now: Date = new Date()): number | null {
  const entered = parse(stageEnteredAt);
  if (!entered) return null;
  return Math.max(0, Math.floor((now.getTime() - entered.getTime()) / DAY_MS));
}

export function stageAge(lead: { stageEnteredAt?: string | null; createdAt: string }, compact = false): string {
  const label = compact ? daysInStageLabel : timeInStageLabel;
  if (lead.stageEnteredAt) return label(lead.stageEnteredAt);
  const days = daysInStage(lead.createdAt);
  return days === null ? label(null) : `Estimated from creation · ${dayCount(days)}`;
}

export const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/** "In this stage 3 days", or the explicit missing-data label. */
export function timeInStageLabel(stageEnteredAt: string | null | undefined, now?: Date): string {
  const days = daysInStage(stageEnteredAt, now);
  return days === null ? "Stage date not recorded" : `In this stage ${dayCount(days)}`;
}

/** Compact list-row form: "3 days in stage". */
export function daysInStageLabel(stageEnteredAt: string | null | undefined, now?: Date): string {
  const days = daysInStage(stageEnteredAt, now);
  return days === null ? "Stage date not recorded" : `${dayCount(days)} in stage`;
}
