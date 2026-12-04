import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { OriginalRenderReview } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { Field, Textarea } from "../../components/ui/Field";
import { estimateDesignKeys } from "../leads/estimateDesignApi";
import { clientRenderReviewScope, decideRenderPdf, downloadClientRenderPdf, type RenderPdfDecision } from "../leads/renderPdfApi";
import { useRefreshDesignWorkflow } from "../workflow/useRefreshDesignWorkflow";
import { DocumentPdfAction } from "./QuotationPdfViewer";

const reviewLabels = {
  pending: "Awaiting render review",
  approved: "Render review complete",
  changes_requested: "Changes requested",
  resend_required: "Awaiting a new render PDF"
} as const;

export function ClientRenderPdfReview({ estimateId, review, canDecide, previewRequestKey, layoutReviewHref }: {
  estimateId: string;
  review: OriginalRenderReview;
  canDecide: boolean;
  previewRequestKey?: string;
  layoutReviewHref?: string;
}) {
  const headingId = useId();
  const noteId = useId();
  const [requestingChanges, setRequestingChanges] = useState(false);
  const [note, setNote] = useState("");
  const queryClient = useQueryClient();
  const refreshWorkflow = useRefreshDesignWorkflow({ includeClientPlans: true });
  const refresh = () => Promise.all([
    refreshWorkflow(),
    queryClient.invalidateQueries({ queryKey: clientRenderReviewScope(estimateId) }),
    queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(estimateId) }),
    queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimateId) })
  ]);
  const decision = useMutation({
    mutationFn: (command: RenderPdfDecision) => decideRenderPdf(review.roundId, command),
    onSuccess: async () => {
      setNote("");
      setRequestingChanges(false);
      await refresh();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await refresh();
    }
  });
  const reviewCanBeDecided = canDecide && review.status === "pending" && !decision.isSuccess;
  const resendRequired = review.status === "resend_required";
  const layoutBlockerId = `${headingId}-layouts`;

  const previewActions = <>
    {!reviewCanBeDecided ? <p role="status">{review.status !== "pending" ? reviewLabels[review.status]
      : decision.isSuccess ? "Review saved."
      : "Approval is unavailable while the current render review is being verified."}</p> : null}
    {reviewCanBeDecided ? <div className="client-commercial-decision__actions">
      {!requestingChanges ? <>
        <Button busy={decision.isPending} busyLabel="Saving review…" disabled={review.layoutReviewPending}
          aria-describedby={review.layoutReviewPending ? layoutBlockerId : undefined} onClick={() => decision.mutate({ decision: "approve" })}>Approve</Button>
        <Button variant="secondary" disabled={decision.isPending} onClick={() => { decision.reset(); setRequestingChanges(true); }}>
          Request changes
        </Button>
      </> : <form onSubmit={(event) => {
        event.preventDefault();
        if (note.trim() && !decision.isPending) decision.mutate({ decision: "request_changes", note: note.trim() });
      }}>
        <Field id={noteId} label="Requested changes" required>{(control) =>
          <Textarea {...control} autoFocus maxLength={1000} value={note} disabled={decision.isPending} onChange={(event) => setNote(event.target.value)} />
        }</Field>
        <div className="ui-dialog__actions">
          <Button variant="secondary" disabled={decision.isPending} onClick={() => { decision.reset(); setNote(""); setRequestingChanges(false); }}>Cancel</Button>
          <Button type="submit" busy={decision.isPending} busyLabel="Sending changes…" disabled={!note.trim()}>Send changes</Button>
        </div>
      </form>}
    </div> : null}
    {reviewCanBeDecided && review.layoutReviewPending ? <p id={layoutBlockerId}>Complete the layout review before approving the render PDF.{layoutReviewHref ? <> <Link to={layoutReviewHref}>Review 2D and 3D layouts</Link></> : null}</p> : null}
    {decision.isError ? <p role="alert">{decision.error instanceof ApiError ? decision.error.message : "Your render review could not be saved. Try again."}</p> : null}
  </>;

  return <section className="client-estimate-design-review client-render-pdf-review" aria-labelledby={headingId}>
    <div className="client-estimate-design-review__heading">
      <h3 id={headingId}>Render PDF</h3>
      <p>{[review.filename, reviewLabels[review.status]].filter(Boolean).join(" · ")}</p>
    </div>
    {resendRequired ? <p>The Designer needs to resend the original render PDF before you can review it.</p> :
      <DocumentPdfAction documentKey={review.roundId} title={review.filename} label="View render PDF"
        previewActions={previewActions} previewRequestKey={previewRequestKey} onClosePreview={() => { setRequestingChanges(false); setNote(""); }}
        documentLabel="Render PDF" fallbackFilename="render.pdf" getFile={(signal) => downloadClientRenderPdf(review.roundId, signal)} />}
    {layoutReviewHref && review.layoutReviewPending ? <Link to={layoutReviewHref}>Review 2D and 3D layouts</Link> : null}
    {review.decisionNote ? <p>{review.decisionNote}</p> : null}
  </section>;
}
