import { Link } from "react-router-dom";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { formatPaise } from "../finance/financeFormat";
import { EvidenceField, newRecordId } from "./lifecycle/LifecycleShared";
import { paymentError, paymentLabel } from "./lifecycle/paymentValues";
import { usePaymentFormState, type PaymentFormStateListener } from "./paymentFormState";
import { approveAndRecordMilestonePayment, recordMilestonePayment, type DirectPaymentReview, type ApproveAndRecordMilestonePaymentInput, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
import { refreshProcurementLifecycle } from "./procurementLifecycleQueries";

export type RecordedMilestonePayment = { request: ProcurementMilestonePaymentRequest; transactionId: string; method: string; reference: string; amountPaise: number; paidAt: string; evidenceIds: string[] };
type Props = { actorId: string; request: ProcurementMilestonePaymentRequest; review?: DirectPaymentReview; audience?: "admin" | "finance"; mode?: "combined" | "record"; amountShown?: boolean; snapshotReviewed: boolean; reviewedPreparationDigest?: string | null; disabledReason?: string; onSaved: (payment: RecordedMilestonePayment) => void; onFormStateChange?: PaymentFormStateListener };
export function AdminApproveRecordPayment(props: Props) {
  if (!props.review) return <p role="alert">Payment details are unavailable. Refresh before continuing.</p>;
  return <PaymentForm {...props} review={props.review} />;
}
function PaymentForm({ actorId, request, review, audience = "admin", mode = "combined", amountShown = false, snapshotReviewed, reviewedPreparationDigest, disabledReason, onSaved, onFormStateChange }: Props & { review: DirectPaymentReview }) {
  const client = useQueryClient();
  const [base, setBase] = useState({ requestVersion: request.version, revisionId: request.revisionId, paymentVersion: review.expectedPaymentVersion, sourceDigest: review.sourceDigest });
  const [transactionId] = useState(() => newRecordId("payment"));
  const [method, setMethod] = useState<ApproveAndRecordMilestonePaymentInput["method"]>("bank_transfer");
  const [reference, setReference] = useState("");
  const [evidenceIds, setEvidenceIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [conflict, setConflict] = useState(false);
  const fields = JSON.stringify({ method, reference, evidenceIds });
  const initialFields = useRef(fields);
  const keys = useRef(new Map<string, string>());
  const stale = conflict || request.version !== base.requestVersion || request.revisionId !== base.revisionId || review.expectedPaymentVersion !== base.paymentVersion || review.sourceDigest !== base.sourceDigest;
  const legacyReviewed = !review.requirements.legacySource || Boolean(review.currentPreparationDigest && review.currentPreparationDigest === reviewedPreparationDigest);
  const blocker = disabledReason || (stale ? "Payment details changed. Your entries are retained; review the latest request." : undefined)
    || (!snapshotReviewed ? "Vendor or order details changed. Procurement must review this request." : undefined)
    || review.hardBlockers[0]?.message
    || (!legacyReviewed ? "View the purchase order to review its current payment details." : undefined)
    || (!review.actions[mode === "combined" ? "approveAndRecord" : "record"] ? "Payment is not available for this request. Refresh its details." : undefined);
  const mutation = useMutation({ mutationFn: async () => {
    if (blocker || uploading) throw new Error(blocker || "Wait for the transaction proof to finish uploading.");
    if (!reference.trim() || !evidenceIds.length) throw new Error("Enter the transaction number and upload transaction proof.");
    const payload: Omit<ApproveAndRecordMilestonePaymentInput, "idempotencyKey"> = { expectedVersion: base.requestVersion, requestRevisionId: base.revisionId, expectedPaymentVersion: base.paymentVersion, sourceDigest: base.sourceDigest, transactionId, method, reference: reference.trim(), evidenceIds,
      ...(review.requirements.legacySource && reviewedPreparationDigest ? { reviewedPreparationDigest } : {}) };
    const fingerprint = JSON.stringify(payload);
    let idempotencyKey = keys.current.get(fingerprint);
    if (!idempotencyKey) { idempotencyKey = crypto.randomUUID(); keys.current.set(fingerprint, idempotencyKey); }
    return mode === "record" ? recordMilestonePayment(request, { ...payload, idempotencyKey }, audience) : approveAndRecordMilestonePayment(request, { ...payload, idempotencyKey }, audience);
  }, onSuccess: async result => {
    initialFields.current = fields;
    onFormStateChange?.({ dirty: false, busy: false });
    onSaved({ ...result, method, reference: reference.trim(), evidenceIds });
    await refreshProcurementLifecycle(client);
  }, onError: async error => {
    if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) { setConflict(true); await refreshProcurementLifecycle(client); }
  } });
  const busy = mutation.isPending || uploading;
  usePaymentFormState(onFormStateChange, fields !== initialFields.current, busy);
  return <section className="admin-payment-form" aria-label="Submit payment">
    {blocker ? <div role="status"><p>{blocker}</p>{review.requirements.opening ? <Link to={`/finance/projects/${encodeURIComponent(request.projectId)}?paymentOrder=${encodeURIComponent(request.orderId)}#vendor-payments`}>Review payment history in Finance</Link> : null}</div> : null}
    {stale ? <Button variant="secondary" disabled={Boolean(disabledReason) || busy} onClick={() => { setBase({ requestVersion: request.version, revisionId: request.revisionId, paymentVersion: review.expectedPaymentVersion, sourceDigest: review.sourceDigest }); setConflict(false); mutation.reset(); }}>I reviewed the latest payment details</Button> : null}
    {!amountShown ? <p className="request-fixed-payment"><span>Requested amount</span><strong>{formatPaise(request.amountPaise)}</strong></p> : null}
    {mode === "record" && review.recordAmountPaise != null && review.recordAmountPaise !== request.amountPaise ? <p className="request-fixed-payment"><span>Amount to record</span><strong>{formatPaise(review.recordAmountPaise)}</strong></p> : null}
    <form onSubmit={event => { event.preventDefault(); if (!blocker && !busy) mutation.mutate(); }}>
      <fieldset disabled={mutation.isPending || Boolean(disabledReason)}><legend className="payment-visually-hidden">Payment details</legend>
        <div className="payment-form-grid">
          <label>Payment mode<select value={method} onChange={event => setMethod(event.target.value as typeof method)}>{(["bank_transfer", "upi", "cheque", "cash", "other"] as const).map(value => <option key={value} value={value}>{value === "upi" ? "UPI" : paymentLabel(value)}</option>)}</select></label>
          <label>Transaction number<input required maxLength={160} value={reference} onChange={event => setReference(event.target.value)} /></label>
        </div>
        <EvidenceField projectId={request.projectId} actorId={actorId} audience={audience} entityId={transactionId} purpose="payment" value={evidenceIds} onChange={setEvidenceIds} onUploadingChange={setUploading} label="Transaction proof" disabled={Boolean(disabledReason) || mutation.isPending} />
        {mutation.isPending ? <p role="status">Saving payment…</p> : null}
        <Button type="submit" disabled={Boolean(blocker) || !reference.trim() || !evidenceIds.length || busy}>Submit payment</Button>
      </fieldset>
      {mutation.error ? <p role="alert">{paymentError(mutation.error)}</p> : null}
    </form>
  </section>;
}
