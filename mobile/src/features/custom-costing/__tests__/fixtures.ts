import type { CustomCostingInboxItem, CustomCostingLine, CustomCostingSuggestions, CustomCostingWorkspace } from "../../../../../shared/estimation/estimateCustomCosting";
export const costingLine: CustomCostingLine = {
  lineId: "line-a", roomId: "room-a", roomName: "Kitchen", mainLineId: "main-a", name: "Custom cabinet", specification: "Oak with curved doors", unit: "SFT", quantity: 2,
  pricingMode: "sub_vendor", modeTier: "signature", included: true, state: "cost_draft", sourceFingerprint: "source-a", version: 2, components: [],
  draft: { kind: "unit", baseCostPaise: 10000 }, unitRatePaise: 12500, amountPaise: 25000, latestDecision: null, history: [], canSave: true, canApprove: true, canRequestChanges: true, blockers: []
};
export const costingRequest: CustomCostingInboxItem = {
  id: "request-a", estimateId: "estimate-a", projectId: null, projectName: "Lake home", designer: { id: "designer-one", name: "Designer One" }, status: "pending", version: 1,
  createdAt: "2026-11-28T10:00:00Z", decidedAt: null, note: null, closureReason: null, projectLocation: "Kochi", preferredLanguage: "malayalam", scopeSummary: { itemCount: 1, roomCount: 1 }, canDecide: true, canOpenWorkspace: false, blockedReason: null
};
export function costingWorkspace(patch: Partial<CustomCostingWorkspace> = {}): CustomCostingWorkspace {
  return { estimateId: "estimate-a", leadId: "lead-a", projectId: null, projectName: "Lake home", estimateVersion: 7, assignmentVersion: 1, sourceRevision: "estimate-source-a", serverNow: "2026-11-28T10:00:00Z",
    assignment: { requestId: "request-a", designer: { id: "designer-one", name: "Designer One" }, acceptedAt: "2026-11-28T10:00:00Z" }, requests: [], lines: [structuredClone(costingLine)], requiredCount: 1, approvedCount: 0, readyToSend: false,
    canRequestDesigner: false, canReadCosts: true, blockers: [], ...patch };
}
export const costingSuggestions: CustomCostingSuggestions = {
  estimateId: "estimate-a", sourceRevision: "estimate-source-a", assignmentVersion: 0, projectPreferredLanguage: "malayalam", projectLocation: "Kochi", projectCity: "Kochi", currentDesigner: null, pendingRequests: [], canRequest: true, blockedReason: null,
  items: [{ id: "designer-one", name: "Designer One", activeProjectCount: 3, languagesKnown: ["malayalam", "english"], preferredLanguage: "malayalam", location: "Kochi", languageMatch: "preferred", locationMatch: "same_location", eligible: true, blockedReason: null }],
  pagination: { offset: 0, limit: 20, total: 1, hasMore: false }
};
