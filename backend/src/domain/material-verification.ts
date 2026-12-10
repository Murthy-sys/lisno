import { z } from "zod";
import { lcCommand, lcEvidenceIds, lcId, lcInstant, lcPage, lcReason } from "./procurement-lifecycle.js";

export { MATERIAL_VERIFICATION_ROLES, type MaterialVerificationRole } from "./ai-estimator-knowledge-material.js";
export const MATERIAL_VERIFICATION_STAGES = ["before_delivery", "after_delivery"] as const;
export const MATERIAL_VERIFICATION_ACTION = "material_verification.record";

export const materialVerificationQuerySchema = lcPage.extend({ stage: z.enum(MATERIAL_VERIFICATION_STAGES).optional(), scopeId: lcId.optional() });
export const materialVerificationResultSchema = z.object({
  ...lcCommand, scopeId: lcId.optional(), performedAt: lcInstant, result: z.enum(["pass", "fail"]), remarks: lcReason,
  evidenceIds: lcEvidenceIds, correctionReason: lcReason.optional(),
  finding: z.object({ ownerId: lcId, dueAt: lcInstant }).strict().optional()
}).strict().refine(value => !value.finding || value.result === "fail", "A corrective finding belongs to a failed result.");
