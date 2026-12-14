import { useCallback, useEffect, useState, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { formatPaise } from "../finance/financeFormat";
import { AdminApproveRecordPayment } from "./AdminApproveRecordPayment";
import { PurchaseRequestPreviousPayments } from "./PurchaseRequestPreviousPayments";
import { PurchaseRequestPdf } from "./PurchaseRequestPdf";
import { paymentError } from "./lifecycle/paymentValues";
import { cleanPaymentForm, type PaymentFormState } from "./paymentFormState";
import { getMilestoneRequestDetail, milestoneDetailKey, milestoneRequestStatus, type MilestoneRequestDetail, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
import { refreshProcurementLifecycle } from "./procurementLifecycleQueries";

export function PurchaseRequestReviewPanel({ actorId, canManage, projectId, requestId, onClose, returnFocusRef, fallbackFocusRef, accessDenied = false, audience = "admin" }: {
  audience?: "admin" | "finance"; actorId: string; canManage: boolean; accessDenied?: boolean; projectId: string; requestId: string; onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>; fallbackFocusRef: RefObject<HTMLElement | null>;
}) {
  const client = useQueryClient();
  const key = milestoneDetailKey(actorId, audience, projectId, requestId);
  const query = useQuery({ queryKey: key, queryFn: () => getMilestoneRequestDetail(audience, projectId, requestId), retry: false, refetchInterval: 60000 });
  const selected = query.data?.request;
  const review = query.data?.paymentReview;
  const [reviewed, setReviewed] = useState<{ version: number; revisionId: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [formState, setFormState] = useState(cleanPaymentForm);
  const [pdfDigest, setPdfDigest] = useState<string | null>(null);
  const onFormState = useCallback((state: PaymentFormState) => setFormState(state), []);
  useEffect(() => { if (selected && !reviewed) setReviewed({ version: selected.version, revisionId: selected.revisionId }); }, [selected, reviewed]);
  const mismatch = Boolean(selected && (selected.id !== requestId || selected.projectId !== projectId));
  const forbidden = accessDenied || query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const snapshot = query.data?.snapshot;
  const snapshotMatches = Boolean(selected && snapshot && snapshot.project.id === projectId && snapshot.order.id === selected.orderId && snapshot.order.revisionId === selected.orderRevisionId && snapshot.vendor.id === selected.vendorId);
  const snapshotReviewed = Boolean(selected && (selected.amountKind !== "scheduled_gross_v1" || snapshotMatches && query.data?.preparationDigest && query.data.preparationDigest === query.data.currentPreparationDigest));
  const changed = Boolean(selected && reviewed && (reviewed.version !== selected.version || reviewed.revisionId !== selected.revisionId));
  const disabledReason = !canManage ? "Your account cannot record this payment." : query.isError ? "Refresh request details before continuing." : query.isFetching ? "Refreshing request details…" : changed ? "This request changed. Review its latest details; your entries are retained." : undefined;
  const refreshResult = async (request: ProcurementMilestonePaymentRequest) => {
    client.setQueryData<MilestoneRequestDetail>(key, previous => previous ? { ...previous, request } : previous);
    setReviewed({ version: request.version, revisionId: request.revisionId });
    setNotice("Payment recorded. Awaiting vendor acknowledgement.");
    await refreshProcurementLifecycle(client);
  };
  const paymentVisible = selected && canManage && (["pending", "approved"].includes(selected.approvalStatus) && !["paid_awaiting_acknowledgement", "acknowledged", "no_payment_required"].includes(selected.status) || formState.dirty || formState.busy);
  const mode = selected?.approvalStatus === "approved" ? "record" : "combined";
  return <ContextPanel title="Purchase request" eyebrow="Procurement" className="purchase-request-review-panel" width="wide" side="right" dirty={formState.dirty} busy={formState.busy} onClose={onClose} returnFocusRef={returnFocusRef} fallbackFocusRef={fallbackFocusRef}
    description={selected && !forbidden && !mismatch ? `${selected.projectName} · ${selected.orderNumber} · ${selected.vendorName}` : "Review the selected purchase request."}
    footer={({ requestClose }) => <div className="request-review-footer"><Button variant="secondary" onClick={requestClose} disabled={formState.busy}>Close payment request</Button></div>}>
    {query.isError || accessDenied ? <div role="alert">{forbidden ? "This purchase request is no longer available to your account." : paymentError(query.error)}<Button variant="secondary" onClick={() => void query.refetch()}>Retry request details</Button></div> : null}
    {mismatch ? <p role="alert">These details do not match the selected request. Close and reopen it.</p> : null}
    {!selected && !query.isError ? <p role="status">Loading purchase request details…</p> : null}
    {selected && !forbidden && !mismatch ? <article aria-label={`Review ${selected.milestoneName} payment request`}>
      <div className="request-review-summary"><h2>Requested amount</h2><strong>{formatPaise(selected.amountPaise)}</strong></div>
      <section className="request-current-payment" aria-label="Current payment"><h3>Current payment</h3><p>{selected.milestoneName} · {selected.basisPoints == null ? "Percentage unavailable" : `${selected.basisPoints / 100}%`}</p></section>
      <PurchaseRequestPdf audience={audience} request={selected} sourceDigest={review?.sourceDigest ?? selected.sourceDigest} preparationDigest={review?.requirements.legacySource ? review.currentPreparationDigest : query.data?.preparationDigest ?? null} disabled={query.isError || query.isFetching || formState.busy || changed} onViewed={setPdfDigest}/>
      {notice ? <p role="status">{notice}</p> : ["paid_awaiting_acknowledgement", "acknowledged", "no_payment_required"].includes(selected.status) ? <p role="status">{milestoneRequestStatus[selected.status]}</p> : null}
      {changed ? <div role="alert"><p>{disabledReason}</p><Button variant="secondary" disabled={query.isFetching || query.isError || formState.busy} onClick={() => setReviewed({ version: selected.version, revisionId: selected.revisionId })}>I reviewed the latest request</Button></div> : null}
      {paymentVisible ? <AdminApproveRecordPayment key={selected.id} amountShown actorId={actorId} audience={audience} mode={mode} review={review} request={selected} snapshotReviewed={snapshotReviewed} reviewedPreparationDigest={pdfDigest} disabledReason={disabledReason} onFormStateChange={onFormState} onSaved={payment => { void refreshResult(payment.request); }}/> : disabledReason && !changed ? <p role="status">{disabledReason}</p> : null}
      <PurchaseRequestPreviousPayments projectId={projectId} orderId={selected.orderId} vendorId={selected.vendorId} actorId={actorId} audience={audience} showUpcoming/>
    </article> : null}
  </ContextPanel>;
}
