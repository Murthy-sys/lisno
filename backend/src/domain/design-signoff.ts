import { createHash } from "node:crypto";
import { z } from "zod";

export const DESIGN_SIGNOFF_DECLARATION_VERSION = 1;
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
export const designSignoffSchema = z.object({
  expectedReviewRoundId: z.string().trim().min(1).max(160),
  expectedDesignPlanVersion: z.number().int().positive(),
  expectedDesignLifecycleVersion: z.number().int().nonnegative(),
  expectedSourceDigest: digest,
  expectedAssignmentDigest: digest,
  confirmation: z.literal(true),
  note: z.string().trim().max(2000).nullable(),
  idempotencyKey: z.string().trim().min(8).max(128)
}).strict();

export const clientDesignSignoffSchema = designSignoffSchema.omit({ expectedAssignmentDigest: true, note: true });

/** Canonical keys keep immutable-source digests independent of BSON property order. */
export function designSignoffDigest(value: unknown): string {
  function canonical(value: unknown): unknown {
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
      .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
    return value;
  }
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}
