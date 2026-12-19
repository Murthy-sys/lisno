import { model, models, Schema } from "./mongoose.js";

const statuses = ["pending", "approved", "rejected", "waiting", "matched", "declined", "withdrawn", "stale"];
const identity = { type: String, required: true, immutable: true };
const historyEntry = new Schema({
  status: { type: String, enum: statuses, required: true },
  actorId: { type: String, required: true },
  occurredAt: { type: Date, required: true },
  commandKey: String,
  commandDigest: String,
  reason: String,
  match: { type: Schema.Types.Mixed },
  // Notification intent lives with the state transition, including pre-project leads.
  notifyRole: { type: String, enum: ["super_admin", "estimator_sales"], required: true },
  notifyUserId: String
}, { _id: false, strict: "throw" });

const schema = new Schema({
  _id: identity, estimateId: identity, leadId: identity, requesterId: identity,
  projectId: { type: String, default: null, immutable: true },
  estimateVersion: { type: Number, required: true, immutable: true },
  kind: { ...identity, enum: ["price", "missing"] },
  createKey: identity, createDigest: identity, scope: identity,
  details: { type: Schema.Types.Mixed, required: true, immutable: true },
  pricingInputs: { type: Schema.Types.Mixed, immutable: true },
  fingerprint: { type: String, immutable: true },
  status: { type: String, enum: statuses, required: true },
  current: { type: Boolean, required: true },
  version: { type: Number, min: 1, validate: Number.isSafeInteger, required: true },
  createdAt: { type: Date, required: true, immutable: true },
  updatedAt: { type: Date, required: true },
  history: { type: [historyEntry], required: true }
}, { versionKey: false, strict: "throw", minimize: false });
schema.index({ estimateId: 1, requesterId: 1, createKey: 1 }, { unique: true });
schema.index({ estimateId: 1, scope: 1 }, { unique: true, partialFilterExpression: { current: true } });
schema.index({ status: 1, updatedAt: -1, _id: 1 });
schema.index({ estimateId: 1, updatedAt: -1, _id: 1 });
export const EstimateItemReviewModel = models.EstimateItemReview ?? model("EstimateItemReview", schema);
