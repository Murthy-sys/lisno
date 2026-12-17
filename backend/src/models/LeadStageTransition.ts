import { LEAD_NEXT_ACTION_TYPES, LEAD_STAGES, LEAD_STAGE_TRANSITION_SOURCES } from "../contracts/lead-follow-up.js";
import { model, models, Schema } from "./mongoose.js";

/** Append-only history of lead stage changes; one row per actual change. */
const leadStageTransitionSchema = new Schema({
  _id: { type: String, required: true }, leadId: { type: String, ref: "Lead", required: true, immutable: true },
  fromStage: { type: String, enum: [...LEAD_STAGES, null], default: null, immutable: true },
  toStage: { type: String, enum: LEAD_STAGES, required: true, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
  actorId: { type: String, ref: "User", required: true, immutable: true },
  source: { type: String, enum: LEAD_STAGE_TRANSITION_SOURCES, required: true, immutable: true },
  salesOwnerId: { type: String, immutable: true },
  initialActionType: { type: String, enum: LEAD_NEXT_ACTION_TYPES, immutable: true },
  initialDueAt: { type: Date, immutable: true },
  intakeVersion: { type: Number, immutable: true },
  intakeComplete: { type: Boolean, immutable: true },
  activityId: { type: String, ref: "LeadActivity", default: null, immutable: true }
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
leadStageTransitionSchema.index({ toStage: 1, occurredAt: 1 });
leadStageTransitionSchema.index({ leadId: 1, occurredAt: 1, _id: 1 });
export const LeadStageTransitionModel = models.LeadStageTransition ?? model("LeadStageTransition", leadStageTransitionSchema);
