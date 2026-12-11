import { KnowledgeCalculationError, parseScaledDecimal, multiplyMoneyByQuantity, calculateMarginSellingPrice } from "./ai-estimator-knowledge-calculation.js";

import { calculateKnowledgeModeBaseRate } from "./ai-estimator-knowledge-mode-calculation.js";

export const ESTIMATE_LOW_QUANTITY_FORMULA = "configuration_margin_v3";
export interface EstimateLowQuantityPolicy { limit: string; impactBps: number }
export interface EstimateProfitScope {
  baseRatePaise: number;
  /** Existing wire name for the configured maximum gross margin, in basis points. */
  profitBps: number;
  /** Absent only for intentional manual/legacy arithmetic, never incomplete Configuration. */
  lowQuantity?: EstimateLowQuantityPolicy;
}
export type EstimateProfitPricing = Partial<Record<"sub_vendor" | "in_house", EstimateProfitScope[]>>;
export interface EstimateSellingBreakdown {
  /** Selling price without low-quantity impact, using gross margin. */
  baseSellingPaise: number;
  /** Base-cost impact only; excludes the margin attributable to impact. */
  lowQuantityImpactPaise: number;
  /** Selling price on adjusted cost; not baseSellingPaise + lowQuantityImpactPaise. */
  totalPaise: number;
}

export function readEstimateLowQuantityPolicy(settings: unknown, quantityScale?: number): EstimateLowQuantityPolicy | null {
  if (!settings || typeof settings !== "object") return null;
  const value = settings as Record<string, unknown>;
  const impactBps = value.impactBps === undefined ? 1000 : value.impactBps;
  if (typeof value.lowQuantityLimit !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value.lowQuantityLimit) ||
      value.lowQuantityLimit.length > 64 || !Number.isSafeInteger(impactBps) || Number(impactBps) < 0 || Number(impactBps) > Number.MAX_SAFE_INTEGER - 10_000) return null;
  try { parseScaledDecimal(value.lowQuantityLimit, quantityScale ?? Math.min(value.lowQuantityLimit.split(".")[1]?.length ?? 0, 18)); }
  catch (error) { if (error instanceof KnowledgeCalculationError) return null; throw error; }
  return { limit: value.lowQuantityLimit, impactBps: Number(impactBps) };
}

function calculate(scopes: readonly EstimateProfitScope[] | undefined, quantity: number, quantityScale: number, applyImpact: boolean): EstimateSellingBreakdown | null {
  if (!scopes?.length) return null;
  try {
    const quantityText = String(quantity);
    parseScaledDecimal(quantityText, quantityScale);
    let base = 0n;
    let impact = 0n;
    let total = 0n;
    for (const scope of scopes) {
      if (!scope || !Number.isSafeInteger(scope.baseRatePaise) || scope.baseRatePaise < 0 || !Number.isSafeInteger(scope.profitBps) || scope.profitBps < 0 || scope.profitBps > 9_999) return null;
      const baseAmount = multiplyMoneyByQuantity(scope.baseRatePaise, quantityText, quantityScale);
      let adjustedAmount = baseAmount;
      if (scope.lowQuantity !== undefined) {
        const policy = scope.lowQuantity;
        if (!policy || !Number.isSafeInteger(policy.impactBps) || !readEstimateLowQuantityPolicy({ lowQuantityLimit: policy.limit, impactBps: policy.impactBps }, applyImpact ? quantityScale : undefined)) return null;
        if (applyImpact) {
          // Match Configuration: round adjusted unit cost, extend quantity, then apply gross margin.
          adjustedAmount = calculateKnowledgeModeBaseRate({ baseRatePaise: scope.baseRatePaise,
            lowQuantityLimit: policy.limit, impactBps: policy.impactBps,
            quantity: quantityText, quantityScale }, "inclusive").revisedAmountPaise;
        }
      }
      base += BigInt(calculateMarginSellingPrice(baseAmount, scope.profitBps));
      impact += BigInt(adjustedAmount - baseAmount);
      total += BigInt(calculateMarginSellingPrice(adjustedAmount, scope.profitBps));
    }
    return total <= BigInt(Number.MAX_SAFE_INTEGER) ? { baseSellingPaise: Number(base), lowQuantityImpactPaise: Number(impact), totalPaise: Number(total) } : null;
  } catch (error) { if (error instanceof KnowledgeCalculationError) return null; throw error; }
}
export function calculateEstimateSellingBreakdown(scopes: readonly EstimateProfitScope[] | undefined, quantity: number, quantityScale: number): EstimateSellingBreakdown | null {
  return calculate(scopes, quantity, quantityScale, true);
}
export function calculateEstimateSellingAmountPaise(scopes: readonly EstimateProfitScope[] | undefined, quantity: number, quantityScale: number): number | null {
  return calculateEstimateSellingBreakdown(scopes, quantity, quantityScale)?.totalPaise ?? null;
}
/** Catalogue metadata remains a standard rate; eligibility always uses measured quantity. */
export function calculateEstimateStandardSellingAmountPaise(scopes: readonly EstimateProfitScope[] | undefined, quantity: number, quantityScale: number): number | null {
  return calculate(scopes, quantity, quantityScale, false)?.totalPaise ?? null;
}
