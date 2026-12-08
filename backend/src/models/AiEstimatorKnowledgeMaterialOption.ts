import { KNOWLEDGE_MATERIAL_OPTION_KINDS } from "../domain/ai-estimator-knowledge-material.js";
import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  kind: { type: String, enum: KNOWLEDGE_MATERIAL_OPTION_KINDS, required: true, immutable: true },
  name: { type: String, required: true, maxlength: 200 },
  normalizedName: { type: String, required: true, maxlength: 200 },
  categoryId: { type: String, ref: "AiEstimatorKnowledgeMaterialOption" },
  active: { type: Boolean },
  displayOrder: { type: Number, min: 0, validate: Number.isSafeInteger },
  version: { type: Number, min: 1, validate: Number.isSafeInteger },
  updatedById: { type: String, ref: "User" },
  createdById: { type: String, ref: "User", required: true, immutable: true }
}, { collection: "aiEstimatorKnowledgeMaterialOptions", timestamps: true, versionKey: false, strict: "throw" });
schema.index({ kind: 1, normalizedName: 1 }, { name: "material_option_global_name", unique: true,
  partialFilterExpression: { kind: { $in: ["brand", "pack_size", "material_category"] } } });
schema.index({ categoryId: 1, normalizedName: 1 }, { name: "material_type_category_name", unique: true,
  partialFilterExpression: { kind: "material_type" } });
schema.index({ kind: 1, categoryId: 1, active: 1, displayOrder: 1, normalizedName: 1, _id: 1 });
export const AiEstimatorKnowledgeMaterialOptionModel = models.AiEstimatorKnowledgeMaterialOption ?? model("AiEstimatorKnowledgeMaterialOption", schema);
