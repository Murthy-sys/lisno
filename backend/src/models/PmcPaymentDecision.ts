import { model, models, Schema } from "./mongoose.js";

const id = { type: String, required: true, immutable: true };
const schema = new Schema({
    _id: id, requestId: id, projectId: id, sourceDigest: id,
    expectedRequestVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    actorId: id,
    decision: { type: String, required: true, enum: ["approve", "reject"], immutable: true },
    reason: { type: String, default: null, maxlength: 2000, immutable: true },
    decidedAt: { type: Date, required: true, immutable: true },
    idempotencyKey: id, requestDigest: id
}, { collection: "pmcPaymentDecisions", strict: "throw", versionKey: false, timestamps: false });
schema.index({ requestId: 1 }, { unique: true });
export const PmcPaymentDecisionModel = models.PmcPaymentDecision ?? model("PmcPaymentDecision", schema);
