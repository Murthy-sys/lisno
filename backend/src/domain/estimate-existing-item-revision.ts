export type EstimateRevisionApprover = "estimator_sales" | "super_admin";

/** Send changes of exactly 50 basis points to Super Admin without rounding. */
export function estimateRevisionApprover(originalSubtotalPaise: number, proposedSubtotalPaise: number): EstimateRevisionApprover {
  if ([originalSubtotalPaise, proposedSubtotalPaise].some(amount => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new RangeError("Estimate subtotals must be nonnegative integer paise.");
  }
  const original = BigInt(originalSubtotalPaise);
  const proposed = BigInt(proposedSubtotalPaise);
  const delta = proposed > original ? proposed - original : original - proposed;
  return delta === 0n || delta * 10_000n < original * 50n ? "estimator_sales" : "super_admin";
}
