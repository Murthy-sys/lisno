import { purchaseRequestPreparation } from "./preparation.js";
import { ProcurementPaymentAccountModel } from "../../models/ProcurementPaymentAccount.js";
import { ProcurementRequestFinancialReviewModel } from "../../models/ProcurementRequestFinancialReview.js";
import type { ClientSession } from "mongoose";
import type { PaymentSource } from "../procurement-payments/source.js";
import { ProcurementMilestonePaymentRequestSubmissionModel as Submission } from "../../models/ProcurementMilestonePaymentRequest.js";
import { ProcurementPaymentAuthorizationModel } from "../../models/ProcurementPaymentAuthorization.js";
type Row = Record<string, any>;
export function legacyRequestCommercialCompatible(request: Row, revision: Row, source: PaymentSource): boolean {
  if (request.orderRevisionId !== source.order.approvedRevisionId || revision.orderRevisionId !== request.orderRevisionId || revision.orderId !== source.order._id || revision.vendorId !== source.order.vendorId || revision.milestoneId !== request.milestoneId) return false;
  const milestone = source.milestones.find(row => row.id === request.milestoneId);
  return Boolean(milestone && revision.grossPaise === milestone.amountPaise && revision.amountPaise <= milestone.amountPaise);
}
/** Historical hashes included reviewer bindings. Validate immutable commercial and
 * financial proof, with any explicit current review taking precedence. */
export async function legacyRequestCompatible(request: Row, revision: Row, source: PaymentSource, session: ClientSession): Promise<boolean> {
  if (!legacyRequestCommercialCompatible(request, revision, source)) return false;
  const milestone = source.milestones.find(row => row.id === request.milestoneId)!;
  const scope = { projectId: request.projectId, requestId: request._id, revisionId: revision._id };
  if (await ProcurementRequestFinancialReviewModel.exists(scope).session(session)) {
    const account = await ProcurementPaymentAccountModel.findOne({ projectId: request.projectId, orderId: request.orderId }).session(session).lean();
    const preparation = await purchaseRequestPreparation(source, { id: "", name: "" }, session, new Date());
    return Boolean(account?.currentAuthorizationId && await ProcurementRequestFinancialReviewModel.exists({ ...scope,
      orderId: request.orderId, orderRevisionId: request.orderRevisionId, vendorId: request.vendorId, milestoneId: request.milestoneId,
      sourceDigest: source.digest, ceilingPaise: revision.amountPaise, authorizationId: account.currentAuthorizationId,
      preparationDigest: preparation.preparationDigest }).session(session));
  }
  if (revision.sourceDigest === source.digest && ["draft", "changes_requested", "rejected"].includes(request.approvalStatus)) return true;
  if (source.paymentPolicy !== "request_approval") return false;
  const submission = await Submission.findOne(scope).session(session).lean();
  if (!submission?.authorizationId) return false;
  const auth = await ProcurementPaymentAuthorizationModel.findOne({ _id: submission.authorizationId, projectId: request.projectId, orderId: request.orderId, vendorId: request.vendorId, orderRevisionId: request.orderRevisionId, proposalRevisionId: source.proposal?._id }).session(session).lean();
  const part = auth?.allocations.find((row: Row) => row.milestoneId === request.milestoneId);
  return Boolean(part && part.grossPaise <= milestone.amountPaise && part.netPaise >= revision.amountPaise && submission.authorizedNetPaise === part.netPaise && (auth!.basis === "invoice" ? auth!.assessmentRevisionId === source.assessment?._id : !source.assessment));
}
