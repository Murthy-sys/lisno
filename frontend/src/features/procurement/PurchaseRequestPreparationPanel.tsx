import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Button } from "../../components/ui/Button";
import { ApiError } from "../../api/client";
import { formatPaise } from "../finance/financeFormat";
import { paymentError } from "./lifecycle/paymentValues";
import { refreshProcurementLifecycle } from "./procurementLifecycleQueries";
import { PurchaseRequestSnapshot } from "./PurchaseRequestSnapshot";
import { commandMilestoneRequest, getMilestonePreparation, getMilestoneRequestDetail, milestoneDetailKey, milestonePreparationKey, type MilestoneRequestOpportunity, type MilestoneRequestPreparation, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";

export function PurchaseRequestPreparationPanel({ projectId, actorId, opportunity, request, active = true, disabled, onClose }: {
  projectId: string; actorId: string; opportunity: MilestoneRequestOpportunity; request?: ProcurementMilestonePaymentRequest; active?: boolean; disabled: boolean; onClose: () => void;
}) {
  const client = useQueryClient(); const formId = useId(); const form = useRef<HTMLFormElement>(null);
  const preparation = useQuery({ queryKey: milestonePreparationKey(actorId, projectId, opportunity.orderId, opportunity.milestoneId), queryFn: () => getMilestonePreparation(projectId, opportunity.orderId, opportunity.milestoneId), retry: false, refetchInterval: active ? 60000 : false, enabled: active });
  const detail = useQuery({ queryKey: [...milestoneDetailKey(actorId, "procurement", projectId, request?.id ?? ""), request?.revisionId], queryFn: () => getMilestoneRequestDetail("procurement", projectId, request!.id), enabled: active && Boolean(request), retry: false });
  const [base, setBase] = useState<MilestoneRequestPreparation | null>(null);
  const [date, setDate] = useState(request?.dueDate ?? opportunity.dueDate ?? ""); const [reason, setReason] = useState(request?.reason ?? "");
  const [saved, setSaved] = useState(request); const savedRef = useRef(request);
  const [savedFields, setSavedFields] = useState({ date: request?.dueDate ?? opportunity.dueDate ?? "", reason: request?.reason ?? "" });
  const [savedDigest, setSavedDigest] = useState<string | null>(null); const [notice, setNotice] = useState("");
  const keys = useRef(new Map<string, string>()); const [validation, setValidation] = useState("");
  const matches = (data: MilestoneRequestPreparation) => data.opportunity.orderId === opportunity.orderId && data.opportunity.milestoneId === opportunity.milestoneId && data.snapshot.project.id === projectId && data.snapshot.order.id === opportunity.orderId && data.snapshot.order.revisionId === data.opportunity.orderRevisionId && data.snapshot.vendor.id === opportunity.vendorId;
  useEffect(() => {
    if (!preparation.data || base || !matches(preparation.data) || request && !detail.data) return;
    if (request && (detail.data!.request.id !== request.id || detail.data!.request.revisionId !== request.revisionId || detail.data!.request.orderId !== opportunity.orderId || !detail.data!.snapshot || !detail.data!.preparationDigest)) return;
    const initial = request && detail.data?.snapshot && detail.data.preparationDigest ? { ...preparation.data, snapshot: detail.data.snapshot, preparationDigest: detail.data.preparationDigest } : preparation.data;
    setBase(initial); if (request) setSavedDigest(initial.preparationDigest);
  }, [preparation.data, detail.data, base, request, opportunity.orderId, opportunity.milestoneId, opportunity.vendorId, projectId]);
  const changed = Boolean(base && preparation.data && base.preparationDigest !== preparation.data.preparationDigest);
  const versionChanged = Boolean(saved && request && saved.id === request.id && saved.version < request.version);
  const mismatch = Boolean(preparation.data && !matches(preparation.data)) || Boolean(request && detail.data && (detail.data.request.id !== request.id || detail.data.request.orderId !== opportunity.orderId || detail.data.request.revisionId !== request.revisionId || !detail.data.snapshot || !detail.data.preparationDigest || detail.data.snapshot.project.id !== projectId || detail.data.snapshot.vendor.id !== opportunity.vendorId));
  const error = preparation.error ?? detail.error;
  const dirty = date !== savedFields.date || reason !== savedFields.reason || Boolean(saved && base && savedDigest !== base.preparationDigest);
  async function send(payload: Record<string, unknown>) {
    const signature = JSON.stringify(payload); let key = keys.current.get(signature); if (!key) { key = crypto.randomUUID(); keys.current.set(signature, key); }
    return commandMilestoneRequest(projectId, { ...payload, idempotencyKey: key });
  }
  const mutation = useMutation({ mutationFn: async (submit: boolean) => {
    if (!base || !preparation.data || !matches(preparation.data) || changed || versionChanged || disabled || error || mismatch) throw new Error("Refresh and review the current purchase request details before continuing.");
    let result = savedRef.current;
    const unchanged = result && (result.approvalStatus === "draft" || result.approvalStatus === "pending") && result.dueDate === date && result.reason === reason.trim() && savedDigest === base.preparationDigest;
    if (!unchanged) {
      result = await send({ action: result ? "update" : "create", ...(result ? { requestId: result.id } : {}), orderId: opportunity.orderId, milestoneId: opportunity.milestoneId,
        amountKind: "scheduled_gross_v1", amountPaise: base.opportunity.grossPaise, sourceDigest: preparation.data.opportunity.sourceDigest, preparationDigest: base.preparationDigest, expectedVersion: result?.version ?? 0, dueDate: date, reason: reason.trim() });
      savedRef.current = result; setSaved(result); setSavedDigest(base.preparationDigest); setSavedFields({ date, reason });
    }
    if (!result) throw new Error("Save the request before submission.");
    if (submit && result.approvalStatus !== "pending") {
      result = await send({ action: "submit", requestId: result.id, expectedVersion: result.version, sourceDigest: preparation.data.opportunity.sourceDigest, preparationDigest: base.preparationDigest });
      savedRef.current = result; setSaved(result);
    }
    return { result, submit };
  }, onSuccess: async ({ submit }) => { setNotice(submit ? "Request submitted for approval." : "Request draft saved."); await refreshProcurementLifecycle(client); if (submit) onClose(); },
  onError: async failure => { if (savedRef.current) setNotice("Your draft is saved. Correct the issue below and retry submission; another request will not be created."); if (failure instanceof ApiError && [401,403,404,409].includes(failure.status)) await preparation.refetch(); await refreshProcurementLifecycle(client); } });
  const blocked = disabled || !base || Boolean(error) || preparation.isFetching || detail.isFetching || mutation.isPending || changed || versionChanged || mismatch;
  const submissionBlockers = preparation.data?.submissionBlockers ?? [];
  const submitBlocked = blocked || submissionBlockers.length > 0;
  const begin = (submit: boolean) => { setValidation(""); if (!form.current?.reportValidity()) return; if (submit ? submitBlocked : blocked) return; mutation.reset(); setNotice(""); mutation.mutate(submit); };
  return <ContextPanel open={active} title="Prepare purchase request" eyebrow="Procurement" description="Review the issued order and assigned vendor before submitting this milestone." className="purchase-request-panel" side="right" width="wide" dirty={dirty} busy={mutation.isPending} onClose={onClose}
    footer={({ requestClose }) => <div className="purchase-request-actions"><Button variant="secondary" disabled={blocked} onClick={() => begin(false)}>Save draft</Button><Button disabled={submitBlocked} onClick={() => begin(true)}>Submit for approval</Button><Button variant="quiet" disabled={mutation.isPending} onClick={requestClose}>Close</Button></div>}>
    {notice ? <p role="status">{notice}</p> : null}
    {error ? <div role="alert">{paymentError(error)} <Button variant="secondary" onClick={() => { void preparation.refetch(); if (request) void detail.refetch(); }}>Retry preparation details</Button></div> : null}
    {mismatch ? <p role="alert">The preparation details do not match this project, order or request. Close and reopen the selected order.</p> : null}
    {!base && !error && !mismatch ? <p role="status">Loading purchase request details…</p> : null}
    {versionChanged ? <p role="alert">This saved request changed. Close and reopen its current revision; your changes have not been submitted.</p> : null}
    {changed ? <div role="alert"><p>Vendor or order details changed. Review the latest details before saving or submitting. Your date and reason are retained.</p><Button variant="secondary" disabled={preparation.isFetching || mutation.isPending} onClick={() => { if (preparation.data && matches(preparation.data)) { setBase(preparation.data); setNotice("Latest vendor and order details loaded. Review them before continuing."); } }}>Load latest details for review</Button></div> : null}
    {base ? <><div className="purchase-request-selected"><p>{base.snapshot.vendor.name} · {base.snapshot.order.number}</p><h3>{base.opportunity.milestoneName} · {base.opportunity.basisPoints === null ? "Share not recorded" : `${base.opportunity.basisPoints / 100}%`}</h3><label>Scheduled gross request amount<output>{formatPaise(base.opportunity.grossPaise)}</output></label><p>The amount follows the exact issued milestone percentage and cannot be edited.</p><p>Finance-authorized net: {preparation.data?.opportunity.authorizedNetPaise == null ? "Awaiting Finance authorization" : formatPaise(preparation.data.opportunity.authorizedNetPaise)}. Finance authorization is required before approval and payment.</p></div>
      <form id={formId} ref={form} aria-label={`Prepare ${opportunity.milestoneName} request`} onSubmit={event => { event.preventDefault(); begin(true); }} className="purchase-request-form"><fieldset disabled={mutation.isPending}><legend>Payment request details</legend><div className="purchase-request-fields"><label>Planned payment date<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label><label>Request reason<textarea required minLength={3} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label></div></fieldset></form>
      {saved?.approvalStatus === "approved" ? <p>Saving a revision withdraws this request’s approval. Fresh approval is required before further payment; earlier payments remain in history.</p> : null}
      {submissionBlockers.length ? <section aria-label="Submission requirements"><h3>Before submitting</h3><ul>{submissionBlockers.map((item,index) => <li key={`${item.code}:${index}`}>{item.message}</li>)}</ul><a href="/procurement/vendors" target="_blank" rel="noopener noreferrer">Open vendor directory to complete vendor details</a></section> : <p>You can submit for review before Finance authorizes the net payment amount.</p>}
      <PurchaseRequestSnapshot snapshot={base.snapshot} milestoneId={opportunity.milestoneId} />
      <Button variant="secondary" disabled={preparation.isFetching || mutation.isPending} onClick={() => void preparation.refetch()}>Check for updated vendor and order details</Button>
    </> : null}
    {validation ? <p role="alert">{validation}</p> : null}{mutation.isError ? <p role="alert">{paymentError(mutation.error)}</p> : null}
  </ContextPanel>;
}
