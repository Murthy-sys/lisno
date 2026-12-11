import { projectVendorPaymentOrder } from "./projection.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { ProcurementPaymentCommand } from "../../domain/procurement-payments.js";
import type { PaymentOrder } from "../../contracts/procurement-payments.js";
import { lcConflict, lcSum } from "../../domain/procurement-lifecycle.js";
import { VendorPaymentRequestModel } from "../../models/VendorPaymentRequest.js";
import type { PaymentRows } from "../procurement-payments/projection.js";
import type { PaymentSource } from "../procurement-payments/source.js";
type Row = Record<string, any>;
/** Called under the existing shared order fence, before the canonical payment is written. */
export async function validateVendorRequestSettlement(actor: PublicUser, input: Extract<ProcurementPaymentCommand, { action: "record" }>, source: PaymentSource, before: PaymentOrder, rows: PaymentRows, session: ClientSession) {
  const requests = await VendorPaymentRequestModel.find({ projectId: source.order.projectId, orderId: input.orderId, approvalStatus: { $ne: "rejected" } }).session(session).lean() as Row[];
  const reversed = new Set(rows.corrections.filter(r => r.kind === "reversal").map(r => r.transactionId));
  const paid = (id: string) => lcSum(rows.payments.filter(p => p.vendorPaymentRequestId === id && !reversed.has(p._id)).map(p => p.amountPaise));
  const linked = input.vendorPaymentRequestId ? requests.find(r => r._id === input.vendorPaymentRequestId) : null;
  if (input.vendorPaymentRequestId) {
    if (actor.role !== "finance_head") lcConflict("Only Lisno Finance may settle vendor payment requests.");
    if (!linked || linked.vendorId !== source.order.vendorId || linked.approvalStatus !== "approved" || linked.orderRevisionId !== source.order.approvedRevisionId || linked.sourceDigest !== source.routing.sourceDigest) lcConflict("Use a current Finance-approved vendor request for this order.");
    if (input.allocations.length !== 1 || input.allocations[0]!.milestoneId !== linked.milestoneId || input.amountPaise > linked.amountPaise - paid(linked._id)) lcConflict("Payment must match the request's milestone and remaining amount.");
    const current = await projectVendorPaymentOrder(actor, String(source.order.projectId), input.orderId, session);
    const opportunity = current.scopes.find(s => s.orderLineId === linked.orderLineId)?.nextPayments.find(m => m.milestoneId === linked.milestoneId);
    const blockers = opportunity?.blockers.filter(b => !["VENDOR_REQUEST_PROJECT_CLOSED", "VENDOR_PAYMENT_RECONCILIATION_REQUIRED"].includes(b.code));
    if (!opportunity || blockers?.length || opportunity.authorizedNetPaise === null) lcConflict(blockers?.[0]?.message ?? "Finance must reconcile the request's current source-specific payable before settlement.");
    const original = input.replacesTransactionId ? rows.payments.find(p => p._id === input.replacesTransactionId) : null;
    if (original && original.vendorPaymentRequestId !== linked._id) lcConflict("A replacement must preserve its original vendor request.");
  } else if (input.replacesTransactionId && rows.payments.some(p => p._id === input.replacesTransactionId && p.vendorPaymentRequestId)) {
    lcConflict("Link the original vendor request when replacing this payment.");
  }
  for (const allocation of input.allocations) {
    const reserved = lcSum(requests.filter(r => r.milestoneId === allocation.milestoneId && r._id !== linked?._id).map(r => Math.max(0, r.amountPaise - paid(r._id))));
    const remaining = before.milestones.find(m => m.id === allocation.milestoneId)?.remainingPaise;
    if (remaining == null || allocation.amountPaise > remaining - reserved) lcConflict("This balance is reserved by vendor payment requests. Finance must review and link the matching request.");
  }
}
