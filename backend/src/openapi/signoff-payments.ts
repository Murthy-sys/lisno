const nullableMoney = { type: "integer", minimum: 0, nullable: true };
const nullableText = { type: "string", nullable: true };

export const SIGNOFF_PAYMENT_SCHEMAS = {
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
      { type: "object", required: ["receiptSubmitted", "totalPaise", "paidPaise", "pendingPaise", "outstandingPaise", "paymentBreakdown"],
        properties: {
          receiptSubmitted: { type: "boolean" }, sourceDigest: nullableText,
          totalPaise: nullableMoney, paidPaise: { type: "integer", minimum: 0 }, pendingPaise: { type: "integer", minimum: 0 }, outstandingPaise: nullableMoney,
          paymentBreakdown: { $ref: "#/components/schemas/ClientPaymentBreakdown" },
          canSubmit: { type: "boolean" }, needsAgreement: { type: "boolean" }, canReview: { type: "boolean" },
          methods: { type: "array", items: { type: "object", additionalProperties: true } },
          items: { type: "array", items: { type: "object", additionalProperties: true } }
        }
      }
    ]
  }
};
