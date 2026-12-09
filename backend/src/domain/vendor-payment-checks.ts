import { z } from "zod";
import type { VendorPaymentCheck, VendorPaymentChecksSummary } from "../contracts/vendor-payment-checks.js";

export const vendorPaymentChecksQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  status: z.enum(["all", "pending", "acknowledged"]).default("all"),
  search: z.string().trim().max(200).optional()
}).strict();
export const acknowledgeVendorPaymentInput = z.object({
  idempotencyKey: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/u)
}).strict();

/** Summarize authorized current receipts, never paginated or historical status rows. */
export function summarizeVendorPaymentChecks(rows: readonly VendorPaymentCheck[]): VendorPaymentChecksSummary {
  return rows.reduce<VendorPaymentChecksSummary>((summary, row) => {
    if (row.status === "pending" || row.status === "acknowledged") {
      summary.totalAmountPaise += row.amountPaise;
      summary[row.status]++;
    }
    return summary;
  }, { totalAmountPaise: 0, acknowledged: 0, pending: 0 });
}

export function matchesVendorPaymentSearch(row: VendorPaymentCheck, search?: string): boolean {
  const needle = search?.toLowerCase();
  return !needle || [row.projectName, row.orderNumber, row.reference].some(value => value.toLowerCase().includes(needle));
}
