import { model, models, Schema } from "./mongoose.js";
const id = { type: String, required: true, immutable: true };
const schema = new Schema({ _id: id, projectId: id, requestId: id, revisionId: id, orderId: id, orderRevisionId: id,
  vendorId: id, milestoneId: id, authorizationId: id, sourceDigest: id, preparationDigest: id, actorId: id,
  at: { type: Date, required: true, immutable: true }, reason: id,
  ceilingPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true }
}, { strict: "throw", versionKey: false });
schema.index({ projectId: 1, requestId: 1, revisionId: 1, authorizationId: 1, sourceDigest: 1 });
export const ProcurementRequestFinancialReviewModel = models.ProcurementRequestFinancialReview ?? model("ProcurementRequestFinancialReview", schema);
