import { apiClient } from "../../api/client";
import { acknowledgePmcPaymentReceipt, getPmcReceiptFile } from "../pmc-payments/pmcPaymentApi";

export interface VendorPaymentCheck {
  id: string;
  source: "pmc" | "lisno";
  payer: "client" | "lisno";
  projectId: string;
  projectName: string;
  orderId: string;
  orderNumber: string;
  vendorId: string;
  amountPaise: number;
  paidAt: string;
  recordedAt: string;
  method: string;
  reference: string;
  mainLineScope?: Array<{ orderLineId: string; mainLineId: string | null; mainLineName: string | null; itemName: string }>;
  milestones: Array<{ id: string; name: string; amountPaise: number }>;
  status: "pending" | "acknowledged" | "reversed" | "unavailable";
  acknowledgedAt: string | null;
  canAcknowledge: boolean;
  blockers: Array<{ code: string; message: string }>;
  evidence: Array<{ id: string; fileName: string; mimeType: string }>;
  pmc: { requestId: string; expectedVersion: number; expectedRequestVersion: number } | null;
}
export type VendorPaymentFilter = "all" | "pending" | "acknowledged";
export interface VendorPaymentChecksSummary { totalAmountPaise: number; acknowledged: number; pending: number; }
export interface VendorPaymentChecksPage { items: VendorPaymentCheck[]; total: number; limit: number; offset: number; summary?: VendorPaymentChecksSummary; }
export const vendorPaymentCheckKeys = ["vendor-payment-checks"] as const;
const encode = encodeURIComponent;
export function getVendorPaymentChecks(status: VendorPaymentFilter, offset: number, signal?: AbortSignal, search?: string) {
  const params = new URLSearchParams({ status, offset: String(offset), limit: "20" });
  if (search?.trim()) params.set("search", search.trim());
  return apiClient.get<VendorPaymentChecksPage>(`/vendor/payment-checks?${params}`, { signal, showGlobalLoader: false });
}
export async function acknowledgeVendorPayment(payment: VendorPaymentCheck, idempotencyKey: string): Promise<void> {
  if (payment.source === "pmc") {
    if (!payment.pmc) return Promise.reject(new Error("Refresh this payment before acknowledging it."));
    await acknowledgePmcPaymentReceipt(payment.id, {
      expectedVersion: payment.pmc.expectedVersion, expectedRequestVersion: payment.pmc.expectedRequestVersion, idempotencyKey
    });
    return;
  }
  await apiClient.post<VendorPaymentCheck>(`/vendor/payment-checks/${encode(payment.id)}/acknowledge`, { idempotencyKey });
}
export function getVendorPaymentEvidence(payment: VendorPaymentCheck, evidenceId: string) {
  return payment.source === "pmc" ? getPmcReceiptFile(payment.projectId, payment.id)
    : apiClient.getBlob(`/vendor/payment-checks/${encode(payment.id)}/evidence/${encode(evidenceId)}/file`, { showGlobalLoader: false });
}
