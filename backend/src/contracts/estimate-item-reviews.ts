export type ItemReviewRequest = {
  expectedEstimateVersion: number;
  idempotencyKey: string;
} & (
  | { kind: "price"; lineId: string }
  | { kind: "missing"; roomId: string; description: string; query?: string; category?: string; quantity?: number; unit?: string }
);

export interface ItemReviewWithdrawal {
  expectedVersion: number;
  idempotencyKey: string;
}

export interface ItemReviewDecision extends ItemReviewWithdrawal {
  decision: "approve" | "reject" | "match" | "wait" | "decline";
  reason?: string;
  mainLineId?: string;
}

export interface EstimateItemReview {
  id: string;
  estimateId: string;
  leadId: string;
  projectId: string | null;
  estimateVersion: number;
  version: number;
  kind: "price" | "missing";
  status: "pending" | "approved" | "rejected" | "waiting" | "matched" | "declined" | "withdrawn" | "stale";
  roomId: string;
  roomName: string;
  roomTypeId?: string;
  description: string;
  query?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  lineId?: string;
  mainLineId?: string;
  reason?: string;
  createdAt: string;
  updatedAt: string;
  price?: {
    ratePaise: number | null;
    vendorAmountPaise?: number;
    amountPaise: number;
    adjustmentPaise: number;
    modeTier: string;
    pricingMode: string;
    revisionId: string;
    sourceItemVersion: number;
    sourceRevisionVersion: number;
    dimensions?: { length: string; width: string; height: string };
  };
  match?: {
    mainLineId: string;
    mainLineName: string;
    basketId: string;
    subBasketId: string | null;
    revisionId: string;
  };
}

export interface EstimateItemReviewList {
  items: EstimateItemReview[];
  total: number;
  estimateVersion?: number;
}
