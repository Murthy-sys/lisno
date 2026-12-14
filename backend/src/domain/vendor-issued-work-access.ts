import type { VendorActivation } from "../contracts/vendor-induction.js";

/** Preserve existing access requirements for work already issued to this vendor.
 * Callers must still prove the vendor's current order/assignment membership.
 * New work eligibility must use effectiveStatus, which also requires induction.
 */
export function hasVendorIssuedWorkAccess(activation: VendorActivation | undefined): boolean {
  return activation?.lifecycleStatus === "active" &&
    activation.gates.vendorSelfKpiComplete && activation.gates.procurementKpiComplete;
}
