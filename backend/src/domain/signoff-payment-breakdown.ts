import { estimatePmcPaymentsAreValid, readEstimatePmcPaymentSummary } from "./estimate-pmc-payment-split.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";

export interface SignoffPaymentBreakdown {
  available: boolean;
  hasPmc: boolean | null;
  pmcLisnoPayablePaise: number | null;
  pmcVendorPayablePaise: number | null;
  nonPmcLisnoPayablePaise: number | null;
  roundOffPaise: number | null;
  additionalLisnoPayablePaise: number | null;
  lisnoTotalPayablePaise: number | null;
  estimateReviewRoundId: string | null;
}

export function unavailablePaymentBreakdown(estimateReviewRoundId: string | null = null, hasPmc: boolean | null = null): SignoffPaymentBreakdown {
  return { available: false, hasPmc, pmcLisnoPayablePaise: null, pmcVendorPayablePaise: null,
    nonPmcLisnoPayablePaise: null, roundOffPaise: null, additionalLisnoPayablePaise: null,
    lisnoTotalPayablePaise: null, estimateReviewRoundId };
}

const money = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_FINANCE_AMOUNT_PAISE;

/** Read an immutable, complete approved snapshot; never reprice from Configuration. */
export function signoffPaymentBreakdown(snapshot: Record<string, any> | null, collectionTotalPaise: number,
  estimateReviewRoundId: string | null): SignoffPaymentBreakdown {
  if (!snapshot || !Array.isArray(snapshot.lineItems)) return unavailablePaymentBreakdown(estimateReviewRoundId);
  const included = snapshot.lineItems.filter(line => line?.included === true);
  const hasPmc = included.some(line => line.pricingMode === "pmc" || line.pmcVendorPayable === true || line.pmcPaymentSplit != null);
  const unavailable = () => unavailablePaymentBreakdown(estimateReviewRoundId, hasPmc);
  if (!money(collectionTotalPaise)) return unavailable();
  if (hasPmc) {
    if (!estimatePmcPaymentsAreValid(snapshot as Parameters<typeof estimatePmcPaymentsAreValid>[0], { requirePmcSplit: true })) return unavailable();
    const split = readEstimatePmcPaymentSummary(snapshot.pmcPaymentSummary);
    if (!split) return unavailable();
    const lisnoTotal = split.lisnoPayablePaise + split.otherWorkPayablePaise + split.roundOffPaise;
    // Legacy v1 totals include vendor work instead of the separate PMC fee. Do
    // not silently change an existing Finance baseline to make it reconcile.
    if (!money(lisnoTotal) || lisnoTotal !== collectionTotalPaise) return unavailable();
    return { available: true, hasPmc: true, pmcLisnoPayablePaise: split.lisnoPayablePaise,
      pmcVendorPayablePaise: split.vendorPayablePaise, nonPmcLisnoPayablePaise: split.otherWorkPayablePaise,
      roundOffPaise: split.roundOffPaise, additionalLisnoPayablePaise: 0,
      lisnoTotalPayablePaise: lisnoTotal, estimateReviewRoundId };
  }
  if (snapshot.pmcPaymentSummary != null || snapshot.lineItems.some(line => line?.pmcPaymentSplit != null)) return unavailable();
  const roundOff = snapshot.roundOffPaise ?? 0;
  const total = snapshot.totalPaise ?? (typeof snapshot.total === "number" ? Math.round(snapshot.total * 100) : null);
  if (!money(total) || total !== collectionTotalPaise || !Number.isSafeInteger(roundOff) || roundOff < -50 || roundOff > 49 || !money(total - roundOff)) return unavailable();
  return { available: true, hasPmc: false, pmcLisnoPayablePaise: 0, pmcVendorPayablePaise: 0,
    nonPmcLisnoPayablePaise: total - roundOff, roundOffPaise: roundOff, additionalLisnoPayablePaise: 0,
    lisnoTotalPayablePaise: total, estimateReviewRoundId };
}
