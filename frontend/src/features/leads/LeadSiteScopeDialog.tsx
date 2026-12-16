import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type FormEvent } from "react";

import {
  BUILDER_PROJECT_MAX_LENGTH,
  CARPET_AREA_MAX_SQFT,
  CARPET_AREA_MIN_SQFT,
  DECISION_MAKERS_MAX_LENGTH,
  LEAD_BUDGET_BANDS,
  LEAD_BUDGET_BAND_LABELS,
  LEAD_ROOMS,
  LEAD_ROOM_LABELS,
  LEAD_TEMPERATURES,
  LEAD_TEMPERATURE_LABELS,
  REFERRAL_LEAD_SOURCES,
  REFERRED_BY_NAME_MAX_LENGTH,
  SITE_ADDRESS_MAX_LENGTH,
  isProjectCalendarDate,
  type LeadBudgetBand,
  type LeadRoom,
  type LeadTemperature
} from "../../../../shared/projects/projectInitiation";
import { ApiError } from "../../api/client";
import type { Lead } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Checkbox, Field, Input, Select, Textarea } from "../../components/ui/Field";
import { leadKeys, updateLeadSiteScope, type LeadSiteScopeInput } from "./leadsApi";

interface SiteScopeForm {
  siteAddress: string;
  builder: string;
  areaSqft: string;
  possessionDate: string;
  roomsInScope: LeadRoom[];
  decisionMakers: string;
  referredByName: string;
  leadTemperature: LeadTemperature | "";
  budgetBand: LeadBudgetBand | "";
}
type FieldKey = keyof SiteScopeForm;
type FieldErrors = Partial<Record<FieldKey, string>>;

/** Display order; also the order in which the first invalid field is focused. */
const fieldOrder: readonly FieldKey[] = [
  "siteAddress", "builder", "areaSqft", "possessionDate", "roomsInScope", "decisionMakers", "referredByName", "leadTemperature", "budgetBand"
];
const isFieldKey = (key: string): key is FieldKey => (fieldOrder as readonly string[]).includes(key);
const includes = <T extends string>(values: readonly T[], value: unknown): value is T => typeof value === "string" && (values as readonly string[]).includes(value);

const NOT_SAVED_MESSAGE = "The changes were not saved. Fix the highlighted fields.";
const SAVE_FAILED_MESSAGE = "The changes could not be saved. Try again.";
const areaRange = `${CARPET_AREA_MIN_SQFT.toLocaleString("en-IN")} to ${CARPET_AREA_MAX_SQFT.toLocaleString("en-IN")}`;

function formFromLead(lead: Lead): SiteScopeForm {
  return {
    siteAddress: lead.siteAddress ?? "",
    builder: lead.builder ?? "",
    areaSqft: typeof lead.areaSqft === "number" ? String(lead.areaSqft) : "",
    possessionDate: lead.possessionDate ?? "",
    // Keys this version does not know are left out; saving the rooms then replaces the list.
    roomsInScope: LEAD_ROOMS.filter((room) => (lead.roomsInScope ?? []).includes(room)),
    decisionMakers: lead.decisionMakers ?? "",
    referredByName: lead.referredByName ?? "",
    leadTemperature: includes(LEAD_TEMPERATURES, lead.leadTemperature) ? lead.leadTemperature : "",
    budgetBand: includes(LEAD_BUDGET_BANDS, lead.budgetBand) ? lead.budgetBand : ""
  };
}

/** Mirrors the server rules for fast feedback; the server stays authoritative. */
function validate(form: SiteScopeForm, temperatureRequired: boolean): FieldErrors {
  const errors: FieldErrors = {};
  const tooLong = (key: "siteAddress" | "builder" | "decisionMakers" | "referredByName", label: string, max: number) => {
    if (form[key].trim().length > max) errors[key] = `${label} must be ${max} characters or fewer.`;
  };
  tooLong("siteAddress", "Site address", SITE_ADDRESS_MAX_LENGTH);
  tooLong("builder", "Builder / project", BUILDER_PROJECT_MAX_LENGTH);
  tooLong("decisionMakers", "Decision makers", DECISION_MAKERS_MAX_LENGTH);
  tooLong("referredByName", "Referred by", REFERRED_BY_NAME_MAX_LENGTH);
  const area = form.areaSqft.trim();
  if (area) {
    if (!/^\d+$/.test(area)) errors.areaSqft = "Enter the carpet area as a whole number.";
    else if (Number(area) < CARPET_AREA_MIN_SQFT || Number(area) > CARPET_AREA_MAX_SQFT) errors.areaSqft = `Carpet area must be ${areaRange} sq ft.`;
  }
  if (form.possessionDate && !isProjectCalendarDate(form.possessionDate)) errors.possessionDate = "Enter a valid calendar date.";
  if (temperatureRequired && !form.leadTemperature) errors.leadTemperature = "Choose the lead temperature. It cannot be cleared once set.";
  return errors;
}

/** Only the values that changed; an emptied value is sent as null (rooms as an empty list). */
function changedValues(initial: SiteScopeForm, form: SiteScopeForm): LeadSiteScopeInput {
  const input: LeadSiteScopeInput = {};
  const text = (key: "siteAddress" | "builder" | "decisionMakers" | "referredByName") => {
    if (form[key].trim() !== initial[key].trim()) input[key] = form[key].trim() || null;
  };
  text("siteAddress");
  text("builder");
  if (form.areaSqft.trim() !== initial.areaSqft) input.areaSqft = form.areaSqft.trim() ? Number(form.areaSqft.trim()) : null;
  if (form.possessionDate !== initial.possessionDate) input.possessionDate = form.possessionDate || null;
  if (form.roomsInScope.join() !== initial.roomsInScope.join()) input.roomsInScope = form.roomsInScope;
  text("decisionMakers");
  text("referredByName");
  if (form.leadTemperature && form.leadTemperature !== initial.leadTemperature) input.leadTemperature = form.leadTemperature;
  if (form.budgetBand !== initial.budgetBand) input.budgetBand = form.budgetBand || null;
  return input;
}

/** Edits the nine non-file "Site and scope" values of a lead. The floor plan is managed on the section itself. */
export function LeadSiteScopeDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const queryClient = useQueryClient();
  // The form keeps the values it opened with, so a background refresh never overwrites typing.
  const [initial] = useState(() => formFromLead(lead));
  const [form, setForm] = useState<SiteScopeForm>(initial);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const refs = useRef<Partial<Record<FieldKey, HTMLElement | null>>>({});
  const temperatureRequired = Boolean(initial.leadTemperature);
  // "Referred by" belongs to referral sources; a value already saved stays reachable so it can be corrected.
  const showReferredBy = REFERRAL_LEAD_SOURCES.includes(lead.source) || Boolean(initial.referredByName);
  const changes = useMemo(() => changedValues(initial, form), [initial, form]);
  const dirty = Object.keys(changes).length > 0;

  const focusFirst = (errors: FieldErrors) => {
    // Mutation errors arrive before the pending controls are enabled again.
    window.setTimeout(() => {
      const first = fieldOrder.find((key) => errors[key] && refs.current[key]);
      if (first) refs.current[first]?.focus();
    }, 0);
  };

  const mutation = useMutation({
    mutationFn: (input: LeadSiteScopeInput) => updateLeadSiteScope(lead.id, input),
    onSuccess: async () => {
      // Covers the lead list, this lead's detail and Quick review.
      await queryClient.invalidateQueries({ queryKey: leadKeys.all });
      onClose();
    },
    onError: (cause) => {
      const serverFields = cause instanceof ApiError && cause.fields ? cause.fields : {};
      const mapped: FieldErrors = {};
      const unmapped: string[] = [];
      for (const [path, message] of Object.entries(serverFields)) {
        // The server may point at one entry of a list, such as "roomsInScope.2".
        const key = path.split(".")[0] ?? path;
        if (isFieldKey(key) && (key !== "referredByName" || showReferredBy)) mapped[key] = message;
        else unmapped.push(message);
      }
      setFieldErrors(mapped);
      setFormError(unmapped.length > 0
        ? unmapped.join(" ")
        : Object.keys(mapped).length > 0
          ? NOT_SAVED_MESSAGE
          : cause instanceof ApiError && cause.status > 0 && cause.status < 500 ? cause.message : SAVE_FAILED_MESSAGE);
      focusFirst(mapped);
    }
  });
  const busy = mutation.isPending;

  const update = <K extends FieldKey>(key: K, value: SiteScopeForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  const toggleRoom = (room: LeadRoom, checked: boolean) => {
    const selected = checked ? [...form.roomsInScope, room] : form.roomsInScope.filter((value) => value !== room);
    // Saved in list order, each room at most once.
    update("roomsInScope", LEAD_ROOMS.filter((value) => selected.includes(value)));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const errors = validate(form, temperatureRequired);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError(NOT_SAVED_MESSAGE);
      focusFirst(errors);
      return;
    }
    setFormError(null);
    if (!dirty) { onClose(); return; }
    mutation.mutate(changes);
  };

  const setRef = (key: FieldKey) => (node: HTMLElement | null) => { refs.current[key] = node; };
  const roomsErrorId = "lead-site-scope-rooms-error";

  return (
    <ContextPanel
      open
      eyebrow="Lead"
      title="Edit site and scope"
      description="Correct or complete what was captured when the lead was created."
      onClose={onClose}
      busy={busy}
      width="medium"
      dirty={dirty}
      className="lead-site-scope-panel"
      footer={({ requestClose }) => (
        <div className="modal-form__actions">
          <Button variant="destructive-outline" onClick={requestClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="lead-site-scope-form" busy={busy} busyLabel="Saving…" disabled={busy}>Save changes</Button>
        </div>
      )}
    >
      <form id="lead-site-scope-form" className="modal-form lead-site-scope-form" onSubmit={submit} noValidate>
        {formError ? <div className="form-alert" role="alert">{formError}</div> : null}

        <Field id="lead-site-scope-address" label="Site address" hint={`Up to ${SITE_ADDRESS_MAX_LENGTH} characters.`} error={fieldErrors.siteAddress}>
          {(props) => (
            <Textarea {...props} ref={setRef("siteAddress")} name="siteAddress" rows={3} value={form.siteAddress} disabled={busy}
              maxLength={SITE_ADDRESS_MAX_LENGTH} onChange={(event) => update("siteAddress", event.target.value)} />
          )}
        </Field>

        <Field id="lead-site-scope-builder" label="Builder / project" error={fieldErrors.builder}>
          {(props) => (
            <Input {...props} ref={setRef("builder")} name="builder" type="text" value={form.builder} disabled={busy}
              maxLength={BUILDER_PROJECT_MAX_LENGTH} onChange={(event) => update("builder", event.target.value)} />
          )}
        </Field>

        <Field id="lead-site-scope-area" label="Carpet area (sq ft)" hint={`Whole number, ${areaRange}.`} error={fieldErrors.areaSqft}>
          {(props) => (
            <Input {...props} ref={setRef("areaSqft")} name="areaSqft" type="text" inputMode="numeric" value={form.areaSqft} disabled={busy}
              onChange={(event) => update("areaSqft", event.target.value)} />
          )}
        </Field>

        <Field id="lead-site-scope-possession" label="Possession / key date" error={fieldErrors.possessionDate}>
          {(props) => (
            <Input {...props} ref={setRef("possessionDate")} name="possessionDate" type="date" value={form.possessionDate} disabled={busy}
              onChange={(event) => update("possessionDate", event.target.value)} />
          )}
        </Field>

        <fieldset className="lead-site-scope-form__rooms" disabled={busy}
          aria-describedby={fieldErrors.roomsInScope ? roomsErrorId : undefined}>
          <legend className="ui-field__label">Rooms in scope</legend>
          <div className="lead-site-scope-form__room-list">
            {LEAD_ROOMS.map((room, index) => (
              <label key={room} className="lead-site-scope-form__room">
                <Checkbox ref={index === 0 ? setRef("roomsInScope") : undefined} name="roomsInScope" value={room}
                  checked={form.roomsInScope.includes(room)} onChange={(event) => toggleRoom(room, event.target.checked)} />
                <span>{LEAD_ROOM_LABELS[room]}</span>
              </label>
            ))}
          </div>
          {fieldErrors.roomsInScope ? <p className="ui-field__error" id={roomsErrorId} role="alert"><span>{fieldErrors.roomsInScope}</span></p> : null}
        </fieldset>

        <Field id="lead-site-scope-decision-makers" label="Decision makers" hint="For example: Mr Rao (owner), Mrs Rao." error={fieldErrors.decisionMakers}>
          {(props) => (
            <Input {...props} ref={setRef("decisionMakers")} name="decisionMakers" type="text" value={form.decisionMakers} disabled={busy}
              maxLength={DECISION_MAKERS_MAX_LENGTH} onChange={(event) => update("decisionMakers", event.target.value)} />
          )}
        </Field>

        {showReferredBy ? (
          <Field id="lead-site-scope-referred-by" label="Referred by" error={fieldErrors.referredByName}>
            {(props) => (
              <Input {...props} ref={setRef("referredByName")} name="referredByName" type="text" value={form.referredByName} disabled={busy}
                maxLength={REFERRED_BY_NAME_MAX_LENGTH} onChange={(event) => update("referredByName", event.target.value)} />
            )}
          </Field>
        ) : null}

        <Field id="lead-site-scope-temperature" label="Lead temperature" required={temperatureRequired}
          hint={temperatureRequired ? undefined : "Not captured yet. Once set, it can be changed but not cleared."} error={fieldErrors.leadTemperature}>
          {(props) => (
            <Select {...props} ref={setRef("leadTemperature")} name="leadTemperature" value={form.leadTemperature} disabled={busy}
              onChange={(event) => update("leadTemperature", event.target.value as SiteScopeForm["leadTemperature"])}>
              {temperatureRequired ? null : <option value="">Not captured</option>}
              {LEAD_TEMPERATURES.map((value) => <option key={value} value={value}>{LEAD_TEMPERATURE_LABELS[value]}</option>)}
            </Select>
          )}
        </Field>

        <Field id="lead-site-scope-budget" label="Budget"
          hint={!form.budgetBand && lead.tentativeBudget?.trim() ? `Entered earlier as text: ${lead.tentativeBudget.trim()}` : undefined}
          error={fieldErrors.budgetBand}>
          {(props) => (
            <Select {...props} ref={setRef("budgetBand")} name="budgetBand" value={form.budgetBand} disabled={busy}
              onChange={(event) => update("budgetBand", event.target.value as SiteScopeForm["budgetBand"])}>
              <option value="">No band selected</option>
              {LEAD_BUDGET_BANDS.map((value) => <option key={value} value={value}>{LEAD_BUDGET_BAND_LABELS[value]}</option>)}
            </Select>
          )}
        </Field>
      </form>
    </ContextPanel>
  );
}
