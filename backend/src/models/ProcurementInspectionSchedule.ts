import { model, models, Schema } from "./mongoose.js";

const taskSchema = new Schema({
  id: { type: String, required: true },
  dueDate: { type: String, required: true },
  originalDueDate: { type: String, required: true }
}, { _id: false, strict: "throw" });

const changeSchema = new Schema({
  version: { type: Number, required: true },
  intervalDays: { type: Number, enum: [2, 3], required: true },
  ownerId: { type: String, required: true },
  nextTask: { type: taskSchema, default: null },
  actorId: { type: String, required: true },
  at: { type: Date, required: true },
  reason: { type: String, required: true }
}, { _id: false, strict: "throw" });

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  projectId: { type: String, immutable: true },
  scopeId: { type: String, immutable: true },
  scope: { type: Schema.Types.Mixed, immutable: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  intervalDays: { type: Number, enum: [2, 3], required: true },
  ownerId: { type: String, required: true },
  timezone: { type: String, required: true, immutable: true },
  startedAt: { type: Date, default: null },
  lastInspectedAt: { type: Date, default: null },
  latestVisitId: { type: String, default: null },
  obligationCompletedAt: { type: Date, default: null },
  completionVerificationIds: { type: [String], default: [] },
  closedTask: { type: taskSchema, default: null },
  lastReopenedAt: { type: Date, default: null },
  obligationHistory: { type: [new Schema({
    action: { type: String, enum: ["completed", "reopened"], required: true },
    at: { type: Date, required: true }, verificationIds: { type: [String], default: [] },
    task: { type: taskSchema, default: null }
  }, { _id: false, strict: "throw" })], default: [], select: false },
  nextTask: { type: taskSchema, default: null },
  changes: { type: [changeSchema], required: true, select: false }
}, { strict: "throw", versionKey: false, autoIndex: false });

schema.index({ projectId: 1, scopeId: 1 }, { unique: true, partialFilterExpression: { scopeId: { $type: "string" } }, name: "inspection_schedule_item_scope" });
schema.index({ ownerId: 1, projectId: 1 });

export const ProcurementInspectionScheduleModel = models.ProcurementInspectionSchedule ?? model("ProcurementInspectionSchedule", schema);
