// Keep runtime values inside the backend build root and share them with the UI.
export {
  PROJECT_LANGUAGES,
  PROJECT_LANGUAGE_OPTIONS,
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_OPTIONS,
  NATIVE_PLACE_MAX_LENGTH,
  TENTATIVE_BUDGET_MAX_LENGTH,
  DEFAULT_PROJECT_NEXT_ACTION,
  LEAD_ROOMS,
  LEAD_ROOM_LABELS,
  LEAD_TEMPERATURES,
  LEAD_TEMPERATURE_LABELS,
  LEAD_BUDGET_BANDS,
  LEAD_BUDGET_BAND_LABELS,
  INITIATION_NEXT_ACTION_TYPES,
  INITIATION_NEXT_ACTION_LABELS,
  REFERRAL_LEAD_SOURCES,
  SITE_ADDRESS_MAX_LENGTH,
  BUILDER_PROJECT_MAX_LENGTH,
  DECISION_MAKERS_MAX_LENGTH,
  REFERRED_BY_NAME_MAX_LENGTH,
  CARPET_AREA_MIN_SQFT,
  CARPET_AREA_MAX_SQFT,
  LEAD_FLOOR_PLAN_MIME_TYPES,
  LEAD_FLOOR_PLAN_EXTENSIONS,
  isProjectCalendarDate
} from "../../backend/src/contracts/project-initiation";
export type {
  ProjectLanguage,
  ProjectCategory,
  ProjectInitiationMetadata,
  LeadRoom,
  LeadTemperature,
  LeadBudgetBand,
  InitiationNextActionType,
  LeadFloorPlanMimeType,
  LeadFloorPlanSummary
} from "../../backend/src/contracts/project-initiation";
