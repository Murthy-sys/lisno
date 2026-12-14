import type { VendorActivation, VendorLifecycleStatus } from "../contracts/vendor-induction.js";

export type VendorActivationGates = VendorActivation["gates"];

/** Lifecycle overrides activation; current KPI assessments and approved induction are required. */
export function deriveVendorActivation(lifecycleStatus: VendorLifecycleStatus, gates: VendorActivationGates): VendorActivation {
  const effectiveStatus = lifecycleStatus === "archived" ? "archived"
    : lifecycleStatus === "inactive" ? "inactive"
      : gates.vendorSelfKpiComplete && gates.procurementKpiComplete && gates.inductionApproved ? "active" : "under_review";
  return { lifecycleStatus, effectiveStatus, gates };
}
