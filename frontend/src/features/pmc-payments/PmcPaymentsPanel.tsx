import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { hasFrontendPermission } from "../../auth/authorization";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Field, FileInput, Input, Select, Textarea } from "../../components/ui/Field";
import { formatPaise } from "../finance/financeFormat";
import { paymentPaise, paymentRupees } from "../procurement/lifecycle/paymentValues";
import { useUnsavedKnowledgeGuard } from "../ai-estimator-knowledge/useUnsavedKnowledgeGuard";
import { acknowledgePmcPaymentReceipt, createPmcPaymentRequest, decidePmcPaymentRequest, getPmcPayments, getPmcReceiptFile, pmcPaymentKeys, refreshPmcPayments, submitPmcPaymentReceipt, submitPmcOrderReceipt, type PmcAudience } from "./pmcPaymentApi";
import type { PmcDirectPaymentOpportunity, PmcPaymentBlocker, PmcPaymentOpportunity, PmcPaymentReceipt, PmcPaymentRequest } from "./pmcPaymentTypes";
import "../procurement/lifecycle/payment.css";
import "./pmcPayments.css";

const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const message = (error: unknown) => error instanceof Error ? error.message : "The payment could not be saved. Please try again.";
const labels: Record<PmcPaymentRequest["status"], string> = { requested: "Awaiting client payment", rejected: "Rejected by client", awaiting_acknowledgement: "Awaiting vendor acknowledgement", partially_paid: "Partially paid", acknowledged: "Acknowledged by vendor" };
const opportunityKey = (value: PmcPaymentOpportunity) => `${value.orderId}:${value.milestoneId}`;
type Selection = { kind: "direct_receipt"; opportunity: PmcDirectPaymentOpportunity } | { kind: "decision"; request: PmcPaymentRequest; decision: "approve" | "reject" } | { kind: "request"; opportunity: PmcPaymentOpportunity } | { kind: "receipt"; request: PmcPaymentRequest } | { kind: "acknowledge"; request: PmcPaymentRequest; receipt: PmcPaymentReceipt };

export function MyPmcPayments({ audience, projectId }: { audience: PmcAudience; projectId?: string }) {
  const { user, reviewSession, authorization } = useAuth();
  if (!user || !hasFrontendPermission(authorization, "pmc.payments.read")) return null;
  if (audience !== "procurement" && user.role !== audience) return null;
  const action = audience === "client" ? "pmc.payments.submit" : audience === "vendor" ? "pmc.payments.acknowledge" : "pmc.payments.request";
  return <PmcPaymentsPanel key={`${user.id}:${reviewSession?.id}:${projectId ?? "all"}`} audience={audience} projectId={projectId} actorId={user.id} disabled={!hasFrontendPermission(authorization, action)} approvalDisabled={!hasFrontendPermission(authorization, "pmc.payments.approve")} />;
}

export function PmcPaymentsPanel({ audience, projectId, actorId, disabled = false, approvalDisabled = disabled }: { audience: PmcAudience; projectId?: string; actorId: string; disabled?: boolean; approvalDisabled?: boolean }) {
  return <PaymentWorkspace key={`${actorId}:${audience}:${projectId ?? "all"}`} audience={audience} projectId={projectId} actorId={actorId} disabled={disabled} approvalDisabled={approvalDisabled} />;
}
function PaymentWorkspace({ audience, projectId, actorId, disabled, approvalDisabled }: { audience: PmcAudience; projectId?: string; actorId: string; disabled: boolean; approvalDisabled: boolean }) {
  const id = useId();
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState("");
  const client = useQueryClient();
  const queryKey = [...pmcPaymentKeys, actorId, audience, projectId, offset];
  const query = useQuery({ queryKey, queryFn: async ({ signal }) => {
    try { return await getPmcPayments(audience, projectId, offset, signal); }
    catch (error) { if (!signal.aborted && denied(error)) client.setQueryData(queryKey, null); throw error; }
  }, enabled: Boolean(actorId && (projectId || audience === "vendor")), retry: false, refetchInterval: 60000 });
  if (denied(query.error)) return <section className="pmc-payments payment-workspace" aria-labelledby={id}><h3 id={id}>Client-to-vendor payments</h3><p role="alert">Payment information is no longer available to your account.</p></section>;
  const page = query.data;
  const blocked = disabled || query.isError || query.isFetching;
  const decisionBlocked = approvalDisabled || query.isError || query.isFetching;
  const currentRequest = selection && selection.kind !== "request" && selection.kind !== "direct_receipt" ? page?.items.find(row => row.id === selection.request.id) : undefined;
  const currentOpportunity = selection?.kind === "request" ? page?.opportunities.find(row => opportunityKey(row) === opportunityKey(selection.opportunity)) : undefined;
  return <section id="pmc-payments" className="pmc-payments payment-workspace" aria-labelledby={id}>
    <header className="payment-section-head"><div><h3 id={id}>Client-to-vendor payments</h3><p>PMC work is paid directly to the awarded vendor. The vendor acknowledges each receipt.</p></div><Button variant="secondary" size="compact" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh client-to-vendor payments</Button></header>
    {notice ? <p role="status">{notice}</p> : null}
    {query.isPending ? <p role="status">Loading client-to-vendor payments…</p> : null}
    {query.isError ? <p role="alert">{message(query.error)} Refresh before taking payment actions.</p> : null}
    {audience === "procurement" && page?.opportunities.length ? <div className="payment-schedule" role="region" aria-label="PMC payment milestone schedule" tabIndex={0}><table><caption>Advance and remaining payments</caption><thead><tr><th scope="col">Vendor / order</th><th scope="col">Milestone</th><th scope="col">Vendor amount</th><th scope="col">Available to request</th><th scope="col">Action</th></tr></thead><tbody>{page.opportunities.map(row => <tr key={opportunityKey(row)}><th scope="row">{row.vendorName}<small>{row.orderNumber}</small></th><td>{row.milestoneName}<small>{row.itemNames.join(", ")}</small></td><td>{formatPaise(row.amountPaise)}</td><td>{formatPaise(row.availableToRequestPaise)}</td><td><Button variant="secondary" size="compact" disabled={blocked || !row.canRequest || Boolean(selection)} aria-label={`Request ${row.milestoneName} payment from client for ${row.orderNumber}`} onClick={() => { setNotice(""); setSelection({ kind: "request", opportunity: row }); }}>Send payment request</Button><Blockers blockers={row.blockers} /></td></tr>)}</tbody></table></div> : null}
    {page && !page.items.length ? <p>No client-to-vendor payment requests.</p> : null}
    <div className="pmc-payments__requests">{page?.items.map(request => <details className="pmc-payments__request" key={request.id} open>
      <summary><strong>{request.milestoneName} · {request.vendorName}</strong><span>{request.approvalStatus === "pending" && request.status === "requested" ? "Awaiting client approval" : labels[request.status]}</span></summary>
      <div className="pmc-payments__request-body"><p>{request.projectName} · {request.orderNumber}</p><p>{request.itemNames.join(", ")}</p><p>Payer: Project client · Recipient: {request.vendorName} · Due {request.dueDate}</p>
        <dl className="payment-totals"><div><dt>Requested</dt><dd>{formatPaise(request.amountPaise)}</dd></div><div><dt>Awaiting acknowledgement</dt><dd>{formatPaise(request.pendingPaise)}</dd></div><div><dt>Confirmed paid</dt><dd>{formatPaise(request.paidPaise)}</dd></div><div><dt>Remaining</dt><dd>{formatPaise(request.remainingPaise)}</dd></div></dl>
        <p>Client approval: {request.approvalStatus === "approved" ? "Approved" : request.approvalStatus === "rejected" ? "Rejected" : "Pending"}{request.clientDecision ? ` · ${new Date(request.clientDecision.decidedAt).toLocaleString("en-IN")}` : ""}</p>
        {request.clientDecision?.reason ? <p>Client note: {request.clientDecision.reason}</p> : null}
        <Blockers blockers={request.blockers} />
        {audience === "client" && (request.canApprove || request.canReject) ? <div className="payment-actions">
          {request.canApprove ? <Button size="compact" disabled={decisionBlocked || Boolean(selection)} aria-label={`Approve ${request.milestoneName} payment, ${request.orderNumber}`} onClick={() => { setNotice(""); setSelection({ kind: "decision", request, decision: "approve" }); }}>Approve payment request</Button> : null}
          {request.canReject ? <Button variant="secondary" size="compact" disabled={decisionBlocked || Boolean(selection)} aria-label={`Reject ${request.milestoneName} payment, ${request.orderNumber}`} onClick={() => { setNotice(""); setSelection({ kind: "decision", request, decision: "reject" }); }}>Reject payment request</Button> : null}
        </div> : null}
        {audience === "client" && request.canSubmit ? <><p>Available for another receipt: {formatPaise(request.availableToSubmitPaise)}</p><Button size="compact" disabled={blocked || Boolean(selection)} aria-label={`Submit receipt for ${request.milestoneName}, ${request.orderNumber}`} onClick={() => { setNotice(""); setSelection({ kind: "receipt", request }); }}>Submit payment receipt</Button></> : null}
        {request.receipts.length ? <ul className="pmc-payments__receipts" aria-label={`Receipts for ${request.milestoneName}, ${request.orderNumber}`}>{request.receipts.map(receipt => <li key={receipt.id}>
          <div><strong>{formatPaise(receipt.amountPaise)}</strong><span>{receipt.paidOn} · {receipt.method === "upi" ? "UPI" : "Online"} · {receipt.reference}</span><span>{receipt.acknowledgedAt ? `Acknowledged ${new Date(receipt.acknowledgedAt).toLocaleString("en-IN")}` : "Awaiting vendor acknowledgement"}</span></div>
          <div className="payment-actions"><ReceiptFile projectId={request.projectId} receipt={receipt} disabled={query.isError || query.isFetching} />
            {audience === "vendor" && receipt.canAcknowledge ? <Button size="compact" disabled={blocked || Boolean(selection)} aria-label={`Acknowledge payment ${receipt.reference}`} onClick={() => { setNotice(""); setSelection({ kind: "acknowledge", request, receipt }); }}>Acknowledge payment received</Button> : null}</div>
        </li>)}</ul> : <p>No transaction receipts submitted yet.</p>}
      </div>
    </details>)}</div>
    {page && (page.total > page.limit || offset > 0) ? <nav className="payment-actions" aria-label="Client-to-vendor payment pages"><Button variant="secondary" disabled={offset === 0 || query.isFetching || Boolean(selection)} onClick={() => setOffset(Math.max(0, offset - page.limit))}>Previous payments</Button><span>{page.items.length ? `${offset + 1}–${offset + page.items.length} of ${page.total}` : "No requests on this page"}</span><Button variant="secondary" disabled={offset + page.limit >= page.total || query.isFetching || Boolean(selection)} onClick={() => setOffset(offset + page.limit)}>Next payments</Button></nav> : null}
    {selection ? <PaymentEditor selection={selection} currentRequest={currentRequest} currentOpportunity={currentOpportunity} projectId={projectId} blocked={selection.kind === "decision" ? decisionBlocked : blocked} onClose={() => setSelection(null)} onRefresh={() => query.refetch()} onSaved={async () => { setSelection(null); setNotice(selection.kind === "decision" ? selection.decision === "approve" ? "Payment request approved. You can now submit the transaction receipt." : "Payment request rejected." : selection.kind === "request" ? "Payment request sent to the client." : selection.kind === "receipt" ? "Receipt submitted. Awaiting vendor acknowledgement." : "Payment acknowledged. Work eligibility has been refreshed."); await refreshPmcPayments(client); }} /> : null}
  </section>;
}

function Blockers({ blockers }: { blockers: PmcPaymentBlocker[] }) {
  return blockers.length ? <ul className="pmc-payments__blockers">{blockers.map((blocker, index) => <li key={`${blocker.code}:${index}`}>{blocker.message}</li>)}</ul> : null;
}
export function ReceiptFile({ projectId, receipt, disabled }: { projectId: string; receipt: PmcPaymentReceipt; disabled: boolean }) {
  const [url, setUrl] = useState<string>(); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <><Button variant="secondary" size="compact" disabled={disabled} busy={busy} aria-label={`View receipt ${receipt.reference}`} onClick={async () => {
    setBusy(true); setError("");
    try { const file = await getPmcReceiptFile(projectId, receipt.id); if (mounted.current) setUrl(URL.createObjectURL(file.blob)); }
    catch (cause) { if (mounted.current) setError(message(cause)); }
    finally { if (mounted.current) setBusy(false); }
  }}>View receipt</Button><DownloadButton label={`Download ${receipt.fileName}`} loadingLabel="Downloading receipt…" errorMessage="The receipt could not be downloaded." fallbackFilename={receipt.fileName} getFile={() => { if (disabled) return Promise.reject(new Error("Refresh payment access first.")); return getPmcReceiptFile(projectId, receipt.id); }} />
    {error ? <p role="alert">{error}</p> : null}
    {url ? <Dialog title={receipt.fileName} onClose={() => setUrl(undefined)}>{receipt.mimeType === "application/pdf" ? <iframe className="pmc-payments__preview" title={`Transaction receipt ${receipt.reference}`} src={url} /> : <img className="pmc-payments__preview" src={url} alt={`Transaction receipt ${receipt.reference}`} />}</Dialog> : null}</>;
}

export function PaymentEditor({ selection, currentRequest, currentOpportunity, currentDirectOpportunity, projectId, blocked, onClose, onRefresh, onSaved, inline = false, onStateChange }: {
  inline?: boolean; onStateChange?: (dirty: boolean, busy: boolean) => void;
  selection: Selection; currentRequest?: PmcPaymentRequest; currentOpportunity?: PmcPaymentOpportunity; currentDirectOpportunity?: PmcDirectPaymentOpportunity; projectId?: string; blocked: boolean;
  onClose: () => void; onRefresh: () => Promise<unknown>; onSaved: () => Promise<void>;
}) {
  const id = useId();
  const [amount, setAmount] = useState(selection.kind === "request" ? paymentRupees(selection.opportunity.availableToRequestPaise) : "");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(""); const [method, setMethod] = useState<"online" | "upi">("online"); const [reference, setReference] = useState(""); const [file, setFile] = useState<File>(); const [confirmed, setConfirmed] = useState(false);
  const [dirty, setDirty] = useState(false); const [error, setError] = useState(""); const [conflict, setConflict] = useState(false);
  const [reviewedSource, setReviewedSource] = useState(selection.kind === "direct_receipt" ? `${selection.opportunity.sourceDigest}:${selection.opportunity.orderRevisionId}:${selection.opportunity.requestId}:${selection.opportunity.expectedVersion}:${selection.opportunity.availableToSubmitPaise}` : selection.kind === "request" ? selection.opportunity.sourceDigest : `${selection.request.sourceDigest}:${selection.request.version}`);
  const retry = useRef<{ signature: string; key: string } | undefined>(undefined);
  const source = selection.kind === "direct_receipt" ? currentDirectOpportunity ? `${currentDirectOpportunity.sourceDigest}:${currentDirectOpportunity.orderRevisionId}:${currentDirectOpportunity.requestId}:${currentDirectOpportunity.expectedVersion}:${currentDirectOpportunity.availableToSubmitPaise}` : undefined : selection.kind === "request" ? currentOpportunity?.sourceDigest : currentRequest ? `${currentRequest.sourceDigest}:${currentRequest.version}` : undefined;
  const stale = conflict || reviewedSource !== source;
  const currentReceipt = selection.kind === "acknowledge" ? currentRequest?.receipts.find(row => row.id === selection.receipt.id) : undefined;
  const permitted = selection.kind === "direct_receipt" ? currentDirectOpportunity?.canSubmit : selection.kind === "request" ? currentOpportunity?.canRequest : selection.kind === "receipt" ? currentRequest?.canSubmit : selection.kind === "decision" ? selection.decision === "approve" ? currentRequest?.canApprove : currentRequest?.canReject : currentReceipt?.canAcknowledge;
  const mutation = useMutation({ mutationFn: async () => {
    if (blocked || stale || !permitted) throw new Error("Refresh and review the current payment before continuing.");
    let paise = 0;
    if (selection.kind === "request" || selection.kind === "receipt" || selection.kind === "direct_receipt") {
      paise = paymentPaise(amount);
      const available = selection.kind === "direct_receipt" ? currentDirectOpportunity!.availableToSubmitPaise : selection.kind === "request" ? currentOpportunity!.availableToRequestPaise : currentRequest!.availableToSubmitPaise;
      if (paise <= 0 || paise > available) throw new Error("Enter a positive amount within the available balance.");
    }
    const signature = JSON.stringify({ selection, source, paise, date, method, reason: reason.trim(), reference: reference.trim(), file: file ? [file.name, file.size, file.lastModified] : null });
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    const idempotencyKey = retry.current.key;
    if (selection.kind === "request") return createPmcPaymentRequest(projectId!, { orderId: currentOpportunity!.orderId, orderRevisionId: currentOpportunity!.orderRevisionId, milestoneId: currentOpportunity!.milestoneId, sourceDigest: currentOpportunity!.sourceDigest, amountPaise: paise, dueDate: date, idempotencyKey });
    if (selection.kind === "direct_receipt") {
      if (!file?.size) throw new Error("Attach a transaction photo or PDF receipt.");
      const opportunity = currentDirectOpportunity!;
      return submitPmcOrderReceipt(projectId!, opportunity.orderId, file, { orderRevisionId: opportunity.orderRevisionId, sourceDigest: opportunity.sourceDigest, milestoneId: opportunity.milestoneId,
        ...(opportunity.requestId && opportunity.expectedVersion != null ? { requestId: opportunity.requestId, expectedVersion: String(opportunity.expectedVersion) } : {}),
        amountPaise: String(paise), paidOn: date, method, reference: reference.trim(), idempotencyKey });
    }
    if (selection.kind === "decision") return decidePmcPaymentRequest(currentRequest!.projectId, currentRequest!.id, { expectedVersion: currentRequest!.version, sourceDigest: currentRequest!.sourceDigest, decision: selection.decision, ...(reason.trim() ? { reason: reason.trim() } : {}), idempotencyKey });
    if (selection.kind === "receipt") {
      if (!file?.size) throw new Error("Attach a transaction photo or PDF receipt.");
      return submitPmcPaymentReceipt(currentRequest!.projectId, currentRequest!.id, file, { expectedVersion: String(currentRequest!.version), sourceDigest: currentRequest!.sourceDigest, amountPaise: String(paise), paidOn: date, method, reference: reference.trim(), idempotencyKey });
    }
    if (!confirmed) throw new Error("Confirm that you received this payment.");
    return acknowledgePmcPaymentReceipt(currentReceipt!.id, { expectedVersion: currentReceipt!.version, expectedRequestVersion: currentRequest!.version, idempotencyKey });
  }, onSuccess: onSaved, onError: cause => {
    setError(message(cause));
    if (cause instanceof ApiError && (cause.status === 409 || denied(cause))) { setConflict(true); void onRefresh(); }
  } });
  useEffect(() => { onStateChange?.(dirty, mutation.isPending); }, [dirty, mutation.isPending, onStateChange]);
  useEffect(() => () => onStateChange?.(false, false), [onStateChange]);
  const title = selection.kind === "decision" ? selection.decision === "approve" ? "Approve payment request" : "Reject payment request" : selection.kind === "request" ? "Send payment request to client" : (selection.kind === "receipt" || selection.kind === "direct_receipt") ? "Submit payment receipt" : "Acknowledge payment received";
  const context = selection.kind === "request" || selection.kind === "direct_receipt" ? selection.opportunity : selection.request;
  const busy = blocked || mutation.isPending;
  const form = <form className="pmc-payments__form" onChange={() => { setDirty(true); setError(""); }} onSubmit={event => { event.preventDefault(); if (!busy) mutation.mutate(); }}>
      <p>Payer: Project client · Recipient: {context.vendorName}</p>
      {selection.kind === "decision" ? <><p>Requested payment: <strong>{formatPaise(selection.request.amountPaise)}</strong> · Due {selection.request.dueDate}</p><p>{selection.decision === "approve" ? "Approve this payment request before paying the vendor and uploading your receipt." : "Reject this payment request. Procurement can send a revised request."}</p><Field id={`${id}-reason`} label="Note (optional)">{control => <Textarea {...control} value={reason} maxLength={2000} disabled={busy} onChange={event => setReason(event.target.value)} />}</Field></> : selection.kind === "acknowledge" ? <><p>{formatPaise(selection.receipt.amountPaise)} · {selection.receipt.reference} · {selection.receipt.paidOn}</p><ReceiptFile projectId={selection.request.projectId} receipt={selection.receipt} disabled={busy} /><label className="pmc-payments__confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />I confirm that I received this payment from the client.</label></> : <>
        <Field id={`${id}-amount`} label={selection.kind === "request" ? "Requested amount (₹)" : "Amount paid (₹)"} required>{control => <Input {...control} inputMode="decimal" value={amount} disabled={busy} onChange={event => setAmount(event.target.value)} />}</Field>
        <Field id={`${id}-date`} label={selection.kind === "request" ? "Payment due date" : "Payment date"} required>{control => <Input {...control} type="date" value={date} disabled={busy} onChange={event => setDate(event.target.value)} />}</Field>
        {selection.kind === "receipt" || selection.kind === "direct_receipt" ? <><Field id={`${id}-method`} label="Payment mode" required>{control => <Select {...control} value={method} disabled={busy} onChange={event => setMethod(event.target.value as "online" | "upi")}><option value="online">Online</option><option value="upi">UPI</option></Select>}</Field>
          <Field id={`${id}-reference`} label="Transaction reference or UPI UTR" required>{control => <Input {...control} value={reference} maxLength={160} disabled={busy} onChange={event => setReference(event.target.value)} />}</Field>
          <Field id={`${id}-file`} label="Transaction photo or receipt" required hint="JPEG, PNG, WebP or PDF">{control => <FileInput {...control} accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={event => setFile(event.target.files?.[0])} />}</Field></> : null}
      </>}
      {stale ? <div role="alert"><p>The payment record changed. Your entries are retained. Review the current balance before continuing.</p><p>Available: {selection.kind === "direct_receipt" ? currentDirectOpportunity ? formatPaise(currentDirectOpportunity.availableToSubmitPaise) : "Unavailable" : selection.kind === "request" ? currentOpportunity ? formatPaise(currentOpportunity.availableToRequestPaise) : "Unavailable" : currentRequest ? formatPaise(currentRequest.availableToSubmitPaise) : "Unavailable"}</p><Button variant="secondary" disabled={busy || !source || !permitted} onClick={() => { setReviewedSource(source!); setConflict(false); setError(""); retry.current = undefined; }}>I reviewed the latest payment</Button></div> : null}
      {!permitted && !busy ? <p role="status">This payment action is no longer available. Refresh the payment list.</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <Button type="submit" busy={mutation.isPending} disabled={blocked || stale || !permitted || selection.kind === "acknowledge" && !confirmed}>{title}</Button>
    </form>
  ;
  return inline ? <div className="pmc-payments__inline-editor"><h5>{title}</h5>{form}<Button variant="secondary" disabled={mutation.isPending} onClick={onClose}>Cancel</Button></div> : <><ContextPanel title={title} description={`${context.vendorName} · ${context.orderNumber} · ${context.milestoneName}`} width="medium" dirty={dirty} busy={mutation.isPending} onClose={onClose}>{form}</ContextPanel><PaymentNavigationGuard dirty={dirty} busy={mutation.isPending} /></>;
}

export function PaymentNavigationGuard({ dirty, busy }: { dirty: boolean; busy: boolean }) {
  const guard = useUnsavedKnowledgeGuard({ hasUnsavedChanges: dirty || busy, onSave: async () => false, onDiscard: () => !busy });
  return guard.dialogOpen ? <Dialog title="Leave payment changes?" description="Unsaved payment details will be lost." role="alertdialog" busy={busy} onClose={guard.stayHere}><div className="payment-actions"><Button variant="secondary" onClick={guard.stayHere}>Keep editing</Button><Button variant="destructive" disabled={busy} onClick={guard.discardAndContinue}>Discard and leave</Button></div></Dialog> : null;
}
