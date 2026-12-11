import { Fragment, useId, useState } from "react";
import { Button } from "../../components/ui/Button";
import { formatPaise } from "../finance/financeFormat";
import { vendorPaymentRecipient, vendorRequestStatus, type VendorIssuedPaymentLine, type VendorPaymentBlocker, type VendorPaymentOrder, type VendorPaymentRequest, type VendorPaymentScope } from "./vendorPaymentRequestsApi";

import { VendorExecutionIcon } from "./VendorExecutionIcon";
import { completePaymentSum as completeSum, distinctPaymentOrders } from "./vendorAwardPaymentPresentation";

export interface PaymentSelection { order: VendorPaymentOrder; scope: VendorPaymentScope; }
interface DisplayLine { issued: VendorIssuedPaymentLine; scope?: VendorPaymentScope; }
interface MainLineGroup { key: string; name: string; lines: DisplayLine[]; }

export function PaymentAmount({ value }: { value: number | null | undefined }) {
  return value == null ? <span aria-label="Amount unavailable; payment details need review" title="Amount unavailable; payment details need review">–</span> : <>{formatPaise(value)}</>;
}

function Amounts({ total, paid, balance }: { total: number | null; paid: number | null; balance: number | null }) {
  return <span className="vendor-award-payments__amounts">
    <span>Total <strong><PaymentAmount value={total} /></strong></span>
    <span>Paid <strong><PaymentAmount value={paid} /></strong></span>
    <span>Balance <strong><PaymentAmount value={balance} /></strong></span>
  </span>;
}

// A group is display-only. Its exact issued lines remain the request targets.
function mainLineGroups(order: VendorPaymentOrder): MainLineGroup[] {
  const groups = new Map<string, MainLineGroup>();
  if (!order.awardAvailable) return [];
  for (const issued of order.issuedLines ?? []) {
    const key = issued.mainLineId ? `main:${issued.mainLineId}` : `issued:${issued.orderLineId}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: issued.mainLineName || `${issued.itemName} (issued item)`, lines: [] };
      groups.set(key, group);
    }
    group.lines.push({ issued, scope: order.scopes.find(scope => scope.orderLineId === issued.orderLineId) });
  }
  return [...groups.values()];
}

function orderStatus(order: VendorPaymentOrder) {
  if (order.projectStatus === "completed") return "Completed · Payments read-only";
  if (!order.awardAvailable || !order.sourceAvailable || order.paidPaise == null || order.balancePaise == null || order.unallocatedPaidPaise > 0) return "Payment details need review by Lisno.";
  return null;
}

function uniqueReasons(blockers: VendorPaymentBlocker[], completed: boolean) {
  return [...new Set(blockers.filter(item => !completed || !["VENDOR_REQUEST_DESIGN_SIGNOFF", "VENDOR_REQUEST_PROJECT_CLOSED"].includes(item.code)).map(item => item.message))];
}

export function AwardedPaymentProjects({ orders, requests, disabled, onRequest }: {
  orders: VendorPaymentOrder[]; requests: VendorPaymentRequest[]; disabled: boolean; onRequest: (selection: PaymentSelection) => void;
}) {
  const projects = new Map<string, { name: string; orders: VendorPaymentOrder[] }>();
  for (const order of distinctPaymentOrders(orders)) {
    const project = projects.get(order.projectId) ?? { name: order.projectName, orders: [] };
    project.orders.push(order); projects.set(order.projectId, project);
  }
  return <>{[...projects].map(([projectId, project]) => <details className="vendor-award-payments__project vendor-award-payments__disclosure" key={projectId}>
    <summary>
      <VendorExecutionIcon name="chevron" className="vendor-award-payments__project-chevron" />
      <span className="vendor-award-payments__project-name"><strong>{project.name}</strong>{project.orders.length === 1 ? <span>{project.orders[0]!.orderNumber}</span> : null}</span>
      <span className="vendor-award-payments__count">{project.orders.length} work {project.orders.length === 1 ? "order" : "orders"}</span>
      <Amounts total={completeSum(project.orders.map(order => order.awardAvailable ? order.approvedTotalPaise : null))} paid={completeSum(project.orders.map(order => order.paidPaise))} balance={completeSum(project.orders.map(order => order.awardAvailable ? order.balancePaise : null))} />
    </summary>
    <div className="vendor-award-payments__children">
      <table className="vendor-award-payments__orders"><caption className="sr-only">Work orders for {project.name}</caption><thead><tr><th scope="col">#</th><th scope="col">Work order</th><th scope="col">Total</th><th scope="col">Paid</th><th scope="col">Balance</th><th scope="col">Action</th></tr></thead>
        <tbody>{project.orders.map((order, index) => <AwardedOrder key={order.orderId} number={index + 1} order={order} requests={requests.filter(request => request.projectId === projectId && request.orderId === order.orderId)} disabled={disabled} onRequest={onRequest} />)}</tbody>
      </table>
    </div>
  </details>)}</>;
}

function AwardedOrder({ number, order, requests, disabled, onRequest }: {
  number: number; order: VendorPaymentOrder; requests: VendorPaymentRequest[]; disabled: boolean; onRequest: (selection: PaymentSelection) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const groups = mainLineGroups(order);
  const status = orderStatus(order);
  const reasons = uniqueReasons(order.blockers, order.projectStatus === "completed");
  const earlierRequests = requests.filter(request => !groups.some(group => group.lines.some(line => line.issued.orderLineId === request.orderLineId)));
  const hasDetails = reasons.length > 0 || order.authorizedNetPaise != null || order.unallocatedPaidPaise > 0 || earlierRequests.length > 0;
  return <Fragment>
    <tr className="vendor-award-payments__order-row">
      <td className="vendor-award-payments__order-number">{number}</td><th scope="row">{order.orderNumber}</th>
      <td><span className="vendor-award-payments__cell-label" aria-hidden="true">Total</span><PaymentAmount value={order.awardAvailable ? order.approvedTotalPaise : null} /></td>
      <td><span className="vendor-award-payments__cell-label" aria-hidden="true">Paid</span><PaymentAmount value={order.paidPaise} /></td>
      <td><span className="vendor-award-payments__cell-label" aria-hidden="true">Balance</span><PaymentAmount value={order.awardAvailable ? order.balancePaise : null} /></td>
      <td className="vendor-award-payments__order-action"><Button variant="secondary" size="compact" aria-expanded={expanded} aria-controls={contentId} aria-label={`${expanded ? "Hide" : "View"} details for work order ${order.orderNumber}`} onClick={() => setExpanded(value => !value)}><VendorExecutionIcon name="eye" />{expanded ? "Hide Details" : "View Details"}</Button></td>
    </tr>
    <tr className="vendor-award-payments__order-content" hidden={!expanded}><td colSpan={6}>
      <div id={contentId} role="region" aria-label={`Work order ${order.orderNumber}`} className="vendor-award-payments__order vendor-award-payments__body">
        {status ? <p className="vendor-award-payments__hint">{status}</p> : null}
        {groups.map(group => <AwardedMainLine key={group.key} group={group} order={order} requests={requests.filter(request => group.lines.some(line => line.issued.orderLineId === request.orderLineId))} disabled={disabled} inheritedStatus={status} onRequest={onRequest} />)}
        {hasDetails ? <details className="vendor-award-payments__payment-details"><summary>Payment details for {order.orderNumber}</summary><div className="vendor-award-payments__body">
          {order.authorizedNetPaise != null ? <p className="vendor-award-payments__hint">Finance authorized net <PaymentAmount value={order.authorizedNetPaise} /> · Withholding <PaymentAmount value={order.withholdingPaise} /> · Authorized remaining <PaymentAmount value={order.authorizedRemainingPaise} /></p> : null}
          {order.unallocatedPaidPaise > 0 ? <p>Earlier payments of {formatPaise(order.unallocatedPaidPaise)} need Main Line allocation review.</p> : null}
          {reasons.map(reason => <p className="vendor-award-payments__hint" key={reason}>{reason}</p>)}
          {earlierRequests.length ? <RequestHistory requests={earlierRequests} /> : null}
        </div></details> : null}
      </div>
    </td></tr>
  </Fragment>;
}

function AwardedMainLine({ group, order, requests, disabled, inheritedStatus, onRequest }: {
  group: MainLineGroup; order: VendorPaymentOrder; requests: VendorPaymentRequest[]; disabled: boolean; inheritedStatus: string | null; onRequest: (selection: PaymentSelection) => void;
}) {
  const workItemId = useId();
  const [selectedLineId, setSelectedLineId] = useState("");
  const line = group.lines.length === 1 ? group.lines[0] : group.lines.find(row => row.issued.orderLineId === selectedLineId);
  const scope = line?.scope;
  const next = scope?.nextPayments.find(payment => payment.canRequest && payment.availableToRequestPaise != null && payment.availableToRequestPaise > 0);
  const completed = order.projectStatus === "completed";
  const eligible = Boolean(line?.issued.mainLineId) && !completed && order.awardAvailable && order.sourceAvailable && scope?.attributionAvailable && Boolean(next);
  const review = group.lines.some(row => !row.issued.mainLineId || !row.scope?.attributionAvailable);
  const pendingReceipt = completeSum(group.lines.map(row => row.scope?.pendingReceiptPaise));
  const outstanding = completeSum(group.lines.map(row => row.scope?.requestedOutstandingPaise));
  const status = inheritedStatus ? null : review ? "Payment details need review by Lisno." : pendingReceipt != null && pendingReceipt > 0 ? "Receipt acknowledgement pending" : requests.some(request => request.approvalStatus === "pending") ? "Awaiting payment approval" : null;
  const reasons = uniqueReasons(group.lines.flatMap(row => row.scope?.nextPayments.flatMap(payment => payment.blockers) ?? []), completed);
  const requestLabel = `Request next payment for ${group.name} · ${order.orderNumber}`;
  return <details className="vendor-award-payments__scope vendor-award-payments__disclosure">
    <summary><strong>{group.name}</strong><Amounts total={completeSum(group.lines.map(row => row.issued.approvedTotalPaise))} paid={completeSum(group.lines.map(row => row.scope?.paidPaise))} balance={completeSum(group.lines.map(row => row.scope?.balancePaise))} /></summary>
    <div className="vendor-award-payments__body">
      {group.lines.length > 1 ? <label className="vendor-award-payments__work-item" htmlFor={workItemId}>Work item<select id={workItemId} value={selectedLineId} onChange={event => setSelectedLineId(event.target.value)}><option value="">Select work item</option>{group.lines.map((row, index) => <option key={row.issued.orderLineId} value={row.issued.orderLineId}>{index + 1}. {row.issued.itemName}{row.issued.roomName ? ` · ${row.issued.roomName}` : ""}</option>)}</select></label> : null}
      {status ? <p className="vendor-award-payments__hint">{status}</p> : null}
      <div className="vendor-award-payments__head">
        <p>Next payment: <strong>{eligible ? <PaymentAmount value={next?.availableToRequestPaise} /> : !line ? "Select work item" : "Not available yet"}</strong>{eligible && next ? ` · ${next.milestoneName}` : ""}{scope ? <span className="vendor-award-payments__recipient">To {vendorPaymentRecipient(scope.route === "client_to_vendor" ? "client" : "finance")}</span> : null}</p>
        <Button size="compact" aria-label={requestLabel} disabled={disabled || !eligible} onClick={() => { if (scope && eligible) onRequest({ order, scope }); }}>Request next payment</Button>
      </div>
      {pendingReceipt != null && pendingReceipt > 0 ? <p className="vendor-award-payments__hint">Receipt pending: {formatPaise(pendingReceipt)}</p> : null}
      {outstanding != null && outstanding > 0 ? <p className="vendor-award-payments__hint">Already requested: {formatPaise(outstanding)}</p> : null}
      {group.lines.some(row => row.scope?.nextPayments.length) || reasons.length || requests.length ? <details className="vendor-award-payments__payment-details"><summary>Payment details</summary><div className="vendor-award-payments__body">
        <dl className="vendor-award-payments__milestones">{group.lines.flatMap(row => (row.scope?.nextPayments ?? []).map(payment => <div key={`${row.issued.orderLineId}:${payment.milestoneId}`}><dt>{group.lines.length > 1 ? `${row.issued.itemName}${row.issued.roomName ? ` · ${row.issued.roomName}` : ""} · ` : ""}{payment.milestoneName}</dt><dd>Available to request: <PaymentAmount value={payment.availableToRequestPaise} />{payment.dueDate ? ` · Due ${payment.dueDate}` : ""}</dd>{payment.authorizedNetPaise != null && payment.authorizedNetPaise !== payment.issuedBudgetPaise ? <dd>Issued {formatPaise(payment.issuedBudgetPaise)} · Authorized net {formatPaise(payment.authorizedNetPaise)}. Withholding or authorization differences are not available for payment.</dd> : null}</div>))}</dl>
        {reasons.map(reason => <p className="vendor-award-payments__hint" key={reason}>{reason}</p>)}
        {requests.length ? <RequestHistory requests={requests} /> : null}
      </div></details> : null}
    </div>
  </details>;
}

export function RequestHistory({ requests }: { requests: VendorPaymentRequest[] }) {
  return <details className="vendor-award-payments__history"><summary>Request history ({requests.length})</summary><ul>{requests.map(request => <li key={request.id}><strong>{request.milestoneName} · {formatPaise(request.amountPaise)}</strong><span>{vendorRequestStatus[request.status]} · {vendorPaymentRecipient(request.recipient)}</span><span>Paid {formatPaise(request.paidPaise)} · Remaining {formatPaise(request.remainingPaise)}</span></li>)}</ul></details>;
}
