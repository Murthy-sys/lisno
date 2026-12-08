import { model, models, Schema } from "./mongoose.js";

const required = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: required, projectId: required, uploaderId: required, approvalDigest: required,
  filename: required, mimeType: required, storageReference: required, sha256: required,
  byteSize: { type: Number, required: true, immutable: true, min: 1 },
  uploadedAt: { type: Date, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
schema.index({ projectId: 1, uploaderId: 1 });
export const MaterialSignoffAttachmentModel = models.MaterialSignoffAttachment ?? model("MaterialSignoffAttachment", schema);
