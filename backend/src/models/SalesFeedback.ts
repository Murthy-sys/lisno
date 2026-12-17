import { model, models, Schema } from "./mongoose.js";

const id = { type: String, required: true, immutable: true };
const rating = { type: Number, min: 1, max: 5, required: true, immutable: true, validate: Number.isInteger };
// Project ID is the immutable primary key, including across design re-approvals.
const schema = new Schema({
  _id: id, projectId: id, signoffId: id, clientId: id,
  ownerId: { type: String, immutable: true, default: null },
  clarity: rating, knowledge: rating, submittedAt: { type: Date, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
schema.index({ ownerId: 1, submittedAt: 1 });
schema.index({ submittedAt: 1 });
export const SalesFeedbackModel = models.SalesFeedback ?? model("SalesFeedback", schema);
