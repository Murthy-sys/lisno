import { z } from "zod";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
export const assessmentSchema = z.object({
  expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/u),
  invoiceNumber: z.string().trim().min(1).max(120), invoiceDate: date,
  invoiceEvidenceReference: z.string().trim().min(4).max(500),
  invoiceTotalPaise: z.number().int().positive(),
  tdsBasisPaise: z.number().int().min(0),
  tdsRateBasisPoints: z.number().int().min(0).max(10_000),
  withholdingEffectiveDate: date,
  withholdingRuleReference: z.string().trim().min(4).max(500),
  reason: z.string().trim().min(10).max(2_000)
}).strict();
