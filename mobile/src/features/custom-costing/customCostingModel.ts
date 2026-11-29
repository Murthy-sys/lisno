import { z } from "zod";
import type { CustomCostingInboxItem, CustomCostingInboxPage, CustomCostingRequest, CustomCostingSuggestions, CustomCostingWorkspace, CustomCostInputs } from "../../../../shared/estimation/estimateCustomCosting";
import { ApiProtocolError } from "../../core/http/apiClient";

const id = z.string().min(1);
const version = z.number().int().safe().nonnegative();
const paise = z.number().int().safe().nonnegative();
const person = z.object({ id, name: z.string() });
const pagination = z.object({ limit: z.number().int().positive(), offset: version, total: version, hasMore: z.boolean() });
const requestFields = {
  id, estimateId: id, projectId: id.nullable(), projectName: z.string(), designer: person,
  status: z.enum(["pending", "accepted", "declined", "cancelled"]), version,
  createdAt: z.string(), decidedAt: z.string().nullable(), note: z.string().nullable(),
  closureReason: z.enum(["assigned_elsewhere", "cancelled_by_requester", "source_changed", "reassigned"]).nullable()
};
const request = z.object({ ...requestFields, canCancel: z.boolean() });
const inboxItem = z.object({ ...requestFields, projectLocation: z.string().nullable(), preferredLanguage: z.string().nullable(),
  scopeSummary: z.object({ itemCount: version, roomCount: version }), canDecide: z.boolean(), canOpenWorkspace: z.boolean(), blockedReason: z.string().nullable() });
const costs = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unit"), baseCostPaise: paise.nullable() }),
  z.object({ kind: z.literal("components"), components: z.array(z.object({ componentId: id, laborCostPaise: paise.nullable(), materialCostPaise: paise.nullable() })) })
]);
const decision = z.object({ id, action: z.enum(["approved", "changes_requested"]), designer: person, occurredAt: z.string(), note: z.string().nullable(), sourceFingerprint: id });
const line = z.object({ lineId: id, roomId: id.nullable(), roomName: z.string(), mainLineId: id, name: z.string(), specification: z.string().nullable(), unit: z.string(), quantity: z.number().finite().nonnegative(),
  pricingMode: z.enum(["sub_vendor", "pmc", "in_house"]).nullable(), modeTier: z.string().nullable(), included: z.boolean(),
  state: z.enum(["not_required", "awaiting_assignment", "awaiting_designer_acceptance", "awaiting_cost", "cost_draft", "changes_requested", "approved", "stale"]),
  sourceFingerprint: id, version, components: z.array(z.object({ id, name: z.string(), laborRequired: z.boolean(), materialRequired: z.boolean() })),
  draft: costs.nullable(), unitRatePaise: paise.nullable(), amountPaise: paise.nullable(), latestDecision: decision.nullable(), history: z.array(decision),
  canSave: z.boolean(), canApprove: z.boolean(), canRequestChanges: z.boolean(), blockers: z.array(z.string()) });
const workspace = z.object({ estimateId: id, leadId: id, projectId: id.nullable(), projectName: z.string(), estimateVersion: version, assignmentVersion: version,
  sourceRevision: id, serverNow: z.string(), assignment: z.object({ requestId: id, designer: person, acceptedAt: z.string() }).nullable(), requests: z.array(request), lines: z.array(line),
  requiredCount: version, approvedCount: version, readyToSend: z.boolean(), canRequestDesigner: z.boolean(), canReadCosts: z.boolean(), blockers: z.array(z.string()) });
const suggestions = z.object({ estimateId: id, sourceRevision: id, assignmentVersion: version, projectPreferredLanguage: z.string().nullable(), projectLocation: z.string().nullable(), projectCity: z.string().nullable(),
  currentDesigner: person.nullable(), pendingRequests: z.array(request), canRequest: z.boolean(), blockedReason: z.string().nullable(), pagination,
  items: z.array(z.object({ id, name: z.string(), activeProjectCount: version, languagesKnown: z.array(z.string()), preferredLanguage: z.string().nullable(), location: z.string().nullable(),
    languageMatch: z.enum(["preferred", "known", "none", "unknown"]), locationMatch: z.enum(["same_location", "city_text", "none", "unknown"]), eligible: z.boolean(), blockedReason: z.string().nullable() })) });

export function parseCustomCostingWorkspace(value: unknown, estimateId: string): CustomCostingWorkspace {
  const parsed = workspace.safeParse(value);
  if (!parsed.success || parsed.data.estimateId !== estimateId || new Set(parsed.data.lines.map(item => item.lineId)).size !== parsed.data.lines.length ||
    parsed.data.requests.some(item => item.estimateId !== estimateId) || (!parsed.data.canReadCosts && parsed.data.lines.some(item => item.draft !== null)) ||
    parsed.data.approvedCount > parsed.data.requiredCount || parsed.data.readyToSend && parsed.data.approvedCount !== parsed.data.requiredCount) throw new ApiProtocolError();
  return parsed.data;
}
export function parseCustomCostingRequest(value: unknown, estimateId: string, requestId?: string): CustomCostingRequest {
  const parsed = request.safeParse(value);
  if (!parsed.success || parsed.data.estimateId !== estimateId || requestId && parsed.data.id !== requestId) throw new ApiProtocolError();
  return parsed.data;
}
export function parseCustomCostingInboxItem(value: unknown, requestId: string): CustomCostingInboxItem {
  const parsed = inboxItem.safeParse(value);
  if (!parsed.success || parsed.data.id !== requestId) throw new ApiProtocolError();
  return parsed.data as CustomCostingInboxItem;
}
export function parseCustomCostingInbox(value: unknown): CustomCostingInboxPage {
  const parsed = z.object({ items: z.array(inboxItem), pagination }).safeParse(value);
  if (!parsed.success || new Set(parsed.data.items.map(item => item.id)).size !== parsed.data.items.length) throw new ApiProtocolError();
  return parsed.data as CustomCostingInboxPage;
}
export function parseCustomCostingSuggestions(value: unknown, estimateId: string): CustomCostingSuggestions {
  const parsed = suggestions.safeParse(value);
  if (!parsed.success || parsed.data.estimateId !== estimateId || parsed.data.pendingRequests.some(item => item.estimateId !== estimateId)) throw new ApiProtocolError();
  return parsed.data as CustomCostingSuggestions;
}
export function parseCustomCostRupees(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)) throw new Error("Enter a cost in rupees with up to two decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const result = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("The cost is too large.");
  return Number(result);
}
export const customCostRupees = (value: number | null | undefined) => value == null ? "" : `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
export const customCostStateLabel: Record<CustomCostingWorkspace["lines"][number]["state"], string> = {
  not_required: "Not required", awaiting_assignment: "Request Designer costing", awaiting_designer_acceptance: "Awaiting Designer acceptance", awaiting_cost: "Awaiting cost",
  cost_draft: "Cost draft saved", changes_requested: "Changes requested", approved: "Cost approved", stale: "Cost needs review"
};
export function emptyCustomCostInputs(line: CustomCostingWorkspace["lines"][number]): CustomCostInputs {
  return line.pricingMode === "in_house" ? { kind: "components", components: line.components.map(component => ({ componentId: component.id, laborCostPaise: null, materialCostPaise: null })) } : { kind: "unit", baseCostPaise: null };
}
