import { readEstimatePmcPaymentSplit, readEstimatePmcPaymentSummary } from "../domain/estimate-pmc-payment-split.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS, readEstimateComponentPricing } from "../domain/estimate-component-pricing.js";
import { ESTIMATE_DIMENSION_INPUT_UNITS, ESTIMATE_DIMENSION_QUANTITY_UNITS } from "../domain/estimate-dimensions.js";
import { KNOWLEDGE_MODE_TIERS } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { randomUUID } from "node:crypto";

import { model, models, Schema } from "./mongoose.js";
import { DESIGN_PLAN_STATUSES } from "../domain/project-workflow.js";
import { estimationLifecycleSchema } from "./EstimationLifecycle.js";

const dimensionsSchema = new Schema({ length: { type: String, required: true }, width: { type: String, required: true }, height: { type: String, required: true } }, { _id: false, strict: "throw" });
const dimensionRuleSchema = new Schema({ formula: { type: String, enum: ["length_width"], required: true },
  inputUnit: { type: String, enum: ESTIMATE_DIMENSION_INPUT_UNITS, required: true }, quantityUnit: { type: String, enum: ESTIMATE_DIMENSION_QUANTITY_UNITS, required: true },
  uomId: { type: String, required: true }, decimalScale: { type: Number, min: 0, max: 3, validate: Number.isSafeInteger, required: true }
}, { _id: false, strict: "throw" });
const estimateLineSchema = new Schema({
  dimensionsMandatory: { type: Boolean, cast: false, default: undefined },
  dimensionRule: { type: dimensionRuleSchema, default: undefined },
  dimensions: { type: dimensionsSchema, default: undefined },
  id: {
    type: String,
    required: true,
    immutable: true,
    default: () => `estimate-line-${randomUUID()}`
  },
  source: { type: String, enum: ["legacy", "configuration"] },
  itemType: { type: String, enum: ["main_line", "temporary"] },
  clientVisible: { type: Boolean, cast: false, default: undefined },
  classification: { type: String, enum: ["standard", "special"], default: undefined },
  customizationType: { type: String, enum: ["standard", "custom"], default: undefined },
  pricingMode: { type: String, enum: ["pmc", "sub_vendor", "in_house"], default: undefined },
  modeTier: { type: String, enum: KNOWLEDGE_MODE_TIERS, default: undefined },
  rateSource: { type: String, enum: ["configuration", "manual", "designer_approved"], default: undefined },
  customCostApproval: { type: new Schema({
    decisionId: { type: String, required: true },
    sourceFingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/u }
  }, { _id: false, strict: "throw" }), default: undefined },
  pricingBasis: { type: String, enum: [ESTIMATE_COMPONENT_PRICING_BASIS], default: undefined },
  componentPricing: { type: Schema.Types.Mixed, default: undefined, validate: (value: unknown) => value === undefined || readEstimateComponentPricing(value) !== null },
  pmcVendorPayable: { type: Boolean, cast: false, validate: (value: unknown) => value === true, default: undefined },
  pmcPaymentSplit: { type: Schema.Types.Mixed, default: undefined, validate: (value: unknown) => value === undefined || readEstimatePmcPaymentSplit(value) !== null },
  pmcMarginSnapshot: { type: new Schema({
    pmcMarginBps: { type: Number, required: true, min: 1000, max: 2000, validate: Number.isSafeInteger },
    vendorAmountPaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    discountAmountPaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    vendorUnitRatePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    pmcMarginAmountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger }
  }, { _id: false }), default: undefined, select: false },
  selectedInHouseComponentIds: { type: [String], default: undefined, validate: (ids: string[] | undefined) => ids === undefined || ids.length <= 50 && new Set(ids).size === ids.length },
  catalogueId: { type: String, required: true },
  roomId: { type: String, default: null }, roomName: { type: String, required: true },
  mainBasketId: { type: String, default: null }, subBasketId: { type: String, default: null },
  mainLineId: { type: String, default: null }, revisionId: { type: String, default: null },
  recommendationSourceMainLineIds: { type: [String], default: undefined },
  quantityBasis: { type: String, enum: ["manual", "floor", "ceiling", "walls", "perimeter", "parent"] },
  quantityParentId: { type: String, maxlength: 128 },
  sourceItemStatus: { type: String, enum: ["draft", "active", "inactive"] },
  sourceRevisionStatus: { type: String, enum: ["draft", "active"] },
  sourceItemVersion: { type: Number, min: 1, validate: Number.isSafeInteger },
  sourceRevisionVersion: { type: Number, min: 1, validate: Number.isSafeInteger },
  uomId: { type: String, default: null }, uomCode: { type: String, default: null },
  uomDecimalScale: { type: Number, default: null },
  mainBasketName: { type: String, default: null }, subBasketName: { type: String, default: null },
  mainLineName: { type: String, default: null }, uomName: { type: String, default: null },
  designRules: { type: Schema.Types.Mixed, default: undefined },
  designRulesDigest: { type: String, default: undefined },
  estimateNotes: { type: [String], default: undefined },
  specification: { type: String, default: null },
  unit: { type: String, required: true }, rate: { type: Number, default: null },
  ratePaise: { type: Number, default: null },
  quantity: { type: Number, required: true }, included: { type: Boolean, required: true },
  amount: { type: Number, default: null }, amountPaise: { type: Number, default: null }
}, { _id: false });

const estimateReviewSchema = new Schema({
  reviewRoundId: { type: String, default: undefined },
  reviewRoundVersion: { type: Number, min: 1, default: undefined },
  recipientRole: { type: String, enum: ["estimator_sales", "designer"], default: undefined },
  actorId: { type: String, ref: "User", required: true },
  action: { type: String, required: true },
  note: { type: String, default: "" },
  occurredAt: { type: Date, required: true }
}, { _id: false });

const selectedMainBasketClassificationSchema = new Schema({
  mainBasketId: { type: String, required: true },
  classification: { type: String, enum: ["standard", "special"], required: true }
}, { _id: false });

const estimateNotificationSchema = new Schema({
  dedupeKey: { type: String, default: null },
  recipientEmail: { type: String, required: true },
  recipientRole: { type: String, required: true },
  event: { type: String, required: true },
  status: { type: String, enum: ["queued", "sent", "failed"], default: "queued" },
  queuedAt: { type: Date, required: true }
}, { _id: false });

const designerDraftContextSchema = new Schema({
  mode: { type: String, enum: ["add", "edit"], required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  lineId: { type: String, required: true },
  actorId: { type: String, required: true },
  estimateVersion: { type: Number, required: true }
}, { _id: false });

const estimateSchema = new Schema({
  proposalScope: { type: new Schema({
    scopeFingerprint: { type: String, required: true },
    categories: { type: [String], required: true },
    designWorkingDays: Number, executionWorkingDays: Number
  }, { _id: false, strict: "throw" }), default: undefined },
  estimation: { type: estimationLifecycleSchema, default: undefined },
  _id: { type: String, required: true }, leadId: { type: String, ref: "Lead", required: true, unique: true }, ownerId: { type: String, ref: "User", required: true },
  version: { type: Number, required: true, default: 1 },
  // Procurement source reads serialize with estimate changes without advancing business versions.
  procurementSourceEpoch: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  designLifecycleVersion: { type: Number, required: true, default: 0, min: 0 },
  designFrozenAt: { type: Date, default: null },
  designLifecycleUpdatedAt: { type: Date, default: null },
  status: {
    type: String,
    enum: ["draft", "pending_manager_assignment", "pending_designer_approval", "designer_changes_requested", "ready_for_client", "sent_to_client", "client_changes_requested", "client_approved"],
    required: true,
    default: "draft"
  },
  propertyType: { type: String, required: true },
  bedroomCount: { type: Number, cast: false, min: 1, max: 50,
    validate: (value: unknown) => value == null || Number.isInteger(value) },
  rooms: { type: [Schema.Types.Mixed], required: true, default: [] }, scopes: { type: [String], required: true, default: [] },
  selectedMainBasketIds: { type: [String], required: true, default: [] },
  selectedMainBasketClassifications: { type: [selectedMainBasketClassificationSchema], default: undefined },
  salesDesignHandoff: { type: Schema.Types.Mixed, default: undefined, select: false },
  salesPlanFurniture: { type: [Schema.Types.Mixed], default: undefined, select: false },
  salesRevisionRequest: { type: Schema.Types.Mixed, default: undefined, select: false },
  designerDraftContext: { type: designerDraftContextSchema, default: undefined, select: false },
  pendingDesignerAddition: { type: new Schema({
    lineId: { type: String, required: true }, designerId: { type: String, required: true },
    reason: { type: String, required: true, maxlength: 2000 }
  }, { _id: false }), default: undefined, select: false },
  lineItems: { type: [estimateLineSchema], required: true, default: [] },
  subtotal: { type: Number, required: true, default: 0 }, gst: { type: Number, required: true, default: 0 }, total: { type: Number, required: true, default: 0 },
  subtotalPaise: { type: Number }, gstPaise: { type: Number }, totalPaise: { type: Number },
  roundOffPaise: { type: Number, default: undefined, cast: false, min: -50, max: 49,
    validate: (value: unknown) => value === undefined || Number.isSafeInteger(value) },
  clientFurnitureVisitFee: { type: new Schema({
    feePaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    actorId: { type: String, required: true },
    eventId: { type: String, required: true },
    acceptedAt: { type: String, required: true },
    sourceReviewRoundId: { type: String, required: true }
  }, { _id: false, strict: "throw" }), default: undefined },
  furnitureVisitFeePricedRevision: { type: Number, min: 1, validate: Number.isSafeInteger },
  pmcPaymentSummary: { type: Schema.Types.Mixed, default: undefined, validate: (value: unknown) => value === undefined || readEstimatePmcPaymentSummary(value) !== null },
  isIncomplete: { type: Boolean, default: false },
  approvalRequired: { type: Boolean, required: true, default: false },
  assignedManagerId: { type: String, ref: "User", default: null },
  assignedDesignerId: { type: String, ref: "User", default: null },
  designPlanStatus: {
    type: String,
    enum: [...DESIGN_PLAN_STATUSES, null],
    default: null
  },
  renderPreparationLayoutVersion: { type: Number, default: null, min: 1 },
  designPlanVersion: { type: Number, required: true, default: 0, min: 0 },
  designPlanDesignerId: { type: String, ref: "User", default: null },
  designPlanAssignedById: { type: String, ref: "User", default: null },
  designPlanAssignedAt: { type: Date, default: null },
  designPlanSubmittedAt: { type: Date, default: null },
  designPlanApprovedAt: { type: Date, default: null },
  designPlanApprovedById: { type: String, ref: "User", default: null },
  designPlanApprovalSource: {
    type: String,
    enum: ["client_portal", "admin_proof", null],
    default: null
  },
  submittedAt: { type: Date, default: null },
  sentToClientAt: { type: Date, default: null },
  clientDecisionAt: { type: Date, default: null },
  projectId: { type: String, ref: "Project", default: null },
  reviews: { type: [estimateReviewSchema], default: [] },
  notifications: { type: [estimateNotificationSchema], default: [] }
}, { timestamps: true, versionKey: false });
estimateSchema.index({ ownerId: 1, updatedAt: -1 });
estimateSchema.index({ status: 1, assignedManagerId: 1, assignedDesignerId: 1 });
estimateSchema.index({ projectId: 1, designPlanStatus: 1 });
estimateSchema.index({ status: 1, projectId: 1, clientDecisionAt: -1, updatedAt: -1 });
estimateSchema.index({ designPlanDesignerId: 1, designPlanStatus: 1 });
export const EstimateModel = models.Estimate ?? model("Estimate", estimateSchema);
