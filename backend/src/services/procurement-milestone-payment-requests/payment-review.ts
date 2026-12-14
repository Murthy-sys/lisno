import { purchaseRequestPreparation } from "./preparation.js";
import { legacyRequestCommercialCompatible, legacyRequestCompatible } from "./compatibility.js";
import { ProcurementMilestonePaymentRequestRevisionModel } from "../../models/ProcurementMilestonePaymentRequest.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { PaymentRequestReview, ProcurementMilestonePaymentRequest } from "../../contracts/procurement-milestone-payment-requests.js";
import { ProcurementBasketInvoiceAssessmentModel } from "../../models/ProcurementBasketInvoiceAssessment.js";
import { readPaymentSource } from "../procurement-payments/source.js";
import { authorizationCurrent, paymentRows, projectPaymentOrder } from "../procurement-payments/projection.js";
import { invoiceAssessmentDto } from "../project-purchase-order-invoice-assessment.service.js";
import { readDesignSignoff } from "../design-signoff.service.js";
type Row = Record<string, any>;
export async function paymentRequestReview(actor: PublicUser, row: Row, dto: ProcurementMilestonePaymentRequest, session: ClientSession, at: Date, completed: boolean, allowPreparation = false): Promise<PaymentRequestReview> {
  const source = await readPaymentSource(row.projectId, row.orderId, session);
  const rows = await paymentRows(row.projectId, row.orderId, session);
  const order = await projectPaymentOrder(source, rows, session, at);
  const milestone = order.milestones.find(item => item.id === row.milestoneId);
  const current = authorizationCurrent(source, rows) && Boolean(rows.authorization?.allocations.some((part: Row) => part.milestoneId === row.milestoneId));
  const authorization = current ? "reuse" : !source.assessment ? "schedule" : "invoice";
  const revision = await ProcurementMilestonePaymentRequestRevisionModel.findById(row.currentRevisionId).session(session).lean() as Row | null;
  const legacySource = dto.amountKind !== "scheduled_gross_v1" && Boolean(revision) && !await legacyRequestCompatible(row, revision!, source, session);
  const legacyCommercialValid = revision && legacyRequestCommercialCompatible(row, revision, source);
  const hardBlockers = [...source.blockers.map(({ code, message }) => ({ code, message })), ...(dto.amountKind === "scheduled_gross_v1" ? dto.submissionBlockers ?? [] : dto.blockers.filter(item => item.code === "MILESTONE_REQUEST_STALE" && !legacyCommercialValid))];
  // These are real financial inconsistencies, not missing form fields.
  for (const blocker of order.blockers) if (["PAYMENT_LIFECYCLE_SETUP", "PAYMENT_CORRECTION_PENDING", "PAYMENT_HISTORICAL_ALLOCATION", "PAYMENT_OVERPAID", "PAYMENT_RETENTION_OVERDRAWN", "MILESTONE_CLASSIFICATION_UNAVAILABLE"].includes(blocker.code)) hardBlockers.push({ code: blocker.code, message: blocker.message });
  const design = await readDesignSignoff(row.projectId, session);
  if (!design.procurementAllowed) hardBlockers.push(...design.blockers.map(({ code, message }) => ({ code, message })));
  if (source.paymentPolicy !== "request_approval") hardBlockers.push({ code: "PMC_FLOW_UNCHANGED", message: "This order uses its existing payment workflow." });
  if (!allowPreparation && !order.openingConfirmed) hardBlockers.push({ code: "PAYMENT_OPENING_UNKNOWN", message: "Historical payment balances need reconciliation in Finance." });
  if (rows.authorization && !authorizationCurrent(source, rows)) hardBlockers.push({ code: "PAYMENT_AUTHORIZATION_CHANGED", message: "The existing payment authorization needs Finance review." });
  if (!allowPreparation && !current && source.assessment && !(source.assessment.invoiceTotalPaise === source.order.approvedTotalPaise && source.assessment.tdsPaise === 0)) hardBlockers.push({ code: "PAYMENT_INVOICE_ALLOCATION_REQUIRED", message: "Finance must reconcile the recorded invoice deductions before this amount can be paid." });
  const remaining = milestone?.remainingPaise ?? null;
  const recordAmountPaise = row.approvalStatus === "approved" && dto.payableCeilingPaise != null ? remaining === null ? Math.max(0, dto.payableCeilingPaise - dto.paidPaise) : Math.min(Math.max(0, dto.payableCeilingPaise - dto.paidPaise), Math.max(0, remaining)) : null;
  if (row.approvalStatus === "pending" && current && order.openingConfirmed && remaining === 0 && (milestone?.paidPaise ?? 0) > 0 && dto.paidPaise === 0) hardBlockers.push({ code: "PAYMENT_CASH_EXHAUSTED", message: "This milestone has already been paid; no outstanding cash remains for this request." });
  if (current && order.openingConfirmed && remaining !== null && remaining > 0 && remaining - dto.reservedPaise <= 0) hardBlockers.push({ code: "PAYMENT_CASH_RESERVED", message: "The remaining cash is reserved by another request." });
  if (remaining !== null && recordAmountPaise !== null && recordAmountPaise > Math.max(0, (remaining ?? 0) - dto.reservedPaise)) hardBlockers.push({ code: "PAYMENT_CASH_INSUFFICIENT", message: "The approved outstanding amount is not fully available. Review existing reservations." });
  if (row.approvalStatus === "pending" && dto.amountKind !== "scheduled_gross_v1" && current && remaining !== null && dto.remainingPaise > remaining - dto.reservedPaise) hardBlockers.push({ code: "PAYMENT_CASH_INSUFFICIENT", message: "The requested cash exceeds the available authorized balance." });
  if (!allowPreparation && row.approvalStatus === "pending" && current && order.openingConfirmed && remaining !== null && remaining !== dto.amountPaise) hardBlockers.push({ code: "PAYMENT_REQUEST_AMOUNT_CONFLICT", message: "The requested amount differs from the recorded remaining balance. Finance must review the existing deductions or payments." });
  if (!allowPreparation && row.approvalStatus === "approved" && recordAmountPaise !== null && recordAmountPaise !== Math.max(0, dto.amountPaise - dto.paidPaise)) hardBlockers.push({ code: "PAYMENT_REQUEST_AMOUNT_CONFLICT", message: "The requested amount differs from the recorded remaining balance. Finance must review the existing deductions or payments." });
  const requiresSetup = legacySource || !order.openingConfirmed || authorization !== "reuse" || !milestone?.dueDate;
  if (completed && (row.approvalStatus !== "approved" || requiresSetup)) hardBlockers.push({ code: "PROJECT_COMPLETED", message: "Signed-off projects cannot receive new payment setup or approval." });
  if (completed && recordAmountPaise && !(milestone?.retention?.acknowledgedAt && milestone.retention.remainingPaise >= recordAmountPaise)) hardBlockers.push({ code: "PAYMENT_RETENTION_REQUIRED", message: "Only an acknowledged retained payment can be recorded after signoff." });
  const allowed = ["super_admin", "finance_head"].includes(actor.role) && hardBlockers.length === 0;
  const assessmentPointer = source.assessment ? await ProcurementBasketInvoiceAssessmentModel.findOne({ projectId: row.projectId, orderId: row.orderId }).session(session).lean() : null;
  const fullInvoice = source.assessment && source.assessment.invoiceTotalPaise === source.order.approvedTotalPaise && source.assessment.tdsPaise === 0;
  const currentPreparation = legacySource ? await purchaseRequestPreparation(source, actor, session, at) : null;
  return { policy: "request_approval", currentSnapshot: currentPreparation?.snapshot ?? null, currentPreparationDigest: currentPreparation?.preparationDigest ?? null, expectedPaymentVersion: rows.account?.version ?? 0, sourceDigest: source.digest, requestedAmountPaise: dto.amountPaise, recordAmountPaise,
    hardBlockers: [...new Map(hardBlockers.map(blocker => [blocker.code, blocker])).values()],
    requirements: { legacySource, opening: !order.openingConfirmed, authorization, invoiceAssessment: authorization === "invoice" && !source.assessment, invoiceAllocations: authorization === "invoice" && !fullInvoice },
    openingMilestones: order.milestones.map(item => ({ milestoneId: item.id, name: item.name, maximumPaise: item.authorizedNetPaise ?? item.contractGrossPaise, knownPaidPaise: item.paidPaise })),
    assessment: source.assessment && assessmentPointer ? invoiceAssessmentDto(source.assessment, assessmentPointer.version) : null,
    authorizationAllocations: source.milestones.map(item => { const part = current ? rows.authorization?.allocations.find((entry: Row) => entry.milestoneId === item.id) : null; return { milestoneId: item.id, name: item.name, grossPaise: part?.grossPaise ?? (fullInvoice ? item.amountPaise : null), withholdingPaise: part?.withholdingPaise ?? (fullInvoice ? 0 : null) }; }),
    actions: { approve: allowed && row.approvalStatus === "pending" && !completed,
      approveAndRecord: allowed && row.approvalStatus === "pending" && !completed && dto.paidPaise === 0 && (!current || !order.openingConfirmed || remaining === dto.amountPaise && dto.reservedPaise === 0),
      record: allowed && row.approvalStatus === "approved" && (recordAmountPaise === null ? !completed : recordAmountPaise > 0) }
  };
}
