import { model, models, Schema } from "./mongoose.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
const id = { type: String, required: true, immutable: true };
const schema = new Schema({
    _id: id, requestId: id, projectId: id, orderId: id, orderRevisionId: id, milestoneId: id, clientId: id, vendorId: id, sourceDigest: id,
    amountPaise: { type: Number, required: true, min: 1, max: MAX_FINANCE_AMOUNT_PAISE, validate: Number.isSafeInteger, immutable: true },
    paidOn: id, method: { type: String, required: true, enum: ["online", "upi"], immutable: true }, reference: id, normalizedReference: id,
    fileName: id, mimeType: id, fileHash: id, storageReference: { type: String, required: true, immutable: true, select: false },
    submittedAt: { type: Date, required: true, immutable: true }, submittedById: id, idempotencyKey: id, requestDigest: id,
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    acknowledgedAt: { type: Date, default: null }, acknowledgedById: { type: String, default: null }, acknowledgementKey: { type: String, default: null }, acknowledgementDigest: { type: String, default: null }
}, { collection: "pmcPaymentReceipts", strict: "throw", versionKey: false, timestamps: false });
schema.index({ requestId: 1, submittedById: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ projectId: 1, vendorId: 1, normalizedReference: 1 }, { unique: true });
schema.index({ projectId: 1, fileHash: 1 }, { unique: true });
schema.index({ requestId: 1, submittedAt: -1, _id: 1 });
export const PmcPaymentReceiptModel = models.PmcPaymentReceipt ?? model("PmcPaymentReceipt", schema);
