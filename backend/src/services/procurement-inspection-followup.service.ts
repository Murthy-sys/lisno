import type { ClientSession } from "mongoose";
import type { InspectionFollowupEvent } from "../contracts/procurement-inspections.js";
import { procurementInspectionFollowupSchema } from "../domain/procurement-inspections.js";
import { assertInspectionScopeIndexesReady } from "../domain/procurement-inspection-scope-index.js";
import { lcConflict, lcDigest, lcLocalDate, lcParse } from "../domain/procurement-lifecycle.js";
import { ProcurementInspectionFollowupEventModel } from "../models/ProcurementInspectionFollowupEvent.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import type { PublicUser } from "./auth.service.js";
import { resolveLifecycleItemScope } from "./procurement-lifecycle/item-scope.js";
import { assertLifecycleSource, readLifecycleSource } from "./procurement-lifecycle/source.js";
import { lcRunCommand, type LifecycleDependencies } from "./procurement-lifecycle/transaction.js";
import { eligibleInspectionOwners, inspectionScheduleId, reconcileInspectionScheduleObligation } from "./procurement-inspection-schedule.service.js";
import { deliverInspectionFollowupNotification } from "./procurement-inspection-notification-delivery.js";

export async function inspectionFollowupHistory(projectId: string, scopeId: string, session: ClientSession): Promise<InspectionFollowupEvent[]> {
  const rows = await ProcurementInspectionFollowupEventModel.find({ projectId, scopeId }).sort({ at: -1, _id: -1 }).limit(30).session(session).lean();
  return rows.map(row => ({ id: String(row._id), action: row.action, taskId: row.taskId, actorId: row.actorId, actorName: row.actorName,
    at: row.at.toISOString(), reason: row.reason ?? null, recipientIds: row.recipientIds, previousOwnerId: row.previousOwnerId ?? null,
    ownerId: row.ownerId, dueDate: row.dueDate, originalDueDate: row.originalDueDate }));
}
export function createProcurementInspectionFollowupService(deps: LifecycleDependencies) {
  const now = deps.now ?? (() => new Date());
  return {
    async command(actor: PublicUser, projectId: string, action: "remind" | "escalate" | "reassign", value: unknown): Promise<{ id: string }> {
      const input = lcParse(procurementInspectionFollowupSchema, { ...(value as Record<string, unknown>), action });
      return lcRunCommand(deps, actor, projectId, input, `inspection.${action}`, ["procurement"], async session => {
        const scope = (await resolveLifecycleItemScope(projectId, input.scopeId, session, true))!;
        await assertInspectionScopeIndexesReady();
        const source = await readLifecycleSource(projectId, session); assertLifecycleSource(source, input.sourceDigest);
        const at = now();
        const obligation = await reconcileInspectionScheduleObligation(projectId, scope, session, at);
        if (obligation.state !== "required") lcConflict("This Main Line has no active inspection obligation.");
        const scheduleId = inspectionScheduleId(projectId, scope);
        const row = await ProcurementInspectionScheduleModel.findById(scheduleId).session(session).lean();
        if (!row?.nextTask || row.nextTask.id !== input.taskId || row.version !== input.expectedVersion) lcConflict("The inspection task changed. Refresh before continuing.");
        const choices = await eligibleInspectionOwners(projectId, session);
        const ownerId = input.action === "reassign" ? input.ownerId : row.ownerId;
        if (!choices.some(owner => owner.id === ownerId)) lcConflict("Choose an active inspector assigned to this project.");
        if (input.action === "reassign" && ownerId === row.ownerId) lcConflict("Choose a different inspector.");
        const localDate = lcLocalDate(at, row.timezone);
        if (input.action === "escalate" && localDate <= row.nextTask.dueDate) lcConflict("Escalation is available immediately after the inspection deadline is missed.");
        const id = `inspection-followup-${lcDigest([projectId, scope.id, input.taskId, ownerId, input.action, input.action === "remind" ? localDate : input.action === "reassign" ? input.idempotencyKey : "once"])}`;
        if (await ProcurementInspectionFollowupEventModel.exists({ _id: id }).session(session)) lcConflict(input.action === "remind" ? "This inspector has already been reminded today." : "This inspection has already been escalated for this inspector.");
        const changed = await ProcurementInspectionScheduleModel.updateOne({ _id: scheduleId, version: input.expectedVersion, "nextTask.id": input.taskId }, {
          ...(input.action === "reassign" ? { $set: { ownerId }, $push: { changes: { version: row.version + 1, intervalDays: row.intervalDays, ownerId, nextTask: row.nextTask, actorId: actor.id, at, reason: input.reason } } } : {}),
          $inc: { version: 1 }
        }, { session, runValidators: true });
        if (!changed.matchedCount) lcConflict();
        const recipientIds = await deliverInspectionFollowupNotification({ projectId, scope, scheduleId, taskId: input.taskId, ownerId,
          kind: input.action === "remind" ? "inspection_reminder" : input.action === "escalate" ? "inspection_escalated" : "inspection_reassigned",
          eventId: id, actorId: actor.id, at, dueDate: row.nextTask.dueDate, timezone: row.timezone }, session);
        await ProcurementInspectionFollowupEventModel.create([{ _id: id, projectId, scopeId: scope.id, scheduleId, taskId: input.taskId,
          action: input.action, actorId: actor.id, actorName: actor.name, at, localDate, reason: "reason" in input ? input.reason : null,
          recipientIds, previousOwnerId: input.action === "reassign" ? row.ownerId : null, ownerId, dueDate: row.nextTask.dueDate, originalDueDate: row.nextTask.originalDueDate }], { session });
        return { id };
      }, { entityId: `inspection-schedule:${input.scopeId}`, reason: "reason" in input ? input.reason : null, requestScope: input.scopeId });
    }
  };
}
