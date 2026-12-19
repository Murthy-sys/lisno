import { KnowledgeCalculationError } from "../../backend/src/domain/ai-estimator-knowledge-calculation.js";
import { estimateQuantityPriceDetail, type EstimateTax, type QuantityPriceLine } from "../../backend/src/domain/estimate-quantity-presentation.js";

/** A missing or out-of-range rate extension must not hide a valid recorded payable in the workspace. */
export function proposalQuantityPriceDetail(line: QuantityPriceLine, grossRate: number | null, grossAmount: number | undefined, tax?: EstimateTax) {
  if (grossRate === null || grossAmount === undefined || line.ratePaise == null || line.amountPaise == null ||
    !Number.isFinite(line.quantity) || line.quantity < 0) return null;
  try {
    return estimateQuantityPriceDetail(line, grossRate, grossAmount, tax, "₹");
  } catch (error) {
    if (error instanceof KnowledgeCalculationError && error.code === "UNSAFE_RESULT") return null;
    throw error;
  }
}
