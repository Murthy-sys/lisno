import { model, models, Schema } from "./mongoose.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
const id = { type: String, required: true, immutable: true };
const amount = { type: Number, required: true, min: 0, max: MAX_FINANCE_AMOUNT_PAISE, validate: Number.isSafeInteger, immutable: true };
const schema = new Schema({
    _id: id, projectId: id, clientId: id, vendorId: id, vendorName: id, orderId: id, orderNumber: id, orderRevisionId: id, proposalRevisionId: id,
    origin: { type: String, enum: ["vendor"], immutable: true }, vendorOrderLineId: { type: String, immutable: true }, vendorMainLineId: { type: String, immutable: true }, vendorMainLineName: { type: String, immutable: true },
    sourceDigest: id, milestoneId: id, milestoneName: id, itemNames: { type: [String], required: true, immutable: true },
    // Frozen full milestone source scope, not attribution of a partial request or payment.
    milestoneAllocations: { type: Schema.Types.Mixed, required: true, immutable: true }, amountPaise: amount, dueDate: id,
    approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger }, createdAt: { type: Date, required: true, immutable: true }, createdById: id,
    idempotencyKey: id, requestDigest: id
}, { collection: "pmcPaymentRequests", strict: "throw", versionKey: false, timestamps: false });
schema.index({ projectId: 1, createdById: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ projectId: 1, orderId: 1, orderRevisionId: 1, milestoneId: 1 });
schema.index({ vendorId: 1, createdAt: -1, _id: 1 });
export const PmcPaymentRequestModel = models.PmcPaymentRequest ?? model("PmcPaymentRequest", schema);
