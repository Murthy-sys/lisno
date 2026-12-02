import type { ExecutionPriority } from "../domain/execution-priority-targets.js";
import type { ClientSession } from "mongoose";
import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import { executionPriorityCutoff, executionPriorityStatus } from "../domain/execution-priority-deadline.js";
import { defaultExecutionPolicy, executionDigest } from "../domain/vendor-execution.js";
import type { ApprovedPurchaseOrderLine } from "../domain/project-purchase-order.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimateModel } from "../models/Estimate.js";
import { ExecutionPriorityDeadlineModel } from "../models/ExecutionPriorityDeadline.js";
import { ExecutionReportingPolicyModel } from "../models/ExecutionReportingPolicy.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectModel } from "../models/Project.js";
import { VendorExecutionReviewModel } from "../models/VendorExecutionReview.js";
import { VendorExecutionStateModel } from "../models/VendorExecutionState.js";
import { VendorWorkAssignmentModel } from "../models/VendorWorkAssignment.js";
import { readPMApprovedSource } from "./project-manager/approved-source.js";
import { readProcurementPriorities } from "./procurement-basket-priority.service.js";

type SourceLine = { sourceLineItemKey: string; mainLineId: string; itemName: string; roomName: string; quantityMilliUnits: number | null; uomId: string | null; unit: string | null };
type EstimateLine = { id?: unknown; included?: unknown; mainLineId?: unknown; source?: unknown; mainLineName?: unknown; roomName?: unknown; quantity?: unknown; uomId?: unknown; uomCode?: unknown; unit?: unknown };

function deadlineId(projectId: string, estimateId: string, sourceLineItemKey: string) {
  return executionDigest([projectId, estimateId, sourceLineItemKey]);
}

export async function snapshotExecutionPriorityDeadlines(projectId: string, estimateId: string, estimateVersion: number, lines: readonly EstimateLine[], at: Date, session: ClientSession, allowedKeys?: ReadonlySet<string>) {
  const sourceLines: SourceLine[] = lines.flatMap((line, index) => {
    if (line.included !== true || line.source !== "configuration" || typeof line.mainLineId !== "string" || !line.mainLineId) return [];
    const sourceLineItemKey = approvedEstimateLineItemKey({ id: line.id, index, estimateId, estimateVersion });
    if (allowedKeys && !allowedKeys.has(sourceLineItemKey)) return [];
    const quantity = typeof line.quantity === "number" ? Math.round(line.quantity * 1000) : NaN;
    return [{ sourceLineItemKey, mainLineId: line.mainLineId, itemName: String(line.mainLineName || "Main Line"), roomName: String(line.roomName ?? ""),
      quantityMilliUnits: Number.isSafeInteger(quantity) && quantity > 0 ? quantity : null, uomId: typeof line.uomId === "string" ? line.uomId : null,
      unit: typeof line.uomCode === "string" ? line.uomCode : typeof line.unit === "string" ? line.unit : null }];
  });
  if (!sourceLines.length) return;
  const ids = sourceLines.map(line => deadlineId(projectId, estimateId, line.sourceLineItemKey));
  const stored = await ExecutionPriorityDeadlineModel.find({ _id: { $in: ids } }).select({ _id: 1 }).session(session).lean();
  const existing = new Set(stored.map(row => String(row._id)));
  const pending = sourceLines.filter(line => !existing.has(deadlineId(projectId, estimateId, line.sourceLineItemKey)));
  if (!pending.length) return;
  const policy = await ExecutionReportingPolicyModel.findOne({ projectId, effectiveAt: { $lte: at } }).sort({ version: -1 }).session(session).lean();
  const timezone = policy?.timezone ?? defaultExecutionPolicy(projectId, at).timezone;
  const priorities = await readProcurementPriorities(pending.map(line => line.mainLineId), session);
  await ExecutionPriorityDeadlineModel.bulkWrite(pending.map(line => {
    const _id = deadlineId(projectId, estimateId, line.sourceLineItemKey);
    const priority = priorities.get(line.mainLineId)?.value?.toLowerCase() as ExecutionPriority | undefined;
    return { updateOne: { filter: { _id }, update: { $setOnInsert: { _id, projectId, estimateId, ...line, priority: priority ?? null, startedAt: at, timezone,
      originalDueAt: priority ? executionPriorityCutoff(at, priority, timezone) : null } }, upsert: true } };
  }), { session });
}

export async function enrollIssuedExecutionDeadlines(projectId: string, lines: readonly ApprovedPurchaseOrderLine[], at: Date, session: ClientSession) {
  const project = await ProjectModel.findById(projectId).select({ actualStartAt: 1, status: 1 }).session(session).lean();
  if (!project?.actualStartAt || !["active", "on_hold"].includes(project.status)) return;
  const groups = new Map<string, { line: ApprovedPurchaseOrderLine; keys: Set<string> }>();
  for (const line of lines) {
    const id = JSON.stringify([line.estimateId, line.estimateVersion, line.estimateReviewRoundId]);
    const group = groups.get(id) ?? { line, keys: new Set<string>() };
    group.keys.add(line.sourceLineItemKey);
    groups.set(id, group);
  }
  for (const { line, keys } of groups.values()) {
    const estimate = { projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion };
    const source = line.estimateReviewRoundId
      ? (await EstimateClientReviewRoundModel.findOne({ ...estimate, _id: line.estimateReviewRoundId, status: "approved", decision: "approve" }).session(session).lean())?.estimateSnapshot?.lineItems
      : (await EstimateModel.findOne({ projectId, _id: line.estimateId, version: line.estimateVersion }).session(session).lean())?.lineItems;
    if (source) await snapshotExecutionPriorityDeadlines(projectId, line.estimateId, line.estimateVersion, source, at, session, keys);
  }
}

export async function readExecutionPriorityDeadline(projectId: string, estimateId: string, sourceLineItemKey: string, at: Date, session: ClientSession) {
  const snapshot = await ExecutionPriorityDeadlineModel.findById(deadlineId(projectId, estimateId, sourceLineItemKey)).session(session).lean();
  if (!snapshot?.priority || !snapshot.originalDueAt) return null;
  const candidates = await VendorWorkAssignmentModel.find({ projectId, estimateId, sourceLineItemKey, status: { $ne: "superseded" } }).select({ _id: 1, orderId: 1, orderRevision: 1, vendorId: 1, lineId: 1, procurementItemId: 1, scopeType: 1, status: 1, acceptedAt: 1 }).session(session).lean();
  const orders = await ProjectPurchaseOrderModel.find({ projectId, _id: { $in: candidates.map(row => row.orderId) }, status: { $ne: "cancelled" }, cancelledAt: null }).select({ _id: 1, approvedRevision: 1, approvedRevisionId: 1 }).session(session).lean();
  const issues = await ProjectPurchaseOrderRevisionModel.find({ projectId, _id: { $in: orders.map(row => row.approvedRevisionId).filter(Boolean) } }).select({ _id: 1, orderId: 1, revision: 1, vendorId: 1, lines: 1 }).session(session).lean();
  const issuesByOrder = new Map(issues.map(row => [row.orderId, row]));
  const ordersById = new Map(orders.map(row => [row._id, row]));
  const quantityKeys = new Set<string>();
  let coverageValid = true;
  const assignments = candidates.filter(row => row.scopeType !== "supply");
  let covered = 0n;
  const current = assignments.filter(row => {
    const issue = issuesByOrder.get(row.orderId);
    const order = ordersById.get(row.orderId);
    if (!order || !issue || issue._id !== order.approvedRevisionId || issue.revision !== order.approvedRevision ||
      issue.revision !== row.orderRevision || issue.vendorId !== row.vendorId) return false;
    const issuedLine = (issue.lines as ApprovedPurchaseOrderLine[]).find(line => line.id === row.lineId && line.procurementItemId === row.procurementItemId && line.sourceLineItemKey === sourceLineItemKey);
    const quantityKey = JSON.stringify([row.orderId, row.orderRevision, row.lineId]);
    if (!quantityKeys.has(quantityKey) && issuedLine?.scopeType !== "supply" && issuedLine && Number.isSafeInteger(issuedLine.quantityMilliUnits) && issuedLine.quantityMilliUnits > 0 &&
      (snapshot.uomId ? issuedLine.uomId === snapshot.uomId : snapshot.unit && issuedLine.uomCode.trim().toLowerCase() === snapshot.unit.trim().toLowerCase())) {
      covered += BigInt(issuedLine.quantityMilliUnits);
      quantityKeys.add(quantityKey);
    } else coverageValid = false;
    return true;
  });
  const states = await VendorExecutionStateModel.find({ projectId, assignmentId: { $in: current.map(row => row._id) } }).select({ assignmentId: 1, verificationId: 1, status: 1 }).session(session).lean();
  const statesByAssignment = new Map(states.map(row => [row.assignmentId, row]));
  const verificationIds = states.flatMap(state => state.status === "site_verified" && state.verificationId ? [state.verificationId] : []);
  const reviews = verificationIds.length ? await VendorExecutionReviewModel.find({ _id: { $in: verificationIds }, projectId, "decision.outcome": "verified" }).select({ _id: 1, assignmentId: 1, "decision.decidedAt": 1 }).session(session).lean() : [];
  const reviewsByAssignment = new Map(reviews.map(row => [row.assignmentId, row]));
  const completed = current.map(row => {
    const state = statesByAssignment.get(row._id);
    const review = reviewsByAssignment.get(row._id);
    return state ? state.verificationId && review?._id === state.verificationId ? review.decision?.decidedAt : null
      : row.status === "client_approved" ? row.acceptedAt : null;
  });
  const completedAt = coverageValid && snapshot.quantityMilliUnits && covered === BigInt(snapshot.quantityMilliUnits) && completed.length && completed.every(date => date instanceof Date)
    ? new Date(Math.max(...completed.map(date => date!.getTime()))) : null;
  return { priority: snapshot.priority as ExecutionPriority, startedAt: snapshot.startedAt.toISOString(), originalDueAt: snapshot.originalDueAt.toISOString(),
    timezone: snapshot.timezone, completedAt: completedAt?.toISOString() ?? null, status: executionPriorityStatus(snapshot.originalDueAt, completedAt, at) };
}

export async function listUnissuedPriorityDeadlines(projectId: string, issuedKeys: ReadonlySet<string>, at: Date, session: ClientSession) {
  const snapshots = await ExecutionPriorityDeadlineModel.find({ projectId, originalDueAt: { $ne: null } })
    .sort({ originalDueAt: 1, _id: 1 }).session(session).lean();
  if (!snapshots.length) return [];
  const { snapshot: approved } = await readPMApprovedSource(projectId, session);
  if (!approved) return [];
  const currentKeys = new Set(approved.allLineItems.filter(line => line.included).map(line => line.key));
  return snapshots.filter(snapshot => snapshot.estimateId === approved.estimateId && currentKeys.has(snapshot.sourceLineItemKey) &&
    !issuedKeys.has(JSON.stringify([snapshot.estimateId, snapshot.sourceLineItemKey]))).map(snapshot => ({
    id: String(snapshot._id), mainLineId: snapshot.mainLineId, sourceLineItemKey: snapshot.sourceLineItemKey, itemName: snapshot.itemName, roomName: snapshot.roomName,
    priorityDeadline: { priority: snapshot.priority as ExecutionPriority, startedAt: snapshot.startedAt.toISOString(), originalDueAt: snapshot.originalDueAt.toISOString(),
      timezone: snapshot.timezone, completedAt: null, status: executionPriorityStatus(snapshot.originalDueAt, null, at) }
  }));
}
