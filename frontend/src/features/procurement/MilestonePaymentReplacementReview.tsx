import { useState } from "react";
import { MilestoneRequestSnapshotDetail } from "./PurchaseRequestSnapshot";
import { useQuery } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button";
import { getFocusedMilestoneRequest, milestoneRequestKeys, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
import { MilestoneRequestFacts } from "./MilestonePaymentRequests";
import { paymentError } from "./lifecycle/paymentValues";
export function MilestonePaymentReplacementReview({ actorId, projectId, orderId, requestId, audience, disabled, onReview, onClose }: {
  actorId: string; projectId: string; orderId: string; requestId: string; audience: "finance" | "admin"; disabled: boolean;
  onReview: (request: ProcurementMilestonePaymentRequest) => void; onClose: () => void;
}) {
  const [snapshotReady, setSnapshotReady] = useState(false);
  const query = useQuery({ queryKey: [...milestoneRequestKeys(actorId, audience, projectId, orderId), requestId], queryFn: () => getFocusedMilestoneRequest(audience, projectId, orderId, requestId), retry: false, refetchInterval: 60000 });
  const current = query.data?.items.find(row => row.id === requestId);
  return <section className="payment-form" aria-label="Review replacement payment request"><h4>Review the current request before replacement</h4><p>The reversed payment keeps its original revision in history. Its replacement must use this same request’s current approved revision.</p>
    {query.isError ? <p role="alert">{paymentError(query.error)}</p> : query.isPending ? <p role="status">Loading the current payment request…</p> : current ? <MilestoneRequestFacts request={current} /> : <p role="alert">The original request is unavailable. Replacement payment is paused.</p>}
    {current?.amountKind === "scheduled_gross_v1" ? <MilestoneRequestSnapshotDetail key={current.revisionId} actorId={actorId} audience={audience} request={current} onReviewStateChange={setSnapshotReady} /> : null}
    {current && (!current.canRecord || current.approvalStatus !== "approved") ? <p role="alert">This request needs current approval and an available balance before recording a replacement.</p> : null}
    <div className="payment-actions"><Button disabled={disabled || Boolean(current?.amountKind === "scheduled_gross_v1" && !snapshotReady) || query.isFetching || query.isError || !current?.canRecord || current.approvalStatus !== "approved"} onClick={() => { if (current) onReview(current); }}>I reviewed the current request for replacement</Button><Button variant="secondary" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh replacement request</Button><Button variant="quiet" onClick={onClose}>Cancel replacement</Button></div>
  </section>;
}
