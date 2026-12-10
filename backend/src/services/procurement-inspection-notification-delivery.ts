import type { ClientSession } from "mongoose";
import type { LifecycleItemScope } from "../contracts/procurement-lifecycle.js";
import type { ProcurementNotificationFacts } from "../contracts/procurement-notifications.js";
import { lcDigest, lcLocalDate, lcConflict } from "../domain/procurement-lifecycle.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { ProcurementLifecycleNotificationModel } from "../models/ProcurementLifecycleNotification.js";
import { ProcurementLifecycleStateModel } from "../models/ProcurementLifecycleState.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";
import type { AuditService } from "./audit.service.js";
import type { LifecycleRow } from "./procurement-lifecycle/access.js";
import { readLifecycleSource } from "./procurement-lifecycle/source.js";
import { eligibleInspectionOwners, inspectionScheduleId, reconcileInspectionScheduleObligation } from "./procurement-inspection-schedule.service.js";
import { readInspectionObligation } from "./procurement-inspection-obligation.service.js";

export const INSPECTION_NOTIFICATION_KINDS = ["inspection_schedule_required", "inspection_due", "inspection_overdue", "inspection_reminder", "inspection_escalated", "inspection_reassigned"] as const;
export const isInspectionNotification = (kind: string): boolean => (INSPECTION_NOTIFICATION_KINDS as readonly string[]).includes(kind);
const facts = (dueDate: string | null, at: Date, timezone: string): ProcurementNotificationFacts => ({ dueDate, remainingPaise: null,
  daysOverdue: dueDate ? Math.max(0, Math.floor((Date.parse(`${lcLocalDate(at, timezone)}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000)) : 0, blockers: [] });

interface InspectionDelivery {
  projectId: string; scope: LifecycleItemScope; scheduleId: string; taskId: string; ownerId: string;
  kind: "inspection_reminder" | "inspection_escalated" | "inspection_reassigned";
  eventId: string; actorId: string; at: Date; dueDate: string; timezone: string;
}

async function publish(input: { projectId: string; scope: LifecycleItemScope; scheduleId: string; taskId: string | null; ownerId: string | null;
  kind: typeof INSPECTION_NOTIFICATION_KINDS[number]; key: string; actorId: string; at: Date; dueDate: string | null; timezone: string;
  title: string; message: string }, recipients: LifecycleRow[], session: ClientSession): Promise<string[]> {
  const recipientIds: string[] = [];
  for (const recipient of recipients) {
    const recipientId = String(recipient._id);
    if (recipientIds.includes(recipientId)) continue;
    recipientIds.push(recipientId);
    const localDate = lcLocalDate(input.at, input.timezone);
    const id = `proc-notification-${lcDigest([recipientId, input.projectId, input.key, input.kind, localDate])}`;
    await ProcurementLifecycleNotificationModel.updateOne({ _id: id }, { $setOnInsert: {
      _id: id, recipientId, recipientRole: recipient.role, projectId: input.projectId, entityId: input.scope.id,
      basketId: input.scope.basketId, scopeId: input.scope.id, scheduleId: input.scheduleId, taskId: input.taskId, ownerId: input.ownerId,
      conditionKey: input.key, kind: input.kind, tab: "progress", localDate, timezone: input.timezone,
      title: input.title, message: `${input.scope.itemName} · ${input.scope.roomName}: ${input.message}`,
      snapshot: facts(input.dueDate, input.at, input.timezone), createdAt: input.at, createdById: input.actorId,
      lastEvaluatedAt: input.at, resolvedAt: null
    } }, { upsert: true, session, runValidators: true });
  }
  return recipientIds;
}

/** Caller holds the project/authorization and schedule mutation fences. */
export async function deliverInspectionFollowupNotification(input: InspectionDelivery, session: ClientSession): Promise<string[]> {
  const eligible = await eligibleInspectionOwners(input.projectId, session);
  if (!eligible.some(person => person.id === input.ownerId)) lcConflict("Select an active inspector assigned to this project.");
  const owner = await UserModel.findOne({ _id: input.ownerId, active: true, deletedAt: null, role: { $in: ["site_manager", "designer"] } }).session(session).lean();
  if (!owner) lcConflict("The assigned inspector is unavailable.");
  const recipients: LifecycleRow[] = [owner];
  if (input.kind === "inspection_escalated") recipients.push(...await UserModel.find({ role: "super_admin", active: true, deletedAt: null }).session(session).lean());
  const labels = {
    inspection_reminder: ["Inspection reminder", "Procurement requested an inspection update."],
    inspection_escalated: ["Missed inspection escalated", "Procurement escalated the missed inspection. The original deadline remains unchanged."],
    inspection_reassigned: ["Inspection assigned to you", "Record the inspection by its existing deadline."]
  } as const;
  const [title, message] = labels[input.kind];
  return publish({ ...input, key: `inspection-event:${input.eventId}`, title, message }, recipients, session);
}

/** Pure validation for feed reads. Never evaluates Finance or changes an inspection task. */
export async function currentInspectionNotificationFacts(row: LifecycleRow, session: ClientSession, at: Date): Promise<ProcurementNotificationFacts | null> {
  if (!row.scopeId) return null;
  const source = await readLifecycleSource(row.projectId, session);
  const scope = source.itemScopes?.find(item => item.id === row.scopeId);
  if (!scope || !source.items.some(item => item.scopeId === scope.id)) return null;
  const obligation = await readInspectionObligation(row.projectId, scope, session);
  if (obligation.state === "completed" || obligation.state === "unavailable") return null;
  const schedule = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(row.projectId, scope)).session(session).lean();
  if (row.kind === "inspection_schedule_required") return !schedule ? facts(null, at, row.timezone) : null;
  if (!schedule?.nextTask || schedule.nextTask.id !== row.taskId || schedule.ownerId !== row.ownerId) return null;
  if (!(await eligibleInspectionOwners(row.projectId, session)).some(person => person.id === schedule.ownerId)) return null;
  const current = facts(schedule.nextTask.dueDate, at, schedule.timezone);
  if (row.kind === "inspection_due" && lcLocalDate(at, schedule.timezone) !== schedule.nextTask.dueDate) return null;
  if ((row.kind === "inspection_overdue" || row.kind === "inspection_escalated") && !current.daysOverdue) return null;
  return current;
}

/** Runs under the scheduler's project/authorization fence and reconciles only this family. */
export async function reconcileInspectionNotifications(project: LifecycleRow, session: ClientSession, at: Date, audit: AuditService): Promise<void> {
  const projectId = String(project._id);
  const source = await readLifecycleSource(projectId, session);
  const scopes = source.itemScopes?.filter(scope => source.items.some(item => item.scopeId === scope.id)) ?? [];
  const owners = await eligibleInspectionOwners(projectId, session);
  const policy = await ProcurementLifecycleStateModel.findOne({ projectId }).session(session).lean();
  for (const scope of scopes) {
    const obligation = await reconcileInspectionScheduleObligation(projectId, scope, session, at);
    if (obligation.state === "completed" || obligation.state === "unavailable") continue;
    const scheduleId = inspectionScheduleId(projectId, scope);
    const schedule = await ProcurementInspectionScheduleModel.findById(scheduleId).session(session).lean();
    if (!schedule) {
      const tasks = await ProjectWorkflowTaskModel.find({ projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null }).session(session).lean();
      const recipient = tasks.length === 1 ? await UserModel.findOne({ _id: tasks[0]!.assigneeUserId, role: "procurement", active: true, deletedAt: null }).session(session).lean() : null;
      if (recipient) await publish({ projectId, scope, scheduleId, taskId: null, ownerId: null, kind: "inspection_schedule_required", key: `inspection-setup:${scope.id}`,
        actorId: "system:procurement-lifecycle-scheduler", at, dueDate: null, timezone: policy?.policy.timezone ?? "Asia/Kolkata",
        title: "Inspection schedule required", message: "Set the inspection interval and assign a Project Manager or Designer." }, [recipient], session);
      continue;
    }
    if (!schedule.nextTask || !owners.some(owner => owner.id === schedule.ownerId)) continue;
    const today = lcLocalDate(at, schedule.timezone);
    if (today < schedule.nextTask.dueDate) continue;
    const owner = await UserModel.findOne({ _id: schedule.ownerId, active: true, deletedAt: null }).session(session).lean();
    if (!owner) continue;
    const kind = today === schedule.nextTask.dueDate ? "inspection_due" : "inspection_overdue";
    const key = `inspection-task:${scope.id}:${schedule.nextTask.id}:${schedule.ownerId}`;
    const before = await ProcurementLifecycleNotificationModel.exists({ recipientId: schedule.ownerId, projectId, conditionKey: key, kind, localDate: today }).session(session);
    const recipients = await publish({ projectId, scope, scheduleId, taskId: schedule.nextTask.id, ownerId: schedule.ownerId, kind, key,
      actorId: "system:procurement-lifecycle-scheduler", at, dueDate: schedule.nextTask.dueDate, timezone: schedule.timezone,
      title: kind === "inspection_due" ? "Inspection due today" : "Inspection overdue", message: "Record the scheduled inspection and findings." }, [owner], session);
    if (!before) await audit.appendInMongoTransaction({ actorId: "system:procurement-lifecycle-scheduler", action: "procurement_lifecycle_action_recorded", entityType: "procurement_lifecycle_notification", entityId: key,
      occurredAt: at.toISOString(), newValues: { projectId, scopeId: scope.id, taskId: schedule.nextTask.id, recipientIds: recipients, kind } }, session);
  }
  const outstanding = await ProcurementLifecycleNotificationModel.find({ projectId, kind: { $in: INSPECTION_NOTIFICATION_KINDS }, resolvedAt: null }).session(session).lean();
  for (const row of outstanding) {
    const current = await currentInspectionNotificationFacts(row, session, at);
    await ProcurementLifecycleNotificationModel.updateOne({ _id: row._id }, { $set: { lastEvaluatedAt: at, ...(current ? {} : { resolvedAt: at }) } }, { session });
  }
}
