import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type {
  MaterialCatalogueCommand,
  MaterialCatalogueExport,
  MaterialWorkbookApplyResult,
  MaterialWorkbookCommand,
  MaterialWorkbookExport,
  MaterialWorkbookIssue,
  MaterialWorkbookPreview,
  MaterialWorkbookTemplateType
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { MATERIAL_WORKBOOK_MAX_ROWS } from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { downloadMaterialCatalogue, downloadMaterialWorkbook, readMaterialCatalogue, readMaterialWorkbook } from "./materialWorkbook";
import { MaterialWorkbookTypeFilter, resolveMaterialWorkbookTemplateTypes, type MaterialWorkbookTypeSelection } from "./MaterialWorkbookTypeFilter";
import { downloadMaterialWorkbookErrorReport, downloadMaterialWorkbookReference, downloadMaterialWorkbookReferencePdf } from "./materialWorkbookReference";
import "./materialWorkbook.css";

type MaterialWorkbookPanelProps = ({
  mainLineId: string;
  revisionId: string;
  expectedVersion: number;
} | {
  mainLineId?: undefined;
  revisionId?: undefined;
  expectedVersion?: undefined;
}) & {
  compactPresentation?: boolean;
  cataloguePresentation?: boolean;
  canExport: boolean;
  canImport: boolean;
  canPreview?: boolean;
  canApply?: boolean;
  hasUnsavedChanges?: boolean;
  onApplied: () => void | Promise<void>;
}

interface ReviewedBatch {
  readonly command: MaterialWorkbookCommand | MaterialCatalogueCommand;
  readonly preview: MaterialWorkbookPreview;
  readonly idempotencyKey: string;
}

const messageOf = (error: unknown, message: string) => error instanceof Error ? error.message : message;
export function MaterialWorkbookPanel({
  mainLineId, revisionId, expectedVersion, canExport, canImport, canPreview = canImport, canApply = canImport,
  hasUnsavedChanges, onApplied, compactPresentation = false, cataloguePresentation = false
}: MaterialWorkbookPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const id = useId();
  const [showInstructions, setShowInstructions] = useState(false);
  const [showTypeFilter, setShowTypeFilter] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<readonly MaterialWorkbookTypeSelection[]>([]);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<"download" | "preview" | "apply" | null>(null);
  const [fileName, setFileName] = useState("");
  const [issues, setIssues] = useState<readonly MaterialWorkbookIssue[]>([]);
  const [reviewed, setReviewed] = useState<ReviewedBatch | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const catalogue = !mainLineId;
  const referenceToolbar = catalogue && cataloguePresentation;
  const filterSummary = selectedTypes.length === 1 ? selectedTypes[0].type.name
    : selectedTypes.length ? `${selectedTypes.length} Types` : "All Types";
  const path = catalogue ? "/procurement/material-configuration/workbook"
    : `/procurement/material-configuration/main-lines/${encodeURIComponent(mainLineId)}/workbook`;
  const stale = Boolean(reviewed && "revisionId" in reviewed.command && (reviewed.command.revisionId !== revisionId || reviewed.command.expectedVersion !== expectedVersion));

  useEffect(() => () => previewRequest.current?.abort(), []);
  if (!canExport && !canPreview && !canApply) return null;

  async function download(includeItems: boolean, templateTypes?: readonly MaterialWorkbookTemplateType[]) {
    setError("");
    setStatus("");
    setPending("download");
    try {
      const resolvedTypes = templateTypes ?? (referenceToolbar && !includeItems && selectedTypes.length
        ? await resolveMaterialWorkbookTemplateTypes(selectedTypes) : undefined);
      if (catalogue) {
        const catalogueSource = await apiClient.get<MaterialCatalogueExport>(path, { showGlobalLoader: false });
        const source = includeItems ? catalogueSource : { ...catalogueSource, lines: [], ...(resolvedTypes && { templateTypes: resolvedTypes }) };
        await downloadMaterialCatalogue(source, includeItems);
      } else {
        const source = await apiClient.get<MaterialWorkbookExport>(path, { showGlobalLoader: false });
        await downloadMaterialWorkbook(mainLineId, templateTypes ? { ...source, templateTypes } : source, includeItems);
      }
      setStatus(includeItems ? "Material workbook downloaded." : "Material template downloaded.");
    } catch (requestError) {
      setError(messageOf(requestError, "The workbook could not be downloaded."));
    } finally {
      setPending(null);
    }
  }

  async function downloadPdf() {
    setError("");
    setStatus("");
    setPending("download");
    try {
      await downloadMaterialWorkbookReferencePdf();
      setStatus("PDF operator reference downloaded.");
    } catch (failure) {
      setError(messageOf(failure, "The PDF operator reference could not be downloaded."));
    } finally {
      setPending(null);
    }
  }

  const badRows = new Set(issues.map((issue, index) => [
    issue.sheet ?? "Material Configuration", issue.row ?? index, issue.row === null
  ].join("/"))).size;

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
      const parsed = await (catalogue ? readMaterialCatalogue(file, controller.signal)
        : readMaterialWorkbook(file, controller.signal));
      if (controller.signal.aborted) return;
      setIssues(parsed.issues);
      if (parsed.issues.length || !parsed.workbook) return;
      const workbook = parsed.workbook;
      let command: MaterialWorkbookCommand | MaterialCatalogueCommand;
      if ("mainLineId" in workbook) {
        command = workbook.command;
        if (workbook.mainLineId !== mainLineId || command.revisionId !== revisionId || command.expectedVersion !== expectedVersion) {
          setError("This workbook is for another Main Line or an older revision. Download the current template or export.");
          return;
        }
      } else {
        command = workbook;
      }
      const preview = await apiClient.post<MaterialWorkbookPreview>(`${path}/preview`, command, {
        signal: controller.signal, showGlobalLoader: false
      });
      if (controller.signal.aborted) return;
      setIssues(preview.issues);
      setReviewed({ command, preview, idempotencyKey: crypto.randomUUID() });
    } catch (requestError) {
      if (!controller.signal.aborted) setError(messageOf(requestError, "Workbook validation failed."));
    } finally {
      if (!controller.signal.aborted) setPending(null);
    }
  }

  async function apply() {
    if (!reviewed || !reviewed.preview.previewToken || !canApply || stale || issues.length || hasUnsavedChanges) return;
    setPending("apply");
    setError("");
    setStatus("");
    const command = {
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

  return <div className={`material-workbook${referenceToolbar ? " material-workbook--catalogue" : ""}`}>
    <div className="material-workbook__actions">
      {canExport && <>
        <Button type="button" variant="secondary" disabled={Boolean(pending)} leadingIcon={compactPresentation || referenceToolbar ? <WorkbookActionIcon /> : undefined} onClick={() => void download(false)}>Download template</Button>
        <Button type="button" variant="secondary" disabled={Boolean(pending)} leadingIcon={compactPresentation || referenceToolbar ? <WorkbookActionIcon exportItems /> : undefined} onClick={() => void download(true)}>Export saved items</Button>
      </>}
      {(canExport || canPreview) && <div className="material-workbook__upload">
        {canPreview && <>
          <Button type="button" variant="secondary" className={referenceToolbar ? "material-workbook__upload-button" : undefined} aria-describedby={`${id}-operations`}
            leadingIcon={compactPresentation || referenceToolbar ? <WorkbookActionIcon upload /> : undefined}
            disabled={Boolean(pending)} onClick={() => fileInput.current?.click()}>
            Upload workbook
          </Button>
          <input ref={fileInput} hidden type="file" accept=".xlsx" aria-label="Choose material workbook"
            disabled={Boolean(pending)} onChange={event => void previewFile(event)} />
        </>}
        <IconButton type="button" variant="quiet" className="material-workbook__instructions-button"
          label="Workbook instructions" aria-expanded={showInstructions} aria-controls={`${id}-instructions`}
          icon={referenceToolbar ? <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9" /><path d="M12 10v7M12 6.5v1" /></svg> : <span aria-hidden="true">ⓘ</span>}
          title="Workbook instructions" onClick={() => setShowInstructions(open => !open)} />
      </div>}
      {canExport && (referenceToolbar ? <div className="material-workbook__type-control">
        <span id={`${id}-type-label`}>Filter template by type</span>
        <Button ref={filterTrigger} type="button" variant="secondary" className="material-workbook__type-trigger"
          disabled={Boolean(pending)} aria-expanded={showTypeFilter} aria-controls={`${id}-template-filter`}
          aria-label={`Filter template by type: ${filterSummary}`} title={filterSummary}
          trailingIcon={<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>}
          onClick={() => setShowTypeFilter(open => !open)}>{filterSummary}</Button>
      </div> : <Button type="button" variant="quiet" disabled={Boolean(pending)} aria-expanded={showTypeFilter}
          aria-controls={`${id}-template-filter`} onClick={() => setShowTypeFilter(open => !open)}>Filter template by type</Button>)}
    </div>
    {canExport && showTypeFilter && <section id={`${id}-template-filter`} className={referenceToolbar ? "material-workbook__filter-panel" : undefined}
      aria-label="Filter material workbook template" onKeyDown={event => {
        if (referenceToolbar && event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          setShowTypeFilter(false);
          filterTrigger.current?.focus();
        }
      }}>
      <MaterialWorkbookTypeFilter downloading={Boolean(pending)} onDownload={types => download(false, types)}
        {...(referenceToolbar ? { selection: selectedTypes, onSelectionChange: setSelectedTypes } : {})} />
      {referenceToolbar && <Button type="button" variant="quiet" onClick={() => {
        setShowTypeFilter(false);
        filterTrigger.current?.focus();
      }}>Done choosing types</Button>}
    </section>}
    {(canExport || canPreview) && <section className="material-workbook__guide" id={`${id}-instructions`}
      aria-labelledby={`${id}-instructions-heading`} hidden={!showInstructions}>
      <h3 id={`${id}-instructions-heading`}>Workbook instructions</h3>
      {catalogue ? <>
        <p>Choose Main Basket, then Sub Basket, then Main Line from the linked Excel lists. Reselect children after changing a parent. Existing direct Main Lines retain a blank Sub Basket.</p>
        <p>Keep the headings. Import up to {MATERIAL_WORKBOOK_MAX_ROWS} rows at a time. For larger exports, copy the rows you want to import into separate workbooks.</p>
      </> : <p>This workbook applies to the Main Line you opened. Keep its headings and use up to {MATERIAL_WORKBOOK_MAX_ROWS} rows.</p>}
      <ul id={`${id}-operations`}>
        <li>Fill in a blank row to add a material item.</li>
        <li>To update a saved item, export it and edit the original row.</li>
        <li>Unchanged rows are skipped when you apply.</li>
      </ul>
      <ul>
        <li>Use existing names or enter new Material Name, Material Category, Material Type, Brand and unit names. The same Material Type name can be used in different categories. New entries are created when you apply.</li>
        <li>Blank update cells keep their saved value, including saved product details and legacy lead time.</li>
        <li>Use Yes or No for verification and stock checks. Each verification set to Yes needs its own comma-separated list of responsible roles. For example, Procurement, Project Manager.</li>
        <li>Enter Lead Time Days as a whole number. Material Unit measures the contents and Pack Unit identifies the container.</li>
        <li>For additions, leave id and Material Row ID blank; identifiers are generated automatically. Keep exported saved IDs unchanged on updates. If using separate Material Specifications rows, retain their matching workbook-local references.</li>
        <li>Enter Pack Quantity as a positive decimal number, such as 12.5. Select Material Unit for new or changed quantities.</li>
      </ul>
      <div className="material-workbook__actions">
        <Button type="button" variant="secondary" onClick={downloadMaterialWorkbookReference}>Download printable guide</Button>
        {canExport && <Button type="button" variant="secondary" disabled={Boolean(pending)} onClick={() => void downloadPdf()}>Download PDF operator reference</Button>}
      </div>
    </section>}

    {fileName && <p>Selected workbook <strong>{fileName}</strong></p>}
    {pending && <p role="status">{{ download: "Preparing download…", preview: "Checking workbook…", apply: "Applying workbook…" }[pending]}</p>}
    {status && <p role="status">{status}</p>}
    {error && <InlineMessage tone="error" role="alert">{error}</InlineMessage>}
    {stale && <InlineMessage tone="warning" role="status">This workbook is from an older revision. Download the current template or export and upload again.</InlineMessage>}
    {issues.length > 0 && <div role="alert">
      <p>Resolve {issues.length} {issues.length === 1 ? "issue" : "issues"} across {badRows} {badRows === 1 ? "row or worksheet" : "rows or worksheets"} and choose the workbook again.</p>
      <Button type="button" variant="secondary" onClick={() => downloadMaterialWorkbookErrorReport(issues)}>Download error report</Button>
      <ul>
        {issues.map((issue, index) => <li key={index}>
          {issue.sheet ? issue.sheet + " " : ""}{issue.row === null ? (issue.sheet ? "worksheet" : "Workbook") : "Row " + issue.row}{issue.column && " (" + issue.column + ")"}. {issue.message}
        </li>)}
      </ul>
    </div>}

    {reviewed?.preview.previewToken && canApply && <div>
      {hasUnsavedChanges && <p role="status">Save or discard the material editor changes before applying the workbook.</p>}
      <Button type="button" disabled={Boolean(pending || stale || issues.length || hasUnsavedChanges)} onClick={() => void apply()}>Apply</Button>
    </div>}
  </div>;
}

function WorkbookActionIcon({ upload = false, exportItems = false }: { upload?: boolean; exportItems?: boolean }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
    {exportItems ? <path d="M8 8H4v13h14v-4M8 3h12v12H8zM14 12V6m-3 3 3-3 3 3" />
      : <><path d="M4 14v6h16v-6M12 3v13" /><path d={upload ? "m7 8 5-5 5 5" : "m7 11 5 5 5-5"} /></>}
  </svg>;
}
