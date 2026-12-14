import { milestoneRequestEligibility } from "../procurement-milestone-payment-requests/eligibility.js";
import { isGrandfatheredVendorRequest, reservedMilestoneCash } from "../procurement-milestone-payment-requests/reservations.js";
import { readIssuedAward } from "./issued-award.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { VendorPaymentOrder, VendorPaymentRequest, VendorPaymentBlocker } from "../../contracts/vendor-payment-requests.js";
import { resolvePmcOrderRouting, pmcLegacyPaymentBlockers } from "../pmc-client-payments/source.js";
import { paymentRows, projectPaymentOrder, effectivePaid } from "../procurement-payments/projection.js";
import { readPaymentSource } from "../procurement-payments/source.js";
import { readPmcPaymentRequest } from "../pmc-client-payments.service.js";
import { PmcPaymentRequestModel } from "../../models/PmcPaymentRequest.js";
import { PmcPaymentReceiptModel } from "../../models/PmcPaymentReceipt.js";
import { VendorPaymentRequestModel } from "../../models/VendorPaymentRequest.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { EstimateClientReviewRoundModel } from "../../models/EstimateClientReviewRound.js";
import { ProjectModel } from "../../models/Project.js";
import { approvedEstimateLineItemKey } from "../../domain/estimate-line-item.js";
import { lcSum } from "../../domain/procurement-lifecycle.js";
import { readDesignSignoff } from "../design-signoff.service.js";
export type Row = Record<string, any>;
export const blocker = (code: string, message: string): VendorPaymentBlocker => ({ code, message });
export const iso = (value: unknown) => new Date(value as string).toISOString();
export async function requestPaid(row: Row, session: ClientSession) {
  const rows = await paymentRows(row.projectId, row.orderId, session);
  const reversed = new Set(rows.corrections.filter(r => r.kind === "reversal").map(r => r.transactionId));
  return lcSum(rows.payments.filter(r => r.vendorPaymentRequestId === row._id && !reversed.has(r._id)).map(r => r.amountPaise));
}
export async function financeRequestDto(actor: PublicUser, row: Row, session: ClientSession): Promise<VendorPaymentRequest> {
  const source = await resolvePmcOrderRouting(row.projectId, row.orderId, session);
  const project = await ProjectModel.findById(row.projectId).session(session).lean() as Row | null;
  const paid = await requestPaid(row, session);
  const blockers = [...source.blockers];
  if (source.sourceDigest !== row.sourceDigest || source.orderRevisionId !== row.orderRevisionId) blockers.push(blocker("VENDOR_REQUEST_SOURCE_CHANGED", "The issued scope changed. Review this request before continuing."));
  const closed = project?.status === "completed";
  if (closed) blockers.push(blocker("VENDOR_REQUEST_PROJECT_CLOSED", "This project is signed off. New requests and decisions are closed; approved retained payments remain subject to Finance controls."));
  const signoff = await readDesignSignoff(row.projectId, session, actor);
  if (!signoff.procurementAllowed) blockers.push(blocker("VENDOR_REQUEST_DESIGN_SIGNOFF", "Complete the required design signoff before payment actions."));
  const decision = row.approvalStatus ?? "pending";
  const financial = await projectPaymentOrder(await readPaymentSource(row.projectId, row.orderId, session), await paymentRows(row.projectId, row.orderId, session), session);
  const milestone = financial.milestones.find(m => m.id === row.milestoneId);
  const currentOrder = await projectVendorPaymentOrder(actor, row.projectId, row.orderId, session);
  const opportunity = currentOrder.scopes.find(s => s.orderLineId === row.orderLineId)?.nextPayments.find(m => m.milestoneId === row.milestoneId);
  const approvalBlockers = opportunity?.blockers ?? [blocker("VENDOR_REQUEST_SCOPE_UNAVAILABLE", "The requested source scope is unavailable.")];
  for (const item of approvalBlockers) if (!blockers.some(b => b.code === item.code)) blockers.push(item);
  const eligibility = await milestoneRequestEligibility(row.projectId, row.orderId, session);
  const existingFlow = !eligibility.eligible && eligibility.blockers[0]?.code === "PMC_FLOW_UNCHANGED";
  if (!existingFlow && !(eligibility.eligible && await isGrandfatheredVendorRequest(row, session))) blockers.push(blocker("PROCUREMENT_MILESTONE_REQUEST_REQUIRED", "Procurement raises new non-PMC milestone requests for Super Admin approval."));
  const canReject = actor.role === "finance_head" && !closed && decision === "pending";
  const canApprove = existingFlow && canReject && !blockers.length && opportunity?.availableToRequestPaise != null;
  // A request does not lock in an old authorization. Retention and source-specific
  // net attribution are re-evaluated before every linked settlement.
  const settlementBlockers = blockers.filter(b => !["VENDOR_REQUEST_PROJECT_CLOSED", "VENDOR_PAYMENT_RECONCILIATION_REQUIRED"].includes(b.code));
  const requestRemaining = Math.max(0, row.amountPaise - paid);
  const retained = milestone?.retention?.acknowledgedAt ? milestone.retention.remainingPaise : 0;
  const reservations = await VendorPaymentRequestModel.find({ projectId: row.projectId, orderId: row.orderId, milestoneId: row.milestoneId, approvalStatus: { $ne: "rejected" }, _id: { $ne: row._id } }).session(session).lean() as Row[];
  let otherReserved = 0;
  for (const reservation of reservations) otherReserved += Math.max(0, reservation.amountPaise - await requestPaid(reservation, session));
  if (eligibility.eligible) otherReserved = await reservedMilestoneCash(row.projectId, row.orderId, row.milestoneId, await paymentRows(row.projectId, row.orderId, session), session, undefined, row._id);
  const availableToRecordPaise = actor.role === "finance_head" && decision === "approved" && !settlementBlockers.length && milestone?.readiness === "ready"
    ? Math.max(0, Math.min(requestRemaining, (milestone.remainingPaise ?? 0) - otherReserved, closed ? retained : requestRemaining)) : 0;
  return { id: String(row._id), version: row.version, projectId: row.projectId, projectName: String(project?.name ?? "Project"),
    orderId: row.orderId, orderNumber: row.orderNumber, orderRevisionId: row.orderRevisionId, vendorId: row.vendorId, vendorName: row.vendorName,
    orderLineId: row.orderLineId, mainLineName: row.mainLineName, milestoneId: row.milestoneId, milestoneName: row.milestoneName,
    sourceDigest: row.sourceDigest, recipient: "finance", amountPaise: row.amountPaise, paidPaise: paid, pendingReceiptPaise: 0,
    remainingPaise: row.amountPaise - paid, approvalStatus: decision,
    status: decision === "rejected" ? "rejected" : paid >= row.amountPaise ? "paid" : paid > 0 ? "partially_paid" : decision,
    dueDate: row.dueDate, createdAt: iso(row.createdAt), canDecide: canApprove || canReject, canApprove, canReject,
    canRecord: availableToRecordPaise > 0, availableToRecordPaise,
    blockers };
}
export async function pmcVendorRequestDto(actor: PublicUser, row: Row, session: ClientSession): Promise<VendorPaymentRequest> {
  const dto = await readPmcPaymentRequest(actor, row, session);
  return { id: dto.id, version: dto.version, projectId: dto.projectId, projectName: dto.projectName, orderId: dto.orderId,
    orderNumber: dto.orderNumber, orderRevisionId: dto.orderRevisionId, vendorId: dto.vendorId, vendorName: dto.vendorName,
    orderLineId: row.vendorOrderLineId, mainLineName: row.vendorMainLineName ?? dto.itemNames.join(", "), milestoneId: dto.milestoneId,
    milestoneName: dto.milestoneName, sourceDigest: dto.sourceDigest, recipient: "client", amountPaise: dto.amountPaise,
    paidPaise: dto.paidPaise, pendingReceiptPaise: dto.pendingPaise, remainingPaise: dto.remainingPaise,
    approvalStatus: dto.approvalStatus, status: dto.approvalStatus === "rejected" ? "rejected" : dto.paidPaise === dto.amountPaise ? "paid" : dto.paidPaise > 0 ? "partially_paid" : dto.approvalStatus,
    dueDate: dto.dueDate, createdAt: iso(row.createdAt), canDecide: false, canApprove: false, canReject: false, canRecord: false, availableToRecordPaise: 0, blockers: dto.blockers };
}

export async function projectVendorPaymentOrder(actor: PublicUser, projectId: string, orderId: string, session: ClientSession): Promise<VendorPaymentOrder> {
  const requestEligibility = await milestoneRequestEligibility(projectId, orderId, session);
  const source = await resolvePmcOrderRouting(projectId, orderId, session);
  const project = await ProjectModel.findById(projectId).session(session).lean() as Row | null;
  const scope = { projectId, orderId };
  const pmcRequests = await PmcPaymentRequestModel.find(scope).session(session).lean() as Row[];
  const receipts = await PmcPaymentReceiptModel.find(scope).session(session).lean() as Row[];
  const financeRequests = await VendorPaymentRequestModel.find(scope).session(session).lean() as Row[];
  const rows = await paymentRows(projectId, orderId, session);
  const hasFinanceHistory = Boolean(rows.account || rows.payments.length || rows.authorization || rows.corrections.length || rows.retentions.length);
  const finance = source.financeTotalPaise > 0 || hasFinanceHistory ? await projectPaymentOrder(await readPaymentSource(projectId, orderId, session), rows, session) : null;
  const revision = await ProjectPurchaseOrderRevisionModel.findById(source.orderRevisionId).session(session).lean() as Row | null;
  const reversed = new Set(rows.corrections.filter(r => r.kind === "reversal").map(r => r.transactionId));
  const paidPayments = rows.payments.filter(r => !reversed.has(r._id));
  const pmcPaid = lcSum(receipts.filter(r => r.acknowledgedAt).map(r => r.amountPaise));
  const pending = lcSum(receipts.filter(r => !r.acknowledgedAt).map(r => r.amountPaise));
  const totalPaid = finance?.paidPaise === null || !source.available && !hasFinanceHistory ? null : lcSum([finance?.paidPaise ?? 0, pmcPaid]);
  const blockers = [...source.blockers];
  const signoff = await readDesignSignoff(projectId, session, actor);
  if (!signoff.procurementAllowed) blockers.push(blocker("VENDOR_REQUEST_DESIGN_SIGNOFF", "Complete the required design signoff before requesting payment."));
  if (project?.status === "completed") blockers.push(blocker("VENDOR_REQUEST_PROJECT_CLOSED", "This project is signed off. Requests are read-only."));
  const pmcBlockers = await pmcLegacyPaymentBlockers(source, session);
  if (financeRequests.some(r => r.orderRevisionId !== source.orderRevisionId || r.sourceDigest !== source.sourceDigest) || rows.payments.some(r => r.orderRevisionId !== source.orderRevisionId)) blockers.push(blocker("VENDOR_PAYMENT_PRIOR_SOURCE", "Previous issued payment history needs reconciliation before new requests."));
  const scopes: VendorPaymentOrder["scopes"] = [];
  for (const line of source.lines) {
    const issued = revision?.lines?.find((r: Row) => r.id === line.orderLineId);
    const review = issued ? await EstimateClientReviewRoundModel.findOne({ _id: issued.estimateReviewRoundId, projectId, estimateId: issued.estimateId, estimateVersion: issued.estimateVersion, status: "approved" }).session(session).lean() as Row | null : null;
    const approved = review?.estimateSnapshot?.lineItems?.find((r: Row, index: number) => approvedEstimateLineItemKey({ id: r.id, estimateId: issued.estimateId, estimateVersion: issued.estimateVersion, index }) === line.sourceLineItemKey);
    const siblings = source.lines.filter(l => l.route === line.route);
    const ownPmc = line.route === "client_to_vendor" ? pmcRequests.filter(r => r.vendorOrderLineId === line.orderLineId || !r.vendorOrderLineId && siblings.length === 1) : [];
    const ownFinance = line.route === "lisno_finance" ? financeRequests.filter(r => r.orderLineId === line.orderLineId) : [];
    const ownPmcIds = new Set(ownPmc.map(r => r._id));
    const ownFinanceIds = new Set(ownFinance.map(r => r._id));
    const unallocatedPmc = siblings.length > 1 && pmcRequests.some(r => !r.vendorOrderLineId && r.approvalStatus !== "rejected");
    const unallocatedFinance = siblings.length > 1 && (paidPayments.some(r => !r.vendorPaymentRequestId) || (rows.account?.openingBalances ?? []).some((r: Row) => r.amountPaise > 0));
    const attribution = line.route === "client_to_vendor" ? !unallocatedPmc : Boolean(finance?.openingConfirmed) && !unallocatedFinance;
    const ownReceipts = receipts.filter(r => ownPmcIds.has(r.requestId));
    const ownPayments = paidPayments.filter(r => ownFinanceIds.has(r.vendorPaymentRequestId) || !r.vendorPaymentRequestId && siblings.length === 1);
    const paid = !attribution ? null : line.route === "client_to_vendor" ? lcSum(ownReceipts.filter(r => r.acknowledgedAt).map(r => r.amountPaise)) : lcSum([lcSum(ownPayments.map(r => r.amountPaise)), ...(siblings.length === 1 ? (rows.account?.openingBalances ?? []).map((r: Row) => r.amountPaise) : [])]);
    const pendingLine = attribution ? lcSum(ownReceipts.filter(r => !r.acknowledgedAt).map(r => r.amountPaise)) : null;
    const outstanding = attribution ? line.route === "client_to_vendor" ? lcSum(ownPmc.filter(r => r.approvalStatus !== "rejected").map(r => r.amountPaise)) - (paid ?? 0) : lcSum(ownFinance.filter(r => r.approvalStatus !== "rejected").map(r => r.amountPaise)) - lcSum(ownPayments.filter(r => r.vendorPaymentRequestId).map(r => r.amountPaise)) : null;
    const nextPayments = source.milestones.map(m => {
      const issuedBudget = m.allocations.find(a => a.orderLineId === line.orderLineId)?.amountPaise ?? 0;
      const nextBlockers = [...blockers, ...(line.route === "client_to_vendor" ? pmcBlockers : [])];
      if (!approved?.mainLineId) nextBlockers.push(blocker("VENDOR_PAYMENT_MAIN_LINE_REQUIRED", "The approved Main Line identity is unavailable. Review the issued source."));
      if (!attribution) nextBlockers.push(blocker("VENDOR_PAYMENT_ATTRIBUTION_REQUIRED", "Historical payments need source allocation review before requesting this Main Line."));
      let available: number | null = null, authorized: number | null = null, due: string | null = null;
      if (line.route === "client_to_vendor") {
        const reserved = lcSum(ownPmc.filter(r => r.milestoneId === m.id && r.approvalStatus !== "rejected").map(r => r.amountPaise));
        const allReserved = lcSum(pmcRequests.filter(r => r.milestoneId === m.id && r.approvalStatus !== "rejected").map(r => r.amountPaise));
        available = attribution ? Math.min(issuedBudget - reserved, m.pmcAmountPaise - allReserved) : null;
        if (!project?.clientId) nextBlockers.push(blocker("VENDOR_PAYMENT_CLIENT_REQUIRED", "Assign the project Client before requesting payment."));
      } else {
        const fm = finance?.milestones.find(r => r.id === m.id);
        due = fm?.dueDate ?? null;
        const precise = fm?.authorizedNetPaise != null && (siblings.length === 1 || fm.authorizedGrossPaise === m.financeAmountPaise && fm.authorizedNetPaise === m.financeAmountPaise);
        authorized = precise ? siblings.length === 1 ? fm!.authorizedNetPaise : issuedBudget : null;
        if (!precise) nextBlockers.push(blocker("VENDOR_PAYMENT_NET_ALLOCATION_REQUIRED", "Finance must confirm an attributable net payable before requesting this Main Line."));
        if (fm?.readiness !== "ready") nextBlockers.push(...(fm?.blockers ?? []), blocker("VENDOR_PAYMENT_NOT_READY", "This milestone needs current Finance authorization, certification and a confirmed date."));
        if (finance?.blockers.some(b => ["PAYMENT_CORRECTION_PENDING", "PAYMENT_HISTORICAL_ALLOCATION"].includes(b.code))) nextBlockers.push(...finance.blockers);
        const paidForMilestone = siblings.length === 1 ? effectivePaid(rows, m.id) : lcSum(ownPayments.flatMap(r => r.allocations.filter((a: Row) => a.milestoneId === m.id).map((a: Row) => a.amountPaise)));
        const reserved = lcSum(ownFinance.filter(r => r.milestoneId === m.id && r.approvalStatus !== "rejected").map(r => r.amountPaise)) - lcSum(ownPayments.filter(r => r.vendorPaymentRequestId).flatMap(r => r.allocations.filter((a: Row) => a.milestoneId === m.id).map((a: Row) => a.amountPaise)));
        const allPaidLinked = lcSum(paidPayments.filter(r => r.vendorPaymentRequestId).flatMap(r => r.allocations.filter((a: Row) => a.milestoneId === m.id).map((a: Row) => a.amountPaise)));
        const allReserved = lcSum(financeRequests.filter(r => r.milestoneId === m.id && r.approvalStatus !== "rejected").map(r => r.amountPaise)) - allPaidLinked;
        if (attribution && authorized !== null && fm?.remainingPaise != null) available = Math.min(authorized - paidForMilestone - reserved, fm.remainingPaise - allReserved);
      }
      if (available !== null && available < 0) nextBlockers.push(blocker("VENDOR_PAYMENT_RECONCILIATION_REQUIRED", "Existing payments or requests exceed the current payable. Review the history."));
      return { milestoneId: m.id, milestoneName: m.name, issuedBudgetPaise: issuedBudget, authorizedNetPaise: authorized,
        availableToRequestPaise: available === null ? null : Math.max(0, available), dueDate: due,
        canRequest: !requestEligibility.eligible && requestEligibility.blockers[0]?.code === "PMC_FLOW_UNCHANGED" && source.available && !nextBlockers.length && (available ?? 0) > 0, blockers: actor.role === "vendor" && requestEligibility.eligible ? [...nextBlockers, blocker("PROCUREMENT_MILESTONE_REQUEST_REQUIRED", "Procurement raises new non-PMC milestone payment requests.")] : nextBlockers };
    }).filter(m => m.issuedBudgetPaise > 0);
    scopes.push({ orderLineId: line.orderLineId, sourceLineItemKey: line.sourceLineItemKey, mainLineId: approved?.mainLineId ?? null,
      mainLineName: approved?.mainLineName ?? line.itemName, route: line.route, approvedTotalPaise: line.totalPaise, paidPaise: paid,
      balancePaise: paid === null ? null : line.totalPaise - paid, pendingReceiptPaise: pendingLine, requestedOutstandingPaise: outstanding,
      attributionAvailable: attribution, nextPayments });
  }
  const award = await readIssuedAward(projectId, orderId, session);
  const approvedTotal = award.totalPaise;
  const attributed = lcSum(scopes.filter(s => s.paidPaise !== null).map(s => s.paidPaise!));
  return { projectStatus: project?.status ?? null, awardAvailable: approvedTotal !== null, issuedLines: award.lines,
    projectId, projectName: String(project?.name ?? "Project"), orderId, orderNumber: source.orderNumber, orderRevisionId: source.orderRevisionId,
    vendorId: source.vendorId, sourceDigest: source.sourceDigest, approvedTotalPaise: approvedTotal, paidPaise: totalPaid,
    balancePaise: approvedTotal === null || totalPaid === null ? null : approvedTotal - totalPaid,
    authorizedNetPaise: finance?.authorizedNetPaise ?? null, withholdingPaise: finance?.withholdingPaise ?? null, authorizedRemainingPaise: finance?.remainingPaise ?? null,
    pendingReceiptPaise: pending, unallocatedPaidPaise: totalPaid === null ? 0 : totalPaid - attributed,
    sourceAvailable: source.available, blockers, scopes };
}
