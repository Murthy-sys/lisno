import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { formatPaise } from "../finance/financeFormat";
import { lifecycleApi, lifecycleKeys } from "../procurement/lifecycle/lifecycleApi";
import { PaymentCommandForm } from "../procurement/lifecycle/paymentForms";
import { paymentError } from "../procurement/lifecycle/paymentValues";
import { designSignoffAllowed } from "../workflow/DesignSignoffSection";
import { decideVendorPaymentRequest, getVendorPaymentRequests, refreshVendorPaymentRequests, vendorPaymentRecipient, vendorPaymentRequestKeys, vendorRequestStatus, type VendorPaymentRequest } from "./vendorPaymentRequestsApi";
import "./vendorPaymentRequests.css";

export function VendorPaymentRequestInbox({ projectId, actorId, audience, disabled = false }: { projectId: string; actorId: string; audience: "finance" | "procurement"; disabled?: boolean }) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<{ request: VendorPaymentRequest; action: "approve" | "reject" | "record" } | null>(null);
  const [notice, setNotice] = useState("");
  const query = useQuery({ queryKey: [...vendorPaymentRequestKeys, audience, actorId, projectId], queryFn: ({ signal }) => getVendorPaymentRequests(audience, projectId, signal), retry: false, refetchOnWindowFocus: "always", refetchInterval: 60000 });
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const mismatch = query.data?.items.some(row => row.projectId !== projectId);
  const blocked = disabled || query.isError || query.isFetching || Boolean(mismatch);
  const current = selected && query.data?.items.find(row => row.id === selected.request.id);
  const saved = async () => { setSelected(null); setNotice("Vendor payment request updated."); await refreshVendorPaymentRequests(client); };
  const choose = (request: VendorPaymentRequest, action: "approve" | "reject" | "record") => { setSelected({ request, action }); setNotice(""); };
  if (denied || mismatch) return <section className="vendor-payment-inbox"><h3>Vendor payment requests</h3><p role="alert">Vendor payment requests are not available to your account.</p></section>;
  return <section className="vendor-payment-inbox" aria-label="Vendor payment requests" aria-busy={query.isFetching}>
    <header className="vendor-award-payments__head"><h3>Vendor payment requests</h3><Button variant="secondary" size="compact" disabled={query.isFetching || Boolean(selected)} onClick={() => void query.refetch()}>Refresh requests</Button></header>
    {audience === "procurement" ? <p className="vendor-award-payments__hint">View only. PMC requests go to the Client; non-PMC requests go to Lisno Finance.</p> : null}
    {query.isPending ? <p role="status">Loading vendor requests…</p> : null}
    {query.isError ? <p role="alert">{paymentError(query.error)} Refresh requests before continuing.</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {!query.isError && query.data?.items.length === 0 ? <p>No vendor payment requests yet.</p> : null}
    {!query.isError ? <ul className="vendor-payment-inbox__list">{query.data?.items.map(row => <li key={row.id}>
      <div className="vendor-award-payments__head"><strong>{row.vendorName} · {row.mainLineName}</strong><strong>{formatPaise(row.amountPaise)}</strong></div>
      <div className="vendor-payment-inbox__metadata"><span>{row.orderNumber} · {row.milestoneName}</span><span>{vendorPaymentRecipient(row.recipient)}</span><span>{vendorRequestStatus[row.status]}</span><span>Due {row.dueDate}</span><span>Paid {formatPaise(row.paidPaise)}</span><span>Remaining {formatPaise(row.remainingPaise)}</span>{audience === "finance" && row.recipient === "finance" && row.approvalStatus === "approved" ? <span>Available to record {formatPaise(row.availableToRecordPaise)}</span> : null}</div>
      {row.pendingReceiptPaise > 0 ? <p className="vendor-award-payments__hint">Awaiting receipt acknowledgement: {formatPaise(row.pendingReceiptPaise)}</p> : null}
      {row.blockers.map((blocker, index) => <p className="vendor-award-payments__hint" key={`${blocker.code}:${index}`}>{blocker.message}</p>)}
      {audience === "finance" && row.recipient === "finance" ? <div className="payment-actions">{row.canApprove ? <Button size="compact" disabled={blocked || Boolean(selected)} onClick={() => choose(row, "approve")}>Approve request</Button> : null}{row.canReject ? <Button size="compact" variant="secondary" disabled={blocked || Boolean(selected)} onClick={() => choose(row, "reject")}>Reject request</Button> : null}{row.canRecord && row.availableToRecordPaise > 0 ? <Button size="compact" disabled={blocked || Boolean(selected)} onClick={() => choose(row, "record")}>Record requested payment</Button> : null}</div> : null}
    </li>)}</ul> : null}
    {selected?.action === "record" ? <RequestPaymentRecord projectId={projectId} actorId={actorId} request={selected.request} current={current ?? null} blocked={blocked} onClose={() => setSelected(null)} onSaved={saved} /> : selected ? <RequestDecision request={selected.request} current={current ?? null} action={selected.action} blocked={blocked} onClose={() => setSelected(null)} onSaved={saved} /> : null}
  </section>;
}

function RequestDecision({ request, current, action, blocked, onClose, onSaved }: { request: VendorPaymentRequest; current: VendorPaymentRequest | null; action: "approve" | "reject"; blocked: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const keys = useRef(new Map<string, string>());
  const stale = !current || current.version !== request.version || current.sourceDigest !== request.sourceDigest || !(action === "approve" ? current.canApprove : current.canReject);
  const mutation = useMutation({ mutationFn: () => {
    if (blocked || stale) throw new Error("This request changed. Close the form and refresh requests.");
    const input = { expectedVersion: request.version, decision: action, ...(reason.trim() ? { reason: reason.trim() } : {}) };
    const fingerprint = JSON.stringify(input); let idempotencyKey = keys.current.get(fingerprint);
    if (!idempotencyKey) { idempotencyKey = crypto.randomUUID(); keys.current.set(fingerprint, idempotencyKey); }
    return decideVendorPaymentRequest(request.projectId, request.id, { ...input, idempotencyKey });
  }, onSuccess: onSaved });
  return <Dialog title={action === "approve" ? "Approve payment request" : "Reject payment request"} eyebrow="Lisno Finance" description={`${request.vendorName} · ${request.mainLineName}`} busy={mutation.isPending} onClose={onClose} className="vendor-payment-request-dialog">
    <form onSubmit={event => { event.preventDefault(); mutation.mutate(); }}><p>{request.milestoneName} · <strong>{formatPaise(request.amountPaise)}</strong></p><p>Approval does not record a payment. Existing payment controls still apply.</p><label>Reason{action === "reject" ? " (required)" : " (optional)"}<textarea required={action === "reject"} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} disabled={blocked || stale || mutation.isPending} /></label>{stale ? <p role="alert">This request changed. Close the form and refresh requests.</p> : null}{mutation.error ? <p role="alert">{paymentError(mutation.error)}</p> : null}<Button type="submit" disabled={blocked || stale || (action === "reject" && !reason.trim())} busy={mutation.isPending}>{action === "approve" ? "Confirm approval" : "Confirm rejection"}</Button></form>
  </Dialog>;
}

function RequestPaymentRecord({ projectId, actorId, request, current, blocked, onClose, onSaved }: { projectId: string; actorId: string; request: VendorPaymentRequest; current: VendorPaymentRequest | null; blocked: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const query = useQuery({ queryKey: lifecycleKeys.view(actorId, projectId, "finance", "payment-order", { orderId: request.orderId }), queryFn: () => lifecycleApi(projectId, "finance").payments({ orderId: request.orderId, limit: 1 }), retry: false });
  const order = query.data?.items[0];
  const stale = !current || !current.canRecord || current.version !== request.version || current.remainingPaise !== request.remainingPaise || current.availableToRecordPaise !== request.availableToRecordPaise || current.sourceDigest !== request.sourceDigest;
  return <section aria-label="Record requested vendor payment">{stale ? <p role="alert">This request changed. Close the form and refresh requests.</p> : null}{query.isError ? <p role="alert">{paymentError(query.error)}</p> : null}{query.isPending ? <p role="status">Loading payment controls…</p> : null}{order ? <PaymentCommandForm projectId={projectId} actorId={actorId} audience="finance" order={order} selection={{ action: "record", vendorPaymentRequest: request }} disabled={blocked || stale || query.isError || query.isFetching || order.id !== request.orderId || !designSignoffAllowed(query.data?.designSignoff, projectId)} onClose={onClose} onSaved={() => void onSaved()} /> : <Button variant="secondary" onClick={onClose}>Close form</Button>}</section>;
}
