import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { formatPaise } from "../finance/financeFormat";
import { AwardedPaymentProjects, RequestHistory, type PaymentSelection as Selection } from "./VendorAwardPaymentHierarchy";
import { paymentError, paymentPaise, paymentRupees } from "../procurement/lifecycle/paymentValues";
import { createVendorPaymentRequest, getVendorPaymentWorkspace, refreshVendorPaymentRequests, vendorPaymentRecipient, vendorPaymentRequestKeys,
  } from "./vendorPaymentRequestsApi";
import { distinctPaymentOrders, paymentSummaryCoverage } from "./vendorAwardPaymentPresentation";
import { VendorAwardPaymentSummary } from "./VendorAwardPaymentSummary";
import "./vendorPaymentRequests.css";

const money = (value: number | null | undefined) => value == null ? "–" : formatPaise(value);
export function VendorAwardPayments({ actorId, vendorId, sessionId, canRequest }: { actorId: string; vendorId?: string; sessionId?: string; canRequest: boolean }) {
  const id = useId();
  const client = useQueryClient();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState("");
  const query = useQuery({ queryKey: [...vendorPaymentRequestKeys, "vendor", actorId, vendorId, sessionId], queryFn: ({ signal }) => getVendorPaymentWorkspace(signal), retry: false, refetchOnWindowFocus: "always" });
  const data = query.data;
  const coverage = data ? paymentSummaryCoverage(data.summary, distinctPaymentOrders(data.orders).length) : null;
  const extraReviewCount = data && coverage ? Math.max(0, data.summary.incompleteOrderCount - coverage.unknownOrderCount) : 0;
  const reviewNotice = coverage
    ? `${coverage.unknownOrderCount} work ${coverage.unknownOrderCount === 1 ? "order" : "orders"} pending review.${extraReviewCount > 0 ? ` ${extraReviewCount} additional ${extraReviewCount === 1 ? "order needs" : "orders need"} amount review.` : ""}`
    : data?.summary.incompleteOrderCount ? `${data.summary.incompleteOrderCount} work ${data.summary.incompleteOrderCount === 1 ? "order needs" : "orders need"} payment review.` : "Payment totals need review.";
  const mismatch = Boolean(data && (!vendorId || data.orders.some(order => order.vendorId !== vendorId) || data.requests.some(request => request.vendorId !== vendorId)));
  const denied = mismatch || query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const blocked = query.isFetching || query.isError || mismatch;
  const currentOrder = selection && data?.orders.find(order => order.orderId === selection.order.orderId && order.projectId === selection.order.projectId);
  const currentScope = currentOrder?.awardAvailable && currentOrder.sourceAvailable && currentOrder.projectStatus !== "completed" && currentOrder.issuedLines.some(line => line.orderLineId === selection?.scope.orderLineId && line.mainLineId != null)
    ? currentOrder.scopes.find(scope => scope.orderLineId === selection?.scope.orderLineId) : undefined;
  if (denied) return <section className="vendor-award-payments"><h2>Awarded payments</h2><p role="alert">Awarded payment information is not available to your account.</p></section>;
  return <section className="vendor-award-payments" aria-labelledby={id} aria-busy={query.isFetching}>
    {!query.isError && data && data.orders.length > 0 ? <VendorAwardPaymentSummary data={data} coverageDescriptionId={`${id}-review`} /> : null}
    <header className="vendor-award-payments__head"><h2 id={id}>Awarded payments</h2><Button size="compact" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh awarded payments</Button></header>
    {!query.isError && data && data.orders.length > 0 && (data.summary.incompleteOrderCount > 0 || [data.summary.approvedTotalPaise, data.summary.paidPaise, data.summary.balancePaise].some(value => value == null)) ? <p id={`${id}-review`} className="vendor-award-payments__hint" role="status">{reviewNotice}</p> : null}
    {query.isError ? <p role="alert">{paymentError(query.error)} Refresh awarded payments before requesting payment.</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {query.isPending ? <p role="status">Loading awarded work…</p> : !query.isError && data && !data.orders.length ? <p>Payment requests become available after your work order is awarded.</p> : null}
    {!query.isError && data ? <AwardedPaymentProjects orders={data.orders} requests={data.requests} disabled={blocked || !canRequest || Boolean(selection)} onRequest={selected => { setNotice(""); setSelection(selected); }} /> : null}
    {!query.isError && data?.requests.some(request => !data.orders.some(order => order.orderId === request.orderId && order.projectId === request.projectId)) ? <section aria-label="Earlier payment requests"><h3>Earlier payment requests</h3><RequestHistory requests={data.requests.filter(request => !data.orders.some(order => order.orderId === request.orderId && order.projectId === request.projectId))} /></section> : null}
    {selection ? <RequestDialog selection={selection} current={currentOrder && currentScope ? { order: currentOrder, scope: currentScope } : null} blocked={blocked || !canRequest} onClose={() => setSelection(null)} onRefresh={() => query.refetch()} onSaved={async () => { setSelection(null); setNotice(`Payment request sent to ${selection.scope.route === "client_to_vendor" ? "the Client" : "Lisno Finance"}.`); await refreshVendorPaymentRequests(client); }} /> : null}
  </section>;
}

function RequestDialog({ selection, current, blocked, onClose, onRefresh, onSaved }: { selection: Selection; current: Selection | null; blocked: boolean; onClose: () => void; onRefresh: () => Promise<unknown>; onSaved: () => Promise<void> }) {
  const [milestoneId, setMilestoneId] = useState(selection.scope.nextPayments.find(next => next.canRequest)?.milestoneId ?? "");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(selection.scope.nextPayments.find(next => next.canRequest)?.dueDate ?? "");
  const [error, setError] = useState("");
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewed, setReviewed] = useState(selection);
  const keys = useRef(new Map<string, string>());
  const next = current?.scope.nextPayments.find(row => row.milestoneId === milestoneId);
  const stale = !current || JSON.stringify(current) !== JSON.stringify(reviewed);
  const recipient = vendorPaymentRecipient(selection.scope.route === "client_to_vendor" ? "client" : "finance");
  const mutation = useMutation({ mutationFn: async () => {
    if (blocked || stale || needsReview || !current || !next?.canRequest || next.availableToRequestPaise == null) throw new Error("Review the current payment balance before continuing.");
    const amountPaise = paymentPaise(amount);
    if (amountPaise <= 0 || amountPaise > next.availableToRequestPaise) throw new Error("Enter an amount within the available payment balance.");
    if (!dueDate) throw new Error("Choose the requested payment date.");
    const input = { orderId: current.order.orderId, orderRevisionId: current.order.orderRevisionId, orderLineId: current.scope.orderLineId, milestoneId, sourceDigest: current.order.sourceDigest, amountPaise, dueDate };
    const fingerprint = JSON.stringify(input); let key = keys.current.get(fingerprint);
    if (!key) { key = crypto.randomUUID(); keys.current.set(fingerprint, key); }
    return createVendorPaymentRequest(current.order.projectId, { ...input, idempotencyKey: key });
  }, onSuccess: onSaved, onError: error => { if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) setNeedsReview(true); } });
  return <Dialog title="Request next payment" eyebrow="Vendor payment" description={`${selection.scope.mainLineName} · ${selection.order.orderNumber}`} busy={mutation.isPending} onClose={onClose} className="vendor-payment-request-dialog vendor-payment-request-dialog--vendor">
    <form onSubmit={event => { event.preventDefault(); setError(""); try { paymentPaise(amount); mutation.mutate(); } catch (cause) { setError(paymentError(cause)); } }}>
      <p>Send this request to <strong>{recipient}</strong>.</p>
      <fieldset disabled={blocked || stale || needsReview || mutation.isPending}>
        <legend className="sr-only">Payment request details</legend>
        <label>Milestone<select value={milestoneId} onChange={event => { setMilestoneId(event.target.value); setAmount(""); setDueDate(current?.scope.nextPayments.find(row => row.milestoneId === event.target.value)?.dueDate ?? ""); }}>{(current ?? selection).scope.nextPayments.map(row => <option key={row.milestoneId} value={row.milestoneId} disabled={!row.canRequest}>{row.milestoneName}</option>)}</select></label>
        <p>Available to request: <strong>{money(next?.availableToRequestPaise)}</strong></p>
        <label>Request amount (₹)<input inputMode="decimal" required value={amount} onChange={event => setAmount(event.target.value)} placeholder={next?.availableToRequestPaise == null ? undefined : paymentRupees(next.availableToRequestPaise)} /></label>
        <label>Requested payment date<input type="date" required value={dueDate} onChange={event => setDueDate(event.target.value)} /></label>
        <Button type="submit" busy={mutation.isPending} disabled={!next?.canRequest}>Send to {recipient}</Button>
      </fieldset>
      {error || mutation.error ? <p role="alert">{error || paymentError(mutation.error)}</p> : null}
      {stale || needsReview ? <p role="alert">Payment details changed. Your draft is retained. Refresh and review the current amount before submitting.</p> : null}
      {stale || needsReview || blocked ? <Button variant="secondary" disabled={mutation.isPending} onClick={async () => { await onRefresh(); setNeedsReview(false); mutation.reset(); }}>Refresh payment details</Button> : null}
      {stale && current && !blocked ? <Button variant="secondary" onClick={() => { setReviewed(current); setNeedsReview(false); mutation.reset(); }}>I reviewed the latest balance</Button> : null}
    </form>
  </Dialog>;
}
