import type { ClientSession } from "mongoose";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../../models/ProcurementBasketTender.js";
import { ProjectWorkflowTaskModel } from "../../models/ProjectWorkflowTask.js";
import { UserModel } from "../../models/User.js";
import { certificationReviewerRole } from "../../domain/project-manager/vendors.js";
import { resolveBasketProjectApprovers } from "../procurement-basket-approvers.service.js";
import { milestoneRequestEligibility } from "../procurement-milestone-payment-requests/eligibility.js";
import { pmConflict, pmDigest, type PMRow } from "./common.js";
export interface CertificationSource { order: PMRow; proposal: PMRow; milestone: PMRow; token: string; reviewerIds: Record<string, string>; assignmentIssues: Record<string, string>; }
export async function certificationSource(projectId: string, orderId: string, milestoneId: string, session: ClientSession, lock = false): Promise<CertificationSource> {
  const order = await ProjectPurchaseOrderModel.findOne({ _id: orderId, projectId, cancelledAt: null, approvedRevisionId: { $type: "string" } }).session(session).lean();
  if (!order?.tenderAwardId) pmConflict("This order has no issued payment milestone source.");
  const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: order.approvedRevisionId, orderId, projectId, tenderAwardId: order.tenderAwardId }).session(session).lean();
  const award = await ProcurementBasketAwardModel.findOne({ _id: order.tenderAwardId, projectId, status: "issued", issuedPurchaseOrderId: orderId }).session(session).lean();
  const proposal = award ? await ProcurementBasketAwardRevisionModel.findOne({ _id: award.currentProposalRevisionId, awardId: award._id, projectId }).session(session).lean() : null;
  if (!revision || !proposal || proposal.vendorId !== order.vendorId) pmConflict("The issued milestone source is unavailable.");
  const milestone = (proposal.milestones as PMRow[]).find(row => row.id === milestoneId);
  if (!milestone || !Array.isArray(milestone.reviewerSlots) || !milestone.reviewerSlots.length) pmConflict("The milestone reviewer policy is not configured.");
  const adminEligible = (await milestoneRequestEligibility(projectId, orderId, session)).eligible;
  const assignmentIssues: Record<string, string> = {};
  const assigned = await resolveBasketProjectApprovers(projectId, String(order.estimateId), milestone.reviewerSlots, session, lock);
  if (!adminEligible && assigned.approverBlockers.length) pmConflict(assigned.approverBlockers[0]!.message);
  const reviewerIds: Record<string, string> = {};
  for (const slot of milestone.reviewerSlots as string[]) {
    const role = certificationReviewerRole(slot); if (!role) pmConflict("The milestone reviewer policy is not supported.");
    let id: string | null = null;
    if (slot === "program_manager" || slot === "designer") {
      id = slot === "program_manager" ? proposal.programManagerId : proposal.designerId;
      const current = slot === "program_manager" ? assigned.assignedSiteManager?.id : assigned.assignedDesigner?.id;
      if (!id || id !== current) {
        if (!adminEligible) pmConflict("The issued reviewer assignment changed. Reconcile the milestone before certification.");
        assignmentIssues[slot] = `${slot === "program_manager" ? "Project Manager" : "Designer"} assignment changed or is unavailable.`; id = null;
      }
    }
    else {
      const tasks = await ProjectWorkflowTaskModel.find({ projectId, kind: slot === "procurement" ? "procurement" : "finance", assigneeRole: role, supersededAt: null }).session(session).lean();
      if (tasks.length === 1) id = tasks[0]?.assigneeUserId ?? null;
    }
    if (!id || !await UserModel.exists({ _id: id, role, active: true, deletedAt: null }).session(session)) {
      if (!adminEligible) pmConflict("A required milestone reviewer is missing or inactive.");
      assignmentIssues[slot] ??= `${role.replaceAll("_", " ")} reviewer is missing, ambiguous or inactive.`;
    } else reviewerIds[slot] = id;
  }
  if (lock) {
    const fenced = await ProjectPurchaseOrderModel.updateOne({ _id: orderId, approvedRevisionId: order.approvedRevisionId, cancelledAt: null }, { $inc: { accessAuthorityEpoch: 1 } }, { session, timestamps: false });
    if (!fenced.matchedCount) pmConflict();
  }
  const legacyIdentity = { orderId, revisionId: order.approvedRevisionId, proposalId: proposal._id, milestone, reviewerIds };
  return { order, proposal, milestone, reviewerIds, assignmentIssues, token: pmDigest(Object.keys(assignmentIssues).length ? { ...legacyIdentity, authorityVersion: 1, assignmentIssues } : legacyIdentity) };
}

/** Legacy fields remain immutable history after an explicit reconciliation. */
export function effectiveCertification(row: PMRow): PMRow {
  const generations = row.generations ?? [];
  const latest = generations[generations.length - 1];
  return latest ? { ...row, ...latest, generation: generations.length } : { ...row, generation: 0 };
}
export function certificationDecisionUpdate(row: PMRow, decisions: PMRow[], status: string): PMRow {
  const index = (row.generations?.length ?? 0) - 1;
  return index < 0 ? { decisions, status } : { [`generations.${index}.decisions`]: decisions, [`generations.${index}.status`]: status };
}
