import { useEffect, useId, useRef, useState } from "react";
import type { VendorInductionAnswer, VendorInductionAttachment, VendorInductionQuestion } from "../../../../shared/knowledge/vendorInduction";
import { vendorInductionQuestionVisible } from "../../../../shared/knowledge/vendorInduction";
import { Button } from "../../components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "../../components/ui/Field";
import { uploadPublicVendorInductionAttachment } from "./vendorInductionApi";

export type InductionValues = Record<string, string | readonly string[]>;
export function inductionAnswers(questions: readonly VendorInductionQuestion[], values: InductionValues): VendorInductionAnswer[] {
  const answers: VendorInductionAnswer[] = [];
  for (const question of questions) {
    if (!question.enabled || !vendorInductionQuestionVisible(question, answers)) continue;
    const value = values[question.id];
    if (value === undefined || typeof value === "string" && !value.trim() || Array.isArray(value) && !value.length) continue;
    if (question.type === "yes_no" || question.type === "declaration") answers.push({ questionId: question.id, value: value === "yes" });
    else if (question.type === "number") { if (Number.isFinite(Number(value))) answers.push({ questionId: question.id, value: Number(value) }); }
    else if (Array.isArray(value)) { const normalized = question.type === "multi_text" ? value.map(entry => entry.trim()).filter(Boolean) : value; if (normalized.length) answers.push({ questionId: question.id, value: normalized }); }
    else if (typeof value === "string") answers.push({ questionId: question.id, value: value.trim() });
  }
  return answers;
}
export function inductionQuestionError(question: VendorInductionQuestion, value: InductionValues[string] | undefined): string | null {
  const empty = value === undefined || typeof value === "string" && !value.trim() || Array.isArray(value) && !value.some(entry => entry.trim());
  if (empty) return question.required ? "Answer this question before continuing." : null;
  if (question.type === "declaration" && question.required && value !== "yes") return "Confirm this declaration before continuing.";
  if (question.type === "number") {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "Enter a non-negative number.";
    if (question.min !== null && number < question.min) return `Enter at least ${question.min}.`;
    if (question.max !== null && number > question.max) return `Enter no more than ${question.max}.`;
  }
  if (question.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) return "Enter a valid email address.";
  if (question.type === "url") { try { if (!["https:", "http:"].includes(new URL(String(value)).protocol)) return "Enter an http or https website address."; } catch { return "Enter a valid website address."; } }
  if (question.type === "single_choice" && !question.options.some(option => option.id === value)) return "Select a listed option.";
  if (question.type === "multi_choice" && (!Array.isArray(value) || value.some(id => !question.options.some(option => option.id === id)))) return "Select listed options only.";
  return null;
}
export function inductionAnswerText(question: VendorInductionQuestion, answer: VendorInductionAnswer, attachments: readonly VendorInductionAttachment[] = []): string {
  if (question.type === "secure_text") return "••••••••";
  if (typeof answer.value === "boolean") return answer.value ? "Yes" : "No";
  if (typeof answer.value === "number") return `${answer.value}${question.unit ? ` ${question.unit}` : ""}`;
  if (question.type === "file" || question.type === "files") return (Array.isArray(answer.value) ? answer.value : [String(answer.value)]).map(id => attachments.find(file => file.id === id)?.filename ?? "Uploaded document").join(", ");
  if (Array.isArray(answer.value)) return question.type === "multi_text" ? answer.value.join(", ") : answer.value.map(id => question.options.find(option => option.id === id)?.label ?? "Unavailable option").join(", ");
  if (question.type === "single_choice") return question.options.find(option => option.id === answer.value)?.label ?? "Unavailable option";
  return String(answer.value);
}

export function VendorInductionQuestionField({ question, value, error, onChange, token, attachments = [], onAttachment, onUploadBusy, terms }: {
  question: VendorInductionQuestion; value: InductionValues[string] | undefined; error?: string;
  onChange: (value: InductionValues[string]) => void; token: string | null; attachments?: readonly VendorInductionAttachment[];
  onAttachment: (file: VendorInductionAttachment) => void; onUploadBusy: (busy: boolean) => void; terms?: { version: string; content: string };
}) {
  const id = useId(); const [uploading, setUploading] = useState(false); const [uploadError, setUploadError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { if (controller.current) { controller.current.abort(); onUploadBusy(false); } }, []);
  const text = typeof value === "string" ? value : "";
  const selected = Array.isArray(value) ? value : [];
  const hint = question.helpText || (question.type === "number" ? [question.min !== null ? `Minimum ${question.min}` : null, question.max !== null ? `Maximum ${question.max}` : null, question.unit].filter(Boolean).join(" · ") : undefined);
  async function upload(files: FileList | null) {
    if (!files?.length || !token || uploading) return;
    const current = new AbortController(); controller.current = current; setUploading(true); onUploadBusy(true); setUploadError("");
    const ids: string[] = [...(question.type === "files" ? selected : [])];
    try {
      for (const file of Array.from(files)) {
        const uploaded = await uploadPublicVendorInductionAttachment(token, question.id, file, current.signal);
        if (current.signal.aborted) return;
        onAttachment(uploaded); ids.push(uploaded.id);
        onChange(question.type === "files" ? [...ids] : uploaded.id);
      }
    } catch (cause) { if (!current.signal.aborted) setUploadError(cause instanceof Error ? cause.message : "Upload failed. Please try again."); }
    finally { if (controller.current === current) { controller.current = null; onUploadBusy(false); if (!current.signal.aborted) setUploading(false); } }
  }
  if (question.type === "file" || question.type === "files") {
    const ids = question.type === "files" ? selected : text ? [text] : [];
    return <Field id={id} label={question.prompt} required={question.required} hint={hint} error={uploadError || error}>{props => <div className="vendor-induction__upload"><Input {...props} type="file" multiple={question.type === "files"} disabled={uploading || !token} accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={event => { void upload(event.target.files); event.target.value = ""; }} />{uploading ? <p role="status">Uploading document…</p> : null}{ids.length ? <ul>{ids.map(fileId => <li key={fileId}><span>{attachments.find(file => file.id === fileId)?.filename ?? "Uploaded document"}</span><Button variant="quiet" disabled={uploading} onClick={() => onChange(question.type === "files" ? ids.filter(item => item !== fileId) : "")} aria-label={`Remove ${attachments.find(file => file.id === fileId)?.filename ?? "document"}`}>Remove</Button></li>)}</ul> : null}</div>}</Field>;
  }
  if (question.type === "declaration") return <Field id={id} label={question.prompt} required={question.required} error={error} hint={hint}>{props => <div className="vendor-induction__declaration"><Checkbox {...props} checked={value === "yes"} onChange={event => onChange(event.target.checked ? "yes" : "no")} />{terms && question.key.includes("terms") ? <details className="vendor-induction__terms"><summary>Read vendor terms and conditions</summary><p>Version {terms.version}</p><div>{terms.content}</div></details> : null}</div>}</Field>;
  if (question.type === "single_choice") return <Field id={id} label={question.prompt} required={question.required} error={error} hint={hint}>{props => <Select {...props} value={text} onChange={event => onChange(event.target.value)}><option value="">Select an option</option>{question.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</Select>}</Field>;
  if (question.type === "yes_no" || question.type === "multi_choice") {
    const options = question.type === "yes_no" ? [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] : question.options;
    return <fieldset className="vendor-induction__answer-field" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}><legend>{question.prompt}{question.required ? <span aria-hidden="true"> *</span> : null}</legend>{hint ? <p id={`${id}-hint`}>{hint}</p> : null}<div className="vendor-induction__choices">{options.map(option => <label key={option.id}>{question.type === "multi_choice" ? <Checkbox checked={selected.includes(option.id)} onChange={event => onChange(event.target.checked ? [...selected, option.id] : selected.filter(entry => entry !== option.id))} /> : <input type="radio" name={id} value={option.id} checked={text === option.id} onChange={() => onChange(option.id)} />}{option.label}</label>)}</div>{error ? <p className="vendor-induction__field-error" id={`${id}-error`}>{error}</p> : null}</fieldset>;
  }
  if (question.type === "multi_text") return <Field id={id} label={question.prompt} required={question.required} error={error} hint={hint || "Enter one material, service or brand per line."}>{props => <Textarea {...props} rows={3} value={selected.join("\n")} onChange={event => onChange(event.target.value.split("\n"))} />}</Field>;
  const type = question.type === "secure_text" ? "password" : question.type === "phone" ? "tel" : ["email", "url", "date", "number"].includes(question.type) ? question.type : "text";
  return <Field id={id} label={question.prompt} hint={hint} required={question.required} error={error}>{props => question.type === "paragraph" ? <Textarea {...props} rows={3} maxLength={4000} value={text} onChange={event => onChange(event.target.value)} /> : <Input {...props} type={type} autoComplete={question.type === "secure_text" ? "off" : undefined} min={question.type === "number" ? question.min ?? 0 : undefined} max={question.type === "number" ? question.max ?? undefined : undefined} step={question.type === "number" ? "any" : undefined} maxLength={question.type === "short_text" ? 240 : undefined} value={text} onChange={event => onChange(event.target.value)} />}</Field>;
}
