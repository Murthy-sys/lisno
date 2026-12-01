import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  projectId: { type: String, required: true, immutable: true },
  estimateId: { type: String, required: true, immutable: true },
  sourceLineItemKey: { type: String, required: true, immutable: true },
  mainLineId: { type: String, required: true, immutable: true },
  itemName: { type: String, required: true, immutable: true },
  roomName: { type: String, default: "", immutable: true },
  quantityMilliUnits: { type: Number, default: null, immutable: true },
  uomId: { type: String, default: null, immutable: true },
  unit: { type: String, default: null, immutable: true },
  priority: { type: String, enum: ["p1", "p2", "p3"], default: null, immutable: true },
  startedAt: { type: Date, required: true, immutable: true },
  originalDueAt: { type: Date, default: null, immutable: true },
  timezone: { type: String, required: true, immutable: true }
}, { collection: "executionPriorityDeadlines", versionKey: false, strict: "throw" });

schema.index({ projectId: 1, originalDueAt: 1 });

export const ExecutionPriorityDeadlineModel = models.ExecutionPriorityDeadline ?? model("ExecutionPriorityDeadline", schema);
