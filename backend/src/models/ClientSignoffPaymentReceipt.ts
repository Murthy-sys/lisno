import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { model, models, Schema } from "./mongoose.js";

const allocationSchema = new Schema({
  estimateId: { type: String, required: true, immutable: true },
  estimateVersion: { type: Number, required: true, immutable: true, min: 1, validate: Number.isSafeInteger },
  estimateReviewRoundId: { type: String, required: true, immutable: true },
  sourceLineItemKey: { type: String, required: true, immutable: true }
}, { _id: false, strict: "throw" });

const receiptSchema = new Schema({
  _id: { type: String, required: true, immutable: true },
  projectId: { type: String, required: true, immutable: true },
  signerId: { type: String, required: true, immutable: true },
  sourceDigest: { type: String, required: true, immutable: true },
  allocation: { type: allocationSchema, immutable: true },
  agreementAcceptanceId: { type: String, immutable: true },
  amountPaise: { type: Number, required: true, immutable: true, min: 1, max: MAX_FINANCE_AMOUNT_PAISE, validate: Number.isSafeInteger },
  method: { type: String, enum: ["online", "upi"], required: true, immutable: true },
  paidOn: { type: String, required: true, immutable: true },
  reference: { type: String, required: true, immutable: true },
  referenceKey: { type: String, required: true, immutable: true },
  fileName: { type: String, required: true, immutable: true },
  mimeType: { type: String, enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"], required: true, immutable: true },
  fileHash: { type: String, required: true, immutable: true },
  storageReference: { type: String, required: true, immutable: true, select: false },
  purpose: { type: String, enum: ["booking_advance", "other"] },
  status: { type: String, enum: ["pending", "verified", "rejected"], required: true },
  submittedAt: { type: Date, required: true, immutable: true },
  decidedAt: { type: Date, default: null },
  decidedById: { type: String, default: null },
  reason: { type: String, default: null }
}, { strict: "throw", versionKey: false });

receiptSchema.index({ projectId: 1, submittedAt: -1, _id: -1 });
receiptSchema.index({ projectId: 1, signerId: 1, sourceDigest: 1, agreementAcceptanceId: 1, status: 1 });
receiptSchema.index({ projectId: 1, referenceKey: 1 }, {
  unique: true, partialFilterExpression: { status: { $in: ["pending", "verified"] } }
});

receiptSchema.index({ referenceKey: 1 }, { unique: true, partialFilterExpression: { status: "verified" } });
receiptSchema.index({ fileHash: 1 }, { unique: true, partialFilterExpression: { status: "verified" } });

export const ClientSignoffPaymentReceiptModel =
  models.ClientSignoffPaymentReceipt ?? model("ClientSignoffPaymentReceipt", receiptSchema);
