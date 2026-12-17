import { actionType } from "./action-evidence.js";
import { z } from "zod";
import { LEAD_TEMPERATURES } from "../contracts/project-initiation.js";
import type { LeadRecord } from "../repositories/types.js";
import { projectInitiationMetadataShape, leadSiteColumnsShape } from "./project-initiation-metadata.js";

const required = z.string().trim().min(1);
const intake = z.object({
  ...projectInitiationMetadataShape,
  ...leadSiteColumnsShape,
  clientName: required,
  clientEmail: required.email(),
  clientMobile: required,
  projectName: required,
  propertyType: required,
  leadTemperature: z.enum(LEAD_TEMPERATURES),
  nextAction: required,
  nextActionAt: z.string().datetime({ offset: true }),
});

export function directDraftIntake(lead: { nextActionAt?: unknown }, at: Date) {
  const nextActionAt = lead.nextActionAt instanceof Date ? lead.nextActionAt.toISOString() : lead.nextActionAt;
  return { at, version: 1, complete: intake.safeParse({ ...lead, nextActionAt }).success };
}

/** Stored with the stage event in the same transaction. Never copy client text to history. */
export function salesEvidence(lead: LeadRecord, stage: string) {
  return {
    salesOwnerId: lead.ownerId,
    ...(stage === "new_lead" && lead.nextActionSource === "initiation" ? { initialDueAt: lead.nextActionAt, initialActionType: actionType(lead.nextAction) } : {}),
    ...(stage === "estimate_in_progress" ? { intakeVersion: 1, intakeComplete: intake.safeParse(lead).success } : {}),
  };
}
