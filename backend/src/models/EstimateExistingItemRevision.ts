import { model, models, Schema } from "./mongoose.js";

const estimateExistingItemRevisionSchema = new Schema({
  _id: { type: String, required: true },
  estimateId: { type: String, required: true, immutable: true },
  projectId: { type: String, required: true, immutable: true },
  leadId: { type: String, required: true, immutable: true },
  baselineRoundId: { type: String, required: true, immutable: true },
  baselineVersion: { type: Number, required: true, immutable: true },
  estimateVersion: { type: Number, required: true, immutable: true },
  requirementsVersion: { type: Number, required: true, immutable: true },
  designerId: { type: String, required: true, immutable: true },
  salesId: { type: String, required: true, immutable: true },
  lineId: { type: String, required: true, immutable: true },
  changeKind: { type: String, enum: ["add", "edit"], immutable: true },
  itemName: { type: String, required: true, immutable: true },
  reason: { type: String, required: true, immutable: true },
  proposalDigest: { type: String, required: true, immutable: true },
  pricingDigest: { type: String, required: true, immutable: true },
  proposedCustomUnitRatePaise: { type: Number, min: 1, validate: Number.isSafeInteger, immutable: true },
  proposal: { type: Schema.Types.Mixed, required: true, immutable: true, select: false },
  originalLinePaise: { type: Number, required: true, immutable: true },
  proposedLinePaise: { type: Number, required: true, immutable: true },
  originalSubtotalPaise: { type: Number, required: true, immutable: true },
  proposedSubtotalPaise: { type: Number, required: true, immutable: true },
  originalTotalPaise: { type: Number, required: true, immutable: true },
  proposedTotalPaise: { type: Number, required: true, immutable: true },
  approverRole: { type: String, enum: ["estimator_sales", "super_admin"], required: true, immutable: true },
  changes: { type: [new Schema({ label: String, approved: String, proposed: String }, { _id: false })],
    required: true, immutable: true },
  status: { type: String, enum: ["pending", "returned", "approved", "awaiting_client", "stale"], required: true },
  version: { type: Number, required: true },
  reviewerId: { type: String },
  reviewerNote: { type: String },
  reviewedAt: { type: Date },
  publicationEstimateVersion: { type: Number },
  clientReviewRoundId: { type: String }
}, { versionKey: false, timestamps: true });

estimateExistingItemRevisionSchema.index({ estimateId: 1, createdAt: -1 });
estimateExistingItemRevisionSchema.index({ approverRole: 1, status: 1, salesId: 1 });

export const EstimateExistingItemRevisionModel = models.EstimateExistingItemRevision ??
  model("EstimateExistingItemRevision", estimateExistingItemRevisionSchema);
