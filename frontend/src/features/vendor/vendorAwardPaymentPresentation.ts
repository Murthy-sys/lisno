import type { VendorPaymentOrder, VendorPaymentWorkspace } from "./vendorPaymentRequestsApi";

/** Only complete integer-paise metrics may be presented as a group total. */
export function completePaymentSum(values: readonly (number | null | undefined)[]): number | null {
  if (!values.length || values.some(value => value == null || !Number.isSafeInteger(value))) return null;
  const sum = values.reduce<bigint>((total, value) => total + BigInt(value!), 0n);
  return sum <= BigInt(Number.MAX_SAFE_INTEGER) && sum >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(sum) : null;
}

export function distinctPaymentOrders(orders: readonly VendorPaymentOrder[]): VendorPaymentOrder[] {
  const seen = new Set<string>();
  return orders.filter(order => {
    if (seen.has(order.orderId)) return false;
    seen.add(order.orderId);
    return true;
  });
}

export function paymentPercentages(summary: VendorPaymentWorkspace["summary"]): { paid: number; balance: number } | null {
  const { approvedTotalPaise: total, paidPaise: paid, balancePaise: balance } = summary;
  if (summary.incompleteOrderCount > 0 || (summary.paidUnknownOrderCount ?? 0) > 0) return null;
  if ([total, paid, balance].some(value => value == null || !Number.isSafeInteger(value) || value < 0) || total! <= 0) return null;
  if (BigInt(paid!) + BigInt(balance!) !== BigInt(total!)) return null;
  // Round with integer arithmetic so complementary percentages always total 100.
  const paidPercent = Number((BigInt(paid!) * 100n + BigInt(total!) / 2n) / BigInt(total!));
  return { paid: paidPercent, balance: 100 - paidPercent };
}

/** Display-only coverage supplied by the backend; never a request/payment limit. */
export function paymentSummaryCoverage(summary: VendorPaymentWorkspace["summary"], orderCount: number) {
  const { paidKnownOrderCount: known, paidUnknownOrderCount: unknown, knownPaidPaise: paid } = summary;
  if (summary.paidPaise !== null || !Number.isSafeInteger(known) || !Number.isSafeInteger(unknown)
    || known! <= 0 || unknown! <= 0 || known! + unknown! !== orderCount
    || paid == null || !Number.isSafeInteger(paid) || paid < 0) return null;
  const awarded = summary.approvedTotalPaise;
  const provisional = summary.balanceAfterKnownPaymentsPaise;
  const validBalance = awarded != null && Number.isSafeInteger(awarded) && awarded >= 0
    && provisional != null && Number.isSafeInteger(provisional)
    && BigInt(awarded) - BigInt(paid) === BigInt(provisional);
  return { knownPaidPaise: paid, unknownOrderCount: unknown!, balanceAfterKnownPaymentsPaise: validBalance ? provisional : null };
}
