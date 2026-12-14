import { legacyRequestCompatible } from "./compatibility.js";
import { purchaseRequestPreparation } from "./preparation.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { ProcurementPaymentCommand } from "../../domain/procurement-payments.js";
import type { PaymentOrder } from "../../contracts/procurement-payments.js";
import type { PaymentSource } from "../procurement-payments/source.js";
import type { PaymentRows } from "../procurement-payments/projection.js";
import { lcConflict, lcSum } from "../../domain/procurement-lifecycle.js";
import { ProcurementMilestonePaymentRequestModel as Request, ProcurementMilestonePaymentRequestRevisionModel as Revision, ProcurementMilestonePaymentRequestDecisionModel as Decision } from "../../models/ProcurementMilestonePaymentRequest.js";
import { VendorPaymentRequestModel } from "../../models/VendorPaymentRequest.js";
import { milestoneRequestEligibility } from "./eligibility.js";
import { activateMilestoneRequests, effectiveRequestPayments, isGrandfatheredVendorRequest, reservedMilestoneCash } from "./reservations.js";
type Row = Record<string, any>;
export async function validateProcurementMilestoneSettlement(actor: PublicUser, input: Extract<ProcurementPaymentCommand, { action: "record" }>, source: PaymentSource, before: PaymentOrder, rows: PaymentRows, session: ClientSession, at: Date) {
  if (Boolean(input.procurementMilestoneRequestId) !== Boolean(input.procurementMilestoneRequestRevisionId)) lcConflict("Supply the exact Procurement request and revision together.");
  const projectId = String(source.order.projectId), eligibility = await milestoneRequestEligibility(projectId, input.orderId, session);
  if (!eligibility.eligible) {
    if (input.procurementMilestoneRequestId || input.procurementMilestoneRequestRevisionId) lcConflict("This order cannot use Procurement milestone requests.");
    if (eligibility.blockers[0]?.code !== "PMC_FLOW_UNCHANGED") lcConflict(eligibility.blockers[0]?.message ?? "Payment classification is unavailable.");
    return;
  }
  await activateMilestoneRequests(projectId, session, at);
  if (!["finance_head", "super_admin"].includes(actor.role)) lcConflict("Finance or Super Admin records approved milestone payments.");
  const replaced = input.replacesTransactionId ? rows.payments.find(p => p._id === input.replacesTransactionId) : undefined;
  if (replaced && (replaced.procurementMilestoneRequestId ?? null) !== (input.procurementMilestoneRequestId ?? null)) lcConflict("A replacement must retain its original Procurement request.");
  let exempt = false;
  if (input.vendorPaymentRequestId) {
    if (input.procurementMilestoneRequestId) lcConflict("A payment cannot settle two request origins.");
    const vendor = await VendorPaymentRequestModel.findOne({ _id: input.vendorPaymentRequestId, projectId, orderId: input.orderId }).session(session).lean() as Row | null;
    exempt = Boolean(vendor && await isGrandfatheredVendorRequest(vendor, session));
  } else if (replaced && !replaced.procurementMilestoneRequestId && !replaced.vendorPaymentRequestId) {
    exempt = rows.corrections.some(c => c.transactionId === replaced._id && c.kind === "reversal") && input.amountPaise <= replaced.amountPaise && input.allocations.every(a => a.amountPaise <= lcSum(replaced.allocations.filter((p: Row) => p.milestoneId === a.milestoneId).map((p: Row) => p.amountPaise)));
  }
  if (!exempt) {
    if (!input.procurementMilestoneRequestId || !input.procurementMilestoneRequestRevisionId) lcConflict("Procurement must raise a milestone request and Finance or Super Admin must approve it before payment.");
    const request = await Request.findOne({ _id: input.procurementMilestoneRequestId, projectId, orderId: input.orderId, vendorId: source.order.vendorId, orderRevisionId: source.order.approvedRevisionId, approvalStatus: "approved", currentRevisionId: input.procurementMilestoneRequestRevisionId }).session(session).lean() as Row | null;
    const revision = request ? await Revision.findOne({ _id: request.currentRevisionId, requestId: request._id }).session(session).lean() as Row | null : null;
    if (!request || !revision || (revision.amountKind !== "scheduled_gross_v1" && !await legacyRequestCompatible(request, revision, source, session))) lcConflict("Use the current approved Procurement request for this issued milestone.");
    const paid = lcSum(effectiveRequestPayments(rows, "procurementMilestoneRequestId", request._id).map(p => p.amountPaise));
    if (revision.amountKind && revision.amountKind !== "scheduled_gross_v1") lcConflict("Unsupported purchase request representation.");
    let ceiling = revision.amountPaise;
    if (revision.amountKind === "scheduled_gross_v1") {
      const preparation = await purchaseRequestPreparation(source, actor, session, at, true);
      if (preparation.submissionBlockers.length || preparation.preparationDigest !== revision.preparationDigest) lcConflict("Vendor/bank or issued details changed. A reviewed request revision is required before payment.");
      const decision = await Decision.findOne({ requestId: request._id, revisionId: revision._id, decision: "approve" }).session(session).lean() as Row | null;
      if (!Number.isSafeInteger(decision?.payableCeilingPaise)) lcConflict("The approved payable cash ceiling is unavailable.");
      ceiling = decision!.payableCeilingPaise;
    }
    if (input.allocations.length !== 1 || input.allocations[0]!.milestoneId !== request.milestoneId || input.amountPaise > ceiling - paid) lcConflict("Payment must remain within the approved request's milestone and outstanding ceiling.");
  }
  for (const allocation of input.allocations) {
    const reserved = await reservedMilestoneCash(projectId, input.orderId, allocation.milestoneId, rows, session, input.procurementMilestoneRequestId, input.vendorPaymentRequestId);
    const remaining = before.milestones.find(m => m.id === allocation.milestoneId)?.remainingPaise;
    if (remaining == null || allocation.amountPaise > remaining - reserved) lcConflict("This cash balance is reserved by another payment request.");
  }
}
