import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Textarea } from "../../components/ui/Field";
import { formatPaise } from "../finance/financeFormat";
import { refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";
import { clientPmcAwardKeys, decideClientPmcAward, getClientPmcAwards, type ClientPmcAward } from "../procurement/procurementBasketApi";
import "../procurement/lifecycle/payment.css";
import "../pmc-payments/pmcPayments.css";

const accessLost = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "The award could not be updated. Please try again.";
const statuses: Record<string, string> = { pending_approvals: "Awaiting your approval", ready_to_issue: "Approved by Client", issued: "Work order issued", rejected: "Rejected by Client", draft: "Draft" };

export function MyClientPmcAwards({ projectId }: { projectId: string }) {
  const { user, authorization, reviewSession } = useAuth();
  if (user?.role !== "client" || !hasFrontendPermission(authorization, "pmc.awards.read")) return null;
  return <ClientPmcAwards key={`${user.id}:${reviewSession?.id}:${projectId}`} projectId={projectId} actorId={user.id} disabled={!hasFrontendPermission(authorization, "pmc.awards.approve")} />;
}

export function ClientPmcAwards({ projectId, actorId, disabled = false, awardId, embedded = false, contextLabel }: { projectId: string; actorId: string; disabled?: boolean; awardId?: string; embedded?: boolean; contextLabel?: string }) {
  const id = useId();
  const client = useQueryClient();
  const [selection, setSelection] = useState<{ award: ClientPmcAward; decision: "approve" | "reject" }>();
  const [notice, setNotice] = useState("");
  const queryKey = [...clientPmcAwardKeys, actorId, projectId];
  const query = useQuery({ queryKey, queryFn: async ({ signal }) => {
    try { return await getClientPmcAwards(projectId, signal); }
    catch (error) { if (!signal.aborted && accessLost(error)) client.setQueryData(queryKey, null); throw error; }
  }, retry: false, refetchInterval: 60000 });
  if (accessLost(query.error)) return <section id={embedded ? undefined : "pmc-awards"} className="pmc-payments payment-workspace" aria-labelledby={id}><h3 id={id}>PMC vendor approvals</h3><p role="alert">Award information is no longer available to your account.</p></section>;
  const busy = disabled || query.isFetching || query.isError;
  const current = selection ? query.data?.find(award => award.id === selection.award.id) : undefined;
  return <section id={embedded ? undefined : "pmc-awards"} className="pmc-payments payment-workspace" aria-labelledby={id}>
    {!embedded ? <header className="payment-section-head"><div><h3 id={id}>PMC vendor approvals</h3><p>Review the vendor, quoted scope and payment schedule before approving.</p></div><Button variant="secondary" size="compact" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh vendor approvals</Button></header> : <h4 id={id}>Vendor award approval</h4>}
    {notice ? <p role="status">{notice}</p> : null}
    {query.isPending ? <p role="status">Loading vendor approvals…</p> : null}
    {query.isError ? <p role="alert">{errorMessage(query.error)} Refresh before taking an action.</p> : null}
    {query.data?.length === 0 ? <p>No PMC vendor awards awaiting review.</p> : null}
    <div className="pmc-payments__requests">{query.data?.filter(award => !awardId || award.id === awardId).map(award => <details key={award.id} className="pmc-payments__request" open>
      <summary><strong>{award.proposal.vendorName}</strong><span>{statuses[award.status] ?? award.status.replaceAll("_", " ")}</span></summary>
      <div className="pmc-payments__request-body">
        <p>Proposal revision {award.proposal.revision}</p>
        <AwardAmounts award={award} />
        <div className="payment-schedule" role="region" aria-label={`Quoted items from ${award.proposal.vendorName}`} tabIndex={0}><table><caption>Quoted items</caption><thead><tr><th scope="col">Item</th><th scope="col">Quantity / unit</th><th scope="col">Unit rate</th><th scope="col">GST</th><th scope="col">Total including GST</th></tr></thead><tbody>{award.lines.map(line => <tr key={line.boqLineId}><th scope="row">{line.description}</th><td>{(line.quantityMilliUnits / 1000).toLocaleString("en-IN")} {line.uomCode}</td><td>{formatPaise(line.unitPricePaise)}</td><td>{(line.gstBasisPoints / 100).toLocaleString("en-IN")}% · {formatPaise(line.gstPaise)}</td><td>{formatPaise(line.totalPaise)}</td></tr>)}</tbody></table></div>
        <div className="payment-schedule" role="region" aria-label={`Payment schedule for ${award.proposal.vendorName}`} tabIndex={0}><table><caption>Payment schedule</caption><thead><tr><th scope="col">Milestone</th><th scope="col">Share</th><th scope="col">Amount</th><th scope="col">Approval</th></tr></thead><tbody>{award.proposal.milestones.map(milestone => <tr key={milestone.id}><th scope="row">{milestone.name}</th><td>{(milestone.basisPoints / 100).toLocaleString("en-IN")}%</td><td>{formatPaise(milestone.amountPaise)}</td><td>Client</td></tr>)}</tbody></table></div>
        {award.proposal.terms ? <p>Terms: {award.proposal.terms}</p> : null}
        {award.proposal.lineTerms?.length ? <ul>{award.proposal.lineTerms.map(term => <li key={term.boqLineId}>{award.lines.find(line => line.boqLineId === term.boqLineId)?.description ?? "Item"}: {[term.scopeType, term.targetDate, term.deliveryLocation].filter(Boolean).join(" · ")}</li>)}</ul> : null}
        {award.approvals.filter(decision => decision.slot === "client").map(decision => <p key={`${decision.actorId}:${decision.decidedAt}`}>{decision.decision === "approve" ? "Approved" : "Rejected"} on {new Date(decision.decidedAt).toLocaleString("en-IN")}{decision.reason ? ` · ${decision.reason}` : ""}</p>)}
        {award.requiresRevision ? <p role="status">This proposal needs a new revision from Procurement before you can approve it.</p> : null}
        {award.approvalBlocker ? <p role="status">{award.approvalBlocker.message}</p> : null}
        {award.canDecide && !award.requiresRevision ? <div className="payment-actions"><Button size="compact" disabled={busy || Boolean(selection) || !award.canApprove} aria-label={`Approve vendor award for ${award.proposal.vendorName}${contextLabel ? `, ${contextLabel}` : ""}`} onClick={() => { setNotice(""); setSelection({ award, decision: "approve" }); }}>Approve vendor award</Button><Button variant="secondary" size="compact" disabled={busy || Boolean(selection)} aria-label={`Reject vendor award for ${award.proposal.vendorName}${contextLabel ? `, ${contextLabel}` : ""}`} onClick={() => { setNotice(""); setSelection({ award, decision: "reject" }); }}>Reject vendor award</Button></div> : null}
      </div>
    </details>)}</div>
    {selection ? <AwardDecision key={`${selection.award.id}:${selection.decision}`} initial={selection.award} current={current} decision={selection.decision} blocked={busy} onClose={() => setSelection(undefined)} onRefresh={() => query.refetch()} onSaved={async saved => {
      setSelection(undefined); setNotice(saved.status === "rejected" ? "Vendor award rejected." : "Vendor award approved. Procurement can continue the release process.");
      await Promise.all([client.invalidateQueries({ queryKey: clientPmcAwardKeys }), refreshPmcPayments(client), client.invalidateQueries({ queryKey: ["work-order-approvals"] })]);
    }} /> : null}
  </section>;
}

function AwardAmounts({ award }: { award: ClientPmcAward }) {
  return <dl className="payment-totals"><div><dt>Quote before GST</dt><dd>{formatPaise(award.proposal.totals.netPaise)}</dd></div><div><dt>GST</dt><dd>{formatPaise(award.proposal.totals.gstPaise)}</dd></div><div><dt>Total including GST</dt><dd>{formatPaise(award.proposal.totals.totalPaise)}</dd></div></dl>;
}

function AwardDecision({ initial, current, decision, blocked, onClose, onRefresh, onSaved }: { initial: ClientPmcAward; current?: ClientPmcAward; decision: "approve" | "reject"; blocked: boolean; onClose: () => void; onRefresh: () => Promise<unknown>; onSaved: (award: ClientPmcAward) => Promise<void> }) {
  const id = useId(); const [reason, setReason] = useState(""); const [error, setError] = useState(""); const [conflict, setConflict] = useState(false);
  const [reviewed] = useState(`${initial.version}:${initial.proposal.proposalDigest}`);
  const signature = current ? `${current.version}:${current.proposal.proposalDigest}` : undefined;
  const stale = conflict || reviewed !== signature;
  const retry = useRef<{ signature: string; key: string } | undefined>(undefined);
  const mutation = useMutation({ mutationFn: async () => {
    if (blocked || stale || !current?.canDecide || current.requiresRevision || !current.proposalRevisionId || decision === "approve" && !current.canApprove) throw new Error("Refresh and review the current proposal before continuing.");
    if (decision === "reject" && !reason.trim()) throw new Error("Enter a reason for rejecting this award.");
    const command = { expectedVersion: current.version, proposalRevisionId: current.proposalRevisionId, decision, ...(reason.trim() ? { reason: reason.trim() } : {}) };
    const nextSignature = JSON.stringify(command);
    if (retry.current?.signature !== nextSignature) retry.current = { signature: nextSignature, key: crypto.randomUUID() };
    return decideClientPmcAward(current.projectId, current.id, { ...command, idempotencyKey: retry.current.key });
  }, onSuccess: onSaved, onError: cause => { setError(errorMessage(cause)); if (cause instanceof ApiError && (cause.status === 409 || accessLost(cause))) { setConflict(true); void onRefresh(); } } });
  const busy = blocked || mutation.isPending;
  const title = decision === "approve" ? "Approve vendor award" : "Reject vendor award";
  return <Dialog title={title} eyebrow="PMC vendor approval" description={current?.proposal.vendorName ?? initial.proposal.vendorName} onClose={onClose} busy={mutation.isPending}>
    <form className="pmc-payments__form" onSubmit={event => { event.preventDefault(); if (!busy) mutation.mutate(); }}>
      <AwardAmounts award={current ?? initial} />
      <p>{decision === "approve" ? "Confirm the quoted scope and payment schedule shown above. Payment receipts will be submitted separately." : "Reject this proposal so Procurement can revise it."}</p>
      <Field id={`${id}-note`} label={decision === "reject" ? "Reason for rejection" : "Note (optional)"} required={decision === "reject"}>{control => <Textarea {...control} value={reason} maxLength={2000} disabled={busy} onChange={event => setReason(event.target.value)} />}</Field>
      {stale ? <p role="alert">The proposal changed. Close this dialog and review the latest items and payment schedule before deciding.</p> : null}
      {decision === "approve" && current?.approvalBlocker ? <p role="alert">{current.approvalBlocker.message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="payment-actions"><Button variant="secondary" disabled={mutation.isPending} onClick={onClose}>Close</Button><Button type="submit" busy={mutation.isPending} disabled={blocked || stale || !current?.canDecide || current.requiresRevision || decision === "approve" && !current.canApprove || decision === "reject" && !reason.trim()}>{title}</Button></div>
    </form>
  </Dialog>;
}
