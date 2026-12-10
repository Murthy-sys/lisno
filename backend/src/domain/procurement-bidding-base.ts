import type { ProcurementBiddingBase, ProcurementBiddingBaseReady } from "../contracts/procurement-bidding-base.js";
import { multiplyMoneyByQuantity, parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";

export function unavailableBiddingBase(code: string, message: string): ProcurementBiddingBase {
  return { state: "unavailable", code, message };
}

/** Sum base rates once, then extend the common unit reference using the approved UOM precision. */
export function createProcurementBiddingBase(input: Omit<ProcurementBiddingBaseReady,
  "state" | "version" | "currency" | "unitRatePaise" | "totalPaise"> & { quantityScale: number }): ProcurementBiddingBase {
  try {
    const components = input.provenance.components;
    if (!components.length || parseScaledDecimal(input.quantity, input.quantityScale) <= 0n) throw new RangeError();
    const identities = new Set<string>();
    let rate = 0n;
    for (const component of components) {
      const identity = JSON.stringify([component.componentId ?? null, component.kind]);
      if (identities.has(identity) || !Number.isSafeInteger(component.baseRatePaise) || component.baseRatePaise < 0 ||
        component.baseRatePaise > MAX_FINANCE_AMOUNT_PAISE) throw new RangeError();
      identities.add(identity); rate += BigInt(component.baseRatePaise);
    }
    if (input.mode === "in_house" && components.some(component => component.kind === "unit" ||
      !identities.has(JSON.stringify([component.componentId ?? null, component.kind === "labour" ? "material" : "labour"])))) throw new RangeError();
    if (input.mode === "sub_vendor" && (components.length !== 1 || components[0]!.kind !== "unit")) throw new RangeError();
    if (rate > BigInt(MAX_FINANCE_AMOUNT_PAISE)) throw new RangeError();
    const unitRatePaise = Number(rate);
    const totalPaise = multiplyMoneyByQuantity(unitRatePaise, input.quantity, input.quantityScale);
    if (totalPaise > MAX_FINANCE_AMOUNT_PAISE) throw new RangeError();
    const { quantityScale: _scale, ...reference } = input;
    return { ...reference, state: "ready", version: 1, currency: "INR", unitRatePaise, totalPaise };
  } catch {
    return unavailableBiddingBase("BIDDING_BASE_UNAVAILABLE", "The saved base costs or approved quantity cannot form a complete bidding reference.");
  }
}
