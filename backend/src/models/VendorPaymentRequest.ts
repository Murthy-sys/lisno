import { model, models, Schema } from "./mongoose.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
const id = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: id, projectId: id, vendorId: id, vendorName: id, orderId: id, orderNumber: id, orderRevisionId: id,
  orderLineId: id, sourceLineItemKey: id, mainLineId: { type: String, default: null, immutable: true }, mainLineName: id,
  sourceDigest: id, milestoneId: id, milestoneName: id, dueDate: id,
  amountPaise: { type: Number, required: true, min: 1, max: MAX_FINANCE_AMOUNT_PAISE, validate: Number.isSafeInteger, immutable: true },
  approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], required: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  createdAt: { type: Date, required: true, immutable: true }, createdById: id, idempotencyKey: id, requestDigest: id,
  decision: { type: Schema.Types.Mixed, default: null }
}, { collection: "vendorPaymentRequests", strict: "throw", versionKey: false, timestamps: false });
schema.index({ projectId: 1, createdById: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ projectId: 1, orderId: 1, milestoneId: 1 });
schema.index({ vendorId: 1, createdAt: -1, _id: 1 });
export const VendorPaymentRequestModel = models.VendorPaymentRequest ?? model("VendorPaymentRequest", schema);
