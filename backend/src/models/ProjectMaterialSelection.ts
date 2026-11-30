import { model, models, Schema } from "./mongoose.js";
const schema = new Schema({
  _id: { type: String, required: true, immutable: true }, projectId: { type: String, required: true, immutable: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  state: { type: Schema.Types.Mixed, required: true }
}, { versionKey: false, strict: "throw" });
schema.index({ projectId: 1 });
export const ProjectMaterialSelectionModel = models.ProjectMaterialSelection ?? model("ProjectMaterialSelection", schema);
