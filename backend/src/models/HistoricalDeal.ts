import { LEAD_LOST_REASONS } from "../contracts/lead-follow-up.js";
import { HISTORICAL_DEAL_OUTCOMES, HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH, HISTORICAL_DEAL_SOURCE_MAX_LENGTH, SCORED_LEAD_STAGES } from "../contracts/lead-health.js";
import { LEAD_BUDGET_BANDS, isProjectCalendarDate } from "../contracts/project-initiation.js";
import { model, models, Schema } from "./mongoose.js";

const calendarDate = { type: String, validate: (value: string | undefined) => value === undefined || isProjectCalendarDate(value) };
/** A closed deal entered by hand so benchmarks have history; never a lead, client or project. */
const historicalDealSchema = new Schema({
  _id: { type: String, required: true },
  outcome: { type: String, enum: HISTORICAL_DEAL_OUTCOMES, required: true },
  source: { type: String, required: true, trim: true, maxlength: HISTORICAL_DEAL_SOURCE_MAX_LENGTH },
  budgetBand: { type: String, enum: [...LEAD_BUDGET_BANDS, null], default: null },
  propertyType: { type: String, required: true, trim: true, maxlength: HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH },
  stageDates: { type: new Schema(Object.fromEntries(SCORED_LEAD_STAGES.map((stage) => [stage, calendarDate])), { _id: false }), default: () => ({}) },
  closedDate: { type: String, required: true, validate: (value: string) => isProjectCalendarDate(value) },
  lostReason: { type: String, enum: [...LEAD_LOST_REASONS, null], default: null },
  // Integer paise.
  dealValuePaise: { type: Number, default: null, min: 0, validate: (value: number | null) => value === null || Number.isInteger(value) },
  enteredById: { type: String, ref: "User", required: true, immutable: true }
}, { timestamps: true, versionKey: false });
historicalDealSchema.index({ closedDate: -1, _id: 1 });
export const HistoricalDealModel = models.HistoricalDeal ?? model("HistoricalDeal", historicalDealSchema);
