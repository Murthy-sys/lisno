import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type FormEvent } from "react";

import {
  CLOSED_LEAD_STAGES,
  LEAD_COMPETITOR_NAME_MAX_LENGTH,
  LEAD_FOLLOW_UP_NOTE_MAX_LENGTH,
  LEAD_FOLLOW_UP_OUTCOMES,
  LEAD_FOLLOW_UP_OUTCOME_LABELS,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_FOLLOW_UP_TYPE_LABELS,
  LEAD_LOST_REASONS,
  LEAD_LOST_REASON_LABELS,
  LEAD_NEXT_ACTION_LABELS,
  LEAD_NEXT_ACTION_TYPES,
  type LeadFollowUpInput,
  type LeadFollowUpOutcome,
  type LeadFollowUpType,
  type LeadLostReason,
  type LeadNextActionType
} from "../../../../shared/leads/leadFollowUp";
import { isProjectCalendarDate } from "../../../../shared/projects/projectInitiation";
import { ApiError } from "../../api/client";
import type { Lead, LeadActivity, LeadStage } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Select } from "../../components/ui/Field";
import { NextActionDateTime } from "../admin/NextActionDateTime";
import { formatLeadDate, leadStageLabels, nextActionDateWindow, nextActionMaxDaysAhead } from "./leadFollowUpPresentation";
import { addLeadActivity, leadKeys } from "./leadsApi";

interface FollowUpForm {
  type: LeadFollowUpType | "";
  outcome: LeadFollowUpOutcome | "";
  note: string;
  nextActionType: LeadNextActionType | "";
  nextActionDate: string;
  lostReason: LeadLostReason | "";
  competitorName: string;
}
type FieldKey = keyof FollowUpForm;
type FieldErrors = Partial<Record<FieldKey, string>>;

const emptyForm: FollowUpForm = {
  type: "", outcome: "", note: "", nextActionType: "", nextActionDate: "", lostReason: "", competitorName: ""
};
/** Display order; also the order in which the first invalid field is focused. */
const fieldOrder: readonly FieldKey[] = ["type", "outcome", "note", "nextActionType", "nextActionDate", "lostReason", "competitorName"];
const isFieldKey = (key: string): key is FieldKey => (fieldOrder as readonly string[]).includes(key);

const STAGE_CONFLICT_MESSAGE = "This lead's stage was changed elsewhere. The latest stage is shown now; review it and save again.";
const NURTURE_REASON_MESSAGE = "Say why the lead is moving to Nurture in “Client said”.";
const SAVE_FAILED_MESSAGE = "The follow-up could not be saved. Try again.";

/** Mirrors the server rules for fast feedback; the server stays authoritative. */
function validate(form: FollowUpForm, resultingStage: LeadStage, window: { min: string; max: string }, movingToLost: boolean, movingToNurture: boolean): FieldErrors {
  const errors: FieldErrors = {};
  const note = form.note.trim();
  const competitorName = form.competitorName.trim();
  if (!form.type) errors.type = "Choose the follow-up type.";
  if (!form.outcome) errors.outcome = "Choose the outcome.";
  if (note.length > LEAD_FOLLOW_UP_NOTE_MAX_LENGTH) errors.note = `Client said must be ${LEAD_FOLLOW_UP_NOTE_MAX_LENGTH} characters or fewer.`;
  if (!CLOSED_LEAD_STAGES.includes(resultingStage)) {
    if (!form.nextActionType) errors.nextActionType = "Choose the next action.";
    if (!form.nextActionDate) errors.nextActionDate = "Choose the next action date.";
    else if (!isProjectCalendarDate(form.nextActionDate)) errors.nextActionDate = "Enter a valid calendar date.";
    else if (form.nextActionDate < window.min) errors.nextActionDate = "The next action date cannot be in the past.";
    else if (form.nextActionDate > window.max) errors.nextActionDate = `The next action date must be within ${nextActionMaxDaysAhead(resultingStage)} days.`;
  }
  // The reason a lead is parked is what the client said; a lead already in Nurture is not asked again.
  if (movingToNurture && !note) errors.note = NURTURE_REASON_MESSAGE;
  if (movingToLost) {
    if (!form.lostReason) errors.lostReason = "Choose why the lead was lost.";
    else if (form.lostReason === "chose_competitor" && !competitorName) errors.competitorName = "Enter the competitor's name.";
    else if (form.lostReason === "other" && !note) errors.note = "Describe the reason in “Client said”.";
    if (competitorName.length > LEAD_COMPETITOR_NAME_MAX_LENGTH) errors.competitorName = `Competitor name must be ${LEAD_COMPETITOR_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return errors;
}

export interface LeadFollowUpDialogProps {
  lead: Pick<Lead, "id" | "stage">;
  /** The stage picked in the stage control; omit to log a follow-up without changing the stage. */
  targetStage?: LeadStage;
  onClose: () => void;
  onSaved?: (result: { activity: LeadActivity; lead: Lead }) => void;
}

/** Logs one follow-up and, when a target stage is given, the stage change with it. */
export function LeadFollowUpDialog({ lead, targetStage, onClose, onSaved }: LeadFollowUpDialogProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FollowUpForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const refs = useRef<Partial<Record<FieldKey, HTMLElement | null>>>({});
  const stageChanges = Boolean(targetStage && targetStage !== lead.stage);
  const resultingStage = stageChanges && targetStage ? targetStage : lead.stage;
  // A lead that ends up in Nurture may plan its next action further ahead.
  const maxDaysAhead = nextActionMaxDaysAhead(resultingStage);
  const dateWindow = useMemo(() => nextActionDateWindow(new Date(), maxDaysAhead), [maxDaysAhead]);
  // The reason is asked only when the lead is moved into Nurture, not on later follow-ups there.
  const movingToNurture = stageChanges && resultingStage === "nurture";
  const closing = CLOSED_LEAD_STAGES.includes(resultingStage);
  // A lead that is already Lost keeps its recorded reason; it is asked only when moving to Lost.
  const lost = stageChanges && resultingStage === "lost";

  const focusFirst = (errors: FieldErrors) => {
    // Mutation errors arrive before the pending controls are enabled again.
    window.setTimeout(() => {
      const first = fieldOrder.find((key) => errors[key] && refs.current[key]);
      if (first) refs.current[first]?.focus();
    }, 0);
  };

  const mutation = useMutation({
    mutationFn: (input: LeadFollowUpInput) => addLeadActivity(lead.id, input),
    onSuccess: async (result) => {
      // Covers the lead list, this lead's detail and its follow-up timeline.
      await queryClient.invalidateQueries({ queryKey: leadKeys.all });
      onSaved?.(result);
      onClose();
    },
    onError: (cause) => {
      if (cause instanceof ApiError && cause.code === "LEAD_STAGE_CONFLICT") {
        setFieldErrors({});
        setFormError(STAGE_CONFLICT_MESSAGE);
        void queryClient.invalidateQueries({ queryKey: leadKeys.all });
        return;
      }
      const serverFields = cause instanceof ApiError && cause.fields ? cause.fields : {};
      const mapped: FieldErrors = {};
      const unmapped: string[] = [];
      for (const [key, message] of Object.entries(serverFields)) {
        if (isFieldKey(key)) mapped[key] = message;
        else unmapped.push(message);
      }
      setFieldErrors(mapped);
      setFormError(unmapped.length > 0
        ? unmapped.join(" ")
        : Object.keys(mapped).length > 0
          ? "The follow-up was not saved. Fix the highlighted fields."
          : cause instanceof ApiError && cause.status > 0 && cause.status < 500 ? cause.message : SAVE_FAILED_MESSAGE);
      focusFirst(mapped);
    }
  });
  const busy = mutation.isPending;

  const update = <K extends FieldKey>(key: K, value: FollowUpForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const errors = validate(form, resultingStage, dateWindow, lost, movingToNurture);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !form.type || !form.outcome) {
      setFormError("The follow-up was not saved. Fix the highlighted fields.");
      focusFirst(errors);
      return;
    }
    setFormError(null);
    mutation.mutate({
      type: form.type,
      outcome: form.outcome,
      note: form.note.trim() || null,
      expectedStage: lead.stage,
      ...(stageChanges && targetStage ? { stage: targetStage } : {}),
      ...(closing ? {} : { nextActionType: form.nextActionType || null, nextActionDate: form.nextActionDate || null }),
      ...(lost ? { lostReason: form.lostReason || null, competitorName: form.competitorName.trim() || null } : {})
    });
  };

  const setRef = (key: FieldKey) => (node: HTMLElement | null) => { refs.current[key] = node; };

  return (
    <ContextPanel
      open
      eyebrow="Lead follow-up"
      title="Log follow-up"
      description="Record the touch and what happens next. The time is saved automatically."
      onClose={onClose}
      busy={busy}
      width="medium"
      dirty={fieldOrder.some((key) => form[key] !== emptyForm[key])}
      className="lead-follow-up-panel"
      footer={({ requestClose }) => (
        <div className="modal-form__actions">
          <Button variant="destructive-outline" onClick={requestClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="lead-follow-up-form" busy={busy} busyLabel="Saving…" disabled={busy}>Save follow-up</Button>
        </div>
      )}
    >
      <form id="lead-follow-up-form" className="modal-form lead-follow-up-form" onSubmit={submit} noValidate>
        <p className="lead-follow-up-form__stage" data-changes={stageChanges || undefined}>
          {stageChanges
            ? <><span className="sr-only">Stage change: </span>{leadStageLabels[lead.stage]} → {leadStageLabels[resultingStage]}</>
            : "Stage unchanged"}
        </p>
        {formError ? <div className="form-alert" role="alert">{formError}</div> : null}

        <Field id="lead-follow-up-type" label="Type" required error={fieldErrors.type}>
          {(props) => (
            <Select {...props} ref={setRef("type")} name="type" value={form.type} disabled={busy}
              onChange={(event) => update("type", event.target.value as FollowUpForm["type"])}>
              <option value="">Select type</option>
              {LEAD_FOLLOW_UP_TYPES.map((value) => <option key={value} value={value}>{LEAD_FOLLOW_UP_TYPE_LABELS[value]}</option>)}
            </Select>
          )}
        </Field>

        <Field id="lead-follow-up-outcome" label="Outcome" required error={fieldErrors.outcome}>
          {(props) => (
            <Select {...props} ref={setRef("outcome")} name="outcome" value={form.outcome} disabled={busy}
              onChange={(event) => update("outcome", event.target.value as FollowUpForm["outcome"])}>
              <option value="">Select outcome</option>
              {LEAD_FOLLOW_UP_OUTCOMES.map((value) => <option key={value} value={value}>{LEAD_FOLLOW_UP_OUTCOME_LABELS[value]}</option>)}
            </Select>
          )}
        </Field>

        <Field id="lead-follow-up-note" label="Client said" required={movingToNurture || (lost && form.lostReason === "other")}
          hint={`${movingToNurture ? "The reason for moving to Nurture. " : ""}One line, up to ${LEAD_FOLLOW_UP_NOTE_MAX_LENGTH} characters.`} error={fieldErrors.note}>
          {(props) => (
            <Input {...props} ref={setRef("note")} name="note" type="text" value={form.note} disabled={busy}
              maxLength={LEAD_FOLLOW_UP_NOTE_MAX_LENGTH} placeholder="What the client said"
              onChange={(event) => update("note", event.target.value)} />
          )}
        </Field>

        {closing ? null : <>
          <Field id="lead-follow-up-next-action" label="Next action" required error={fieldErrors.nextActionType}>
            {(props) => (
              <Select {...props} ref={setRef("nextActionType")} name="nextActionType" value={form.nextActionType} disabled={busy}
                onChange={(event) => update("nextActionType", event.target.value as FollowUpForm["nextActionType"])}>
                <option value="">Select next action</option>
                {LEAD_NEXT_ACTION_TYPES.map((value) => <option key={value} value={value}>{LEAD_NEXT_ACTION_LABELS[value]}</option>)}
              </Select>
            )}
          </Field>

          <Field id="lead-follow-up-next-action-date" label="Next action date" required
            hint={`Today to ${formatLeadDate(`${dateWindow.max}T00:00:00+05:30`)}.`} error={fieldErrors.nextActionDate}>
            {(props) => (
              <NextActionDateTime {...props} value={form.nextActionDate} min={dateWindow.min} max={dateWindow.max}
                onChange={(value) => update("nextActionDate", value)} inputRef={setRef("nextActionDate")} disabled={busy} />
            )}
          </Field>
        </>}

        {lost ? <>
          <Field id="lead-follow-up-lost-reason" label="Lost reason" required error={fieldErrors.lostReason}>
            {(props) => (
              <Select {...props} ref={setRef("lostReason")} name="lostReason" value={form.lostReason} disabled={busy}
                onChange={(event) => update("lostReason", event.target.value as FollowUpForm["lostReason"])}>
                <option value="">Select lost reason</option>
                {LEAD_LOST_REASONS.map((value) => <option key={value} value={value}>{LEAD_LOST_REASON_LABELS[value]}</option>)}
              </Select>
            )}
          </Field>

          <Field id="lead-follow-up-competitor" label="Competitor name" required={form.lostReason === "chose_competitor"}
            error={fieldErrors.competitorName}>
            {(props) => (
              <Input {...props} ref={setRef("competitorName")} name="competitorName" type="text" value={form.competitorName}
                disabled={busy} maxLength={LEAD_COMPETITOR_NAME_MAX_LENGTH}
                onChange={(event) => update("competitorName", event.target.value)} />
            )}
          </Field>
        </> : null}
      </form>
    </ContextPanel>
  );
}
