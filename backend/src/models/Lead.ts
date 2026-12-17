import { DECISION_MAKERS_MAX_LENGTH, LEAD_BUDGET_BANDS, LEAD_FLOOR_PLAN_MIME_TYPES, LEAD_ROOMS, LEAD_TEMPERATURES, NATIVE_PLACE_MAX_LENGTH, REFERRED_BY_NAME_MAX_LENGTH, SITE_ADDRESS_MAX_LENGTH, TENTATIVE_BUDGET_MAX_LENGTH, PROJECT_CATEGORIES, PROJECT_LANGUAGES, isProjectCalendarDate } from "../contracts/project-initiation.js";
import { LEAD_COMPETITOR_NAME_MAX_LENGTH, LEAD_LOST_REASONS, LEAD_NEXT_ACTION_SOURCES } from "../contracts/lead-follow-up.js";
import { LEAD_HEALTH_BANDS } from "../contracts/lead-health.js";
import { model, models, Schema } from "./mongoose.js";
import { confirmedCity } from "../domain/procurement-city.js";
import { parseProjectNumber } from "../domain/project-number.js";

const leadSchema = new Schema({
  _id: { type: String, required: true }, projectId: { type: String, ref: "Project", default: null }, ownerId: { type: String, ref: "User", default: null },
  projectNumber: { type: String, default: null, immutable: true, validate: (value: string | null) => { parseProjectNumber(value); return true; } },
  clientName: { type: String, required: true }, clientEmail: { type: String, required: true }, clientMobile: { type: String, required: true },
  projectName: { type: String, required: true }, location: { type: String, default: "" },
  cityName: { type: String, trim: true, maxlength: 120, default: null }, cityKey: { type: String, trim: true, maxlength: 120, default: null },
  propertyType: { type: String, required: true },
  nativePlace: { type: String, trim: true, maxlength: NATIVE_PLACE_MAX_LENGTH, default: null },
  tentativeBudget: { type: String, trim: true, maxlength: TENTATIVE_BUDGET_MAX_LENGTH, default: null },
  closureTentativeDate: { type: String, default: null, validate: (value: string | null) => value === null || isProjectCalendarDate(value) },
  category: { type: String, enum: [...PROJECT_CATEGORIES, null], default: null },
  languagesKnown: { type: [{ type: String, enum: PROJECT_LANGUAGES }], default: [], validate: (values: string[]) => values.length <= PROJECT_LANGUAGES.length && new Set(values).size === values.length },
  preferredLanguage: { type: String, enum: [...PROJECT_LANGUAGES, null], default: null },
  budgetMin: { type: Number, default: null }, budgetMax: { type: Number, default: null }, source: { type: String, required: true },
  stage: { type: String, required: true }, nextAction: { type: String, required: true }, nextActionAt: { type: Date, required: true },
  builder: { type: String, default: null }, areaSqft: { type: Number, default: null }, targetHandoverAt: { type: Date, default: null },
  notes: { type: String, default: null }, latestActivityAt: { type: Date, default: null },
  siteAddress: { type: String, trim: true, maxlength: SITE_ADDRESS_MAX_LENGTH, default: null },
  possessionDate: { type: String, default: null, validate: (value: string | null) => value === null || isProjectCalendarDate(value) },
  roomsInScope: { type: [{ type: String, enum: LEAD_ROOMS }], default: [], validate: (values: string[]) => new Set(values).size === values.length },
  decisionMakers: { type: String, trim: true, maxlength: DECISION_MAKERS_MAX_LENGTH, default: null },
  referredByName: { type: String, trim: true, maxlength: REFERRED_BY_NAME_MAX_LENGTH, default: null },
  leadTemperature: { type: String, enum: [...LEAD_TEMPERATURES, null], default: null },
  budgetBand: { type: String, enum: [...LEAD_BUDGET_BANDS, null], default: null },
  // Opaque storage reference; only the summary fields ever leave the API. The internal fields are
  // excluded from every query unless selected with LEAD_FLOOR_PLAN_INTERNAL_SELECT, so a lead
  // document returned from any other read path cannot carry them.
  floorPlan: { type: new Schema({
    storageKey: { type: String, required: true, select: false }, fileName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, enum: LEAD_FLOOR_PLAN_MIME_TYPES, required: true }, sizeBytes: { type: Number, required: true, min: 1 },
    uploadedById: { type: String, ref: "User", required: true, select: false }, uploadedAt: { type: Date, required: true }
  }, { _id: false }), default: null },
  // Derived by the lead-health service on every lead write and once a day; never edited directly.
  health: { type: new Schema({
    score: { type: Number, required: true, min: 0, max: 100 }, band: { type: String, enum: LEAD_HEALTH_BANDS, required: true },
    factors: { type: new Schema({ sla: Number, frequency: Number, interactionType: Number, progress: Number }, { _id: false }), required: true },
    bandSince: { type: Date, required: true }, progressBasis: { type: String, enum: ["benchmark", "default"], required: true },
    calculatedAt: { type: Date, required: true }
  }, { _id: false }), default: null },
  // A direct draft may predate an estimate-stage transition. This evidence is never included in a Lead DTO.
  firstDraftIntake: { type: new Schema({
    at: { type: Date, required: true }, version: { type: Number, required: true }, complete: { type: Boolean, required: true }
  }, { _id: false }), select: false, default: undefined },
  stageEnteredAt: { type: Date, default: null },
  lostReason: { type: String, enum: [...LEAD_LOST_REASONS, null], default: null },
  competitorName: { type: String, trim: true, maxlength: LEAD_COMPETITOR_NAME_MAX_LENGTH, default: null },
  nextActionSource: { type: String, enum: [...LEAD_NEXT_ACTION_SOURCES, null], default: null }
}, { timestamps: true, versionKey: false });
leadSchema.pre("validate", function validateConfirmedCity() {
  try {
    if ((confirmedCity(this.get("cityName"))?.key ?? null) !== (this.get("cityKey") ?? null)) this.invalidate("cityKey", "Confirmed city key must match its name.");
  } catch { this.invalidate("cityName", "Enter a valid confirmed city."); }
});
leadSchema.index({ createdAt: 1 });
leadSchema.index({ ownerId: 1, updatedAt: -1 });
leadSchema.index({ projectNumber: 1 }, { unique: true, partialFilterExpression: { projectNumber: { $type: "string" } } });
leadSchema.index({ ownerId: 1, stage: 1, updatedAt: -1 });
// Health-ordered Sales list and the Red alerts.
leadSchema.index({ ownerId: 1, "health.score": 1, updatedAt: -1 });
leadSchema.index({ "health.band": 1, ownerId: 1 });
// Daily critical list: open leads whose next action Sales chose, across or within owners.
leadSchema.index({ nextActionSource: 1, stage: 1, nextActionAt: 1 });
leadSchema.index(
  { projectId: 1 },
  { unique: true, partialFilterExpression: { projectId: { $type: "string" } } }
);
/** Add to a lead query that must read the stored floor plan reference (the repository only). */
export const LEAD_FLOOR_PLAN_INTERNAL_SELECT = "+floorPlan.storageKey +floorPlan.uploadedById";
export const LeadModel = models.Lead ?? model("Lead", leadSchema);
