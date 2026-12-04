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
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  intervalDays: { type: Number, enum: [2, 3], required: true },
  ownerId: { type: String, required: true },
  timezone: { type: String, required: true, immutable: true },
  startedAt: { type: Date, default: null },
  lastInspectedAt: { type: Date, default: null },
  latestVisitId: { type: String, default: null },
  nextTask: { type: taskSchema, default: null },
  changes: { type: [changeSchema], required: true, select: false }
}, { strict: "throw", versionKey: false });

export const ProcurementInspectionScheduleModel = models.ProcurementInspectionSchedule ?? model("ProcurementInspectionSchedule", schema);
