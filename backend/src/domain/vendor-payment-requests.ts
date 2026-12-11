import { z } from "zod";
import { lcDate, lcId, lcVersion } from "./procurement-lifecycle.js";
import { pmcIdempotencyKey } from "./pmc-client-payments.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";
export const createVendorPaymentRequestSchema = z.object({
  orderId: lcId, orderRevisionId: lcId, orderLineId: lcId, milestoneId: lcId,
  sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u), amountPaise: z.number().int().positive().max(MAX_FINANCE_AMOUNT_PAISE),
  dueDate: lcDate, idempotencyKey: pmcIdempotencyKey
}).strict();
export const decideVendorPaymentRequestSchema = z.object({ expectedVersion: lcVersion,
  decision: z.enum(["approve", "reject"]), reason: z.string().trim().min(1).max(2000).optional(), idempotencyKey: pmcIdempotencyKey
}).strict();
