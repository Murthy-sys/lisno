import type { VendorPaymentWorkspace, VendorPaymentRequest } from "./vendorPaymentRequestsApi";
export function vendorPaymentWorkspaceFixture(): VendorPaymentWorkspace {
  return { summary: { incompleteOrderCount: 0, approvedTotalPaise: 750000, paidPaise: 10000, balancePaise: 740000 }, requests: [], orders: [{
    projectStatus: "active", awardAvailable: true, issuedLines: [
      { orderLineId: "line-a", sourceLineItemKey: "source-a", mainLineId: "main-a", mainLineName: "Ceiling works", itemName: "Ceiling panels", roomName: "Living room", approvedTotalPaise: 300000 },
      { orderLineId: "line-b", sourceLineItemKey: "source-b", mainLineId: "main-b", mainLineName: "Kitchen joinery", itemName: "Cabinets", roomName: "Kitchen", approvedTotalPaise: 450000 }
    ],
    projectId: "project-a", projectName: "Oak home", orderId: "order-a", orderNumber: "WO-001", orderRevisionId: "revision-a", vendorId: "vendor-a", sourceDigest: "a".repeat(64),
    approvedTotalPaise: 750000, paidPaise: 10000, balancePaise: 740000, pendingReceiptPaise: 0, unallocatedPaidPaise: 0,
    authorizedNetPaise: 300000, withholdingPaise: 0, authorizedRemainingPaise: 290000, sourceAvailable: true, blockers: [], scopes: [
      { orderLineId: "line-a", sourceLineItemKey: "source-a", mainLineId: "main-a", mainLineName: "Ceiling works", route: "lisno_finance", approvedTotalPaise: 300000, paidPaise: 10000, balancePaise: 290000, pendingReceiptPaise: 0, requestedOutstandingPaise: 0, attributionAvailable: true,
        nextPayments: [{ milestoneId: "advance", milestoneName: "Advance", issuedBudgetPaise: 150000, authorizedNetPaise: 150000, availableToRequestPaise: 140000, dueDate: "2026-12-20", canRequest: true, blockers: [] }] },
      { orderLineId: "line-b", sourceLineItemKey: "source-b", mainLineId: "main-b", mainLineName: "Kitchen joinery", route: "client_to_vendor", approvedTotalPaise: 450000, paidPaise: 0, balancePaise: 450000, pendingReceiptPaise: 0, requestedOutstandingPaise: 0, attributionAvailable: true,
        nextPayments: [{ milestoneId: "advance", milestoneName: "Advance", issuedBudgetPaise: 225000, authorizedNetPaise: null, availableToRequestPaise: 225000, dueDate: "2026-12-20", canRequest: true, blockers: [] }] }
    ]
  }] };
}
export function vendorPaymentRequestFixture(): VendorPaymentRequest {
  return { id: "request-a", version: 1, projectId: "project-a", projectName: "Oak home", orderId: "order-a", orderNumber: "WO-001", orderRevisionId: "revision-a", vendorId: "vendor-a", vendorName: "Oak vendor", orderLineId: "line-a", mainLineName: "Ceiling works", milestoneId: "advance", milestoneName: "Advance", sourceDigest: "a".repeat(64), recipient: "finance", amountPaise: 12000, paidPaise: 0, pendingReceiptPaise: 0, remainingPaise: 12000, availableToRecordPaise: 12000, approvalStatus: "pending", status: "pending", dueDate: "2026-12-20", createdAt: "2026-12-11T06:00:00Z", canDecide: true, canApprove: true, canReject: true, canRecord: false, blockers: [] };
}
