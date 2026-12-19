import { QuotationPdfAction } from "../estimates/QuotationPdfViewer";
import { downloadClientEstimatePdf, type EstimateQueueItem } from "../estimates/estimateWorkflowApi";

export function ClientSubmittedQuotationPdf({ estimate, note, label, primary, currentFurnitureQuote = false, onVerificationError }: {
  estimate: EstimateQueueItem; note?: string; label?: string; primary?: boolean; currentFurnitureQuote?: boolean; onVerificationError?: () => void;
}) {
  const review = estimate.publishedReview;
  const quote = estimate.currentFurnitureVisitQuote;
  const pdf = currentFurnitureQuote
    ? quote && {
      roundId: undefined,
      key: [estimate.id, quote.sourceReviewRoundId, quote.estimateVersion, "furniture-adjusted"],
      title: "Current quotation"
    }
    : review && {
      roundId: review.id,
      key: [estimate.id, review.id, review.version],
      title: `Submitted quotation · Version ${review.estimateVersion}`
    };
  if (!pdf) return null;
  return <QuotationPdfAction label={label ?? "View quotation PDF"} primary={primary} documentKey={JSON.stringify(pdf.key)}
    title={pdf.title} note={note} getFile={async signal => {
      try { return await downloadClientEstimatePdf(estimate.id, pdf.roundId, signal); }
      catch (error) { if (!signal.aborted) onVerificationError?.(); throw error; }
    }} />;
}
