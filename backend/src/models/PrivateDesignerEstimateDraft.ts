import { model, models, Schema } from "./mongoose.js";

const draftSchema = new Schema({
  _id: { type: String, required: true },
  projectId: { type: String, required: true, immutable: true },
  estimateId: { type: String, required: true, immutable: true },
  leadId: { type: String, required: true, immutable: true },
  authorId: { type: String, required: true, immutable: true },
  mode: { type: String, enum: ["add", "edit"], required: true },
  reason: { type: String, required: true },
  sourceVersion: { type: Number, required: true },
  sourceDigest: { type: String, required: true },
  version: { type: Number, required: true },
  input: { type: Schema.Types.Mixed, select: false },
  active: { type: Boolean, required: true }
}, { versionKey: false, timestamps: true });

const receiptSchema = new Schema({
  _id: { type: String, required: true },
  draftId: { type: String, required: true },
  leadId: { type: String, required: true },
  requestId: { type: String, required: true },
  projectId: { type: String, required: true },
  estimateId: { type: String, required: true },
  authorId: { type: String, required: true },
  draftVersion: { type: Number, required: true },
  estimateVersion: { type: Number, required: true },
  commandDigest: { type: String, required: true },
  revision: { type: Schema.Types.Mixed },
  createdAt: { type: Date, required: true }
}, { versionKey: false });

export const PrivateDesignerEstimateDraftModel = models.PrivateDesignerEstimateDraft ??
  model("PrivateDesignerEstimateDraft", draftSchema);
export const PrivateDesignerEstimateDraftReceiptModel = models.PrivateDesignerEstimateDraftReceipt ??
  model("PrivateDesignerEstimateDraftReceipt", receiptSchema);
