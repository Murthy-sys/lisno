import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  vendorId: { type: String, required: true, immutable: true },
  version: { type: Number, required: true, min: 1, immutable: true },
  requestedById: { type: String, required: true, immutable: true },
  idempotencyKey: { type: String, required: true, immutable: true },
  payloadHash: { type: String, required: true, immutable: true },
  recipientEmailHash: { type: String, required: true, immutable: true },
  vendorType: { type: String, enum: ["execution", "supplier"], required: true, immutable: true },
  kpiRequestId: { type: String, default: null, immutable: true },
  inductionRequestId: { type: String, default: null, immutable: true },
  status: { type: String, enum: ["pending", "sent", "failed", "superseded"], required: true },
  requestedAt: { type: Date, required: true, immutable: true },
  expiresAt: { type: Date, required: true, immutable: true },
  sentAt: { type: Date, default: null }
}, { collection: "vendorOnboardingRequests", strict: "throw", versionKey: false });

schema.index({ vendorId: 1, version: -1 }, { unique: true });
schema.index({ vendorId: 1, idempotencyKey: 1 }, { unique: true });
export const VendorOnboardingRequestModel = models.VendorOnboardingRequest ?? model("VendorOnboardingRequest", schema);
