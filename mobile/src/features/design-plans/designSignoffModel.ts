import { z } from "zod";
import type { DesignSignoffView } from "../../../../shared/projects/designSignoff";
import { ApiProtocolError } from "../../core/http/apiClient";

const id = z.string().min(1);
const positive = z.number().int().safe().positive();
const timestamp = z.string().refine(value => Number.isFinite(Date.parse(value)), "Invalid timestamp");
const sourceSchema = z.object({
  reviewRoundId: id, designPlanVersion: positive, designScopeRevision: positive.nullable(),
  designLifecycleVersion: z.number().int().safe().nonnegative(), sourceDigest: id, assignmentDigest: id
});
const signatureSchema = z.object({
  id, reviewRoundId: id, designPlanVersion: positive, designScopeRevision: positive.nullable(),
  sourceDigest: id, signerId: id, signerName: id, signedAt: timestamp,
  declarationVersion: positive, note: z.string().nullable()
});
export const designSignoffSchema = z.object({
  projectId: id, estimateId: id.nullable(),
  state: z.enum(["awaiting_client_approval", "awaiting_designer_signoff", "signed_off", "stale", "source_issue"]),
  responsibleDesigner: z.object({ id, name: id }).nullable(), source: sourceSchema.nullable(),
  clientApproval: z.object({ at: timestamp, actorId: id, actorName: z.string().nullable(), source: z.enum(["client_portal", "admin_proof"]).nullable() }).nullable(),
  signoff: signatureSchema.nullable(), canSignOff: z.boolean(), procurementAllowed: z.boolean(),
  blockers: z.array(z.object({ code: id, message: id }))
}).superRefine((value, context) => {
  const source = value.source; const signature = value.signoff;
  if (value.procurementAllowed !== (value.state === "signed_off") ||
    value.state === "signed_off" && (!source || !signature || !value.clientApproval || !value.estimateId ||
      source.reviewRoundId !== signature.reviewRoundId || source.designPlanVersion !== signature.designPlanVersion ||
      source.designScopeRevision !== signature.designScopeRevision || source.sourceDigest !== signature.sourceDigest) ||
    value.canSignOff && (!source || !value.clientApproval || !value.responsibleDesigner || !value.estimateId ||
      !["awaiting_designer_signoff", "stale"].includes(value.state))) {
    context.addIssue({ code: "custom", message: "Inconsistent Design signoff state" });
  }
});

export function parseDesignSignoff(value: unknown, projectId: string, estimateId?: string): DesignSignoffView {
  const parsed = designSignoffSchema.safeParse(value);
  if (!parsed.success || parsed.data.projectId !== projectId || estimateId !== undefined && parsed.data.estimateId !== estimateId) throw new ApiProtocolError();
  return parsed.data;
}

/** Optional legacy DTO fields remain readable, but never grant permission to mutate. */
export function currentProcurementSignoff(value: unknown, projectId: string): DesignSignoffView | null {
  const parsed = designSignoffSchema.safeParse(value);
  return parsed.success && parsed.data.projectId === projectId ? parsed.data : null;
}
