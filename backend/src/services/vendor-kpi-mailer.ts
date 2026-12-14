export interface VendorKpiMailMessage {
  readonly recipient: { readonly name: string; readonly email: string };
  readonly kpi: { readonly rawToken: string; readonly expiresAt: string } | null;
  readonly induction: { readonly rawToken: string; readonly expiresAt: string; readonly changeNote: string | null } | null;
  readonly inductionStatus: "required" | "awaiting_review" | "approved" | "changes_requested" | "rejected" | "reopened";
}
interface EnabledVendorKpiMailer { sendRequest(input: VendorKpiMailMessage): Promise<void> }
export type VendorKpiMailer =
  | { readonly deliveryKind: "disabled" }
  | (EnabledVendorKpiMailer & { readonly deliveryKind: "external" })
  | (EnabledVendorKpiMailer & { readonly deliveryKind: "local_test" });
