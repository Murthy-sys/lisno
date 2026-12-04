import { useId } from "react";
import { CLIENT_KICKOFF_SECTIONS } from "../../../../shared/projects/clientKickoffFields";
import { Checkbox, Field, Input, Radio, Select, Textarea } from "../../components/ui/Field";
import "./clientKickoffChecklist.css";

export type ClientKickoffAnswers = Record<string, string | boolean | string[]>;
type ChecklistField = typeof CLIENT_KICKOFF_SECTIONS[number]["fields"][number];

export function checklistFieldErrors(answers: ClientKickoffAnswers): Record<string, string> {
  const errors: Record<string, string> = {};
  const pending = Object.entries(answers).some(([key, value]) => key.startsWith("up_") && value === "Pending");
  for (const { fields } of CLIENT_KICKOFF_SECTIONS) {
    for (const field of fields) {
      const value = answers[field.key];
      if (field.requiredWhenPending && !pending) continue;
      if (field.mustBeYes && value === false) errors[field.key] = "Select Yes to sign the checklist.";
      else if (value === undefined || value === "" || Array.isArray(value) && value.length === 0) {
        errors[field.key] = field.requiredWhenPending ? "Enter a due date for pending uploads." : "Complete this field.";
      }
    }
  }
  return errors;
}

function displayAnswer(value: ClientKickoffAnswers[string] | undefined) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "Unanswered";
  return value || "Unanswered";
}

function AttendeeDropdown({ field, value, onChange, disabled, error }: {
  field: ChecklistField; value: string[]; onChange: (values: string[]) => void; disabled?: boolean; error?: string;
}) {
  const id = useId();
  return <div className="ui-field">
    <span className="ui-field__label" id={id}>{field.label}<span className="ui-field__required" aria-hidden="true">*</span></span>
    <details className="client-kickoff-checklist__attendees">
      <summary className="ui-control" aria-labelledby={`${id} ${id}-summary`} aria-describedby={error ? `${id}-error` : undefined}>
        <span id={`${id}-summary`}>{value.length ? value.join(", ") : "Select attendees"}</span>
      </summary>
      <div role="group" aria-labelledby={id} className="client-kickoff-checklist__options">
        {field.options?.map(option => <label key={option}>
          <Checkbox checked={value.includes(option)} disabled={disabled} onChange={event => onChange(event.target.checked ? [...value, option] : value.filter(item => item !== option))} />
          {option}
        </label>)}
      </div>
    </details>
    {error ? <p className="ui-field__error" id={`${id}-error`}>{error}</p> : null}
  </div>;
}

function ChecklistControl({ field, value, onChange, disabled, error, pending }: {
  field: ChecklistField; value?: ClientKickoffAnswers[string]; onChange: (value: ClientKickoffAnswers[string]) => void;
  disabled?: boolean; error?: string; pending: boolean;
}) {
  const id = useId();
  const required = !field.requiredWhenPending || pending;
  if (field.kind === "multi") return <AttendeeDropdown field={field} value={Array.isArray(value) ? value : []} onChange={onChange} disabled={disabled} error={error} />;
  if (field.kind === "radio" || field.kind === "boolean") {
    const boolean = field.kind === "boolean";
    const options = boolean ? ["Yes", "No"] : field.options;
    return <fieldset disabled={disabled} aria-describedby={[field.help ? `${id}-help` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}>
      <legend className="ui-field__label">{field.label}<span className="ui-field__required" aria-hidden="true">*</span></legend>
      <div className="client-kickoff-checklist__options">
        {options?.map(option => {
          const optionValue = boolean ? option === "Yes" : option;
          return <label key={option}><Radio name={id} checked={value === optionValue} required={required} onChange={() => onChange(optionValue)} />{option}</label>;
        })}
      </div>
      {field.help ? <p className="ui-field__hint" id={`${id}-help`}>{field.help}</p> : null}
      {error ? <p className="ui-field__error" id={`${id}-error`}>{error}</p> : null}
    </fieldset>;
  }
  const text = typeof value === "string" ? value : "";
  return <Field id={id} label={field.label} required={required} error={error} hint={field.help}>
    {props => field.kind === "date"
      ? <Input {...props} type="date" disabled={disabled} value={text} onChange={event => onChange(event.target.value)} />
      : <Select {...props} disabled={disabled} value={text} onChange={event => onChange(event.target.value)}>
        <option value="">Select an option</option>
        {field.options?.map(option => <option key={option}>{option}</option>)}
      </Select>}
  </Field>;
}

export function ClientKickoffChecklistFields({ answers, disabled, errors, onChange }: {
  answers: ClientKickoffAnswers; disabled?: boolean; errors: Record<string, string>;
  onChange?: (key: string, value: ClientKickoffAnswers[string]) => void;
}) {
  const id = useId();
  const pending = Object.entries(answers).some(([key, value]) => key.startsWith("up_") && value === "Pending");
  return <div className="client-kickoff-checklist__sections">
    {CLIENT_KICKOFF_SECTIONS.map(section => <section key={section.remarksKey} className="client-kickoff-checklist__section" aria-labelledby={`${id}-${section.remarksKey}`}>
      <h4 id={`${id}-${section.remarksKey}`}>{section.title}</h4>
      <div className="client-kickoff-checklist__fields">
        {section.fields.map(field => onChange
          ? <ChecklistControl key={field.key} field={field} value={answers[field.key]} onChange={value => onChange(field.key, value)} error={errors[field.key]} disabled={disabled} pending={pending} />
          : <dl key={field.key}><dt>{field.label}</dt><dd>{displayAnswer(answers[field.key])}</dd></dl>)}
        <div className="client-kickoff-checklist__remarks">
          {onChange
            ? <Field id={`${id}-input-${section.remarksKey}`} label={`${section.title} remarks (optional)`}>
              {props => <Textarea {...props} rows={2} maxLength={2000} disabled={disabled} value={String(answers[section.remarksKey] ?? "")} onChange={event => onChange(section.remarksKey, event.target.value)} />}
            </Field>
            : answers[section.remarksKey] ? <dl><dt>Remarks</dt><dd>{displayAnswer(answers[section.remarksKey])}</dd></dl> : null}
        </div>
      </div>
    </section>)}
  </div>;
}
