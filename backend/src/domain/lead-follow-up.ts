import { z } from "zod";

import {
  CLOSED_LEAD_STAGES,
  LEAD_COMPETITOR_NAME_MAX_LENGTH,
  LEAD_FOLLOW_UP_NOTE_MAX_LENGTH,
  LEAD_FOLLOW_UP_OUTCOMES,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_LOST_REASONS,
  LEAD_NEXT_ACTION_ESCALATION_HOURS,
  LEAD_NEXT_ACTION_MAX_DAYS_AHEAD,
  LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD,
  LEAD_NEXT_ACTION_TYPES,
  LEAD_STAGES,
  PRE_ESTIMATE_LEAD_STAGES,
  SALES_NEXT_ACTION_SOURCES,
  type LeadFollowUpInput,
  type LeadNextActionSource,
  type LeadStageKey
} from "../contracts/lead-follow-up.js";
import { isProjectCalendarDate } from "../contracts/project-initiation.js";
import { indiaLocalDate } from "./chat-hours.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const optionalText = (max: number) => z.string().trim().max(max).transform(value => value || null).nullable().optional();

/** Shape only; cross-field rules live in validateLeadFollowUp so the clock stays injectable. */
export const leadFollowUpBodySchema = z.object({
  type: z.enum(LEAD_FOLLOW_UP_TYPES),
  outcome: z.enum(LEAD_FOLLOW_UP_OUTCOMES),
  note: optionalText(LEAD_FOLLOW_UP_NOTE_MAX_LENGTH),
  nextActionType: z.enum(LEAD_NEXT_ACTION_TYPES).nullable().optional(),
  nextActionDate: z.string().refine(isProjectCalendarDate, "Enter a valid calendar date (YYYY-MM-DD).").nullable().optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  expectedStage: z.enum(LEAD_STAGES),
  lostReason: z.enum(LEAD_LOST_REASONS).nullable().optional(),
  competitorName: optionalText(LEAD_COMPETITOR_NAME_MAX_LENGTH)
}).strict();

export function isClosedLeadStage(stage: LeadStageKey): boolean { return CLOSED_LEAD_STAGES.includes(stage); }

/** The instant an Asia/Kolkata calendar date begins. */
export function indiaDateStart(date: string): Date { return new Date(`${date}T00:00:00+05:30`); }

export function addIndiaDays(date: string, days: number): string {
  return indiaLocalDate(new Date(indiaDateStart(date).getTime() + days * DAY_MS));
}

/** "Start estimate" is the only stage change a plain lead update may make. */
export function isStartEstimateTransition(from: LeadStageKey, to: LeadStageKey): boolean {
  return to === "estimate_in_progress" && PRE_ESTIMATE_LEAD_STAGES.includes(from);
}

/** Overdue from the Asia/Kolkata calendar day after the next-action date. */
export function isLeadNextActionOverdue(nextActionAt: string | Date, now: Date): boolean {
  return indiaLocalDate(new Date(nextActionAt)) < indiaLocalDate(now);
}

/** Escalated once the next action has been overdue for the configured hours. */
export function isLeadNextActionEscalated(nextActionAt: string | Date, now: Date): boolean {
  const overdueFrom = indiaDateStart(addIndiaDays(indiaLocalDate(new Date(nextActionAt)), 1)).getTime();
  return now.getTime() >= overdueFrom + LEAD_NEXT_ACTION_ESCALATION_HOURS * 60 * 60 * 1000;
}

/** Whether a lead's next action belongs on a daily critical list at all. */
export function leadNextActionCountsAsCritical(
  lead: { stage: LeadStageKey; nextActionSource?: LeadNextActionSource | null; nextActionAt: string | Date },
  now: Date
): boolean {
  return !isClosedLeadStage(lead.stage)
    && lead.nextActionSource != null
    && SALES_NEXT_ACTION_SOURCES.includes(lead.nextActionSource)
    && isLeadNextActionOverdue(lead.nextActionAt, now);
}

export interface ValidatedLeadFollowUp {
  resultingStage: LeadStageKey;
  stageChanged: boolean;
  note: string | null;
  nextActionType: LeadFollowUpInput["nextActionType"];
  /** ISO instant at the start of the chosen Asia/Kolkata date; null when the lead closes. */
  nextActionAt: string | null;
  lostReason: NonNullable<LeadFollowUpInput["lostReason"]> | null;
  competitorName: string | null;
}

export type LeadFollowUpFieldErrors = Partial<Record<keyof LeadFollowUpInput, string>>;

/**
 * Cross-field follow-up rules. Returns field errors instead of throwing so
 * the service decides the HTTP shape. `currentStage` is the saved stage.
 */
export function validateLeadFollowUp(
  input: LeadFollowUpInput,
  currentStage: LeadStageKey,
  now: Date
): { ok: true; value: ValidatedLeadFollowUp } | { ok: false; fields: LeadFollowUpFieldErrors } {
  const fields: LeadFollowUpFieldErrors = {};
  const resultingStage = input.stage ?? currentStage;
  const closing = isClosedLeadStage(resultingStage);
  const note = input.note?.trim() || null;
  const competitorName = input.competitorName?.trim() || null;
  let nextActionAt: string | null = null;

  if (closing) {
    if (input.nextActionType != null) fields.nextActionType = "A closed lead does not take a next action.";
    if (input.nextActionDate != null) fields.nextActionDate = "A closed lead does not take a next action date.";
  } else {
    if (input.nextActionType == null) fields.nextActionType = "Choose the next action.";
    if (input.nextActionDate == null) fields.nextActionDate = "Choose the next action date.";
    else {
      const today = indiaLocalDate(now);
      const maxDays = resultingStage === "nurture" ? LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD : LEAD_NEXT_ACTION_MAX_DAYS_AHEAD;
      const latest = addIndiaDays(today, maxDays);
      if (input.nextActionDate < today) fields.nextActionDate = "The next action date cannot be in the past.";
      else if (input.nextActionDate > latest) fields.nextActionDate = `The next action date must be within ${maxDays} days.`;
      else nextActionAt = indiaDateStart(input.nextActionDate).toISOString();
    }
  }

  // Parking a lead needs its reason on record; a later touch on a lead already in Nurture does not.
  if (resultingStage === "nurture" && resultingStage !== currentStage && !note) fields.note = "Say why the lead is moving to Nurture in “Client said”.";

  if (resultingStage === "lost") {
    // A further follow-up on a lead that is already Lost keeps its recorded reason.
    if (input.lostReason == null) { if (resultingStage !== currentStage) fields.lostReason = "Choose why the lead was lost."; }
    else if (input.lostReason === "chose_competitor" && !competitorName) fields.competitorName = "Enter the competitor's name.";
    else if (input.lostReason === "other" && !note) fields.note = "Describe the reason in “Client said”.";
  } else {
    if (input.lostReason != null) fields.lostReason = "A lost reason applies only when the lead is moved to Lost.";
    if (competitorName) fields.competitorName = "A competitor applies only when the lead is moved to Lost.";
  }

  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    value: {
      resultingStage,
      stageChanged: resultingStage !== currentStage,
      note,
      nextActionType: closing ? null : input.nextActionType ?? null,
      nextActionAt,
      lostReason: resultingStage === "lost" ? input.lostReason ?? null : null,
      competitorName: resultingStage === "lost" && input.lostReason != null ? competitorName : null
    }
  };
}
