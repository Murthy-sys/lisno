const nullableMoney = { type: "integer", minimum: 0, nullable: true };
const nullableText = { type: "string", nullable: true };
const money = { type: "integer", minimum: 0 };

export const SIGNOFF_PAYMENT_SCHEMAS = {
  ReceiptAllocation: {
    type: "object", additionalProperties: false,
    required: ["estimateId", "estimateVersion", "estimateReviewRoundId", "sourceLineItemKey"],
    properties: {
      estimateId: { type: "string" }, estimateVersion: { type: "integer", minimum: 1 },
      estimateReviewRoundId: { type: "string" }, sourceLineItemKey: { type: "string" }
    }
  },
  MainLinePayments: {
    type: "object", additionalProperties: false,
    description: "Approved customer amounts by stable Main Line and source. Unallocated historical receipts reserve project capacity; null paid/balance means historical attribution is incomplete. Source and group maxima share the project limit and must not be added together.",
    required: ["state", "unallocatedPaidPaise", "unallocatedPendingPaise", "groups"],
    properties: {
      state: { type: "string", enum: ["available", "unavailable"] },
      unallocatedPaidPaise: money, unallocatedPendingPaise: money,
      groups: { type: "array", items: {
        type: "object", additionalProperties: false,
        required: ["key", "mainLineId", "mainLineName", "totalPaise", "allocatedPaidPaise", "pendingPaise", "paidPaise", "balancePaise", "nextPaymentPaise", "attribution", "sources"],
        properties: {
          key: { type: "string" }, mainLineId: nullableText, mainLineName: { type: "string" },
          totalPaise: money, allocatedPaidPaise: money, pendingPaise: money,
          paidPaise: nullableMoney, balancePaise: nullableMoney, nextPaymentPaise: money,
          attribution: { type: "string", enum: ["complete", "unallocated"] },
          sources: { type: "array", items: {
            type: "object", additionalProperties: false,
            required: ["allocation", "roomName", "totalPaise", "allocatedPaidPaise", "pendingPaise", "eligiblePaise", "nextPaymentPaise", "orders"],
            properties: {
              allocation: { $ref: "#/components/schemas/ReceiptAllocation" }, roomName: { type: "string" },
              totalPaise: money, allocatedPaidPaise: money, pendingPaise: money, eligiblePaise: money, nextPaymentPaise: money,
              orders: { type: "array", items: { type: "object", additionalProperties: false,
                required: ["id", "orderNumber"], properties: { id: { type: "string" }, orderNumber: { type: "string" } } } }
            }
          } }
        }
      } }
    }
  },
  AwardedPaymentEligibility: {
    type: "object", additionalProperties: false,
    description: "Customer Lisno collection eligibility from effective issued Main Line scope. Existing receipts reserve capacity project-wide; rows do not allocate historical receipts or expose vendor prices.",
    required: ["state", "reason", "awardedEligiblePaise", "availableToSubmitPaise", "roundOffPaise", "lines"],
    properties: {
      state: { type: "string", enum: ["eligible", "awaiting_award", "unavailable"] }, reason: nullableText,
      awardedEligiblePaise: nullableMoney, availableToSubmitPaise: nullableMoney,
      roundOffPaise: { type: "integer", nullable: true },
      lines: { type: "array", items: {
        type: "object", additionalProperties: false,
        required: ["sourceLineItemKey", "mainLineId", "mainLineName", "roomName", "uomCode", "approvedQuantityMilliUnits", "awardedQuantityMilliUnits", "approvedLisnoPaise", "eligibleLisnoPaise", "orders"],
        properties: {
          sourceLineItemKey: { type: "string" }, mainLineId: nullableText,
          mainLineName: { type: "string" }, roomName: { type: "string" }, uomCode: { type: "string" },
          approvedQuantityMilliUnits: { type: "integer", minimum: 1 }, awardedQuantityMilliUnits: { type: "integer", minimum: 0 },
          approvedLisnoPaise: { type: "integer", minimum: 0 }, eligibleLisnoPaise: { type: "integer", minimum: 0 },
          orders: { type: "array", items: { type: "object", additionalProperties: false,
            required: ["id", "orderNumber"], properties: { id: { type: "string" }, orderNumber: { type: "string" } } } }
        }
      } }
    }
  },
  ClientPaymentBreakdown: {
    type: "object", additionalProperties: false,
    description: "Approved-estimation recipient breakdown in integer paise. Issued vendor payment requests retain their own award amounts. Unavailable components are null, never inferred from current Configuration.",
    required: ["available", "hasPmc", "pmcLisnoPayablePaise", "pmcVendorPayablePaise", "nonPmcLisnoPayablePaise", "roundOffPaise", "additionalLisnoPayablePaise", "lisnoTotalPayablePaise", "estimateReviewRoundId"],
    properties: {
      available: { type: "boolean" }, hasPmc: { type: "boolean", nullable: true },
      pmcLisnoPayablePaise: nullableMoney, pmcVendorPayablePaise: nullableMoney,
      nonPmcLisnoPayablePaise: nullableMoney, roundOffPaise: { type: "integer", nullable: true },
      additionalLisnoPayablePaise: nullableMoney, lisnoTotalPayablePaise: nullableMoney,
      estimateReviewRoundId: nullableText
    }
  },
  SignoffPaymentsRead: {
    anyOf: [
      { type: "object", additionalProperties: false, required: ["receiptSubmitted"], properties: { receiptSubmitted: { type: "boolean" } }, description: "Designer receipt-presence projection only." },
      { type: "object", required: ["receiptSubmitted", "totalPaise", "paidPaise", "pendingPaise", "outstandingPaise", "paymentBreakdown", "eligibility", "mainLinePayments"],
        properties: {
          receiptSubmitted: { type: "boolean" }, sourceDigest: nullableText,
          totalPaise: nullableMoney, paidPaise: { type: "integer", minimum: 0 }, pendingPaise: { type: "integer", minimum: 0 }, outstandingPaise: nullableMoney,
          paymentBreakdown: { $ref: "#/components/schemas/ClientPaymentBreakdown" },
          eligibility: { $ref: "#/components/schemas/AwardedPaymentEligibility" },
          mainLinePayments: { $ref: "#/components/schemas/MainLinePayments" },
          canSubmit: { type: "boolean" }, needsAgreement: { type: "boolean" }, canReview: { type: "boolean" },
          methods: { type: "array", items: { type: "object", additionalProperties: true } },
          items: { type: "array", items: { type: "object", additionalProperties: true,
            required: ["allocation"], properties: { agreementLinked: { type: "boolean" }, purpose: { type: "string", enum: ["booking_advance", "other"] }, allocation: { nullable: true, allOf: [{ $ref: "#/components/schemas/ReceiptAllocation" }] } } } }
        }
      }
    ]
  }
};
