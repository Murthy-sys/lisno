import type { ClientSession } from "mongoose";
import { ApiError } from "../middleware/errors.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";

type EstimateRow = {
  _id?: unknown;
  id?: unknown;
  leadId?: unknown;
  projectId?: unknown;
  designerDraftContext?: unknown;
  estimation?: {
    workflowVersion?: number;
    preApproval?: { reviewRoundId?: string; estimateVersion?: number; approvedAt?: string } | null;
    finalApproval?: { reviewRoundId?: string; estimateVersion?: number; approvedAt?: string } | null;
  } | null;
};

export function hasUnreleasedDesignerDraft(estimate: { designerDraftContext?: unknown }): boolean {
  return estimate.designerDraftContext !== undefined && estimate.designerDraftContext !== null;
}

export function designerDraftRecoveryRequired(): ApiError {
  return new ApiError(409, "DESIGNER_DRAFT_RECOVERY_REQUIRED", "This estimate has an unpublished Designer draft. Recover the draft before changing the shared estimate.");
}

export async function readSharedEstimateWithoutDesignerDraft<T extends EstimateRow>(estimate: T, session?: ClientSession): Promise<T> {
  if (!hasUnreleasedDesignerDraft(estimate)) return estimate;
  const lifecycle = estimate.estimation;
  const approval = lifecycle?.finalApproval ?? lifecycle?.preApproval;
  const decidedAt = new Date(approval?.approvedAt ?? "");
  if (lifecycle?.workflowVersion !== 3 || !approval?.reviewRoundId || !Number.isSafeInteger(approval.estimateVersion) ||
      !Number.isFinite(decidedAt.getTime()) || !estimate.leadId || !estimate.projectId) throw designerDraftRecoveryRequired();
  const query = EstimateClientReviewRoundModel.findOne({
    _id: approval.reviewRoundId,
    estimateId: estimate._id ?? estimate.id,
    projectId: estimate.projectId,
    leadId: estimate.leadId,
    estimateVersion: approval.estimateVersion,
    workflowVersion: 3,
    phase: lifecycle.finalApproval ? "post" : "pre",
    status: "approved",
    decision: "approve",
    decidedAt
  }).select({ estimateSnapshot: 1, sourceDigest: 1 });
  if (session) query.session(session);
  const round = await query.lean();
  const snapshot = round?.estimateSnapshot;
  if (!snapshot || round.sourceDigest !== quotationSnapshotDigest(snapshot)) throw designerDraftRecoveryRequired();

  return {
    ...estimate,
    // Only these fields come from the frozen quotation; the working row
    // retains its identity and version for authorization and conflict checks.
    propertyType: snapshot.propertyType,
    bedroomCount: snapshot.bedroomCount,
    rooms: snapshot.rooms ?? [],
    scopes: snapshot.scopes ?? [],
    selectedMainBasketIds: snapshot.selectedMainBasketIds ?? [],
    selectedMainBasketClassifications: snapshot.selectedMainBasketClassifications ?? [],
    lineItems: snapshot.lineItems,
    subtotal: snapshot.subtotal,
    gst: snapshot.gst,
    total: snapshot.total,
    subtotalPaise: snapshot.subtotalPaise,
    gstPaise: snapshot.gstPaise,
    totalPaise: snapshot.totalPaise,
    roundOffPaise: snapshot.roundOffPaise,
    pmcPaymentSummary: snapshot.pmcPaymentSummary,
    isIncomplete: false
  };
}
