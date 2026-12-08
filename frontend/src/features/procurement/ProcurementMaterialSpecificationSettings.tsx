import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import type {
  MaterialSpecificationCommand, MaterialSpecificationField, MaterialSpecificationFieldKind,
  MaterialSpecificationList, MaterialSpecificationMapping, MaterialSpecificationValue
} from "../../../../shared/knowledge/materialConfigurationEngine";
import { apiClient, ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Checkbox, Input, Select, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { MaterialMasterSelect } from "../ai-estimator-knowledge/MaterialMasterSelect";
import { procurementMaterialDataSource } from "./procurementMaterialConfigurationApi";

const prefix = "/procurement/material-configuration";
const masterPath = `${prefix}/specification-masters`;
const masterKey = ["material-specification-masters"] as const;

interface Saved<T> { id: string; version: number; value: T }
interface Group { name: string; description?: string; displayOrder: number; active: boolean }
interface Definition { groupId: string; field: MaterialSpecificationField }
interface Request { title: string; reason: string; status: "pending" | "approved" | "declined"; reviewNotes?: string }
type Page<T> = { items: Saved<T>[]; nextOffset: number | null };

const fieldKinds: Record<MaterialSpecificationFieldKind, string> = {
  text: "Text", decimal: "Number", choice: "Dropdown", multi_choice: "Multi-select",
  boolean: "Yes / No", date: "Date", measurement: "Measurement", file: "File"
};

function useSpecificationRecords<T>(kind: "group" | "field" | "request") {
  return useQuery({
    queryKey: [...masterKey, kind],
    queryFn: async ({ signal }) => {
      const items: Saved<T>[] = [];
      let offset: number | null = 0;
      do {
        const page: Page<T> = await apiClient.get<Page<T>>(`${masterPath}?kind=${kind}&offset=${offset}&limit=100`, { signal, showGlobalLoader: false });
        items.push(...page.items);
        offset = page.nextOffset;
      } while (offset !== null);
      return items;
    }
  });
}

function Caption({ text, children }: { text: string; children: ReactNode }) {
  return <label className="ui-field"><span className="ui-field__label">{text}</span>{children}</label>;
}

function Report({ error }: { error: Error | null }) {
  if (!error) return null;
  return <InlineMessage tone="error" role="alert">{error instanceof ApiError ? error.message : "Could not complete the specification action."}</InlineMessage>;
}

function specificationKey(name: string) {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "").slice(0, 80);
}

function namedChoiceId(label: string) {
  const normalized = label.normalize("NFKC").toLowerCase();
  let hash = 2166136261;
  for (const character of normalized) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  }
  return `${specificationKey(normalized) || "option"}-${(hash >>> 0).toString(36)}`;
}

function parseDefault(raw: string, field: MaterialSpecificationField): MaterialSpecificationValue | undefined {
  if (!raw.trim()) return undefined;
  if (field.kind === "boolean") return raw === "true";
  if (field.kind === "multi_choice") return raw.split(",").map(value => value.trim()).filter(Boolean);
  return raw.trim();
}

function defaultText(value: MaterialSpecificationValue | undefined) {
  return value === undefined ? "" : Array.isArray(value) ? value.join(", ") : String(value);
}

function Groups() {
  const result = useSpecificationRecords<Group>("group");
  const client = useQueryClient();
  const [selection, setSelection] = useState<Saved<Group> | null>(null);
  const [value, setValue] = useState<Group>({ name: "", displayOrder: 0, active: true });
  const save = useMutation({
    mutationFn: () => apiClient.post(masterPath, {
      action: "save_group", id: selection?.id ?? (specificationKey(value.name) || crypto.randomUUID()), expectedVersion: selection?.version ?? 0, value
    }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: masterKey }); reset(""); }
  });
  function reset(id: string) {
    save.reset();
    const record = result.data?.find(entry => entry.id === id) ?? null;
    setSelection(record);
    setValue(record?.value ?? { name: "", displayOrder: 0, active: true });
  }
  return <form className="knowledge-material-specifications" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <Report error={result.error ?? save.error} />
    <div className="knowledge-material-grid">
      <Caption text="Specification group"><Select value={selection?.id ?? ""} onChange={event => reset(event.target.value)} disabled={result.isPending}>
        <option value="">New group</option>
        {result.data?.map(group => <option key={group.id} value={group.id}>{group.value.name}</option>)}
      </Select></Caption>
      <Caption text="Group name"><Input value={value.name} required maxLength={200} onChange={event => setValue({ ...value, name: event.target.value })} /></Caption>
      <Caption text="Description"><Input value={value.description ?? ""} maxLength={2000}
        onChange={event => setValue({ ...value, description: event.target.value || undefined })} /></Caption>
      <Caption text="Display order"><Input type="number" min={0} max={10000} required value={value.displayOrder}
        onChange={event => setValue({ ...value, displayOrder: Number(event.target.value) })} /></Caption>
      <label><Checkbox checked={value.active} onChange={event => setValue({ ...value, active: event.target.checked })} /> Active</label>
    </div>
    <Button type="submit" busy={save.isPending} disabled={!value.name.trim()}>Save group</Button>
  </form>;
}

function Definitions() {
  const result = useSpecificationRecords<Definition>("field");
  const groups = useSpecificationRecords<Group>("group");
  const client = useQueryClient();
  const initial: MaterialSpecificationField = { id: "new", label: "", kind: "text", required: false, active: true, scope: "material" };
  const [selection, setSelection] = useState<Saved<Definition> | null>(null);
  const [groupId, setGroupId] = useState("");
  const [field, setField] = useState(initial);
  const [choices, setChoices] = useState("");
  const [defaultValue, setDefault] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const id = selection?.id ?? (specificationKey(field.label) || crypto.randomUUID());
      const values = [...new Set(choices.split("\n").map(value => value.trim()).filter(Boolean))];
      return apiClient.post(masterPath, {
        action: "save_field", id, expectedVersion: selection?.version ?? 0,
        value: { groupId, field: { ...field, id,
          choices: field.kind === "choice" || field.kind === "multi_choice"
            ? values.map(label => ({ label, id: selection?.value.field.choices?.find(choice => choice.label === label)?.id ?? namedChoiceId(label) }))
            : undefined,
          defaultValue: parseDefault(defaultValue, field)
        } }
      });
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: masterKey }); reset(""); }
  });
  function reset(id: string) {
    save.reset();
    const record = result.data?.find(entry => entry.id === id) ?? null;
    setSelection(record);
    setGroupId(record?.value.groupId ?? "");
    setField(record?.value.field ?? initial);
    setChoices(record?.value.field.choices?.map(choice => choice.label).join("\n") ?? "");
    setDefault(defaultText(record?.value.field.defaultValue));
  }
  const numeric = field.kind === "decimal" || field.kind === "measurement";
  const choice = field.kind === "choice" || field.kind === "multi_choice";
  return <form className="knowledge-material-specifications" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <Report error={result.error ?? groups.error ?? save.error} />
    <div className="knowledge-material-grid">
      <Caption text="Reusable specification"><Select value={selection?.id ?? ""} onChange={event => reset(event.target.value)} disabled={result.isPending}>
        <option value="">New specification</option>
        {result.data?.map(entry => <option key={entry.id} value={entry.id}>{entry.value.field.label}</option>)}
      </Select></Caption>
      <Caption text="Group"><Select required value={groupId} onChange={event => setGroupId(event.target.value)}>
        <option value="">Select a group</option>{groups.data?.filter(group => group.value.active || group.id === groupId)
          .map(group => <option key={group.id} value={group.id}>{group.value.name}</option>)}
      </Select></Caption>
      <Caption text="Name"><Input required maxLength={200} value={field.label} onChange={event => setField({ ...field, label: event.target.value })} /></Caption>
      <Caption text="Field type"><Select value={field.kind} onChange={event => {
        setDefault("");
        setField({ ...initial, id: field.id, label: field.label, helpText: field.helpText, kind: event.target.value as MaterialSpecificationFieldKind });
      }}>
        {Object.entries(fieldKinds).map(([kind, text]) => <option key={kind} value={kind}>{text}</option>)}
      </Select></Caption>
      <Caption text="Help text"><Input maxLength={2000} value={field.helpText ?? ""} onChange={event => setField({ ...field, helpText: event.target.value || undefined })} /></Caption>
      <Caption text="Applies to"><Select value={field.scope ?? "material"} onChange={event => setField({ ...field, scope: event.target.value as "material" | "brand" })}>
        <option value="material">Material</option><option value="brand">Brand / Product</option>
      </Select></Caption>
      <Caption text="Display order"><Input type="number" min={0} max={10000} value={field.displayOrder ?? 0}
        onChange={event => setField({ ...field, displayOrder: Number(event.target.value) })} /></Caption>
      {numeric && <>
        <Caption text="Unit"><Input required={field.kind === "measurement"} value={field.unit ?? ""} onChange={event => setField({ ...field, unit: event.target.value || undefined })} /></Caption>
        <Caption text="Minimum"><Input inputMode="decimal" value={field.minimum ?? ""} onChange={event => setField({ ...field, minimum: event.target.value || undefined })} /></Caption>
        <Caption text="Maximum"><Input inputMode="decimal" value={field.maximum ?? ""} onChange={event => setField({ ...field, maximum: event.target.value || undefined })} /></Caption>
        <Caption text="Decimal precision"><Input type="number" min={0} max={18} value={field.decimalPrecision ?? ""}
          onChange={event => setField({ ...field, decimalPrecision: event.target.value === "" ? undefined : Number(event.target.value) })} /></Caption>
      </>}
      {field.kind === "text" && <>
        <Caption text="Minimum length"><Input type="number" min={1} max={4000} value={field.minimumLength ?? ""} onChange={event =>
          setField({ ...field, minimumLength: event.target.value === "" ? undefined : Number(event.target.value) })} /></Caption>
        <Caption text="Maximum length"><Input type="number" min={1} max={4000} value={field.maximumLength ?? ""} onChange={event =>
          setField({ ...field, maximumLength: event.target.value === "" ? undefined : Number(event.target.value) })} /></Caption>
        <Caption text="Character and length pattern"><Input placeholder="^[A-Z]{3}$" value={field.pattern ?? ""} onChange={event =>
          setField({ ...field, pattern: event.target.value || undefined })} /></Caption>
      </>}
      {choice && <Caption text="One allowed value per line"><Textarea value={choices} required
        onChange={event => setChoices(event.target.value)} /></Caption>}
      <label><Checkbox checked={field.active !== false} onChange={event => setField({ ...field, active: event.target.checked })} /> Active</label>
      <label><Checkbox checked={field.required} onChange={event => setField({ ...field, required: event.target.checked })} /> Required</label>
      {choice && <label><Checkbox checked={field.allowCustomValues ?? false} onChange={event => setField({ ...field, allowCustomValues: event.target.checked })} /> Allow custom values</label>}
      {field.kind !== "file" && <DefaultControl field={{ ...field, choices: choices.split("\n").filter(Boolean).map(label => ({
        label, id: selection?.value.field.choices?.find(choice => choice.label === label)?.id ?? namedChoiceId(label)
      })) }} value={defaultValue} change={setDefault} />}
    </div>
    <Button type="submit" busy={save.isPending} disabled={!field.label.trim() || !groupId}>Save specification</Button>
  </form>;
}

function DefaultControl({ field, value, change }: { field: MaterialSpecificationField; value: string; change: (value: string) => void }) {
  if (field.kind === "boolean") return <Caption text="Default value"><Select value={value} onChange={event => change(event.target.value)}>
    <option value="">No default</option><option value="true">Yes</option><option value="false">No</option>
  </Select></Caption>;
  if (field.kind === "choice" && !field.allowCustomValues) return <Caption text="Default value"><Select value={value} onChange={event => change(event.target.value)}>
    <option value="">No default</option>{field.choices?.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
  </Select></Caption>;
  if (field.kind === "multi_choice" && !field.allowCustomValues) {
    const selected = value ? value.split(",").map(entry => entry.trim()) : [];
    return <fieldset className="knowledge-material-choice"><legend>Default options</legend>
      {field.choices?.map(choice => <label key={choice.id}><Checkbox checked={selected.includes(choice.id)}
        onChange={event => change((event.target.checked ? [...selected, choice.id] : selected.filter(id => id !== choice.id)).join(", "))} /> {choice.label}</label>)}
    </fieldset>;
  }
  return <Caption text={field.kind === "multi_choice" ? "Default values (comma-separated)" : "Default value"}>
    <Input type={field.kind === "date" ? "date" : "text"} value={value} onChange={event => change(event.target.value)} />
  </Caption>;
}

function MappingDraft({ categoryId, typeId, canPublish }: { categoryId: string; typeId: string; canPublish: boolean }) {
  const client = useQueryClient();
  const masters = useSpecificationRecords<Definition>("field");
  const key = procurementMaterialDataSource.specifications.queryKey(typeId);
  const versions = useQuery({ queryKey: key, queryFn: () => procurementMaterialDataSource.specifications.list(typeId) });
  const draft = versions.data?.items.find(item => item.status === "draft" && item.categoryId === categoryId);
  const active = versions.data?.items.find(item => item.status === "active" && item.categoryId === categoryId);
  const [changes, setChanges] = useState<MaterialSpecificationMapping[] | null>(null);
  const sources = new Map((masters.data ?? []).map(record => [record.id, record.value.field]));
  const current = draft ?? active;
  const mapped = changes ?? current?.mappings ?? current?.fields.filter(field => sources.has(field.id)).map(field => {
    const original = sources.get(field.id);
    return { fieldId: field.id, required: field.required, unit: field.unit, scope: field.scope, displayOrder: field.displayOrder,
      choiceIds: original?.choices && field.choices?.length !== original.choices.length ? field.choices?.map(choice => choice.id) : undefined,
      defaultValue: field.defaultValue };
  }) ?? [];
  const legacy = !current?.mappings && current?.fields.some(field => !sources.has(field.id));
  const [message, setMessage] = useState("");
  const save = useMutation({
    mutationFn: (command: MaterialSpecificationCommand) => command.action === "save_mapping"
      ? apiClient.put<MaterialSpecificationList>(`${prefix}/material-types/${encodeURIComponent(typeId)}/specification-mapping`, command)
      : procurementMaterialDataSource.specifications.write(typeId, command),
    onSuccess: (response, command) => {
      client.setQueryData(key, response);
      setChanges(null);
      setMessage(command.action === "activate" ? "Specification published." : "Mapping draft saved.");
    }
  });
  function change(next: MaterialSpecificationMapping) {
    setChanges(mapped.map(item => item.fieldId === next.fieldId ? next : item));
    setMessage("");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate({ action: "save_mapping", expectedVersion: draft?.version ?? 0, categoryId, mappings: mapped });
  }
  return <form className="knowledge-material-specifications" onSubmit={submit}>
    {(masters.isPending || versions.isPending) && <p role="status">Loading specification mapping…</p>}
    <Report error={masters.error ?? versions.error ?? save.error} />
    {message && <p role="status">{message}</p>}
    {legacy && <p>The current version also has individually configured fields. Review the complete replacement before saving a new mapping.</p>}
    <div className="knowledge-material-grid">{masters.data?.filter(record => record.value.field.active !== false || mapped.some(item => item.fieldId === record.id)).map(record => {
      const field = record.value.field;
      const mapping = mapped.find(item => item.fieldId === record.id);
      return <fieldset key={record.id} className="knowledge-material-choice">
        <legend>{field.label}</legend>
        <label><Checkbox checked={Boolean(mapping)} disabled={!mapping && field.active === false} onChange={event => {
          setChanges(event.target.checked ? [...mapped, { fieldId: record.id }] : mapped.filter(item => item.fieldId !== record.id));
          setMessage("");
        }} /> Include in mapping</label>
        {mapping && <>
          <label><Checkbox checked={mapping.required ?? field.required} onChange={event => change({ ...mapping, required: event.target.checked })} /> Required</label>
          <Caption text="Display order"><Input type="number" min={0} max={10000} value={mapping.displayOrder ?? field.displayOrder ?? 0}
            onChange={event => change({ ...mapping, displayOrder: Number(event.target.value) })} /></Caption>
          <Caption text="Applies to"><Select value={mapping.scope ?? field.scope ?? "material"} onChange={event =>
            change({ ...mapping, scope: event.target.value as "material" | "brand" })}>
            <option value="material">Material</option><option value="brand">Brand / Product</option>
          </Select></Caption>
          {(field.kind === "decimal" || field.kind === "measurement") && <Caption text="Unit"><Input value={mapping.unit ?? field.unit ?? ""}
            onChange={event => change({ ...mapping, unit: event.target.value || undefined })} /></Caption>}
          {field.choices?.map(choice => {
            const values = mapping.choiceIds ?? field.choices?.map(item => item.id) ?? [];
            return <label key={choice.id}><Checkbox checked={values.includes(choice.id)} onChange={event => change({ ...mapping,
              choiceIds: event.target.checked ? [...values, choice.id] : values.filter(id => id !== choice.id)
            })} /> Allow {choice.label}</label>;
          })}
          {field.kind !== "file" && <DefaultControl field={{ ...field, choices: mapping.choiceIds
            ? field.choices?.filter(choice => mapping.choiceIds?.includes(choice.id)) : field.choices }}
            value={defaultText(mapping.defaultValue === null ? undefined : mapping.defaultValue ?? field.defaultValue)}
            change={value => change({ ...mapping, defaultValue: parseDefault(value, field) ?? null })} />}
        </>}
      </fieldset>;
    })}</div>
    <div className="ui-dialog__actions">
      <Button type="submit" disabled={(!changes && (!draft || legacy)) || !versions.isSuccess || !masters.isSuccess} busy={save.isPending}>Save mapping draft</Button>
      {canPublish && draft && <Button type="button" variant="secondary" disabled={Boolean(changes)} busy={save.isPending}
        onClick={() => save.mutate({ action: "activate", expectedVersion: draft.version, definitionId: draft.id })}>Publish mapping</Button>}
    </div>
  </form>;
}

function Requests({ canPublish }: { canPublish: boolean }) {
  const client = useQueryClient();
  const requests = useSpecificationRecords<Request>("request");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const mutation = useMutation({
    mutationFn: (payload: unknown) => apiClient.post(masterPath, payload),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [...masterKey, "request"] });
      setTitle("");
      setReason("");
    }
  });
  return <div className="knowledge-material-specifications">
    <Report error={requests.error ?? mutation.error} />
    <form className="knowledge-material-specifications" onSubmit={event => {
      event.preventDefault();
      mutation.mutate({ action: "request", value: { title, reason } });
    }}>
      <Caption text="Requested specification"><Input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></Caption>
      <Caption text="Reason"><Textarea required maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></Caption>
      <Button type="submit" busy={mutation.isPending} disabled={!title.trim() || !reason.trim()}>Submit request</Button>
    </form>
    {requests.isPending && <p role="status">Loading requests…</p>}
    {requests.isSuccess && !requests.data.length && <p>No open or reviewed requests.</p>}
    <ul className="knowledge-material-specification-fields">{requests.data?.map(request => <li key={request.id}>
      <strong>{request.value.title} · {request.value.status}</strong><p>{request.value.reason}</p>
      {canPublish && request.value.status === "pending" && (["approved", "declined"] as const).map(decision =>
        <Button key={decision} type="button" size="compact" variant="secondary" disabled={mutation.isPending}
          onClick={() => mutation.mutate({ action: "review", id: request.id, expectedVersion: request.version, decision })}>
          {decision === "approved" ? "Approve" : "Decline"}
        </Button>)}
    </li>)}</ul>
  </div>;
}

export function ProcurementMaterialSpecificationSettings({ canPublish, onClose }: { canPublish: boolean; onClose: () => void }) {
  const [section, setSection] = useState("mapping");
  const [categoryId, setCategoryId] = useState<string>();
  const [typeId, setTypeId] = useState<string>();
  return <Dialog eyebrow="Material Configuration" title="Technical specification configuration" onClose={onClose}>
    <div className="ui-dialog__body knowledge-material-specifications">
      <Caption text="Configure"><Select value={section} onChange={event => setSection(event.target.value)}>
        <option value="mapping">Material type mapping</option><option value="requests">Specification requests</option>
        {canPublish && <><option value="groups">Specification groups</option><option value="fields">Reusable specifications</option></>}
      </Select></Caption>
      {section === "groups" && <Groups />}
      {section === "fields" && <Definitions />}
      {section === "requests" && <Requests canPublish={canPublish} />}
      {section === "mapping" && <>
        <div className="knowledge-material-grid">
          <MaterialMasterSelect kind="material_category" value={categoryId} onChange={option => {
            if (option?.id !== categoryId) { setCategoryId(option?.id); setTypeId(undefined); }
          }} />
          <MaterialMasterSelect kind="material_type" categoryId={categoryId} value={typeId} onChange={option => setTypeId(option?.id)} />
        </div>
        {categoryId && typeId && <MappingDraft key={typeId} categoryId={categoryId} typeId={typeId} canPublish={canPublish} />}
      </>}
    </div>
    <div className="ui-dialog__actions"><Button variant="quiet" onClick={onClose}>Close</Button></div>
  </Dialog>;
}
