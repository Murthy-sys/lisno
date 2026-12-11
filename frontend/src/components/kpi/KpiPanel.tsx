import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { KpiBreakdown } from "./KpiBreakdown";
import { KpiScore } from "./KpiScore";
import { SelectMenu } from "../ui/SelectMenu";
import { Surface } from "../ui/Surface";
import { Button } from "../ui/Button";
import { kpiQueryOptions, reviewPeriod } from "../../features/designer/designerApi";

const periodOptions = [
  { value: "0", label: "Current month" },
  { value: "-1", label: "Previous month" }
];

/**
 * The shared performance panel. Designers and every operational or worker role
 * score on the same KPI: components that need design data report "not
 * available" for operational work and their weight redistributes, so one panel
 * serves both without a role-specific variant.
 */
export function KpiPanel({ userId, presentation }: { userId: string; presentation?: "procurement" }) {
  const [periodOffset, setPeriodOffset] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const period = reviewPeriod(periodOffset);
  const kpiQuery = useQuery(kpiQueryOptions(userId, period));

  if (kpiQuery.isPending || kpiQuery.isError) return (
    <Surface as="section" className="designer-kpi" aria-label="Personal performance">
      <div className="designer-kpi__identity"><h2>KPI overview</h2></div>
      {kpiQuery.isPending ? <p role="status">Loading performance…</p> : (
        <div role="alert"><p>Performance could not be loaded.</p><Button variant="secondary" onClick={() => void kpiQuery.refetch()}>Retry performance</Button></div>
      )}
    </Surface>
  );
  const kpi = kpiQuery.data;

  return (
    <Surface as="section" className="designer-kpi ui-expansion-panel" aria-labelledby="kpi-title">
      <div className="designer-kpi__summary">
        <div className="designer-kpi__identity">
          <p className="eyebrow">Personal performance</p>
          <h2 id="kpi-title">KPI overview</h2>
        </div>
        <KpiScore score={kpi.score} />
        {presentation === "procurement" ? <progress className="procurement-kpi-progress" aria-label="Performance score out of 100" max={100} value={Math.min(100, Math.max(0, kpi.score))}/> : null}
        <div className="designer-kpi__controls">
          <SelectMenu
            id="reporting-period"
            className="designer-kpi__period"
            label="Reporting period"
            value={String(periodOffset)}
            options={periodOptions}
            onChange={(next) => setPeriodOffset(Number(next))}
          />
          <button
            type="button"
            className="designer-kpi__toggle ui-expansion-trigger"
            aria-expanded={expanded}
            aria-controls="designer-kpi-breakdown"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "Hide breakdown" : "Show breakdown"}
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="designer-kpi__content" id="designer-kpi-breakdown">
          <KpiBreakdown components={kpi.components} />
        </div>
      ) : null}
    </Surface>
  );
}
