import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, enum: ["organization"], immutable: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  timezone: { type: String, required: true },
  excludedWeekdays: { type: [Number], required: true },
  holidays: { type: [String], required: true },
  updatedAt: { type: String, required: true },
  updatedById: { type: String, required: true }
}, { versionKey: false, strict: "throw" });

/** Separate from duration configuration: calendar writes cannot alter its recovery audit chain. */
export const WorkingCalendarModel = models.WorkingCalendar ?? model("WorkingCalendar", schema);
