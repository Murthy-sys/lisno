import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import { refreshEstimateCollaboration } from "./estimateCollaborationQueries";
import {
  decideEstimateRevision, estimateRevisionApprovalKey, getEstimateRevisionApprovals,
  type ExistingItemRevision, type ExistingItemRevisionAmounts, type ExistingItemRevisionTask
} from "./leadsApi";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const percentage = new Intl.NumberFormat("en-IN", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const thresholdRatio = 0.005;
const approverLabel = { estimator_sales: "Sales", super_admin: "Super Admin" } as const;
const statusLabel: Record<ExistingItemRevision["status"], string> = {
  preview: "Ready to submit",
  pending: "Awaiting internal approval",
  returned: "Returned for changes",
  approved: "Approved internally. Client review has yet to start.",
  awaiting_client: "Awaiting Client approval",
  client_approved: "Approved by the Client",
  client_changes_requested: "Client requested changes",
  stale: "Needs review against the latest estimate"
};

export function EstimateRevisionAmounts({ revision }: { revision: ExistingItemRevisionAmounts & Pick<ExistingItemRevision, "changes" | "changeKind"> }) {
  const { originalLinePaise, proposedLinePaise, originalSubtotalPaise, proposedSubtotalPaise, originalTotalPaise, proposedTotalPaise, approverRole } = revision;
  const absoluteDelta = Math.abs(proposedSubtotalPaise - originalSubtotalPaise);
  const impactRatio = originalSubtotalPaise > 0 ? absoluteDelta / originalSubtotalPaise : null;
  const displayedImpact = impactRatio === null ? "Percentage unavailable because the approved subtotal is zero." : percentage.format(impactRatio);
  const roundedToThreshold = impactRatio !== null && impactRatio !== thresholdRatio && displayedImpact === percentage.format(thresholdRatio);
  return <><dl className="grid gap-2 sm:grid-cols-2">
    {revision.changeKind !== "add" ? <div><dt>Approved item amount</dt><dd>{rupees.format(originalLinePaise / 100)}</dd></div> : null}
    <div><dt>Proposed item amount</dt><dd>{rupees.format(proposedLinePaise / 100)}</dd></div>
    <div><dt>Approved estimate subtotal before GST</dt><dd>{rupees.format(originalSubtotalPaise / 100)}</dd></div>
    <div><dt>Proposed estimate subtotal before GST</dt><dd>{rupees.format(proposedSubtotalPaise / 100)}</dd></div>
    {originalTotalPaise !== undefined && proposedTotalPaise !== undefined ? <>
      <div><dt>Approved estimate total including GST</dt><dd>{rupees.format(originalTotalPaise / 100)}</dd></div>
      <div><dt>Proposed estimate total including GST</dt><dd>{rupees.format(proposedTotalPaise / 100)}</dd></div>
    </> : null}
    <div><dt>Estimate change</dt><dd>{roundedToThreshold ? (impactRatio < thresholdRatio ? "Less than " : "More than ") : ""}{displayedImpact}</dd></div>
    <div><dt>Internal approver</dt><dd>{approverLabel[approverRole]}</dd></div>
  </dl>
    {revision.changes?.length ? <dl className="grid gap-2 sm:grid-cols-2">
      {revision.changes.map(change => <div key={change.label}>
        <dt>{change.label}</dt><dd>Approved: {change.approved}</dd><dd>Proposed: {change.proposed}</dd>
      </div>)}
    </dl> : null}
  </>;
}

export function EstimateRevisionStatus({ revision }: { revision: ExistingItemRevision }) {
  const hasPendingClientDecision = revision.status === "approved" || revision.status === "awaiting_client" ||
    revision.status === "client_changes_requested";
  return <div role="status" className="grid gap-1">
    <p><strong>{statusLabel[revision.status]}</strong></p>
    {revision.status === "pending" ? <p>Reviewer: {approverLabel[revision.approverRole]}</p> : null}
    <p>Designer reason: {revision.reason}</p>
    {revision.reviewerNote ? <p>Reviewer note: {revision.reviewerNote}</p> : null}
    {hasPendingClientDecision && revision.originalTotalPaise !== undefined ? <p>
      Current Client-approved total {rupees.format(revision.originalTotalPaise / 100)}
    </p> : null}
  </div>;
}

export function EstimateRevisionApprovals() {
  const auth = useAuth();
  const id = useId();
  const [params] = useSearchParams();
  const selectedRevision = params.get("estimateRevision");
  const [resultStatus, setResultStatus] = useState("");
  const actor = auth.user;
  const canRead = auth.status === "authenticated" && (actor?.role === "estimator_sales" || actor?.role === "super_admin")
    && hasFrontendPermission(auth.authorization, "estimation.estimate.read");
  const canDecide = hasFrontendPermission(auth.authorization, "estimation.estimate.save");
  const tasks = useQuery({
    queryKey: [...estimateRevisionApprovalKey, actor?.id],
    queryFn: getEstimateRevisionApprovals,
    enabled: canRead,
    retry: false,
    refetchOnMount: "always"
  });

  if (!canRead) return null;
  return <Surface as="section" className="grid gap-3" aria-labelledby={id}>
    <h2 id={id}>Estimate revision approvals</h2>
    {resultStatus ? <p role="status">{resultStatus}</p> : null}
    {tasks.isPending ? <p role="status">Loading approval tasks…</p> : tasks.isError
      ? <div role="alert"><p>Approval tasks could not be refreshed.</p><Button variant="secondary" onClick={() => void tasks.refetch()}>Retry tasks</Button></div>
      : tasks.data.length === 0 ? <p>No estimate revision approvals are assigned to you.</p>
      : <ul className="grid gap-2">{tasks.data.map(task => <li key={task.id}>
        <EstimateRevisionTask key={task.expectedVersion} task={task} busy={tasks.isFetching} highlighted={selectedRevision === task.id}
          canDecide={canDecide && actor.role === task.approverRole}
          onDecision={result => setResultStatus(statusLabel[result.status])} />
      </li>)}</ul>}
  </Surface>;
}

function EstimateRevisionTask({ task, busy, canDecide, highlighted, onDecision }: {
  task: ExistingItemRevisionTask; busy: boolean; canDecide: boolean; highlighted: boolean; onDecision: (result: ExistingItemRevision) => void
}) {
  const id = useId();
  const detailRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!highlighted || !detailRef.current) return;
    detailRef.current.open = true;
    summaryRef.current?.focus();
  }, [highlighted]);
  const queryClient = useQueryClient();
  const [note, setNote] = useState(task.status === "approved" ? task.reviewerNote ?? "" : "");
  const [outcome, setOutcome] = useState<ExistingItemRevision>();
  const decision = useMutation({
    mutationFn: (next: "approve" | "return") => decideEstimateRevision(task.id, {
      expectedVersion: task.expectedVersion, decision: next, note: note.trim()
    }),
    onSuccess: result => {
      setOutcome(result);
      onDecision(result);
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: estimateRevisionApprovalKey }),
      refreshEstimateCollaboration(queryClient)
    ])
  });
  const status = outcome ?? task;
  const actionable = canDecide && (status.status === "pending" || status.status === "approved");
  const disabled = busy || decision.isPending || !note.trim();
  return <details ref={detailRef} className="rounded-lg border border-[var(--color-border)] p-3">
    <summary ref={summaryRef}>{task.projectName} · {task.itemName}{task.changeKind === "add" ? " · New item" : ""}</summary>
    <div className="mt-3 grid gap-3">
      <EstimateRevisionStatus revision={status} />
      <EstimateRevisionAmounts revision={status} />
      {actionable ? <form aria-label="Estimate revision decision" className="grid gap-2" onSubmit={event => {
        event.preventDefault();
        if (!disabled) decision.mutate("approve");
      }}>
        <label htmlFor={id}>Reviewer note</label>
        <textarea id={id} className="ui-control ui-textarea" required maxLength={2000} rows={3}
          value={note} disabled={decision.isPending || status.status === "approved"}
          onChange={event => setNote(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={disabled}>{status.status === "approved" ? "Retry Client review" : "Approve revision"}</Button>
          {status.status === "pending" ? <Button type="button" variant="secondary" disabled={disabled} onClick={() => decision.mutate("return")}>Return for changes</Button> : null}
        </div>
      </form> : null}
      {decision.isError ? <p role="alert">{decision.error.message}</p> : null}
    </div>
  </details>;
}
