import { model, models, Schema } from "./mongoose.js";
const count = { type: Number, default: null, min: 0, validate: (value: number | null) => value === null || Number.isSafeInteger(value) };
const schema = new Schema({
  _id: { type: String, required: true },
  definitionVersion: { type: Number, enum: [1, 2], required: true },
  observedAt: { type: String, required: true },
  slot: { type: String, required: true },
  counts: { total: count, completed: count, active: count, onHold: count, liveOverdue: count },
  reason: { type: String, enum: ["source_unavailable", null], default: null }
}, { versionKey: false });
export const DashboardHeadlineObservationModel = models.DashboardHeadlineObservation ?? model("DashboardHeadlineObservation", schema);
