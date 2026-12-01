import { ClientEstimateQueryProvider, useClientEstimates } from "../estimates/clientEstimateQuery";
import { useAuth } from "../../auth/AuthProvider";
import { ClientEstimateDesignReview } from "../estimates/ClientEstimateDesignReview";
import { Button } from "../../components/ui/Button";
import { ProjectId } from "../../components/projects/ProjectId";
import { ClientPublishedEstimate } from "../estimates/ClientPublishedEstimate";
import { useState } from "react";

export function ClientEstimationWorkspace({ projectId, workspace = false, showDesignReview = true }: { projectId: string; workspace?: boolean; showDesignReview?: boolean }) {
  const { user, reviewSession } = useAuth();
  return <ClientEstimateQueryProvider><WorkspaceForProject key={`${projectId}:${reviewSession?.id ?? user?.id}`} projectId={projectId} workspace={workspace} showDesignReview={showDesignReview} /></ClientEstimateQueryProvider>;
}

function WorkspaceForProject({ projectId, workspace, showDesignReview }: { projectId: string; workspace: boolean; showDesignReview: boolean }) {
  const reviews = useClientEstimates();
  const matching = reviews.isError ? [] : reviews.data?.filter(estimate => estimate.projectId === projectId) ?? [];
  const estimate = matching.length === 1 ? matching[0]! : null;
  const [pdfErrorRound, setPdfErrorRound] = useState<string | null>(null);
  const review = estimate?.publishedReview;
  const error = reviews.isError ? "Your estimate could not be loaded."
    : matching.length > 1 || estimate?.reviewSourceIssue ? "The submitted estimate could not be verified." : null;
  const refresh = async () => {
    if ((await reviews.refetch()).isSuccess) setPdfErrorRound(null);
  };
  return <section className="client-estimation-workspace" aria-labelledby="estimate-review-title">
    <h2 id="estimate-review-title">Estimate Summary</h2>
    {workspace && !error && review ? <ProjectId projectNumber={estimate?.projectNumber} /> : null}
    {error ? <p role="alert">{error}</p>
      : reviews.isPending ? <p role="status">Loading your estimate…</p>
      : !estimate || !review ? <p role="status">Your team has not shared an estimate yet.</p>
      : <>
        {pdfErrorRound === review.id ? <p role="status">Refresh the submitted estimate before making a decision.</p> : null}
        <ClientPublishedEstimate summaryLayout estimate={estimate} onPdfVerificationError={() => setPdfErrorRound(review.id)} decisionBlocked={reviews.isFetching || pdfErrorRound === review.id} />
        {showDesignReview ? <ClientEstimateDesignReview estimate={estimate} /> : null}
      </>}
    {error || !reviews.isPending && (!review || pdfErrorRound === review.id) ? <Button variant="secondary" disabled={reviews.isFetching} onClick={() => void refresh()}>Refresh estimate</Button> : null}
  </section>;
}
