import { model, models, Schema } from "./mongoose.js";

const id = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: id, transactionId: id, vendorId: id, projectId: id, orderId: id, actorId: id,
  idempotencyKey: id, acknowledgedAt: { type: Date, required: true, immutable: true }
}, { strict: "throw", versionKey: false });
schema.index({ transactionId: 1 }, { unique: true });
schema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
export const VendorPaymentAcknowledgementModel = models.VendorPaymentAcknowledgement ?? model("VendorPaymentAcknowledgement", schema);
