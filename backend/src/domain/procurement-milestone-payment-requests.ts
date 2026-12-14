import { assessmentSchema } from "./invoice-assessment.js";
import { z } from "zod";
import { lcCommand, lcDate, lcId, lcReason, lcPage, lcInstant, lcEvidenceIds } from "./procurement-lifecycle.js";
import { paymentMoney } from "./procurement-payments.js";
const details = { amountKind: z.literal("scheduled_gross_v1").optional(), preparationDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional(), orderId: lcId, milestoneId: lcId, amountPaise: paymentMoney.positive(), dueDate: lcDate, reason: lcReason };
export const milestoneRequestCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...lcCommand, ...details, action: z.literal("create") }).strict(),
  z.object({ ...lcCommand, ...details, action: z.literal("update"), requestId: lcId }).strict(),
  z.object({ ...lcCommand, action: z.literal("submit"), requestId: lcId, preparationDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional() }).strict()
]);
export const financialReviewSchema = z.object({
  legacySourceConfirmed: z.literal(true).optional(), legacyPreparationDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
  opening: z.object({ confirmed: z.literal(true), reconciliationId: lcId, evidenceIds: lcEvidenceIds,
    balances: z.array(z.object({ milestoneId: lcId, amountPaise: paymentMoney }).strict()).min(1) }).strict().optional(),
  advanceWithholdingPaise: paymentMoney.optional(),
  invoiceAssessment: assessmentSchema.omit({ idempotencyKey: true }).optional(),
  invoiceAllocations: z.array(z.object({ milestoneId: lcId, grossPaise: paymentMoney, withholdingPaise: paymentMoney }).strict()).min(1).optional()
}).strict();
export const milestoneRequestDecisionSchema = z.object({ ...lcCommand, decision: z.enum(["approve", "reject", "return"]), reason: lcReason, requestRevisionId: lcId.optional(), expectedPaymentVersion: z.number().int().nonnegative().optional(), financialReview: financialReviewSchema.optional() }).strict();
export const milestoneRequestStatuses = ["draft", "pending", "changes_requested", "rejected", "approved", "partially_paid", "paid_awaiting_acknowledgement", "acknowledged", "no_payment_required"] as const;
export const milestoneRequestListSchema = lcPage.extend({
  projectId: lcId.optional(), orderId: lcId.optional(),
  search: z.string().trim().max(200).optional(), status: z.enum(milestoneRequestStatuses).optional()
});

export const milestoneRequestApproveRecordSchema = z.object({
  ...lcCommand, financialReview: financialReviewSchema.optional(), requestRevisionId: lcId, expectedPaymentVersion: z.number().int().nonnegative(),
  transactionId: lcId, amountPaise: paymentMoney.positive().optional(), paidAt: lcInstant.optional(),
  reviewedPreparationDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
  method: z.enum(["bank_transfer", "upi", "cheque", "cash", "other"]),
  reference: z.string().trim().min(1).max(160), evidenceIds: lcEvidenceIds.refine(ids => ids.length > 0, "Payment receipt is required."),
  reason: lcReason.optional(), note: z.string().trim().max(2000).optional()
}).strict();

export const milestoneRequestRecordSchema = milestoneRequestApproveRecordSchema;
