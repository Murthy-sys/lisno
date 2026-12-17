const signoffId = { type: "string", minLength: 1, maxLength: 160 };
const rating = { type: "integer", minimum: 1, maximum: 5 };
export const SALES_FEEDBACK_SCHEMAS = {
  SalesFeedbackSubmission: { type: "object", additionalProperties: false, required: ["signoffId", "clarity", "knowledge"],
    properties: { signoffId, clarity: rating, knowledge: rating } },
  SalesFeedbackStatus: { type: "object", additionalProperties: false, required: ["status"],
    properties: { status: { type: "string", enum: ["unavailable", "pending", "submitted"] },
      signoffId: { ...signoffId, description: "Current client signoff. Present only when pending." } } }
} as const;
export const SALES_FEEDBACK_REQUESTS = {
  "POST /client/projects/:projectId/sales-feedback": { required: true, "x-lisno-schema-completeness": "exact",
    content: { "application/json": { schema: { $ref: "#/components/schemas/SalesFeedbackSubmission" } } } }
} as const;
export const SALES_FEEDBACK_SUMMARIES = {
  "GET /client/projects/:projectId/sales-feedback": "Check the linked client's Sales feedback invitation",
  "POST /client/projects/:projectId/sales-feedback": "Submit Sales feedback once per signed project"
} as const;

const error = (name: string) => ({ $ref: "#/components/responses/" + name });
const errors = { "400": error("BadRequest"), "401": error("AuthenticationRequired"), "403": error("Forbidden"),
  "404": error("NotFound"), "500": error("InternalError") };
const status = { description: "Project survey state without individual ratings.",
  content: { "application/json": { schema: { type: "object", required: ["data"], additionalProperties: false,
    properties: { data: { $ref: "#/components/schemas/SalesFeedbackStatus" } } } } } };
export function salesFeedbackResponsesFor(key: string): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (key === "GET /client/projects/:projectId/sales-feedback") return { "200": status, ...errors };
  if (key === "POST /client/projects/:projectId/sales-feedback") return { "201": status, ...errors,
    "409": { description: "Already submitted or the approved design changed." } };
  return undefined;
}
