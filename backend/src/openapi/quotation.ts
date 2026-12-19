import { ROOM_CATEGORIES } from "../domain/estimate-room-options.js";
import { PROJECT_NUMBER_SCHEMA } from "./project-number.js";
import { ESTIMATE_TIER_SCHEMAS } from "./estimate-tiers.js";

const id = { type: "string", minLength: 1, maxLength: 500 };
const version = { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER };
const text = { type: "string" };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, properties, ...(required.length ? { required } : {}) });
const source = object({ revisionId: id, itemVersion: version, revisionVersion: version, uomId: id });
const tier = { type: "string", enum: ["signature", "premium", "functional"] };
const pricingMode = { type: "string", enum: ["pmc", "sub_vendor", "in_house"] };
const classification = { type: "string", enum: ["standard", "special"] };
const pricingModeChoices = { type: "array", items: object({ pricingMode, choices: { type: "array", items: ref("EstimateTierChoice") } }),
  description: "Safe current tier/component choices for each eligible mode. Standard items only permit Sub-Vendor. Never grants edit authority." };
const origins = { type: "array", maxItems: 200, uniqueItems: true, items: id,
  description: "Current same-room non-negotiable source Main Line IDs, validated by the server. An empty array marks an independent selection; omitted values preserve existing provenance on ordinary edits." };
const values = { source, quantity: { type: "number", minimum: 0, exclusiveMinimum: true }, modeTier: tier, pricingMode,
  dimensions: ref("EstimateDimensions"), selectedInHouseComponentIds: { type: "array", maxItems: 50, uniqueItems: true, items: id },
  recommendationSourceMainLineIds: origins };
const request = (name: string) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
const grouping = { mainBasketId: id, mainBasketName: text, subBasketId: { ...id, nullable: true }, subBasketName: { ...text, nullable: true } };
const groupScope = { mainBasketId: id, subBasketId: { ...id, nullable: true }, roomId: { ...id, nullable: true } };
const sourceToken = { type: "string", pattern: "^[a-f0-9]{64}$", description: "Opaque current group/source precondition returned by quotation detail. Changed scope, visibility or Configuration requires refreshing before removal." };
const roomMeasurement = { type: "number", minimum: 0, exclusiveMinimum: true, maximum: 1_000_000, nullable: true };
const setupRoom = { id, typeId: { ...id, nullable: true }, label: { type: "string", minLength: 1, maxLength: 200 }, length: roomMeasurement, width: roomMeasurement };
const setupFields = { propertyType: { type: "string", minLength: 1, maxLength: 200 }, bedroomCount: { type: "integer", minimum: 1, maximum: 50, nullable: true },
  rooms: { type: "array", maxItems: 200, items: object(setupRoom) }, selectedMainBasketIds: { type: "array", maxItems: 200, uniqueItems: true, items: id } };
const removal = { canRemove: { type: "boolean" }, removalBlockedReason: { type: "string", nullable: true } };

export const QUOTATION_APPROVAL_PROPERTIES = {
  quotationApprovalState: { type: "string", enum: ["initial_current", "revision_draft", "revision_pending_client", "revision_changes_requested", "revision_current", "source_issue"] },
  currentQuotationApproved: { type: "boolean" },
  requiresClientReapproval: { type: "boolean" },
  quotationApprovalSource: { type: "string", enum: ["initial_unchanged", "designer_revision"], nullable: true },
  currentQuotationApproval: { allOf: [{ $ref: "#/components/schemas/CurrentQuotationApproval" }], nullable: true }
} as const;

export const QUOTATION_SCHEMAS = {
  CurrentQuotationApproval: object({ kind: { type: "string", enum: ["initial_unchanged", "designer_revision"] },
    reviewRoundId: id, estimateVersion: version, approvedAt: { type: "string", format: "date-time" } }),
  QuotationPublish: object({ expectedVersion: version, approveSales: { type: "boolean", description: "Must be true for the assigned Sales estimator to approve and send a version-3 pre-design quotation. The immutable review records this approval against its priced revision." }, revisionReason: { type: "string", minLength: 1, maxLength: 2000, description: "Reason recorded on the immutable review for a version-3 post-design quotation." } }, []),
  QuotationTransition: object({ expectedVersion: version, targetVersion: { type: "integer", enum: [3] },
    reason: { type: "string", minLength: 1, maxLength: 1000 }, previewFingerprint: { type: "string", pattern: "^[a-f0-9]{64}$" } }),
  QuotationTransitionPreview: { type: "object", description: "Read-only versioned eligibility preview. No project, audit, email or artifact writes. Approved/pending history or commitments require explicit reconciliation before conversion." },
  DesignTeamUpdate: object({ expectedVersion: { type: "integer", minimum: 0 },
    designerIds: { type: "array", maxItems: 3, uniqueItems: true, items: id }, reason: { type: "string", minLength: 1, maxLength: 1000 } }, ["expectedVersion", "designerIds"]),
  DesignTeam: object({ projectId: id, version: { type: "integer", minimum: 0 }, primary: { ...object({ id, name: text }), nullable: true },
    secondaries: { type: "array", maxItems: 3, items: object({ id, name: text }) },
    candidates: { type: "array", maxItems: 100, items: object({ id, name: text }) }, canManage: { type: "boolean" }, requiresReason: { type: "boolean" } }),
  QuotationPatch: { ...object({ expectedVersion: version, operations: { type: "array", minItems: 1, maxItems: 100, items: {
    oneOf: [object({ kind: { type: "string", enum: ["add"] }, mainLineId: id, roomId: id, ...values },
      ["kind", "mainLineId", "roomId", "source", "quantity", "modeTier"]),
    object({ kind: { type: "string", enum: ["update"] }, lineItemId: id, ...values, included: { type: "boolean" } },
      ["kind", "lineItemId", "source"]),
    object({ kind: { type: "string", enum: ["exclude_group"] }, ...groupScope, sourceToken }),
    object({ kind: { type: "string", enum: ["set_group_tier"] }, mainBasketId: id, subBasketId: { ...id, nullable: true }, roomId: id,
      sourceToken, modeTier: tier, componentSelections: { type: "array", maxItems: 1000, items: object({ lineItemId: id,
        selectedInHouseComponentIds: { type: "array", maxItems: 50, uniqueItems: true, items: id } }) } },
      ["kind", "mainBasketId", "subBasketId", "roomId", "sourceToken", "modeTier"]),
    object({ kind: { type: "string", enum: ["configure"] }, sourceToken, ...setupFields })] } } }),
    description: "Atomic stable-ID operations on the current quotation. Rates and totals are server-derived from current Configuration. Working quotation reads and writes require staff access. add selects only the requested eligible item in an owned room and includes its required Main Basket atomically when not yet selected; sibling items remain unselected. The legacy configure command is unavailable. exclude_group removes eligible included visible members in one transaction, including groups larger than 100 rows; null subBasketId means the whole Main Basket and null roomId means all saved rooms. set_group_tier changes up to 1000 visible included members in one room, merging compatible staged line edits. For this operation only, null subBasketId means direct items, never the whole basket. Conflicting group/item tiers are rejected; hidden members and other rooms remain unchanged. Saving supersedes an undecided review; it never approves the quotation." },
  QuotationUnlock: object({ expectedVersion: version, reviewRoundId: id,
    reason: { type: "string", minLength: 1, maxLength: 1000 }, idempotencyKey: { type: "string", minLength: 8, maxLength: 128 } }),
  QuotationRevision: object({ estimateId: id, estimateVersion: version, pricedRevision: version,
    phase: { type: "string", enum: ["pre", "post"] }, status: text }),
  QuotationLine: { ...ESTIMATE_TIER_SCHEMAS.EstimateTierLine,
    properties: { ...ESTIMATE_TIER_SCHEMAS.EstimateTierLine.properties, ...grouping,
      roomId: id, roomMismatch: { type: "boolean", description: "True for a saved editable assignment that no longer applies to its room." }, included: { type: "boolean" }, source: { ...source, nullable: true }, classification, pricingModeChoices,
      recommendationSourceMainLineIds: { ...origins, description: "Omitted when any stored origin is not Client-visible. Omission does not imply independent selection or authorize client-side dependent cleanup." } },
    required: [...ESTIMATE_TIER_SCHEMAS.EstimateTierLine.required, ...Object.keys(grouping), "roomId", "included", "source"] },
  QuotationGroup: object({ ...groupScope, includedCount: { type: "integer", minimum: 1 }, sourceToken }),
  QuotationBasket: object({ id, name: text, subBaskets: { type: "array", items: object({ id, name: text }) } }),
  QuotationSetup: object({ ...setupFields,
    rooms: { type: "array", items: object({ ...setupRoom, sqft: { type: "number", minimum: 0 }, ...removal }) },
    sourceToken, canConfigure: { type: "boolean" } }),
  QuotationSetupBasket: object({ id, name: text, canSelect: { type: "boolean" }, ...removal,
    directTemporaryItemCount: { type: "integer", minimum: 0 }, subBaskets: { type: "array", items: object({ id, name: text,
      mainLineCount: { type: "integer", minimum: 0 }, temporaryItemCount: { type: "integer", minimum: 0 } }) } }),
  QuotationSetupCatalogue: object({ projectId: id, estimateId: id, estimateVersion: version, setup: ref("QuotationSetup"),
    baskets: { type: "array", items: ref("QuotationSetupBasket"), description: "Current Client-visible eligible basket hierarchy, including unselected baskets; counts exclude protected lines." } }),
  Quotation: { type: "object", description: "Actor-scoped editable quotation with server capabilities. Uses EstimateTierChoices fields plus workflowVersion=3, phase, status, pricedRevision, rooms, reviewState and source identities on each visible line. Hidden amounts remain in the true total.",
    properties: { projectNumber: PROJECT_NUMBER_SCHEMA, workflowVersion: { type: "integer", enum: [3] }, projectId: id, estimateId: id, estimateVersion: version,
      pricedRevision: version, phase: { type: "string", enum: ["pre", "post"] }, status: text,
      ...QUOTATION_APPROVAL_PROPERTIES,
      reviewState: { type: "string", enum: ["draft", "awaiting_staff_review", "ready_for_approval", "approved"] },
      rooms: { type: "array", items: object({ id, name: text, typeId: { ...text, nullable: true } }) }, editingAllowed: { type: "boolean" },
      canChangePricingMode: { type: "boolean", description: "Actor-scoped mode authority: Assigned Sales initially; assigned primary Designer after initial Client approval. Edit locks and Standard/Special eligibility still apply." },
      isIncomplete: { type: "boolean" }, priceReviewPending: { type: "boolean", readOnly: true },
      pmcPaymentSummary: ref("EstimatePmcPaymentSummary"),
      totalPaise: { type: "integer", minimum: 0, nullable: true }, roundOffPaise: { type: "integer", minimum: -50, maximum: 49, description: "Signed final-total adjustment in paise, applied after GST. More than 50 paise rounds up; exactly 50 rounds down. Absent on historical unrounded estimates." }, lines: { type: "array", items: ref("QuotationLine") },
      excludedLines: { type: "array", items: ref("QuotationLine"), description: "Visible excluded saved rows retain stable IDs and user choices for re-addition. They do not contribute to totals." },
      baskets: { type: "array", items: ref("QuotationBasket"), description: "Complete safe hierarchy within project-selected baskets, independent of candidate pagination." },
      groups: { type: "array", items: ref("QuotationGroup") }, setup: ref("QuotationSetup") } },
  QuotationCandidate: object({ mainLineId: id, name: text, source, ...grouping,
    priceReview: { type: "string", enum: ["pending"], readOnly: true, description: "The current item can be selected with its price withheld for review." },
    applicableRoomCategories: { type: "array", uniqueItems: true, maxItems: ROOM_CATEGORIES.length, items: { type: "string", enum: ROOM_CATEGORIES.map(category => category.id) }, description: "Room and place categories in which this Main Line can be newly assigned. Missing or empty means all rooms." },
    pricingMode, classification, pricingModeChoices, modeTier: tier, dimensionsMandatory: { type: "boolean" },
    dimensionRule: { ...ref("EstimateDimensionRule"), nullable: true }, uomName: text,
    choices: { type: "array", items: ref("EstimateTierChoice") } },
    ["mainLineId", "name", "source", ...Object.keys(grouping), "applicableRoomCategories", "pricingMode", "classification",
      "pricingModeChoices", "modeTier", "dimensionsMandatory", "dimensionRule", "uomName", "choices"]),
  QuotationCandidates: { ...object({ items: { type: "array", items: ref("QuotationCandidate") }, total: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1, maximum: 50 }, offset: { type: "integer", minimum: 0 } }),
    description: "Eligible Client-visible current Configuration items across all Main Baskets, including unselected baskets. Hidden items and Main Lines without a configured base price greater than zero in any Configuration scope are omitted before search, filtering and pagination; browsing does not select scope." },
  QuotationRecommendationQuery: { ...object({ expectedVersion: version, roomId: id,
    sources: { type: "array", maxItems: 200, items: object({ mainLineId: id, source }) },
    limit: { type: "integer", minimum: 1, maximum: 20, default: 20 }, offset: { type: "integer", minimum: 0, maximum: 100_000, default: 0 } }, ["expectedVersion", "roomId", "sources"]),
    description: "Read-only query for current visible saved or draft sources in one project room. Sources must have distinct Main Line IDs and current revision identities. No estimate or audit writes; hidden items are omitted before pagination and counts." },
  QuotationRecommendations: object({ projectId: id, estimateId: id, estimateVersion: version, roomId: id,
    items: { type: "array", maxItems: 20, items: object({ candidate: ref("QuotationCandidate"),
      sourceMainLines: { type: "array", maxItems: 200, items: object({ mainLineId: id, name: text }) }, requiresSetup: { type: "boolean" } }) },
    total: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 20 }, offset: { type: "integer", minimum: 0 },
    reviewMessage: { type: "string", description: "Optional safe review message for a visible required item with no current configured base price greater than zero. It discloses no hidden identities or counts and does not mark the requirement complete." }
  }, ["projectId", "estimateId", "estimateVersion", "roomId", "items", "total", "limit", "offset"])
};
export const QUOTATION_REQUESTS = {
  "POST /leads/:leadId/estimate/submit": request("QuotationPublish"),
  "POST /estimates/:estimateId/send-client": request("QuotationPublish"),
  "POST /estimates/:estimateId/enable-collaboration": { required: true, content: { "application/json": { schema: {
    oneOf: [ref("EstimateVersionCommand"), ref("QuotationTransition")] } } } },
  "PUT /projects/:projectId/secondary-designers": request("DesignTeamUpdate"),
  "PATCH /projects/:projectId/quotation": request("QuotationPatch"),
  "POST /projects/:projectId/quotation/recommendations/query": request("QuotationRecommendationQuery"),
  "POST /estimates/:estimateId/unlock": request("QuotationUnlock")
};
export const QUOTATION_RESPONSES = {
  "POST /leads/:leadId/estimate/submit": "NumberedEstimateRecord",
  "POST /estimates/:estimateId/send-client": "NumberedEstimateRecord",
  "POST /estimates/:estimateId/enable-collaboration": "NumberedEstimateRecord",
  "POST /estimates/:estimateId/withdraw-review": "NumberedEstimateRecord",
  "POST /estimates/:estimateId/unlock": "NumberedEstimateRecord",
  "GET /estimates/:estimateId/collaboration-preview": "QuotationTransitionPreview",
  "GET /projects/:projectId/design-team": "DesignTeam",
  "PUT /projects/:projectId/secondary-designers": "DesignTeam",
  "GET /projects/:projectId/quotation": "Quotation",
  "PATCH /projects/:projectId/quotation": "Quotation",
  "GET /projects/:projectId/quotation/revision": "QuotationRevision",
  "GET /projects/:projectId/quotation/items": "QuotationCandidates",
  "POST /projects/:projectId/quotation/recommendations/query": "QuotationRecommendations",
  "GET /projects/:projectId/quotation/setup": "QuotationSetupCatalogue"
};
