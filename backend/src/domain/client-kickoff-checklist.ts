import { z } from "zod";
import { CLIENT_KICKOFF_SECTIONS } from "../contracts/client-kickoff-fields.js";
import { ApiError } from "../middleware/errors.js";

export type ClientKickoffAnswers = Record<string, string | boolean | string[]>;

export interface ClientKickoffChecklist {
  version: number;
  internalKickoffEventId: string;
  answers: ClientKickoffAnswers;
  signedKickoffAt?: string;
  designerSignoff?: { actorId: string; actorName: string; at: string; version: number };
  clientAcknowledgement?: { actorId: string; at: string; version: number };
}

const dateOnly = z.string().date();

export const clientKickoffChecklistInput = z.object({
  answers: z.record(z.union([z.string().trim().max(2000), z.boolean(), z.array(z.string().max(200)).max(25)])),
  acknowledge: z.boolean()
}).strict();

export function validateClientKickoffAnswers(input: ClientKickoffAnswers, acknowledge: boolean): ClientKickoffAnswers {
  const answers: ClientKickoffAnswers = {};
  const issues: Record<string, string> = {};
  const hasPendingUploads = CLIENT_KICKOFF_SECTIONS.some(section => section.fields.some(field =>
    field.key.startsWith("up_") && input[field.key] === "Pending"));
  for (const section of CLIENT_KICKOFF_SECTIONS) {
    for (const field of section.fields) {
      const value = input[field.key];
      const required = acknowledge && (!field.requiredWhenPending || hasPendingUploads);
      if (value === undefined) {
        if (required) issues[field.key] = `${field.label} is required.`;
        continue;
      }
      const valid = field.kind === "boolean" ? typeof value === "boolean"
        : field.kind === "date" ? dateOnly.safeParse(value).success
        : field.kind === "multi" ? Array.isArray(value) && (!required || value.length > 0) &&
          new Set(value).size === value.length && value.every(option => field.options?.includes(option))
        : typeof value === "string" && field.options?.includes(value);
      if (!valid) issues[field.key] = `Enter a valid answer for ${field.label}.`;
      else if (acknowledge && field.mustBeYes && value !== true) issues[field.key] = `${field.label} must be Yes.`;
      else answers[field.key] = value;
    }
    if (Object.hasOwn(input, section.remarksKey)) {
      const remarks = input[section.remarksKey];
      if (typeof remarks !== "string") issues[section.remarksKey] = "Enter text for remarks.";
      else answers[section.remarksKey] = remarks;
    }
  }
  if (Object.keys(input).some(key => !Object.hasOwn(answers, key) && !Object.hasOwn(issues, key))) {
    issues.answers = "Remove unsupported answers.";
  }
  if (Object.keys(issues).length) throw new ApiError(400, "INVALID_CLIENT_KICKOFF_CHECKLIST", "Review the Client Kick off checklist answers.", issues);
  return answers;
}

export const CLIENT_KICKOFF_SIGNOFF_REQUIRED = "Awaiting the Designer’s Client Kick off checklist sign-off.";
