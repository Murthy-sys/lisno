import type { LeadLostReason, LeadStageKey } from "./lead-follow-up.js";
import type { LeadBudgetBand } from "./project-initiation.js";

/** Dependency-free lead health and benchmark values shared by the API and the screens. */
export const LEAD_HEALTH_BANDS = ["green", "amber", "red"] as const;
export type LeadHealthBand = (typeof LEAD_HEALTH_BANDS)[number];
export const LEAD_HEALTH_BAND_LABELS: Record<LeadHealthBand, string> = { green: "Green", amber: "Amber", red: "Red" };
export const LEAD_HEALTH_GREEN_FROM = 70;
export const LEAD_HEALTH_AMBER_FROM = 40;

export const LEAD_HEALTH_MAX = { sla: 30, firstCall: 10, nextActions: 20, frequency: 25, interactionType: 20, progress: 25 } as const;
export const LEAD_HEALTH_FACTOR_LABELS = {
  sla: "SLA adherence", frequency: "Interaction frequency", interactionType: "Interaction type", progress: "Progress"
} as const;

/** Stages that carry a score: open, and not parked in Nurture. */
export const SCORED_LEAD_STAGES = [
  "new_lead", "contacted", "site_visit", "design_meeting", "estimate_in_progress", "estimate_sent", "negotiation"
] as const satisfies readonly LeadStageKey[];
export type ScoredLeadStage = (typeof SCORED_LEAD_STAGES)[number];

/** Follow-ups a lead in each stage needs per week. */
export const LEAD_WEEKLY_FOLLOW_UPS_NEEDED: Record<ScoredLeadStage, number> = {
  new_lead: 2, contacted: 1, site_visit: 1, design_meeting: 1, estimate_in_progress: 1, estimate_sent: 2, negotiation: 2
};
/** Days a lead should spend in each stage, used until enough won deals give a real median. */
export const LEAD_DEFAULT_STAGE_TARGET_DAYS: Record<ScoredLeadStage, number> = {
  new_lead: 2, contacted: 4, site_visit: 5, design_meeting: 5, estimate_in_progress: 5, estimate_sent: 5, negotiation: 10
};

/** Sales working hours in Asia/Kolkata; 0 is Sunday. */
export const SALES_WORKING_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6];
export const SALES_WORKING_START_MINUTE = 10 * 60;
export const SALES_WORKING_END_MINUTE = 19 * 60;
export const LEAD_FIRST_CALL_WORKING_MINUTES = 120;

export const LEAD_FREQUENCY_WINDOW_DAYS = 7;
export const LEAD_INTERACTION_WINDOW_DAYS = 14;
export const LEAD_RED_DECISION_DAYS = 14;
export const SALES_BENCHMARK_MINIMUM_SAMPLE = 5;

export type LeadHealthProgressBasis = "benchmark" | "default";
export interface LeadHealth {
  score: number;
  band: LeadHealthBand;
  factors: { sla: number; frequency: number; interactionType: number; progress: number };
  /** When the lead entered its current band. */
  bandSince: string;
  progressBasis: LeadHealthProgressBasis;
  calculatedAt: string;
}

export interface StageBenchmark {
  stage: ScoredLeadStage;
  wonMedianDays: number | null;
  wonSample: number;
  lostMedianDays: number | null;
  lostSample: number;
}
export const LEAD_SUGGESTION_RULES = ["site_visit_stalled", "estimate_no_reply", "negotiation_long"] as const;
export type LeadSuggestionRule = (typeof LEAD_SUGGESTION_RULES)[number];
export const LEAD_SUGGESTION_TEXT: Record<LeadSuggestionRule, string> = {
  site_visit_stalled: "Book a design meeting this week.",
  estimate_no_reply: "Call to walk through the estimate; offer the next tier down.",
  negotiation_long: "Set up a closing meeting with Tushar."
};
/** One lead against how closed deals moved through its current stage. */
export interface LeadBenchmarkComparison {
  stage: ScoredLeadStage;
  daysInStage: number | null;
  wonMedianDays: number | null;
  wonSample: number;
  lostMedianDays: number | null;
  lostSample: number;
  minimumSample: number;
  suggestion: { rule: LeadSuggestionRule; text: string } | null;
}
export interface ConversionRow { key: string; closed: number; won: number; rate: number | null; }
export interface SalesBenchmarks {
  minimumSample: number;
  closedDeals: number;
  stages: StageBenchmark[];
  stageConversion: Array<{ fromStage: LeadStageKey; toStage: LeadStageKey; entered: number; advanced: number; skipped: number; insufficient: number; rate: number | null }>;
  bySource: ConversionRow[];
  byBudgetBand: ConversionRow[];
  averageDealValueRupees: number | null;
  dealValueSample: number;
  averageDaysToClose: number | null;
  medianDaysToClose: number | null;
  daysToCloseSample: number;
  lostReasonFlags: Array<{ stage: LeadStageKey; lostReason: LeadLostReason; count: number }>;
}
export const LOST_REASON_FLAG_FROM = 3;

export const HISTORICAL_DEAL_OUTCOMES = ["won", "lost"] as const;
export type HistoricalDealOutcome = (typeof HISTORICAL_DEAL_OUTCOMES)[number];
export const HISTORICAL_DEAL_SOURCE_MAX_LENGTH = 200;
export const HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH = 60;
/** A closed deal from before stage dates were recorded, entered by hand for benchmarks only. */
export interface HistoricalDeal {
  id: string;
  outcome: HistoricalDealOutcome;
  source: string;
  budgetBand: LeadBudgetBand | null;
  propertyType: string;
  /** Asia/Kolkata calendar date (YYYY-MM-DD) the deal entered each stage it passed through. */
  stageDates: Partial<Record<ScoredLeadStage, string>>;
  closedDate: string;
  lostReason: LeadLostReason | null;
  /** Integer paise; won deals only. */
  dealValuePaise: number | null;
  enteredById: string;
  createdAt: string;
  updatedAt: string;
}
