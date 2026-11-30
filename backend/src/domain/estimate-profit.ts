import { KnowledgeCalculationError, parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";

export interface EstimateProfitScope {
  baseRatePaise: number;
  profitBps: number;
}

export type EstimateProfitPricing = Partial<Record<"sub_vendor" | "in_house", EstimateProfitScope[]>>;

export function calculateEstimateSellingAmountPaise(scopes: readonly EstimateProfitScope[] | undefined, quantity: number, quantityScale: number): number | null {
  if (!scopes?.length) return null;
  try {
    const quantityUnits = parseScaledDecimal(String(quantity), quantityScale);
    const basisPoints = 10_000n;
    const divisor = basisPoints * 10n ** BigInt(quantityScale);
    const total = scopes.reduce((sum, scope) => {
      if (!Number.isSafeInteger(scope.baseRatePaise) || scope.baseRatePaise < 0 ||
        !Number.isSafeInteger(scope.profitBps) || scope.profitBps < 0 || scope.profitBps > 9_999) {
        throw new KnowledgeCalculationError("INVALID_BASIS_POINTS", "Configured profit inputs are invalid.");
      }
      const sellingMultiplier = basisPoints + BigInt(scope.profitBps);
      const extendedSelling = BigInt(scope.baseRatePaise) * quantityUnits * sellingMultiplier;
      return sum + (extendedSelling + divisor / 2n) / divisor;
    }, 0n);
    return total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : null;
  } catch (error) {
    if (error instanceof KnowledgeCalculationError) return null;
    throw error;
  }
}
