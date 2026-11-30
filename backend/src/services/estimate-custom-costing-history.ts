import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import type { CustomCostingDecisionContext, CustomCostingHistoryItem, CustomCostingHistoryQuery, CustomCostingHistoryPage, CustomCostingHistoryRevision,
  CustomCostingHistorySelling } from "../contracts/estimate-custom-costing.js";
import { customCostInputsSchema } from "../domain/estimate-custom-costing.js";
import { readEstimateComponentPricing } from "../domain/estimate-component-pricing.js";
import { EstimateCustomCostDecisionModel } from "../models/EstimateCustomCostDecision.js";
import { EstimateCustomCostRequestModel } from "../models/EstimateCustomCostRequest.js";
import { EstimateModel } from "../models/Estimate.js";

type Row = Record<string, any>;
const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value : null;
const money = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

function projectContext(decision: Row, request: Row | undefined, recoveredLine: Row | undefined): CustomCostingDecisionContext | null {
  const snapshot = decision.context;
  const componentPricing = readEstimateComponentPricing(decision.selling?.componentPricing);
  if (!snapshot && !request && !componentPricing && !decision.selling?.pmcVendorPayable && !recoveredLine) return null;
  const pricingMode = ["sub_vendor", "pmc", "in_house"].includes(snapshot?.pricingMode) ? snapshot.pricingMode :
    componentPricing ? "in_house" : decision.selling?.pmcVendorPayable === true ? "pmc" : null;
  const recordedItemName = text(snapshot?.itemName), recordedRoomName = text(snapshot?.roomName);
  const recoveredItemName = text(recoveredLine?.mainLineName), recoveredRoomName = text(recoveredLine?.roomName);
  return { requestId: text(snapshot?.requestId) ?? (request ? String(request._id) : null),
    projectId: text(snapshot?.projectId) ?? text(request?.projectId),
    projectName: text(snapshot?.projectName) ?? text(request?.safePreview?.projectName),
    itemName: recordedItemName ?? recoveredItemName, roomName: recordedRoomName ?? recoveredRoomName,
    itemNameProvenance: recordedItemName ? "recorded" : recoveredItemName ? "recovered_current" : "unavailable",
    roomNameProvenance: recordedRoomName ? "recorded" : recoveredRoomName ? "recovered_current" : "unavailable",
    quantity: typeof snapshot?.quantity === "number" && Number.isFinite(snapshot.quantity) ? snapshot.quantity :
      componentPricing ? Number(componentPricing.quantity) : null,
    unit: text(snapshot?.unit) ?? componentPricing?.uom.name ?? null,
    pricingMode, modeTier: text(snapshot?.modeTier) ?? componentPricing?.modeTier ?? null,
    components: Array.isArray(snapshot?.components) ? snapshot.components.flatMap((row: Row) =>
      text(row.id) && text(row.name) ? [{ id: row.id, name: row.name }] : []) :
      componentPricing?.components.map(row => ({ id: row.id, name: row.basketName })) ?? [] };
}

function exactCurrentLine(decision: Row, estimates: Map<string, Row>): Row | undefined {
  const estimate = estimates.get(String(decision.estimateId));
  const matches = (Array.isArray(estimate?.lineItems) ? estimate.lineItems : []).filter((line: Row) =>
    text(line.id) === text(decision.lineId) && text(line.mainLineId) === text(decision.mainLineId) &&
    (decision.roomId == null || text(line.roomId) === text(decision.roomId)));
  return matches.length === 1 ? matches[0] : undefined;
}

function projectSelling(decision: Row, context: CustomCostingDecisionContext | null): CustomCostingHistorySelling | null {
  if (decision.action !== "approved" || !decision.selling) return null;
  const selling = decision.selling;
  const componentPricing = readEstimateComponentPricing(selling.componentPricing);
  return { ratePaise: money(selling.pmcMarginSnapshot?.vendorUnitRatePaise ?? selling.ratePaise),
    amountPaise: money(selling.pmcMarginSnapshot?.vendorAmountPaise ?? selling.amountPaise),
    pmcMarginAmountPaise: money(selling.pmcMarginSnapshot?.pmcMarginAmountPaise),
    components: componentPricing?.components.map(row => ({ id: row.id,
      name: context?.components.find(component => component.id === row.id)?.name ?? row.basketName,
      laborSellingPaise: row.laborSellingPaise, materialSellingPaise: row.materialSellingPaise, totalPaise: row.totalPaise })) ?? [] };
}

function equivalentApproval(current: Row, previous: Row | null): boolean {
  if (!previous || current.action !== "approved" || previous.action !== "approved" ||
    current.sourceFingerprint !== previous.sourceFingerprint || (current.note ?? null) !== (previous.note ?? null)) return false;
  const currentCosts = customCostInputsSchema.safeParse(current.costs), previousCosts = customCostInputsSchema.safeParse(previous.costs);
  return currentCosts.success && previousCosts.success && isDeepStrictEqual(currentCosts.data, previousCosts.data) &&
    isDeepStrictEqual(projectSelling(current, null), projectSelling(previous, null));
}

function repeatedApprovals(decisions: Row[]): Set<string> {
  const repeated = new Set<string>();
  const previousByRound = new Map<string, Row>();
  for (const decision of [...decisions].reverse()) {
    const round = `${String(decision.estimateId)}\u0000${String(decision.lineId)}\u0000${String(decision.roomId ?? "")}\u0000${String(decision.mainLineId)}\u0000${String(decision.assignmentVersion)}`;
    const previous = previousByRound.get(round) ?? null;
    if (equivalentApproval(decision, previous)) repeated.add(String(decision._id));
    previousByRound.set(round, decision);
  }
  return repeated;
}

function groupId(designerId: string, row: Row): string {
  return `custom-cost-item-${createHash("sha256").update(JSON.stringify([
    designerId, String(row.estimateId), String(row.lineId), row.roomId == null ? null : String(row.roomId), String(row.mainLineId)
  ])).digest("hex")}`;
}

function sameGroupFilter(group: Row) {
  return { estimateId: String(group.estimateId), lineId: String(group.lineId), roomId: group.roomId ?? null, mainLineId: String(group.mainLineId) };
}

/** Caller authenticates the active Designer. This read deliberately does not open the current workspace. */
export async function readCustomCostingHistory(designerId: string, query: CustomCostingHistoryQuery): Promise<CustomCostingHistoryPage> {
  const limit = Math.min(100, Math.max(1, query.limit ?? 20)), offset = Math.max(0, query.offset ?? 0);
  const grouped = await EstimateCustomCostDecisionModel.aggregate<Row>([
    { $match: { designerId, action: { $in: ["approved", "changes_requested"] } } },
    { $sort: { occurredAt: -1, _id: 1 } },
    { $group: { _id: { estimateId: "$estimateId", lineId: "$lineId", roomId: { $ifNull: ["$roomId", null] }, mainLineId: "$mainLineId" }, latest: { $first: "$$ROOT" } } },
    ...(query.action ? [{ $match: { "latest.action": query.action } }] : []),
    { $sort: { "latest.occurredAt": -1, "latest._id": 1 } },
    { $facet: { page: [{ $skip: offset }, { $limit: limit }], count: [{ $count: "total" }] } }
  ]);
  const page = grouped[0]?.page ?? [], total = grouped[0]?.count?.[0]?.total ?? 0;
  const groups: Row[] = page.map((row: Row) => ({ ...row._id, latest: row.latest }));
  if (!groups.length) return { items: [], pagination: { limit, offset, total, hasMore: offset + limit < total } };
  const decisions = await EstimateCustomCostDecisionModel.find({ designerId, action: { $in: ["approved", "changes_requested"] },
    $or: groups.map(sameGroupFilter) }).sort({ occurredAt: -1, _id: 1 }).lean();
  // Legacy decisions carry the accepted assignment version; invitations store its preceding version.
  // Never join on a label or borrow the preview from a later assignment to the same Designer.
  const legacy = decisions.filter(row => !row.context);
  const missingLabels = decisions.filter(row => !text(row.context?.itemName) || !text(row.context?.roomName));
  const [requests, estimates] = await Promise.all([
    legacy.length ? EstimateCustomCostRequestModel.find({ designerId, $or: legacy.map(row => ({
      estimateId: row.estimateId, assignmentVersion: row.assignmentVersion - 1, decidedById: designerId,
      status: { $in: ["accepted", "cancelled"] }, ...(row.assignmentVersion > 0 ? {} : { _id: null })
    })) }).lean() : [],
    missingLabels.length ? EstimateModel.find({ _id: { $in: [...new Set(missingLabels.map(row => String(row.estimateId)))] } }).select({ lineItems: 1 }).lean() : []
  ]);
  const estimateById = new Map(estimates.map(estimate => [String(estimate._id), estimate]));
  const repeated = repeatedApprovals(decisions);
  const revisionById = new Map<string, CustomCostingHistoryRevision>();
  for (const decision of decisions) {
    const matches = requests.filter(request => request.estimateId === decision.estimateId &&
      request.assignmentVersion + 1 === decision.assignmentVersion && request.decidedById === designerId &&
      (request.status === "accepted" || request.closureReason === "reassigned") && request.decidedAt &&
      new Date(request.decidedAt).getTime() <= new Date(decision.occurredAt).getTime());
    const context = projectContext(decision, matches.length === 1 ? matches[0] : undefined, exactCurrentLine(decision, estimateById));
    const costs = customCostInputsSchema.safeParse(decision.costs);
    revisionById.set(String(decision._id), { id: String(decision._id), action: decision.action,
      designer: { id: decision.designerId, name: decision.designerName }, occurredAt: new Date(decision.occurredAt).toISOString(),
      note: decision.note ?? null, sourceFingerprint: decision.sourceFingerprint, context,
      costs: costs.success ? costs.data : null, selling: projectSelling(decision, context), repeatedApproval: repeated.has(String(decision._id)) });
  }
  const items: CustomCostingHistoryItem[] = groups.map(group => {
    const groupDecisions = decisions.filter(decision => String(decision.estimateId) === String(group.estimateId) &&
      String(decision.lineId) === String(group.lineId) && String(decision.roomId ?? "") === String(group.roomId ?? "") &&
      String(decision.mainLineId) === String(group.mainLineId));
    const revisions = groupDecisions.map(decision => revisionById.get(String(decision._id))!).filter(Boolean);
    const latestDecision = revisions[0]!;
    return { id: groupId(designerId, group), estimateId: String(group.estimateId), lineId: String(group.lineId), roomId: group.roomId ?? null,
      mainLineId: String(group.mainLineId), context: latestDecision.context, latestDecision, revisions };
  });
  return { items, pagination: { limit, offset, total, hasMore: offset + limit < total } };
}
