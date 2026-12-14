import { model, models, Schema } from "./mongoose.js";
const id = { type: String, required: true, immutable: true };
const schema = new Schema({ _id: id, projectId: id, orderId: id, orderRevisionId: id, vendorId: id, milestoneId: id,
  currentRevisionId: { type: String, required: true }, approvalStatus: { type: String, enum: ["draft", "pending", "changes_requested", "rejected", "approved"], required: true },
  active: { type: Boolean, required: true }, version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger }, createdById: id, createdAt: { type: Date, required: true, immutable: true }
}, { strict: "throw", versionKey: false });
schema.index({ projectId: 1, orderId: 1, orderRevisionId: 1, milestoneId: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ projectId: 1, createdAt: -1, _id: 1 });
const revision = new Schema({ _id: id, requestId: id, projectId: id, orderId: id, orderRevisionId: id, vendorId: id,
  sourceDigest: id, milestoneId: id, milestoneName: id, orderNumber: id, vendorName: id,
  basisPoints: { type: Number, default: null, immutable: true }, grossPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true },
  amountKind: { type: String, enum: ["scheduled_gross_v1"], immutable: true },
  scheduledGrossPaise: { type: Number, min: 1, validate: Number.isSafeInteger, immutable: true },
  preparationDigest: { type: String, immutable: true }, preparationSnapshot: { type: Schema.Types.Mixed, immutable: true },
  amountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true }, dueDate: id, reason: id,
  createdById: id, createdAt: { type: Date, required: true, immutable: true }
}, { strict: "throw", versionKey: false });
revision.pre("validate", function () {
  if (this.amountKind === "scheduled_gross_v1") {
    if (this.amountPaise !== 0 || this.scheduledGrossPaise !== this.grossPaise || !this.preparationDigest || !this.preparationSnapshot) this.invalidate("amountKind", "Scheduled requests need exact gross and a reviewed snapshot; legacy cash must remain zero.");
  } else if (this.amountPaise <= 0 || this.scheduledGrossPaise !== undefined || this.preparationSnapshot !== undefined) this.invalidate("amountPaise", "Legacy requests require their positive cash ceiling.");
});
revision.index({ requestId: 1, createdAt: -1 });
const decision = new Schema({ payableCeilingPaise: { type: Number, min: 0, validate: Number.isSafeInteger, immutable: true }, authorizationId: { type: String, immutable: true }, _id: id, requestId: id, revisionId: id, projectId: id, decision: { type: String, required: true, enum: ["approve", "reject", "return"], immutable: true }, reason: id, actorId: id, at: { type: Date, required: true, immutable: true } }, { strict: "throw", versionKey: false });
decision.index({ revisionId: 1 }, { unique: true });
export const ProcurementMilestonePaymentRequestModel = models.ProcurementMilestonePaymentRequest ?? model("ProcurementMilestonePaymentRequest", schema);
export const ProcurementMilestonePaymentRequestRevisionModel = models.ProcurementMilestonePaymentRequestRevision ?? model("ProcurementMilestonePaymentRequestRevision", revision);
export const ProcurementMilestonePaymentRequestDecisionModel = models.ProcurementMilestonePaymentRequestDecision ?? model("ProcurementMilestonePaymentRequestDecision", decision);
const activation = new Schema({ _id: id, activatedAt: { type: Date, required: true, immutable: true }, grandfatheredVendorRequestIds: { type: [String], required: true, immutable: true } }, { strict: "throw", versionKey: false });
export const ProcurementMilestonePaymentActivationModel = models.ProcurementMilestonePaymentActivation ?? model("ProcurementMilestonePaymentActivation", activation);
const submission = new Schema({ _id: id, requestId: id, revisionId: id, projectId: id, authorizationId: { type: String, default: null, immutable: true },
  authorizedNetPaise: { type: Number, default: null, min: 0, validate: (value: unknown) => value === null || Number.isSafeInteger(value), immutable: true },
  paymentVersion: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true },
  actorId: id, at: { type: Date, required: true, immutable: true }
}, { strict: "throw", versionKey: false });
submission.index({ revisionId: 1 }, { unique: true });
export const ProcurementMilestonePaymentRequestSubmissionModel = models.ProcurementMilestonePaymentRequestSubmission ?? model("ProcurementMilestonePaymentRequestSubmission", submission);
