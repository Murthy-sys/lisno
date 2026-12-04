import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  materialTypeId: { type: String, required: true, immutable: true, ref: "AiEstimatorKnowledgeMaterialOption" },
  revisionNumber: { type: Number, required: true, min: 1, immutable: true },
  version: { type: Number, required: true, min: 1 },
  status: { type: String, required: true, enum: ["draft", "active", "retired"] },
  fields: { type: [Schema.Types.Mixed], required: true },
  createdById: { type: String, required: true, immutable: true, ref: "User" },
  updatedById: { type: String, required: true, ref: "User" }
}, { collection: "aiEstimatorKnowledgeMaterialSpecifications", timestamps: true, versionKey: false, strict: "throw" });

schema.index({ materialTypeId: 1, revisionNumber: 1 }, { unique: true });
schema.index({ materialTypeId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "draft" }, name: "one_draft_per_material_type" });
schema.index({ materialTypeId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "active" }, name: "one_active_per_material_type" });

export const AiEstimatorKnowledgeMaterialSpecificationModel = models.AiEstimatorKnowledgeMaterialSpecification ??
  model("AiEstimatorKnowledgeMaterialSpecification", schema);
