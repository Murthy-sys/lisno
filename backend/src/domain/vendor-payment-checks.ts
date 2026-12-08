import { z } from "zod";

export const vendorPaymentChecksQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  status: z.enum(["all", "pending", "acknowledged"]).default("all")
}).strict();
export const acknowledgeVendorPaymentInput = z.object({
  idempotencyKey: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/u)
}).strict();
