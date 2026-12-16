import { useId } from "react";

import type { LeadBenchmarkComparison } from "../../../../shared/leads/leadHealth";
import { leadStageLabels } from "./leadFollowUpPresentation";

const dayFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const days = (value: number) => `${dayFormatter.format(value)} ${value === 1 ? "day" : "days"}`;

interface Row { key: string; label: string; value: number | null; missing: string; }

/** One lead against how closed deals moved through its current stage. Every figure comes from the backend. */
export function LeadBenchmarkCard({ benchmark }: { benchmark: LeadBenchmarkComparison | null | undefined }) {
  const titleId = useId();
  if (!benchmark) return null;
  const notEnough = (sample: number) => `Not enough closed deals yet (${sample} of ${benchmark.minimumSample})`;
  const rows: Row[] = [
    { key: "lead", label: "This lead", value: benchmark.daysInStage, missing: "Stage date not recorded" },
    { key: "won", label: "Won deals (median)", value: benchmark.wonMedianDays, missing: notEnough(benchmark.wonSample) },
    { key: "lost", label: "Lost deals (median)", value: benchmark.lostMedianDays, missing: notEnough(benchmark.lostSample) }
  ];
  const largest = Math.max(0, ...rows.map((row) => row.value ?? 0));
  return <section className="lead-benchmark" aria-labelledby={titleId}>
    <h2 id={titleId}>Compared with closed deals</h2>
    <p className="lead-benchmark__stage">Days in {leadStageLabels[benchmark.stage] ?? benchmark.stage}</p>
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
      <p>{benchmark.suggestion.text}</p>
    </div> : null}
  </section>;
}
