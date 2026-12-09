import type { ClientSession } from "mongoose";
import type { LifecycleItemScope } from "../../contracts/procurement-lifecycle.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { ProcurementLifecycleCommandModel } from "../../models/ProcurementLifecycleCommand.js";
import { VendorWorkAssignmentModel } from "../../models/VendorWorkAssignment.js";

export interface ScopeIssuedLine { orderId: string; orderRevisionId: string; lineId: string; orderRevision?: number; }

/** Immutable order lines prove occurrence lineage, including historical assignments/revisions. */
export async function readScopeIssuedLines(scope: LifecycleItemScope, session: ClientSession): Promise<ScopeIssuedLine[]> {
  const identity = { estimateId: scope.estimateId, estimateVersion: scope.estimateVersion,
    estimateReviewRoundId: scope.estimateReviewRoundId, sourceLineItemKey: scope.sourceLineItemKey };
  const rows = await ProjectPurchaseOrderRevisionModel.find({ projectId: scope.projectId,
    lines: { $elemMatch: identity } }).select({ orderId: 1, revision: 1, lines: 1 }).session(session).lean();
  return rows.flatMap(row => row.lines.filter((line: Record<string, unknown>) =>
    line.estimateId === identity.estimateId && line.estimateVersion === identity.estimateVersion &&
    (line.estimateReviewRoundId ?? null) === identity.estimateReviewRoundId && line.sourceLineItemKey === identity.sourceLineItemKey
  ).map((line: Record<string, unknown>) => ({ orderId: String(row.orderId), orderRevisionId: String(row._id), orderRevision: row.revision, lineId: String(line.id) })));
}

export async function readScopeAssignmentIds(scope: LifecycleItemScope, session: ClientSession, lines: readonly ScopeIssuedLine[]) {
  if (!lines.length) return [];
  const rows = await VendorWorkAssignmentModel.find({ projectId: scope.projectId, sourceLineItemKey: scope.sourceLineItemKey,
    $or: lines.map(line => ({ orderId: line.orderId, orderRevision: line.orderRevision, lineId: line.lineId }))
  }).select({ _id: 1 }).session(session).lean();
  return rows.map(row => String(row._id));
}

export function matchesScopeIssuedLine(item: ScopeIssuedLine, lines: readonly ScopeIssuedLine[]): boolean {
  return lines.some(line => line.orderId === item.orderId && line.orderRevisionId === item.orderRevisionId && line.lineId === item.lineId);
}

/** Mongo predicate for a snapshot array; impossible match when this occurrence has no issued lines. */
export function scopeIssuedArrayFilter(path: string, lines: readonly ScopeIssuedLine[], prefix = "") {
  return { [path]: { $elemMatch: { $or: lines.length ? lines.map(line => ({
    [`${prefix}orderId`]: line.orderId, [`${prefix}orderRevisionId`]: line.orderRevisionId, [`${prefix}lineId`]: line.lineId
  })) : [{ [`${prefix}lineId`]: { $in: [] } }] } } };
}

/** Old project-wide receipts cannot be attributed by their action label alone. */
export async function readScopedCommandHistory(projectId: string, entityId: string, scopeId: string, session: ClientSession) {
  const rows = await ProcurementLifecycleCommandModel.find({ projectId, entityId, "result.scope.id": scopeId })
    .sort({ occurredAt: -1, _id: 1 }).limit(30).session(session).lean();
  return rows.map(row => ({ id: String(row._id), action: row.action, actorId: row.actorId, actorName: row.actorName,
    at: new Date(row.occurredAt).toISOString(), reason: row.reason ?? null }));
}
