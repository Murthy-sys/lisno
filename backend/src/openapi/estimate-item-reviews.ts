const base = "/estimate-item-reviews";
const list = "GET " + base + "/estimates/:estimateId";
const inbox = "GET " + base + "/inbox";
const request = "POST " + base + "/estimates/:estimateId/requests";
const withdraw = "POST " + base + "/requests/:requestId/withdraw";
const decide = "POST " + base + "/requests/:requestId/decision";
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
const json = (name: string) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
const text = { type: "string", minLength: 1, maxLength: 200 };
const reason = { ...text, maxLength: 1000 };
const version = { type: "integer", minimum: 1 };
const common = { expectedVersion: version, idempotencyKey: text };
const create = { expectedEstimateVersion: version, idempotencyKey: text };
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) =>
  ({ type: "object", properties, required, additionalProperties: false });
export const ITEM_REVIEW_SUMMARIES = {
  [list]: "Track item reviews for a Sales estimate", [inbox]: "List outstanding item requests for Super Admin",
  [request]: "Request a price review or missing item", [withdraw]: "Withdraw an open item request",
  [decide]: "Review a saved price or match an existing item"
};
export const ITEM_REVIEW_REQUESTS = { [request]: json("RequestEstimateItemReview"),
  [withdraw]: json("WithdrawEstimateItemReview"), [decide]: json("DecideEstimateItemReview") };
export const ITEM_REVIEW_RESPONSES = { [list]: "EstimateItemReviewList", [inbox]: "EstimateItemReviewList",
  [request]: "EstimateItemReview", [withdraw]: "EstimateItemReview", [decide]: "EstimateItemReview" };
export const ITEM_REVIEW_QUERIES = { [inbox]: [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0 } }
] };
export const ITEM_REVIEW_SCHEMAS = {
  RequestEstimateItemReview: { oneOf: [
    object({ ...create, kind: { type: "string", enum: ["price"] }, lineId: text }),
    object({ ...create, kind: { type: "string", enum: ["missing"] }, roomId: text, description: reason,
      query: { ...text, maxLength: 500 }, category: text, quantity: { type: "number", minimum: 0, exclusiveMinimum: true }, unit: text },
      [...Object.keys(create), "kind", "roomId", "description"])
  ] },
  WithdrawEstimateItemReview: object(common),
  DecideEstimateItemReview: object({ ...common, decision: { type: "string", enum: ["approve", "reject", "match", "wait", "decline"] },
    reason, mainLineId: text }, [...Object.keys(common), "decision"]),
  EstimateItemReview: { type: "object", required: ["id", "estimateId", "kind", "status", "version", "roomId"],
    properties: { id: text, estimateId: text, estimateVersion: version, version, roomId: text, description: reason,
      kind: { type: "string", enum: ["price", "missing"] },
      status: { type: "string", enum: ["pending", "approved", "rejected", "waiting", "matched", "declined", "withdrawn", "stale"] },
      price: { type: "object", description: "Server-calculated line pricing in paise before GST" },
      match: { type: "object", description: "Existing eligible item and exact revision" } } },
  EstimateItemReviewList: object({ items: { type: "array", items: ref("EstimateItemReview") },
    total: { type: "integer", minimum: 0 }, estimateVersion: version }, ["items", "total"])
};
