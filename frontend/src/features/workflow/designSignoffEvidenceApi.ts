import { apiClient } from "../../api/client";

export type SignoffAgreement = {
  current: { id: string; fileName: string } | null;
  accepted: { id: string; documentId: string; fileName: string; acceptedAt: string; signedOffAt?: string }[];
  currentAccepted: boolean;
  canGenerate?: boolean;
};
/** Immutable approved customer source; project identity is carried by the receipt. */
export interface ReceiptAllocation {
  estimateId: string;
  estimateVersion: number;
  estimateReviewRoundId: string;
  sourceLineItemKey: string;
}

export interface MainLinePaymentSource {
  allocation: ReceiptAllocation;
  roomName: string;
  totalPaise: number;
  allocatedPaidPaise: number;
  pendingPaise: number;
  eligiblePaise: number;
  nextPaymentPaise: number;
  orders: Array<{ id: string; orderNumber: string }>;
}

export interface MainLinePaymentGroup {
  key: string;
  mainLineId: string | null;
  mainLineName: string;
  totalPaise: number;
  allocatedPaidPaise: number;
  pendingPaise: number;
  paidPaise: number | null;
  balancePaise: number | null;
  nextPaymentPaise: number;
  attribution: "complete" | "unallocated";
  sources: MainLinePaymentSource[];
}

export interface MainLinePayments {
  state: "available" | "unavailable";
  unallocatedPaidPaise: number;
  unallocatedPendingPaise: number;
  groups: MainLinePaymentGroup[];
}

export type PaymentMethod = "online" | "upi";
export type SignoffReceipt = {
  agreementLinked?: boolean;
  purpose?: "booking_advance" | "other";
  allocation?: ReceiptAllocation | null;
  id: string;
  amountPaise: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string;
  status: "pending" | "verified" | "rejected";
  fileName: string;
  submittedAt: string;
  decidedAt: string | null;
  reason: string | null;
};
export type SignoffPaymentBreakdown = {
  available: boolean;
  hasPmc: boolean | null;
  pmcLisnoPayablePaise: number | null;
  pmcVendorPayablePaise: number | null;
  nonPmcLisnoPayablePaise: number | null;
  roundOffPaise: number | null;
  additionalLisnoPayablePaise: number | null;
  lisnoTotalPayablePaise: number | null;
  estimateReviewRoundId: string | null;
};
export type SignoffPaymentEligibility = {
  state: "eligible" | "awaiting_award" | "unavailable";
  reason: string | null;
  awardedEligiblePaise: number | null;
  availableToSubmitPaise: number | null;
  roundOffPaise: number | null;
  lines: Array<{
    sourceLineItemKey: string; mainLineId: string | null; mainLineName: string; roomName: string; uomCode: string;
    approvedQuantityMilliUnits: number; awardedQuantityMilliUnits: number;
    approvedLisnoPaise: number; eligibleLisnoPaise: number;
    orders: Array<{ id: string; orderNumber: string }>;
  }>;
};
export type SignoffPayments = {
  mainLinePayments?: MainLinePayments;
  eligibility?: SignoffPaymentEligibility;
  paymentBreakdown?: SignoffPaymentBreakdown;
  sourceDigest: string | null;
  receiptSubmitted: boolean;
  totalPaise: number | null;
  paidPaise: number;
  pendingPaise: number;
  outstandingPaise: number | null;
  canSubmit: boolean;
  needsAgreement: boolean;
  canReview: boolean;
  methods: { id: PaymentMethod; label: string; url?: string; instructions?: string }[];
  items: SignoffReceipt[];
};
export type SignoffReceiptStatus = { receiptSubmitted: boolean };

const root = (id: string, endpoint: string) => `/projects/${encodeURIComponent(id)}/${endpoint}`;
const documentPath = (id: string, documentId: string) => `${root(id, "signoff-agreement")}/${encodeURIComponent(documentId)}/pdf`;
const receiptPath = (id: string, receiptId: string) => `${root(id, "signoff-payments")}/${encodeURIComponent(receiptId)}`;
export const signoffAgreementKey = (id: string) => ["signoff-agreement", id] as const;
export const signoffPaymentsKey = (id: string) => ["signoff-payments", id] as const;
export const getSignoffAgreement = (id: string, signal?: AbortSignal) => apiClient.get<SignoffAgreement>(root(id, "signoff-agreement"), { signal, showGlobalLoader: false });
export const generateSignoffAgreement = (id: string, sourceDigest: string) =>
  apiClient.post<SignoffAgreement>(`${root(id, "signoff-agreement")}/generate`, { sourceDigest });
export const getSignoffPayments = (id: string, signal?: AbortSignal) => apiClient.get<SignoffPayments | SignoffReceiptStatus>(root(id, "signoff-payments"), { signal, showGlobalLoader: false });
export const getAgreementPdf = (id: string, documentId: string, signal?: AbortSignal) => apiClient.getBlob(documentPath(id, documentId), { signal, showGlobalLoader: false });
export const getReceiptFile = (id: string, receiptId: string, signal?: AbortSignal) => apiClient.getBlob(`${receiptPath(id, receiptId)}/file`, { signal, showGlobalLoader: false });
export const acceptSignoffAgreement = (id: string, command: { documentId: string; sourceDigest: string }) => apiClient.post<SignoffAgreement>(`${root(id, "signoff-agreement")}/accept`, command);
export function publishSignoffAgreement(id: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return apiClient.putMultipart<SignoffAgreement>(root(id, "signoff-agreement"), body);
}
export function submitSignoffReceipt(id: string, receipt: File, fields: Record<string, string>) {
  const body = new FormData();
  body.append("receipt", receipt);
  Object.entries(fields).forEach(([field, value]) => body.append(field, value));
  return apiClient.postMultipart<SignoffReceipt>(root(id, "signoff-payments"), body);
}
export const decideSignoffReceipt = (id: string, receiptId: string, decision: "verify" | "reject", reason?: string, purpose?: SignoffReceipt["purpose"]) =>
  apiClient.post<SignoffReceipt>(`${receiptPath(id, receiptId)}/decision`, { decision, ...(purpose && { purpose }), ...(reason ? { reason } : {}) });
