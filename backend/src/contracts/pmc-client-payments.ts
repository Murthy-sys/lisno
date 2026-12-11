export interface PmcClientOrderPaymentSummary {
  status: "available" | "unavailable";
  awardedAmountPaise: number | null;
  paidPaise: number | null;
  pendingAcknowledgementPaise: number | null;
  balancePaise: number | null;
  nextPayableDate: string | null;
  nextPayableStatus: "scheduled" | "not_scheduled" | "fully_paid" | "unavailable";
}
/** Presentation-only identities; never included in payment routing digests. */
export interface PmcScopeLine {
  sourceLineItemKey: string;
  mainLineId: string | null;
  mainLineName: string;
}
export interface PmcClientScope {
  approvedLines: PmcScopeLine[];
  orders: Array<{
    orderId: string; orderNumber: string; vendorId: string; vendorName: string;
    awardId: string | null; scopeLines: PmcScopeLine[]; requestCount: number;
    paymentSummary: PmcClientOrderPaymentSummary;
  }>;
  sourceAvailable: boolean;
}
export interface PmcPaymentBlocker { code: string; message: string; }
export interface PmcPaymentReceipt {
  id: string; version: number; amountPaise: number; paidOn: string;
  method: "online" | "upi"; reference: string; fileName: string; mimeType: string;
  submittedAt: string; acknowledgedAt: string | null; acknowledgedById: string | null;
  canAcknowledge: boolean;
}
export interface PmcPaymentRequest {
  id: string; version: number; sourceDigest: string; projectId: string; projectName: string;
  vendorId: string; vendorName: string; orderId: string; orderNumber: string; orderRevisionId: string;
  milestoneId: string; milestoneName: string; itemNames: string[]; dueDate: string;
  amountPaise: number; pendingPaise: number; paidPaise: number; remainingPaise: number; availableToSubmitPaise: number;
  status: "requested" | "awaiting_acknowledgement" | "partially_paid" | "acknowledged" | "rejected";
  approvalStatus: "pending" | "approved" | "rejected";
  clientDecision: { decision: "approve" | "reject"; actorId: string; decidedAt: string; reason: string | null } | null;
  canApprove: boolean; canReject: boolean;
  canSubmit: boolean; blockers: PmcPaymentBlocker[]; receipts: PmcPaymentReceipt[];
}
export interface PmcPaymentOpportunity {
  orderId: string; orderRevisionId: string; orderNumber: string; vendorId: string; vendorName: string;
  sourceDigest: string; milestoneId: string; milestoneName: string; itemNames: string[];
  amountPaise: number; availableToRequestPaise: number; canRequest: boolean; blockers: PmcPaymentBlocker[];
}
export interface PmcDirectPaymentOpportunity {
  orderId: string; orderRevisionId: string; orderNumber: string; vendorId: string; vendorName: string;
  sourceDigest: string; milestoneId: string; milestoneName: string; itemNames: string[];
  amountPaise: number; availableToSubmitPaise: number; requestId: string | null; expectedVersion: number | null;
  canSubmit: boolean; blockers: PmcPaymentBlocker[];
}
export interface PmcPaymentsPage {
  items: PmcPaymentRequest[]; total: number; limit: number; offset: number;
  opportunities: PmcPaymentOpportunity[];
  clientScope?: PmcClientScope;
  directOpportunities?: PmcDirectPaymentOpportunity[];
}
export interface PmcExecutionPaymentReadiness {
  /** Time acknowledged receipts first covered the positive advance; null for zero or incomplete advances. */
  advanceAcknowledgedAt?: string | null;
  applicable: boolean; ready: boolean; requiredAdvancePaise: number; acknowledgedAdvancePaise: number;
  blockers: PmcPaymentBlocker[];
}
export interface CreatePmcPaymentRequest {
  orderId: string; orderRevisionId: string; milestoneId: string; sourceDigest: string;
  amountPaise: number; dueDate: string; idempotencyKey: string;
}
export interface AcknowledgePmcPaymentReceipt {
  expectedVersion: number; expectedRequestVersion: number; idempotencyKey: string;
}

export interface DecidePmcPaymentRequest {
  expectedVersion: number; sourceDigest: string; decision: "approve" | "reject";
  reason?: string; idempotencyKey: string;
}
