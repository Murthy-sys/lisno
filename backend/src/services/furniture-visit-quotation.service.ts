import { FURNITURE_VISIT_FEE_PAISE } from "../contracts/furniture-visit-fee.js";
import type mongoose from "mongoose";
import { projectFurnitureVisitFee } from "../domain/furniture-visit-fee.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";
import type { QuotationApprovalResolution } from "./quotation-approval-state.service.js";

type Row = Record<string, any>;

/** The addendum is read against the latest immutable approved quotation, independently of the working copy. */
export async function currentFurnitureVisitQuote(estimate: Row, resolution: QuotationApprovalResolution | null | undefined,
  session?: mongoose.ClientSession) {
  const acceptance = estimate.clientFurnitureVisitFee;
  const lifecycle = estimate.estimation;
  const reference = lifecycle?.finalApproval ?? lifecycle?.preApproval;
  if (acceptance?.feePaise !== FURNITURE_VISIT_FEE_PAISE || !acceptance.sourceReviewRoundId || lifecycle?.workflowVersion !== 3 || !reference || !resolution ||
    resolution.quotationApprovalState === "source_issue") return undefined;
  const query = EstimateClientReviewRoundModel.findOne({
    _id: reference.reviewRoundId, estimateId: estimate._id ?? estimate.id, projectId: estimate.projectId, leadId: estimate.leadId,
    estimateVersion: reference.estimateVersion, workflowVersion: 3, status: "approved", decision: "approve",
    phase: lifecycle.finalApproval ? "post" : "pre", decidedAt: new Date(reference.approvedAt)
  }).select("estimateSnapshot estimateVersion sourceDigest recipientEmailNormalized");
  if (session) query.session(session);
  const round = await query.lean();
  if (!round || quotationSnapshotDigest(round.estimateSnapshot) !== round.sourceDigest) return undefined;
  return { sourceReviewRoundId: String(round._id), estimateVersion: round.estimateVersion,
    recipientEmailNormalized: round.recipientEmailNormalized, snapshot: projectFurnitureVisitFee(round.estimateSnapshot) };
}
