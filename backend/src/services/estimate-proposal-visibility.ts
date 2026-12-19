import type { EstimatePdfInput } from "./estimate-pdf.service.js";
import { pdfPayableAmounts } from "./estimate-pdf-pricing.js";

// Already-approved totals include every liability. Filter descriptions after allocating tax.
export function projectProposalPdf(input: EstimatePdfInput): EstimatePdfInput {
  const visible = (line: EstimatePdfInput["lineItems"][number] & { clientVisible?: boolean }) => line.clientVisible !== false;
  if (input.lineItems.every(visible)) return input;
  const included = input.lineItems.filter(line => line.included);
  const payables = pdfPayableAmounts(input, included);
  return { ...input, lineItems: input.lineItems.filter(visible),
    includedPayablesPaise: payables.filter((_, index) => visible(included[index]!)) };
}
