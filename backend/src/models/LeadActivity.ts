import { LEAD_COMPETITOR_NAME_MAX_LENGTH, LEAD_FOLLOW_UP_OUTCOMES, LEAD_LOST_REASONS, LEAD_NEXT_ACTION_TYPES, LEAD_STAGES } from "../contracts/lead-follow-up.js";
import { model, models, Schema } from "./mongoose.js";

const leadActivitySchema = new Schema({
  _id: { type: String, required: true }, leadId: { type: String, ref: "Lead", required: true, immutable: true },
  actorId: { type: String, ref: "User", required: true, immutable: true }, type: { type: String, required: true, immutable: true },
  note: { type: String, default: null, immutable: true, maxlength: 2000 }, occurredAt: { type: Date, required: true, immutable: true },
  outcome: { type: String, enum: [...LEAD_FOLLOW_UP_OUTCOMES, null], default: null, immutable: true },
  nextActionType: { type: String, enum: [...LEAD_NEXT_ACTION_TYPES, null], default: null, immutable: true },
  nextActionAt: { type: Date, default: null, immutable: true },
  stageBefore: { type: String, enum: [...LEAD_STAGES, null], default: null, immutable: true },
  stageAfter: { type: String, enum: [...LEAD_STAGES, null], default: null, immutable: true },
  lostReason: { type: String, enum: [...LEAD_LOST_REASONS, null], default: null, immutable: true },
  competitorName: { type: String, trim: true, maxlength: LEAD_COMPETITOR_NAME_MAX_LENGTH, default: null, immutable: true }
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
leadActivitySchema.index({ actorId: 1, type: 1, occurredAt: 1 });
leadActivitySchema.index({ leadId: 1, occurredAt: -1, _id: -1 });
export const LeadActivityModel = models.LeadActivity ?? model("LeadActivity", leadActivitySchema);
