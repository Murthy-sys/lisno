import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { Button } from "../../components/ui/Button";
import "./salesDraftPdfPreview.css";

// Embedded browsers may accept an application/pdf iframe without displaying it.
// Read the same authenticated blob as the download, without a second request.
export function SalesDraftPdfPreview({ blob }: { blob: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const [pdfjs, data] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), blob.arrayBuffer()]);
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      task = pdfjs.getDocument({ data, isEvalSupported: false });
      const document = await task.promise;
      if (active) setPdf(document);
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [blob, attempt]);

  if (failed) return <div role="alert">
    <p>Could not display the quotation. Try again or download the PDF.</p>
    <Button variant="secondary" onClick={() => {
      setPdf(undefined);
      setFailed(false);
      setAttempt(value => value + 1);
    }}>Retry preview</Button>
  </div>;
  if (!pdf) return <p role="status">Loading quotation…</p>;
  return <section className="sales-draft-pdf" aria-label="Quotation preview">
    <div className="sales-draft-pdf__controls">
      <Button variant="secondary" size="compact" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <span role="status">Page {page} of {pdf.numPages}</span>
      <Button variant="secondary" size="compact" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>Next</Button>
      <select className="ui-control" aria-label="Page zoom" value={zoom} onChange={event => setZoom(Number(event.target.value))}>
        <option value={100}>Fit width</option>
        <option value={150}>150%</option>
        <option value={200}>200%</option>
        <option value={250}>250%</option>
      </select>
    </div>
    <DraftPage key={page} pdf={pdf} page={page} zoom={zoom} onFailure={setFailed} />
  </section>;
}

function DraftPage({ pdf, page, zoom, onFailure }: {
  pdf: PDFDocumentProxy; page: number; zoom: number; onFailure: (failed: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");

  useEffect(() => {
    let active = true;
    let rendering: RenderTask | undefined;
    async function render() {
      const sheet = await pdf.getPage(page);
      const target = canvas.current;
      if (!active || !target) return;
      const canvasContext = target.getContext("2d");
      if (!canvasContext) throw new Error("Canvas unavailable");
      // Rasterize only the current page. CSS fits it to the panel as it resizes.
      const { width, height } = sheet.getViewport({ scale: 1 });
      const scale = Math.min(3, 3200 / Math.max(width, height), Math.sqrt(5_000_000 / (width * height)));
      const viewport = sheet.getViewport({ scale });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      rendering = sheet.render({ canvasContext, viewport });
      await rendering.promise;
      if (!active) return;
      setReady(true);
      const content = await sheet.getTextContent();
      if (active) setText(content.items.map(item => "str" in item ? item.str : "").join(" "));
    }
    void render().catch(() => { if (active) onFailure(true); });
    return () => { active = false; rendering?.cancel(); };
  }, [pdf, page, onFailure]);

  return <div className="sales-draft-pdf__page" role="region" aria-label={`Quotation page ${page}`} tabIndex={0}>
    {!ready && <p role="status">Rendering page {page}…</p>}
    <canvas ref={canvas} aria-hidden="true" hidden={!ready} style={{ width: `${zoom}%` }} />
    <p className="sr-only">{text}</p>
  </div>;
}
