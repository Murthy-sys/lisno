import { KNOWLEDGE_MATERIAL_OPTION_KINDS } from "../domain/ai-estimator-knowledge-material.js";
import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  kind: { type: String, enum: KNOWLEDGE_MATERIAL_OPTION_KINDS, required: true, immutable: true },
  name: { type: String, required: true, maxlength: 200, immutable: true },
  normalizedName: { type: String, required: true, maxlength: 200, immutable: true },
  createdById: { type: String, ref: "User", required: true, immutable: true }
}, { collection: "aiEstimatorKnowledgeMaterialOptions", timestamps: true, versionKey: false, strict: "throw" });
schema.index({ kind: 1, normalizedName: 1 }, { unique: true });
export const AiEstimatorKnowledgeMaterialOptionModel = models.AiEstimatorKnowledgeMaterialOption ?? model("AiEstimatorKnowledgeMaterialOption", schema);
