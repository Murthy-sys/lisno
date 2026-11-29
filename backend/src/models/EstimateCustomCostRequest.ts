import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  estimateId: { type: String, required: true, immutable: true },
  projectId: { type: String, default: null, immutable: true },
  designerId: { type: String, required: true, immutable: true },
  designerName: { type: String, required: true, immutable: true },
  proposedById: { type: String, required: true, immutable: true },
  sourceRevision: { type: String, required: true, immutable: true },
  assignmentVersion: { type: Number, required: true, immutable: true },
  safePreview: { type: Schema.Types.Mixed, required: true, immutable: true },
  status: { type: String, enum: ["pending", "accepted", "declined", "cancelled"], required: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  createIdempotencyKey: { type: String, required: true, immutable: true },
  createPayloadDigest: { type: String, required: true, immutable: true },
  decisionIdempotencyKey: { type: String, default: null },
  decisionPayloadDigest: { type: String, default: null },
  decidedById: { type: String, default: null },
  createdAt: { type: Date, required: true, immutable: true },
  decidedAt: { type: Date, default: null },
  note: { type: String, default: null, maxlength: 1000 },
  closureReason: { type: String, enum: ["assigned_elsewhere", "cancelled_by_requester", "source_changed", "reassigned"], default: null }
}, { versionKey: false, strict: "throw" });

schema.index({ estimateId: 1, designerId: 1 }, { name: "one_pending_custom_cost_request", unique: true, partialFilterExpression: { status: "pending" } });
schema.index({ estimateId: 1, proposedById: 1, createIdempotencyKey: 1 }, { name: "custom_cost_request_command", unique: true });
schema.index({ designerId: 1, status: 1, createdAt: -1, _id: 1 });
schema.index({ estimateId: 1, createdAt: -1, _id: 1 });
export const EstimateCustomCostRequestModel = models.EstimateCustomCostRequest ?? model("EstimateCustomCostRequest", schema);
