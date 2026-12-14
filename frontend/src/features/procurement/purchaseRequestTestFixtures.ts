import type { MilestoneRequestPreparation, ProcurementMilestonePaymentRequest, PurchaseRequestPreparationSnapshot } from "./milestonePaymentRequestsApi";
export const preparationSnapshotFixture = (): PurchaseRequestPreparationSnapshot => ({
  version: 1, capturedAt: "2026-12-14T06:00:00Z", project: { id: "project-a", name: "Synthetic Orchard" },
  order: { id: "order-a", number: "PO-104", revisionId: "issued-revision-a", issuedAt: "2026-12-14T05:00:00Z", status: "approved", category: "non_pmc" },
  buyer: { name: "Lisno", gstin: null, address: null, contact: null },
  vendor: { id: "vendor-a", name: "Synthetic Joinery", gstRegistered: false, gstin: null, address: "Synthetic vendor address", representative: "Synthetic contact", phone: "0000000000", email: "vendor@example.test" },
  bank: { accountHolderName: "Synthetic Joinery", bankName: "Test Bank", accountNumber: "0000000000", ifscCode: "TEST0000000", branchName: null },
  delivery: { address: "Synthetic site", expectedDate: "2026-12-25", scope: ["Painting"] },
  items: [{ id: "line-a", description: "Painting", specification: "Recorded specification", quantityMilliUnits: 2000, unit: "sq-ft", unitRatePaise: 15750000, netPaise: 31500000, gstPaise: 5670000, totalPaise: 37170000 }],
  totals: { netPaise: 31500000, gstPaise: 5670000, grossPaise: 37170000 },
  schedule: [{ id: "advance", name: "Advance", basisPoints: 2000, grossPaise: 7434000 }, { id: "final", name: "Final", basisPoints: 8000, grossPaise: 29736000 }],
  terms: "Recorded issued terms", preparedBy: { id: "buyer-a", name: "Synthetic Buyer" }
});
export const preparationFixture = (): MilestoneRequestPreparation => ({ preparationDigest: "b".repeat(64), snapshot: preparationSnapshotFixture(), submissionBlockers: [], opportunity: {
  orderId: "order-a", orderNumber: "PO-104", orderRevisionId: "issued-revision-a", vendorId: "vendor-a", vendorName: "Synthetic Joinery", milestoneId: "advance", milestoneName: "Advance", basisPoints: 2000, grossPaise: 7434000,
  authorizedNetPaise: null, paidPaise: null, reservedPaise: 0, availableToRequestPaise: null, dueDate: "2026-12-20", sourceDigest: "a".repeat(64), canPrepare: true, canSubmit: true, blockers: [{ code: "AUTH_REQUIRED", message: "Finance authorization required before approval and payment." }]
} });
export const scheduledRequestFixture = (overrides: Partial<ProcurementMilestonePaymentRequest> = {}): ProcurementMilestonePaymentRequest => ({
  id: "request-a", projectId: "project-a", projectName: "Synthetic Orchard", orderId: "order-a", orderNumber: "PO-104", orderRevisionId: "issued-revision-a", vendorId: "vendor-a", vendorName: "Synthetic Joinery", milestoneId: "advance", milestoneName: "Advance", basisPoints: 2000,
  amountKind: "scheduled_gross_v1", scheduledGrossPaise: 7434000, amountPaise: 7434000, grossPaise: 7434000, payableCeilingPaise: null, payableRemainingPaise: null, authorizedNetPaise: null, paidPaise: 0, remainingPaise: 0, acknowledgedPaise: 0, availableToRecordPaise: 0, reservedPaise: 0,
  dueDate: "2026-12-20", reason: "Scheduled advance", approvalStatus: "draft", status: "draft", version: 1, revisionId: "request-revision-a", sourceDigest: "a".repeat(64), currentSourceDigest: "a".repeat(64), history: [], createdById: "buyer-a", createdAt: "2026-12-14T06:00:00Z", decision: null,
  canEdit: true, canSubmit: true, canDecide: false, canRecord: false, submissionBlockers: [], blockers: [{ code: "AUTH_REQUIRED", message: "Finance authorization required before approval and payment." }], ...overrides
});

export const directReviewFixture = (overrides: Partial<import("./milestonePaymentRequestsApi").DirectPaymentReview> = {}): import("./milestonePaymentRequestsApi").DirectPaymentReview => ({policy:"request_approval",currentSnapshot:null,currentPreparationDigest:null,expectedPaymentVersion:2,sourceDigest:"a".repeat(64),requestedAmountPaise:7434000,recordAmountPaise:7434000,hardBlockers:[],requirements:{legacySource:false,opening:false,authorization:"reuse",invoiceAssessment:false,invoiceAllocations:false},openingMilestones:[],assessment:null,authorizationAllocations:[],actions:{approve:true,approveAndRecord:true,record:false},...overrides});
