import { legacyRequestCommercialCompatible, legacyRequestCompatible } from "./compatibility.js";
import { ProcurementRequestFinancialReviewModel } from "../../models/ProcurementRequestFinancialReview.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { LifecycleDependencies } from "../procurement-lifecycle/transaction.js";
import type { LifecycleRow } from "../procurement-lifecycle/access.js";
import type { z } from "zod";
import type { financialReviewSchema } from "../../domain/procurement-milestone-payment-requests.js";
import type { ProcurementPaymentCommand } from "../../domain/procurement-payments.js";
import { lcConflict, lcDigest, lcNewId } from "../../domain/procurement-lifecycle.js";
import { paymentRows, projectPaymentOrder, authorizationCurrent } from "../procurement-payments/projection.js";
import { readPaymentSource } from "../procurement-payments/source.js";
import { applyPaymentCommand } from "../procurement-payments/transactions.js";
import { createProjectPurchaseOrderInvoiceAssessmentService } from "../project-purchase-order-invoice-assessment.service.js";
import { purchaseRequestPreparation } from "./preparation.js";
type Row = Record<string, any>;
type Review = z.infer<typeof financialReviewSchema>;
/** All financial preparation shares the outer request command transaction. */
export async function prepareRequestPayment(deps: LifecycleDependencies, actor: PublicUser, projectId: string, row: Row, revision: Row,
  input: { expectedPaymentVersion?: number; sourceDigest: string; requestRevisionId?: string; idempotencyKey: string; reason: string; financialReview?: Review; automaticSchedule?: boolean; reviewedPreparationDigest?: string },
  session: ClientSession, project: LifecycleRow, at: Date) {
  let source = await readPaymentSource(projectId, row.orderId, session, true);
  let rows = await paymentRows(projectId, row.orderId, session);
  if (source.paymentPolicy !== "request_approval" || !source.available || row.orderRevisionId !== source.order.approvedRevisionId) lcConflict("Review the current issued non-PMC request.");
  if (input.sourceDigest !== source.digest || input.requestRevisionId && input.requestRevisionId !== row.currentRevisionId || input.expectedPaymentVersion !== undefined && input.expectedPaymentVersion !== (rows.account?.version ?? 0)) lcConflict("Payment details changed. Refresh before continuing.");
  const preparation = await purchaseRequestPreparation(source, actor, session, at, true);
  if (preparation.submissionBlockers.length || revision.amountKind === "scheduled_gross_v1" && preparation.preparationDigest !== revision.preparationDigest) lcConflict(preparation.submissionBlockers[0]?.message ?? "Vendor/bank details changed. Procurement must review the request.");
  let order = await projectPaymentOrder(source, rows, session, at);
  const initialReady = order.openingConfirmed && authorizationCurrent(source, rows) && order.milestones.find(item => item.id === row.milestoneId)?.readiness === "ready";
  const review = input.reviewedPreparationDigest ? { ...input.financialReview, legacySourceConfirmed: true as const, legacyPreparationDigest: input.reviewedPreparationDigest } : input.financialReview;
  const needsLegacyReview = revision.amountKind !== "scheduled_gross_v1" && !await legacyRequestCompatible(row, revision, source, session);
  if (needsLegacyReview && (!legacyRequestCommercialCompatible(row, revision, source) || !review?.legacySourceConfirmed || review.legacyPreparationDigest !== preparation.preparationDigest)) lcConflict("Explicitly review this historical request against its current issued payment source.");
  if (project.status === "completed" && (review || !initialReady)) lcConflict("No new financial setup can be performed after project signoff.");
  if (input.expectedPaymentVersion === undefined && (review || !initialReady)) lcConflict("Refresh the payment review before supplying financial preparation.");
  const refresh = async () => { source = await readPaymentSource(projectId, row.orderId, session); rows = await paymentRows(projectId, row.orderId, session); order = await projectPaymentOrder(source, rows, session, at); };
  const command = async (value: Record<string, unknown>) => {
    await applyPaymentCommand(actor, projectId, { ...value, orderId: row.orderId, expectedVersion: rows.account?.version ?? 0, sourceDigest: source.digest, idempotencyKey: input.idempotencyKey } as ProcurementPaymentCommand, session, project, at, input.automaticSchedule ? { requestScheduleAuthorization: true } : undefined);
    await refresh();
  };
  if (!order.openingConfirmed) {
    if (!review?.opening) lcConflict("Confirm historical opening payments in this form before approval.");
    const ids = new Set(review.opening.balances.map(item => item.milestoneId));
    if (ids.size !== source.milestones.length || ids.size !== review.opening.balances.length || source.milestones.some(item => !ids.has(item.id))) lcConflict("Confirm the opening amount for every issued milestone, including explicit zero balances.");
    await command({ action: "reconcile", reconciliationId: review.opening.reconciliationId, openingBalances: review.opening.balances, evidenceIds: review.opening.evidenceIds, reason: input.reason });
  } else if (review?.opening) lcConflict("Opening history is already confirmed. Refresh this form.");
  if (review?.invoiceAssessment) {
    if (source.assessment) lcConflict("An invoice assessment already exists. Review the current assessment before continuing.");
    await createProjectPurchaseOrderInvoiceAssessmentService(deps).saveInSession(actor, row.orderId,
      { ...review.invoiceAssessment, idempotencyKey: `request_${lcDigest([input.idempotencyKey, row._id]).slice(0, 64)}` }, session, { projectId, requestId: row._id });
    await refresh();
  }
  const currentAllocation = authorizationCurrent(source, rows) && rows.authorization?.allocations.some((item: Row) => item.milestoneId === row.milestoneId);
  if (!currentAllocation) {
    if (source.assessment) {
      if (review?.advanceWithholdingPaise !== undefined) lcConflict("The assessed invoice determines withholding for this request.");
      let allocations = review?.invoiceAllocations;
      // A full invoice with zero withholding has only one valid issued allocation.
      if (!allocations && source.assessment.invoiceTotalPaise === source.order.approvedTotalPaise && source.assessment.tdsPaise === 0) allocations = source.milestones.map(item => ({ milestoneId: item.id, grossPaise: item.amountPaise, withholdingPaise: 0 }));
      if (!allocations) lcConflict("Review the invoice amounts and withholding allocation for every milestone.");
      await command({ action: "authorize", basis: "invoice", assessmentRevisionId: source.assessment._id, allocations: allocations.map(item => ({ ...item, netPaise: item.grossPaise - item.withholdingPaise })), reason: input.reason });
    } else if (input.automaticSchedule && review?.advanceWithholdingPaise === undefined) {
      if (rows.authorization && !authorizationCurrent(source, rows)) lcConflict("Existing payment authorization needs review before this phase can be paid.");
      const allocations = source.milestones.map(item => {
        const prior = rows.authorization?.allocations.find((part: Row) => part.milestoneId === item.id);
        return prior ? { milestoneId: item.id, grossPaise: prior.grossPaise, withholdingPaise: prior.withholdingPaise, netPaise: prior.netPaise } : { milestoneId: item.id, grossPaise: item.amountPaise, withholdingPaise: 0, netPaise: item.amountPaise };
      });
      await command({ action: "authorize", basis: "schedule", assessmentRevisionId: null, allocations, reason: `${input.reason}; full scheduled amount where no deduction is recorded` });
    } else {
      if (row.milestoneId !== "advance") lcConflict("Provide the invoice assessment in this payment review.");
      const grossPaise = source.milestones.find(item => item.id === "advance")!.amountPaise;
      const withholdingPaise = review?.advanceWithholdingPaise;
      if (withholdingPaise === undefined || withholdingPaise > grossPaise) lcConflict("Confirm the advance withholding amount, including explicit zero when none applies.");
      await command({ action: "authorize", basis: "advance", assessmentRevisionId: null, allocations: [{ milestoneId: "advance", grossPaise, withholdingPaise, netPaise: grossPaise - withholdingPaise }], reason: input.reason });
    }
  } else if (review?.advanceWithholdingPaise !== undefined || review?.invoiceAllocations) lcConflict("The current financial authorization is already available. Refresh before continuing.");
  if (!order.milestones.find(item => item.id === row.milestoneId)?.dueDate) await command({ action: "confirm_dates", dates: [{ milestoneId: row.milestoneId, dueDate: revision.dueDate }], reason: input.reason });
  if (needsLegacyReview) {
    const allocation = rows.authorization?.allocations.find((item: Row) => item.milestoneId === row.milestoneId);
    if (!allocation || revision.amountPaise > allocation.netPaise) lcConflict("The historical requested ceiling exceeds the current reviewed net authorization.");
    await ProcurementRequestFinancialReviewModel.create([{ _id: lcNewId("request-financial-review"), projectId, requestId: row._id, revisionId: revision._id,
      orderId: row.orderId, orderRevisionId: row.orderRevisionId, vendorId: row.vendorId, milestoneId: row.milestoneId,
      authorizationId: rows.authorization!._id, sourceDigest: source.digest, preparationDigest: preparation.preparationDigest,
      actorId: actor.id, at, reason: input.reason, ceilingPaise: revision.amountPaise }], { session });
  }
  return { source, rows, order };
}
