import type { ProjectStatus } from "../../api/types";

export interface VendorPaymentBlocker { code: string; message: string; }
export interface VendorNextPayment {
  milestoneId: string; milestoneName: string; issuedBudgetPaise: number; authorizedNetPaise: number | null;
  availableToRequestPaise: number | null; dueDate: string | null; canRequest: boolean; blockers: VendorPaymentBlocker[];
}
export interface VendorPaymentScope {
  orderLineId: string; sourceLineItemKey: string; mainLineId: string | null; mainLineName: string;
  route: "client_to_vendor" | "lisno_finance"; approvedTotalPaise: number; paidPaise: number | null;
  balancePaise: number | null; pendingReceiptPaise: number | null; requestedOutstandingPaise: number | null;
  attributionAvailable: boolean; nextPayments: VendorNextPayment[];
}
export interface VendorIssuedPaymentLine {
  orderLineId: string; sourceLineItemKey: string; mainLineId: string | null; mainLineName: string | null;
  itemName: string; roomName: string; approvedTotalPaise: number;
}
export interface VendorPaymentOrder {
  projectStatus: ProjectStatus | null; awardAvailable: boolean; issuedLines: VendorIssuedPaymentLine[];
  projectId: string; projectName: string; orderId: string; orderNumber: string; orderRevisionId: string;
  vendorId: string; sourceDigest: string; approvedTotalPaise: number | null; paidPaise: number | null;
  balancePaise: number | null; pendingReceiptPaise: number; unallocatedPaidPaise: number;
  authorizedNetPaise: number | null; withholdingPaise: number | null; authorizedRemainingPaise: number | null;
  sourceAvailable: boolean; blockers: VendorPaymentBlocker[]; scopes: VendorPaymentScope[];
}
export interface VendorPaymentRequest {
  id: string; version: number; projectId: string; projectName: string; orderId: string; orderNumber: string;
  orderRevisionId: string; vendorId: string; vendorName: string; orderLineId: string; mainLineName: string;
  milestoneId: string; milestoneName: string; sourceDigest: string; recipient: "client" | "finance";
  amountPaise: number; paidPaise: number; pendingReceiptPaise: number; remainingPaise: number; availableToRecordPaise: number;
  approvalStatus: "pending" | "approved" | "rejected";
  status: "pending" | "approved" | "rejected" | "partially_paid" | "paid";
  dueDate: string; createdAt: string; canDecide: boolean; canApprove: boolean; canReject: boolean; canRecord: boolean; blockers: VendorPaymentBlocker[];
}
export interface VendorPaymentWorkspace {
  summary: {
    incompleteOrderCount: number; approvedTotalPaise: number | null; paidPaise: number | null; balancePaise: number | null;
    // Optional only for compatibility with servers predating the display-coverage contract.
    knownPaidPaise?: number | null; paidKnownOrderCount?: number; paidUnknownOrderCount?: number;
    balanceAfterKnownPaymentsPaise?: number | null;
  };
  orders: VendorPaymentOrder[]; requests: VendorPaymentRequest[];
}
export interface VendorPaymentRequestsPage { items: VendorPaymentRequest[]; }
export interface CreateVendorPaymentRequest {
  orderId: string; orderRevisionId: string; orderLineId: string; milestoneId: string; sourceDigest: string;
  amountPaise: number; dueDate: string; idempotencyKey: string;
}

import { apiClient } from "../../api/client";
import type { QueryClient } from "@tanstack/react-query";
import { refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";

export const vendorPaymentRequestKeys = ["vendor-payment-requests"] as const;
const encode = encodeURIComponent;
export const getVendorPaymentWorkspace = (signal?: AbortSignal) =>
  apiClient.get<VendorPaymentWorkspace>("/vendor/payment-requests", { signal, showGlobalLoader: false });
export const createVendorPaymentRequest = (projectId: string, input: CreateVendorPaymentRequest) =>
  apiClient.post<VendorPaymentRequest>(`/vendor/projects/${encode(projectId)}/payment-requests`, input);
export const getVendorPaymentRequests = (audience: "finance" | "procurement", projectId: string, signal?: AbortSignal) =>
  apiClient.get<VendorPaymentRequestsPage>(`/${audience}/projects/${encode(projectId)}/vendor-payment-requests`, { signal, showGlobalLoader: false });
export const decideVendorPaymentRequest = (projectId: string, requestId: string, input: { expectedVersion: number; decision: "approve" | "reject"; reason?: string; idempotencyKey: string }) =>
  apiClient.post<VendorPaymentRequest>(`/finance/projects/${encode(projectId)}/vendor-payment-requests/${encode(requestId)}/decision`, input);
export const refreshVendorPaymentRequests = (client: QueryClient) => refreshPmcPayments(client);
export const vendorRequestStatus = { pending: "Awaiting approval", approved: "Approved", rejected: "Rejected", partially_paid: "Partially paid", paid: "Paid" };
export const vendorPaymentRecipient = (recipient: "client" | "finance") => recipient === "client" ? "Client" : "Lisno Finance";
