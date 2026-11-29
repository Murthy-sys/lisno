import { model, models, Schema } from "./mongoose.js";

const contextSchema = new Schema({
  requestId: { type: String, default: null },
  projectId: { type: String, default: null },
  projectName: { type: String, default: null },
  itemName: { type: String, default: null },
  roomName: { type: String, default: null },
  quantity: { type: Number, default: null, min: 0 },
  unit: { type: String, default: null },
  pricingMode: { type: String, enum: ["sub_vendor", "pmc", "in_house", null], default: null },
  modeTier: { type: String, default: null },
  itemNameProvenance: { type: String, enum: ["recorded", "recovered_current", "unavailable"], default: "unavailable" },
  roomNameProvenance: { type: String, enum: ["recorded", "recovered_current", "unavailable"], default: "unavailable" },
  components: { type: [new Schema({ id: { type: String, required: true }, name: { type: String, required: true } },
    { _id: false, strict: "throw" })], default: [] }
}, { _id: false, strict: "throw" });

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  estimateId: { type: String, required: true, immutable: true },
  lineId: { type: String, required: true, immutable: true },
  roomId: { type: String, default: null, immutable: true },
  mainLineId: { type: String, required: true, immutable: true },
  assignmentVersion: { type: Number, required: true, immutable: true },
  lineVersion: { type: Number, required: true, immutable: true },
  designerId: { type: String, required: true, immutable: true },
  designerName: { type: String, required: true, immutable: true },
  action: { type: String, enum: ["draft_saved", "approved", "changes_requested"], required: true, immutable: true },
  sourceFingerprint: { type: String, required: true, immutable: true },
  costs: { type: Schema.Types.Mixed, default: null, immutable: true },
  selling: { type: Schema.Types.Mixed, default: null, immutable: true },
  context: { type: contextSchema, default: null, immutable: true },
  note: { type: String, default: null, maxlength: 1000, immutable: true },
  idempotencyKey: { type: String, required: true, immutable: true },
  payloadDigest: { type: String, required: true, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
schema.index({ estimateId: 1, lineId: 1, designerId: 1, idempotencyKey: 1 }, { name: "custom_cost_line_command", unique: true });
schema.index({ estimateId: 1, lineId: 1, occurredAt: -1, _id: 1 });
schema.index({ designerId: 1, occurredAt: -1, _id: 1 });
schema.index({ designerId: 1, action: 1, occurredAt: -1, _id: 1 });
/** Append-only costing evidence. Mutations create a new document, including draft receipts. */
export const EstimateCustomCostDecisionModel = models.EstimateCustomCostDecision ?? model("EstimateCustomCostDecision", schema);
