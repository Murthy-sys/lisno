import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Field, FileInput, Input, Select, Textarea } from "../../components/ui/Field";
import { NextActionDateTime } from "../admin/NextActionDateTime";
import { decideSignoffReceipt, getReceiptFile, getSignoffPayments, signoffPaymentsKey, submitSignoffReceipt, type SignoffPayments, type SignoffReceipt } from "./designSignoffEvidenceApi";
import { SignoffAgreementAcceptance, useSignoffAgreement } from "./SignoffAgreementPanel";
import { clientDesignSignoffProjectKey } from "./clientDesignSignoffApi";
import { projectFinanceKeys } from "../finance/projectFinanceApi";
import "./signoffEvidence.css";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const amount = (value: number | null) => value === null ? "Unavailable" : currency.format(value / 100);
const methodLabels = { online: "Online", upi: "UPI" };
const receiptLabels = { pending: "Awaiting verification", verified: "Verified", rejected: "Rejected" };
const errorMessage = (error: unknown, fallback: string) => error instanceof ApiError ? error.message : fallback;

export function useSignoffPayments(projectId: string, enabled: boolean, sourceDigest?: string) {
  const { user, authorization, reviewSession } = useAuth();
  return useQuery({ queryKey: [...signoffPaymentsKey(projectId), user?.id, user?.role, reviewSession?.id, sourceDigest],
    queryFn: ({ signal }) => getSignoffPayments(projectId, signal), enabled: enabled && Boolean(projectId && user) && hasFrontendPermission(authorization, "projects.signoff_payments.read"), retry: false });
}

export function SignoffReceiptForm({ projectId, sourceDigest, payments, disabled }: {
  projectId: string; sourceDigest: string; payments: SignoffPayments; disabled: boolean;
}) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const receiptInput = useRef<HTMLInputElement>(null);
  const dateTrigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [methodId, setMethodId] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [showDateError, setShowDateError] = useState(false);
  const [error, setError] = useState("");
  const selected = payments.methods.find(method => method.id === methodId);
  let paymentUrl: URL | undefined;
  if (selected?.url) {
    try { const url = new URL(selected.url); if (["https:", "upi:"].includes(url.protocol)) paymentUrl = url; } catch { /* An invalid configured link has no action. */ }
  }
  const action = useMutation({
    mutationFn: ({ receipt, fields }: { receipt: File; fields: Record<string, string> }) => submitSignoffReceipt(projectId, receipt, fields),
    onSuccess: async () => {
      form.current?.reset();
      setMethodId("");
      setPaidOn("");
      await Promise.all([client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) }),
        client.invalidateQueries({ queryKey: clientDesignSignoffProjectKey(projectId) })]);
    },
    onError: (cause) => {
      setError(errorMessage(cause, "The receipt could not be submitted. Please try again."));
      if (cause instanceof ApiError && cause.status === 409) void client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) });
    }
  });
  const busy = disabled || action.isPending;
  if (!payments.canSubmit || payments.sourceDigest !== sourceDigest) {
    return <p role="status">{payments.receiptSubmitted ? "Payment receipt submitted." : "Receipt submission is unavailable. Refresh or contact your project team."}</p>;
  }
  return <section className="signoff-evidence__payment" aria-labelledby={id}>
    <h4 id={id}>Submit a payment to Lisno</h4>
    <form ref={form} className="signoff-evidence__form signoff-evidence__receipt-form" onSubmit={event => {
      event.preventDefault();
      if (busy || !selected) return;
      if (!paidOn) {
        setError("");
        setShowDateError(true);
        dateTrigger.current?.focus();
        return;
      }
      const data = new FormData(event.currentTarget);
      const entered = String(data.get("amount") ?? "");
      const [rupees, fraction = ""] = entered.split(".");
      const amountPaise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
      const receipt = receiptInput.current?.files?.[0];
      if (!/^\d+(\.\d{1,2})?$/.test(entered) || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || !receipt || receipt.size === 0) {
        setError("Enter a positive amount with up to two decimal places and attach a receipt.");
        return;
      }
      setError("");
      action.mutate({ receipt, fields: { amountPaise: String(amountPaise), method: selected.id, paidOn, reference: String(data.get("reference")).trim(), sourceDigest } });
    }}>
      <Field id={`${id}-method`} label="Payment mode" required>
        {control => <Select {...control} value={methodId} disabled={busy} onChange={event => setMethodId(event.target.value)}>
          <option value="">Select payment mode</option>
          {payments.methods.map(method => <option key={method.id} value={method.id}>{method.label}</option>)}
        </Select>}
      </Field>
      {selected ? <div className="signoff-evidence__method">
        <p>{selected.instructions ?? (paymentUrl ? "Use the configured payment link, then upload your receipt." : "Use the payment instructions from your project team.")}</p>
        {paymentUrl ? <a href={paymentUrl.href} target="_blank" rel="noreferrer">Open payment instructions</a> : null}
      </div> : null}
      <Field id={`${id}-amount`} label="Amount paid (₹)" required>
        {control => <Input {...control} name="amount" inputMode="decimal" type="number" min="0.01" step="0.01" disabled={busy} />}
      </Field>
      <Field id={`${id}-receipt`} label="Transaction screenshot" required>
        {control => <FileInput {...control} ref={receiptInput} name="receipt" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} />}
      </Field>
      <Field id={`${id}-date`} label="Payment date" required
        error={showDateError ? <span role="alert">Select a payment date.</span> : undefined}>
        {control => <NextActionDateTime {...control} inputRef={dateTrigger} value={paidOn} disabled={busy}
          calendarLabel="Choose payment date" onChange={value => {
            setPaidOn(value);
            setShowDateError(false);
          }} />}
      </Field>
      <Field id={`${id}-reference`} label="Transaction reference or UPI UTR" required>
        {control => <Input {...control} name="reference" type="text" maxLength={120} disabled={busy} />}
      </Field>
      <Button type="submit" busy={action.isPending} disabled={disabled || !selected}>Submit payment receipt</Button>
      {error ? <p className="signoff-evidence__method" role="alert">{error}</p> : null}
    </form>
    {action.isSuccess ? <p role="status">Payment receipt submitted.</p> : null}
  </section>;
}

export function DesignerSignoffReceiptStatus({ projectId }: { projectId: string }) {
  const { authorization } = useAuth();
  const canRead = hasFrontendPermission(authorization, "projects.signoff_payments.read");
  const query = useSignoffPayments(projectId, canRead);
  return canRead && !query.isError && query.data?.receiptSubmitted ? <p role="status">Payment receipt received.</p> : null;
}

export function PmcEstimatedVendorAmount({ projectId }: { projectId: string }) {
  const { authorization } = useAuth();
  const canRead = hasFrontendPermission(authorization, "projects.signoff_payments.read");
  const query = useSignoffPayments(projectId, canRead);
  if (!canRead) return null;
  if (query.isPending) return <p role="status">Loading estimated vendor amount…</p>;
  if (query.isError) return <p role="status">Estimated direct vendor amount unavailable. <Button variant="secondary" size="compact" onClick={() => void query.refetch()}>Retry estimated amount</Button></p>;
  const breakdown = query.data && "paymentBreakdown" in query.data ? query.data.paymentBreakdown : undefined;
  if (!breakdown?.available) return <p role="status">Estimated direct vendor amount unavailable.</p>;
  if (!breakdown.hasPmc) return null;
  return <section aria-label="PMC estimated vendor amount"><dl className="signoff-evidence__totals"><div><dt>Estimated direct vendor amount</dt><dd>{amount(breakdown.pmcVendorPayablePaise)}</dd></div></dl><p>From the approved estimation. Actual payments follow each approved vendor order below.</p></section>;
}

export function SignoffPaymentHistory({ projectId, enabled = true, staff = false, lisnoCollection = false }: { projectId: string; enabled?: boolean; staff?: boolean; lisnoCollection?: boolean }) {
  const { authorization } = useAuth();
  const canRead = enabled && hasFrontendPermission(authorization, "projects.signoff_payments.read");
  const canSubmit = hasFrontendPermission(authorization, "projects.signoff_payments.submit");
  const canAccept = hasFrontendPermission(authorization, "projects.signoff_agreement.accept");
  const canReview = hasFrontendPermission(authorization, "projects.signoff_payments.review");
  const query = useSignoffPayments(projectId, canRead);
  const data = query.data;
  if (!canRead) return null;
  if (query.isPending) return staff ? null : <p role="status">Loading payment details…</p>;
  if (query.isError || !data || !("items" in data)) {
    if (staff && query.error instanceof ApiError && [403, 404].includes(query.error.status)) return null;
    return <div role="status"><p>Payment details could not be loaded.</p><Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Retry payment details</Button></div>;
  }
  const recipientKnown = data.paymentBreakdown?.hasPmc != null;
  return <section className="signoff-evidence" aria-label="Payment details">
    <h3>Payment details</h3>
    <PaymentBreakdown data={data.paymentBreakdown} lisnoOnly={lisnoCollection} />
    <dl className="signoff-evidence__totals">
      <div><dt>{recipientKnown ? "Total payable to Lisno" : "Total payable"}</dt><dd>{amount(data.totalPaise)}</dd></div>
      <div><dt>{recipientKnown ? "Paid to Lisno and verified" : "Paid and verified"}</dt><dd>{amount(data.paidPaise)}</dd></div>
      <div><dt>{recipientKnown ? "Outstanding to Lisno" : "Outstanding"}</dt><dd>{amount(data.outstandingPaise)}</dd></div>
    </dl>
    {!staff && canAccept && data.needsAgreement && data.sourceDigest ? <ExecutionAgreement key={data.sourceDigest}
      projectId={projectId} sourceDigest={data.sourceDigest} disabled={query.isFetching} /> : null}
    {!staff && canSubmit && data.canSubmit && data.sourceDigest ? <SignoffReceiptForm key={data.sourceDigest} projectId={projectId}
      sourceDigest={data.sourceDigest} payments={data} disabled={query.isFetching} /> : null}
    <h4>Payments to Lisno · Transaction history</h4>
    {data.items.length ? <ul className="signoff-evidence__transactions">
      {data.items.map(receipt => <ReceiptRow key={receipt.id} projectId={projectId} receipt={receipt}
        canReview={staff && canReview && data.canReview && !query.isFetching} />)}
    </ul> : <p>No payment receipts submitted yet.</p>}
  </section>;
}

function PaymentBreakdown({ data, lisnoOnly = false }: { data: SignoffPayments["paymentBreakdown"]; lisnoOnly?: boolean }) {
  if (!data?.available) return <p role="status">PMC / Non-PMC breakdown unavailable.</p>;
  return <div className="signoff-evidence__breakdown">
    <p className="signoff-evidence__breakdown-note">Based on your approved estimation.{data.hasPmc ? " Direct vendor payment requests show the approved vendor order amounts." : ""}</p>
    {data.hasPmc ? <section aria-label="PMC payment breakdown">
      <h4>{lisnoOnly ? "PMC fees payable to Lisno" : "PMC"}</h4>
      <dl className="signoff-evidence__totals">
        <div><dt>Payable to Lisno</dt><dd>{amount(data.pmcLisnoPayablePaise)}</dd></div>
        {!lisnoOnly ? <div><dt>Payable directly to vendor</dt><dd>{amount(data.pmcVendorPayablePaise)}</dd></div> : null}
      </dl>
    </section> : null}
    <section aria-label="Non-PMC payment breakdown">
      <h4>Non-PMC</h4>
      <dl className="signoff-evidence__totals">
        <div><dt>Payable to Lisno</dt><dd>{amount(data.nonPmcLisnoPayablePaise)}</dd></div>
      </dl>
    </section>
    {Boolean(data.roundOffPaise || data.additionalLisnoPayablePaise) ? <dl className="signoff-evidence__totals">
      {data.roundOffPaise ? <div><dt>Approved round-off</dt><dd>{amount(data.roundOffPaise)}</dd></div> : null}
      {data.additionalLisnoPayablePaise ? <div><dt>Approved additional amount payable to Lisno</dt><dd>{amount(data.additionalLisnoPayablePaise)}</dd></div> : null}
    </dl> : null}
  </div>;
}

function ExecutionAgreement({ projectId, sourceDigest, disabled }: { projectId: string; sourceDigest: string; disabled: boolean }) {
  const query = useSignoffAgreement(projectId, true, sourceDigest);
  if (query.isPending) return <p role="status">Loading the Terms and Conditions…</p>;
  if (query.isError || !query.data) return <div role="status">
    <p>The Terms and Conditions could not be loaded.</p>
    <Button variant="secondary" onClick={() => void query.refetch()}>Retry agreement</Button>
  </div>;
  return <SignoffAgreementAcceptance projectId={projectId} sourceDigest={sourceDigest} agreement={query.data} disabled={disabled || query.isFetching} />;
}

function ReceiptRow({ projectId, receipt, canReview }: { projectId: string; receipt: SignoffReceipt; canReview: boolean }) {
  const client = useQueryClient();
  const [decision, setDecision] = useState<"verify" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const submit = useMutation({
    mutationFn: () => decideSignoffReceipt(projectId, receipt.id, decision!, decision === "reject" ? reason.trim() : undefined),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) }), client.invalidateQueries({ queryKey: projectFinanceKeys.bucket(projectId) }), client.invalidateQueries({ queryKey: projectFinanceKeys.entries(projectId) }), client.invalidateQueries({ queryKey: projectFinanceKeys.projects })]);
      setDecision(null);
    },
    onError: cause => {
      if (cause instanceof ApiError && cause.status === 409) void client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) });
    }
  });
  return <li>
    <div><strong>{amount(receipt.amountPaise)} · {methodLabels[receipt.method]} · {receiptLabels[receipt.status]}</strong>
      <p><time dateTime={receipt.paidOn}>{receipt.paidOn}</time> · {receipt.reference}</p>
      {receipt.reason ? <p>{receipt.reason}</p> : null}
    </div>
    <ReceiptPreview projectId={projectId} receipt={receipt} />
    <DownloadButton label="Download receipt" loadingLabel="Downloading…" errorMessage="The receipt could not be downloaded."
      fallbackFilename={receipt.fileName} getFile={() => getReceiptFile(projectId, receipt.id)} />
    {canReview && receipt.status === "pending" ? <div className="design-signoff__actions">
      <Button size="compact" onClick={() => { submit.reset(); setDecision("verify"); }}>Verify payment</Button>
      <Button size="compact" variant="secondary" onClick={() => { submit.reset(); setReason(""); setDecision("reject"); }}>Reject receipt</Button>
    </div> : null}
    {decision ? <Dialog title={decision === "verify" ? "Verify payment?" : "Reject receipt?"} eyebrow="Project finance" busy={submit.isPending} onClose={() => setDecision(null)}>
      <div className="ui-dialog__body">
        <p>{amount(receipt.amountPaise)} · {receipt.reference}</p>
        {decision === "reject" ? <label>Reason for rejection <Textarea required value={reason} onChange={event => setReason(event.target.value)} disabled={submit.isPending} /></label> : null}
        {submit.isError ? <p role="alert">{errorMessage(submit.error, "The receipt decision could not be saved.")}</p> : null}
      </div>
      <div className="ui-dialog__actions">
        <Button variant="secondary" disabled={submit.isPending} onClick={() => setDecision(null)}>Cancel</Button>
        <Button busy={submit.isPending} disabled={!canReview || receipt.status !== "pending" || (decision === "reject" && !reason.trim())}
          onClick={() => submit.mutate()}>{decision === "verify" ? "Confirm verification" : "Confirm rejection"}</Button>
      </div>
    </Dialog> : null}
  </li>;
}

function ReceiptPreview({ projectId, receipt }: { projectId: string; receipt: SignoffReceipt }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  return <>
    <Button ref={trigger} size="compact" variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>View receipt</Button>
    {open ? <Dialog title={receipt.fileName} eyebrow="Payment receipt" className="signoff-evidence__dialog"
      returnFocusRef={trigger} onClose={() => setOpen(false)}>
      <ReceiptPreviewContent projectId={projectId} receipt={receipt} />
    </Dialog> : null}
  </>;
}

function ReceiptPreviewContent({ projectId, receipt }: { projectId: string; receipt: SignoffReceipt }) {
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<{ url: string; image: boolean }>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    void getReceiptFile(projectId, receipt.id, controller.signal).then(({ blob }) => {
      if (controller.signal.aborted) return;
      const image = ["image/jpeg", "image/png", "image/webp"].includes(blob.type);
      if (!blob.size || (!image && blob.type !== "application/pdf")) {
        setError(true);
        return;
      }
      url = URL.createObjectURL(blob);
      setPreview({ url, image });
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, projectId, receipt.id]);

  return <div className="ui-dialog__body">
    {error ? <>
      <p role="alert">The receipt preview could not be loaded.</p>
      <Button variant="secondary" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Retry receipt preview</Button>
    </> : !preview ? <p role="status">Opening receipt…</p> : preview.image
      ? <img className="signoff-evidence__receipt-preview" src={preview.url} alt={receipt.fileName} />
      : <iframe className="signoff-evidence__pdf" src={preview.url} title={receipt.fileName} />}
  </div>;
}
