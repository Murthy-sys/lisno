import { apiClient } from "../../api/client";
import type { QueryClient } from "@tanstack/react-query";
import type { AcknowledgePmcPaymentReceipt, CreatePmcPaymentRequest, DecidePmcPaymentRequest, PmcPaymentRequest, PmcPaymentsPage } from "./pmcPaymentTypes";

export type PmcAudience = "procurement" | "client" | "vendor";
export const pmcPaymentKeys = ["pmc-payments"] as const;
const encode = encodeURIComponent;
export function pmcPaymentPath(audience: PmcAudience, projectId?: string) {
  return audience === "vendor" ? "/vendor/pmc-payments" : `/${audience}/projects/${encode(projectId ?? "")}/pmc-payments`;
}
export function getPmcPayments(audience: PmcAudience, projectId: string | undefined, offset: number, signal?: AbortSignal, orderId?: string) {
  const params = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (orderId) params.set("orderId", orderId);
  if (audience === "vendor" && projectId) params.set("projectId", projectId);
  return apiClient.get<PmcPaymentsPage>(`${pmcPaymentPath(audience, projectId)}?${params}`, { signal, showGlobalLoader: false });
}
export const createPmcPaymentRequest = (projectId: string, command: CreatePmcPaymentRequest) =>
  apiClient.post<PmcPaymentRequest>(`${pmcPaymentPath("procurement", projectId)}/requests`, command);
export const decidePmcPaymentRequest = (projectId: string, requestId: string, command: DecidePmcPaymentRequest) =>
  apiClient.post<PmcPaymentRequest>(`${pmcPaymentPath("client", projectId)}/requests/${encode(requestId)}/decision`, command);
export function submitPmcPaymentReceipt(projectId: string, requestId: string, file: File, fields: Record<string, string>) {
  const body = new FormData();
  body.append("receipt", file);
  Object.entries(fields).forEach(([key, value]) => body.append(key, value));
  return apiClient.postMultipart<PmcPaymentRequest>(`${pmcPaymentPath("client", projectId)}/requests/${encode(requestId)}/receipts`, body);
}
export function submitPmcOrderReceipt(projectId: string, orderId: string, file: File, fields: Record<string, string>) {
  const body = new FormData();
  body.append("receipt", file);
  Object.entries(fields).forEach(([key, value]) => body.append(key, value));
  return apiClient.postMultipart<PmcPaymentRequest>(`${pmcPaymentPath("client", projectId)}/orders/${encode(orderId)}/receipts`, body);
}
export const acknowledgePmcPaymentReceipt = (receiptId: string, command: AcknowledgePmcPaymentReceipt) =>
  apiClient.post<PmcPaymentRequest>(`${pmcPaymentPath("vendor")}/receipts/${encode(receiptId)}/acknowledge`, command);
export const getPmcReceiptFile = (projectId: string, receiptId: string) =>
  apiClient.getBlob(`/projects/${encode(projectId)}/pmc-payments/receipts/${encode(receiptId)}/file`, { showGlobalLoader: false });
export async function refreshPmcPayments(client: QueryClient) {
  await Promise.all([
    ["signoff-payments"], ["vendor-payment-requests"], ["vendor-payment-checks"], pmcPaymentKeys, ["procurement-lifecycle"], ["procurement"], ["execution"], ["vendor", "work"],
    ["vendor-work"], ["project-workflow"], ["client", "projects"], ["project-status"], ["project-manager"],
    ["notifications"], ["procurement-lifecycle-notifications"], ["site-completion"], ["client", "pmc-awards"]
  ].map(queryKey => client.invalidateQueries({ queryKey })));
}
