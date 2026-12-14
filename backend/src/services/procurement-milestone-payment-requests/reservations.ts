import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import type { ClientSession } from "mongoose";
import { ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentActivationModel, ProcurementMilestonePaymentRequestDecisionModel } from "../../models/ProcurementMilestonePaymentRequest.js";
import { VendorPaymentRequestModel } from "../../models/VendorPaymentRequest.js";
import { lcSum, lcConflict } from "../../domain/procurement-lifecycle.js";
import { readPaymentSource } from "../procurement-payments/source.js";
import { authorizationCurrent, effectivePaid } from "../procurement-payments/projection.js";
import type { PaymentRows } from "../procurement-payments/projection.js";
type Row = Record<string, any>;
export const effectiveRequestPayments = (rows: PaymentRows, field: string, id: string) => {
  const reversed = new Set(rows.corrections.filter(row => row.kind === "reversal").map(row => row.transactionId));
  return rows.payments.filter(row => row[field] === id && !reversed.has(row._id));
};
export async function activateMilestoneRequests(projectId: string, session: ClientSession, at: Date) {
  const existing = await ProcurementMilestonePaymentActivationModel.findById(projectId).session(session).lean() as Row | null;
  if (existing) return existing;
  const approved = await VendorPaymentRequestModel.find({ projectId, approvalStatus: "approved", "decision.decision": "approve" }).select({ _id: 1 }).session(session).lean();
  const value = { _id: projectId, activatedAt: at, grandfatheredVendorRequestIds: approved.map(row => String(row._id)) };
  await ProcurementMilestonePaymentActivationModel.create([value], { session });
  return value;
}
export async function isGrandfatheredVendorRequest(row: Row, session: ClientSession): Promise<boolean> {
  if (row.approvalStatus !== "approved" || row.decision?.decision !== "approve") return false;
  const activation = await ProcurementMilestonePaymentActivationModel.findById(row.projectId).session(session).lean() as Row | null;
  return !activation || activation.grandfatheredVendorRequestIds.includes(String(row._id));
}
export async function reservedMilestoneCash(projectId: string, orderId: string, milestoneId: string, rows: PaymentRows, session: ClientSession, excludeProcurementId?: string, excludeVendorId?: string) {
  const vendor = await VendorPaymentRequestModel.find({ projectId, orderId, milestoneId, approvalStatus: { $ne: "rejected" } }).session(session).lean() as Row[];
  const order = await ProjectPurchaseOrderModel.findOne({ _id: orderId, projectId }).select({ approvedRevisionId: 1 }).session(session).lean();
  const requests = await ProcurementMilestonePaymentRequestModel.find({ projectId, orderId, orderRevisionId: order?.approvedRevisionId, milestoneId, approvalStatus: { $in: ["pending", "approved"] }, ...(excludeProcurementId ? { _id: { $ne: excludeProcurementId } } : {}) }).session(session).lean() as Row[];
  const vendorAmounts = vendor.map(row => ({ id: String(row._id), amount: Math.max(0, row.amountPaise - lcSum(effectiveRequestPayments(rows, "vendorPaymentRequestId", row._id).map(p => p.amountPaise))) }));
  const amounts = vendorAmounts.map(row => row.amount);
  const source = await readPaymentSource(projectId, orderId, session);
  const currentAuthorization = authorizationCurrent(source, rows);
  for (const request of requests) {
    const revision = await ProcurementMilestonePaymentRequestRevisionModel.findById(request.currentRevisionId).session(session).lean() as Row | null;
    if (revision) {
      if (revision.amountKind && revision.amountKind !== "scheduled_gross_v1") lcConflict("Unsupported purchase request representation.");
      const paid = lcSum(effectiveRequestPayments(rows, "procurementMilestoneRequestId", request._id).map(p => p.amountPaise));
      if (revision.amountKind === "scheduled_gross_v1") {
        const allocation = currentAuthorization ? rows.authorization?.allocations.find((row: Row) => row.milestoneId === milestoneId) : undefined;
        const netRemaining = allocation ? Math.max(0, allocation.netPaise - effectivePaid(rows, milestoneId) - lcSum(amounts)) : 0;
        const decision = await ProcurementMilestonePaymentRequestDecisionModel.findOne({ requestId: request._id, revisionId: revision._id, decision: "approve" }).session(session).lean() as Row | null;
        amounts.push(Math.min(netRemaining, decision ? Math.max(0, (decision.payableCeilingPaise ?? 0) - paid) : netRemaining));
      } else amounts.push(Math.max(0, revision.amountPaise - paid));
    }
  }
  return lcSum(amounts) - lcSum(vendorAmounts.filter(row => row.id === excludeVendorId).map(row => row.amount));
}
