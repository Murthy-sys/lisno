import { model, models, Schema } from "./mongoose.js";

const entry = new Schema({
  action: { type: String, required: true, enum: ["approve_report", "query_report", "reply_report"] },
  actorId: { type: String, required: true }, occurredAt: { type: Date, required: true },
  note: { type: String, required: true, maxlength: 2000 }, imageIds: { type: [String], required: true },
  revision: { type: Number, required: true }
}, { _id: false, strict: "throw" });
const schema = new Schema({
  _id: { type: String, required: true, immutable: true }, reportId: { type: String, required: true, immutable: true },
  assignmentId: { type: String, required: true, immutable: true }, projectId: { type: String, required: true, immutable: true },
  vendorId: { type: String, required: true, immutable: true }, executionRound: { type: Number, required: true, immutable: true },
  state: { type: String, required: true, enum: ["pending", "approved", "queried", "reply_pending"] },
  evidenceEpoch: { type: Number, default: 0 },
  revision: { type: Number, required: true }, history: { type: [entry], default: [] }
}, { collection: "vendorExecutionReportReviews", versionKey: false, strict: "throw" });
schema.index({ assignmentId: 1, executionRound: 1, reportId: 1 }, { unique: true });
schema.index({ reportId: 1 }, { unique: true });
schema.index({ assignmentId: 1, executionRound: 1, state: 1 });
export const VendorExecutionReportReviewModel = models.VendorExecutionReportReview ?? model("VendorExecutionReportReview", schema);
