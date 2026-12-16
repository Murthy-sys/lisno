import { useId } from "react";

import { SALES_BENCHMARK_MINIMUM_SAMPLE } from "../../../../shared/leads/leadHealth";
import type { Lead } from "../../api/types";
import { dayCount, formatLeadDateTime } from "./leadFollowUpPresentation";
import {
  NO_SCORE_LABEL,
  leadHealthFactorRows,
  leadHealthLabel,
  leadHealthSummary,
  noScoreReason,
  redDecisionDays
} from "./leadHealthPresentation";

/** List-row form: "Amber 46", "No score yet", or nothing for Nurture, Won and Lost leads. */
export function LeadHealthBadge({ lead }: { lead: Pick<Lead, "stage" | "health"> }) {
  const summary = leadHealthSummary(lead);
  if (!summary) return null;
  return summary.kind === "scored"
    ? <span className={`lead-health lead-health--${summary.band}`}><span className="sr-only">Health: </span>{summary.label}</span>
    : <span className="lead-health lead-health--none"><span className="sr-only">Health: </span>{NO_SCORE_LABEL}</span>;
}

/** The stored score, its four factors and when it was calculated. Displays backend values only. */
export function LeadHealthPanel({ lead, headingLevel = "h2" }: { lead: Pick<Lead, "stage" | "health">; headingLevel?: "h2" | "h3" }) {
  const titleId = useId();
  const Heading = headingLevel;
  const health = lead.health ?? null;
  const calculated = health ? formatLeadDateTime(health.calculatedAt) : null;
  return <section className="lead-health-panel" aria-labelledby={titleId}>
    <Heading id={titleId}>Lead health</Heading>
    {health ? <>
      <p className="lead-health-panel__score">
        <span className={`lead-health lead-health--${health.band}`}>{leadHealthLabel(health)}</span>
        <span className="lead-health-panel__scale">out of 100</span>
      </p>
      <dl className="lead-health-panel__factors" aria-label="Score factors">
        {leadHealthFactorRows(health).map((row) => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
      </dl>
      {health.progressBasis === "default" ? <p className="lead-health-panel__note">
        Progress uses default stage targets until {SALES_BENCHMARK_MINIMUM_SAMPLE} won deals are recorded.
      </p> : null}
      <p className="lead-health-panel__calculated">
        {calculated ? <>Calculated <time dateTime={health.calculatedAt}>{calculated}</time></> : "Calculation time not recorded"}
      </p>
    </> : <>
      <p className="lead-health-panel__score"><span className="lead-health lead-health--none">{NO_SCORE_LABEL}</span></p>
      <p className="lead-health-panel__note">{noScoreReason(lead.stage)}</p>
    </>}
  </section>;
}

/** Shown above the stage control once a lead has been Red long enough. It never moves the lead itself. */
export function LeadRedDecisionPrompt({ lead }: { lead: Pick<Lead, "health"> }) {
  const days = redDecisionDays(lead.health);
  if (days === null) return null;
  return <p className="lead-red-prompt" role="status">This lead has been Red for {dayCount(days)}. Move it to Nurture or Lost.</p>;
}
