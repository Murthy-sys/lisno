import { apiClient } from "../../api/client";
import type { ProcurementMilestonePaymentRequest, ProcurementMilestonePaymentRequestsPage, MilestoneRequestPreparation, MilestoneRequestDetail } from "../../../../shared/procurement/milestone-payment-requests";
export type * from "../../../../shared/procurement/milestone-payment-requests";
export type MilestoneRequestAudience = "procurement" | "finance" | "admin";
export interface MilestoneRequestFilters { search?: string; status?: ProcurementMilestonePaymentRequest["status"]; limit?: number; }
export const milestoneRequestKeys = (actorId: string, audience: MilestoneRequestAudience, projectId?: string, orderId?: string, offset = 0, filters: MilestoneRequestFilters = {}) => ["procurement-lifecycle", "milestone-requests", actorId, audience, projectId, orderId, offset, filters] as const;
export function getMilestoneRequests(audience: MilestoneRequestAudience, projectId?: string, orderId?: string, offset = 0, filters: MilestoneRequestFilters = {}) {
  if (!projectId && audience !== "admin") throw new Error("Choose an assigned project to view purchase requests.");
  const params = new URLSearchParams({ limit: String(filters.limit ?? 20), offset: String(offset) });
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.status) params.set("status", filters.status);
  if (orderId) params.set("orderId", orderId);
  const base = projectId ? `/${audience}/projects/${encodeURIComponent(projectId)}/milestone-payment-requests` : "/admin/milestone-payment-requests";
  return apiClient.get<ProcurementMilestonePaymentRequestsPage>(`${base}?${params}`, { showGlobalLoader: false }).then(page => { if (projectId && page.items.some(row => row.projectId !== projectId)) throw new Error("Purchase requests do not match the selected project."); return page; });
}
export function commandMilestoneRequest(projectId: string, input: Record<string, unknown>) {
  return apiClient.post<ProcurementMilestonePaymentRequest>(`/procurement/projects/${encodeURIComponent(projectId)}/milestone-payment-requests`, input);
}
export function decideMilestoneRequest(request: ProcurementMilestonePaymentRequest, input: Record<string, unknown>, audience: "admin" | "finance" = "admin") {
  return apiClient.post<ProcurementMilestonePaymentRequest>(`/${audience}/projects/${encodeURIComponent(request.projectId)}/milestone-payment-requests/${encodeURIComponent(request.id)}/decision`, input);
}
export const milestoneRequestStatus: Record<ProcurementMilestonePaymentRequest["status"], string> = {
  no_payment_required: "No payment required", draft: "Draft", pending: "Awaiting approval", changes_requested: "Changes requested", rejected: "Rejected", approved: "Approved · awaiting payment", partially_paid: "Partially paid", paid_awaiting_acknowledgement: "Paid · awaiting vendor acknowledgement", acknowledged: "Vendor acknowledged"
};

/** Find an explicit queue selection without substituting another request on the same order. */
export async function getFocusedMilestoneRequest(audience: MilestoneRequestAudience, projectId: string, orderId: string, requestId: string): Promise<ProcurementMilestonePaymentRequestsPage> {
  let offset = 0;
  for (;;) {
    const page = await getMilestoneRequests(audience, projectId, orderId, offset);
    if (page.items.some(row => row.projectId !== projectId || row.orderId !== orderId)) throw new Error("Milestone requests do not match the selected project and order.");
    const selected = page.items.find(row => row.id === requestId);
    if (selected || !page.eligible || !page.items.length || offset + page.items.length >= page.total) {
      return { ...page, items: selected ? [selected] : [], opportunities: [], total: selected ? 1 : 0, offset: 0 };
    }
    offset += page.items.length;
  }
}

export const milestonePreparationKey = (actorId: string, projectId: string, orderId: string, milestoneId: string) => ["procurement-lifecycle", "milestone-preparation", actorId, projectId, orderId, milestoneId] as const;
export function getMilestonePreparation(projectId: string, orderId: string, milestoneId: string) {
  const params = new URLSearchParams({ orderId, milestoneId });
  return apiClient.get<MilestoneRequestPreparation>(`/procurement/projects/${encodeURIComponent(projectId)}/milestone-payment-requests/preparation?${params}`, { showGlobalLoader: false });
}
export function getMilestoneRequestDetail(audience: MilestoneRequestAudience, projectId: string, requestId: string) {
  return apiClient.get<MilestoneRequestDetail>(`/${audience}/projects/${encodeURIComponent(projectId)}/milestone-payment-requests/${encodeURIComponent(requestId)}`, { showGlobalLoader: false });
}
export const milestoneDetailKey = (actorId: string, audience: MilestoneRequestAudience, projectId: string, requestId: string) => ["procurement-lifecycle", "milestone-request-detail", actorId, audience, projectId, requestId] as const;

export interface ApproveAndRecordMilestonePaymentInput {
  expectedVersion: number; sourceDigest: string; idempotencyKey: string; requestRevisionId: string;
  financialReview?: DirectFinancialReview;
  expectedPaymentVersion: number; transactionId: string; amountPaise?: number; paidAt?: string; reviewedPreparationDigest?: string;
  method: "bank_transfer" | "upi" | "cheque" | "cash" | "other"; reference: string; evidenceIds: string[]; reason?: string;
}
export function approveAndRecordMilestonePayment(request: ProcurementMilestonePaymentRequest, input: ApproveAndRecordMilestonePaymentInput, audience: "admin" | "finance" = "admin") {
  return apiClient.post<{ request: ProcurementMilestonePaymentRequest; transactionId: string; amountPaise: number; paidAt: string }>(`/${audience}/projects/${encodeURIComponent(request.projectId)}/milestone-payment-requests/${encodeURIComponent(request.id)}/approve-and-record`, input);
}

export type DirectPaymentReview = import("../../../../shared/procurement/milestone-payment-requests").PaymentRequestReview;
export interface DirectFinancialReview {
  legacySourceConfirmed?: true; legacyPreparationDigest?: string;
  opening?: { confirmed: true; reconciliationId: string; evidenceIds: string[]; balances: { milestoneId: string; amountPaise: number }[] };
  advanceWithholdingPaise?: number;
  invoiceAssessment?: Omit<import("../finance/financeWorkOrdersApi").FinanceInvoiceAssessmentInput, "idempotencyKey">;
  invoiceAllocations?: { milestoneId: string; grossPaise: number; withholdingPaise: number }[];
}
export function recordMilestonePayment(request: ProcurementMilestonePaymentRequest, input: ApproveAndRecordMilestonePaymentInput, audience: "admin" | "finance") {
  return apiClient.post<{ request: ProcurementMilestonePaymentRequest; transactionId: string; amountPaise: number; paidAt: string }>(`/${audience}/projects/${encodeURIComponent(request.projectId)}/milestone-payment-requests/${encodeURIComponent(request.id)}/record-payment`, input);
}

export function getMilestonePurchaseOrderPdf(audience: "admin" | "finance", request: ProcurementMilestonePaymentRequest, sourceDigest: string, preparationDigest: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ requestRevisionId: request.revisionId, sourceDigest });
  if (preparationDigest) query.set("preparationDigest", preparationDigest);
  return apiClient.getBlob(`/${audience}/projects/${encodeURIComponent(request.projectId)}/milestone-payment-requests/${encodeURIComponent(request.id)}/purchase-order.pdf?${query}`, { signal, showGlobalLoader: false, maxBytes: 12_000_000 });
}
