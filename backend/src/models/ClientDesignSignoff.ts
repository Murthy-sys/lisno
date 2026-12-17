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
  signerId: text,
  agreementAcceptanceId: { type: String, immutable: true },
  paymentReceiptId: { type: String, immutable: true },
  // Absent on historical signatures. The signature itself is the recoverable survey request.
  salesSurveyVersion: { type: Number, immutable: true },
  salesSurveyOwnerId: { type: String, immutable: true },
  signedAt: { type: Date, required: true, immutable: true },
  idempotencyKey: text,
  commandDigest: { ...text, match: /^[a-f0-9]{64}$/u },
  result: { type: Schema.Types.Mixed, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
schema.index({ projectId: 1, sourceDigest: 1, signerId: 1 }, { unique: true, name: "client_design_signoff_source_unique" });
schema.index({ projectId: 1, signerId: 1, idempotencyKey: 1 }, { unique: true, name: "client_design_signoff_command_unique" });
export const ClientDesignSignoffModel = models.ClientDesignSignoff ?? model("ClientDesignSignoff", schema);
