import { useEffect, useId, useRef, useState } from "react";
import type { KnowledgeTechnicalDetails, TechnicalMeasurement } from "../../../../shared/knowledge/knowledgeTechnicalSpecifications";
import { Button } from "../../components/ui/Button";
import { Field, Input, FileInput } from "../../components/ui/Field";
import type { MaterialDetailsDataSource } from "./KnowledgeMaterialDetails";
export type KnowledgeSpecificationDatasheets = Pick<MaterialDetailsDataSource, "upload" | "download">;
import type { KnowledgeSpecificationIssue } from "./knowledgeSpecificationConfiguration";
import "./knowledge-technical-specifications.css";

const measurements = [
  ["length", "Length", "1200", "mm"], ["width", "Width", "600", "mm"],
  ["height", "Height", "750", "mm"], ["thickness", "Thickness", "18", "mm"],
  ["diameter", "Diameter", "20", "mm"], ["weight", "Weight", "25", "kg"],
  ["technicalRating", "Technical Rating", "230", "V"], ["warrantyPeriod", "Warranty Period", "5", "Years"]
] as const;
const texts = [
  ["colour", "Colour", "Grey"], ["finish", "Finish", "Matte"],
  ["materialGrade", "Material Grade", "Grade A"], ["materialComposition", "Material Composition", "Hardwood"],
  ["productModel", "Product Model", "Model XYZ"], ["productCode", "Product Code", "ABC-001"]
] as const;

export function KnowledgeTechnicalSpecifications({ value, readOnly, mainLineId, datasheets, issues, path, onChange, onBusy, suggestions = [], fields = "all", heading = true }: {
  fields?: "all" | "material" | "product";
  heading?: boolean;
  value?: KnowledgeTechnicalDetails;
  suggestions?: readonly KnowledgeTechnicalDetails[];
  readOnly: boolean;
  mainLineId?: string;
  datasheets?: KnowledgeSpecificationDatasheets;
  issues: readonly KnowledgeSpecificationIssue[];
  path: string;
  onChange: (value: KnowledgeTechnicalDetails) => void;
  onBusy: (busy: boolean) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const mounted = useRef(false);
  const latest = useRef({ value, onChange, onBusy, readOnly });
  latest.current = { value, onChange, onBusy, readOnly };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; latest.current.onBusy(false); }; }, []);
  const details = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const errorFor = (key: string) => issues.find(issue => issue.path === `${path}.${key}` || issue.path.startsWith(`${path}.${key}.`))?.message;
  const change = (key: keyof KnowledgeTechnicalDetails, next: unknown) => {
    const updated = { ...details, [key]: next };
    if (next === undefined) delete updated[key];
    onChange(updated);
  };
  async function upload(file: File) {
    if (!datasheets || !mainLineId || readOnly) return;
    if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) { setError("Choose a PDF datasheet."); return; }
    if (file.size > 10 * 1024 * 1024) { setError("Choose a PDF up to 10 MB."); return; }
    setError(undefined); setBusy(true); onBusy(true);
    try {
      const uploaded = await datasheets.upload(mainLineId, file);
      if (mounted.current && !latest.current.readOnly) latest.current.onChange({ ...latest.current.value, datasheet: { id: uploaded.id, filename: uploaded.filename } });
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : "Could not upload the datasheet. Try again."); }
    finally { if (mounted.current) { setBusy(false); latest.current.onBusy(false); } }
  }
  async function download() {
    if (!datasheets || !mainLineId || !details.datasheet) return;
    setError(undefined); setBusy(true); onBusy(true);
    try {
      const result = await datasheets.download(mainLineId, details.datasheet.id);
      if (!mounted.current) return;
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = result.filename ?? details.datasheet.filename;
      anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : "Could not download the datasheet. Try again."); }
    finally { if (mounted.current) { setBusy(false); latest.current.onBusy(false); } }
  }
  return <section className="knowledge-technical-specifications" aria-labelledby={heading ? `${id}-heading` : undefined}>
    {heading && <h3 id={`${id}-heading`}>Technical Specifications</h3>}
    {issues.find(issue => issue.path === path) && <p role="alert">{issues.find(issue => issue.path === path)?.message}</p>}
    <div className="knowledge-technical-specifications__grid">
      {(fields === "product" ? [] : measurements).map(([key, label, example, unit]) => {
        const pair = details[key];
        const current = pair && typeof pair === "object" ? pair : undefined;
        const updatePair = (part: "value" | "unit", next: number | string | null) => {
          const updated = { value: current?.value ?? null, unit: current?.unit ?? "", [part]: next };
          change(key, updated.value === null && !updated.unit ? undefined : updated as unknown as TechnicalMeasurement);
        };
        return <div key={key} className="knowledge-technical-specifications__measurement">
          <Field id={`${id}-${key}`} label={label} error={errorFor(key)}>{props => <Input {...props} type="number" min="0" step="any"
            disabled={readOnly || busy} value={typeof current?.value === "number" && Number.isFinite(current.value) ? current.value : ""} placeholder={example}
            onChange={event => updatePair("value", event.target.value === "" ? null : event.target.valueAsNumber)} />}</Field>
          <Field id={`${id}-${key}-unit`} label={`${label} unit`}>{props => <Input {...props} disabled={readOnly || busy} maxLength={80}
            value={typeof current?.unit === "string" ? current.unit : ""} placeholder={unit} onChange={event => updatePair("unit", event.target.value)} onBlur={event => updatePair("unit", event.target.value.trim())} />}</Field>
        </div>;
      })}
      {texts.filter(([key]) => fields === "all" || (fields === "product" ? key === "productModel" || key === "productCode" : key !== "productModel" && key !== "productCode")).map(([key, label, example], index) => <Field key={key} id={`${id}-${key}`} label={label} error={errorFor(key)}>{props => <>
        <Input {...props} disabled={readOnly || busy} maxLength={key === "productModel" || key === "productCode" ? 200 : 240} placeholder={example} list={index < 3 ? `${id}-${key}-options` : undefined}
          value={typeof details[key] === "string" ? details[key] : ""} onChange={event => change(key, event.target.value || undefined)}
          onBlur={event => change(key, event.target.value.trim() || undefined)} />
        {index < 3 && <datalist id={`${id}-${key}-options`}>{Array.from(new Set(suggestions.map(entry => entry[key]).filter((option): option is string => typeof option === "string" && Boolean(option.trim())))).map(option => <option key={option} value={option} />)}</datalist>}
      </>}</Field>)}
      {fields !== "material" && <div className="knowledge-technical-specifications__datasheet">
        <Field id={`${id}-datasheet`} label="Technical Datasheet" hint="PDF, up to 10 MB" error={errorFor("datasheet")}>{props => <FileInput {...props} accept="application/pdf,.pdf"
          disabled={readOnly || busy || !datasheets || !mainLineId} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />}</Field>
        {typeof details.datasheet?.filename === "string" && <div className="knowledge-technical-specifications__file"><span>{details.datasheet.filename}</span>
          <Button variant="secondary" disabled={busy || !datasheets || !mainLineId} onClick={() => void download()}>Download datasheet</Button>
          {!readOnly && <Button variant="quiet" disabled={busy} onClick={() => change("datasheet", undefined)}>Remove datasheet</Button>}
        </div>}
        {!datasheets && !readOnly && <p className="ui-field__hint">Select a brand to upload a material datasheet.</p>}
        {busy && <p role="status">Processing datasheet…</p>}
        {error && <p role="alert">{error}</p>}
      </div>}
    </div>
  </section>;
}
