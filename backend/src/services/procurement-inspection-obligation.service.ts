import type { ClientSession } from "mongoose";
import type { LifecycleItemScope } from "../contracts/procurement-lifecycle.js";
import type { InspectionObligation } from "../contracts/procurement-inspections.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { VendorWorkAssignmentModel } from "../models/VendorWorkAssignment.js";
import { VendorExecutionStateModel } from "../models/VendorExecutionState.js";
import { VendorExecutionReviewModel } from "../models/VendorExecutionReview.js";
import { procurementItemSourceSnapshot } from "./procurement.service.js";
import { currentExecutionVerification } from "./vendor-execution.service.js";
import type { LifecycleRow } from "./procurement-lifecycle/access.js";

const pending = (reason: string, reopenedAt: string | null = null): InspectionObligation => ({ state: "required", reason, completedAt: null, reopenedAt, verificationIds: [] });
/** Current issued execution only. Historical revisions and legacy client approvals cannot stop inspections. */
export async function readInspectionObligation(projectId: string, scope: LifecycleItemScope, session: ClientSession): Promise<InspectionObligation> {
  const snapshot = await procurementItemSourceSnapshot(projectId, session, false, { allowBeforeDesignSignoff: true });
  if (snapshot.estimateId !== scope.estimateId || snapshot.estimateVersion !== scope.estimateVersion || snapshot.estimateReviewRoundId !== scope.estimateReviewRoundId) {
    return { ...pending("This approved Main Line source is no longer current."), state: "unavailable" };
  }
  const source = snapshot.allLineItems.find(line => line.included && line.key === scope.sourceLineItemKey);
  if (!source) return { ...pending("This Main Line is no longer included in the approved scope."), state: "unavailable" };
  const quantityText = String(source.quantity);
  const decimal = /^(\d+)(?:\.(\d{1,3}))?$/u.exec(quantityText);
  const quantity = decimal ? Number(BigInt(decimal[1]!) * 1000n + BigInt((decimal[2] ?? "").padEnd(3, "0"))) : NaN;
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return pending("Approved execution quantity is unavailable or incompatible.");
  const tuple = { estimateId: scope.estimateId, estimateVersion: scope.estimateVersion, estimateReviewRoundId: scope.estimateReviewRoundId, sourceLineItemKey: scope.sourceLineItemKey };
  const matches = (line: LifecycleRow) => line.estimateId === tuple.estimateId && line.estimateVersion === tuple.estimateVersion &&
    (line.estimateReviewRoundId ?? null) === tuple.estimateReviewRoundId && line.sourceLineItemKey === tuple.sourceLineItemKey;
  const orders = await ProjectPurchaseOrderModel.find({ projectId, cancelledAt: null, status: { $ne: "cancelled" }, approvedRevisionId: { $type: "string" }, approvedAt: { $type: "date" } }).session(session).lean();
  const revisions = await ProjectPurchaseOrderRevisionModel.find({ projectId, _id: { $in: orders.map(order => order.approvedRevisionId) } }).session(session).lean();
  const assignments = await VendorWorkAssignmentModel.find({ projectId, ...tuple, status: { $ne: "superseded" } }).session(session).lean() as LifecycleRow[];
  const verificationIds: string[] = []; const completedTimes: number[] = []; const reopenTimes: number[] = [];
  let covered = 0n; let valid = true; let incomplete = false; let executionLines = 0;
  const identities = new Set<string>();
  for (const order of orders) {
    const revision = revisions.find(row => row._id === order.approvedRevisionId && row.orderId === order._id && row.revision === order.approvedRevision && row.vendorId === order.vendorId);
    if (!revision) { if (assignments.some(row => row.orderId === order._id && row.orderRevision === order.approvedRevision)) valid = false; continue; }
    for (const line of revision.lines as LifecycleRow[]) {
      if (!matches(line) || line.scopeType === "supply") continue;
      executionLines++;
      const identity = JSON.stringify([order._id, revision.revision, line.id]);
      if (identities.has(identity) || !["execution", "supply_and_execution"].includes(line.scopeType) || !Number.isSafeInteger(line.quantityMilliUnits) || line.quantityMilliUnits <= 0 ||
        (source.uomId ? line.uomId !== source.uomId : String(line.uomCode ?? "").trim().toLowerCase() !== source.unit.trim().toLowerCase())) { valid = false; continue; }
      identities.add(identity); covered += BigInt(line.quantityMilliUnits);
      const candidates = assignments.filter(row => row.orderId === order._id && row.orderRevision === revision.revision && row.lineId === line.id && row.procurementItemId === line.procurementItemId && row.vendorId === revision.vendorId && row.scopeType === line.scopeType);
      if (candidates.length !== 1) { valid = false; continue; }
      const assignment = candidates[0]!;
      const state = await VendorExecutionStateModel.findOne({ _id: assignment._id, assignmentId: assignment._id, projectId, vendorId: assignment.vendorId }).session(session).lean();
      const verification = state ? await currentExecutionVerification(assignment, session) : null;
      const review = verification ? await VendorExecutionReviewModel.findOne({ _id: verification.verificationId, assignmentId: assignment._id, projectId, vendorId: assignment.vendorId, executionRound: verification.executionRound, "decision.outcome": "verified" }).session(session).lean() : null;
      if (!review?.decision?.decidedAt) {
        incomplete = true;
        if (state && state.executionRound > 1 && state.roundStartedAt) reopenTimes.push(new Date(state.roundStartedAt).getTime());
      } else {
        verificationIds.push(String(review._id)); completedTimes.push(new Date(review.decision.decidedAt).getTime());
      }
    }
  }
  const reopenedAt = reopenTimes.length ? new Date(Math.min(...reopenTimes)).toISOString() : null;
  if (!executionLines) return pending("No current issued execution coverage is available.", reopenedAt);
  if (!valid || covered !== BigInt(quantity)) return pending("Current issued execution coverage is incomplete or incompatible with the approved Main Line.", reopenedAt);
  if (incomplete || completedTimes.length !== executionLines) return pending("Vendor completion and PM verification are required for all current execution work.", reopenedAt);
  return { state: "completed", reason: null, completedAt: new Date(Math.max(...completedTimes)).toISOString(), reopenedAt: null, verificationIds: verificationIds.sort() };
}
