import { model, models, Schema } from "./mongoose.js";
const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  projectId: { type: String, required: true, immutable: true }, scopeId: { type: String, required: true, immutable: true },
  scheduleId: { type: String, required: true, immutable: true }, taskId: { type: String, required: true, immutable: true },
  action: { type: String, enum: ["remind", "escalate", "reassign"], required: true, immutable: true },
  actorId: { type: String, required: true, immutable: true }, actorName: { type: String, required: true, immutable: true },
  at: { type: Date, required: true, immutable: true }, localDate: { type: String, required: true, immutable: true },
  reason: { type: String, default: null, immutable: true }, recipientIds: { type: [String], required: true, immutable: true },
  previousOwnerId: { type: String, default: null, immutable: true }, ownerId: { type: String, required: true, immutable: true },
  dueDate: { type: String, required: true, immutable: true }, originalDueDate: { type: String, required: true, immutable: true }
}, { strict: "throw", versionKey: false, autoIndex: false });
// Deterministic _id enforces cooldown/idempotency without a production index migration.
export const ProcurementInspectionFollowupEventModel = models.ProcurementInspectionFollowupEvent ?? model("ProcurementInspectionFollowupEvent", schema);
