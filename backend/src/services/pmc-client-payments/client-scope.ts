import { readClientOrderPaymentSummary } from "./client-order-summary.js";
import type { ClientSession } from "mongoose";
import type { PmcClientScope, PmcScopeLine } from "../../contracts/pmc-client-payments.js";
import { approvedEstimateLineItemKey } from "../../domain/estimate-line-item.js";
import { EstimateClientReviewRoundModel } from "../../models/EstimateClientReviewRound.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel, ProcurementBasketBoqRevisionModel } from "../../models/ProcurementBasketTender.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { readPMApprovedSource } from "../project-manager/approved-source.js";
import type { PmcRow } from "./access.js";

const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value : null;
const unique = (lines: PmcScopeLine[]): PmcScopeLine[] => [...new Map(lines.map(line => [JSON.stringify(line), line])).values()];

/** Frozen BOQ presentation data only; this must never enter monetary routing digests. */
export async function readAwardScopeLines(projectId: string, awardId: string, proposalRevisionId: string,
  session: ClientSession): Promise<PmcScopeLine[]> {
  const proposal = await ProcurementBasketAwardRevisionModel.findOne({ _id: proposalRevisionId, projectId, awardId }).session(session).lean() as PmcRow | null;
  if (!proposal?.boqRevisionId) return [];
  const boq = await ProcurementBasketBoqRevisionModel.findOne({ _id: proposal.boqRevisionId, projectId,
    enquiryId: proposal.enquiryId }).session(session).lean() as PmcRow | null;
  if (!Array.isArray(boq?.lines)) return [];
  return unique(boq.lines.flatMap((line: PmcRow) => text(line.sourceLineItemKey) ? [{
    sourceLineItemKey: line.sourceLineItemKey, mainLineId: text(line.mainLineId),
    mainLineName: text(line.mainLineName) ?? text(line.description) ?? "Unassigned Main Line"
  }] : []));
}

async function orderScopeLines(projectId: string, orderId: string, revisions: Array<{ id: string; vendorId: string }>, session: ClientSession): Promise<PmcScopeLine[]> {
  const lines: PmcScopeLine[] = [];
  for (const reference of revisions) {
    const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: reference.id, projectId, orderId,
      vendorId: reference.vendorId }).session(session).lean() as PmcRow | null;
    if (!Array.isArray(revision?.lines)) return [];
    for (const line of revision.lines as PmcRow[]) {
      const key = text(line.sourceLineItemKey);
      if (!key) return [];
      // Scope is resolved against the exact historical approved version, not today's estimate.
      const round = await EstimateClientReviewRoundModel.findOne({ _id: line.estimateReviewRoundId,
        projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion, status: "approved" }).session(session).lean() as PmcRow | null;
      const matches = (Array.isArray(round?.estimateSnapshot?.lineItems) ? round.estimateSnapshot.lineItems as PmcRow[] : [])
        .filter((entry, index) => approvedEstimateLineItemKey({ id: entry.id, estimateId: line.estimateId,
          estimateVersion: line.estimateVersion, index }) === key);
      const approved = matches.length === 1 ? matches[0] : null;
      if (approved?.included && approved.pricingMode !== "pmc") continue;
      lines.push({ sourceLineItemKey: key,
        mainLineId: approved?.included ? text(approved.mainLineId) : null,
        mainLineName: text(approved?.mainLineName) ?? text(line.itemName) ?? "Unassigned Main Line" });
    }
  }
  return unique(lines);
}

/** Called only after client/project authorization; requests have also passed requirePmcRequest. */
export async function readClientPmcScope(projectId: string, clientId: string, requests: PmcRow[], session: ClientSession): Promise<PmcClientScope> {
  const approved = await readPMApprovedSource(projectId, session);
  const sourceAvailable = Boolean(approved.snapshot && approved.source && approved.round?.projectId === projectId);
  const approvedLines: PmcScopeLine[] = (sourceAvailable ? approved.snapshot!.allLineItems : [])
    .filter(line => line.included && line.approvedPricingMode === "pmc")
    .map(line => ({ sourceLineItemKey: line.key, mainLineId: text(line.mainLineId),
      mainLineName: text(line.mainLineName) ?? text(line.specification) ?? "Unassigned Main Line" }));
  const awards = await ProcurementBasketAwardModel.aggregate<PmcRow>([
    { $match: { projectId, status: "issued", issuedPurchaseOrderId: { $type: "string" } } },
    { $lookup: { from: ProcurementBasketAwardRevisionModel.collection.name, localField: "currentProposalRevisionId", foreignField: "_id", as: "proposal" } },
    { $unwind: "$proposal" },
    { $match: { "proposal.projectId": projectId, "proposal.clientId": clientId, "proposal.approvalRoute": "client" } }
  ]).session(session);
  const orderIds = [...new Set([...requests.map(row => String(row.orderId)), ...awards.map(row => String(row.issuedPurchaseOrderId))])].sort();
  const orders: PmcClientScope["orders"] = [];
  for (const orderId of orderIds) {
    const orderRequests = requests.filter(row => row.orderId === orderId);
    const order = await ProjectPurchaseOrderModel.findOne({ _id: orderId, projectId }).session(session).lean() as PmcRow | null;
    const award = awards.find(row => row.issuedPurchaseOrderId === orderId && row._id === order?.tenderAwardId && row.proposal.vendorId === order?.vendorId);
    if (!orderRequests.length && !award) continue;
    const revisions = [...new Map(orderRequests.map(row => [String(row.orderRevisionId), { id: String(row.orderRevisionId), vendorId: String(row.vendorId) }])).values()];
    if (order?.approvedRevisionId && !revisions.some(row => row.id === order.approvedRevisionId))
      revisions.push({ id: String(order.approvedRevisionId), vendorId: String(order.vendorId) });
    orders.push({ orderId, orderNumber: text(order?.orderNumber) ?? text(orderRequests[0]?.orderNumber) ?? orderId,
      vendorId: text(order?.vendorId) ?? String(orderRequests[0]?.vendorId ?? ""),
      vendorName: text(order?.vendorName) ?? text(orderRequests[0]?.vendorName) ?? "Vendor unavailable",
      awardId: award ? String(award._id) : null,
      scopeLines: await orderScopeLines(projectId, orderId, revisions, session), requestCount: orderRequests.length,
      paymentSummary: await readClientOrderPaymentSummary(projectId, orderId, clientId, orderRequests, session) });
  }
  return { approvedLines: unique(approvedLines), orders, sourceAvailable };
}
