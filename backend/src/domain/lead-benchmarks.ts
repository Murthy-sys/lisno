import {
  LEAD_SUGGESTION_TEXT,
  LOST_REASON_FLAG_FROM,
  SALES_BENCHMARK_MINIMUM_SAMPLE,
  SCORED_LEAD_STAGES,
  type ConversionRow,
  type HistoricalDeal,
  type LeadBenchmarkComparison,
  type LeadSuggestionRule,
  type SalesBenchmarks,
  type ScoredLeadStage,
  type StageBenchmark
} from "../contracts/lead-health.js";
import { LEAD_PIPELINE_STAGES, type LeadLostReason, type LeadStageKey } from "../contracts/lead-follow-up.js";
import { indiaDateStart } from "./lead-follow-up.js";
import { isScoredLeadStage, type LeadHealthActivity } from "./lead-health.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const round1 = (value: number) => Math.round(value * 10) / 10;

/** What benchmarks need to know about one closed deal, whatever its origin. */
export interface ClosedDealFacts {
  outcome: "won" | "lost";
  source: string;
  budgetBand: string | null;
  /** Days spent in each stage the deal passed through. */
  stageDays: Partial<Record<ScoredLeadStage, number>>;
  /** The stage the deal was in when it was lost. */
  lostAtStage: LeadStageKey | null;
  lostReason: LeadLostReason | null;
  daysToClose: number | null;
  dealValuePaise: number | null;
}

export interface ClosedLeadSource {
  lead: { stage: LeadStageKey; source: string; budgetBand?: string | null; lostReason?: LeadLostReason | null; createdAt: string };
  /** Oldest first. */
  transitions: ReadonlyArray<{ fromStage: LeadStageKey | null; toStage: LeadStageKey; occurredAt: string }>;
  dealValuePaise?: number | null;
}

/** A closed lead's facts, or null when it is not closed or has no recorded stage history. */
export function closedDealFromLead(source: ClosedLeadSource): ClosedDealFacts | null {
  const { lead, transitions } = source;
  if ((lead.stage !== "won" && lead.stage !== "lost") || transitions.length === 0) return null;
  const closing = [...transitions].reverse().find((transition) => transition.toStage === lead.stage);
  if (!closing) return null;
  const closedAt = new Date(closing.occurredAt).getTime();
  const stageDays: Partial<Record<ScoredLeadStage, number>> = {};
  transitions.forEach((transition, index) => {
    const next = transitions[index + 1];
    const start = new Date(transition.occurredAt).getTime();
    if (!next || start >= closedAt || !isScoredLeadStage(transition.toStage)) return;
    stageDays[transition.toStage] = (stageDays[transition.toStage] ?? 0) + (new Date(next.occurredAt).getTime() - start) / DAY_MS;
  });
  return {
    outcome: lead.stage, source: lead.source, budgetBand: lead.budgetBand ?? null, stageDays,
    lostAtStage: lead.stage === "lost" ? closing.fromStage : null,
    lostReason: lead.stage === "lost" ? lead.lostReason ?? null : null,
    daysToClose: lead.stage === "won" ? Math.max(0, (closedAt - new Date(lead.createdAt).getTime()) / DAY_MS) : null,
    dealValuePaise: lead.stage === "won" ? source.dealValuePaise ?? null : null
  };
}

export function closedDealFromHistorical(deal: Pick<HistoricalDeal, "outcome" | "source" | "budgetBand" | "stageDates" | "closedDate" | "lostReason" | "dealValuePaise">): ClosedDealFacts {
  const entered = SCORED_LEAD_STAGES.filter((stage) => deal.stageDates[stage] !== undefined)
    .map((stage) => ({ stage, at: indiaDateStart(deal.stageDates[stage]!).getTime() }));
  const closedAt = indiaDateStart(deal.closedDate).getTime();
  const stageDays: Partial<Record<ScoredLeadStage, number>> = {};
  entered.forEach((entry, index) => {
    stageDays[entry.stage] = Math.max(0, ((entered[index + 1]?.at ?? closedAt) - entry.at) / DAY_MS);
  });
  const first = entered[0];
  const last = entered[entered.length - 1];
  return {
    outcome: deal.outcome, source: deal.source, budgetBand: deal.budgetBand, stageDays,
    lostAtStage: deal.outcome === "lost" ? last?.stage ?? null : null,
    lostReason: deal.outcome === "lost" ? deal.lostReason : null,
    daysToClose: deal.outcome === "won" && first ? Math.max(0, (closedAt - first.at) / DAY_MS) : null,
    dealValuePaise: deal.outcome === "won" ? deal.dealValuePaise : null
  };
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Won-deal medians per stage with their sample sizes, unfiltered; the caller applies the minimum sample. */
export function wonStageMedians(deals: readonly ClosedDealFacts[]): Partial<Record<ScoredLeadStage, { medianDays: number; sample: number }>> {
  const result: Partial<Record<ScoredLeadStage, { medianDays: number; sample: number }>> = {};
  for (const stage of SCORED_LEAD_STAGES) {
    const days = deals.filter((deal) => deal.outcome === "won" && deal.stageDays[stage] !== undefined).map((deal) => deal.stageDays[stage]!);
    const value = median(days);
    if (value !== null) result[stage] = { medianDays: round1(value), sample: days.length };
  }
  return result;
}

function stageBenchmark(stage: ScoredLeadStage, deals: readonly ClosedDealFacts[], minimum: number): StageBenchmark {
  const days = (outcome: "won" | "lost") => deals.filter((deal) => deal.outcome === outcome && deal.stageDays[stage] !== undefined).map((deal) => deal.stageDays[stage]!);
  const won = days("won");
  const lost = days("lost");
  const shown = (values: number[]) => values.length >= minimum ? round1(median(values)!) : null;
  return { stage, wonMedianDays: shown(won), wonSample: won.length, lostMedianDays: shown(lost), lostSample: lost.length };
}

function conversionRows(deals: readonly ClosedDealFacts[], key: (deal: ClosedDealFacts) => string | null, minimum: number): ConversionRow[] {
  const groups = new Map<string, { closed: number; won: number }>();
  for (const deal of deals) {
    const value = key(deal);
    if (value === null) continue;
    const group = groups.get(value) ?? { closed: 0, won: 0 };
    group.closed += 1;
    if (deal.outcome === "won") group.won += 1;
    groups.set(value, group);
  }
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right))
    .map(([value, group]) => ({ key: value, ...group, rate: group.closed >= minimum ? round1(100 * group.won / group.closed) : null }));
}

/** Whether a deal is known to have been in a pipeline stage (Won counts as reached by every won deal). */
function reachedStage(deal: ClosedDealFacts, stage: LeadStageKey): boolean {
  if (stage === "won") return deal.outcome === "won";
  return isScoredLeadStage(stage) && deal.stageDays[stage] !== undefined;
}

export function computeSalesBenchmarks(deals: readonly ClosedDealFacts[], minimum = SALES_BENCHMARK_MINIMUM_SAMPLE): SalesBenchmarks {
  const stageConversion = LEAD_PIPELINE_STAGES.slice(0, -1).map((fromStage, index) => {
    const later = LEAD_PIPELINE_STAGES.slice(index + 1);
    const entered = deals.filter((deal) => reachedStage(deal, fromStage));
    // A deal advanced when it is known to have reached any later stage, so a skipped stage is not a loss.
    const advanced = entered.filter((deal) => later.some((stage) => reachedStage(deal, stage))).length;
    return { fromStage, toStage: LEAD_PIPELINE_STAGES[index + 1]!, entered: entered.length, advanced,
      rate: entered.length >= minimum ? round1(100 * advanced / entered.length) : null };
  });
  const values = deals.filter((deal) => deal.outcome === "won" && deal.dealValuePaise !== null).map((deal) => deal.dealValuePaise!);
  const closeDays = deals.filter((deal) => deal.daysToClose !== null).map((deal) => deal.daysToClose!);
  const flags = new Map<string, { stage: LeadStageKey; lostReason: LeadLostReason; count: number }>();
  for (const deal of deals) {
    if (deal.outcome !== "lost" || !deal.lostAtStage || !deal.lostReason) continue;
    const id = `${deal.lostAtStage}:${deal.lostReason}`;
    const flag = flags.get(id) ?? { stage: deal.lostAtStage, lostReason: deal.lostReason, count: 0 };
    flag.count += 1;
    flags.set(id, flag);
  }
  return {
    minimumSample: minimum,
    closedDeals: deals.length,
    stages: SCORED_LEAD_STAGES.map((stage) => stageBenchmark(stage, deals, minimum)),
    stageConversion,
    bySource: conversionRows(deals, (deal) => deal.source, minimum),
    byBudgetBand: conversionRows(deals, (deal) => deal.budgetBand, minimum),
    // Whole rupees at the reporting boundary; the stored values stay integer paise.
    averageDealValueRupees: values.length >= minimum ? Math.round(values.reduce((total, value) => total + value, 0) / values.length / 100) : null,
    dealValueSample: values.length,
    medianDaysToClose: closeDays.length >= minimum ? round1(median(closeDays)!) : null,
    daysToCloseSample: closeDays.length,
    lostReasonFlags: [...flags.values()].filter((flag) => flag.count >= LOST_REASON_FLAG_FROM)
      .sort((left, right) => right.count - left.count || left.stage.localeCompare(right.stage) || left.lostReason.localeCompare(right.lostReason))
  };
}

const SITE_VISIT_GRACE_DAYS = 3;
const ESTIMATE_NO_REPLY_DAYS = 5;
const NEGOTIATION_LONG_DAYS = 10;

/** The first action-plan rule that applies to a lead, or null. */
export function suggestLeadNextStep(input: {
  stage: LeadStageKey; daysInStage: number | null; siteVisitWonMedianDays: number | null;
  stageEnteredAt?: string | null; activities: readonly LeadHealthActivity[]; now: Date;
}): LeadSuggestionRule | null {
  const { stage, daysInStage, now } = input;
  if (stage === "site_visit" && daysInStage !== null && input.siteVisitWonMedianDays !== null
    && daysInStage > input.siteVisitWonMedianDays + SITE_VISIT_GRACE_DAYS) return "site_visit_stalled";
  if (stage === "estimate_sent") {
    const since = input.stageEnteredAt ? new Date(input.stageEnteredAt).getTime() : null;
    const replies = input.activities
      .filter((activity) => activity.outcome === "reached" && (since === null || new Date(activity.occurredAt).getTime() >= since))
      .map((activity) => new Date(activity.occurredAt).getTime());
    const lastHeard = replies.length ? Math.max(...replies) : since;
    if (lastHeard !== null && now.getTime() - lastHeard >= ESTIMATE_NO_REPLY_DAYS * DAY_MS) return "estimate_no_reply";
  }
  if (stage === "negotiation" && daysInStage !== null && daysInStage > NEGOTIATION_LONG_DAYS) return "negotiation_long";
  return null;
}

export function leadBenchmarkComparison(input: {
  stage: LeadStageKey; daysInStage: number | null; stageEnteredAt?: string | null;
  activities: readonly LeadHealthActivity[]; benchmarks: SalesBenchmarks; now: Date;
}): LeadBenchmarkComparison | null {
  if (!isScoredLeadStage(input.stage)) return null;
  const row = input.benchmarks.stages.find((stage) => stage.stage === input.stage)!;
  const siteVisit = input.benchmarks.stages.find((stage) => stage.stage === "site_visit")!;
  const rule = suggestLeadNextStep({ stage: input.stage, daysInStage: input.daysInStage, siteVisitWonMedianDays: siteVisit.wonMedianDays,
    stageEnteredAt: input.stageEnteredAt, activities: input.activities, now: input.now });
  return {
    stage: input.stage, daysInStage: input.daysInStage,
    wonMedianDays: row.wonMedianDays, wonSample: row.wonSample, lostMedianDays: row.lostMedianDays, lostSample: row.lostSample,
    minimumSample: input.benchmarks.minimumSample,
    suggestion: rule ? { rule, text: LEAD_SUGGESTION_TEXT[rule] } : null
  };
}
