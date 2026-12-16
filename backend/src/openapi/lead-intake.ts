import { LEAD_NEXT_ACTION_MAX_DAYS_AHEAD } from "../contracts/lead-follow-up.js";
import {
  BUILDER_PROJECT_MAX_LENGTH,
  CARPET_AREA_MAX_SQFT,
  CARPET_AREA_MIN_SQFT,
  DECISION_MAKERS_MAX_LENGTH,
  INITIATION_NEXT_ACTION_TYPES,
  LEAD_BUDGET_BANDS,
  LEAD_ROOMS,
  LEAD_TEMPERATURES,
  REFERRED_BY_NAME_MAX_LENGTH,
  SITE_ADDRESS_MAX_LENGTH
} from "../contracts/project-initiation.js";

/** Site and scope values stored with the Lead's intake metadata; shared by requests and reads. */
export const LEAD_INTAKE_METADATA_PROPERTIES = {
  siteAddress: { type: "string", nullable: true, maxLength: SITE_ADDRESS_MAX_LENGTH, description: "Optional site address; trimmed, empty or absent values become null." },
  possessionDate: { type: "string", format: "date", nullable: true, description: "Possession or key date of the property as a valid YYYY-MM-DD calendar date, past or future, stored without a timezone." },
  roomsInScope: { type: "array", items: { type: "string", enum: [...LEAD_ROOMS] }, uniqueItems: true, maxItems: LEAD_ROOMS.length, description: "Room keys in scope, each at most once; omission reads back as an empty array." },
  decisionMakers: { type: "string", nullable: true, maxLength: DECISION_MAKERS_MAX_LENGTH, description: "Optional free-text decision makers; trimmed, empty or absent values become null." },
  referredByName: { type: "string", nullable: true, maxLength: REFERRED_BY_NAME_MAX_LENGTH, description: "Optional name of the person who referred the client; trimmed, empty or absent values become null." },
  leadTemperature: { type: "string", enum: [...LEAD_TEMPERATURES, null], nullable: true, description: "Null only on Leads created before temperature was captured." },
  budgetBand: { type: "string", enum: [...LEAD_BUDGET_BANDS, null], nullable: true, description: "Budget band key. Leads created before bands keep their free-text tentativeBudget and read this as null." }
};

/** Site values held in the Lead's existing builder and areaSqft columns. */
export const LEAD_SITE_COLUMN_PROPERTIES = {
  builder: { type: "string", nullable: true, maxLength: BUILDER_PROJECT_MAX_LENGTH, description: "Optional builder or project name; trimmed, empty or absent values become null." },
  areaSqft: { type: "integer", nullable: true, minimum: CARPET_AREA_MIN_SQFT, maximum: CARPET_AREA_MAX_SQFT, description: "Optional carpet area in square feet, a whole number." }
};

/** Read-only floor plan summary carried by Lead and Admin project reads. */
export const LEAD_FLOOR_PLAN_READ_PROPERTY = {
  floorPlan: { allOf: [{ $ref: "#/components/schemas/LeadFloorPlanSummary" }], nullable: true, readOnly: true,
    description: "Summary of the Lead's stored floor plan, or null. Never carries the storage reference or the uploader. The file is read through GET /leads/{leadId}/floor-plan; on Admin project reads the Lead ID is lead.id." }
};

/** Values the initiation request requires in addition to the shared intake metadata. */
export const LEAD_INITIATION_REQUEST_PROPERTIES = {
  ...LEAD_SITE_COLUMN_PROPERTIES,
  leadTemperature: { type: "string", enum: [...LEAD_TEMPERATURES], description: "Required. A missing or unknown value returns the field message \"Choose the lead temperature.\"" },
  nextActionType: { type: "string", enum: [...INITIATION_NEXT_ACTION_TYPES], description: "Required. The Lead stores this choice's label as nextAction with nextActionSource initiation. A missing or unknown value returns the field message \"Choose the next action.\" The former free-text nextAction field is rejected as unrecognized." },
  nextActionAt: { type: "string", format: "date-time", description: `Required. Its Asia/Kolkata calendar date must be from today to today + ${LEAD_NEXT_ACTION_MAX_DAYS_AHEAD} days by the server clock; otherwise 400 VALIDATION_ERROR with a nextActionAt field message. An idempotent replay of an existing initiationKey is not re-checked against the window.` }
};

/** Site and scope values the owning Sales user may change through PATCH /leads/{leadId}. */
export const LEAD_SITE_SCOPE_UPDATE_PROPERTIES = {
  ...LEAD_INTAKE_METADATA_PROPERTIES,
  ...LEAD_SITE_COLUMN_PROPERTIES,
  roomsInScope: { ...LEAD_INTAKE_METADATA_PROPERTIES.roomsInScope, nullable: true, description: "Room keys in scope, each at most once. Null or an empty array clears the selection." },
  leadTemperature: { type: "string", enum: [...LEAD_TEMPERATURES], description: "May be changed but not cleared: null returns 400 VALIDATION_ERROR with a leadTemperature field message." }
};
