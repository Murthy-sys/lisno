import { downloadQuotationDraftPdf, QuotationPdfAction } from "../estimates/QuotationPdfViewer";
import { downloadCurrentSalesQuotationPdf, downloadCustomerRevisionPdf, downloadSavedSalesQuotationPdf, type EstimateRevisionDetail } from "./estimateRevisionsApi";
import type { EstimateDraft } from "./leadsApi";
import { SalesDraftPdfPreview } from "./SalesDraftPdfPreview";

export function SalesQuotationPdfAction({ estimate, selectedRevision, draftEditable, unsaved }: {
  estimate: EstimateDraft;
  selectedRevision?: EstimateRevisionDetail;
  draftEditable: boolean;
  unsaved: boolean;
}) {
  const lifecycle = estimate.estimation;
  const status = lifecycle?.status ?? estimate.status;

  const internalReview = lifecycle?.workflowVersion !== 3 &&
    ["pending_manager_assignment", "pending_designer_approval", "ready_for_client"].includes(status);
  if (!selectedRevision && (draftEditable || internalReview)) {
    const { projectId, id, version } = estimate;
    if (version === undefined || !Number.isSafeInteger(version) || version < 1) return null;
    return <QuotationPdfAction documentKey={JSON.stringify([status, projectId, id, version])}
      title={`${internalReview ? "Quotation in internal review" : "Draft quotation"} · Version ${version}`}
      Preview={internalReview ? undefined : SalesDraftPdfPreview}
      note={unsaved ? `The PDF shows saved version ${version}. Your current edits are unsaved.` : undefined}
      getFile={signal => lifecycle?.workflowVersion === 3 && projectId
        ? downloadQuotationDraftPdf(projectId, id, version, signal)
        : downloadSavedSalesQuotationPdf(id, version, signal, internalReview ? "internal-review" : undefined)} />;
  }

  const currentFeeQuote = selectedRevision ? undefined : estimate.currentFurnitureVisitQuote;
  if (currentFeeQuote) {
    return <QuotationPdfAction documentKey={JSON.stringify(["furniture-adjusted", estimate.id, currentFeeQuote.sourceReviewRoundId,
        currentFeeQuote.estimateVersion])} title="Current quotation"
      getFile={signal => downloadCurrentSalesQuotationPdf(estimate.id, signal)} />;
  }

  const approvedRound = lifecycle?.workflowVersion === 3 && !draftEditable
    ? estimate.currentQuotationApproval ?? lifecycle.finalApproval ?? lifecycle.preApproval
    : null;
  const submittedId = selectedRevision?.id ?? (status === "sent_to_client"
    ? lifecycle?.pendingReviewRoundId ?? estimate.clientReview?.id
    : status === "client_approved" ? approvedRound?.reviewRoundId ?? estimate.currentQuotationApproval?.reviewRoundId ?? estimate.clientReview?.id
      : approvedRound?.reviewRoundId);
  if (!submittedId) return null;
  const submittedVersion = selectedRevision?.estimateVersion ?? (estimate.clientReview?.id === submittedId
    ? estimate.clientReview.estimateVersion : estimate.currentQuotationApproval?.reviewRoundId === submittedId
      ? estimate.currentQuotationApproval.estimateVersion : approvedRound?.reviewRoundId === submittedId ? approvedRound.estimateVersion : undefined);
  return <QuotationPdfAction documentKey={JSON.stringify(["submitted", estimate.id, submittedId])}
    title={submittedVersion ? `Submitted quotation · Version ${submittedVersion}` : "Submitted quotation"}
    getFile={signal => downloadCustomerRevisionPdf(estimate.id, submittedId, signal)} />;
}
