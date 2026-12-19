import { PROPOSAL_WORK_CATEGORIES } from "../domain/estimate-proposal-scope.js";

const route = "PUT /estimates/:estimateId/proposal-scope";
const version = { type: "integer", minimum: 1 };
const duration = { type: "integer", nullable: true, minimum: 1, maximum: 1000 };
const confirmation = { type: "object", additionalProperties: false, required: ["categories", "scopeFingerprint"],
  properties: { categories: { type: "array", items: { type: "string", enum: [...PROPOSAL_WORK_CATEGORIES] },
    uniqueItems: true, minItems: 1, maxItems: PROPOSAL_WORK_CATEGORIES.length },
    scopeFingerprint: { type: "string", minLength: 1, maxLength: 500000 }, designWorkingDays: duration, executionWorkingDays: duration } };
export const PROPOSAL_SCOPE_SUMMARIES = { [route]: "Confirm the work and schedule for a saved Sales estimate" };
export const PROPOSAL_SCOPE_REQUESTS = { [route]: { required: true, content: { "application/json": {
  schema: { $ref: "#/components/schemas/ConfirmProposalScope" } } } } };
export const PROPOSAL_SCOPE_RESPONSES = { [route]: "ConfirmedProposalScope" };
export const PROPOSAL_SCOPE_SCHEMAS = {
  ConfirmProposalScope: { type: "object", additionalProperties: false, required: ["expectedVersion", "confirmation"], properties: { expectedVersion: version, confirmation } },
  ConfirmedProposalScope: { type: "object", additionalProperties: false, required: ["version", "confirmation"], properties: { version, confirmation } }
};
