import { assertInspectionScopeIndexesReady } from "../domain/procurement-inspection-scope-index.js";
import type { ClientSession } from "mongoose";
import type { LifecycleItemScope } from "../contracts/procurement-lifecycle.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { readInspectionObligation } from "./procurement-inspection-obligation.service.js";
import { procurementItemSourceSnapshot } from "./procurement.service.js";
import type { InspectionObligation, ProcurementInspectionSchedule } from "../contracts/procurement-inspections.js";
import { lcAddDays, lcConflict, lcLocalDate, lcNewId } from "../domain/procurement-lifecycle.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { resolveProjectManagerAssignment } from "./project-manager-assignment.service.js";
import { UserModel } from "../models/User.js";

type OpenTask = NonNullable<ProcurementInspectionSchedule["nextTask"]>;
interface ScheduleChange {
  version: number;
  intervalDays: 2 | 3;
  ownerId: string;
  nextTask: OpenTask | null;
  at: Date;
  reason: string;
}
interface ScheduleRecord {
  _id: string;
  projectId?: string; scopeId?: string; scope?: LifecycleItemScope;
  version: number;
  intervalDays: 2 | 3;
  ownerId: string;
  timezone: string;
  startedAt: Date | null;
  lastInspectedAt: Date | null;
  latestVisitId: string | null;
  nextTask: OpenTask | null;
  changes?: ScheduleChange[];
  obligationCompletedAt?: Date | null;
  lastReopenedAt?: Date | null;
  completionVerificationIds?: string[];
  closedTask?: OpenTask | null;
}

function newTask(from: Date, intervalDays: 2 | 3, timezone: string): OpenTask {
  const dueDate = lcAddDays(lcLocalDate(from, timezone), intervalDays);
  return { id: lcNewId("inspection-task"), dueDate, originalDueDate: dueDate };
}

export async function eligibleInspectionOwners(projectId: string, session: ClientSession, includeDesigners = true): Promise<{ id: string; name: string; role: "site_manager" | "designer" }[]> {
  const assignment = await resolveProjectManagerAssignment(projectId, session);
  const project = includeDesigners ? await ProjectModel.findById(projectId).select("assignedDesignerIds").session(session).lean() : null;
  const filters = [ ...(assignment.state === "assigned" && assignment.ownerId ? [{ _id: assignment.ownerId, role: "site_manager" }] : []),
    ...(project?.assignedDesignerIds?.length ? [{ _id: { $in: project.assignedDesignerIds }, role: "designer" }] : []) ];
  if (!filters.length) return [];
  const users = await UserModel.find({ active: true, deletedAt: null, $or: filters }).select("name role").session(session).lean();
  return users.map(user => ({ id: String(user._id), name: user.name, role: user.role as "site_manager" | "designer" }));
}

export const inspectionScheduleId = (projectId: string, scope?: LifecycleItemScope | null): string => scope ? `inspection-schedule:${scope.id}` : projectId;

export async function readInspectionSchedule(projectId: string, at: Date, completed: boolean, session: ClientSession, scope?: LifecycleItemScope | null) {
  const ownerChoices = await eligibleInspectionOwners(projectId, session, Boolean(scope));
  const row = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(projectId, scope)).select("+changes").session(session).lean() as ScheduleRecord | null;
  if (!row) return { schedule: null, ownerChoices };
  const { version, intervalDays, ownerId, timezone, nextTask, latestVisitId } = row;
  const obligation = scope ? await readInspectionObligation(projectId, scope, session) : null;
  const state: ProcurementInspectionSchedule["state"] = (scope ? obligation?.state === "completed" : completed) ? "completed"
    : !ownerChoices.some(owner => owner.id === ownerId) ? "reassignment_required"
    : !nextTask ? "pending_issue"
    : lcLocalDate(at, timezone) > nextTask.dueDate ? "overdue"
    : "scheduled";
  const revisions = row.changes?.slice(-30).reverse() ?? [];
  const previousOwners = revisions.length ? await UserModel.find({ _id: { $in: [...new Set(revisions.map(change => change.ownerId))] } })
    .select("name").session(session).lean() : [];
  const ownerNames = new Map(previousOwners.map(owner => [String(owner._id), owner.name]));
  const changes = revisions.map(change => ({
    version: change.version, intervalDays: change.intervalDays, ownerId: change.ownerId,
    ownerName: ownerNames.get(change.ownerId) ?? null, dueDate: change.nextTask?.dueDate ?? null,
    originalDueDate: change.nextTask?.originalDueDate ?? null, at: change.at.toISOString(), reason: change.reason
  }));
  const schedule: ProcurementInspectionSchedule = { id: row._id, ...(scope ? { scope } : {}), version, intervalDays, ownerId, timezone, nextTask: state === "completed" ? null : nextTask, latestVisitId, state, changes };
  return { schedule, ownerChoices };
}

export async function configureInspectionSchedule(projectId: string, input: {
  expectedVersion: number; intervalDays: 2 | 3; ownerId: string; reason: string;
}, actorId: string, at: Date, projectTimezone: string, session: ClientSession, scope?: LifecycleItemScope | null): Promise<void> {
  if (scope) {
    await assertInspectionScopeIndexesReady();
    const obligation = await reconcileInspectionScheduleObligation(projectId, scope, session, at);
    if (obligation.state === "completed") lcConflict("This Main Line has already been completed by the vendor and verified by the PM.");
  }
  const choices = await eligibleInspectionOwners(projectId, session, Boolean(scope));
  if (!choices.some(owner => owner.id === input.ownerId)) lcConflict("Select an active eligible inspector assigned to this project.");
  const row = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(projectId, scope)).session(session).lean() as ScheduleRecord | null;
  if ((row?.version ?? 0) !== input.expectedVersion) lcConflict("The inspection schedule changed. Refresh before updating it.");
  const { intervalDays, ownerId, reason } = input;
  const version = input.expectedVersion + 1;
  if (!row) {
    const orders = await ProjectPurchaseOrderModel.find({ projectId, approvedRevisionId: { $type: "string" }, approvedAt: { $type: "date" }, cancelledAt: null }).select("approvedRevisionId").session(session).lean();
    const active = scope ? await ProjectPurchaseOrderRevisionModel.exists({ projectId, _id: { $in: orders.map(order => order.approvedRevisionId) }, lines: { $elemMatch: { estimateId: scope.estimateId, estimateVersion: scope.estimateVersion, estimateReviewRoundId: scope.estimateReviewRoundId, sourceLineItemKey: scope.sourceLineItemKey } } }).session(session) : orders.length > 0;
    const nextTask = active ? newTask(at, intervalDays, projectTimezone) : null;
    await ProcurementInspectionScheduleModel.create([{
      _id: inspectionScheduleId(projectId, scope), ...(scope ? { projectId, scopeId: scope.id, scope } : {}), version, intervalDays, ownerId, timezone: projectTimezone, startedAt: active ? at : null, nextTask,
      changes: [{ version, intervalDays, ownerId, nextTask, actorId, at, reason }]
    }], { session });
    return;
  }
  if (scope && row.nextTask && row.ownerId !== ownerId) lcConflict("Use Reassign inspector to change the owner of an active inspection task.");
  const anchorDates = [row.lastInspectedAt, row.startedAt, row.lastReopenedAt].filter((date): date is Date => Boolean(date));
  const anchor = anchorDates.length ? new Date(Math.max(...anchorDates.map(date => new Date(date).getTime()))) : null;
  const nextTask = row.nextTask && anchor ? {
    ...row.nextTask, dueDate: lcAddDays(lcLocalDate(anchor, row.timezone), intervalDays)
  } : null;
  const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: row._id, version: row.version }, {
    $set: { version, intervalDays, ownerId, nextTask },
    $push: { changes: { version, intervalDays, ownerId, nextTask, actorId, at, reason } }
  }, { session, runValidators: true });
  if (!changed.matchedCount) lcConflict();
}

export interface InspectionIssuedSource {
  estimateId: string; estimateVersion: number; estimateReviewRoundId: string | null; sourceLineItemKeys: string[];
}
/** Do not attribute an older line merely because its source key was reused. */
export function inspectionIssuedSource(source: { estimateId: string; estimateVersion: number; estimateReviewRoundId?: string | null },
  lines: readonly { estimateId: string; estimateVersion: number; estimateReviewRoundId?: string | null; sourceLineItemKey: string }[]): InspectionIssuedSource {
  return { estimateId: source.estimateId, estimateVersion: source.estimateVersion, estimateReviewRoundId: source.estimateReviewRoundId ?? null,
    sourceLineItemKeys: lines.filter(line => line.estimateId === source.estimateId && line.estimateVersion === source.estimateVersion &&
      (line.estimateReviewRoundId ?? null) === (source.estimateReviewRoundId ?? null)).map(line => line.sourceLineItemKey) };
}

/** Start only the actual issued lines. Existing singleton schedules keep their explicit legacy semantics. */
export async function startProcurementInspectionSchedule(projectId: string, issuedAt: Date, session: ClientSession, issuedSource?: InspectionIssuedSource): Promise<void> {
  if (!session.inTransaction()) throw new Error("Starting an inspection schedule requires the issue transaction.");
  const project = await ProjectModel.findOneAndUpdate({ _id: projectId }, { $inc: { siteCompletionFenceEpoch: 1 } }, { session, timestamps: false }).select("status").lean();
  if (!project || project.status === "completed") return;
  const matching = issuedSource ? { projectId, "scope.estimateId": issuedSource.estimateId, "scope.estimateVersion": issuedSource.estimateVersion,
    "scope.estimateReviewRoundId": issuedSource.estimateReviewRoundId, "scope.sourceLineItemKey": { $in: issuedSource.sourceLineItemKeys } } : null;
  const rows = await ProcurementInspectionScheduleModel.find({ $or: [{ _id: projectId }, ...(matching ? [matching] : [])], startedAt: null }).session(session).lean() as ScheduleRecord[];
  if (rows.some(row => row.scopeId)) await assertInspectionScopeIndexesReady();
  for (const row of rows) {
    const nextTask = newTask(issuedAt, row.intervalDays, row.timezone);
    const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: row._id, version: row.version, startedAt: null }, {
      $set: { startedAt: issuedAt, nextTask }, $inc: { version: 1 }
    }, { session, runValidators: true });
    if (!changed.matchedCount) lcConflict();
  }
}

export async function completeInspectionScheduleTask(projectId: string, taskId: string, scheduleVersion: number,
  visitId: string, inspectedAt: Date, session: ClientSession, scope?: LifecycleItemScope | null) {
  if (scope && (await readInspectionObligation(projectId, scope, session)).state === "completed") lcConflict("This Main Line has already been verified complete.");
  const row = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(projectId, scope)).session(session).lean() as ScheduleRecord | null;
  if (!row?.nextTask || row.nextTask.id !== taskId || row.version !== scheduleVersion) {
    lcConflict("The outstanding inspection changed. Refresh before recording this visit.");
  }
  const anchorDates = [row.lastInspectedAt, row.startedAt, row.lastReopenedAt].filter((date): date is Date => Boolean(date));
  const anchor = anchorDates.length ? new Date(Math.max(...anchorDates.map(date => new Date(date).getTime()))) : null;
  if (!anchor || inspectedAt < anchor || (row.lastInspectedAt && inspectedAt.getTime() === anchor.getTime())) {
    lcConflict("A scheduled visit must occur after the prior inspection and on or after the schedule start.");
  }
  if (scope) await assertInspectionScopeIndexesReady();
  const choices = await eligibleInspectionOwners(projectId, session, Boolean(scope));
  if (!choices.some(owner => owner.id === row.ownerId)) lcConflict("Reassign the inspection schedule to an active eligible inspector before recording this visit.");
  const inspectionTask = { ...row.nextTask, ownerId: row.ownerId, timezone: row.timezone };
  const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: row._id, version: row.version }, {
    $set: { latestVisitId: visitId, lastInspectedAt: inspectedAt, nextTask: newTask(inspectedAt, row.intervalDays, row.timezone) },
    $inc: { version: 1 }
  }, { session, runValidators: true });
  if (!changed.matchedCount) lcConflict();
  return inspectionTask;
}

/** Mutation callers hold the project/authorization fence; reads never reconcile persisted history. */
export async function reconcileInspectionScheduleObligation(projectId: string, scope: LifecycleItemScope, session: ClientSession, at: Date): Promise<InspectionObligation> {
  if (!session.inTransaction()) throw new Error("Inspection obligation reconciliation requires a transaction.");
  await procurementItemSourceSnapshot(projectId, session, true, { allowBeforeDesignSignoff: true });
  const obligation = await readInspectionObligation(projectId, scope, session);
  const row = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(projectId, scope)).session(session).lean() as ScheduleRecord | null;
  if (!row || obligation.state === "unavailable") return obligation;
  if (obligation.state === "completed" && !row.obligationCompletedAt) {
    const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: row._id, version: row.version }, {
      $set: { obligationCompletedAt: new Date(obligation.completedAt!), completionVerificationIds: obligation.verificationIds, closedTask: row.nextTask, nextTask: null },
      $inc: { version: 1 }, $push: { obligationHistory: { action: "completed", at: new Date(obligation.completedAt!), verificationIds: obligation.verificationIds, task: row.nextTask } }
    }, { session, runValidators: true });
    if (!changed.matchedCount) lcConflict();
  } else if (obligation.state !== "completed" && (
    Boolean(row.obligationCompletedAt && (obligation.reopenedAt || row.closedTask)) ||
    Boolean(obligation.reopenedAt && new Date(obligation.reopenedAt).getTime() > Math.max(
      new Date(row.startedAt ?? 0).getTime(), new Date(row.lastInspectedAt ?? 0).getTime(), new Date(row.lastReopenedAt ?? 0).getTime()))
  )) {
    // Invalidated evidence without a new execution round restores the original overdue obligation.
    const reopenedAt = obligation.reopenedAt ? new Date(obligation.reopenedAt) : at;
    const task = obligation.reopenedAt ? newTask(reopenedAt, row.intervalDays, row.timezone) : row.closedTask!;
    const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: row._id, version: row.version }, {
      $set: { obligationCompletedAt: null, lastReopenedAt: reopenedAt, nextTask: task }, $inc: { version: 1 },
      $push: { obligationHistory: { action: "reopened", at: reopenedAt, verificationIds: [], task } }
    }, { session, runValidators: true });
    if (!changed.matchedCount) lcConflict();
  }
  return obligation;
}
