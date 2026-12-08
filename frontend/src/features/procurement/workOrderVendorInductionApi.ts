export interface WorkOrderVendorInductionState {
  vendorId: string;
  vendorName: string;
  status: "awaiting_vendor" | "submitted" | "approved" | "reopened" | "changes_requested" | "rejected" | "unavailable";
  submittedAt: string | null;
  reviewedAt: string | null;
}

export function hasOutstandingVendorInduction(vendors: readonly WorkOrderVendorInductionState[] | undefined): boolean {
  return vendors?.some(vendor => vendor.status !== "approved") ?? false;
}
