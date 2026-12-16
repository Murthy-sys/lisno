import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type FormEvent } from "react";

import { LEAD_LOST_REASONS, LEAD_LOST_REASON_LABELS } from "../../../../shared/leads/leadFollowUp";
import {
  HISTORICAL_DEAL_OUTCOMES,
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH,
  SCORED_LEAD_STAGES,
  type ScoredLeadStage
} from "../../../../shared/leads/leadHealth";
import { LEAD_BUDGET_BANDS, LEAD_BUDGET_BAND_LABELS } from "../../../../shared/projects/projectInitiation";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Select } from "../../components/ui/Field";
import { createPastDeal, salesBenchmarkKeys, updatePastDeal, type PastDeal, type PastDealInput } from "./salesBenchmarksApi";
import {
  emptyPastDealForm,
  indiaToday,
  isStageErrorKey,
  outcomeLabel,
  pastDealFormFrom,
  pastDealInputFrom,
  stageLabel,
  validatePastDeal,
  type PastDealErrorKey,
  type PastDealErrors,
  type PastDealFieldKey,
  type PastDealForm
} from "./salesBenchmarksPresentation";

const FORM_ID = "past-deal-form";
const FIX_FIELDS_MESSAGE = "The past deal was not saved. Fix the highlighted fields.";
const SAVE_FAILED_MESSAGE = "The past deal could not be saved. Try again.";
const NOT_PERMITTED_MESSAGE = "Your account can no longer change past deals.";

const fieldKeys: readonly PastDealFieldKey[] = ["outcome", "source", "budgetBand", "propertyType", "stageDates", "closedDate", "lostReason", "dealValueRupees"];
const isFieldKey = (key: string): key is PastDealFieldKey => (fieldKeys as readonly string[]).includes(key);
/** Display order; also the order in which the first invalid control is focused. */
const focusOrder: readonly PastDealErrorKey[] = [
  "outcome", "source", "budgetBand", "propertyType",
  ...SCORED_LEAD_STAGES.map((stage) => `stageDates.${stage}` as const),
  "stageDates", "closedDate", "lostReason", "dealValueRupees"
];

export interface PastDealPanelProps {
  /** The deal being edited; omit to add one. */
  deal?: PastDeal;
  onClose: () => void;
  onSaved?: (deal: PastDeal) => void;
}

/** Adds or edits one past deal. Benchmarks are recalculated by the server, never here. */
export function PastDealPanel({ deal, onClose, onSaved }: PastDealPanelProps) {
  const queryClient = useQueryClient();
  const initial = useMemo(() => (deal ? pastDealFormFrom(deal) : emptyPastDealForm()), [deal]);
  const [form, setForm] = useState<PastDealForm>(initial);
  const [errors, setErrors] = useState<PastDealErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const refs = useRef<Partial<Record<PastDealErrorKey, HTMLElement | null>>>({});
  const today = useMemo(() => indiaToday(), []);

  const focusFirst = (found: PastDealErrors) => {
    // Mutation errors arrive before the pending controls are enabled again.
    window.setTimeout(() => {
      const first = focusOrder.find((key) => found[key]);
      if (!first) return;
      (refs.current[first] ?? (first === "stageDates" ? refs.current[`stageDates.${SCORED_LEAD_STAGES[0]}`] : null))?.focus();
    }, 0);
  };

  const mutation = useMutation({
    mutationFn: (input: PastDealInput) => (deal ? updatePastDeal(deal.id, input) : createPastDeal(input)),
    onSuccess: async (saved) => {
      // Covers the past-deal list and the benchmark figures it feeds.
      await queryClient.invalidateQueries({ queryKey: salesBenchmarkKeys.all });
      onSaved?.(saved);
      onClose();
    },
    onError: (cause) => {
      const serverFields = cause instanceof ApiError && cause.fields ? cause.fields : {};
      const mapped: PastDealErrors = {};
      const unmapped: string[] = [];
      for (const [key, message] of Object.entries(serverFields)) {
        // A message for a control that is not on screen still has to be read.
        const hidden = (key === "lostReason" && form.outcome !== "lost") || (key === "dealValueRupees" && form.outcome !== "won");
        if (!hidden && (isFieldKey(key) || isStageErrorKey(key))) mapped[key] = message;
        else unmapped.push(message);
      }
      setErrors(mapped);
      setFormError(unmapped.length > 0
        ? unmapped.join(" ")
        : Object.keys(mapped).length > 0
          ? FIX_FIELDS_MESSAGE
          : cause instanceof ApiError && cause.status === 403
            ? NOT_PERMITTED_MESSAGE
            : cause instanceof ApiError && cause.status > 0 && cause.status < 500 ? cause.message : SAVE_FAILED_MESSAGE);
      focusFirst(mapped);
    }
  });
  const busy = mutation.isPending;

  const clearErrors = (...keys: PastDealErrorKey[]) => setErrors((current) => {
    if (!keys.some((key) => current[key])) return current;
    const next = { ...current };
    for (const key of keys) delete next[key];
    return next;
  });
  const update = <K extends Exclude<PastDealFieldKey, "stageDates">>(key: K, value: PastDealForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    clearErrors(key);
  };
  const updateStageDate = (stage: ScoredLeadStage, value: string) => {
    setForm((current) => ({ ...current, stageDates: { ...current.stageDates, [stage]: value } }));
    clearErrors(`stageDates.${stage}`, "stageDates");
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const found = validatePastDeal(form, today);
    const input = pastDealInputFrom(form);
    setErrors(found);
    if (Object.keys(found).length > 0 || !input) {
      setFormError(FIX_FIELDS_MESSAGE);
      focusFirst(found);
      return;
    }
    setFormError(null);
    mutation.mutate(input);
  };

  const setRef = (key: PastDealErrorKey) => (node: HTMLElement | null) => { refs.current[key] = node; };
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const groupErrorId = "past-deal-stage-dates-error";

  return (
    <ContextPanel
      open
      eyebrow="Sales benchmarks"
      title={deal ? "Edit past deal" : "Add past deal"}
      description="A closed deal from before stage dates were recorded. It is used for benchmarks only."
      onClose={onClose}
      busy={busy}
      width="medium"
      dirty={dirty}
      className="past-deal-panel"
      footer={({ requestClose }) => (
        <div className="modal-form__actions">
          <Button variant="destructive-outline" onClick={requestClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form={FORM_ID} busy={busy} busyLabel="Saving…" disabled={busy}>{deal ? "Save changes" : "Add past deal"}</Button>
        </div>
      )}
    >
      <form id={FORM_ID} className="modal-form past-deal-form" onSubmit={submit} noValidate>
        {formError ? <div className="form-alert" role="alert">{formError}</div> : null}

        <Field id="past-deal-outcome" label="Outcome" required error={errors.outcome}>
          {(props) => (
            <Select {...props} ref={setRef("outcome")} name="outcome" value={form.outcome} disabled={busy}
              onChange={(event) => update("outcome", event.target.value as PastDealForm["outcome"])}>
              <option value="">Select outcome</option>
              {HISTORICAL_DEAL_OUTCOMES.map((value) => <option key={value} value={value}>{outcomeLabel(value)}</option>)}
            </Select>
          )}
        </Field>

        <Field id="past-deal-source" label="Source" required error={errors.source}
          hint={`How the client found Lisno, up to ${HISTORICAL_DEAL_SOURCE_MAX_LENGTH} characters.`}>
          {(props) => (
            <Input {...props} ref={setRef("source")} name="source" type="text" value={form.source} disabled={busy}
              maxLength={HISTORICAL_DEAL_SOURCE_MAX_LENGTH} onChange={(event) => update("source", event.target.value)} />
          )}
        </Field>

        <Field id="past-deal-budget-band" label="Budget band" error={errors.budgetBand}>
          {(props) => (
            <Select {...props} ref={setRef("budgetBand")} name="budgetBand" value={form.budgetBand} disabled={busy}
              onChange={(event) => update("budgetBand", event.target.value as PastDealForm["budgetBand"])}>
              <option value="">Not recorded</option>
              {LEAD_BUDGET_BANDS.map((value) => <option key={value} value={value}>{LEAD_BUDGET_BAND_LABELS[value]}</option>)}
            </Select>
          )}
        </Field>

        <Field id="past-deal-property-type" label="Property type" required error={errors.propertyType}>
          {(props) => (
            <Input {...props} ref={setRef("propertyType")} name="propertyType" type="text" value={form.propertyType} disabled={busy}
              maxLength={HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH} placeholder="For example, 3BHK"
              onChange={(event) => update("propertyType", event.target.value)} />
          )}
        </Field>

        <fieldset className="past-deal-form__stages" aria-describedby={`past-deal-stage-dates-hint${errors.stageDates ? ` ${groupErrorId}` : ""}`}>
          <legend>Stage dates</legend>
          <p className="ui-field__hint" id="past-deal-stage-dates-hint">
            Enter the date the deal entered each stage it passed through. At least one, in stage order, none after the closed date.
          </p>
          {errors.stageDates ? <p className="ui-field__error" id={groupErrorId} role="alert">{errors.stageDates}</p> : null}
          {SCORED_LEAD_STAGES.map((stage) => (
            <Field key={stage} id={`past-deal-stage-${stage}`} label={`Entered ${stageLabel(stage)}`} error={errors[`stageDates.${stage}`]}
              describedBy={errors.stageDates ? groupErrorId : undefined}>
              {(props) => (
                <Input {...props} ref={setRef(`stageDates.${stage}`)} name={`stageDates.${stage}`} type="date" value={form.stageDates[stage]}
                  aria-invalid={props["aria-invalid"] ?? (errors.stageDates ? true : undefined)}
                  max={form.closedDate && form.closedDate < today ? form.closedDate : today} disabled={busy}
                  onChange={(event) => updateStageDate(stage, event.target.value)} />
              )}
            </Field>
          ))}
        </fieldset>

        <Field id="past-deal-closed-date" label="Closed date" required error={errors.closedDate}>
          {(props) => (
            <Input {...props} ref={setRef("closedDate")} name="closedDate" type="date" value={form.closedDate} max={today} disabled={busy}
              onChange={(event) => update("closedDate", event.target.value)} />
          )}
        </Field>

        {form.outcome === "lost" ? (
          <Field id="past-deal-lost-reason" label="Lost reason" required error={errors.lostReason}>
            {(props) => (
              <Select {...props} ref={setRef("lostReason")} name="lostReason" value={form.lostReason} disabled={busy}
                onChange={(event) => update("lostReason", event.target.value as PastDealForm["lostReason"])}>
                <option value="">Select reason</option>
                {LEAD_LOST_REASONS.map((value) => <option key={value} value={value}>{LEAD_LOST_REASON_LABELS[value]}</option>)}
              </Select>
            )}
          </Field>
        ) : null}

        {form.outcome === "won" ? (
          <Field id="past-deal-value" label="Deal value (₹)" error={errors.dealValueRupees} hint="Optional. Whole rupees, without paise.">
            {(props) => (
              <Input {...props} ref={setRef("dealValueRupees")} name="dealValueRupees" type="text" inputMode="numeric" value={form.dealValueRupees}
                disabled={busy} onChange={(event) => update("dealValueRupees", event.target.value)} />
            )}
          </Field>
        ) : null}
      </form>
    </ContextPanel>
  );
}
