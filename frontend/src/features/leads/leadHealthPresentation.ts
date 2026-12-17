import {
  LEAD_HEALTH_BAND_LABELS,
  LEAD_HEALTH_FACTOR_LABELS,
  LEAD_HEALTH_MAX,
  LEAD_RED_DECISION_DAYS,
  SCORED_LEAD_STAGES,
  type LeadHealth,
  type LeadHealthBand
} from "../../../../shared/leads/leadHealth";
import { CLOSED_LEAD_STAGES } from "../../../../shared/leads/leadFollowUp";
import type { Lead, LeadStage } from "../../api/types";
import { daysInStage } from "./leadFollowUpPresentation";

/** The score and benchmarks are calculated by the backend; these helpers only word what it returned. */

const isScoredStage = (stage: LeadStage) => (SCORED_LEAD_STAGES as readonly LeadStage[]).includes(stage);

export type LeadHealthSummary =
  | { kind: "scored"; band: LeadHealthBand; label: string }
  | { kind: "unscored" };

/**
 * What a list row shows: "Amber 46" for a scored lead, "No score yet" for an active lead
 * without a score, and nothing (null) for Nurture, Won and Lost leads.
 */
export function leadHealthSummary(lead: Pick<Lead, "stage" | "health">): LeadHealthSummary | null {
  if (!isScoredStage(lead.stage)) return null;
  if (!lead.health) return { kind: "unscored" };
  return { kind: "scored", band: lead.health.band, label: leadHealthLabel(lead.health) };
}

/** "Amber 46": the band is always named in words, never shown by color alone. */
export function leadHealthLabel(health: Pick<LeadHealth, "band" | "score">): string {
  return `${LEAD_HEALTH_BAND_LABELS[health.band] ?? health.band} ${health.score}`;
}

export const NO_SCORE_LABEL = "No score yet";

/** Why a lead has no score, by case. */
export function noScoreReason(stage: LeadStage): string {
  if (stage === "nurture") return "Leads in Nurture are not scored. Scoring restarts when the lead moves back to an active stage.";
  if (CLOSED_LEAD_STAGES.includes(stage)) return "Won and Lost leads are not scored.";
  return "The score will appear after the next health calculation.";
}

const pointsFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const FACTOR_ORDER = ["sla", "frequency", "interactionType", "progress"] as const;

/** The four factors in display order, e.g. { label: "SLA adherence", value: "24 / 30" }. */
export function leadHealthFactorRows(health: Pick<LeadHealth, "factors">): Array<{ key: (typeof FACTOR_ORDER)[number]; label: string; value: string }> {
  return FACTOR_ORDER.map((key) => ({
    key,
    label: LEAD_HEALTH_FACTOR_LABELS[key],
    value: `${pointsFormatter.format(health.factors[key])} / ${LEAD_HEALTH_MAX[key]}`
  }));
}

/**
 * Whole days the lead has been Red, once that reaches the decision threshold; otherwise null.
 * Counts elapsed time from the stored band date, the same way the backend decides the alert.
 */
export function redDecisionDays(health: Pick<LeadHealth, "band" | "bandSince"> | null | undefined, now: Date = new Date()): number | null {
  if (!health || health.band !== "red") return null;
  const days = daysInStage(health.bandSince, now);
  return days !== null && days >= LEAD_RED_DECISION_DAYS ? days : null;
}
