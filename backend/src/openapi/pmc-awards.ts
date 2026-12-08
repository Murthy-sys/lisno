const id = {type: "string"};
const money = {type: "integer", minimum: 0};
const flag = {type: "boolean"};
const nullableId = {type: ["string", "null"]};
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({type: "object", properties, required, additionalProperties: false});
const ref = (name: string) => ({$ref: `#/components/schemas/${name}`});
const milestone = object({id, name: id, basisPoints: money, amountPaise: money, reviewerSlots: {type: "array", items: id}}, ["id", "name", "basisPoints", "amountPaise"]);
const line = object({boqLineId: id, description: id, quantityMilliUnits: money, uomCode: id, unitPricePaise: money, gstBasisPoints: money, netPaise: money, gstPaise: money, totalPaise: money});
export const PMC_AWARD_SCHEMAS = {
  PmcClientAward: object({id, scopeLines: {type: "array", items: ref("PmcScopeLine")}, issuedPurchaseOrderId: nullableId, projectId: id, version: money, status: {type: "string", enum: ["draft", "pending_approvals", "ready_to_issue", "issued", "rejected"]}, proposalRevisionId: id, requiresRevision: flag, canDecide: flag, canApprove: flag, inductionStatus: nullableId, approvalBlocker: { ...object({code: id, message: id}), nullable: true },
    proposal: object({approvalRoute: {type: "string", enum: ["client"]}, clientId: id, revision: money, proposalDigest: id, vendorId: id, vendorName: id,
      totals: object({netPaise: money, gstPaise: money, totalPaise: money}), terms: nullableId,
      lineTerms: {type: "array", items: object({boqLineId: id, scopeType: {type: "string", enum: ["supply", "execution", "supply_and_execution"]}, targetDate: id, deliveryLocation: id}, ["boqLineId"])},
      advanceBasisPoints: money, milestones: {type: "array", items: milestone}}, ["approvalRoute", "clientId", "revision", "proposalDigest", "vendorId", "vendorName", "totals", "terms", "advanceBasisPoints", "milestones"]),
    lines: {type: "array", items: line}, approvals: {type: "array", items: object({slot: {type: "string", enum: ["client"]}, actorId: id, decision: {type: "string", enum: ["approve", "reject"]}, reason: nullableId, decidedAt: id})}}),
  PmcClientAwardList: {type: "array", items: ref("PmcClientAward")},
  PmcClientAwardDecision: object({expectedVersion: {type: "integer", minimum: 1}, proposalRevisionId: id, idempotencyKey: id, decision: {type: "string", enum: ["approve", "reject"]}, reason: {type: ["string", "null"], maxLength: 2000}}, ["expectedVersion", "proposalRevisionId", "idempotencyKey", "decision"])
};
export const PMC_AWARD_REQUESTS = {
  "POST /client/projects/:projectId/pmc-awards/:awardId/decision": {required: true, content: {"application/json": {schema: ref("PmcClientAwardDecision")}}}
};
export const PMC_AWARD_RESPONSES = {
  "GET /client/projects/:projectId/pmc-awards": "PmcClientAwardList",
  "GET /client/projects/:projectId/pmc-awards/:awardId": "PmcClientAward",
  "POST /client/projects/:projectId/pmc-awards/:awardId/decision": "PmcClientAward"
};
