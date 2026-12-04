import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type {
  MaterialWorkbookApply,
  MaterialWorkbookApplyResult,
  MaterialWorkbookCommand,
  MaterialWorkbookExport,
  MaterialWorkbookIssue,
  MaterialWorkbookPreview,
  MaterialWorkbookValues
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { MATERIAL_WORKBOOK_MAX_ROWS } from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { downloadMaterialWorkbook, readMaterialWorkbook } from "./materialWorkbook";
import "./materialWorkbook.css";

interface MaterialWorkbookPanelProps {
  mainLineId: string;
  revisionId: string;
  expectedVersion: number;
  canExport: boolean;
  canImport: boolean;
  canPreview?: boolean;
  canApply?: boolean;
  hasUnsavedChanges?: boolean;
  onApplied: () => void | Promise<void>;
}

interface ReviewedBatch {
  readonly command: MaterialWorkbookCommand;
  readonly preview: MaterialWorkbookPreview;
  readonly idempotencyKey: string;
}

const messageOf = (error: unknown, message: string) => error instanceof Error ? error.message : message;
const operationLabel = { add: "Add", update: "Update", ignore: "No change" } as const;
const workbookFieldLabels = {
  description: "Description",
  brandId: "Brand ID",
  materialTypeId: "Material type ID",
  packSize: "Pack size",
  minimumOrderQuantity: "Minimum order quantity",
  verificationBeforeDelivery: "Verify before delivery",
  verificationAfterDelivery: "Verify after delivery",
  leadTime: "Lead time",
  stockCheckRequired: "Stock check required",
  packQuantity: "Pack quantity",
  specification: "Specification"
} satisfies Record<keyof MaterialWorkbookValues, string>;

function PreviewFields({ values }: { values: MaterialWorkbookValues }) {
  const fields = Object.entries(values) as [keyof MaterialWorkbookValues, NonNullable<MaterialWorkbookValues[keyof MaterialWorkbookValues]> | null][];
  return <details>
    <summary>Review {fields.length} {fields.length === 1 ? "field" : "fields"}</summary>
    <dl>
      {fields.map(([field, value]) => <div key={field}>
        <dt>{workbookFieldLabels[field]}</dt>
        <dd>{value === null ? "Clear" : value === true ? "Yes" : value === false ? "No" : typeof value === "object" ? JSON.stringify(value) : value}</dd>
      </div>)}
    </dl>
  </details>;
}

export function MaterialWorkbookPanel({
  mainLineId, revisionId, expectedVersion, canExport, canImport, canPreview = canImport, canApply = canImport,
  hasUnsavedChanges, onApplied
}: MaterialWorkbookPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const id = useId();
  const [showInstructions, setShowInstructions] = useState(false);
  const [pending, setPending] = useState<"download" | "preview" | "apply" | null>(null);
  const [fileName, setFileName] = useState("");
  const [issues, setIssues] = useState<readonly MaterialWorkbookIssue[]>([]);
  const [reviewed, setReviewed] = useState<ReviewedBatch | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const path = `/procurement/material-configuration/main-lines/${encodeURIComponent(mainLineId)}/workbook`;
  const stale = Boolean(reviewed && (reviewed.command.revisionId !== revisionId || reviewed.command.expectedVersion !== expectedVersion));

  useEffect(() => () => previewRequest.current?.abort(), []);
  if (!canExport && !canPreview && !canApply) return null;

  async function download(includeItems: boolean) {
    setError("");
    setStatus("");
    setPending("download");
    try {
      const source = await apiClient.get<MaterialWorkbookExport>(path, { showGlobalLoader: false });
      await downloadMaterialWorkbook(mainLineId, source, includeItems);
      setStatus(includeItems ? "Material workbook downloaded." : "Material template downloaded.");
    } catch (requestError) {
      setError(messageOf(requestError, "The workbook could not be downloaded."));
    } finally {
      setPending(null);
    }
  }

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setReviewed(null);
    setIssues([]);
    setError("");
    setStatus("");
    setFileName(file.name);
    setPending("preview");
    try {
      const parsed = await readMaterialWorkbook(file, controller.signal);
      if (controller.signal.aborted) return;
      setIssues(parsed.issues);
      if (parsed.issues.length || !parsed.workbook) return;
      const { mainLineId: workbookLine, command } = parsed.workbook;
      if (workbookLine !== mainLineId || command.revisionId !== revisionId || command.expectedVersion !== expectedVersion) {
        setError("This workbook is for another Main Line or an older revision. Download the current template or export.");
        return;
      }
      const preview = await apiClient.post<MaterialWorkbookPreview>(`${path}/preview`, command, {
        signal: controller.signal, showGlobalLoader: false
      });
      if (controller.signal.aborted) return;
      setIssues(preview.issues);
      setReviewed({ command, preview, idempotencyKey: crypto.randomUUID() });
    } catch (requestError) {
      if (!controller.signal.aborted) setError(messageOf(requestError, "Workbook preview failed."));
    } finally {
      if (!controller.signal.aborted) setPending(null);
    }
  }

  async function apply() {
    if (!reviewed || !reviewed.preview.previewToken || !canApply || stale || issues.length || hasUnsavedChanges) return;
    setPending("apply");
    setError("");
    setStatus("");
    const command: MaterialWorkbookApply = {
      ...reviewed.command,
      previewToken: reviewed.preview.previewToken,
      idempotencyKey: reviewed.idempotencyKey
    };
    try {
      const result = await apiClient.post<MaterialWorkbookApplyResult>(`${path}/apply`, command, { showGlobalLoader: false });
      setReviewed(null);
      setFileName("");
      setStatus(`${result.appliedCount} material ${result.appliedCount === 1 ? "row" : "rows"} applied.`);
      try {
        await onApplied();
      } catch {
        setError("The workbook was applied. Reload Material Configuration to see the saved rows.");
      }
    } catch (requestError) {
      setError(messageOf(requestError, "Workbook changes could not be applied."));
    } finally {
      setPending(null);
    }
  }

  return <div className="material-workbook">
    <div className="material-workbook__actions">
      {canExport && <>
        <Button type="button" variant="secondary" disabled={Boolean(pending)} onClick={() => void download(false)}>Download template</Button>
        <Button type="button" variant="secondary" disabled={Boolean(pending)} onClick={() => void download(true)}>Export saved items</Button>
      </>}
      {(canExport || canPreview) && <div className="material-workbook__upload">
        {canPreview && <>
          <Button type="button" variant="secondary" aria-describedby={`${id}-operations`}
            disabled={Boolean(pending)} onClick={() => fileInput.current?.click()}>
            Upload workbook
          </Button>
          <input ref={fileInput} hidden type="file" accept=".xlsx" aria-label="Choose material workbook"
            disabled={Boolean(pending)} onChange={event => void previewFile(event)} />
        </>}
        <IconButton type="button" variant="quiet" className="material-workbook__instructions-button"
          label="Workbook instructions" aria-expanded={showInstructions} aria-controls={`${id}-instructions`}
          icon={<span aria-hidden="true">ⓘ</span>}
          title="Workbook instructions" onClick={() => setShowInstructions(open => !open)} />
      </div>}
    </div>
    {(canExport || canPreview) && <section className="material-workbook__guide" id={`${id}-instructions`}
      aria-labelledby={`${id}-instructions-heading`} hidden={!showInstructions}>
      <h3 id={`${id}-instructions-heading`}>Workbook instructions</h3>
      <p>Keep the Main Line, revision and headings from the download. Use up to {MATERIAL_WORKBOOK_MAX_ROWS} rows.</p>
      <ul id={`${id}-operations`}>
        <li><code>add</code> creates a new material item. Leave its ID blank.</li>
        <li><code>update</code> edits a saved material item. Use its exported ID.</li>
        <li>Unchanged rows appear as <strong>No change</strong> in the preview and are skipped when you apply.</li>
      </ul>
      <ul>
        <li>Use existing IDs for brands and material types. Add them in Material Configuration before including them here.</li>
        <li>Blank update cells keep their saved value. Use <code>clearFields</code> for optional delivery checks, lead time, stock check or structured pack quantity.</li>
        <li>Use yes or no for verification and stock check fields. Lead time accepts <code>under_1_day</code>, <code>under_3_days</code>, <code>under_7_days</code> or <code>15_days</code>.</li>
        <li>Use JSON for <code>packQuantity</code> and <code>specification</code>. Copy the format from an exported item or use the examples below.</li>
      </ul>
      <p><code>{'{"quantity":"12","unit":"each"}'}</code><br /><code>{'{"definitionId":"definition-id","values":{"field-id":true}}'}</code></p>
    </section>}

    {fileName && <p>Selected workbook <strong>{fileName}</strong></p>}
    {pending && <p role="status">{{ download: "Preparing download…", preview: "Checking workbook…", apply: "Applying reviewed rows…" }[pending]}</p>}
    {status && <p role="status">{status}</p>}
    {error && <InlineMessage tone="error" role="alert">{error}</InlineMessage>}
    {stale && <InlineMessage tone="warning" role="status">This preview is from an older revision. Download the current template or export and preview again.</InlineMessage>}
    {issues.length > 0 && <div role="alert">
      <p>Resolve {issues.length} {issues.length === 1 ? "issue" : "issues"} and choose the workbook again.</p>
      <ul>
        {issues.map((issue, index) => <li key={index}>
          {issue.row === null ? "Workbook" : `Row ${issue.row}`}{issue.column && ` (${issue.column})`}. {issue.message}
        </li>)}
      </ul>
    </div>}

    {reviewed?.preview.rows && reviewed.preview.rows.length > 0 && <div className="material-workbook__table" tabIndex={0} role="region" aria-label="Material workbook preview">
      <table className="data-table">
        <caption>Workbook preview</caption>
        <thead><tr><th scope="col">Row</th><th scope="col">Operation</th><th scope="col">Description</th><th scope="col">Workbook fields</th></tr></thead>
        <tbody>{reviewed.preview.rows.map(row => {
          const values = reviewed.command.rows.find(commandRow => commandRow.row === row.row)?.values;
          return <tr key={row.row}>
            <td>{row.row}</td><td>{operationLabel[row.operation]}</td><td>{row.description ?? row.id ?? ""}</td>
            <td>{row.operation !== "ignore" && values && <PreviewFields values={values} />}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {reviewed?.preview.previewToken && canApply && <div>
      {hasUnsavedChanges && <p role="status">Save or discard the material editor changes before applying the workbook.</p>}
      <Button type="button" disabled={Boolean(pending || stale || issues.length || hasUnsavedChanges)} onClick={() => void apply()}>Apply workbook changes</Button>
    </div>}
  </div>;
}
