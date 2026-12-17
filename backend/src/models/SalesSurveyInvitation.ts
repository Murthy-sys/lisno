import { model, models, Schema } from "./mongoose.js";

// One delivery record per client signature. Retry state never modifies the signature.
const schema = new Schema({
  _id: { type: String, required: true },
  projectId: { type: String, required: true, immutable: true },
  clientId: { type: String, required: true, immutable: true },
  status: { type: String, enum: ["pending", "leased", "sent", "disabled", "suppressed", "failed"], required: true },
  attempts: { type: Number, required: true, default: 0, min: 0 },
  availableAt: Date,
  token: String,
  sentAt: Date,
  failureCode: String
}, { strict: "throw", versionKey: false });
schema.index({ status: 1, availableAt: 1, _id: 1 });
export const SalesSurveyInvitationModel = models.SalesSurveyInvitation ?? model("SalesSurveyInvitation", schema);
