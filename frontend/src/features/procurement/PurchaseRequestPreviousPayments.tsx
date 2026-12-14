import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { formatPaise } from "../finance/financeFormat";
import { ReadEvidence } from "./lifecycle/LifecycleShared";
import { lifecycleApi, lifecycleKeys, type PaymentOrder, type PaymentTransactionHistory } from "./lifecycle/lifecycleApi";
import { paymentLabel } from "./lifecycle/paymentValues";
import "./purchaseRequestPreviousPayments.css";

interface Props {
  projectId: string;
  orderId: string;
  vendorId: string;
  actorId: string;
  audience: "admin" | "finance";
  showUpcoming?: boolean;
}
const PAGE_SIZE = 10;
const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);

export function PurchaseRequestPreviousPayments(props: Props) {
  return <PreviousPayments key={`${props.actorId}:${props.audience}:${props.projectId}:${props.orderId}:${props.vendorId}`} {...props} />;
}

function PreviousPayments({ projectId, orderId, vendorId, actorId, audience, showUpcoming = false }: Props) {
  const [offset, setOffset] = useState(0);
  const api = lifecycleApi(projectId, audience);
  const enabled = Boolean(projectId && orderId && vendorId && actorId);
  const orderQuery = useQuery({
    queryKey: lifecycleKeys.view(actorId, projectId, audience, "previous-payments-order", { orderId, vendorId }),
    queryFn: () => api.payments({ orderId, vendorId, limit: 1 }), enabled, retry: false,
  });
  const history = useQuery({
    queryKey: lifecycleKeys.view(actorId, projectId, audience, "previous-payments", { orderId, vendorId, offset, limit: PAGE_SIZE }),
    queryFn: () => api.paymentHistory({ orderId, vendorId, offset, limit: PAGE_SIZE }), enabled, retry: false,
  });
  const retry = () => { void orderQuery.refetch(); void history.refetch(); };
  if (!enabled || denied(orderQuery.error) || denied(history.error)) return <p role="alert">Previous payments are unavailable to your account.</p>;
  if (orderQuery.isError || history.isError) return <div role="alert">Previous payments could not be loaded. <Button variant="secondary" onClick={retry} disabled={orderQuery.isFetching || history.isFetching}>Retry previous payments</Button></div>;
  const page = history.data;
  const orders = orderQuery.data;
  if (!page || !orders) return <p role="status">Loading previous payments…</p>;
  const order = orders.items[0];
  if (orders.projectId !== projectId || orders.items.length !== 1 || !order || order.id !== orderId || order.projectId !== projectId || order.vendorId !== vendorId || page.projectId !== projectId || page.items.some(row => row.orderId !== orderId || row.vendorId !== vendorId)) {
    return <div role="alert">Previous payments do not match this request. <Button variant="secondary" onClick={retry} disabled={orderQuery.isFetching || history.isFetching}>Retry previous payments</Button></div>;
  }
  if (!showUpcoming && !page.items.length && page.total === 0) return null;
  const title = showUpcoming ? "Completed payments" : "Previous payments";
  const upcoming = order.milestones.filter(milestone => milestone.contractGrossPaise > 0 && milestone.scheduledRemainingPaise !== 0);
  const busy = history.isFetching || orderQuery.isFetching;
  return <>
    {page.total > 0 || page.items.length > 0 || offset > 0 ? <section className="request-previous-payments" aria-label={title} aria-busy={busy}>
    <h3>{title}</h3>
    {page.items.length ? <div className="request-previous-payments__scroll" tabIndex={0} role="region" aria-label={`${title} table`}>
      <table>
        <caption className="request-previous-payments__caption">{title}</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Milestone</th><th scope="col">Amount</th><th scope="col">Mode</th><th scope="col">Transaction reference</th><th scope="col">Status</th><th scope="col">Receipt</th></tr></thead>
        <tbody>{page.items.map(row => <PaymentRow key={row.id} row={row} order={order} projectId={projectId} actorId={actorId} audience={audience} />)}</tbody>
      </table>
    </div> : <p>No payments on this page.</p>}
    {page.total > PAGE_SIZE || offset > 0 ? <nav className="request-previous-payments__pages" aria-label="Previous payment pages">
      <Button variant="secondary" disabled={offset === 0 || busy} onClick={() => setOffset(current => Math.max(0, current - PAGE_SIZE))}>Previous payments page</Button>
      <span>{page.items.length ? offset + 1 : 0}–{Math.min(offset + page.items.length, page.total)} of {page.total}</span>
      <Button variant="secondary" disabled={offset + PAGE_SIZE >= page.total || busy} onClick={() => setOffset(current => current + PAGE_SIZE)}>Next payments page</Button>
    </nav> : null}
  </section> : null}
  {showUpcoming && upcoming.length ? <section className="request-previous-payments" aria-label="Upcoming payments" aria-busy={busy}>
    <h3>Upcoming payments</h3>
    <div className="request-previous-payments__scroll" tabIndex={0} role="region" aria-label="Upcoming payments table"><table>
      <caption className="request-previous-payments__caption">Upcoming payments</caption>
      <thead><tr><th scope="col">Phase</th><th scope="col">Schedule %</th><th scope="col">Remaining amount</th><th scope="col">Planned date</th></tr></thead>
      <tbody>{upcoming.map(milestone => <tr key={milestone.id}><th scope="row">{milestone.name}</th><td>{milestone.basisPoints == null ? "Not recorded" : `${milestone.basisPoints / 100}%`}</td><td>{milestone.scheduledRemainingPaise == null ? "Not yet confirmed" : formatPaise(milestone.scheduledRemainingPaise)}</td><td>{milestone.dueDate ?? "Not scheduled"}</td></tr>)}</tbody>
    </table></div>
  </section> : null}
  </>;
}

function PaymentRow({ row, order, projectId, actorId, audience }: Pick<Props, "projectId" | "actorId" | "audience"> & { row: PaymentTransactionHistory; order: PaymentOrder }) {
  const date = row.kind === "payment" ? row.paidAt : row.recordedAt;
  const status = row.kind === "reversal" ? "Reversal recorded" : row.kind === "opening_reconciliation" ? order.openingReconciliation?.id && order.openingReconciliation.id !== row.id ? "Superseded opening balance" : "Opening balance recorded" : row.reversed ? "Reversed" : "Payment recorded";
  return <tr>
    <td>{date ? <time dateTime={date}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: order.timezone }).format(new Date(date))}</time> : "Not recorded"}{row.kind !== "payment" ? <small>Recorded date</small> : null}</td>
    <th scope="row">{row.allocations.map((allocation, index) => <span className="request-previous-payments__allocation" key={`${allocation.milestoneId}:${index}`}>{order.milestones.find(milestone => milestone.id === allocation.milestoneId)?.name ?? "Historical milestone"}{row.allocations.length > 1 ? ` · ${formatPaise(allocation.amountPaise)}` : ""}</span>)}</th>
    <td className="request-previous-payments__amount">{formatPaise(row.amountPaise)}</td>
    <td>{row.method ? paymentLabel(row.method) : "Not applicable"}</td>
    <td>{row.reference ?? "Not applicable"}</td>
    <td>{status}</td>
    <td className="request-previous-payments__receipts">{row.evidenceIds.length ? <ReadEvidence projectId={projectId} actorId={actorId} audience={audience} entityId={row.id} purpose="payment" ids={row.evidenceIds} /> : "Not recorded"}</td>
  </tr>;
}
