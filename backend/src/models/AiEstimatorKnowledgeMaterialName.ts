import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  name: { type: String, required: true, maxlength: 200, immutable: true },
  normalizedName: { type: String, required: true, maxlength: 200, immutable: true },
  categoryId: { type: String, ref: "AiEstimatorKnowledgeMaterialOption", required: true, immutable: true },
  materialTypeId: { type: String, ref: "AiEstimatorKnowledgeMaterialOption", required: true, immutable: true },
  createdById: { type: String, ref: "User", required: true, immutable: true }
}, { collection: "aiEstimatorKnowledgeMaterialNames", timestamps: true, versionKey: false, strict: "throw" });

schema.index({ categoryId: 1, materialTypeId: 1, normalizedName: 1 }, { unique: true });

export const AiEstimatorKnowledgeMaterialNameModel = models.AiEstimatorKnowledgeMaterialName ??
  model("AiEstimatorKnowledgeMaterialName", schema);
