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
