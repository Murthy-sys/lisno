/** Customer collection capacity, never vendor negotiated prices. */
export interface AwardedPaymentEligibility {
  state: "eligible" | "awaiting_award" | "unavailable";
  reason: string | null;
  awardedEligiblePaise: number | null;
  availableToSubmitPaise: number | null;
  roundOffPaise: number | null;
  lines: Array<{
    sourceLineItemKey: string;
    mainLineId: string | null;
    mainLineName: string;
    roomName: string;
    uomCode: string;
    approvedQuantityMilliUnits: number;
    awardedQuantityMilliUnits: number;
    approvedLisnoPaise: number;
    eligibleLisnoPaise: number;
    orders: Array<{ id: string; orderNumber: string }>;
  }>;
}
