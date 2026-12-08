import { model, models, Schema } from "./mongoose.js";

const required = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: required, mainLineId: required, uploaderId: required, filename: required,
  mimeType: { ...required, enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"] },
  storageReference: required, sha256: required,
  byteSize: { type: Number, required: true, immutable: true, min: 1 },
  uploadedAt: { type: Date, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });

schema.index({ mainLineId: 1, uploaderId: 1 });

export const MaterialConfigurationAttachmentModel = models.MaterialConfigurationAttachment ??
  model("MaterialConfigurationAttachment", schema);
