import type { VendorPaymentCoverage, VendorPaymentOrder } from "../contracts/vendor-payment-requests.js";
import { lcConflict, lcSum } from "./procurement-lifecycle.js";

type CoverageOrder = Pick<VendorPaymentOrder, "orderId" | "projectId" | "vendorId" | "orderRevisionId" | "sourceDigest" | "approvedTotalPaise" | "paidPaise" | "balancePaise">;
const validMoney = (value: number | null) => value === null || Number.isSafeInteger(value) && value >= 0;

/** Display coverage only. Never use this subtotal or provisional balance to authorize a payment. */
export function vendorPaymentCoverage(orders: readonly CoverageOrder[]): VendorPaymentCoverage {
  const distinct = new Map<string, CoverageOrder>();
  for (const order of orders) {
    if (!order.orderId || !validMoney(order.approvedTotalPaise) || !validMoney(order.paidPaise)) lcConflict("Stored payment coverage is invalid.");
    const prior = distinct.get(order.orderId);
    if (prior) {
      if (prior.projectId !== order.projectId || prior.vendorId !== order.vendorId || prior.orderRevisionId !== order.orderRevisionId ||
        prior.sourceDigest !== order.sourceDigest || prior.approvedTotalPaise !== order.approvedTotalPaise || prior.paidPaise !== order.paidPaise || prior.balancePaise !== order.balancePaise) {
        lcConflict("Conflicting work-order payment coverage needs review.");
      }
    } else distinct.set(order.orderId, order);
  }
  const rows = [...distinct.values()];
  const paidValues = rows.flatMap(order => order.paidPaise === null ? [] : [order.paidPaise]);
  const knownPaidPaise = paidValues.length ? lcSum(paidValues) : null;
  const awarded = rows.length && rows.every(order => order.approvedTotalPaise !== null) ? lcSum(rows.map(order => order.approvedTotalPaise!)) : null;
  return {
    knownPaidPaise,
    paidKnownOrderCount: paidValues.length,
    paidUnknownOrderCount: rows.length - paidValues.length,
    // Nonnegative checked operands keep this signed difference in the safe integer range.
    balanceAfterKnownPaymentsPaise: awarded === null || knownPaidPaise === null ? null : Number(BigInt(awarded) - BigInt(knownPaidPaise))
  };
}
