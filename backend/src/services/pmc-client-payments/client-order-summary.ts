import type { ClientSession } from "mongoose";
import type { PmcClientOrderPaymentSummary } from "../../contracts/pmc-client-payments.js";
import { PmcPaymentReceiptModel } from "../../models/PmcPaymentReceipt.js";
import { PmcPaymentDecisionModel } from "../../models/PmcPaymentDecision.js";
import { ProcurementBasketAwardApprovalModel, ProcurementBasketAwardRevisionModel } from "../../models/ProcurementBasketTender.js";
import { pmcLegacyPaymentBlockers, resolvePmcOrderRouting } from "./source.js";
import type { PmcRow } from "./access.js";

/** Full-order projection; caller has authorized the client/project and all supplied requests. */
export async function readClientOrderPaymentSummary(projectId: string, orderId: string, clientId: string,
  requests: PmcRow[], session: ClientSession): Promise<PmcClientOrderPaymentSummary> {
  const unavailable: PmcClientOrderPaymentSummary = { status: "unavailable", awardedAmountPaise: null,
    paidPaise: null, pendingAcknowledgementPaise: null, balancePaise: null, nextPayableDate: null, nextPayableStatus: "unavailable" };
  const source = await resolvePmcOrderRouting(projectId, orderId, session);
  if (!source.available || !source.hasPmc) return unavailable;
  const proposal = await ProcurementBasketAwardRevisionModel.findOne({ _id: source.proposalRevisionId,
    projectId, vendorId: source.vendorId, clientId, approvalRoute: "client" }).session(session).lean() as PmcRow | null;
  if (!proposal || !await ProcurementBasketAwardApprovalModel.exists({ projectId, awardId: proposal.awardId,
    proposalRevisionId: proposal._id, slot: "client", actorId: clientId, decision: "approve",
    proposalDigest: proposal.proposalDigest }).session(session)) return unavailable;
  unavailable.awardedAmountPaise = source.pmcTotalPaise;
  if ((await pmcLegacyPaymentBlockers(source, session)).length) return unavailable;
  const receipts = await PmcPaymentReceiptModel.find({ projectId, orderId }).session(session).lean() as PmcRow[];
  const decisions = await PmcPaymentDecisionModel.find({ projectId, requestId: { $in: requests.map(r => r._id) } }).session(session).lean() as PmcRow[];
  const approved = new Map<string, PmcRow>();
  for (const request of requests) {
    const decision = decisions.find(row => row.requestId === request._id);
    const status = decision?.decision === "approve" ? "approved" : decision?.decision === "reject" ? "rejected" : "pending";
    if (request.orderRevisionId !== source.orderRevisionId || request.sourceDigest !== source.sourceDigest ||
      request.vendorId !== source.vendorId || request.clientId !== clientId ||
      (request.approvalStatus ?? "pending") !== status || decision && (decision.actorId !== clientId || decision.sourceDigest !== source.sourceDigest)) return unavailable;
    if (status === "approved") approved.set(String(request._id), request);
  }
  let paid = 0, pending = 0;
  const submitted = new Map<string, number>();
  for (const receipt of receipts) {
    const request = approved.get(String(receipt.requestId));
    if (!request || receipt.orderRevisionId !== source.orderRevisionId || receipt.sourceDigest !== source.sourceDigest ||
      receipt.clientId !== clientId || receipt.vendorId !== source.vendorId || receipt.milestoneId !== request.milestoneId ||
      !Number.isSafeInteger(receipt.amountPaise) || receipt.amountPaise <= 0) return unavailable;
    if (receipt.acknowledgedAt) paid += receipt.amountPaise; else pending += receipt.amountPaise;
    submitted.set(String(request._id), (submitted.get(String(request._id)) ?? 0) + receipt.amountPaise);
  }
  if (!Number.isSafeInteger(paid + pending) || paid + pending > source.pmcTotalPaise ||
    [...approved.values()].some(r => (submitted.get(String(r._id)) ?? 0) > r.amountPaise)) return unavailable;
  const balance = source.pmcTotalPaise - paid;
  // Issued milestones specify amounts, not dates. Client-created contexts copy paidOn;
  // only explicit approved requests with an uncovered amount provide payable dates.
  const dates = [...approved.values()].filter(r => r.createdById !== clientId &&
    r.amountPaise > (submitted.get(String(r._id)) ?? 0) && /^\d{4}-\d{2}-\d{2}$/.test(r.dueDate))
    .map(r => String(r.dueDate)).sort();
  const nextPayableDate = balance > 0 ? dates[0] ?? null : null;
  return { status: "available", awardedAmountPaise: source.pmcTotalPaise, paidPaise: paid,
    pendingAcknowledgementPaise: pending, balancePaise: balance, nextPayableDate,
    nextPayableStatus: balance === 0 ? "fully_paid" : nextPayableDate ? "scheduled" : "not_scheduled" };
}
