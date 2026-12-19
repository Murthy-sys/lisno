const base = "/estimates/:estimateId/claude-drafts", start = "POST " + base;
const preview = "GET " + base + "/preview", job = "GET " + base + "/:jobId";
const cancel = start + "/:jobId/cancel", validate = start + "/:jobId/validate";
const string = { type: "string" }, boolean = { type: "boolean" }, fingerprint = { ...string, pattern: "^[a-f0-9]{64}$" };
const record = (properties: Record<string, unknown>, required = Object.keys(properties)) =>
  ({ type: "object", additionalProperties: false, properties, ...(required.length && { required }) });
const json = (name: string) => ({ required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/" + name } } } });
export const ESTIMATE_CLAUDE_SUMMARIES = { [preview]: "Review minimised inputs before drafting", [start]: "Request a Sales draft",
  [job]: "Read suggested work for review", [cancel]: "Cancel generation", [validate]: "Recheck selected items before adding them to the editable draft" };
export const ESTIMATE_CLAUDE_REQUESTS = { [start]: json("GenerateEstimateDraft"), [cancel]: json("CancelEstimateDraft"),
  [validate]: json("CheckEstimateDraft") };
export const ESTIMATE_CLAUDE_RESPONSES = { [preview]: "ClaudeDraftPreview", [start]: "ClaudeDraftJob", [job]: "ClaudeDraftJob",
  [cancel]: "ClaudeDraftJob", [validate]: "ClaudeDraftValidated" };
export const ESTIMATE_CLAUDE_SCHEMAS = {
  GenerateEstimateDraft: record({ fingerprint, idempotencyKey: { ...string, minLength: 1, maxLength: 200 }, includePlan: boolean }),
  CancelEstimateDraft: record({}),
  CheckEstimateDraft: record({ fingerprint, selections: { type: "array", minItems: 1, maxItems: 100, items: record({
    index: { type: "integer", minimum: 0 }, quantity: { type: "number", minimum: 0, exclusiveMinimum: true },
    basis: { ...string, enum: ["floor", "walls", "ceiling", "perimeter", "manual"] },
    modeTier: { ...string, enum: ["signature", "premium", "functional"] }, pricingMode: { ...string, enum: ["sub_vendor", "in_house", "pmc"] }
  }) } }),
  ClaudeDraftValidated: record({ valid: { type: "boolean", enum: [true] } }),
  ClaudeDraftPreview: record({ fingerprint, available: boolean, planAvailable: boolean, inputs: { type: "object" }, reason: string },
    ["fingerprint", "available", "planAvailable", "inputs"]),
  ClaudeDraftJob: record({ id: string, fingerprint, status: { ...string, enum: ["generating", "ready", "failed", "cancelled"] },
    result: { type: "object", properties: { suggestions: { type: "array", items: { type: "object" } }, unknowns: { type: "array", items: { type: "object" } } } },
    message: string }, ["id", "fingerprint", "status"])
};
