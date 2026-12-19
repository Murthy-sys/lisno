import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ApiError, apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";

export function downloadQuotationDraftPdf(projectId: string, estimateId: string, version: number, signal: AbortSignal) {
  const query = new URLSearchParams({ estimateId, expectedVersion: String(version) });
  return apiClient.getBlob(`/projects/${encodeURIComponent(projectId)}/quotation/draft/pdf?${query}`, { signal, showGlobalLoader: false });
}

interface QuotationPdfActionProps {
  documentKey: string;
  label?: string;
  primary?: boolean;
  title: string;
  note?: string;
  documentLabel?: string;
  previewActions?: ReactNode;
  Preview?: ComponentType<{ blob: Blob }>;
  previewRequestKey?: string;
  onClosePreview?: () => void;
  fallbackFilename?: string;
  getFile: (signal: AbortSignal) => Promise<{ blob: Blob; filename?: string }>;
}

export function QuotationPdfAction(props: QuotationPdfActionProps) {
  return <DocumentPdfAction
    documentLabel="Quotation PDF" fallbackFilename="quotation.pdf" label="View quotation PDF" {...props}
  />;
}

export function DocumentPdfAction(props: QuotationPdfActionProps) {
  return <DocumentPdfButton key={props.documentKey} {...props} />;
}

function DocumentPdfButton({ title, note, getFile, primary, label = "View PDF", documentLabel = "PDF", fallbackFilename = "document.pdf", Preview, previewActions, onClosePreview, previewRequestKey }: QuotationPdfActionProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const lastOpenedRequest = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!previewRequestKey || lastOpenedRequest.current === previewRequestKey) return;
    lastOpenedRequest.current = previewRequestKey;
    setOpen(true);
  }, [previewRequestKey]);
  return <>
    <Button ref={trigger} variant={primary ? "primary" : "secondary"} aria-haspopup="dialog" onClick={() => setOpen(true)}>{label}</Button>
    {open && <ContextPanel title={title} eyebrow={documentLabel} description={note} width="wide" returnFocusRef={trigger} onClose={() => { setOpen(false); onClosePreview?.(); }}>
      <DocumentPdfContent title={title} documentLabel={documentLabel} fallbackFilename={fallbackFilename} getFile={getFile} Preview={Preview} previewActions={previewActions} />
    </ContextPanel>}
  </>;
}

function DocumentPdfContent({ title, getFile, documentLabel, fallbackFilename, Preview, previewActions }: Pick<QuotationPdfActionProps, "title" | "getFile" | "Preview" | "previewActions"> & { documentLabel: string; fallbackFilename: string }) {
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<{ blob: Blob; url: string; filename: string }>();
  const [error, setError] = useState("");
  // A caller may re-render while editing. The enclosing key identifies the document to fetch.
  const loader = useRef(getFile);
  useEffect(() => { loader.current = getFile; }, [getFile]);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function load() {
      try {
        const { blob, filename } = await loader.current(controller.signal);
        if (controller.signal.aborted) return;
        if (blob.type !== "application/pdf" || !blob.size) throw new Error("Invalid PDF");
        objectUrl = URL.createObjectURL(blob);
        setFile({ blob, url: objectUrl, filename: filename?.replace(/[/\\]/g, "-") || fallbackFilename });
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof ApiError ? failure.message : `The ${documentLabel.toLowerCase()} could not be opened. Please try again.`);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, documentLabel, fallbackFilename]);
  if (error) return <><p role="alert">{error}</p><Button variant="secondary" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</Button></>;
  if (!file) return <p role="status">Opening {documentLabel}…</p>;
  return <>
    <p><a className="button button--secondary" href={file.url} download={file.filename}>Download PDF</a></p>
    {previewActions}
    {Preview ? <Preview blob={file.blob} /> : <iframe className="file-preview__modal-document" style={{ height: "65dvh", maxHeight: "none" }} src={file.url} title={title} />}
  </>;
}
