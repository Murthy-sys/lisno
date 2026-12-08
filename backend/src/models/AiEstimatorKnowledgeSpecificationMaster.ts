import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  kind: { type: String, required: true, enum: ["group", "field", "request"], immutable: true },
  version: { type: Number, required: true, min: 1 },
  value: { type: Schema.Types.Mixed, required: true },
  actorId: { type: String, required: true }
}, { collection: "aiEstimatorKnowledgeSpecificationMasters", timestamps: true, versionKey: false, strict: "throw" });

schema.index({ kind: 1, _id: 1 });

export const AiEstimatorKnowledgeSpecificationMasterModel = models.AiEstimatorKnowledgeSpecificationMaster ??
  model("AiEstimatorKnowledgeSpecificationMaster", schema);
