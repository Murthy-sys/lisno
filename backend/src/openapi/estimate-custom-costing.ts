const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, required, properties });
const id = { type: "string", minLength: 1 }, text = { type: "string" }, bool = { type: "boolean" };
const version = { type: "integer", minimum: 0 }, fingerprint = { type: "string", pattern: "^[a-f0-9]{64}$" };
const key = { type: "string", minLength: 1, maxLength: 200 };
const nullableMoney = { type: "integer", minimum: 0, nullable: true };
const line = { expectedAssignmentVersion: version, expectedSourceFingerprint: fingerprint, expectedLineVersion: version, idempotencyKey: key };
const json = (name: string) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
const base = "/estimates/:estimateId/custom-costing";
const page = [{ name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } }];
export const CUSTOM_COSTING_REQUESTS = {
  [`POST ${base}/requests`]: json("RequestCustomCosting"), [`POST ${base}/requests/:requestId/cancel`]: json("CancelCustomCostingRequest"),
  "POST /designer/custom-costing-requests/:requestId/decision": json("DecideCustomCostingRequest"),
  [`PUT ${base}/lines/:lineId`]: json("SaveCustomCostDraft"), [`POST ${base}/lines/:lineId/decision`]: json("DecideCustomCost")
};
export const CUSTOM_COSTING_RESPONSES = {
  [`GET ${base}`]: "CustomCostingWorkspace", [`GET ${base}/designer-suggestions`]: "CustomCostingSuggestions",
  [`POST ${base}/requests`]: "CustomCostingRequest", [`POST ${base}/requests/:requestId/cancel`]: "CustomCostingRequest",
  "GET /designer/custom-costing-requests": "CustomCostingInboxPage", "POST /designer/custom-costing-requests/:requestId/decision": "CustomCostingInboxItem",
  "GET /designer/custom-costing-history": "CustomCostingHistoryPage",
  [`PUT ${base}/lines/:lineId`]: "CustomCostingWorkspace", [`POST ${base}/lines/:lineId/decision`]: "CustomCostingWorkspace"
};
export const CUSTOM_COSTING_QUERIES = {
  [`GET ${base}/designer-suggestions`]: [...page, { name: "search", in: "query", schema: { ...text, maxLength: 200 } }],
  "GET /designer/custom-costing-requests": [...page, { name: "status", in: "query", schema: { type: "string", enum: ["pending", "accepted", "declined", "cancelled"] } }],
  "GET /designer/custom-costing-history": [...page, { name: "action", in: "query", schema: { type: "string", enum: ["approved", "changes_requested"] } }]
};
const projection = (description: string) => ({ type: "object", additionalProperties: true, description });
export const CUSTOM_COSTING_SCHEMAS = {
  CustomCostInputs: { oneOf: [object({ kind: { type: "string", enum: ["unit"] }, baseCostPaise: nullableMoney }), object({ kind: { type: "string", enum: ["components"] },
    components: { type: "array", minItems: 1, maxItems: 50, items: object({ componentId: id, laborCostPaise: nullableMoney, materialCostPaise: nullableMoney }) } })],
    description: "Protected Designer cost per saved UOM before GST, in integer paise. Drafts may be incomplete; approval requires positive costs." },
  RequestCustomCosting: object({ designerId: id, expectedSourceRevision: fingerprint, expectedAssignmentVersion: version, idempotencyKey: key }),
  CancelCustomCostingRequest: object({ expectedVersion: { type: "integer", minimum: 1 }, idempotencyKey: key }),
  DecideCustomCostingRequest: object({ expectedVersion: { type: "integer", minimum: 1 }, decision: { type: "string", enum: ["accept", "decline"] }, note: { ...text, maxLength: 1000 }, idempotencyKey: key }, ["expectedVersion", "decision", "idempotencyKey"]),
  SaveCustomCostDraft: object({ ...line, costs: ref("CustomCostInputs") }),
  DecideCustomCost: { oneOf: [
    { ...object({ ...line, decision: { type: "string", enum: ["approve"] }, note: { ...text, minLength: 1, maxLength: 1000 },
      costs: { allOf: [ref("CustomCostInputs")], description: "New costs to save and approve atomically. Omit to approve the current saved draft." },
      quantity: { type: "number", minimum: 0, exclusiveMinimum: true, description: "Optional quantity to save with new approved costs. Omit to keep the current quantity." } },
    [...Object.keys(line), "decision"]), anyOf: [{ not: { required: ["quantity"] } }, { required: ["costs"] }] },
    object({ ...line, decision: { type: "string", enum: ["request_changes"] }, note: { ...text, minLength: 1, maxLength: 1000 } })
  ] },
  CustomCostingRequest: projection("Purpose-specific estimate costing request. Does not appoint a project Designer or grant general project access."),
  CustomCostingInboxItem: {
    ...projection("Safe own-request preview, with decision and accepted-workspace availability."),
    properties: {
      projectLocation: { ...text, nullable: true }, preferredLanguage: { ...text, nullable: true },
      projectDuration: object({ status: { type: "string", enum: ["calculated", "tentative", "unavailable"] },
        workdays: { type: "integer", minimum: 1, nullable: true } }),
      mainLines: { type: "array", items: object({ name: text, quantity: { type: "number", minimum: 0 } }) }
    }
  },
  CustomCostingInboxPage: {
    ...projection("Paginated own pending invitations and accepted assignments with unfinished costing unless status is supplied. Completed entries in explicit status views are read-only."),
    properties: { items: { type: "array", items: ref("CustomCostingInboxItem") } }
  },
  CustomCostingDecisionContext: object({ requestId: { ...id, nullable: true }, projectId: { ...id, nullable: true },
    projectName: { ...text, nullable: true }, itemName: { ...text, nullable: true }, roomName: { ...text, nullable: true },
    quantity: { type: "number", minimum: 0, nullable: true }, unit: { ...text, nullable: true },
    pricingMode: { type: "string", enum: ["sub_vendor", "pmc", "in_house"], nullable: true }, modeTier: { ...text, nullable: true },
    components: { type: "array", items: object({ id, name: text }) } }),
  CustomCostingHistorySelling: object({ ratePaise: nullableMoney, amountPaise: nullableMoney, pmcMarginAmountPaise: nullableMoney,
    components: { type: "array", items: object({ id, name: { ...text, nullable: true }, laborSellingPaise: { type: "integer", minimum: 0 },
      materialSellingPaise: { type: "integer", minimum: 0 }, totalPaise: { type: "integer", minimum: 0 } }) } }),
  CustomCostingHistoryItem: object({ id, estimateId: id, lineId: id, roomId: { ...id, nullable: true }, mainLineId: id,
    action: { type: "string", enum: ["approved", "changes_requested"] }, designer: object({ id, name: text }),
    occurredAt: { type: "string", format: "date-time" }, note: { ...text, nullable: true }, sourceFingerprint: fingerprint,
    context: { allOf: [ref("CustomCostingDecisionContext")], nullable: true }, costs: { allOf: [ref("CustomCostInputs")], nullable: true },
    selling: { allOf: [ref("CustomCostingHistorySelling")], nullable: true } }),
  CustomCostingHistoryPage: { ...object({ items: { type: "array", items: ref("CustomCostingHistoryItem") },
    pagination: object({ limit: { type: "integer", minimum: 1, maximum: 100 }, offset: version, total: version, hasMore: bool }) }),
    description: "Read-only own final costing decisions with stored pre-GST integer-paise evidence. Missing legacy context is explicit and prices are never recalculated." },
  CustomCostingSuggestions: projection("Scoped Designer matching with workload, language, location, source revision and assignment version."),
  CustomCostingWorkspace: { ...projection("Protected custom-cost workspace. Private drafts are null for actors without cost access. Readiness covers only custom costing."),
    properties: { estimateId: id, sourceRevision: fingerprint, assignmentVersion: version, readyToSend: bool, canReadCosts: bool,
      lines: { type: "array", items: { ...projection("Custom item costing row."), properties: {
        quantity: { type: "number", minimum: 0 }, canEditQuantity: bool, quantityDecimalScale: { type: "integer", minimum: 0, maximum: 3 },
        quantityEditBlocker: text
      } } } } }
};
