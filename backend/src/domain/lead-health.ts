import {
  LEAD_DEFAULT_STAGE_TARGET_DAYS,
  LEAD_FIRST_CALL_WORKING_MINUTES,
  LEAD_FREQUENCY_WINDOW_DAYS,
  LEAD_HEALTH_AMBER_FROM,
  LEAD_HEALTH_GREEN_FROM,
  LEAD_HEALTH_MAX,
  LEAD_INTERACTION_WINDOW_DAYS,
  LEAD_RED_DECISION_DAYS,
  LEAD_WEEKLY_FOLLOW_UPS_NEEDED,
  SALES_BENCHMARK_MINIMUM_SAMPLE,
  SALES_WORKING_DAYS,
  SALES_WORKING_END_MINUTE,
  SALES_WORKING_START_MINUTE,
  SCORED_LEAD_STAGES,
  type LeadHealth,
  type LeadHealthBand,
  type ScoredLeadStage
} from "../contracts/lead-health.js";
import type { LeadActivityTypeKey, LeadFollowUpOutcome, LeadNextActionSource, LeadStageKey } from "../contracts/lead-follow-up.js";
import { indiaLocalDate } from "./chat-hours.js";
import { addIndiaDays, indiaDateStart } from "./lead-follow-up.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export function isScoredLeadStage(stage: LeadStageKey): stage is ScoredLeadStage {
  return (SCORED_LEAD_STAGES as readonly LeadStageKey[]).includes(stage);
}

export function leadHealthBand(score: number): LeadHealthBand {
  return score >= LEAD_HEALTH_GREEN_FROM ? "green" : score >= LEAD_HEALTH_AMBER_FROM ? "amber" : "red";
}

/** The instant a number of Sales working minutes after `from` have elapsed (Mon–Sat, 10:00–19:00 India). */
export function addSalesWorkingMinutes(from: Date, minutes: number): Date {
  let cursor = from.getTime();
  let remaining = minutes * MINUTE_MS;
  // A working week always contains working time, so this ends well inside the guard.
  for (let guard = 0; guard < 400; guard += 1) {
    const date = indiaLocalDate(new Date(cursor));
    const dayStart = indiaDateStart(date).getTime();
    const opens = dayStart + SALES_WORKING_START_MINUTE * MINUTE_MS;
    const closes = dayStart + SALES_WORKING_END_MINUTE * MINUTE_MS;
    const working = SALES_WORKING_DAYS.includes(new Date(`${date}T00:00:00.000Z`).getUTCDay());
    if (working && cursor < closes) {
      const start = Math.max(cursor, opens);
      if (start + remaining <= closes) return new Date(start + remaining);
      remaining -= closes - start;
    }
    cursor = indiaDateStart(addIndiaDays(date, 1)).getTime();
  }
  throw new Error("Sales working hours are not configured.");
}

export interface LeadHealthActivity {
  type: LeadActivityTypeKey;
  outcome?: LeadFollowUpOutcome | null;
  occurredAt: string;
  nextActionAt?: string | null;
}
export interface LeadHealthInput {
  lead: {
    stage: LeadStageKey;
    createdAt: string;
    stageEnteredAt?: string | null;
    nextActionAt: string;
    nextActionSource?: LeadNextActionSource | null;
    health?: LeadHealth | null;
  };
  activities: readonly LeadHealthActivity[];
  /** Median days won deals spent in each stage, with how many deals each median rests on. */
  wonMedians: Partial<Record<ScoredLeadStage, { medianDays: number; sample: number }>>;
  now: Date;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const reached = (outcome?: LeadFollowUpOutcome | null) => outcome === "reached" || outcome === "asked_for_time";

/** First call: a logged call within two working hours of creation; full marks while that window is open. */
export function firstCallPoints(createdAt: string, activities: readonly LeadHealthActivity[], now: Date): number {
  const deadline = addSalesWorkingMinutes(new Date(createdAt), LEAD_FIRST_CALL_WORKING_MINUTES).getTime();
  const start = Date.parse(createdAt);
  const cutoff = Math.min(deadline, now.getTime());
  if (activities.some((activity) => {
    const time = Date.parse(activity.occurredAt);
    return activity.type === "call" && time >= start && time <= cutoff;
  })) return LEAD_HEALTH_MAX.firstCall;
  return now.getTime() <= deadline ? LEAD_HEALTH_MAX.firstCall : 0;
}

/**
 * Next actions done by their date. Each follow-up that set a next action is done when the following
 * follow-up was logged on or before that date. Before any follow-up, the creation-time next action counts.
 */
export function nextActionPoints(input: LeadHealthInput): number {
  const today = indiaLocalDate(input.now);
  const ordered = [...input.activities].sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));
  let due = 0;
  let done = 0;
  if (ordered.length === 0) {
    if (input.lead.nextActionSource === "initiation" && indiaLocalDate(new Date(input.lead.nextActionAt)) < today) due += 1;
  }
  ordered.forEach((activity, index) => {
    if (!activity.nextActionAt) return;
    const dueDate = indiaLocalDate(new Date(activity.nextActionAt));
    const next = ordered[index + 1];
    if (next) {
      due += 1;
      if (indiaLocalDate(new Date(next.occurredAt)) <= dueDate) done += 1;
    } else if (dueDate < today) due += 1;
  });
  return due === 0 ? LEAD_HEALTH_MAX.nextActions : round1(LEAD_HEALTH_MAX.nextActions * done / due);
}

export function frequencyPoints(stage: ScoredLeadStage, createdAt: string, activities: readonly LeadHealthActivity[], now: Date): number {
  const windowStart = now.getTime() - LEAD_FREQUENCY_WINDOW_DAYS * DAY_MS;
  const touches = activities.filter((activity) => new Date(activity.occurredAt).getTime() > windowStart).length;
  const ageDays = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / DAY_MS);
  const needed = LEAD_WEEKLY_FOLLOW_UPS_NEEDED[stage] * Math.min(1, ageDays / LEAD_FREQUENCY_WINDOW_DAYS);
  if (needed <= 0) return LEAD_HEALTH_MAX.frequency;
  return round1(LEAD_HEALTH_MAX.frequency * Math.min(1, touches / needed));
}

export function interactionTypePoints(activities: readonly LeadHealthActivity[], now: Date): number {
  const windowStart = now.getTime() - LEAD_INTERACTION_WINDOW_DAYS * DAY_MS;
  let best = 0;
  for (const activity of activities) {
    if (new Date(activity.occurredAt).getTime() <= windowStart || !reached(activity.outcome)) continue;
    const points = activity.type === "meeting" || activity.type === "site_visit" || activity.type === "design_meeting" ? 20
      : activity.type === "call" ? 14 : activity.type === "whatsapp" ? 8 : 0;
    best = Math.max(best, points);
  }
  return best;
}

/** Whole days a lead has spent in its current stage; null when no start is known. */
export function leadDaysInStage(stageEnteredAt: string | null | undefined, activities: readonly LeadHealthActivity[], now: Date): number | null {
  // A lead from before stage dates were kept is measured from its first recorded follow-up.
  const start = stageEnteredAt ?? [...activities].map((activity) => activity.occurredAt).sort()[0] ?? null;
  return start === null ? null : Math.max(0, Math.floor((now.getTime() - new Date(start).getTime()) / DAY_MS));
}

export function progressPoints(daysInStage: number, medianDays: number): number {
  if (medianDays <= 0 || daysInStage <= medianDays) return LEAD_HEALTH_MAX.progress;
  if (daysInStage >= 2 * medianDays) return 0;
  return round1(LEAD_HEALTH_MAX.progress * (2 * medianDays - daysInStage) / medianDays);
}

/** The lead's health, or null when it carries no score (closed or in Nurture). */
export function computeLeadHealth(input: LeadHealthInput): LeadHealth | null {
  const { lead, activities, now } = input;
  if (!isScoredLeadStage(lead.stage)) return null;
  const sla = round1(firstCallPoints(lead.createdAt, activities, now) + nextActionPoints(input));
  const frequency = frequencyPoints(lead.stage, lead.createdAt, activities, now);
  const interactionType = interactionTypePoints(activities, now);
  const benchmark = input.wonMedians[lead.stage];
  const useBenchmark = benchmark !== undefined && benchmark.sample >= SALES_BENCHMARK_MINIMUM_SAMPLE;
  const median = useBenchmark ? benchmark.medianDays : LEAD_DEFAULT_STAGE_TARGET_DAYS[lead.stage];
  const progress = progressPoints(leadDaysInStage(lead.stageEnteredAt ?? lead.createdAt, activities, now) ?? 0, median);
  const score = Math.round(sla + frequency + interactionType + progress);
  const band = leadHealthBand(score);
  const calculatedAt = now.toISOString();
  return {
    score, band, factors: { sla, frequency, interactionType, progress },
    bandSince: lead.health && lead.health.band === band ? lead.health.bandSince : calculatedAt,
    progressBasis: useBenchmark ? "benchmark" : "default",
    calculatedAt
  };
}

/** Red long enough that Sales must decide: Nurture or Lost. */
export function isLeadRedDecisionDue(health: LeadHealth | null | undefined, now: Date): boolean {
  return health?.band === "red" && now.getTime() - new Date(health.bandSince).getTime() >= LEAD_RED_DECISION_DAYS * DAY_MS;
}

/**
 * Where a lead sits in the health-ordered list: scored leads first (lowest score first within them),
 * then open leads without a score, then Nurture, then closed leads.
 */
export function leadHealthOrderRank(lead: { stage: LeadStageKey; health?: LeadHealth | null }): 0 | 1 | 2 | 3 {
  if (lead.stage === "won" || lead.stage === "lost") return 3;
  if (lead.stage === "nurture") return 2;
  return lead.health ? 0 : 1;
}
