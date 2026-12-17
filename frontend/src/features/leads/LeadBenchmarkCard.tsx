import { Link } from "react-router-dom";
import { useId } from "react";

import type { LeadBenchmarkComparison } from "../../../../shared/leads/leadHealth";
import { leadBudgetLabel } from "./leadSiteScopePresentation";
import type { Lead } from "../../api/types";
import { leadStageLabels } from "./leadFollowUpPresentation";

const dayFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const days = (value: number) => `${dayFormatter.format(value)} ${value === 1 ? "day" : "days"}`;

interface Row { key: string; label: string; value: number | null; missing: string; }

const leadContext = (lead: Lead) => [lead.propertyType, leadBudgetLabel(lead)].filter(Boolean).join(" · ");

/** Inline summary uses the list response. No additional requests per row. */
export function LeadBenchmarkSummary({ lead, path }: { lead: Lead; path: string }) {
  const b = lead.benchmark;
  if (!b || b.stage !== lead.stage) return null;
  const metric = (value: number | null, sample: number) => value === null
    ? `Not enough deals (${sample} of ${b.minimumSample})`
    : `${days(value)} (${sample} ${sample === 1 ? "deal" : "deals"})`;
  return <aside className="lead-comparison-line" aria-label="Stage comparison">
    <span><strong>Won median</strong> {metric(b.wonMedianDays, b.wonSample)}</span>
    <span><strong>Lost median</strong> {metric(b.lostMedianDays, b.lostSample)}</span>
    {b.suggestion && <span className="lead-comparison-line__action">
      <strong>{leadContext(lead) || "Next step"}</strong> {b.suggestion.text}
    </span>}
    <Link to={path} aria-label={`Compare ${lead.projectName} with closed deals`}>View comparison</Link>
  </aside>;
}

/** One lead against how closed deals moved through its current stage. Every figure comes from the backend. */
export function LeadBenchmarkCard({ benchmark, lead }: { benchmark: LeadBenchmarkComparison | null | undefined; lead: Lead }) {
  const titleId = useId();
  if (!benchmark) return null;
  const notEnough = (sample: number) => `Not enough closed deals yet (${sample} of ${benchmark.minimumSample})`;
  const rows: Row[] = [
    { key: "lead", label: "This lead", value: benchmark.daysInStage, missing: "Stage date not recorded" },
    { key: "won", label: "Won deals (median)", value: benchmark.wonMedianDays, missing: notEnough(benchmark.wonSample) },
    { key: "lost", label: "Lost deals (median)", value: benchmark.lostMedianDays, missing: notEnough(benchmark.lostSample) }
  ];
  const context = leadContext(lead);
  const largest = Math.max(0, ...rows.map((row) => row.value ?? 0));
  return <section className="lead-benchmark" aria-labelledby={titleId}>
    <h2 id={titleId}>Compared with closed deals</h2>
    <p className="lead-benchmark__stage">Days in {leadStageLabels[benchmark.stage] ?? benchmark.stage}</p>
    {!lead.stageEnteredAt && benchmark.daysInStage !== null ? <p className="lead-benchmark__stage">Current duration estimated from lead creation.</p> : null}
    {(benchmark.wonMedianDays !== null || benchmark.lostMedianDays !== null) &&
      <p className="lead-benchmark__stage">Sample sizes · {benchmark.wonSample} won · {benchmark.lostSample} lost</p>}
    <dl className="lead-benchmark__rows">
      {rows.map((row) => <div key={row.key} className={`lead-benchmark__row lead-benchmark__row--${row.key}`}>
        <dt>{row.label}</dt>
        <dd>
          {row.value === null ? <span className="lead-benchmark__missing">{row.missing}</span> : <>
            {/* Decorative: the figure beside it carries the value. */}
            <span className="lead-benchmark__track" aria-hidden="true">
              <span className="lead-benchmark__bar" style={{ inlineSize: `${largest > 0 ? Math.round((row.value / largest) * 100) : 0}%` }} />
            </span>
            <span className="lead-benchmark__value">{days(row.value)}</span>
          </>}
        </dd>
      </div>)}
    </dl>
    {benchmark.suggestion ? <div className="lead-benchmark__suggestion">
      <h3>Suggested next step</h3>
      {context && <p className="lead-benchmark__stage">{context}</p>}
      <p>{benchmark.suggestion.text}</p>
    </div> : null}
  </section>;
}
