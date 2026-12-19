import { model, models, Schema } from "./mongoose.js";

// Store the decision evidence only. Never persist the prompt, plan, provider payload or credentials.
const identity = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: identity, actorId: identity, estimateId: identity, fingerprint: identity, idempotencyKey: identity,
  includePlan: { type: Boolean, required: true, immutable: true },
  status: { type: String, required: true, enum: ["generating", "ready", "cancelled", "failed"] },
  result: { type: Schema.Types.Mixed }, message: String,
  createdAt: { type: Date, required: true, immutable: true },
  expiresAt: { type: Date, required: true, immutable: true }
}, { strict: "throw", versionKey: false });
schema.index({ actorId: 1, estimateId: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ actorId: 1 }, { unique: true, partialFilterExpression: { status: "generating" } });
schema.index({ actorId: 1, createdAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const EstimateClaudeJobModel = models.EstimateClaudeJob ?? model("EstimateClaudeJob", schema);
