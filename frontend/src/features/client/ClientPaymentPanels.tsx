import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Field, Select } from "../../components/ui/Field";
import { Button } from "../../components/ui/Button";
import { formatPaise } from "../finance/financeFormat";
import { ClientPmcAwards } from "./ClientPmcAwards";
import { clientPmcAwardKeys, getClientPmcAwards, type ClientPmcAward } from "../procurement/procurementBasketApi";
import { getPmcPayments, pmcPaymentKeys, refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";
import { PaymentEditor, PaymentNavigationGuard, ReceiptFile } from "../pmc-payments/PmcPaymentsPanel";
import type { PmcClientOrderScope, PmcClientScope, PmcDirectPaymentOpportunity, PmcPaymentRequest, PmcScopeLine } from "../pmc-payments/pmcPaymentTypes";
import { PmcEstimatedVendorAmount, SignoffPaymentHistory } from "../workflow/SignoffPaymentPanel";
import "./clientPaymentPanels.css";

const accessLost = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const message = (error: unknown) => error instanceof Error ? error.message : "Payment information could not be loaded.";
type DraftState = (id: string, dirty: boolean, busy: boolean) => void;
type Group = { id: string; title: string; shared: boolean; unresolved: boolean; orders: PmcClientOrderScope[]; awards: ClientPmcAward[] };

export function groupClientPmcScope(scope: PmcClientScope | undefined, awards: ClientPmcAward[]): Group[] {
  const groups = new Map<string, Group>();
  const represented = new Set<string>();
  const groupFor = (lines: PmcScopeLine[] | undefined, fallback: string): Group => {
    const resolved = [...new Map((lines ?? []).filter(line => line.mainLineId).map(line => [line.mainLineId!, line])).values()];
    const unresolved = !lines?.length || lines.some(line => !line.mainLineId);
    const shared = !unresolved && resolved.length > 1;
    const id = !unresolved && resolved.length === 1 ? `line:${resolved[0].mainLineId}` : fallback;
    for (const line of resolved) represented.add(line.mainLineId!);
    let group = groups.get(id);
    if (!group) {
      const title = unresolved ? (lines?.map(line => line.mainLineName).filter(Boolean).join(" / ") || "Main Line unavailable") : resolved.map(line => line.mainLineName).join(" / ");
      group = { id, title, shared, unresolved, orders: [], awards: [] };
      groups.set(id, group);
    }
    return group;
  };
  const orderGroups = new Map<string, Group>();
  for (const order of scope?.orders ?? []) {
    const group = groupFor(order.scopeLines, `order:${order.orderId}`);
    group.orders.push(order); orderGroups.set(order.orderId, group);
  }
  for (const award of awards) {
    const linked = scope?.orders.find(order => order.awardId === award.id && (!award.issuedPurchaseOrderId || award.issuedPurchaseOrderId === order.orderId));
    const group = linked ? orderGroups.get(linked.orderId)! : groupFor(award.scopeLines, `award:${award.id}`);
    group.awards.push(award);
  }
  for (const line of scope?.approvedLines ?? []) {
    if (line.mainLineId && represented.has(line.mainLineId)) continue;
    groupFor([line], `source:${line.sourceLineItemKey}`);
  }
  return [...groups.values()];
}

export function ClientPaymentPanels({ projectId, showLisno }: { projectId: string; showLisno: boolean }) {
  const { user, authorization, reviewSession } = useAuth();
  const canReadPayments = user?.role === "client" && hasFrontendPermission(authorization, "pmc.payments.read");
  const canReadAwards = user?.role === "client" && hasFrontendPermission(authorization, "pmc.awards.read");
  return <div className="client-payment-panels">
    {user && (canReadPayments || canReadAwards) ? <ClientPmcWorkspace key={`${user.id}:${reviewSession?.id}:${projectId}:${canReadPayments}:${canReadAwards}`} projectId={projectId} actorId={user.id}
      estimateSummary={<PmcEstimatedVendorAmount projectId={projectId} />} canReadPayments={canReadPayments} canReadAwards={canReadAwards}
      canSubmit={hasFrontendPermission(authorization, "pmc.payments.submit")}
      canApprovePayment={hasFrontendPermission(authorization, "pmc.payments.approve")}
      canApproveAward={hasFrontendPermission(authorization, "pmc.awards.approve")} /> : null}
    {showLisno ? <details id="lisno-payments" className="ui-expansion-panel client-payment-panel client-execution-disclosure" open>
      <summary className="ui-expansion-trigger">Payments to Lisno</summary>
      <div className="client-payment-panel__body"><SignoffPaymentHistory projectId={projectId} lisnoCollection /></div>
    </details> : null}
  </div>;
}

export function ClientPmcWorkspace({ projectId, actorId, estimateSummary, canReadPayments = true, canReadAwards = true, canSubmit = true, canApprovePayment = true, canApproveAward = true }: {
  projectId: string; actorId: string; estimateSummary?: ReactNode; canReadPayments?: boolean; canReadAwards?: boolean; canSubmit?: boolean; canApprovePayment?: boolean; canApproveAward?: boolean;
}) {
  const client = useQueryClient();
  const location = useLocation();
  const [hash, setHash] = useState(location.hash);
  const [drafts, setDrafts] = useState<Record<string, { dirty: boolean; busy: boolean }>>({});
  const reportDraft = useCallback<DraftState>((id, dirty, busy) => setDrafts(previous => {
    if (previous[id]?.dirty === dirty && previous[id]?.busy === busy || !previous[id] && !dirty && !busy) return previous;
    const next = { ...previous }; if (dirty || busy) next[id] = { dirty, busy }; else delete next[id]; return next;
  }), []);
  const index = useQuery({ queryKey: [...pmcPaymentKeys, actorId, "client", projectId, "scope"], queryFn: ({ signal }) => getPmcPayments("client", projectId, 0, signal), enabled: canReadPayments, retry: false, refetchInterval: 60000 });
  const awards = useQuery({ queryKey: [...clientPmcAwardKeys, actorId, projectId], queryFn: ({ signal }) => getClientPmcAwards(projectId, signal), enabled: canReadAwards, retry: false, refetchInterval: 60000 });
  const groups = groupClientPmcScope(!canReadPayments || accessLost(index.error) ? undefined : index.data?.clientScope, !canReadAwards || accessLost(awards.error) ? [] : awards.data ?? []);
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => { setHash(location.hash); }, [location.hash]);
  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, []);
  const deepLinked = ["#pmc-awards", "#pmc-payments"].includes(hash);
  useEffect(() => { if (deepLinked && panel.current) panel.current.open = true; }, [deepLinked, hash]);
  const scope = index.data?.clientScope;
  const confirmedEmpty = canReadPayments && canReadAwards && index.isSuccess && awards.isSuccess &&
    scope?.sourceAvailable === true && scope.approvedLines.length === 0 && scope.orders.length === 0 &&
    index.data.total === 0 && index.data.items.length === 0 && index.data.opportunities.length === 0 &&
    (index.data.directOpportunities?.length ?? 0) === 0 && awards.data.length === 0;
  const hasDraft = Object.values(drafts).some(state => state.dirty || state.busy);
  const hideWorkspace = confirmedEmpty && !deepLinked && !hasDraft;
  const loading = canReadPayments && index.isPending || canReadAwards && awards.isPending;
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: pmcPaymentKeys }), client.invalidateQueries({ queryKey: clientPmcAwardKeys })]);
  return <><details ref={panel} id="pmc-payments" className="ui-expansion-panel client-payment-panel payment-workspace client-execution-disclosure" open hidden={hideWorkspace}>
    <summary className="ui-expansion-trigger">PMC vendor payments</summary>
    <div className="client-payment-panel__body" id="pmc-awards">
      {groups.length > 0 ? estimateSummary : null}
      <div className="payment-section-head">{groups.length > 0 ? <p>Pay vendors against their awarded orders. PMC fees are paid to Lisno.</p> : null}<Button size="compact" variant="secondary" disabled={index.isFetching || awards.isFetching} onClick={() => void refresh()}>Refresh PMC details</Button></div>
      {loading ? <p role="status">Loading PMC payments…</p> : null}
      {canReadPayments && index.isError ? <p role="alert">{accessLost(index.error) ? "Payment information is no longer available to your account." : message(index.error)} Refresh before taking payment actions.</p> : null}
      {canReadAwards && awards.isError ? <p role="alert">{accessLost(awards.error) ? "Award information is no longer available to your account." : message(awards.error)} Refresh before taking award actions.</p> : null}
      {canReadPayments && index.data && !index.data.clientScope ? <p role="status">PMC item grouping is unavailable. Refresh to load the current payment information.</p> : null}
      {canReadPayments && index.data?.clientScope?.sourceAvailable === false ? <p role="status">The current approved PMC scope is unavailable. Existing orders are shown below.</p> : null}
      {confirmedEmpty ? <p>No PMC items or vendor payments for this project.</p> : null}
      {!groups.length && !loading && !index.isError && !awards.isError && (!canReadPayments || !canReadAwards) ? <p role="status">Some PMC details are unavailable with your current access.</p> : null}
      {!groups.length && !loading && !index.isError && scope?.sourceAvailable && index.data && index.data.total > 0 ? <p role="status">PMC payment records are available, but their work-order details could not be loaded. Refresh PMC details.</p> : null}
      {groups.map(group => <details key={group.id} className="pmc-payments__request client-payment-main-line client-execution-disclosure" open>
        <summary><strong>{group.shared ? "Shared order · " : ""}{group.title}</strong><span>{[...new Set([...group.orders.map(order => order.vendorName), ...group.awards.map(award => award.proposal.vendorName)])].join(", ") || "Awaiting vendor selection"}</span></summary>
        <div className="pmc-payments__request-body">
          {group.unresolved ? <p>Main Line linkage is unavailable; use the order or proposal below to identify this payment.</p> : null}
          {group.shared ? <p>This order covers the Main Lines listed above. Its payments are recorded once here.</p> : null}
          {!group.orders.length && !group.awards.length ? <p>Awaiting vendor selection. No payment is requested yet.</p> : null}
          {group.awards.map(award => <ClientPmcAwards key={award.id} projectId={projectId} actorId={actorId} awardId={award.id} contextLabel={`${group.title}, proposal ${award.proposal.revision}${award.issuedPurchaseOrderId ? `, order ${award.issuedPurchaseOrderId}` : ""}`} embedded disabled={!canApproveAward || awards.isError || awards.isFetching} />)}
          {canReadPayments && group.orders.map(order => <ClientOrderPayments key={order.orderId} projectId={projectId} actorId={actorId} order={order}
            disabled={!canSubmit || index.isError || index.isFetching} approvalDisabled={!canApprovePayment || index.isError || index.isFetching} reportDraft={reportDraft} />)}
        </div>
      </details>)}
    </div>
  </details><PaymentNavigationGuard dirty={Object.values(drafts).some(state => state.dirty)} busy={Object.values(drafts).some(state => state.busy)} /></>;
}

function ClientOrderPayments({ projectId, actorId, order, disabled, approvalDisabled, reportDraft }: {
  projectId: string; actorId: string; order: PmcClientOrderScope; disabled: boolean; approvalDisabled: boolean; reportDraft: DraftState;
}) {
  const query = useInfiniteQuery({ queryKey: [...pmcPaymentKeys, actorId, "client", projectId, "order", order.orderId], initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getPmcPayments("client", projectId, pageParam, signal, order.orderId),
    getNextPageParam: page => page.offset + page.limit < page.total ? page.offset + page.limit : undefined,
    retry: false, refetchInterval: 60000 });
  const requests = [...new Map(query.data?.pages.flatMap(page => page.items).map(request => [request.id, request]) ?? []).values()];
  const directOpportunities = query.data?.pages[0]?.directOpportunities;
  const summary = !query.isError ? query.data?.pages[0]?.clientScope?.orders.find(row => row.orderId === order.orderId)?.paymentSummary : undefined;
  const amount = (value: number | null | undefined) => value != null ? formatPaise(value) : "Unavailable";
  const nextDate = summary?.status !== "available" ? "Unavailable" : summary.nextPayableStatus === "fully_paid" ? "Fully paid" : summary.nextPayableStatus === "not_scheduled" ? "Not scheduled" : summary.nextPayableStatus === "scheduled" && summary.nextPayableDate ? summary.nextPayableDate : "Unavailable";
  const [directDrafts, setDirectDrafts] = useState<Record<string, boolean>>({});
  const reportDirectDraft = useCallback((milestoneId: string, active: boolean) => setDirectDrafts(previous => previous[milestoneId] === active ? previous : { ...previous, [milestoneId]: active }), []);
  return <section className="client-payment-order" aria-label={`Payments for ${order.orderNumber}, ${order.vendorName}`}>
    <h4>{order.orderNumber} · Payable to {order.vendorName}</h4>
    {query.isPending ? <p role="status">Loading order payments…</p> : null}
    {!query.isPending && !accessLost(query.error) ? <>
      <dl className="payment-totals client-payment-order__totals" aria-label={`Work-order summary for ${order.orderNumber}`}>
        <div><dt>Approved awarded amount</dt><dd>{amount(summary?.awardedAmountPaise)}</dd></div>
        <div><dt>Paid amount</dt><dd>{amount(summary?.paidPaise)}</dd></div>
        <div><dt>Pending balance</dt><dd>{amount(summary?.balancePaise)}</dd></div>
        <div><dt>Next payable date</dt><dd>{nextDate}</dd></div>
      </dl>
      {summary?.status === "available" && summary.pendingAcknowledgementPaise != null && summary.pendingAcknowledgementPaise > 0 ? <p className="client-payment-order__pending">Awaiting vendor acknowledgement: <strong>{formatPaise(summary.pendingAcknowledgementPaise)}</strong></p> : null}
    </> : null}
    {query.isError ? <p role="alert">{message(query.error)} <Button variant="secondary" size="compact" onClick={() => void query.refetch()}>Retry order payments</Button></p> : null}
    {!query.isPending && !query.isError && !requests.length && !directOpportunities?.length ? <p>Payment entry is unavailable for this order. Refresh to load its approved payment schedule.</p> : null}
    {!accessLost(query.error) && directOpportunities ? <ClientDirectOrderPayment projectId={projectId} order={order} opportunities={directOpportunities}
      blocked={disabled || query.isError || query.isFetching} onRefresh={() => query.refetch()} reportDraft={reportDraft} reportDirectDraft={reportDirectDraft} /> : null}
    {!accessLost(query.error) ? requests.map(request => <ClientRequestPayment key={request.id} request={request} blocked={disabled || query.isError || query.isFetching}
      approvalBlocked={approvalDisabled || query.isError || query.isFetching} suppressReceipt={Boolean(directDrafts[request.milestoneId])} onRefresh={() => query.refetch()} reportDraft={reportDraft} />) : null}
    {query.hasNextPage ? <Button variant="secondary" size="compact" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>Load more payments for {order.orderNumber}</Button> : null}
  </section>;
}

function ClientDirectOrderPayment({ projectId, order, opportunities, blocked, onRefresh, reportDraft, reportDirectDraft }: {
  projectId: string; order: PmcClientOrderScope; opportunities: PmcDirectPaymentOpportunity[]; blocked: boolean;
  onRefresh: () => Promise<unknown>; reportDraft: DraftState; reportDirectDraft: (milestoneId: string, active: boolean) => void;
}) {
  const id = useId();
  const client = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState("");
  const [retained, setRetained] = useState<Record<string, PmcDirectPaymentOpportunity>>({});
  // The complete server-provided opportunities identify new contexts; request pages may be partial.
  const availableChoices = opportunities.filter(row => row.orderId === order.orderId && row.requestId === null);
  const choices = [...availableChoices, ...Object.values(retained).filter(row => !availableChoices.some(current => current.milestoneId === row.milestoneId))];
  const retainDraft = useCallback((opportunity: PmcDirectPaymentOpportunity, dirty: boolean, busy: boolean) => {
    reportDraft(`direct:${opportunity.orderId}:${opportunity.milestoneId}`, dirty, busy);
    reportDirectDraft(opportunity.milestoneId, dirty || busy);
    setRetained(previous => {
      if (dirty || busy) return previous[opportunity.milestoneId] ? previous : { ...previous, [opportunity.milestoneId]: opportunity };
      if (!previous[opportunity.milestoneId]) return previous;
      const next = { ...previous }; delete next[opportunity.milestoneId]; return next;
    });
  }, [reportDraft, reportDirectDraft]);
  const selectedId = choices.some(row => row.milestoneId === selected) ? selected : choices[0]?.milestoneId;
  return <>
    {notice ? <p role="status">{notice}</p> : null}
    {choices.length ? <div className="client-payment-direct">
      <Field id={`${id}-milestone`} label="Payment milestone" required>{control => <Select {...control} value={selectedId ?? ""} disabled={blocked} onChange={event => setSelected(event.target.value)}>
        {choices.map(row => <option key={row.milestoneId} value={row.milestoneId}>{row.milestoneName}</option>)}
      </Select>}</Field>
      {choices.map(row => { const current = opportunities.find(item => item.milestoneId === row.milestoneId); return <div key={row.milestoneId} hidden={row.milestoneId !== selectedId}>
        <p>Available to pay: <strong>{current ? formatPaise(current.availableToSubmitPaise) : "Unavailable"}</strong></p>
        {current?.availableToSubmitPaise === 0 ? <p>No further payment can be submitted for this milestone. Review its receipt acknowledgement below.</p> : null}
        {current?.blockers.map((blocker, index) => <p key={`${blocker.code}:${index}`} role="status">{blocker.message}</p>)}
        <DirectMilestoneEditor projectId={projectId} opportunity={row} currentOpportunity={current} blocked={blocked} onRefresh={onRefresh} retainDraft={retainDraft}
          onSaved={async () => { setNotice("Receipt submitted. Awaiting vendor acknowledgement."); await refreshPmcPayments(client); }} />
      </div>; })}
    </div> : null}
  </>;
}

function DirectMilestoneEditor({ projectId, opportunity, currentOpportunity, blocked, onRefresh, retainDraft, onSaved }: {
  projectId: string; opportunity: PmcDirectPaymentOpportunity; currentOpportunity?: PmcDirectPaymentOpportunity; blocked: boolean; onRefresh: () => Promise<unknown>;
  retainDraft: (opportunity: PmcDirectPaymentOpportunity, dirty: boolean, busy: boolean) => void; onSaved: () => Promise<void>;
}) {
  const [reset, setReset] = useState(0);
  const initial = useRef(opportunity);
  const stateChange = useCallback((dirty: boolean, busy: boolean) => retainDraft(initial.current, dirty, busy), [retainDraft]);
  return <PaymentEditor key={reset} inline selection={{ kind: "direct_receipt", opportunity }} currentDirectOpportunity={currentOpportunity} projectId={projectId}
    blocked={blocked} onRefresh={onRefresh} onStateChange={stateChange} onClose={() => setReset(value => value + 1)}
    onSaved={async () => { setReset(value => value + 1); await onSaved(); }} />;
}

function ClientRequestPayment({ request, blocked, approvalBlocked, suppressReceipt = false, onRefresh, reportDraft }: {
  request: PmcPaymentRequest; blocked: boolean; approvalBlocked: boolean; suppressReceipt?: boolean; onRefresh: () => Promise<unknown>; reportDraft: DraftState;
}) {
  const client = useQueryClient();
  const [selection, setSelection] = useState<{ kind: "receipt"; request: PmcPaymentRequest } | { kind: "decision"; request: PmcPaymentRequest; decision: "approve" | "reject" }>();
  const [notice, setNotice] = useState("");
  const stateChange = useCallback((dirty: boolean, busy: boolean) => reportDraft(request.id, dirty, busy), [reportDraft, request.id]);
  const context = `${request.milestoneName}, ${request.orderNumber}, revision ${request.orderRevisionId}`;
  return <details className="pmc-payments__request client-execution-disclosure" open aria-label={context}>
    <summary><strong>{request.milestoneName}</strong><span>{request.approvalStatus === "pending" ? "Awaiting client approval" : request.approvalStatus === "rejected" ? "Rejected by client" : request.status === "acknowledged" ? "Acknowledged by vendor" : request.pendingPaise > 0 ? "Awaiting vendor acknowledgement" : request.status === "partially_paid" ? "Partially paid" : "Awaiting payment"}</span></summary>
    <div className="pmc-payments__request-body">
      <p>Recipient: {request.vendorName} · Due {request.dueDate}</p>
      <p>{request.itemNames.join(", ")}</p>
      <dl className="payment-totals"><div><dt>Requested</dt><dd>{formatPaise(request.amountPaise)}</dd></div><div><dt>Awaiting acknowledgement</dt><dd>{formatPaise(request.pendingPaise)}</dd></div><div><dt>Confirmed paid</dt><dd>{formatPaise(request.paidPaise)}</dd></div><div><dt>Milestone balance</dt><dd>{formatPaise(request.remainingPaise)}</dd></div></dl>
      <p>Client approval: {request.approvalStatus}{request.clientDecision ? ` · ${new Date(request.clientDecision.decidedAt).toLocaleString("en-IN")}` : ""}</p>
      {request.clientDecision?.reason ? <p>Client note: {request.clientDecision.reason}</p> : null}
      {request.blockers.map((blocker, index) => <p key={`${blocker.code}:${index}`} role="status">{blocker.message}</p>)}
      {notice ? <p role="status">{notice}</p> : null}
      <div className="payment-actions">
        {request.canApprove ? <Button size="compact" disabled={approvalBlocked || Boolean(selection)} aria-label={`Approve ${context}`} onClick={() => setSelection({ kind: "decision", request, decision: "approve" })}>Approve payment request</Button> : null}
        {request.canReject ? <Button size="compact" variant="secondary" disabled={approvalBlocked || Boolean(selection)} aria-label={`Reject ${context}`} onClick={() => setSelection({ kind: "decision", request, decision: "reject" })}>Reject payment request</Button> : null}
        {request.canSubmit && !selection && !suppressReceipt ? <Button size="compact" disabled={blocked} aria-label={`Submit receipt for ${context}`} onClick={() => setSelection({ kind: "receipt", request })}>Submit payment receipt</Button> : null}
      </div>
      {selection ? <PaymentEditor inline selection={selection} currentRequest={request} blocked={selection.kind === "decision" ? approvalBlocked : blocked} onStateChange={stateChange} onClose={() => setSelection(undefined)} onRefresh={onRefresh} onSaved={async () => { setSelection(undefined); setNotice(selection.kind === "receipt" ? "Receipt submitted. Awaiting vendor acknowledgement." : "Payment decision saved."); await refreshPmcPayments(client); }} /> : null}
      <h5>Transaction receipts</h5>
      {request.receipts.length ? <ul className="pmc-payments__receipts">{request.receipts.map(receipt => <li key={receipt.id}><div><strong>{formatPaise(receipt.amountPaise)}</strong><span>{receipt.paidOn} · {receipt.reference}</span><span>{receipt.acknowledgedAt ? `Acknowledged by vendor ${new Date(receipt.acknowledgedAt).toLocaleString("en-IN")}` : "Awaiting vendor acknowledgement"}</span></div><ReceiptFile projectId={request.projectId} receipt={receipt} disabled={blocked} /></li>)}</ul> : <p>No transaction receipts submitted yet.</p>}
    </div>
  </details>;
}
