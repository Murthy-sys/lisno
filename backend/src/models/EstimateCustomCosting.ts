import { model, models, Schema } from "./mongoose.js";

const lineSchema = new Schema({
  lineId: { type: String, required: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  sourceFingerprint: { type: String, required: true },
  costs: { type: Schema.Types.Mixed, default: null },
  decisionId: { type: String, default: null },
  updatedById: { type: String, required: true },
  updatedAt: { type: Date, required: true }
}, { _id: false, strict: "throw" });

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  assignmentVersion: { type: Number, required: true, default: 0, min: 0, validate: Number.isSafeInteger },
  requestId: { type: String, default: null },
  designerId: { type: String, default: null },
  designerName: { type: String, default: null },
  acceptedAt: { type: Date, default: null },
  lines: { type: [lineSchema], default: [] },
  fenceEpoch: { type: Number, required: true, default: 0, min: 0, validate: Number.isSafeInteger }
}, { versionKey: false, strict: "throw" });

/** Private working state; never serialize this document to a general estimate response. */
export const EstimateCustomCostingModel = models.EstimateCustomCosting ?? model("EstimateCustomCosting", schema);
