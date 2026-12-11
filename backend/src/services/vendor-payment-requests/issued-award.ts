import type { ClientSession } from "mongoose";
import type { VendorPaymentOrder } from "../../contracts/vendor-payment-requests.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../../domain/project-finance.js";
import { approvedEstimateLineItemKey } from "../../domain/estimate-line-item.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { ProcurementBasketAwardModel } from "../../models/ProcurementBasketTender.js";
import { EstimateClientReviewRoundModel } from "../../models/EstimateClientReviewRound.js";
type Row = Record<string, any>;
const money = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_FINANCE_AMOUNT_PAISE;
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
/** Display authority only; this must never be used to authorize payment requests. */
export function validIssuedAward(order: Row | null, revision: Row | null, award: Row | null): boolean {
  if (!order || !revision || !award || order.status !== "approved" || order.cancelledAt ||
    !text(order.vendorId) || !text(order.approvedRevisionId) || !Number.isSafeInteger(order.approvedRevision) || order.approvedRevision < 1 ||
    String(revision._id) !== order.approvedRevisionId || revision.projectId !== order.projectId || revision.orderId !== String(order._id) ||
    revision.vendorId !== order.vendorId || revision.revision !== order.approvedRevision || revision.orderNumber !== order.orderNumber ||
    !text(order.tenderAwardId) || revision.tenderAwardId !== order.tenderAwardId || String(award._id) !== order.tenderAwardId ||
    award.projectId !== order.projectId || award.vendorId !== order.vendorId || award.status !== "issued" || award.issuedPurchaseOrderId !== String(order._id) ||
    !money(order.approvedTotalPaise) || ![revision.netPaise, revision.gstPaise, revision.totalPaise].every(money) ||
    revision.totalPaise !== order.approvedTotalPaise || !Array.isArray(revision.lines) || !revision.lines.length) return false;
  const ids = new Set<string>(); let net = 0n, gst = 0n, total = 0n;
  for (const line of revision.lines) {
    if (!text(line.id) || ids.has(line.id) || !text(line.sourceLineItemKey) || !text(line.itemName) || !text(line.roomName) ||
      ![line.netPaise, line.gstPaise, line.totalPaise].every(money) || BigInt(line.netPaise) + BigInt(line.gstPaise) !== BigInt(line.totalPaise)) return false;
    ids.add(line.id); net += BigInt(line.netPaise); gst += BigInt(line.gstPaise); total += BigInt(line.totalPaise);
  }
  return net === BigInt(revision.netPaise) && gst === BigInt(revision.gstPaise) && total === BigInt(revision.totalPaise) && net + gst === total;
}
export async function readIssuedAward(projectId: string, orderId: string, session: ClientSession): Promise<{ totalPaise: number | null; lines: VendorPaymentOrder["issuedLines"] }> {
  const unavailable = { totalPaise: null, lines: [] };
  const order = await ProjectPurchaseOrderModel.findOne({ _id: orderId, projectId }).session(session).lean() as Row | null;
  if (!order?.approvedRevisionId || !order.tenderAwardId) return unavailable;
  const revision = await ProjectPurchaseOrderRevisionModel.findById(order.approvedRevisionId).session(session).lean() as Row | null;
  const award = await ProcurementBasketAwardModel.findById(order.tenderAwardId).session(session).lean() as Row | null;
  if (!validIssuedAward(order, revision, award)) return unavailable;
  const lines: VendorPaymentOrder["issuedLines"] = [];
  for (const line of revision!.lines) {
    const review = line.estimateReviewRoundId && text(line.estimateId) && Number.isSafeInteger(line.estimateVersion)
      ? await EstimateClientReviewRoundModel.findOne({ _id: line.estimateReviewRoundId, projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion, status: "approved" }).session(session).lean() as Row | null : null;
    const matches = (review?.estimateSnapshot?.lineItems ?? []).filter((entry: Row, index: number) => entry.included && approvedEstimateLineItemKey({ id: entry.id, estimateId: line.estimateId, estimateVersion: line.estimateVersion, index }) === line.sourceLineItemKey);
    const source = matches.length === 1 ? matches[0] : null;
    lines.push({ orderLineId: line.id, sourceLineItemKey: line.sourceLineItemKey, mainLineId: text(source?.mainLineId) ? source.mainLineId : null,
      mainLineName: text(source?.mainLineId) && text(source?.mainLineName) ? source.mainLineName : null,
      itemName: line.itemName, roomName: line.roomName, approvedTotalPaise: line.totalPaise });
  }
  return { totalPaise: revision!.totalPaise, lines };
}
