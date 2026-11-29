import { createHash } from "node:crypto";
import { z } from "zod";
import type { CustomCostInputs } from "../contracts/estimate-custom-costing.js";

export const customCostInputsSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unit"), baseCostPaise: z.number().int().safe().nonnegative().nullable() }).strict(),
  z.object({ kind: z.literal("components"), components: z.array(z.object({
    componentId: z.string().trim().min(1).max(500),
    laborCostPaise: z.number().int().safe().nonnegative().nullable(),
    materialCostPaise: z.number().int().safe().nonnegative().nullable()
  }).strict()).min(1).max(50).refine(rows => new Set(rows.map(row => row.componentId)).size === rows.length) }).strict()
]);

export function customCostDigest(value: unknown): string {
  const stable = (input: unknown): unknown => Array.isArray(input) ? input.map(stable) : input && typeof input === "object"
    ? Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)])) : input;
  return createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
}

export function isCustomCostLine(line: Record<string, unknown>): boolean {
  return line.source === "configuration" && line.itemType === "main_line" && line.customizationType === "custom";
}

export function customCostInputsComplete(costs: CustomCostInputs): boolean {
  const positive = (value: number | null) => value !== null && Number.isSafeInteger(value) && value > 0;
  return costs.kind === "unit" ? positive(costs.baseCostPaise) : costs.components.length > 0 &&
    costs.components.every(row => positive(row.laborCostPaise) && positive(row.materialCostPaise));
}

/** Approval survives reassignment; a requested revision closes only its original review round. */
export function customCostRoundClosed(input: {
  hasCurrentApproval: boolean;
  sourceFingerprint: string;
  assignmentVersion: number;
  workingDecisionId: string | null;
  decision: { _id: unknown; action: string; sourceFingerprint: string; assignmentVersion: number } | null;
}): boolean {
  return input.hasCurrentApproval || !!input.decision && input.decision.action === "changes_requested" &&
    String(input.decision._id) === input.workingDecisionId &&
    input.decision.sourceFingerprint === input.sourceFingerprint &&
    input.decision.assignmentVersion === input.assignmentVersion;
}

/** A stale custom price never falls back to the shared Configuration base. */
export function clearCustomCostSelling<T extends Record<string, any>>(line: T): T {
  const next = { ...line, rateSource: "configuration", ratePaise: null, rate: null,
    amountPaise: line.included ? null : 0, amount: line.included ? null : 0 };
  for (const key of ["customCostApproval", "pricingBasis", "componentPricing", "aggregatePricing", "pmcMarginSnapshot", "pmcPaymentSplit", "pmcVendorPayable"]) delete next[key];
  return next;
}
