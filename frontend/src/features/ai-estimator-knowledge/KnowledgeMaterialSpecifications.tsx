import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type {
  MaterialSpecificationCommand, MaterialSpecificationDefinition, MaterialSpecificationField,
  MaterialSpecificationFieldKind, MaterialSpecificationList, MaterialSpecificationValues
} from "../../../../shared/knowledge/materialConfigurationEngine";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Checkbox, Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";

export interface MaterialSpecificationDataSource {
  readonly queryKey: (id: string) => readonly unknown[];
  readonly list: (id: string) => Promise<MaterialSpecificationList>;
  readonly write: (id: string, command: MaterialSpecificationCommand) => Promise<MaterialSpecificationList>;
  readonly rename?: (id: string, expectedName: string, newName: string) => Promise<unknown>;
}

export function useMaterialSpecifications(source: MaterialSpecificationDataSource | undefined, typeId: string) {
  return useQuery({
    queryKey: source?.queryKey(typeId) ?? ["material-type-specifications-disabled"],
    queryFn: () => source!.list(typeId),
    enabled: Boolean(source && typeId)
  });
}

const decimal = /^\d+(?:\.\d+)?$/u;

export function canonicalMaterialDecimal(value: string) {
  if (!decimal.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  const magnitude = whole!.replace(/^0+(?=\d)/u, "");
  const decimals = fraction.replace(/0+$/u, "");
  const result = decimals ? `${magnitude}.${decimals}` : magnitude;
  return result.length <= 64 && decimals.length <= 18 ? result : undefined;
}

function scaledDecimal(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(18, "0"));
}

export function validateMaterialSpecifications(definition: MaterialSpecificationDefinition, values: MaterialSpecificationValues["values"]) {
  const fieldErrors: Record<string, string> = {};
  const validated: Record<string, string | boolean> = {};
  for (const field of definition.fields) {
    const value = values[field.id];
    const clean = typeof value === "string" ? value.trim() : value;
    if (clean === "" || clean === undefined) {
      if (field.required) fieldErrors[field.id] = `Enter ${field.label}.`;
      continue;
    }
    if (field.kind === "decimal") {
      const number = typeof clean === "string" ? canonicalMaterialDecimal(clean) : undefined;
      if (number === undefined) fieldErrors[field.id] = "Enter a nonnegative decimal with up to 18 decimal places.";
      else if (field.minimum !== undefined && scaledDecimal(number) < scaledDecimal(field.minimum)) fieldErrors[field.id] = `Enter a value of at least ${field.minimum}.`;
      else if (field.maximum !== undefined && scaledDecimal(number) > scaledDecimal(field.maximum)) fieldErrors[field.id] = `Enter a value of at most ${field.maximum}.`;
      else validated[field.id] = number;
    } else {
      validated[field.id] = clean;
    }
  }
  return { fieldErrors, specification: { definitionId: definition.id, values: validated } };
}

export function MaterialSpecificationFields({ definition, values, errors, disabled, label = "Specifications", onChange }: {
  definition: MaterialSpecificationDefinition;
  values: MaterialSpecificationValues["values"];
  errors: Readonly<Record<string, string>>;
  disabled: boolean;
  label?: string;
  onChange: (fieldId: string, value: string | boolean) => void;
}) {
  const id = useId();
  if (!definition.fields.length) return null;
  return <fieldset className="knowledge-material-specifications" disabled={disabled}>
    <legend>{label} · Version {definition.revisionNumber}</legend>
    <div className="knowledge-material-grid">
      {definition.fields.map(field => {
        const value = values[field.id];
        const limits = [field.minimum !== undefined ? `Minimum ${field.minimum}` : "", field.maximum !== undefined ? `Maximum ${field.maximum}` : ""].filter(Boolean).join(" · ");
        return <Field key={field.id} id={`${id}-${field.id}`} label={field.unit ? `${field.label} (${field.unit})` : field.label}
          hint={limits || undefined} required={field.required} error={errors[field.id]}>{props => {
          if (field.kind === "boolean") return <Select {...props} value={typeof value === "boolean" ? String(value) : ""} onChange={event => {
            const next = event.target.value;
            onChange(field.id, next === "" ? "" : next === "true");
          }}><option value="">Select answer</option><option value="true">Yes</option><option value="false">No</option></Select>;
          if (field.kind === "choice") return <Select {...props} value={typeof value === "string" ? value : ""} onChange={event => onChange(field.id, event.target.value)}>
            <option value="">Select option</option>
            {field.choices?.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
          </Select>;
          return <Input {...props} inputMode={field.kind === "decimal" ? "decimal" : undefined}
            value={typeof value === "string" ? value : ""} maxLength={field.kind === "decimal" ? 64 : 4000} onChange={event => onChange(field.id, event.target.value)} />;
        }}</Field>;
      })}
    </div>
  </fieldset>;
}

const kinds: Record<MaterialSpecificationFieldKind, string> = { text: "Text", decimal: "Decimal", choice: "Choice", boolean: "Yes / no" };
const newField = (): MaterialSpecificationField => ({ id: crypto.randomUUID(), label: "", required: false, kind: "text" });
const newChoice = () => ({ id: crypto.randomUUID(), label: "" });

export function MaterialSpecificationFieldList({ fields }: { fields: readonly MaterialSpecificationField[] }) {
  if (!fields.length) return <p>No specification fields saved.</p>;
  return <ul className="knowledge-material-specification-fields">{fields.map(field => <li key={field.id}>
    {field.label}{field.unit && ` (${field.unit})`}
  </li>)}</ul>;
}

export function MaterialSpecificationManager({ source, typeId, typeName, onClose }: {
  source: MaterialSpecificationDataSource;
  typeId: string;
  typeName: string;
  onClose: () => void;
}) {
  const result = useMaterialSpecifications(source, typeId);
  const definitions = result.data?.items ?? [];
  const draft = definitions.find(definition => definition.status === "draft");
  const active = definitions.find(definition => definition.status === "active");
  const history = [...definitions].sort((a, b) => b.revisionNumber - a.revisionNumber);
  const client = useQueryClient();
  const id = useId();
  const [editing, setEditing] = useState<{ fields: readonly MaterialSpecificationField[]; expectedVersion: number } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [renameDraft, setRenameDraft] = useState<{ expectedName: string; name: string } | null>(null);
  const mutation = useMutation({
    mutationFn: (command: MaterialSpecificationCommand) => source.write(typeId, command),
    onSuccess: async (data, command) => {
      client.setQueryData(source.queryKey(typeId), data);
      setEditing(null);
      setAnnouncement(command.action === "save_draft" ? "Specification draft saved." : command.action === "activate" ? "Specification activated." : "Specification retired.");
      await client.invalidateQueries({ queryKey: source.queryKey(typeId) });
    }
  });
  const rename = useMutation({
    mutationFn: ({ expectedName, name }: { expectedName: string; name: string }) => source.rename!(typeId, expectedName, name.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() });
      setRenameDraft(null);
      setAnnouncement("Material type renamed.");
    }
  });
  const fields = editing?.fields ?? draft?.fields ?? active?.fields ?? history[0]?.fields ?? [];
  const busy = mutation.isPending || rename.isPending;
  const disabled = busy || result.isError || result.isPending;
  const changed = Boolean(editing);
  const nameChanged = Boolean(renameDraft && renameDraft.name.trim() !== renameDraft.expectedName);
  function changeFields(next: readonly MaterialSpecificationField[]) {
    setEditing(current => ({ fields: next, expectedVersion: current?.expectedVersion ?? draft?.version ?? 0 }));
    setValidationError(null);
    mutation.reset();
  }
  function changeField(fieldId: string, changes: Partial<MaterialSpecificationField>) {
    changeFields(fields.map(field => field.id === fieldId ? { ...field, ...changes } : field));
  }
  function send(command: MaterialSpecificationCommand) {
    setValidationError(null);
    mutation.mutate(command);
  }
  function saveDraft() {
    const cleaned = fields.map(field => ({
      id: field.id, label: field.label.trim(), kind: field.kind, required: field.required,
      ...(field.kind === "decimal" ? {
        ...(field.unit?.trim() ? { unit: field.unit.trim() } : {}),
        ...(field.minimum?.trim() ? { minimum: canonicalMaterialDecimal(field.minimum.trim()) ?? field.minimum.trim() } : {}),
        ...(field.maximum?.trim() ? { maximum: canonicalMaterialDecimal(field.maximum.trim()) ?? field.maximum.trim() } : {})
      } : {}),
      ...(field.kind === "choice" ? { choices: field.choices?.map(choice => ({ ...choice, label: choice.label.trim() })) ?? [] } : {})
    }));
    if (cleaned.some(field => !field.label || (field.kind === "choice" && (!field.choices?.length || field.choices.some(choice => !choice.label))))) {
      setValidationError("Enter a field label and a label for every choice.");
      return;
    }
    send({ action: "save_draft", expectedVersion: editing?.expectedVersion ?? draft?.version ?? 0, fields: cleaned });
  }
  function requestClose() {
    if (changed || nameChanged) setConfirmClose(true);
    else onClose();
  }

  return <Dialog title={`Specifications for ${typeName}`} eyebrow="Material Configuration" description="Add specification fields, save a draft, then activate it for new material items." busy={busy} onClose={requestClose}>
    <div className="ui-dialog__body knowledge-material-specifications">
      {result.isPending && <p role="status">Loading specification versions…</p>}
      {result.isError && <InlineMessage tone="error" role="alert">
        Could not load specification versions. <Button variant="quiet" onClick={() => void result.refetch()}>Retry</Button>
      </InlineMessage>}
      {confirmClose && <InlineMessage tone="warning" role="alert">
        Discard unsaved material type changes?
        <div className="knowledge-material-actions">
          <Button variant="quiet" onClick={() => setConfirmClose(false)}>Keep editing</Button>
          <Button variant="secondary" onClick={onClose}>Discard changes</Button>
        </div>
      </InlineMessage>}
      {source.rename && <div className="knowledge-material-actions">
        <Field id={`${id}-type-name`} label="Material type name" error={rename.error?.message}>{props => <Input {...props} maxLength={200} value={renameDraft?.name ?? typeName}
          disabled={busy || confirmClose} onChange={event => {
            setRenameDraft(current => ({ expectedName: current?.expectedName ?? typeName, name: event.target.value }));
            rename.reset();
          }} />}</Field>
        <Button variant="secondary" disabled={busy || confirmClose || !nameChanged || !renameDraft?.name.trim()}
          onClick={() => { if (renameDraft) rename.mutate(renameDraft); }}>Rename type</Button>
      </div>}
      {result.data && !result.isError && <>
        {active && <section className="knowledge-material-specification-summary" aria-labelledby={`${id}-active`}>
          <h3 id={`${id}-active`}>Active specification · Version {active.revisionNumber}</h3>
          <MaterialSpecificationFieldList fields={active.fields} />
        </section>}
        <h3>{draft ? `Draft version ${draft.revisionNumber}` : active || history.length ? "New specification draft" : "Add a specification"}</h3>
        {!fields.length && <p>No specification fields added.</p>}
        {fields.map((field, index) => {
          const uid = `${id}-${field.id}`;
          return <fieldset className="knowledge-material-specifications" key={field.id} disabled={disabled || confirmClose}>
            <legend>Field {index + 1}</legend>
            <div className="knowledge-material-grid">
              <Field id={`${uid}-label`} label="Field label" required>{props => <Input {...props} value={field.label} onChange={event => changeField(field.id, { label: event.target.value })} />}</Field>
              <Field id={`${uid}-kind`} label="Field type">{props => <Select {...props} value={field.kind} onChange={event => changeField(field.id, { kind: event.target.value as MaterialSpecificationFieldKind })}>
                {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>}</Field>
              {field.kind === "decimal" && <>
                <Field id={`${uid}-unit`} label="Unit">{props => <Input {...props} value={field.unit ?? ""} onChange={event => changeField(field.id, { unit: event.target.value })} />}</Field>
                <Field id={`${uid}-min`} label="Minimum">{props => <Input {...props} inputMode="decimal" value={field.minimum ?? ""} onChange={event => changeField(field.id, { minimum: event.target.value })} />}</Field>
                <Field id={`${uid}-max`} label="Maximum">{props => <Input {...props} inputMode="decimal" value={field.maximum ?? ""} onChange={event => changeField(field.id, { maximum: event.target.value })} />}</Field>
              </>}
              {field.kind === "choice" && <div>
                {field.choices?.map((choice, choiceIndex) => <div className="knowledge-material-actions" key={choice.id}>
                  <Field id={`${uid}-${choice.id}`} label={`Choice ${choiceIndex + 1}`} required>{props => <Input {...props} value={choice.label} onChange={event => changeField(field.id, { choices: field.choices?.map(candidate => candidate.id === choice.id ? { ...candidate, label: event.target.value } : candidate) })} />}</Field>
                  <Button variant="quiet" aria-label={`Remove choice ${choiceIndex + 1} from field ${index + 1}`} onClick={() => changeField(field.id, { choices: field.choices?.filter(candidate => candidate.id !== choice.id) })}>Remove</Button>
                </div>)}
                <Button variant="quiet" onClick={() => changeField(field.id, { choices: [...field.choices ?? [], newChoice()] })}>Add choice</Button>
              </div>}
            </div>
            <div className="knowledge-material-actions">
              <label><Checkbox checked={field.required} onChange={event => changeField(field.id, { required: event.target.checked })} /> Required</label>
              <Button variant="quiet" aria-label={`Remove field ${index + 1}`} onClick={() => changeFields(fields.filter(candidate => candidate.id !== field.id))}>Remove field</Button>
            </div>
          </fieldset>;
        })}
        <div className="knowledge-material-actions">
          <Button variant="secondary" disabled={disabled || confirmClose} onClick={() => changeFields([...fields, newField()])}>Add specification field</Button>
          <Button disabled={disabled || confirmClose || !changed} onClick={saveDraft}>Save specification draft</Button>
          {draft && <Button variant="secondary" disabled={disabled || changed} onClick={() => send({ action: "activate", definitionId: draft.id, expectedVersion: draft.version })}>Activate version {draft.revisionNumber}</Button>}
          {active && <Button variant="secondary" disabled={disabled || changed} onClick={() => send({ action: "retire", definitionId: active.id, expectedVersion: active.version })}>Retire version {active.revisionNumber}</Button>}
        </div>
        <h3>Version history</h3>
        {history.length ? history.map(definition => <details key={definition.id}>
          <summary>Version {definition.revisionNumber} · {definition.status}</summary>
          {definition.fields.length ? <ul>{definition.fields.map(field => <li key={field.id}>{field.label} · {kinds[field.kind]}{field.unit && ` (${field.unit})`}{field.required && " · Required"}{field.choices?.length ? ` · ${field.choices.map(choice => choice.label).join(", ")}` : ""}</li>)}</ul> : <p>No fields.</p>}
        </details>) : <p>No saved versions.</p>}
      </>}
      {validationError && <InlineMessage tone="error" role="alert">{validationError}</InlineMessage>}
      {mutation.error && <InlineMessage tone="error" role="alert">{mutation.error instanceof ApiError && mutation.error.status === 409
        ? <>This specification changed. Reload the saved version before making further changes. <Button variant="quiet" onClick={() => {
          void result.refetch().then(next => { if (next.isSuccess) { setEditing(null); mutation.reset(); } });
        }}>Discard and reload</Button></> : mutation.error.message}</InlineMessage>}
      <p role="status" className="sr-only">{announcement}</p>
    </div>
    <div className="ui-dialog__actions"><Button variant="quiet" disabled={busy} onClick={requestClose}>Close specifications</Button></div>
  </Dialog>;
}

export function SavedMaterialSpecifications({ source, typeId, specification }: {
  source: MaterialSpecificationDataSource;
  typeId: string;
  specification: MaterialSpecificationValues;
}) {
  const result = useMaterialSpecifications(source, typeId);
  if (result.isPending) return <div><dt>Specifications</dt><dd role="status">Loading saved specifications…</dd></div>;
  if (result.isError) return <div><dt>Specifications</dt><dd>Could not load saved specifications. <Button variant="quiet" onClick={() => void result.refetch()}>Retry</Button></dd></div>;
  const definition = result.data?.items.find(candidate => candidate.id === specification.definitionId);
  if (!definition) return <div><dt>Specifications</dt><dd>Saved specification version unavailable.</dd></div>;
  return <>
    <div><dt>Saved specification version</dt><dd>{definition.revisionNumber}</dd></div>
    {!Object.keys(specification.values).length ? <div><dt>Specification values</dt><dd>No specification values saved for this item.</dd></div> : definition.fields.map(field => {
      const value = specification.values[field.id];
      const display = value === undefined ? "Not set" : typeof value === "boolean" ? (value ? "Yes" : "No") :
        field.kind === "choice" ? field.choices?.find(choice => choice.id === value)?.label ?? "Choice unavailable" : `${value}${field.unit ? ` ${field.unit}` : ""}`;
      return <div key={field.id}><dt>{field.label}</dt><dd>{display}</dd></div>;
    })}
  </>;
}
