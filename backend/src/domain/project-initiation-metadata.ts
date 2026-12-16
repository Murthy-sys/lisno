import { z } from "zod";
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
  SITE_ADDRESS_MAX_LENGTH,
  type LeadRoom,
  DEFAULT_PROJECT_NEXT_ACTION,
  NATIVE_PLACE_MAX_LENGTH,
  PROJECT_CATEGORIES,
  PROJECT_LANGUAGES,
  TENTATIVE_BUDGET_MAX_LENGTH,
  isProjectCalendarDate,
  type ProjectInitiationMetadata,
  type ProjectLanguage
} from "../contracts/project-initiation.js";
import { ApiError } from "../middleware/errors.js";

const optionalText = (max: number) => z.string().trim().max(max)
  .transform(value => value || null).nullable().optional();

export const projectInitiationMetadataShape = {
  nativePlace: optionalText(NATIVE_PLACE_MAX_LENGTH),
  tentativeBudget: optionalText(TENTATIVE_BUDGET_MAX_LENGTH),
  closureTentativeDate: z.string().refine(isProjectCalendarDate, "Enter a valid calendar date (YYYY-MM-DD).")
    .nullable().optional(),
  category: z.enum(PROJECT_CATEGORIES).nullable().optional(),
  languagesKnown: z.array(z.string()).max(PROJECT_LANGUAGES.length)
    .refine(values => values.every(value => PROJECT_LANGUAGES.includes(value as ProjectLanguage)), "Select supported languages.")
    .refine(values => new Set(values).size === values.length, "Select each language only once.")
    .transform(values => values as ProjectLanguage[]).optional(),
  preferredLanguage: z.enum(PROJECT_LANGUAGES).nullable().optional(),
  siteAddress: optionalText(SITE_ADDRESS_MAX_LENGTH),
  possessionDate: z.string().refine(isProjectCalendarDate, "Enter a valid calendar date (YYYY-MM-DD).")
    .nullable().optional(),
  roomsInScope: z.array(z.string()).max(LEAD_ROOMS.length)
    .refine(values => values.every(value => LEAD_ROOMS.includes(value as LeadRoom)), "Select rooms from the list.")
    .refine(values => new Set(values).size === values.length, "Select each room only once.")
    .transform(values => values as LeadRoom[]).optional(),
  decisionMakers: optionalText(DECISION_MAKERS_MAX_LENGTH),
  referredByName: optionalText(REFERRED_BY_NAME_MAX_LENGTH),
  leadTemperature: z.enum(LEAD_TEMPERATURES).nullable().optional(),
  budgetBand: z.enum(LEAD_BUDGET_BANDS).nullable().optional()
};

/** Site values held in existing lead columns rather than in the intake metadata. */
export const leadSiteColumnsShape = {
  builder: optionalText(BUILDER_PROJECT_MAX_LENGTH),
  areaSqft: z.number().int("Enter the carpet area as a whole number.")
    .min(CARPET_AREA_MIN_SQFT, `Carpet area must be at least ${CARPET_AREA_MIN_SQFT} sq ft.`)
    .max(CARPET_AREA_MAX_SQFT, `Carpet area must be at most ${CARPET_AREA_MAX_SQFT.toLocaleString("en-IN")} sq ft.`)
    .nullable().optional()
};

/** The next action Sales chooses when creating a lead. */
export const initiationNextActionTypeSchema = z.enum(INITIATION_NEXT_ACTION_TYPES);

export const projectInitiationNextActionSchema = z.string().trim().min(1).optional();
const intakeSchema = z.object({ ...projectInitiationMetadataShape, nextAction: projectInitiationNextActionSchema });

/** Project and Lead response projections share the same historical defaults. */
export function readProjectInitiationMetadata(input?: ProjectInitiationMetadata | null): Required<ProjectInitiationMetadata> {
  return {
    nativePlace: input?.nativePlace ?? null,
    tentativeBudget: input?.tentativeBudget ?? null,
    closureTentativeDate: input?.closureTentativeDate ?? null,
    category: input?.category ?? null,
    languagesKnown: [...(input?.languagesKnown ?? [])],
    preferredLanguage: input?.preferredLanguage ?? null,
    siteAddress: input?.siteAddress ?? null,
    possessionDate: input?.possessionDate ?? null,
    roomsInScope: [...(input?.roomsInScope ?? [])],
    decisionMakers: input?.decisionMakers ?? null,
    referredByName: input?.referredByName ?? null,
    leadTemperature: input?.leadTemperature ?? null,
    budgetBand: input?.budgetBand ?? null
  };
}

/** Validate again at the service boundary for callers that do not use HTTP. */
export function validateProjectInitiationIntake(input: ProjectInitiationMetadata & { nextAction?: string }) {
  const parsed = intakeSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      fields[field] ??= issue.message;
    }
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", fields);
  }
  return {
    metadata: readProjectInitiationMetadata(parsed.data),
    nextAction: parsed.data.nextAction ?? DEFAULT_PROJECT_NEXT_ACTION
  };
}
