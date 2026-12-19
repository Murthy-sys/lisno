import { multiplyMoneyByQuantity, parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";
import { allocateEstimatePayables } from "./estimate-gst-presentation.js";

export type EstimateTax = { subtotalPaise: number; gstPaise: number };

export interface QuantityPriceLine {
  quantity: number;
  ratePaise?: number | null;
  amountPaise?: number | null;
  rate?: number | null;
  amount?: number | null;
  rateSource?: "configuration" | "manual" | "designer_approved";
  customizationType?: "standard" | "custom";
  pricingMode?: "pmc" | "sub_vendor" | "in_house";
  pmcVendorPayable?: boolean;
  pmcPaymentSplit?: { version: number };
}

export function recordedPaise(paise: number | null | undefined, rupees: number | null | undefined): number {
  const amount = paise ?? (rupees != null && rupees >= 0 ? Math.round(rupees * 100) : NaN);
  if (!Number.isSafeInteger(amount) || amount < 0) throw new TypeError("The estimate needs a complete recorded amount.");
  return amount;
}

const indianIntegers = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export function formatEstimatePaise(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new TypeError("The quotation has an invalid amount.");
  const amount = BigInt(paise), fraction = amount % 100n;
  return indianIntegers.format(amount / 100n) + (fraction ? `.${String(fraction).padStart(2, "0")}` : "");
}

export function recordedEstimateGrossRate(ratePaise: number, tax?: EstimateTax): number {
  return allocateEstimatePayables([ratePaise], tax)[0]!;
}

const quantityScale = 6;
const decimalQuantity = new Intl.NumberFormat("en-IN", { useGrouping: false, maximumFractionDigits: quantityScale });

// The net unit rate and the full line can be rounded independently to paise.
// Their half-paise intervals must overlap after scaling the unit rate by quantity.
function fitsRatePrecision(quantity: string, ratePaise: number, amountPaise: number): boolean {
  const scale = 10n ** BigInt(quantityScale);
  const units = parseScaledDecimal(quantity, quantityScale);
  const difference = BigInt(amountPaise) * scale - BigInt(ratePaise) * units;
  return 2n * (difference < 0n ? -difference : difference) < units + scale;
}

/** Explain the displayed rate extension without re-pricing or inferring a specific discount or minimum-quantity policy. */
export function estimateQuantityPriceDetail(line: QuantityPriceLine, grossRate: number | null, grossAmount: number,
  tax: EstimateTax | undefined, currencyPrefix: string): string | null {
  if (grossRate === null || line.pricingMode === "pmc" || line.pmcVendorPayable || line.pmcPaymentSplit) return null;
  const quantity = decimalQuantity.format(line.quantity);
  const extension = multiplyMoneyByQuantity(grossRate, quantity, quantityScale);
  const adjustment = grossAmount - extension;
  if (!adjustment) return null;

  const rate = recordedPaise(line.ratePaise, line.rate);
  const amount = recordedPaise(line.amountPaise, line.amount);
  const standard = line.rateSource === "configuration" && line.customizationType !== "custom";
  // Cumulative tax allocation may shift one paise between adjacent lines.
  const taxMatches = Math.abs(recordedEstimateGrossRate(amount, tax) - grossAmount) <= 1;
  const netExtension = multiplyMoneyByQuantity(rate, quantity, quantityScale);
  let label = "adjustment";
  if (taxMatches && (netExtension === amount || standard && fitsRatePrecision(quantity, rate, amount))) {
    label = "rounding";
  } else if (taxMatches && standard && amount > netExtension && adjustment > 0) {
    label = "quantity adjustment";
  }
  const money = (paise: number) => `${currencyPrefix}${formatEstimatePaise(paise)}`;
  return `At listed rate ${money(extension)} ${adjustment > 0 ? "+" : "-"} ${label} ${money(Math.abs(adjustment))} = ${money(grossAmount)}`;
}
