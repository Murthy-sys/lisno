import type { PublicUser } from "./auth.service.js";
import type { ProjectWorkflowTaskDto } from "./project-workflow.service.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { eligibleInspectionOwners, readInspectionSchedule } from "./procurement-inspection-schedule.service.js";
import { readLifecycleSource } from "./procurement-lifecycle/source.js";
import { lcTransaction } from "./procurement-lifecycle/transaction.js";

/** A read-only queue projection. Scheduled occurrences never become generic workflow/KPI records. */
export async function listScheduledInspectionTasks(actor: PublicUser): Promise<ProjectWorkflowTaskDto[]> {
  if (actor.role !== "site_manager" && actor.role !== "designer") return [];
  const inspectorRole = actor.role;
  return lcTransaction(async session => {
    const user = await UserModel.findOne({ _id: actor.id, role: inspectorRole, active: true, deletedAt: null }).session(session).lean();
    if (!user) return [];
    const schedules = await ProcurementInspectionScheduleModel.find({ ownerId: actor.id }).select("+changes").session(session).lean();
    const ids = [...new Set(schedules.map(row => String(row.projectId ?? row._id)))];
    const projects = await ProjectModel.find({ _id: { $in: ids } }).session(session).lean();
    const result: ProjectWorkflowTaskDto[] = [];
    for (const schedule of schedules) {
      const projectId = String(schedule.projectId ?? schedule._id);
      const project = projects.find(row => String(row._id) === projectId);
      if (!project || !schedule.startedAt || actor.role === "designer" && !schedule.scopeId) continue;
      const owners = await eligibleInspectionOwners(projectId, session);
      if (!owners.some(owner => owner.id === actor.id)) continue;
      const source = await readLifecycleSource(projectId, session);
      if (!source.estimateId) continue;
      const scope = schedule.scopeId ? source.itemScopes?.find(item => item.id === schedule.scopeId) : null;
      if (schedule.scopeId && (!scope || !source.items.some(item => item.scopeId === scope.id))) continue;
      const current = await readInspectionSchedule(projectId, new Date(), project.status === "completed", session, scope);
      const task = current.schedule?.nextTask;
      if (!task || current.schedule?.state === "completed" || current.schedule?.state === "reassignment_required") continue;
      const openedAt = new Date(schedule.lastInspectedAt ?? schedule.startedAt);
      const lastChange = schedule.changes?.at(-1)?.at;
      const updatedAt = lastChange && new Date(lastChange) > openedAt ? new Date(lastChange) : openedAt;
      result.push({ id: task.id, projectId, projectName: String(project.name),
        completionAuthority: project.completionAuthority ?? "legacy_staff", estimateId: source.estimateId,
        kind: "scheduled_inspection", title: scope ? `Inspection · ${scope.itemName} · ${scope.roomName}` : "Scheduled site inspection (project)", description: "Record the physical site inspection and findings.",
        assigneeRole: actor.role, assignedWorker: { id: actor.id, name: user.name, email: user.email, role: inspectorRole, active: true },
        sourceSectionId: scope?.basketId ?? null, roomName: scope?.roomName ?? null, status: "pending", progress: 0, version: schedule.version,
        openedAt: openedAt.toISOString(), updatedAt: updatedAt.toISOString(),
        inspection: { ...(scope ? { scopeId: scope.id, scheduleId: String(schedule._id), itemName: scope.itemName, roomName: scope.roomName } : {}), dueDate: task.dueDate, originalDueDate: task.originalDueDate } });
    }
    return result;
  });
}
