import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Select } from "../../components/ui/Field";
import { formatPaise } from "../finance/financeFormat";
import { refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";
import { procurementRequestKey } from "../procurement/procurementPresentation";
import { acknowledgeVendorPayment, getVendorPaymentChecks, getVendorPaymentEvidence, vendorPaymentCheckKeys,
  type VendorPaymentCheck, type VendorPaymentFilter } from "./vendorPaymentChecksApi";
import "./vendorPaymentChecks.css";

const paymentKey = (row: VendorPaymentCheck) => `${row.source}:${row.id}`;
const payerLabel = (row: VendorPaymentCheck) => row.payer === "client" ? "Client" : "Lisno";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Payment information could not be loaded. Please try again.";
const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const statuses = { pending: "Awaiting your acknowledgement", acknowledged: "Acknowledged", reversed: "Reversed", unavailable: "Unavailable" };
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "Date unavailable";
};
const methodLabel = (value: string) => value === "upi" ? "UPI" : value.replaceAll("_", " ").replace(/^./u, letter => letter.toUpperCase());

export function VendorPaymentChecks() {
  const { user, authorization, reviewSession } = useAuth();
  if (user?.role !== "vendor" || !hasFrontendPermission(authorization, "vendor.payments.read")) return null;
  return <PaymentChecks key={`${user.id}:${user.vendorId}:${reviewSession?.id}`} actorId={user.id} vendorId={user.vendorId}
    sessionId={reviewSession?.id} canAcknowledgeLisno={hasFrontendPermission(authorization, "vendor.payments.acknowledge")}
    canAcknowledgePmc={hasFrontendPermission(authorization, "pmc.payments.acknowledge")} />;
}

function PaymentChecks({ actorId, vendorId, sessionId, canAcknowledgeLisno, canAcknowledgePmc }: {
  actorId: string; vendorId?: string; sessionId?: string; canAcknowledgeLisno: boolean; canAcknowledgePmc: boolean;
}) {
  const id = useId();
  const client = useQueryClient();
  const [filter, setFilter] = useState<VendorPaymentFilter>("all");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<VendorPaymentCheck | null>(null);
  const [notice, setNotice] = useState("");
  const query = useQuery({ queryKey: [...vendorPaymentCheckKeys, actorId, vendorId, sessionId, filter, offset],
    queryFn: ({ signal }) => getVendorPaymentChecks(filter, offset, signal), retry: false, refetchOnWindowFocus: "always" });
  const page = query.data;
  const mismatch = Boolean(page?.items.some(row => vendorId && row.vendorId !== vendorId));
  const blocked = query.isFetching || query.isError || mismatch;
  const canAct = (row: VendorPaymentCheck) => row.canAcknowledge && row.status === "pending"
    && (row.source === "pmc" ? canAcknowledgePmc && Boolean(row.pmc) : canAcknowledgeLisno);
  const current = selected ? page?.items.find(row => paymentKey(row) === paymentKey(selected)) : undefined;
  const refresh = async () => { await query.refetch(); };
  if (denied(query.error) || mismatch) return <section className="vendor-payments" aria-labelledby={id}>
    <h2 id={id}>Payment checks</h2><p role="alert">Payment information is not available to your account. Refresh your access before continuing.</p>
  </section>;
  return <section className="vendor-payments" aria-labelledby={id} aria-busy={query.isFetching}>
    <header className="vendor-payments__head"><div><h2 id={id}>Payment checks</h2><p>Review payments from the Client or Lisno and confirm receipt.</p></div>
      <div className="vendor-payments__tools"><label htmlFor={`${id}-filter`}>Show</label>
        <Select id={`${id}-filter`} value={filter} disabled={Boolean(selected)} onChange={event => { setFilter(event.target.value as VendorPaymentFilter); setOffset(0); setNotice(""); }}>
          <option value="all">All payments</option><option value="pending">Awaiting acknowledgement</option><option value="acknowledged">Acknowledged</option>
        </Select><Button variant="secondary" size="compact" disabled={query.isFetching} onClick={() => void refresh()}>Refresh payments</Button>
      </div>
    </header>
    {notice ? <p role="status">{notice}</p> : null}
    {query.isPending ? <p role="status">Loading payment checks…</p> : null}
    {query.isError ? <p role="alert">{errorMessage(query.error)} Refresh payments before taking action.</p> : null}
    {page && !page.items.length ? <p>{filter === "pending" ? "No payments awaiting acknowledgement." : filter === "acknowledged" ? "No acknowledged payments." : "No payments recorded yet."}</p> : null}
    {page?.items.length ? <div className="vendor-payments__table-wrap" role="region" aria-label="Vendor payments" tabIndex={0}>
      <table><caption className="sr-only">Payments received for your work</caption><thead><tr><th scope="col">Project / order</th><th scope="col">Paid by</th><th scope="col">Payment</th><th scope="col">Amount</th><th scope="col">Status / action</th></tr></thead>
        <tbody>{page.items.map(row => <tr key={paymentKey(row)}>
          <th scope="row"><strong>{row.projectName}</strong><span>{row.orderNumber}</span><span>{row.milestones.map(item => item.name).join(", ")}</span></th>
          <td><strong>{payerLabel(row)}</strong><span>{row.source === "pmc" ? "PMC" : "Non-PMC"}</span></td>
          <td><span>{dateLabel(row.paidAt)} · {methodLabel(row.method)}</span><span>{row.reference}</span>
            {row.evidence.length ? <details className="vendor-payments__evidence"><summary>Transaction evidence ({row.evidence.length})</summary>
              {!blocked ? row.evidence.map(file => <PaymentEvidence key={file.id} payment={row} file={file} />) : <p>Refresh payment access to view evidence.</p>}
            </details> : <small>No transaction evidence available.</small>}</td>
          <td className="vendor-payments__amount">{formatPaise(row.amountPaise)}</td>
          <td><span>{statuses[row.status]}</span>{row.acknowledgedAt ? <small>Acknowledged {dateLabel(row.acknowledgedAt)}</small> : null}
            {row.blockers.map(blocker => <small key={blocker.code}>{blocker.message}</small>)}
            {canAct(row) ? <Button size="compact" disabled={blocked || Boolean(selected)} aria-label={`Check payment ${row.reference}`} onClick={() => { setNotice(""); setSelected(row); }}>Check payment</Button> : null}
          </td>
        </tr>)}</tbody></table>
    </div> : null}
    {page ? <nav className="vendor-payments__pagination" aria-label="Payment checks pages"><span>{page.total} payments</span>
      <Button variant="secondary" size="compact" disabled={offset === 0 || query.isFetching || Boolean(selected)} onClick={() => setOffset(Math.max(0, offset - page.limit))}>Previous payments</Button>
      <Button variant="secondary" size="compact" disabled={page.offset + page.items.length >= page.total || query.isFetching || Boolean(selected)} onClick={() => setOffset(offset + page.limit)}>Next payments</Button>
    </nav> : null}
    {selected ? <AcknowledgePayment key={paymentKey(selected)} selected={selected} current={current} blocked={blocked || !current || !canAct(current)}
      onClose={() => setSelected(null)} onRefresh={refresh} onSaved={async () => {
        setSelected(null); setNotice("Payment receipt acknowledged.");
        await Promise.all([client.invalidateQueries({ queryKey: vendorPaymentCheckKeys }), refreshPmcPayments(client)]);
      }} /> : null}
  </section>;
}

function AcknowledgePayment({ selected, current, blocked, onClose, onRefresh, onSaved }: {
  selected: VendorPaymentCheck; current?: VendorPaymentCheck; blocked: boolean; onClose: () => void; onRefresh: () => Promise<void>; onSaved: () => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [idempotencyKey] = useState(procurementRequestKey);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const stale = !current || JSON.stringify(current) !== JSON.stringify(selected);
  const mutation = useMutation({ mutationFn: () => {
    if (blocked || needsRefresh || stale || !current || !confirmed) throw new Error("Review the current payment and confirm receipt before continuing.");
    return acknowledgeVendorPayment(current, idempotencyKey);
  }, onSuccess: onSaved, onError: () => { setNeedsRefresh(true); setConfirmed(false); } });
  return <Dialog title="Acknowledge payment received" eyebrow="Payment check" description={`${selected.projectName} · ${selected.orderNumber}`} busy={mutation.isPending} onClose={onClose}>
    <div className="vendor-payments__confirmation"><p>Paid by <strong>{payerLabel(selected)}</strong> · <strong>{formatPaise(selected.amountPaise)}</strong></p>
      <p>{dateLabel(selected.paidAt)} · {methodLabel(selected.method)} · {selected.reference}</p>
      {selected.milestones.map(item => <p key={item.id}>{item.name}: {formatPaise(item.amountPaise)}</p>)}
      {!blocked && !stale ? selected.evidence.map(file => <PaymentEvidence key={file.id} payment={selected} file={file} />) : null}
      <label><input type="checkbox" checked={confirmed} disabled={blocked || needsRefresh || stale || mutation.isPending} onChange={event => setConfirmed(event.target.checked)} />I confirm that I received this payment from {payerLabel(selected)}.</label>
      {stale ? <p role="alert">This payment changed. Close this check and review the latest payment details.</p> : null}
      {mutation.isError ? <p role="alert">{errorMessage(mutation.error)}</p> : null}
      <div className="vendor-payments__actions"><Button variant="secondary" disabled={mutation.isPending} onClick={onClose}>Close</Button>
        {blocked || mutation.isError ? <Button variant="secondary" disabled={mutation.isPending} onClick={async () => { await onRefresh(); setNeedsRefresh(false); mutation.reset(); }}>Refresh payment</Button> : null}
        <Button disabled={blocked || needsRefresh || stale || !confirmed} busy={mutation.isPending} onClick={() => mutation.mutate()}>Acknowledge payment received</Button>
      </div>
    </div>
  </Dialog>;
}

function PaymentEvidence({ payment, file }: { payment: VendorPaymentCheck; file: VendorPaymentCheck["evidence"][number] }) {
  const [url, setUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const previewable = file.mimeType === "application/pdf" || ["image/jpeg", "image/png", "image/webp"].includes(file.mimeType);
  const getFile = () => getVendorPaymentEvidence(payment, file.id);
  return <div className="vendor-payments__file"><span>{file.fileName}</span><div className="vendor-payments__actions">
    {previewable ? <Button variant="secondary" size="compact" busy={busy} aria-label={`View ${file.fileName}`} onClick={async () => {
      setBusy(true); setError("");
      try { const result = await getFile(); if (mounted.current) setUrl(URL.createObjectURL(result.blob)); }
      catch (cause) { if (mounted.current) setError(errorMessage(cause)); }
      finally { if (mounted.current) setBusy(false); }
    }}>View receipt</Button> : null}
    <DownloadButton label={`Download ${file.fileName}`} loadingLabel="Downloading…" errorMessage="The receipt could not be downloaded." fallbackFilename={file.fileName} getFile={getFile} />
    </div>{error ? <p role="alert">{error}</p> : null}
    {url ? <Dialog title={file.fileName} eyebrow="Transaction receipt" onClose={() => setUrl(undefined)}>
      {file.mimeType === "application/pdf" ? <iframe className="vendor-payments__preview" title={`Receipt ${payment.reference}`} src={url} /> : <img className="vendor-payments__preview" alt={`Receipt ${payment.reference}`} src={url} />}
    </Dialog> : null}
  </div>;
}
