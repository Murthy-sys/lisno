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
  projectStatus: string | null; awardAvailable: boolean; issuedLines: VendorIssuedPaymentLine[];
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
  amountPaise: number; paidPaise: number; pendingReceiptPaise: number; remainingPaise: number;
  approvalStatus: "pending" | "approved" | "rejected";
  status: "pending" | "approved" | "rejected" | "partially_paid" | "paid";
  dueDate: string; createdAt: string; canDecide: boolean; canApprove: boolean; canReject: boolean; canRecord: boolean; availableToRecordPaise: number; blockers: VendorPaymentBlocker[];
}
export interface VendorPaymentCoverage {
  knownPaidPaise: number | null;
  paidKnownOrderCount: number;
  paidUnknownOrderCount: number;
  balanceAfterKnownPaymentsPaise: number | null;
}
export interface VendorPaymentWorkspace {
  summary: VendorPaymentCoverage & { incompleteOrderCount: number; approvedTotalPaise: number | null; paidPaise: number | null; balancePaise: number | null };
  orders: VendorPaymentOrder[]; requests: VendorPaymentRequest[];
}
export interface VendorPaymentRequestsPage { items: VendorPaymentRequest[]; }
export interface CreateVendorPaymentRequest {
  orderId: string; orderRevisionId: string; orderLineId: string; milestoneId: string; sourceDigest: string;
  amountPaise: number; dueDate: string; idempotencyKey: string;
}
