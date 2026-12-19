import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ClaudeDraftOutput, ClaudeDraftSelection } from "../../../../backend/src/contracts/estimate-claude";
import { EstimateClaudeDraft } from "./EstimateClaudeDraft";
import { useEstimateDraftEligibility } from "./EstimateDesignBrief";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import { readDraftRules, reviewClaudeSelection } from "./claudeSelection";
import type { ConfiguredLineDraft } from "./configuredEstimate";
import { leadKeys, type EstimateDraft, type EstimateDraftSaveInput } from "./leadsApi";

type Props = Omit<Parameters<typeof reviewClaudeSelection>[0], "eligibility" | "rules"> & {
  actorId: string;
  estimate: EstimateDraft;
  disabled: boolean;
  requestMissing: (draft: MissingItemDraft) => void;
  add: (items: ConfiguredLineDraft[], review: NonNullable<EstimateDraftSaveInput["claudeReview"]>) => boolean;
};

export function ClaudeDraftWorkflow({ actorId, estimate, disabled, requestMissing, add, ...context }: Props) {
  const [result, setResult] = useState<ClaudeDraftOutput>();
  const eligibility = useEstimateDraftEligibility(actorId, estimate.id, estimate.version, Boolean(result));
  const ids = useMemo(() => [...new Set([...(result?.suggestions.map(row => row.mainLineId) ?? []),
    ...context.lines.filter(line => line.included && !line.sourceMissing).map(line => line.mainLineId)])].sort(), [result, context.lines]);
  const rules = useQuery({
    queryKey: [...leadKeys.all, "draft-rules", actorId, estimate.id, estimate.version, eligibility.data?.fingerprint, ids],
    enabled: Boolean(result && eligibility.isSuccess), retry: false, queryFn: () => readDraftRules(ids)
  });
  const calculate = (output: ClaudeDraftOutput, choices: ClaudeDraftSelection[]) =>
    reviewClaudeSelection({ ...context, eligibility: eligibility.data, rules: rules.data }, output, choices);
  return <>
    {(rules.isError || eligibility.isError) && <p role="alert">Item rules could not be checked.
      <button type="button" onClick={() => { void eligibility.refetch(); void rules.refetch(); }}>Retry item checks</button></p>}
    <EstimateClaudeDraft estimate={estimate} disabled={disabled || Boolean(result && (!rules.isSuccess ||
      rules.isFetching || !eligibility.isSuccess || eligibility.isFetching))} onSuggestions={setResult}
      onRequestMissingItem={requestMissing} preview={(output, choices) => calculate(output, choices).preview}
      onApply={(job, selections) => {
        if (disabled || !job.result || !eligibility.isSuccess || !rules.isSuccess) return false;
        const { preview, added } = calculate(job.result, selections);
        if (preview.issues.length || !added.length || added.length !== selections.length) return false;
        return add(added, { jobId: job.id, fingerprint: job.fingerprint, selections });
      }} />
  </>;
}
