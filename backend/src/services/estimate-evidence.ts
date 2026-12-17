import type { ClientSession } from "mongoose";
import type { Publication } from "../domain/sales-performance.js";
import { EstimateClientReviewRoundModel as Reviews } from "../models/EstimateClientReviewRound.js";

type Review = Omit<Publication, "createdAt"> & {
  portalAvailableAt?: Date | null;
  deliveredAt?: Date | null;
  deliveryStatus: string;
};

export function firstSends(rows: Review[], end: Date): Publication[] {
  const versions = new Map<string, Publication>();
  for (const { portalAvailableAt, deliveryStatus, deliveredAt, ...row } of rows) {
    const email = deliveryStatus === "sent" ? deliveredAt : null;
    const createdAt = email && (!portalAvailableAt || email < portalAvailableAt) ? email : portalAvailableAt;
    if (!createdAt || createdAt > end) continue;
    const key = JSON.stringify([row.estimateId, row.estimateVersion]);
    const previous = versions.get(key);
    if (!previous || previous.createdAt > createdAt) versions.set(key, { ...row, createdAt });
  }
  return [...versions.values()].sort((a,b) => +a.createdAt - +b.createdAt || a.estimateVersion - b.estimateVersion);
}

export async function qualifiedSends(leadIds: string[], end: Date, session?: ClientSession): Promise<Publication[]> {
  if (!leadIds.length || Reviews.db.readyState !== 1) return [];
  const query = Reviews.find({ leadId: { $in: leadIds }, $or: [
    { portalAvailableAt: { $lte: end } }, { deliveredAt: { $lte: end }, deliveryStatus: "sent" }
  ] }).select("leadId estimateId estimateVersion deliveredAt deliveryStatus portalAvailableAt estimateSnapshot.total estimateSnapshot.totalPaise salesApproval.actorId");
  if (session) query.session(session);
  return firstSends(await query.lean<Review[]>(), end);
}

/** The client may accept their invitation after the estimate was published. */
export async function recordLinkedPortalAccess(projectId: string, clientId: string, now: Date, session: ClientSession) {
  const pending = await Reviews.find({ projectId, status: "pending", portalAvailableAt: null, createdAt: { $lte: now } })
    .select("leadId estimateId").session(session).lean();
  if (!pending.length) return;
  const { portalRecipientEligible } = await import("./estimate-client-review.service.js");
  const { refreshWorkflowHealth } = await import("./lead-stage-history.js");
  const { EstimateModel } = await import("../models/Estimate.js");
  for (const review of pending) {
    const current = await EstimateModel.exists({ _id: review.estimateId, projectId, leadId: review.leadId,
      "estimation.pendingReviewRoundId": review._id }).session(session);
    if (!current || !await portalRecipientEligible(String(review._id), session)) continue;
    const result = await Reviews.updateOne({ _id: review._id, status: "pending", portalAvailableAt: null },
      { $set: { portalAvailableAt: now } }, { session });
    if (result.modifiedCount) await refreshWorkflowHealth(session, String(review.leadId), clientId, now);
  }
}
