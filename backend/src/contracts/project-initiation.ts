/** Dependency-free intake values shared by the API and initiation form. */
export const PROJECT_LANGUAGES = [
  "assamese", "bengali", "bodo", "dogri", "english", "gujarati", "hindi",
  "kannada", "kashmiri", "konkani", "maithili", "malayalam", "manipuri",
  "marathi", "nepali", "odia", "punjabi", "sanskrit", "santali", "sindhi",
  "tamil", "telugu", "urdu"
] as const;

export type ProjectLanguage = (typeof PROJECT_LANGUAGES)[number];
export const PROJECT_LANGUAGE_OPTIONS = PROJECT_LANGUAGES.map((value) => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1)
}));

export const PROJECT_CATEGORIES = ["self_use", "rental"] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];
export const PROJECT_CATEGORY_OPTIONS = [
  { value: "self_use", label: "Self use" },
  { value: "rental", label: "Rental" }
] as const;

export const NATIVE_PLACE_MAX_LENGTH = 120;
export const TENTATIVE_BUDGET_MAX_LENGTH = 200;
export const DEFAULT_PROJECT_NEXT_ACTION = "Estimation";

export const LEAD_ROOMS = [
  "full_home", "living_room", "dining", "kitchen", "master_bedroom", "bedroom_2", "bedroom_3",
  "kids_room", "guest_room", "study", "pooja", "bathrooms", "balcony_utility", "foyer"
] as const;
export type LeadRoom = (typeof LEAD_ROOMS)[number];
export const LEAD_ROOM_LABELS: Record<LeadRoom, string> = {
  full_home: "Full home", living_room: "Living room", dining: "Dining", kitchen: "Kitchen",
  master_bedroom: "Master bedroom", bedroom_2: "Bedroom 2", bedroom_3: "Bedroom 3", kids_room: "Kids room",
  guest_room: "Guest room", study: "Study", pooja: "Pooja", bathrooms: "Bathrooms",
  balcony_utility: "Balcony / utility", foyer: "Foyer"
};

export const LEAD_TEMPERATURES = ["hot", "warm", "cold"] as const;
export type LeadTemperature = (typeof LEAD_TEMPERATURES)[number];
export const LEAD_TEMPERATURE_LABELS: Record<LeadTemperature, string> = { hot: "Hot", warm: "Warm", cold: "Cold" };

export const LEAD_BUDGET_BANDS = ["under_10l", "10_15l", "15_20l", "20_30l", "30_50l", "50l_1cr", "above_1cr"] as const;
export type LeadBudgetBand = (typeof LEAD_BUDGET_BANDS)[number];
export const LEAD_BUDGET_BAND_LABELS: Record<LeadBudgetBand, string> = {
  under_10l: "Under ₹10 L", "10_15l": "₹10–15 L", "15_20l": "₹15–20 L", "20_30l": "₹20–30 L",
  "30_50l": "₹30–50 L", "50l_1cr": "₹50 L–1 Cr", above_1cr: "Above ₹1 Cr"
};

/** Next actions Sales may choose when a lead is created. */
export const INITIATION_NEXT_ACTION_TYPES = ["call", "site_visit", "design_meeting"] as const;
export type InitiationNextActionType = (typeof INITIATION_NEXT_ACTION_TYPES)[number];
export const INITIATION_NEXT_ACTION_LABELS: Record<InitiationNextActionType, string> = {
  call: "Call", site_visit: "Site visit", design_meeting: "Design meeting"
};

/** Sources for which the form asks who referred the client. */
export const REFERRAL_LEAD_SOURCES: readonly string[] = [
  "Existing customer", "Customer referral", "Architect / designer referral", "Builder / broker referral"
];

export const SITE_ADDRESS_MAX_LENGTH = 300;
export const BUILDER_PROJECT_MAX_LENGTH = 200;
export const DECISION_MAKERS_MAX_LENGTH = 300;
export const REFERRED_BY_NAME_MAX_LENGTH = 120;
export const CARPET_AREA_MIN_SQFT = 100;
export const CARPET_AREA_MAX_SQFT = 50_000;

export const LEAD_FLOOR_PLAN_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type LeadFloorPlanMimeType = (typeof LEAD_FLOOR_PLAN_MIME_TYPES)[number];
export const LEAD_FLOOR_PLAN_EXTENSIONS: readonly string[] = [".pdf", ".jpg", ".jpeg", ".png"];
/** What a reader may know about a stored floor plan; the storage reference is never exposed. */
export interface LeadFloorPlanSummary {
  fileName: string;
  mimeType: LeadFloorPlanMimeType;
  sizeBytes: number;
  uploadedAt: string;
}

/** Optional properties keep historical records and older clients compatible. */
export interface ProjectInitiationMetadata {
  nativePlace?: string | null;
  tentativeBudget?: string | null;
  closureTentativeDate?: string | null;
  category?: ProjectCategory | null;
  languagesKnown?: ProjectLanguage[];
  preferredLanguage?: ProjectLanguage | null;
  siteAddress?: string | null;
  /** Possession or key-handover date of the property, YYYY-MM-DD. */
  possessionDate?: string | null;
  roomsInScope?: LeadRoom[];
  decisionMakers?: string | null;
  referredByName?: string | null;
  /** Null only on leads created before temperature was captured. */
  leadTemperature?: LeadTemperature | null;
  budgetBand?: LeadBudgetBand | null;
}

/** Validate a calendar date without interpreting it as a timestamp. */
export function isProjectCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}
