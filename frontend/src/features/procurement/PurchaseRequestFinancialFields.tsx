import { useState } from "react";
import { paymentPaise, paymentRupees } from "./lifecycle/paymentValues";
import type { DirectFinancialReview, DirectPaymentReview } from "./milestonePaymentRequestsApi";

export function useRequestFinancialFields(review: DirectPaymentReview) {
  const [legacyReviewedDigest,setLegacyReviewedDigest] = useState<string | null>(null);
  const legacyConfirmed = Boolean(review.currentPreparationDigest && legacyReviewedDigest === review.currentPreparationDigest);
  const setLegacyConfirmed = (confirmed:boolean) => setLegacyReviewedDigest(confirmed ? review.currentPreparationDigest : null);
  const [withholding, setWithholding] = useState("");
  const [invoice, setInvoice] = useState<Record<string,string>>((): Record<string,string> => review.assessment ? {invoiceNumber:review.assessment.invoiceNumber,invoiceDate:review.assessment.invoiceDate,invoiceEvidenceReference:review.assessment.invoiceEvidenceReference,invoiceTotalPaise:paymentRupees(review.assessment.invoiceTotalPaise),tdsBasisPaise:paymentRupees(review.assessment.tdsBasisPaise),tdsRateBasisPoints:paymentRupees(review.assessment.tdsRateBasisPoints),withholdingEffectiveDate:review.assessment.withholdingEffectiveDate,withholdingRuleReference:review.assessment.withholdingRuleReference} : {});
  const [allocations, setAllocations] = useState<Record<string,{gross:string;withholding:string}>>(() => Object.fromEntries(review.authorizationAllocations.map(row => [row.milestoneId,{gross:row.grossPaise == null ? "" : paymentRupees(row.grossPaise),withholding:row.withholdingPaise == null ? "" : paymentRupees(row.withholdingPaise)}])));
  function value(reason: string): DirectFinancialReview {
    const result: DirectFinancialReview = {};
    if(review.requirements.legacySource) { if(!legacyConfirmed) throw new Error("Confirm the payment destination."); if(!review.currentPreparationDigest) throw new Error("Current vendor details are unavailable. Refresh before continuing."); result.legacySourceConfirmed = true; result.legacyPreparationDigest = review.currentPreparationDigest; }
    if (review.requirements.authorization === "advance") { result.advanceWithholdingPaise = paymentPaise(withholding,"Withholding amount"); if(result.advanceWithholdingPaise > review.requestedAmountPaise) throw new Error("Withholding cannot exceed the requested amount."); }
    if (review.requirements.invoiceAssessment) {
      for (const field of ["invoiceNumber","invoiceDate","invoiceEvidenceReference","withholdingEffectiveDate","withholdingRuleReference"]) if (!invoice[field]?.trim()) throw new Error("Complete the invoice and withholding details.");
      result.invoiceAssessment = {expectedVersion:review.assessment?.version ?? 0,invoiceNumber:invoice.invoiceNumber!,invoiceDate:invoice.invoiceDate!,invoiceEvidenceReference:invoice.invoiceEvidenceReference!,invoiceTotalPaise:paymentPaise(invoice.invoiceTotalPaise ?? "","Invoice total"),tdsBasisPaise:paymentPaise(invoice.tdsBasisPaise ?? "","Withholding basis"),tdsRateBasisPoints:paymentPaise(invoice.tdsRateBasisPoints ?? "","Withholding percentage"),withholdingEffectiveDate:invoice.withholdingEffectiveDate!,withholdingRuleReference:invoice.withholdingRuleReference!,reason};
    }
    if (review.requirements.invoiceAllocations) result.invoiceAllocations = review.authorizationAllocations.map(row => ({milestoneId:row.milestoneId,grossPaise:paymentPaise(allocations[row.milestoneId]?.gross ?? "",`${row.name} gross`),withholdingPaise:paymentPaise(allocations[row.milestoneId]?.withholding ?? "",`${row.name} withholding`)}));
    return result;
  }
  return {legacyConfirmed,setLegacyConfirmed,withholding,setWithholding,invoice,setInvoice,allocations,setAllocations,value};
}
export function PurchaseRequestFinancialFields({review,state}:{review:DirectPaymentReview;state:ReturnType<typeof useRequestFinancialFields>}) {
  return <>
    {review.requirements.legacySource ? <label><input type="checkbox" checked={state.legacyConfirmed} onChange={event=>state.setLegacyConfirmed(event.target.checked)}/>I confirm the payment destination for this earlier request</label> : null}
    {review.requirements.authorization === "advance" ? <label>Withholding amount (₹)<input inputMode="decimal" value={state.withholding} onChange={event => state.setWithholding(event.target.value)}/><small>Enter 0 if no withholding applies.</small></label> : null}
    {review.requirements.invoiceAssessment ? <section aria-label="Invoice details"><h4>Invoice details</h4><div className="payment-form-grid">{([['invoiceNumber','Invoice number'],['invoiceDate','Invoice date'],['invoiceEvidenceReference','Invoice evidence reference'],['invoiceTotalPaise','Invoice total (₹)'],['tdsBasisPaise','Withholding basis (₹)'],['tdsRateBasisPoints','Withholding (%)'],['withholdingEffectiveDate','Withholding effective date'],['withholdingRuleReference','Withholding rule reference']] as const).map(([key,label]) => <label key={key}>{label}<input type={key.endsWith('Date') ? 'date' : 'text'} value={state.invoice[key] ?? ""} onChange={event => state.setInvoice(previous => ({...previous,[key]:event.target.value}))}/></label>)}</div></section> : null}
    {review.requirements.invoiceAllocations ? <section aria-label="Invoice allocation"><h4>Invoice allocation</h4>{review.authorizationAllocations.map(row => <div className="payment-form-grid" key={row.milestoneId}><label>{row.name} gross (₹)<input inputMode="decimal" value={state.allocations[row.milestoneId]?.gross ?? ""} onChange={event => state.setAllocations(previous => ({...previous,[row.milestoneId]:{...previous[row.milestoneId]!,gross:event.target.value}}))}/></label><label>{row.name} withholding (₹)<input inputMode="decimal" value={state.allocations[row.milestoneId]?.withholding ?? ""} onChange={event => state.setAllocations(previous => ({...previous,[row.milestoneId]:{...previous[row.milestoneId]!,withholding:event.target.value}}))}/></label></div>)}</section> : null}
  </>;
}
