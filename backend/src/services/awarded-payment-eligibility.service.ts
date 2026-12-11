import type { ClientSession } from "mongoose";
import { calculateAwardedPaymentEligibility, unavailableAwardedPayments, type AwardedPaymentOrder, type AwardedPaymentSource } from "../domain/awarded-payment-eligibility.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";

/** The approved revision stays effective while a replacement is drafted. */
export async function readAwardedPaymentEligibility(projectId: string, input: {
  source: AwardedPaymentSource | null; totalPaise: number | null; paidPaise: number; pendingPaise: number;
}, session?: ClientSession) {
  const orders = await ProjectPurchaseOrderModel.find({ projectId, approvedRevisionId: { $ne: null },
    cancelledAt: null, status: { $ne: "cancelled" } }).select("_id orderNumber approvedRevisionId").session(session ?? null).lean();
  const revisions = await ProjectPurchaseOrderRevisionModel.find({ projectId, _id: { $in: orders.map(order => order.approvedRevisionId) } })
    .session(session ?? null).lean();
  const effective: AwardedPaymentOrder[] = [];
  for (const order of orders) {
    const revision = revisions.find(item => String(item._id) === order.approvedRevisionId && item.orderId === String(order._id));
    if (!revision || !Array.isArray(revision.lines) || !revision.lines.length) return unavailableAwardedPayments();
    effective.push({ id: String(order._id), orderNumber: String(order.orderNumber), revisionId: String(revision._id), lines: revision.lines });
  }
  return calculateAwardedPaymentEligibility({ ...input, orders: effective });
}
