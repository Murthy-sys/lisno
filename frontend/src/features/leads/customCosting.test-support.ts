import type { CustomCostingWorkspace, CustomCostingInboxItem, CustomCostingSuggestions, CustomCostingHistoryItem, CustomCostingHistoryRevision } from "../../../../shared/estimation/estimateCustomCosting";

export function customCostingFixture(): CustomCostingWorkspace {
  return { estimateId: "estimate-one", leadId: "lead-one", projectId: "project-one", projectName: "Harbour House", estimateVersion: 4,
    assignmentVersion: 2, sourceRevision: "a".repeat(64), serverNow: "2026-11-28T10:00:00Z",
    assignment: { requestId: "request-one", designer: { id: "designer-one", name: "Mira" }, acceptedAt: "2026-11-28T09:00:00Z" }, requests: [],
    requiredCount: 1, approvedCount: 0, readyToSend: false, canRequestDesigner: true, canReadCosts: true, blockers: ["Custom items require Designer cost approval."],
    lines: [{ lineId: "line-one", roomId: "room-one", roomName: "Kitchen", mainLineId: "main-one", name: "Custom cabinet", specification: "Tall cabinet with drawers",
      unit: "sq ft", quantity: 7, pricingMode: "sub_vendor", modeTier: "signature", included: true, state: "awaiting_cost", sourceFingerprint: "b".repeat(64), version: 1,
      components: [], draft: null, unitRatePaise: null, amountPaise: null, latestDecision: null, history: [], canSave: true, canApprove: false, canRequestChanges: true, blockers: [] }] };
}
export function customCostingRequestFixture(): CustomCostingInboxItem {
  return { id: "request-one", estimateId: "estimate-one", projectId: "project-one", projectName: "Harbour House", designer: { id: "designer-one", name: "Mira" },
    status: "pending", version: 1, createdAt: "2026-11-28T09:00:00Z", decidedAt: null, note: null, closureReason: null,
    projectLocation: "Pune", preferredLanguage: "english", scopeSummary: { itemCount: 1, roomCount: 1 }, canDecide: true, canOpenWorkspace: false, blockedReason: null };
}
export function customCostingSuggestionsFixture(): CustomCostingSuggestions {
  return { estimateId: "estimate-one", sourceRevision: "a".repeat(64), assignmentVersion: 2, projectPreferredLanguage: "english", projectLocation: "Pune", projectCity: "Pune",
    currentDesigner: null, pendingRequests: [], canRequest: true, blockedReason: null,
    items: [{ id: "designer-one", name: "Mira", activeProjectCount: 2, languagesKnown: ["english", "hindi"], preferredLanguage: "english", location: "Pune",
      languageMatch: "preferred", locationMatch: "same_location", eligible: true, blockedReason: null }], pagination: { total: 1, offset: 0, limit: 20, hasMore: false } };
}

export function customCostingHistoryFixture(): CustomCostingHistoryItem {
  const latestDecision: CustomCostingHistoryRevision = {
    id: "decision-one",
    action: "approved", designer: { id: "designer-one", name: "Mira" }, occurredAt: "2026-11-29T10:00:00Z", note: null, sourceFingerprint: "b".repeat(64),
    context: { requestId: "request-one", projectId: "project-one", projectName: "Harbour House", itemName: "POP false ceiling", roomName: "Kitchen",
      quantity: 1, unit: "sq-ft", pricingMode: "sub_vendor", modeTier: "signature", components: [],
      itemNameProvenance: "recorded", roomNameProvenance: "recorded" },
    costs: { kind: "unit", baseCostPaise: 100000 }, selling: { ratePaise: 169231, amountPaise: 169231, pmcMarginAmountPaise: null, components: [] },
    repeatedApproval: false };
  return { id: "estimate-one:line-one:room-one:main-one", estimateId: "estimate-one", lineId: "line-one", roomId: "room-one", mainLineId: "main-one",
    context: latestDecision.context, latestDecision, revisions: [latestDecision] };
}
