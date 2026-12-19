import { ESTIMATE_BRIEF_TEXT_FIELDS } from "../contracts/estimate-brief.js";
const get = "GET /estimates/:estimateId/brief", put = "PUT /estimates/:estimateId/brief";
const eligibility = "GET /estimates/:estimateId/draft-eligibility";
const text = { type: "string" }, count = { type: "integer", minimum: 0 };
const fields = (maxLength: number) => Object.fromEntries(ESTIMATE_BRIEF_TEXT_FIELDS.map(name => [name, { ...text, maxLength }]));
const array = (items: unknown) => ({ type: "array", items });
const record = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
export const ESTIMATE_BRIEF_SUMMARIES = { [get]: "Read Sales requirements and design brief",
  [put]: "Save a versioned estimate brief", [eligibility]: "Check current room and catalogue eligibility for drafting" };
export const ESTIMATE_BRIEF_REQUESTS = { [put]: { required: true, content: { "application/json": {
  schema: { $ref: "#/components/schemas/UpdateEstimateBrief" } } } } };
export const ESTIMATE_BRIEF_RESPONSES = { [get]: "EstimateBrief", [put]: "EstimateBrief", [eligibility]: "EstimateDraftEligibility" };
export const ESTIMATE_BRIEF_SCHEMAS = {
  UpdateEstimateBrief: record({ ...fields(4000), expectedVersion: count, expectedEstimateVersion: { ...count, minimum: 1 },
    scopeFingerprint: text, rooms: array(record({ roomId: text, ...fields(1000) })) }),
  EstimateBrief: { type: "object", properties: { ...fields(4000), estimateId: text, estimateVersion: count, scopeFingerprint: text,
    version: count, updatedAt: { ...text, nullable: true }, updatedBy: { ...text, nullable: true },
    rooms: array({ type: "object", properties: { roomId: text, ...fields(1000) } }), clientRequests: array({ type: "object" }) } },
  EstimateDraftEligibility: record({ manualAvailable: count, manualUnavailable: count, eligibleCount: count,
    fingerprint: text, candidates: array({ type: "object", required: ["mainLineId", "name", "unit", "roomIds", "choices"],
      properties: { mainLineId: text, name: text, unit: text, roomIds: array(text), choices: array(record({ modeTier: text, pricingMode: text })) } }),
    excluded: array({ type: "object", properties: { mainLineId: text, name: text, roomId: text, reason: text } }) })
};
