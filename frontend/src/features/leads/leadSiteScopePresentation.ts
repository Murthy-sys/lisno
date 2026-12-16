import {
  LEAD_BUDGET_BAND_LABELS,
  LEAD_FLOOR_PLAN_EXTENSIONS,
  LEAD_FLOOR_PLAN_MIME_TYPES,
  LEAD_ROOM_LABELS,
  LEAD_TEMPERATURE_LABELS,
  isProjectCalendarDate,
  type LeadBudgetBand,
  type LeadRoom,
  type LeadTemperature
} from "../../../../shared/projects/projectInitiation";

export const NOT_CAPTURED = "Not captured";

/**
 * Mirrors the server's default upload limit (MAX_UPLOAD_MB). A deployment may set a
 * different limit, so the server's answer stays authoritative.
 */
export const LEAD_FLOOR_PLAN_MAX_BYTES = 25 * 1024 * 1024;
export const LEAD_FLOOR_PLAN_ACCEPT = [...LEAD_FLOOR_PLAN_EXTENSIONS, ...LEAD_FLOOR_PLAN_MIME_TYPES].join(",");

const calendarDateFormatter = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const own = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);

/** Trimmed text, or null when nothing was captured. */
export function capturedText(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** "31 Mar 2027" for a stored YYYY-MM-DD date; null when it is missing or not a calendar date. */
export function formatCalendarDate(value: string | null | undefined): string | null {
  if (typeof value !== "string" || !isProjectCalendarDate(value)) return null;
  return calendarDateFormatter.format(new Date(`${value}T00:00:00.000Z`));
}

/** "1,450 sq ft", or null when no area was captured. */
export function formatCarpetArea(value: number | null | undefined): string | null {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("en-IN")} sq ft` : null;
}

/** Room labels in the order they were saved; unknown keys are left out rather than shown raw. */
export function roomsInScopeLabel(rooms: readonly string[] | null | undefined): string | null {
  if (!Array.isArray(rooms)) return null;
  const labels = rooms.filter((room) => own(LEAD_ROOM_LABELS, room)).map((room) => LEAD_ROOM_LABELS[room as LeadRoom]);
  return labels.length ? labels.join(", ") : null;
}

export function leadTemperatureLabel(value: string | null | undefined): string | null {
  return typeof value === "string" && own(LEAD_TEMPERATURE_LABELS, value) ? LEAD_TEMPERATURE_LABELS[value as LeadTemperature] : null;
}

/**
 * The band label when a band is set; otherwise the free text entered before bands existed;
 * otherwise a range only when both saved figures are real numbers. Null means not captured.
 */
export function leadBudgetLabel(source: {
  budgetBand?: string | null;
  tentativeBudget?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
}): string | null {
  if (typeof source.budgetBand === "string" && own(LEAD_BUDGET_BAND_LABELS, source.budgetBand)) {
    return LEAD_BUDGET_BAND_LABELS[source.budgetBand as LeadBudgetBand];
  }
  const legacy = capturedText(source.tentativeBudget);
  if (legacy) return legacy;
  const { budgetMin, budgetMax } = source;
  if (typeof budgetMin === "number" && typeof budgetMax === "number" && Number.isFinite(budgetMin) && Number.isFinite(budgetMax)) {
    return `₹${budgetMin.toLocaleString("en-IN")} – ₹${budgetMax.toLocaleString("en-IN")}`;
  }
  return null;
}

/** "182 KB" / "2.4 MB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "Size unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes >= 10 ? Math.round(megabytes) : Math.round(megabytes * 10) / 10} MB`;
}

/** Fast feedback before upload; the server still checks type, signature and size. */
export function floorPlanFileError(file: Pick<File, "name" | "type" | "size">): string | null {
  const name = file.name.toLowerCase();
  const extensionAllowed = LEAD_FLOOR_PLAN_EXTENSIONS.some((extension) => name.endsWith(extension));
  // Some systems report no MIME type; the extension then decides and the server verifies the content.
  const typeAllowed = !file.type || (LEAD_FLOOR_PLAN_MIME_TYPES as readonly string[]).includes(file.type);
  if (!extensionAllowed || !typeAllowed) return "Choose a PDF, JPG or PNG file.";
  if (file.size === 0) return "The file is empty. Choose another file.";
  if (file.size > LEAD_FLOOR_PLAN_MAX_BYTES) return `The file is larger than ${formatFileSize(LEAD_FLOOR_PLAN_MAX_BYTES)}. Choose a smaller file.`;
  return null;
}
