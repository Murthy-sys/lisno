import { model, models, Schema } from "./mongoose.js";
import { ESTIMATE_BRIEF_FIELD_LIMIT, ESTIMATE_BRIEF_TEXT_FIELDS, ESTIMATE_ROOM_BRIEF_FIELD_LIMIT } from "../contracts/estimate-brief.js";

const textFields = (maxlength: number) => Object.fromEntries(ESTIMATE_BRIEF_TEXT_FIELDS.map(key => [key, {
  type: String, default: "", maxlength
}]));
const room = new Schema({
  roomId: { type: String, required: true },
  typeId: { type: String, default: null },
  ...textFields(ESTIMATE_ROOM_BRIEF_FIELD_LIMIT)
}, { _id: false, strict: "throw" });

// Save a revision independently of commercial pricing and client approval documents.
const revision = new Schema({
  _id: { type: String, required: true },
  leadId: { type: String, required: true, ref: "Lead" },
  estimateId: { type: String, required: true, ref: "Estimate" },
  estimateVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  actorId: { type: String, required: true, ref: "User" },
  updatedBy: { type: String, required: true },
  updatedAt: { type: Date, required: true },
  ...textFields(ESTIMATE_BRIEF_FIELD_LIMIT),
  rooms: { type: [room], required: true }
}, { versionKey: false, strict: "throw" });
revision.index({ estimateId: 1, version: -1 }, { unique: true });
export const EstimateBriefModel = models.EstimateBrief ?? model("EstimateBrief", revision);
