import { model, models, Schema } from "./mongoose.js";

const text = { type: String, required: true, immutable: true };
const schema = new Schema({
  _id: text,
  projectId: text,
  estimateId: text,
  reviewRoundId: text,
  designPlanVersion: { type: Number, min: 1, required: true, immutable: true, validate: Number.isSafeInteger },
  designScopeRevision: { type: Number, default: null, immutable: true, min: 1 },
  sourceDigest: { ...text, match: /^[a-f0-9]{64}$/u },
  assignmentDigest: { ...text, match: /^[a-f0-9]{64}$/u },
  signerId: text,
  clientSignoffId: { type: String, immutable: true },
  signerName: text,
  signedAt: { type: Date, required: true, immutable: true },
  declarationVersion: { type: Number, required: true, immutable: true, enum: [1] },
  note: { type: String, default: null, immutable: true, maxlength: 2000 },
  idempotencyKey: text,
  commandDigest: { ...text, match: /^[a-f0-9]{64}$/u },
  estimateReviewRoundId: { type: String, default: null, immutable: true },
  materialSignoffCoverage: { type: [{ _id: false, key: String, sourceLineItemKey: String }], default: undefined, immutable: true },
  materialSignoffDigest: { type: String, immutable: true, match: /^[a-f0-9]{64}$/u },
  result: { type: Schema.Types.Mixed, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
schema.index({ projectId: 1, sourceDigest: 1 }, { unique: true, name: "design_signoff_source_unique" });
schema.index({ projectId: 1, signerId: 1, idempotencyKey: 1 }, { unique: true, name: "design_signoff_command_unique" });
schema.index({ projectId: 1, signedAt: -1 });
export const DesignPlanSignoffModel = models.DesignPlanSignoff ?? model("DesignPlanSignoff", schema);
