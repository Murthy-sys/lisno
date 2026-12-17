import { z } from "zod";
import { isProjectCalendarDate } from "../contracts/project-initiation.js";
export const tier = z.enum(["", "Functional", "Premium", "Signature"]);
const date = z.string().refine((x) => x === "" || isProjectCalendarDate(x));
export const studyFields = z
  .object({
    propertyType: z.string().trim().max(50),
    area: z.number().int().positive().max(50000).nullable(),
    builder: z.string().trim().max(160),
    city: z.string().trim().max(120).optional(),
    locality: z.string().trim().max(120),
    tier,
    scope: z.string().trim().max(1200),
    valuePaise: z.number().int().positive().safe().nullable(),
    plannedStart: date,
    plannedEnd: date,
    actualStart: date,
    actualEnd: date,
    quote: z.string().trim().max(600),
    consent: z.enum(["unknown", "yes", "no"]),
    ready: z.boolean(),
  })
  .strict();
export type StudyFields = z.infer<typeof studyFields>;
export const studyInput = studyFields.extend({ version: z.number().int().nonnegative() }).strict();
export const emptyStudy: StudyFields = {
  propertyType: "",
  area: null,
  builder: "",
  locality: "",
  tier: "",
  scope: "",
  valuePaise: null,
  plannedStart: "",
  plannedEnd: "",
  actualStart: "",
  actualEnd: "",
  quote: "",
  consent: "unknown",
  ready: false,
};
export function validationIssue(data: StudyFields, hasPhotos: boolean, today: string) {
  for (const [from, to] of [
    [data.plannedStart, data.plannedEnd],
    [data.actualStart, data.actualEnd],
  ])
    if (from && to && from > to) return "End dates must follow start dates.";
  if (data.actualStart > today || data.actualEnd > today) return "Actual dates cannot be in the future.";
  if (data.ready) {
    const missing = missingDetails(data);
    if (!hasPhotos) missing.push("both photos");
    if (missing.length) return "Complete: " + missing.join(", ") + ".";
  }
}
function missingDetails(d: StudyFields) {
  const required = {
    "property type / BHK": d.propertyType,
    "carpet area": d.area,
    "builder or locality": d.builder || d.locality,
    tier: d.tier,
    scope: d.scope,
    "final value": d.valuePaise,
    "planned start": d.plannedStart,
    "planned end": d.plannedEnd,
    "actual start": d.actualStart,
    "actual end": d.actualEnd,
    "client quote": d.quote,
    "consent response": d.consent !== "unknown",
  };
  return Object.entries(required)
    .filter(([, v]) => !v)
    .map(([field]) => field);
}
export function studyReadiness(
  row: { version: number; details: unknown; before?: string; after?: string } | null,
  today: string,
) {
  const parsed = studyFields.safeParse(row?.details ?? emptyStudy);
  const missing = parsed.success ? missingDetails(parsed.data) : ["valid case study details"];
  if (!row?.before?.trim()) missing.push("before photo");
  if (!row?.after?.trim()) missing.push("after photo");
  if (parsed.success) {
    const issue = validationIssue({ ...parsed.data, ready: false }, true, today);
    if (issue) missing.push(issue);
    if (!parsed.data.ready) missing.push("mark Ready");
  }
  if (row && (!Number.isSafeInteger(row.version) || row.version < 1)) missing.push("valid study version");
  return { ready: missing.length === 0, missing, version: row?.version ?? null };
}
const bands: Record<string, [number, number]> = {
  under_10l: [0, 10],
  "10_15l": [10, 15],
  "15_20l": [15, 20],
  "20_30l": [20, 30],
  "30_50l": [30, 50],
  "50l_1cr": [50, 100],
  above_1cr: [100, Infinity],
};
export function budgetBounds(lead: {
  budgetBand?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
}) {
  const band = lead.budgetBand ? bands[lead.budgetBand] : undefined;
  return {
    min: band ? band[0] * 8000000 : (lead.budgetMin ?? 0) * 80,
    max: band ? band[1] * 12000000 : (lead.budgetMax ?? Infinity) * 120,
  };
}
export const normalize = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\s+/g, "");
