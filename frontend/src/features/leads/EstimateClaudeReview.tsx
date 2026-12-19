import { useMutation } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClaudeDraftInputs, ClaudeDraftJob, ClaudeDraftOutput, ClaudeDraftSelection, ClaudeDraftSuggestion } from "../../../../backend/src/contracts/estimate-claude";
import type { LeadBudgetBand } from "../../../../shared/projects/projectInitiation";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { configuredQuantityUnits, estimatePricingModeLabels } from "./configuredEstimate";
import { leadBudgetLabel } from "./leadSiteScopePresentation";
import type { EstimateClaudeDraftProps } from "./EstimateClaudeDraft";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const display = (amount: number | null) => amount == null ? "Incomplete" : inr.format(amount / 100);
const lakh = 10_000_000; // paise
const bounds: Record<LeadBudgetBand, [number, number]> = {
  under_10l: [0, 10 * lakh - 1], "10_15l": [10 * lakh, 15 * lakh], "15_20l": [15 * lakh, 20 * lakh],
  "20_30l": [20 * lakh, 30 * lakh], "30_50l": [30 * lakh, 50 * lakh], "50l_1cr": [50 * lakh, 100 * lakh],
  above_1cr: [100 * lakh + 1, Infinity]
};
export function compareClaudeBudget(total: number | null, budget: Pick<ClaudeDraftInputs, "budgetBand" | "budgetMin" | "budgetMax">) {
  if (total === null) return "Incomplete estimate";
  const { budgetBand, budgetMin, budgetMax } = budget;
  const range = budgetBand && Object.hasOwn(bounds, budgetBand) ? bounds[budgetBand as LeadBudgetBand]
    : budgetMin != null && budgetMax != null && budgetMax > 0 && budgetMin >= 0 && budgetMax >= budgetMin
      ? [Math.round(budgetMin * 100), Math.round(budgetMax * 100)] : null;
  if (!range) return "No budget captured";
  return total < range[0] ? "Below budget" : total > range[1] ? "Above budget" : "Within budget";
}

type Editable = Pick<ClaudeDraftSuggestion, "modeTier" | "pricingMode" | "basis">;
type Row = Editable & { quantity: string; decision: "accepted" | "rejected" | "open" };
const basisLabel = { manual: "Manual quantity", floor: "Measured floor", ceiling: "Measured ceiling", walls: "Net wall area", perimeter: "Measured perimeter" };
const choiceId = (choice: Pick<Editable, "modeTier" | "pricingMode">) => choice.modeTier + ":" + choice.pricingMode;
function initial(suggestion: ClaudeDraftSuggestion): Row {
  return { quantity: suggestion.quantity?.toString() ?? "", modeTier: suggestion.modeTier,
    pricingMode: suggestion.pricingMode, basis: suggestion.basis, decision: "open" };
}

interface Props extends EstimateClaudeDraftProps {
  inputs: ClaudeDraftInputs;
  job: ClaudeDraftJob;
  jobPath: string;
  result: ClaudeDraftOutput;
  onStale: () => void;
}
export function ClaudeReview({ estimate, disabled, job, jobPath, inputs, result, preview, onApply, onStale, onRequestMissingItem, onSuggestions }: Props) {
  const reported = useRef<ClaudeDraftOutput | null>(null);
  useEffect(() => {
    if (onSuggestions && reported.current !== result) {
      reported.current = result;
      onSuggestions(result);
    }
  }, [onSuggestions, result]);
  const [rows, setRows] = useState(() => result.suggestions.map(initial));
  const [applied, setApplied] = useState(false);
  const [failure, setFailure] = useState("");
  // The estimate may have refreshed while the server checked a selection.
  const latest = useRef({ disabled, onApply });
  useLayoutEffect(() => { latest.current = { disabled, onApply }; }, [disabled, onApply]);
  const catalogue = useMemo(() => new Map(inputs.candidates.map(item => [item.mainLineId, item])), [inputs.candidates]);
  const selections = useMemo(() => rows.map((row, index): ClaudeDraftSelection => ({
    index, quantity: Number(row.quantity), modeTier: row.modeTier, pricingMode: row.pricingMode, basis: row.basis
  })), [rows]);
  const accepted = useMemo(() => selections.filter(item => rows[item.index].decision === "accepted"), [selections, rows]);
  const proposed = useMemo(() => preview(result, selections.filter(item => item.quantity > 0)), [preview, result, selections]);
  const totals = useMemo(() => preview(result, accepted), [preview, result, accepted]);
  const details = result.suggestions.map((item, index) => {
    const candidate = catalogue.get(item.mainLineId);
    const line = proposed.items.find(entry => entry.index === index);
    const value = selections[index];
    const issue = !candidate || !candidate.roomIds.includes(item.roomId) || candidate.unit !== item.unit
      ? "This item or unit is no longer available for this room."
      : candidate.dimensionsMandatory && value.basis === "manual" ? "This item requires dimensions in Estimate Builder."
      : configuredQuantityUnits(value.quantity, candidate.decimalScale, true) === null ? `Enter a positive quantity with up to ${candidate.decimalScale} decimal places.`
      : !candidate.choices.some(choice => choiceId(choice) === choiceId(value)) ? "Choose a current tier and pricing method."
      : line?.issue || (line?.amountPaise == null ? "Price unavailable. Review this item in Estimate Builder." : undefined);
    return { item, index, candidate, line, issue };
  });
  const eligible = details.filter(entry => !entry.issue && rows[entry.index].decision === "open");
  const unresolved = details.some(entry => entry.issue && rows[entry.index].decision === "accepted");
  const rejected = rows.filter(row => row.decision === "rejected").length;
  const validate = useMutation({
    mutationFn: (selected: ClaudeDraftSelection[]) => apiClient.post<{ valid: true }>(`${jobPath}/validate`,
      { fingerprint: job.fingerprint, selections: selected }, { showGlobalLoader: false })
  });
  const locked = disabled || validate.isPending || applied;
  const edit = (index: number, change: Partial<Row>) => {
    setFailure("");
    validate.reset();
    setRows(current => current.map((item, position) => index === position ? { ...item, decision: "open", ...change } : item));
  };
  const canApply = !locked && accepted.length > 0 && !unresolved && !totals.issues.length;
  function apply() {
    if (!canApply) return;
    setFailure("");
    validate.mutate(accepted, {
      onSuccess: (data, selected) => {
        if (data?.valid !== true || latest.current.disabled || !latest.current.onApply(job, selected)) {
          setFailure("The estimate changed. Review the latest draft before applying these items.");
          onStale();
          return;
        }
        setApplied(true);
      },
      onError: () => onStale()
    });
  }
  if (applied) return <p role="status">Items added to Estimate Builder. Review the changes and choose Save draft.</p>;
  const roomLabel = (id: string) => {
    const label = estimate.rooms.find(room => room.id === id)?.label;
    return typeof label === "string" ? label : "Unavailable room";
  };
  return <section aria-label="Review Claude suggestions">
    <h5>Review suggestions</h5>
    <p>Rates and amounts include GST. Editing an accepted item returns it to review.</p>
    {inputs.rooms.map(room => {
      const group = details.filter(entry => entry.item.roomId === room.roomId);
      if (!group.length) return null;
      return <section className="estimate-claude__room" key={room.roomId} aria-label={roomLabel(room.roomId)}>
        <h5>{roomLabel(room.roomId)}</h5>
        {group.map(({ item, index, candidate, line, issue }) => {
          const row = rows[index], name = candidate?.name ?? "Unavailable item";
          const label = `${name} in ${roomLabel(room.roomId)}`;
          return <fieldset key={index} disabled={locked}>
            <legend>{name} · {row.decision === "accepted" ? "Accepted" : row.decision === "rejected" ? "Rejected" : "For review"}</legend>
            <p>{item.rationale}</p>
            <p>{basisLabel[row.basis]} · {item.unit}</p>
            {row.decision === "rejected" ? <Button variant="quiet" size="compact" onClick={() => edit(index, {})}>Undo rejection</Button> : <>
              <div className="estimate-brief__fields">
                <label>Quantity ({item.unit})<input aria-label={`Quantity for ${label}`} type="number" inputMode="decimal" min={0}
                  step={1 / 10 ** (candidate?.decimalScale ?? 0)} value={row.quantity} disabled={candidate?.dimensionsMandatory}
                  onChange={event => edit(index, { quantity: event.target.value, basis: "manual" })} /></label>
                <label>Tier and pricing method<select aria-label={`Tier and pricing method for ${label}`} value={choiceId(row)}
                  onChange={event => {
                    const choice = candidate?.choices.find(value => choiceId(value) === event.target.value);
                    if (choice) edit(index, choice);
                  }}>
                  {candidate?.choices.map(choice => <option key={choiceId(choice)} value={choiceId(choice)}>
                    {choice.modeTier} · {estimatePricingModeLabels[choice.pricingMode]}
                  </option>)}
                </select></label>
              </div>
              {row.basis === "manual" && item.basis !== "manual" &&
                <Button variant="quiet" size="compact" onClick={() => edit(index, { basis: item.basis, quantity: item.quantity?.toString() ?? "" })}>Restore measured quantity</Button>}
              {issue ? <p role="status">{issue}</p> : line && <p>Rate {display(line.ratePaise)} · Amount {display(line.amountPaise)}
                {line.adjustmentPaise ? " · Quantity adjustment " + display(line.adjustmentPaise) : ""}</p>}
              <div className="estimate-brief__actions">
                <Button size="compact" variant="secondary" disabled={Boolean(issue) && row.decision !== "accepted"}
                  onClick={() => edit(index, { decision: row.decision === "accepted" ? "open" : "accepted" })}>
                  {row.decision === "accepted" ? "Undo acceptance" : "Accept item"}
                </Button>
                <Button size="compact" variant="quiet" onClick={() => edit(index, { decision: "rejected" })}>Reject item</Button>
              </div>
            </>}
          </fieldset>;
        })}
      </section>;
    })}
    {result.unknowns.length > 0 && <section aria-label="Unmatched work">
      <h5>Unmatched work</h5>
      {result.unknowns.map((item, index) => <div key={index}>
        <p>{roomLabel(item.roomId)} · {item.description} · {item.reason}</p>
        <Button variant="secondary" size="compact" disabled={locked} onClick={() =>
          onRequestMissingItem({ roomId: item.roomId, description: item.description, query: item.description })}>Request missing item</Button>
      </div>)}
    </section>}
    <h5>Preview of accepted work</h5>
    <p>{accepted.length} accepted · {rejected} rejected · {rows.length - accepted.length - rejected} awaiting review · {result.unknowns.length} unmatched</p>
    <Button variant="secondary" disabled={locked || !eligible.length} onClick={() => {
      setRows(current => current.map((row, index) => row.decision === "open" && !details[index].issue ? { ...row, decision: "accepted" } : row));
      validate.reset(); setFailure("");
    }}>Accept all eligible ({eligible.length})</Button>
    {totals.required.length > 0 && <p>Required work · {totals.required.join(", ")}</p>}
    {totals.probable.length > 0 && <p>Optional work · {totals.probable.join(", ")}</p>}
    {totals.issues.map((text, index) => <p key={index} role="alert">{text}</p>)}
    <p>Projected payable including GST · <strong>{display(totals.totalPaise)}</strong></p>
    {totals.vendorPaise != null && totals.vendorPaise > 0 && <p>Separate vendor amount · {display(totals.vendorPaise)}</p>}
    <p>Budget · {leadBudgetLabel(inputs) ?? "Not captured"} · <strong>{compareClaudeBudget(totals.totalPaise, inputs)}</strong></p>
    {failure && <p role="alert">{failure}</p>}
    {validate.error && <p role="alert">{validate.error.message} Review the latest inputs before trying again.</p>}
    <p>Apply the accepted items, then review and save the estimate in Builder.</p>
    <Button disabled={!canApply} busy={validate.isPending} onClick={apply}>Apply {accepted.length} accepted {accepted.length === 1 ? "item" : "items"}</Button>
  </section>;
}
