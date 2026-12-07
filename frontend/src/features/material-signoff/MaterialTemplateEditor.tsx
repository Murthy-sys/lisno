import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Checkbox, Field, Input, Select, Textarea } from "../../components/ui/Field";
import { PageState } from "../../components/ui/PageState";
import { listKnowledgeBaskets, listKnowledgeMainLines, listKnowledgeMaterialOptions, listKnowledgeSubBaskets } from "../ai-estimator-knowledge/knowledgeApi";
import { collectAllKnowledgeMasterPages } from "../ai-estimator-knowledge/knowledgeMasterPagination";
import { materialSignoffKeys, publishMaterialTemplate, readMaterialTemplates, saveMaterialTemplate, type MaterialStage, type OptionsSource, type Question, type QuestionType, type TemplateRevision, type TemplateScope } from "./materialSignoffApi";
import "./materialSignoff.css";

const stages: Record<MaterialStage, string> = { designer: "Designer requirements", procurement: "Procurement review", approval: "Designer decision" };
const types: Record<QuestionType, string> = { text: "Short text", textarea: "Long text", number: "Number", currency: "Currency (paise)", radio: "Radio buttons", checkbox: "Checkbox", checkbox_group: "Checkbox group", select: "Dropdown", multiselect: "Multi-select", date: "Date picker", file: "File upload", calculated: "Calculated" };
const sources: Record<OptionsSource, string> = { brands: "Configured brands", materials: "Configured materials", vendors: "Approved vendors" };
const conditionalContext = { $sampleRequired: "Sample required", $materialChanged: "Material changed", $brandChanged: "Brand changed", $specificationChanged: "Specification changed", $priceReviewRequired: "Price review required", $decision: "Designer decision" };
const ruleTypes = ["conditions", "requiredWhen"] as const;
const scopeKey = (scope: TemplateScope) => JSON.stringify([scope.mainBasketId || "", scope.subBasketId || "", scope.mainLineId || "", scope.materialTypeId || ""]);
const noScope = scopeKey({});

export function MaterialTemplateEditorButton() {
  const { user, authorization } = useAuth();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (user?.role !== "super_admin" || !hasFrontendPermission(authorization, "material_signoff.templates.manage")) return null;
  return <>
    <Button ref={trigger} type="button" variant="secondary" onClick={() => setOpen(true)}>Material sign-off templates</Button>
    {open ? <MaterialTemplateEditor close={() => setOpen(false)} returnFocusRef={trigger} /> : null}
  </>;
}

function MaterialTemplateEditor({ close, returnFocusRef }: { close: () => void; returnFocusRef: React.RefObject<HTMLButtonElement | null> }) {
  const client = useQueryClient();
  const { user, reviewSession } = useAuth();
  const [scope, setScope] = useState<TemplateScope>({});
  const [draft, setDraft] = useState<Question[] | null>(null);
  const [draftVersion, setDraftVersion] = useState<number | null>(null);
  const [stage, setStage] = useState<MaterialStage>("designer");
  const [versionId, setVersionId] = useState("");
  const [error, setError] = useState("");
  const lastCommand = useRef<{ payload: string; key: string }>(null);
  const queryKey = [...materialSignoffKeys.templates, user?.id, reviewSession?.id];
  const query = useQuery({ queryKey, queryFn: ({ signal }) => readMaterialTemplates(signal), retry: false });
  const revisions = (query.data ?? []).filter(entry => scopeKey(entry.scope) === scopeKey(scope));
  const latest = revisions.reduce<TemplateRevision | undefined>((highest, row) => !highest || row.version > highest.version ? row : highest, undefined);
  const selected = versionId ? revisions.find(entry => entry.id === versionId) : latest;
  const baseline = (query.data ?? []).filter(entry => scopeKey(entry.scope) === noScope && entry.status === "published")
    .reduce<TemplateRevision | undefined>((highest, row) => !highest || row.version > highest.version ? row : highest, undefined);
  const questions = draft ?? selected?.questions ?? baseline?.questions ?? [];
  const readOnly = !!selected && selected.id !== latest?.id;
  const outdated = draft !== null && draftVersion !== (latest?.version ?? null);
  const action = useMutation({
    mutationFn: (command: { kind: "save"; version: number | null } | { kind: "publish"; id: string; version: number }) => {
      const payload = JSON.stringify(command.kind === "publish" ? command : [command, scope, questions]);
      if (lastCommand.current?.payload !== payload) lastCommand.current = { payload, key: crypto.randomUUID() };
      const idempotencyKey = lastCommand.current.key;
      return command.kind === "publish" ? publishMaterialTemplate({ id: command.id, expectedVersion: command.version, idempotencyKey })
        : saveMaterialTemplate({ scope, expectedVersion: command.version, questions, idempotencyKey });
    },
    onSuccess: async saved => {
      lastCommand.current = null;
      client.setQueryData<TemplateRevision[]>(queryKey, current => [...(current ?? []).filter(row => row.id !== saved.id), saved]);
      setDraft(null); setVersionId(""); setError("");
      await Promise.allSettled([client.invalidateQueries({ queryKey: materialSignoffKeys.templates }), client.invalidateQueries({ queryKey: ["material-signoff", "project"] })]);
    },
    onError: async reason => {
      if (reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && reason.status !== 408) lastCommand.current = null;
      if (reason instanceof ApiError && [403, 404, 409].includes(reason.status)) await query.refetch();
    }
  });
  const busy = action.isPending || query.isFetching;
  const queryDenied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const changeQuestions = (next: Question[]) => {
    if (!draft) setDraftVersion(latest?.version ?? null);
    setDraft(next); setError("");
  };
  const editQuestion = (originalId: string, next: Question) => changeQuestions(questions.map(question => question.id === originalId ? next : question));
  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || readOnly || outdated || !questions.length || !draft) return;
    if (new Set(questions.map(question => question.id)).size !== questions.length) { setError("Question IDs must be unique."); return; }
    action.mutate({ kind: "save", version: draftVersion });
  }
  return <ContextPanel title="Material sign-off templates" eyebrow="Configuration" width="wide" dirty={draft !== null} busy={action.isPending} onClose={close} returnFocusRef={returnFocusRef}>
    {query.isPending ? <PageState state="loading" message="Loading material question templates…" /> : query.isError ? <PageState state="error" message={queryDenied ? "You do not have access to material template configuration." : "Material templates could not be loaded."}
      action={queryDenied ? undefined : { label: "Retry templates", onAction: () => void query.refetch() }} /> : <form className="material-signoff__admin" onSubmit={save} noValidate>
      <TemplateCategory scope={scope} disabled={busy || draft !== null} onChange={value => { setScope(value); setVersionId(""); setError(""); action.reset(); }} />
      <label>Template version <Select value={versionId} onChange={event => setVersionId(event.target.value)} disabled={busy || draft !== null}>
        <option value="">{latest ? `Current version ${latest.version} (${latest.status})` : "New category draft"}</option>
        {revisions.filter(row => row.id !== latest?.id).sort((a, b) => b.version - a.version).map(row => <option key={row.id} value={row.id}>Version {row.version} ({row.status})</option>)}
      </Select></label>
      <label>Stage <Select value={stage} onChange={event => setStage(event.target.value as MaterialStage)}>{Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
      {readOnly ? <p role="status">Published questions from this earlier version remain available for review.</p> : null}
      {outdated ? <p role="alert">The template changed. Discard these edits and review the latest version before saving.</p> : null}
      <fieldset disabled={busy || readOnly || outdated}><legend>{stages[stage]} questions</legend>
        {questions.filter(question => question.stage === stage).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((question, index) => <details key={`${stage}:${index}`} className="ui-expansion-panel">
          <summary className="ui-expansion-trigger">{question.id} · {question.label}{question.enabled === false ? " (inactive)" : ""}</summary>
          <QuestionEditor question={question} questions={questions} onChange={next => editQuestion(question.id, next)} />
        </details>)}
        <div><Button variant="secondary" type="button" onClick={() => {
          let index = 1; while (questions.some(question => question.id === `Custom${index}`)) index++;
          changeQuestions([...questions, { id: `Custom${index}`, stage, type: "text", label: "New question", order: Math.max(0, ...questions.map(question => question.order ?? 0)) + 1, enabled: true }]);
        }}>Add question</Button></div>
      </fieldset>
      <div className="material-signoff__row">
        <Button type="submit" busy={action.isPending} disabled={busy || readOnly || outdated || draft === null}>Save draft</Button>
        {draft ? <Button type="button" variant="secondary" disabled={busy} onClick={() => { setDraft(null); setError(""); action.reset(); }}>Discard edits</Button> : null}
        {!draft && !readOnly && latest?.status === "draft" ? <Button variant="secondary" type="button" disabled={busy} onClick={() => action.mutate({ kind: "publish", id: latest.id, version: latest.version })}>Publish template</Button> : null}
      </div>
      {error || action.error ? <p role="alert">{error || action.error?.message}</p> : null}
    </form>}
  </ContextPanel>;
}

function TemplateCategory({ scope, onChange, disabled }: { scope: TemplateScope; onChange: (scope: TemplateScope) => void; disabled: boolean }) {
  const id = useId();
  const baskets = useQuery({ queryKey: ["material-signoff", "category", "baskets"], queryFn: () => collectAllKnowledgeMasterPages(params => listKnowledgeBaskets({ ...params, status: "active" })), retry: false });
  const subBaskets = useQuery({ queryKey: ["material-signoff", "category", "subBaskets", scope.mainBasketId], queryFn: () => collectAllKnowledgeMasterPages(params => listKnowledgeSubBaskets(scope.mainBasketId!, params)), enabled: !!scope.mainBasketId, retry: false });
  const lines = useQuery({ queryKey: ["material-signoff", "category", "mainLines", scope.mainBasketId], queryFn: () => collectAllKnowledgeMasterPages(params => listKnowledgeMainLines(scope.mainBasketId!, params)), enabled: !!scope.mainBasketId, retry: false });
  const materialTypes = useQuery({ queryKey: ["material-signoff", "category", "materialTypes"], queryFn: () => listKnowledgeMaterialOptions({ kind: "material_type" }), retry: false });
  const categories: Array<{ key: keyof TemplateScope; label: string; rows?: readonly { id: string; name: string }[]; blocked?: boolean }> = [
    { key: "mainBasketId", label: "Main Basket", rows: baskets.data?.items, blocked: !baskets.isSuccess },
    { key: "subBasketId", label: "Sub Basket", rows: subBaskets.data?.items, blocked: !scope.mainBasketId || !subBaskets.isSuccess },
    { key: "mainLineId", label: "Main Line", rows: lines.data?.items.filter(line => !scope.subBasketId || line.subBasketId === scope.subBasketId), blocked: !scope.mainBasketId || !lines.isSuccess },
    { key: "materialTypeId", label: "Material type", rows: materialTypes.data?.items, blocked: !materialTypes.isSuccess }
  ];
  return <fieldset disabled={disabled}><legend>Applies to</legend><div className="material-signoff__catalog">{categories.map(category => <Field key={category.key} id={`${id}-${category.key}`} label={category.label}>{props => <Select {...props} disabled={category.blocked} value={scope[category.key] ?? ""} onChange={event => {
    const next = { ...scope }; const value = event.target.value;
    if (value) next[category.key] = value; else delete next[category.key];
    if (category.key === "mainBasketId") { delete next.subBasketId; delete next.mainLineId; }
    if (category.key === "subBasketId") delete next.mainLineId;
    onChange(next);
  }}><option value="">All</option>{category.rows?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</Select>}</Field>)}</div>
    {[baskets, subBaskets, lines, materialTypes].some(query => query.isError) ? <p role="alert">Some category options could not be loaded.</p> : null}
  </fieldset>;
}

function QuestionEditor({ question, questions, onChange }: { question: Question; questions: Question[]; onChange: (next: Question) => void }) {
  const id = useId();
  const choices = ["radio", "checkbox_group", "select", "multiselect"].includes(question.type);
  const canSelectSource = question.type === "select" || question.type === "multiselect";
  const validationKeys: Array<keyof NonNullable<Question["validation"]>> = question.type === "file" || question.type === "checkbox_group" || question.type === "multiselect" ? ["maxItems"]
    : question.type === "number" || question.type === "currency" || question.type === "calculated" ? ["min", "max"]
      : question.type === "text" || question.type === "textarea" ? ["maxLength"] : [];
  const labels = { min: "Minimum", max: "Maximum", maxItems: "Maximum selections", maxLength: "Maximum characters" };
  return <div className="material-signoff__admin">
    <div className="material-signoff__catalog">
      <Field id={`${id}-code`} label="Question ID" required>{props => <Input {...props} maxLength={70} value={question.id} onChange={event => onChange({ ...question, id: event.target.value })} />}</Field>
      <Field id={`${id}-label`} label="Question" required>{props => <Input {...props} maxLength={300} value={question.label} onChange={event => onChange({ ...question, label: event.target.value })} />}</Field>
      <Field id={`${id}-type`} label="Answer type">{props => <Select {...props} value={question.type} onChange={event => {
        const type = event.target.value as QuestionType;
        const keepOptions = ["radio", "checkbox_group", "select", "multiselect"].includes(type);
        onChange({ ...question, type, options: keepOptions ? question.options ?? [{ label: "Yes", value: "yes" }, { label: "No", value: "no" }] : undefined,
          source: undefined, validation: undefined, mustEqual: undefined, defaultValue: undefined });
      }}>{Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>}</Field>
      <Field id={`${id}-order`} label="Display order">{props => <Input {...props} type="number" min="0" max="1000" value={question.order ?? ""}
        onChange={event => onChange({ ...question, order: event.target.value ? Number(event.target.value) : undefined })} />}</Field>
      {validationKeys.map(key => <Field key={key} id={`${id}-${key}`} label={labels[key]}>{props => <Input {...props} type="number" min="0" value={question.validation?.[key] ?? ""}
        onChange={event => onChange({ ...question, validation: { ...question.validation, [key]: event.target.value ? Number(event.target.value) : undefined } })} />}</Field>)}
    </div>
    <Field id={`${id}-help`} label="Helper text">{props => <Textarea {...props} rows={2} maxLength={600} value={question.helperText ?? ""} onChange={event => onChange({ ...question, helperText: event.target.value })} />}</Field>
    <div className="material-signoff__row"><label><Checkbox checked={question.enabled !== false} onChange={event => onChange({ ...question, enabled: event.target.checked })} /> Active</label>
      <label><Checkbox checked={question.required === true} onChange={event => onChange({ ...question, required: event.target.checked })} /> Required</label></div>
    {canSelectSource ? <Field id={`${id}-source`} label="Option source">{props => <Select {...props} value={question.source ?? ""} onChange={event => {
      const source = event.target.value as OptionsSource | "";
      onChange({ ...question, source: source || undefined, options: source ? undefined : [{ label: "Yes", value: "yes" }, { label: "No", value: "no" }], mustEqual: undefined, defaultValue: undefined });
    }}><option value="">Custom choices</option>{Object.entries(sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>}</Field> : null}
    {choices && !question.source ? <fieldset><legend>Choices</legend>{(question.options ?? []).map((option, index) => <div key={index} className="material-signoff__condition">
      <Field id={`${id}-label-${index}`} label={`Option ${index + 1} label`}>{props => <Input {...props} value={option.label} onChange={event => onChange({ ...question, options: question.options!.map((entry, position) => position === index ? { ...entry, label: event.target.value } : entry) })} />}</Field>
      <Field id={`${id}-value-${index}`} label={`Option ${index + 1} value`}>{props => typeof option.value === "boolean" ? <Select {...props} value={String(option.value)} onChange={event => onChange({ ...question, options: question.options!.map((entry, position) => position === index ? { ...entry, value: event.target.value === "true" } : entry) })}><option value="true">True</option><option value="false">False</option></Select>
        : <Input {...props} value={option.value} onChange={event => onChange({ ...question, options: question.options!.map((entry, position) => position === index ? { ...entry, value: event.target.value } : entry) })} />}</Field>
      <Button type="button" variant="secondary" disabled={(question.options?.length ?? 0) <= 2} onClick={() => onChange({ ...question, options: question.options!.filter((_, position) => position !== index) })}>Remove option {index + 1}</Button>
    </div>)}<div><Button type="button" variant="secondary" onClick={() => onChange({ ...question, options: [...(question.options ?? []), { label: "", value: "" }] })}>Add option</Button></div></fieldset> : null}
    {(question.type === "checkbox" || question.type === "radio" || question.type === "select") && !question.source ? <Field id={`${id}-match`} label="Answer required to submit">{props => {
      const values = question.type === "checkbox" ? [{ label: "Checked", value: true }, { label: "Unchecked", value: false }] : question.options ?? [];
      return <Select {...props} value={question.mustEqual === undefined ? "" : String(question.mustEqual)} onChange={event => onChange({ ...question, mustEqual: values.find(value => String(value.value) === event.target.value)?.value })}>
        <option value="">Any valid answer</option>{values.map((value, index) => <option key={index} value={String(value.value)}>{value.label}</option>)}</Select>;
    }}</Field> : null}
    {!question.source && question.type !== "file" && question.type !== "calculated" ? <QuestionDefault id={`${id}-default`} question={question} onChange={value => onChange({ ...question, defaultValue: value })} /> : null}
    {ruleTypes.map(type => <fieldset key={type}><legend>{type === "conditions" ? "Show when" : "Require when"}</legend>
      {type === "conditions" && (question.conditions?.length ?? 0) > 1 ? <label>Match <Select value={question.conditionMode ?? "all"} onChange={event => onChange({ ...question, conditionMode: event.target.value === "any" ? "any" : "all" })}><option value="all">All conditions</option><option value="any">Any condition</option></Select></label> : null}
      {(question[type] ?? []).map((condition, index) => <ConditionEditor key={index} id={`${id}-${type}-${index}`} condition={condition} question={question} questions={questions}
        onChange={next => onChange({ ...question, [type]: question[type]!.map((entry, position) => position === index ? next : entry) })}
        onRemove={() => { const next = question[type]!.filter((_, position) => position !== index); onChange({ ...question, [type]: next.length ? next : undefined }); }} />)}
      <div><Button type="button" variant="secondary" onClick={() => onChange({ ...question, [type]: [...(question[type] ?? []), { id: "", value: "" }] })}>Add {type === "conditions" ? "visibility" : "required"} condition</Button></div>
    </fieldset>)}
  </div>;
}

function QuestionDefault({ id, question, onChange }: { id: string; question: Question; onChange: (value: Question["defaultValue"]) => void }) {
  const value = question.defaultValue;
  if (question.type === "checkbox_group" || question.type === "multiselect") {
    const selected = Array.isArray(value) ? value : [];
    return <fieldset className="material-signoff__choice"><legend>Default selections</legend>{question.options?.map(option => <label key={String(option.value)}>
      <Checkbox checked={selected.includes(String(option.value))} onChange={event => onChange(event.target.checked ? [...selected, String(option.value)] : selected.filter(entry => entry !== option.value))} /> {option.label}
    </label>)}</fieldset>;
  }
  if (question.type === "checkbox" || question.type === "radio" || question.type === "select") {
    const values = question.type === "checkbox" ? [{ label: "Checked", value: true }, { label: "Unchecked", value: false }] : question.options ?? [];
    return <Field id={id} label="Default answer">{props => <Select {...props} value={value === undefined ? "" : String(value)} onChange={event => onChange(values.find(option => String(option.value) === event.target.value)?.value)}>
      <option value="">No default</option>{values.map((option, index) => <option key={index} value={String(option.value)}>{option.label}</option>)}</Select>}</Field>;
  }
  const numeric = question.type === "number" || question.type === "currency";
  return <Field id={id} label="Default answer" hint={question.type === "currency" ? "Enter integer paise" : undefined}>{props => <Input {...props}
    type={numeric ? "number" : question.type === "date" ? "date" : "text"} value={typeof value === "number" || typeof value === "string" ? value : ""}
    onChange={event => { const raw = event.target.value; onChange(raw ? numeric ? Number(raw) : raw : undefined); }} />}</Field>;
}

function ConditionEditor({ id, condition, question, questions, onChange, onRemove }: {
  id: string; condition: { id: string; value: string | boolean }; question: Question; questions: Question[];
  onChange: (condition: { id: string; value: string | boolean }) => void; onRemove: () => void;
}) {
  const controlled = questions.filter(row => row.id !== question.id && row.stage === question.stage && row.enabled !== false && !row.source && ["radio", "select", "checkbox"].includes(row.type));
  const controller = controlled.find(row => row.id === condition.id);
  const options: Array<{ label: string; value: string | boolean }> = condition.id === "$decision"
    ? ["approve", "reject", "clarify"].map(value => ({ label: value, value }))
    : condition.id.startsWith("$") || controller?.type === "checkbox" ? [{ label: "Yes", value: true }, { label: "No", value: false }] : controller?.options ?? [];
  return <div className="material-signoff__condition">
    <Field id={`${id}-question`} label="Controlling answer">{props => <Select {...props} value={condition.id} onChange={event => onChange({ id: event.target.value, value: "" })}>
      <option value="">Select</option>{controlled.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
      {Object.entries(conditionalContext).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</Select>}</Field>
    <Field id={`${id}-value`} label="Answer equals">{props => <Select {...props} value={String(condition.value)} onChange={event => onChange({ ...condition, value: options.find(option => String(option.value) === event.target.value)?.value ?? "" })}>
      <option value="">Select</option>{options.map(option => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}</Select>}</Field>
    <Button type="button" variant="secondary" onClick={onRemove}>Remove condition</Button>
  </div>;
}
