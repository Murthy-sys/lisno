import type { ClientSession } from "mongoose";
import type { HandoverAnswer } from "../../contracts/procurement-handover.js";
import type { LifecycleSource } from "../../contracts/procurement-lifecycle.js";
import type { IssuedMaterialVerification, MaterialVerificationResult } from "../../contracts/material-verification.js";
import type { MaterialDemandSnapshot } from "../../domain/material-demand.js";
import { MATERIAL_VERIFICATION_ACTION, MATERIAL_VERIFICATION_ROLES, MATERIAL_VERIFICATION_STAGES } from "../../domain/material-verification.js";
import { lcConflict, lcDigest, lcMissing } from "../../domain/procurement-lifecycle.js";
import { ProcurementHandoverModel } from "../../models/ProcurementHandover.js";
import { ProcurementHandoverRevisionModel } from "../../models/ProcurementHandoverRevision.js";
import { ProcurementLifecycleCommandModel } from "../../models/ProcurementLifecycleCommand.js";
import { ProcurementLifecycleEvidenceModel } from "../../models/ProcurementLifecycleEvidence.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { VendorWorkAssignmentModel } from "../../models/VendorWorkAssignment.js";
import type { PublicUser } from "../auth.service.js";
import type { LifecycleRow } from "./access.js";

export interface CurrentMaterialVerification {
  check: IssuedMaterialVerification;
  deliveryRecordedAt: string | null;
}
const deliveryCheckId = (assignmentId: string) => `handover-check-${lcDigest([assignmentId, "receipt"]).slice(0, 40)}`;

async function readDeliveryReceipts(projectId: string, orderRevisionIds: string[], session: ClientSession) {
  const deliveryDates = new Map<string, string>();
  const state = await ProcurementHandoverModel.findOne({ projectId }).session(session).lean();
  if (!state) return deliveryDates;
  const current = await ProcurementHandoverRevisionModel.findOne({ _id: state.currentRevisionId, projectId }).session(session).lean();
  if (!current) return deliveryDates;
  const assignmentItems = (current.sourceSnapshot as LifecycleSource).items.filter(item => orderRevisionIds.includes(item.orderRevisionId));
  const byCheck = new Map(assignmentItems.map(item => [deliveryCheckId(item.id), item]));
  const passed = (current.answers as HandoverAnswer[]).filter(answer => byCheck.has(answer.checkId) &&
    answer.answer === "pass" && answer.evidenceIds.length);
  if (!passed.length) return deliveryDates;
  const evidence = await ProcurementLifecycleEvidenceModel.find({
    projectId, entityId: state._id, purpose: "handover", kind: "document",
    _id: { $in: passed.flatMap(answer => answer.evidenceIds) }
  }).select({ _id: 1 }).session(session).lean();
  const availableIds = new Set(evidence.map(row => String(row._id)));
  const witnessed = new Set(passed.filter(answer => answer.evidenceIds.some(id => availableIds.has(id))).map(answer => answer.checkId));
  if (!witnessed.size) return deliveryDates;

  // Updating another answer can refresh the current checklist timestamp. Use the
  // first evidence-backed receipt for this same issued assignment.
  const earlier = await ProcurementHandoverRevisionModel.find({
    projectId, version: { $lte: current.version },
    "answers.checkId": { $in: [...witnessed] }
  }).select({ answers: 1, "sourceSnapshot.items": 1 }).sort({ version: 1 }).session(session).lean();
  const candidates = earlier.flatMap(entry => {
    const source = entry.sourceSnapshot as Pick<LifecycleSource, "items">;
    return (entry.answers as HandoverAnswer[]).flatMap(answer => {
      if (!witnessed.has(answer.checkId) || answer.answer !== "pass" || !answer.evidenceIds.length ||
          !Number.isFinite(Date.parse(answer.recordedAt))) return [];
      const item = byCheck.get(answer.checkId)!;
      const sameIssuedLine = source.items.some(row => row.id === item.id && row.orderId === item.orderId &&
        row.orderRevisionId === item.orderRevisionId && row.lineId === item.lineId);
      return sameIssuedLine ? [{ assignmentId: item.id, answer }] : [];
    });
  });
  const earlierIds = [...new Set(candidates.flatMap(({ answer }) => answer.evidenceIds))].filter(id => !availableIds.has(id));
  if (earlierIds.length) {
    const historicalProof = await ProcurementLifecycleEvidenceModel.find({
      projectId, entityId: state._id, purpose: "handover", kind: "document", _id: { $in: earlierIds }
    }).select({ _id: 1 }).session(session).lean();
    for (const proof of historicalProof) availableIds.add(String(proof._id));
  }
  for (const { assignmentId, answer } of candidates) {
    if (answer.evidenceIds.some(id => availableIds.has(id)) && !deliveryDates.has(assignmentId)) {
      deliveryDates.set(assignmentId, answer.recordedAt);
    }
  }
  return deliveryDates;
}

/** Delivery verification follows current issued purchase revisions, never a live Configuration join. */
export async function readCurrentMaterialVerifications(projectId: string, session: ClientSession): Promise<CurrentMaterialVerification[]> {
  const orders = await ProjectPurchaseOrderModel.find({ projectId, approvedRevisionId: { $type: "string" },
    approvedAt: { $type: "date" }, cancelledAt: null }).select("-draftLines -receipts -decisions")
    .sort({ orderNumber: 1, _id: 1 }).session(session).lean() as LifecycleRow[];
  if (!orders.length) return [];
  const revisionIds = orders.map(order => String(order.approvedRevisionId));
  const revisions = await ProjectPurchaseOrderRevisionModel.find({ projectId, _id: { $in: revisionIds },
    $or: [{ "lines.materialRequirements.verificationPolicyVersion": 1 },
      { "lines.materialRequirements.beforeDeliveryResponsibleRoles.0": { $exists: true } },
      { "lines.materialRequirements.afterDeliveryResponsibleRoles.0": { $exists: true } }]
  }).select({ orderId: 1, vendorId: 1, revision: 1, lines: 1 }).session(session).lean() as LifecycleRow[];
  if (!revisions.length) return [];
  const revisionById = new Map(revisions.map(revision => [String(revision._id), revision]));
  const deliveryDates = await readDeliveryReceipts(projectId, revisions.map(row => String(row._id)), session);
  const assignments = deliveryDates.size ? await VendorWorkAssignmentModel.find({ projectId, _id: { $in: [...deliveryDates.keys()] },
    status: { $ne: "superseded" } }).session(session).lean() as LifecycleRow[] : [];
  const projected = new Map<string, CurrentMaterialVerification>();
  for (const order of orders) {
    const orderId = String(order._id);
    const orderRevisionId = String(order.approvedRevisionId);
    const revision = revisionById.get(orderRevisionId);
    if (!revision || String(revision.orderId) !== orderId || revision.vendorId !== order.vendorId || revision.revision !== order.approvedRevision) continue;
    for (const line of revision.lines as LifecycleRow[]) {
      if (line.scopeType === "execution") continue;
      const assignment = assignments.find(row => String(row.orderId) === orderId && row.orderRevision === revision.revision &&
        row.lineId === line.id && row.vendorId === order.vendorId && row.sourceLineItemKey === line.sourceLineItemKey);
      const deliveryRecordedAt = assignment ? deliveryDates.get(String(assignment._id)) ?? null : null;
      for (const material of (line.materialRequirements ?? []) as MaterialDemandSnapshot[]) {
        for (const stage of MATERIAL_VERIFICATION_STAGES) {
          const before = stage === "before_delivery";
          const enabled = before ? material.verificationBeforeDelivery : material.verificationAfterDelivery;
          const configuredRoles = before ? material.beforeDeliveryResponsibleRoles : material.afterDeliveryResponsibleRoles;
          if (!enabled || (material.verificationPolicyVersion !== 1 && !configuredRoles?.length)) continue;
          const eligibleRoles = MATERIAL_VERIFICATION_ROLES.filter(role => configuredRoles?.includes(role));
          const id = `material-verification-${lcDigest([projectId, orderId, orderRevisionId, line.id, material.materialItemId, stage]).slice(0, 40)}`;
          const check: IssuedMaterialVerification = {
            id, stage, orderId, orderRevisionId, orderNumber: order.orderNumber, lineId: line.id, materialItemId: material.materialItemId,
            materialRevisionId: material.revisionId, description: material.description, brandName: material.brandName ?? null,
            roomName: line.roomName, issuedAt: new Date(order.approvedAt).toISOString(), targetDate: line.targetDate ?? null, eligibleRoles
          };
          projected.set(id, { check, deliveryRecordedAt });
        }
      }
    }
  }
  return [...projected.values()];
}

export async function readMaterialVerificationResults(projectId: string, session: ClientSession, checkIds?: readonly string[]) {
  if (checkIds && !checkIds.length) return new Map<string, MaterialVerificationResult[]>();
  const receipts = await ProcurementLifecycleCommandModel.find({
    projectId, action: MATERIAL_VERIFICATION_ACTION,
    ...(checkIds ? { entityId: { $in: checkIds } } : {})
  }).select({ result: 1, entityId: 1 }).session(session).lean();
  const results = new Map<string, MaterialVerificationResult[]>();
  for (const receipt of receipts) {
    const entry = receipt.result as MaterialVerificationResult;
    const group = results.get(receipt.entityId);
    if (group) group.push(entry);
    else results.set(receipt.entityId, [entry]);
  }
  for (const group of results.values()) group.sort((a, b) => b.version - a.version);
  return results;
}

export function materialVerificationDigest(rows: readonly CurrentMaterialVerification[]) {
  return lcDigest(rows);
}

export async function requireCurrentMaterialVerification(
  actor: PublicUser, projectId: string, id: string, session: ClientSession, rows?: readonly CurrentMaterialVerification[]
) {
  const current = (rows ?? await readCurrentMaterialVerifications(projectId, session)).find(row => row.check.id === id);
  if (!current || !current.check.eligibleRoles.some(role => role === actor.role)) lcMissing();
  if (current.check.stage === "after_delivery" && !current.deliveryRecordedAt) lcConflict("Record delivery receipt and its supporting document before completing this check.");
  return current;
}

export async function assertMaterialVerificationEvidenceScope(actor: PublicUser, projectId: string, checkId: string,
  session: ClientSession, mutation: boolean) {
  if (mutation) {
    await requireCurrentMaterialVerification(actor, projectId, checkId, session);
    return;
  }
  const current = (await readCurrentMaterialVerifications(projectId, session)).some(row => row.check.id === checkId);
  if (!current && !(await readMaterialVerificationResults(projectId, session, [checkId])).has(checkId)) lcMissing();
}
