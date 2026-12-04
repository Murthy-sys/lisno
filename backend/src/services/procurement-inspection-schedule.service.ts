import type { ClientSession } from "mongoose";
import type { ProcurementInspectionSchedule } from "../contracts/procurement-inspections.js";
import { lcAddDays, lcConflict, lcLocalDate, lcNewId } from "../domain/procurement-lifecycle.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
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
  version: number;
  intervalDays: 2 | 3;
  ownerId: string;
  timezone: string;
  startedAt: Date | null;
  lastInspectedAt: Date | null;
  latestVisitId: string | null;
  nextTask: OpenTask | null;
  changes?: ScheduleChange[];
}

function newTask(from: Date, intervalDays: 2 | 3, timezone: string): OpenTask {
  const dueDate = lcAddDays(lcLocalDate(from, timezone), intervalDays);
  return { id: lcNewId("inspection-task"), dueDate, originalDueDate: dueDate };
}

export async function eligibleInspectionOwners(projectId: string, session: ClientSession): Promise<{ id: string; name: string }[]> {
  const assignments = await ProjectWorkflowTaskModel.find({ projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null })
    .limit(2).select("assigneeUserId").session(session).lean();
  if (assignments.length !== 1 || !assignments[0]?.assigneeUserId) return [];
  const user = await UserModel.findOne({ _id: assignments[0].assigneeUserId, active: true, deletedAt: null, role: "procurement" })
    .select("name").session(session).lean();
  return user ? [{ id: String(user._id), name: user.name }] : [];
}

export async function readInspectionSchedule(projectId: string, at: Date, completed: boolean, session: ClientSession) {
  const ownerChoices = await eligibleInspectionOwners(projectId, session);
  const row = await ProcurementInspectionScheduleModel.findById(projectId).select("+changes").session(session).lean() as ScheduleRecord | null;
  if (!row) return { schedule: null, ownerChoices };
  const { version, intervalDays, ownerId, timezone, nextTask, latestVisitId } = row;
  const state: ProcurementInspectionSchedule["state"] = completed ? "completed"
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
  const schedule: ProcurementInspectionSchedule = { version, intervalDays, ownerId, timezone, nextTask, latestVisitId, state, changes };
  return { schedule, ownerChoices };
}

export async function configureInspectionSchedule(projectId: string, input: {
  expectedVersion: number; intervalDays: 2 | 3; ownerId: string; reason: string;
}, actorId: string, at: Date, projectTimezone: string, session: ClientSession): Promise<void> {
  const choices = await eligibleInspectionOwners(projectId, session);
  if (!choices.some(owner => owner.id === input.ownerId)) lcConflict("Assign an active Procurement owner for this project.");
  const row = await ProcurementInspectionScheduleModel.findById(projectId).session(session).lean() as ScheduleRecord | null;
  if ((row?.version ?? 0) !== input.expectedVersion) lcConflict("The inspection schedule changed. Refresh before updating it.");
  const { intervalDays, ownerId, reason } = input;
  const version = input.expectedVersion + 1;
  if (!row) {
    const active = await ProjectPurchaseOrderModel.exists({ projectId, approvedRevisionId: { $type: "string" }, approvedAt: { $type: "date" }, cancelledAt: null }).session(session);
    const nextTask = active ? newTask(at, intervalDays, projectTimezone) : null;
    await ProcurementInspectionScheduleModel.create([{
      _id: projectId, version, intervalDays, ownerId, timezone: projectTimezone, startedAt: active ? at : null, nextTask,
      changes: [{ version, intervalDays, ownerId, nextTask, actorId, at, reason }]
    }], { session });
    return;
  }
  const anchor = row.lastInspectedAt ?? row.startedAt;
  const nextTask = row.nextTask && anchor ? {
    ...row.nextTask, dueDate: lcAddDays(lcLocalDate(anchor, row.timezone), intervalDays)
  } : null;
  const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: projectId, version: row.version }, {
    $set: { version, intervalDays, ownerId, nextTask },
    $push: { changes: { version, intervalDays, ownerId, nextTask, actorId, at, reason } }
  }, { session, runValidators: true });
  if (!changed.matchedCount) lcConflict();
}

/** Use the same project write fence as schedule configuration, including before the schedule exists. */
export async function startProcurementInspectionSchedule(projectId: string, issuedAt: Date, session: ClientSession): Promise<void> {
  if (!session.inTransaction()) throw new Error("Starting an inspection schedule requires the issue transaction.");
  const project = await ProjectModel.findOneAndUpdate({ _id: projectId }, { $inc: { siteCompletionFenceEpoch: 1 } }, { session, timestamps: false }).select("status").lean();
  if (!project || project.status === "completed") return;
  const row = await ProcurementInspectionScheduleModel.findById(projectId).session(session).lean() as ScheduleRecord | null;
  if (!row || row.startedAt) return;
  const nextTask = newTask(issuedAt, row.intervalDays, row.timezone);
  const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: projectId, version: row.version, startedAt: null }, {
    $set: { startedAt: issuedAt, nextTask }, $inc: { version: 1 }
  }, { session, runValidators: true });
  if (!changed.matchedCount) lcConflict();
}

export async function completeInspectionScheduleTask(projectId: string, taskId: string, scheduleVersion: number,
  visitId: string, inspectedAt: Date, session: ClientSession) {
  const row = await ProcurementInspectionScheduleModel.findById(projectId).session(session).lean() as ScheduleRecord | null;
  if (!row?.nextTask || row.nextTask.id !== taskId || row.version !== scheduleVersion) {
    lcConflict("The outstanding inspection changed. Refresh before recording this visit.");
  }
  const anchor = row.lastInspectedAt ?? row.startedAt;
  if (!anchor || inspectedAt < anchor || (row.lastInspectedAt && inspectedAt.getTime() === anchor.getTime())) {
    lcConflict("A scheduled visit must occur after the prior inspection and on or after the schedule start.");
  }
  const choices = await eligibleInspectionOwners(projectId, session);
  if (!choices.some(owner => owner.id === row.ownerId)) lcConflict("Reassign the inspection schedule to an active Procurement owner before recording this visit.");
  const inspectionTask = { ...row.nextTask, ownerId: row.ownerId, timezone: row.timezone };
  const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: projectId, version: row.version }, {
    $set: { latestVisitId: visitId, lastInspectedAt: inspectedAt, nextTask: newTask(inspectedAt, row.intervalDays, row.timezone) },
    $inc: { version: 1 }
  }, { session, runValidators: true });
  if (!changed.matchedCount) lcConflict();
  return inspectionTask;
}
