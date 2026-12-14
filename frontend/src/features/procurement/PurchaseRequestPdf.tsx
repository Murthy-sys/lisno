import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { getMilestonePurchaseOrderPdf, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
import { paymentError } from "./lifecycle/paymentValues";

type Props = { audience: "admin" | "finance"; request: ProcurementMilestonePaymentRequest; sourceDigest: string; preparationDigest: string | null; disabled?: boolean; onViewed: (digest: string | null) => void };
export function PurchaseRequestPdf(props: Props) {
  return <PdfViewer key={`${props.audience}:${props.request.projectId}:${props.request.id}:${props.request.revisionId}:${props.sourceDigest}:${props.preparationDigest ?? ""}`} {...props} />;
}
function PdfViewer({ audience, request, sourceDigest, preparationDigest, disabled, onViewed }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pdf, setPdf] = useState<{ url: string; filename: string } | null>(null);
  const active = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  useEffect(() => () => { active.current?.abort(); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);
  const close = () => { active.current?.abort(); active.current = null; setBusy(false); setOpen(false); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); objectUrl.current = null; setPdf(null); };
  const load = async () => {
    if (busy || disabled) return;
    const controller = new AbortController(); active.current = controller;
    setOpen(true); setBusy(true); setError("");
    try {
      const result = await getMilestonePurchaseOrderPdf(audience, request, sourceDigest, preparationDigest, controller.signal);
      if (controller.signal.aborted || active.current !== controller) return;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      const url = URL.createObjectURL(result.blob); objectUrl.current = url;
      setPdf({ url, filename: result.filename ?? `purchase-order-${request.orderNumber}.pdf` });
      onViewed(preparationDigest);
    } catch (caught) {
      if (!controller.signal.aborted) setError(paymentError(caught));
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  };
  return <>
    <Button variant="secondary" disabled={disabled || busy} onClick={() => void load()}>View purchase order</Button>
    {open ? <Dialog title="Purchase order PDF" eyebrow="Procurement" onClose={close}>
      {busy ? <p role="status">Loading purchase order…</p> : null}
      {error ? <div role="alert"><p>{error}</p><Button variant="secondary" disabled={disabled || busy} onClick={() => void load()}>Retry purchase order</Button></div> : null}
      {pdf ? <div className="request-pdf-viewer"><object data={pdf.url} type="application/pdf" aria-label={`Purchase order ${request.orderNumber}`}><p>Use Download purchase order to open this PDF.</p></object><a className="ui-button ui-button--secondary" href={pdf.url} download={pdf.filename}>Download purchase order</a></div> : null}
    </Dialog> : null}
  </>;
}
