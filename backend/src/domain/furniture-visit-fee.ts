import { FURNITURE_VISIT_FEE_LABEL, FURNITURE_VISIT_FEE_LINE_ID, FURNITURE_VISIT_FEE_PAISE, isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import { ApiError } from "../middleware/errors.js";
import { buildEstimatePmcPayments, readEstimatePmcPaymentSplit } from "./estimate-pmc-payment-split.js";
import { calculateEstimateTotal } from "./estimate-total-rounding.js";

import { allocateEstimatePayables, estimatePriceIncludingGst } from "./estimate-gst-presentation.js";

export const FURNITURE_VISIT_GROSS_PAISE = estimatePriceIncludingGst(FURNITURE_VISIT_FEE_PAISE)!;
const FURNITURE_VISIT_GST_PAISE = FURNITURE_VISIT_GROSS_PAISE - FURNITURE_VISIT_FEE_PAISE;

export function allocateFurnitureVisitQuotePayables(lines: readonly { id?: unknown; catalogueId?: unknown }[], amounts: readonly number[],
  tax: { subtotalPaise: number; gstPaise: number }): number[] {
  const feeIndex = lines.findIndex(isFurnitureVisitFeeLine);
  if (feeIndex < 0 || amounts[feeIndex] !== FURNITURE_VISIT_FEE_PAISE || tax.gstPaise < FURNITURE_VISIT_GST_PAISE) {
    return allocateEstimatePayables(amounts, tax);
  }
  const payables = allocateEstimatePayables(amounts.filter((_, index) => index !== feeIndex), {
    subtotalPaise: tax.subtotalPaise - FURNITURE_VISIT_FEE_PAISE, gstPaise: tax.gstPaise - FURNITURE_VISIT_GST_PAISE
  });
  payables.splice(feeIndex, 0, FURNITURE_VISIT_GROSS_PAISE);
  return payables;
}

export function projectFurnitureVisitFee<T extends Record<string, any>>(estimate: T): T {
  if (estimate.lineItems.some(isFurnitureVisitFeeLine)) return estimate;
  const subtotalPaise = (estimate.subtotalPaise ?? Math.round(estimate.subtotal * 100)) + FURNITURE_VISIT_FEE_PAISE;
  const gstPaise = (estimate.gstPaise ?? Math.round(estimate.gst * 100)) + FURNITURE_VISIT_GST_PAISE;
  const rounded = calculateEstimateTotal(subtotalPaise, gstPaise);
  if (!rounded) throw new ApiError(409, "ESTIMATE_AMOUNT_INVALID", "The quotation total is unavailable.");
  const fee = {
    id: FURNITURE_VISIT_FEE_LINE_ID, catalogueId: FURNITURE_VISIT_FEE_LINE_ID,
    source: "legacy", roomName: "Services", specification: FURNITURE_VISIT_FEE_LABEL,
    unit: "visit", included: true, quantity: 1, rate: FURNITURE_VISIT_FEE_PAISE / 100,
    ratePaise: FURNITURE_VISIT_FEE_PAISE, amount: FURNITURE_VISIT_FEE_PAISE / 100, amountPaise: FURNITURE_VISIT_FEE_PAISE
  };
  const lines: Record<string, any>[] = [...estimate.lineItems, fee];
  const { totalPaise, roundOffPaise } = rounded;
  const payments = estimate.pmcPaymentSummary ? buildEstimatePmcPayments(lines.map(line => {
    const split = readEstimatePmcPaymentSplit(line.pmcPaymentSplit);
    if (!split) return line;
    const discount = split.discountAmountPaise ?? 0;
    return { ...line, pmcMarginSnapshot: { pmcMarginBps: split.marginBps, vendorAmountPaise: split.vendorAmountPaise,
      pmcMarginAmountPaise: split.lisnoAmountPaise + discount, discountAmountPaise: discount } };
  }), { subtotalPaise, gstPaise, totalPaise, roundOffPaise }, estimate.pmcPaymentSummary.version) : { lineItems: lines };
  const lineItems = payments.lineItems.map(({ pmcMarginSnapshot: _internal, ...line }) => line);
  return { ...estimate, ...payments, lineItems, subtotalPaise, gstPaise, totalPaise, roundOffPaise,
    subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100 };
}
