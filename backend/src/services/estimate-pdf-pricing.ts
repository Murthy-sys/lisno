import { allocateFurnitureVisitQuotePayables } from "../domain/furniture-visit-fee.js";
import { estimateQuantityPriceDetail, formatEstimatePaise as formatPdfPaise, recordedPaise } from "../domain/estimate-quantity-presentation.js";
import type { EstimatePdfInput, EstimatePdfLine } from "./estimate-pdf.service.js";

export { recordedEstimateGrossRate } from "../domain/estimate-quantity-presentation.js";
export { formatPdfPaise, recordedPaise };

export function estimatePdfTax(input: Pick<EstimatePdfInput, "subtotalPaise" | "subtotal" | "gstPaise" | "gst">) {
  return { subtotalPaise: recordedPaise(input.subtotalPaise, input.subtotal), gstPaise: recordedPaise(input.gstPaise, input.gst) };
}

export function quantityPriceDetails(line: EstimatePdfLine, grossRate: number | null, grossAmount: number,
  tax: ReturnType<typeof estimatePdfTax>, currency: string): string[] {
  if (line.source !== "configuration") return [];
  const detail = estimateQuantityPriceDetail(line, grossRate, grossAmount, tax, `${currency} `);
  return detail ? [detail] : [];
}

/** A projected rendition carries only visible shares from the original snapshot allocation. */
export function pdfPayableAmounts(input: EstimatePdfInput, included: EstimatePdfLine[]) {
  const amounts = included.map(line => recordedPaise(line.amountPaise, line.amount));
  const allocated = input.includedPayablesPaise ?? allocateFurnitureVisitQuotePayables(included, amounts, estimatePdfTax(input));
  if (allocated.length !== amounts.length || allocated.some((gross, index) => !Number.isSafeInteger(gross) || gross < amounts[index]!)) {
    throw new TypeError("The estimate has invalid tax-inclusive line amounts.");
  }
  return allocated;
}

export function pmcFeeDetails(line: EstimatePdfLine, currency: string): string[] {
  const split = line.pmcPaymentSplit;
  if (split?.version !== 2) return [];
  return [
    `Tentative vendor price (no GST): ${currency} ${formatPdfPaise(split.vendorPayablePaise)}`,
    `Lisno PMC fee before GST (maximum ${split.marginBps / 100}%): ${currency} ${formatPdfPaise(split.lisnoAmountPaise)}`
  ];
}

export function vendorOnly(input: EstimatePdfInput) {
  const included = input.lineItems.filter(line => line.included);
  return input.pmcPaymentSummary?.version !== 2 && included.length > 0 && included.every(line => line.pricingMode === "pmc" && line.pmcVendorPayable === true) &&
    included.reduce((sum, line) => sum + BigInt(recordedPaise(line.amountPaise, line.amount)), 0n) === BigInt(estimatePdfTax(input).subtotalPaise);
}
