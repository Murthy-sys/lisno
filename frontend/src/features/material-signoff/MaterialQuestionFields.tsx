import { useId, useState } from "react";
import { apiClient } from "../../api/client";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Checkbox, Field, FileInput, Input, Radio, Select, Textarea } from "../../components/ui/Field";
import { materialEvidencePath, uploadMaterialEvidence, type Answer, type Answers, type MaterialOptions, type MaterialStage, type Question, type Template } from "./materialSignoffApi";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const materialMoney = (paise?: number | null) => paise == null ? "Unavailable" : currency.format(paise / 100);

export function visibleMaterialQuestions(template: Template, stage: MaterialStage, answers: Answers, context: Answers = {}) {
  const questions = template.questions.filter(question => question.stage === stage && question.enabled !== false);
  const byId = new Map(questions.map(question => [question.id, question]));
  function visible(question: Question, parents = new Set<string>()): boolean {
    if (parents.has(question.id)) return false;
    const conditions = question.conditions ?? [];
    const matching = conditions.map(condition => {
      if (condition.id.startsWith("$")) return context[condition.id] === condition.value;
      const parent = byId.get(condition.id);
      return !!parent && answers[condition.id] === condition.value && visible(parent, new Set([...parents, question.id]));
    });
    return !conditions.length || (question.conditionMode === "any" ? matching.some(Boolean) : matching.every(Boolean));
  }
  return questions.filter(question => visible(question)).sort((first, second) => (first.order ?? 0) - (second.order ?? 0));
}

export function visibleMaterialAnswers(template: Template, stage: MaterialStage, answers: Answers, context: Answers = {}): Answers {
  return Object.fromEntries(visibleMaterialQuestions(template, stage, answers, context).flatMap<[string, Answer]>(question => {
    const answer = answers[question.id];
    if (question.type === "calculated" || answer === undefined || answer === "" || Array.isArray(answer) && !answer.length) return [];
    if (typeof answer !== "string") return [[question.id, answer]];
    if (question.type === "currency") {
      const value = /^[0-9]+(?:[.][0-9]{1,2})?$/u.test(answer.trim()) ? toDecimal(answer.trim()) : null;
      return [[question.id, value ? Number(value.numerator * 100n / value.divisor) : answer]];
    }
    if (question.type === "number" && /^[0-9]+(?:[.][0-9]{1,6})?$/u.test(answer.trim())) return [[question.id, Number(answer)]];
    return [[question.id, answer]];
  }));
}

export function initialMaterialAnswers(template: Template | undefined, stage: MaterialStage, existing: Answers | undefined): Answers {
  return {
    ...Object.fromEntries((template?.questions ?? []).flatMap(question => question.stage === stage && question.defaultValue !== undefined ? [[question.id, question.defaultValue]] : [])),
    ...existing
  };
}

function answerOptions(question: Question, options: MaterialOptions) {
  if (!question.source) return question.options ?? [];
  return (options[question.source] ?? []).map(option => ({ label: option.label, value: option.id }));
}

function toDecimal(value: Answer | undefined) {
  const match = /^(\d{1,16})(?:\.(\d{1,6}))?$/u.exec(String(value ?? ""));
  if (!match) return null;
  const decimal = match[2] ?? "";
  return { numerator: BigInt(`${match[1]}${decimal}`), divisor: 10n ** BigInt(decimal.length) };
}

export function materialCostPreview(quantity: Answer | undefined, unitPrice: Answer | undefined) {
  const count = toDecimal(quantity);
  const price = typeof unitPrice === "number" && Number.isSafeInteger(unitPrice)
    ? { numerator: BigInt(unitPrice), divisor: 100n } : toDecimal(typeof unitPrice === "string" ? unitPrice.trim() : unitPrice);
  if (!count || !price) return null;
  const divisor = count.divisor * price.divisor;
  const amount = Number((count.numerator * price.numerator * 100n + divisor / 2n) / divisor);
  return Number.isSafeInteger(amount) ? amount : null;
}

export function MaterialAnswerList({ projectId, template, stage, answers, options, checklistLayout = false }: {
  projectId: string; template: Template; stage: MaterialStage; answers: Answers; options: MaterialOptions; checklistLayout?: boolean;
}) {
  const questions = template.questions.filter(question => question.stage === stage && answers[question.id] !== undefined);
  if (!questions.length) return null;
  return <dl className={checklistLayout ? "client-kickoff-checklist__fields material-signoff__checklist-answers" : "material-signoff__answers"}>{questions.map(question => {
    const value = answers[question.id]!;
    const labels = answerOptions(question, options);
    const display = (entry: Answer) => labels.find(option => option.value === entry)?.label ?? (typeof entry === "boolean" ? entry ? "Yes" : "No" :
      typeof entry === "number" && (question.type === "currency" || question.type === "calculated") ? materialMoney(entry) : String(entry));
    return <div key={question.id} className={checklistLayout && isWideChecklistQuestion(question) ? "client-kickoff-checklist__remarks" : undefined}>
      <dt>{question.label}</dt><dd>{question.type === "file" ? <MaterialFiles projectId={projectId} value={value} /> : Array.isArray(value) ? value.map(display).join(", ") : display(value)}</dd>
    </div>;
  })}</dl>;
}

function MaterialFiles({ projectId, value }: { projectId: string; value: Answer | undefined }) {
  const ids = Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
  return <>{ids.map((id, index) => <DownloadButton key={id} label={`Download attachment ${index + 1}`} loadingLabel="Downloading…"
    fallbackFilename="material-reference" errorMessage="The attachment could not be downloaded."
    getFile={() => apiClient.getBlob(materialEvidencePath(projectId, id))} />)}</>;
}

function isWideChecklistQuestion(question: Question) {
  return question.type === "textarea" || question.type === "file" || question.type === "checkbox";
}

export function MaterialQuestionFields({ projectId, template, stage, answers, context, options, optionsForQuestion, onChange, onFileBusy, checklistLayout = false }: {
  projectId: string; template: Template; stage: MaterialStage; answers: Answers; context?: Answers; options: MaterialOptions;
  optionsForQuestion?: (question: Question) => MaterialOptions;
  onChange: (answers: Answers) => void; onFileBusy: (change: number) => void;
  checklistLayout?: boolean;
}) {
  const id = useId();
  return <div className={checklistLayout ? "client-kickoff-checklist__fields" : "material-signoff__fields"}>{visibleMaterialQuestions(template, stage, answers, context).map(question => <MaterialQuestion
    key={question.id} id={`${id}-${question.id}`} question={{ ...question, required: question.required || question.requiredWhen?.some(condition =>
      (condition.id.startsWith("$") ? context?.[condition.id] : answers[condition.id]) === condition.value) }} value={answers[question.id]}
    projectId={projectId} options={optionsForQuestion?.(question) ?? options} cost={question.id === "P11" ? materialCostPreview(answers.P09, answers.P10) : null} checklistLayout={checklistLayout}
    onChange={value => onChange({ ...answers, [question.id]: value })} onFileBusy={onFileBusy} />)}</div>;
}
function MaterialQuestion({ id, question, value, onChange, projectId, options, cost, onFileBusy, checklistLayout }: {
  id: string; question: Question; value: Answer | undefined; projectId: string; options: MaterialOptions; cost: number | null;
  onChange: (value: Answer) => void; onFileBusy: (change: number) => void;
  checklistLayout: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [files, setFiles] = useState<Record<string, string>>({});
  const choices = answerOptions(question, options);
  const ids = Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
  const wideClass = checklistLayout && isWideChecklistQuestion(question) ? "client-kickoff-checklist__remarks" : undefined;
  if (question.type === "checkbox") return <div className={wideClass}><label className={checklistLayout ? "client-kickoff-checklist__confirm" : undefined}><Checkbox checked={value === true} onChange={event => onChange(event.target.checked)} /> {question.label}{question.required ? " (required)" : ""}</label>{question.helperText ? <p>{question.helperText}</p> : null}</div>;
  if (["radio", "checkbox_group", "multiselect"].includes(question.type)) {
    const controls = choices.length ? choices.map(option => <label key={String(option.value)}>{question.type === "radio"
      ? <Radio name={id} value={String(option.value)} checked={value === option.value} onChange={() => onChange(option.value)} />
      : <Checkbox checked={ids.includes(String(option.value))} onChange={event => onChange(event.target.checked ? [...ids, String(option.value)] : ids.filter(entry => entry !== option.value))} />} {option.label}</label>) : <p>No configured options are available.</p>;
    return <fieldset className={checklistLayout ? "material-signoff__checklist-choice" : "material-signoff__choice"} aria-describedby={question.helperText ? `${id}-hint` : undefined}>
      <legend className={checklistLayout ? "ui-field__label" : undefined}>{question.label}{question.required ? " (required)" : ""}</legend>
      {question.helperText ? <p id={`${id}-hint`}>{question.helperText}</p> : null}
      {checklistLayout ? <div className="client-kickoff-checklist__options">{controls}</div> : controls}
    </fieldset>;
  }
  if (question.type === "calculated") return <div><p id={id}>{question.label}</p><output aria-labelledby={id}>{materialMoney(cost)}</output></div>;
  if (question.type === "file") return <div className={wideClass}>
    <Field id={id} label={question.label} hint={question.helperText} error={uploadError} required={question.required}>{props => <FileInput {...props} accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.txt,.csv" disabled={uploading} onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file || uploading) return;
      setUploading(true); setUploadError(""); onFileBusy(1);
      void uploadMaterialEvidence(projectId, file).then(result => { setFiles(current => ({ ...current, [result.id]: result.filename })); onChange([...ids, result.id]); })
        .catch(error => setUploadError(error instanceof Error ? error.message : "The attachment could not be uploaded."))
        .finally(() => { setUploading(false); onFileBusy(-1); });
    }} />}</Field>
    {uploading ? <p role="status">Uploading attachment…</p> : null}
    {ids.length ? <ul>{ids.map((entry, index) => <li key={entry}>{files[entry] ?? `Attachment ${index + 1}`} <button type="button" className="ui-button ui-button--quiet" disabled={uploading} onClick={() => onChange(ids.filter(file => file !== entry))}>Remove {files[entry] ?? `attachment ${index + 1}`}</button></li>)}</ul> : null}
  </div>;
  const textValue = typeof value === "number" && question.type === "currency" ? String(value / 100) : typeof value === "string" || typeof value === "number" ? value : "";
  return <Field id={id} className={wideClass} label={question.label} required={question.required} hint={question.helperText ?? (question.type === "currency" ? "INR" : undefined)}>{props => question.type === "select" ? <Select {...props} value={typeof value === "boolean" ? String(value) : String(textValue)}
    onChange={event => onChange(choices.find(option => String(option.value) === event.target.value)?.value ?? "")}>
    <option value="">Select</option>{choices.map(option => <option value={String(option.value)} key={String(option.value)}>{option.label}</option>)}
  </Select> : question.type === "textarea" ? <Textarea {...props} value={textValue} onChange={event => onChange(event.target.value)} rows={3} /> : <Input {...props} type={question.type === "date" ? "date" : "text"}
    inputMode={question.type === "number" || question.type === "currency" ? "decimal" : undefined} value={textValue} onChange={event => onChange(event.target.value)} />}</Field>;
}
