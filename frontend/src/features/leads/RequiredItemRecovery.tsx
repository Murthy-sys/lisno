import { useId } from "react";
import { KNOWLEDGE_MODE_TIER_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
import { estimatePricingModeLabels, type ConfiguredLineDraft } from "./configuredEstimate";
import type { EstimatorRequiredSelection } from "./estimatorRecommendationSelection";

type Props = {
  selection: EstimatorRequiredSelection | null;
  busy: boolean;
  onRefresh: () => void;
  onReview: (roomId: string, mainLineId: string) => void;
  onResolve: (line: ConfiguredLineDraft) => void;
};

export function RequiredItemRecovery({ selection, busy, onRefresh, onReview, onResolve }: Props) {
  const id = useId();
  if (!selection?.recovery.length) return null;
  return <section aria-labelledby={id} className="configured-estimate-refresh">
    <div>
      <h3 id={id}>Review required items</h3>
      <ul>{selection.recovery.map(issue => (
        <li key={JSON.stringify([issue.roomId, issue.key])}>
          <strong>{[issue.roomName, issue.basketName, issue.itemName].filter(Boolean).join(" · ")}</strong>
          <p>{issue.reason}</p>
          {issue.choices.map(line => (
            <button key={`${line.modeTier}:${line.pricingMode}`} type="button" className="button button--secondary" disabled={busy}
              onClick={() => onResolve(line)}>
              Add {line.mainLineName} with {KNOWLEDGE_MODE_TIER_LABELS[line.modeTier ?? "signature"]} · {estimatePricingModeLabels[line.pricingMode ?? "sub_vendor"]}
            </button>
          ))}
          {issue.sources.map(source => (
            <button key={source.id} type="button" className="button button--secondary" disabled={busy}
              onClick={() => onReview(issue.roomId, source.id)}>
              Review source · {source.name}
            </button>
          ))}
        </li>
      ))}</ul>
      <button type="button" className="button button--secondary" disabled={busy} onClick={onRefresh}>
        Retry required items
      </button>
    </div>
  </section>;
}
