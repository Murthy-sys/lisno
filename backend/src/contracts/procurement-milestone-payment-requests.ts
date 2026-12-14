import type { InvoiceAssessmentDto } from "../services/project-purchase-order-invoice-assessment.service.js";
export interface MilestoneRequestBlocker { code: string; message: string; }
export type MilestoneRequestApprovalStatus = "draft" | "pending" | "changes_requested" | "rejected" | "approved";
export interface ProcurementMilestonePaymentRequest {
  amountKind?: MilestoneRequestAmountKind; scheduledGrossPaise?: number | null; payableCeilingPaise?: number | null; payableRemainingPaise?: number | null; submissionBlockers?: MilestoneRequestBlocker[];
  id: string; projectId: string; projectName: string; orderId: string; orderNumber: string; orderRevisionId: string;
  vendorId: string; vendorName: string; milestoneId: string; milestoneName: string; basisPoints: number | null;
  grossPaise: number; amountPaise: number; paidPaise: number; remainingPaise: number; acknowledgedPaise: number;
  availableToRecordPaise: number; authorizedNetPaise: number | null; reservedPaise: number;
  dueDate: string; reason: string; approvalStatus: MilestoneRequestApprovalStatus;
  status: MilestoneRequestApprovalStatus | "partially_paid" | "paid_awaiting_acknowledgement" | "acknowledged" | "no_payment_required";
  version: number; revisionId: string; sourceDigest: string; currentSourceDigest: string;
  history: Array<{ amountKind?: MilestoneRequestAmountKind; scheduledGrossPaise?: number | null; revisionId: string; amountPaise: number; dueDate: string; reason: string; createdById: string; createdAt: string; decision: { decision: string; actorId: string; reason: string; at: string } | null }>; createdById: string; createdAt: string;
  decision: { decision: "approve" | "reject" | "return"; actorId: string; at: string; reason: string } | null;
  canEdit: boolean; canSubmit: boolean; canDecide: boolean; canRecord: boolean; blockers: MilestoneRequestBlocker[];
}
export interface MilestoneRequestOpportunity {
  existingRequestId?: string;
  orderId: string; orderNumber: string; orderRevisionId: string; vendorId: string; vendorName: string;
  milestoneId: string; milestoneName: string; basisPoints: number | null; grossPaise: number;
  authorizedNetPaise: number | null; paidPaise: number | null; reservedPaise: number;
  availableToRequestPaise: number | null; dueDate: string | null; sourceDigest: string;
  canPrepare: boolean; canSubmit: boolean; blockers: MilestoneRequestBlocker[];
}
export interface ProcurementMilestonePaymentRequestsPage {
  items: ProcurementMilestonePaymentRequest[]; opportunities: MilestoneRequestOpportunity[];
  total: number; limit: number; offset: number; eligible: boolean; blockers: MilestoneRequestBlocker[];
}

export type MilestoneRequestAmountKind = "legacy_cash_ceiling" | "scheduled_gross_v1";
export interface PurchaseRequestPreparationSnapshot {
  version: 1;
  capturedAt: string;
  project: { id: string; name: string };
  order: { id: string; number: string; revisionId: string; issuedAt: string | null; status: string; category: "non_pmc" };
  buyer: { name: string; gstin: string | null; address: string | null; contact: string | null };
  vendor: { id: string; name: string; gstRegistered: boolean | null; gstin: string | null; address: string | null; representative: string | null; phone: string | null; email: string | null };
  bank: { accountHolderName: string | null; bankName: string | null; accountNumber: string | null; ifscCode: string | null; branchName: string | null };
  delivery: { address: string | null; expectedDate: string | null; scope: string[] };
  items: Array<{ id: string; description: string; specification: string | null; quantityMilliUnits: number | null; unit: string | null; unitRatePaise: number | null; netPaise: number; gstPaise: number; totalPaise: number }>;
  totals: { netPaise: number; gstPaise: number; grossPaise: number };
  schedule: Array<{ id: string; name: string; basisPoints: number | null; grossPaise: number }>;
  terms: string | null;
  preparedBy: { id: string; name: string };
}
export interface MilestoneRequestPreparation {
  preparationDigest: string;
  snapshot: PurchaseRequestPreparationSnapshot;
  submissionBlockers: MilestoneRequestBlocker[];
  opportunity: MilestoneRequestOpportunity;
}
export interface PaymentRequestReview {
  policy: "request_approval";
  currentSnapshot: PurchaseRequestPreparationSnapshot | null; currentPreparationDigest: string | null;
  expectedPaymentVersion: number; sourceDigest: string; requestedAmountPaise: number; recordAmountPaise: number | null;
  hardBlockers: MilestoneRequestBlocker[];
  requirements: { legacySource: boolean; opening: boolean; authorization: "reuse" | "advance" | "invoice" | "schedule"; invoiceAssessment: boolean; invoiceAllocations: boolean };
  openingMilestones: { milestoneId: string; name: string; maximumPaise: number; knownPaidPaise: number | null }[];
  assessment: InvoiceAssessmentDto | null;
  authorizationAllocations: { milestoneId: string; name: string; grossPaise: number | null; withholdingPaise: number | null }[];
  actions: { approve: boolean; approveAndRecord: boolean; record: boolean };
}
export interface MilestoneRequestDetail {
  paymentReview?: PaymentRequestReview;
  request: ProcurementMilestonePaymentRequest;
  snapshot: PurchaseRequestPreparationSnapshot | null;
  preparationDigest: string | null;
  currentPreparationDigest: string | null;
  submissionBlockers: MilestoneRequestBlocker[];
}
