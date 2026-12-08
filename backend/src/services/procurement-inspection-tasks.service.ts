import type { PublicUser } from "./auth.service.js";
import type { ProjectWorkflowTaskDto } from "./project-workflow.service.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { resolveProjectManagerAssignments } from "./project-manager-assignment.service.js";
import { readLifecycleSource } from "./procurement-lifecycle/source.js";
import { lcTransaction } from "./procurement-lifecycle/transaction.js";

/** A read-only queue projection. Scheduled occurrences never become generic workflow/KPI records. */
export async function listScheduledInspectionTasks(actor: PublicUser): Promise<ProjectWorkflowTaskDto[]> {
  if (actor.role !== "site_manager") return [];
  return lcTransaction(async session => {
    const user = await UserModel.findOne({ _id: actor.id, role: "site_manager", active: true, deletedAt: null }).session(session).lean();
    if (!user) return [];
    const schedules = await ProcurementInspectionScheduleModel.find({ ownerId: actor.id, nextTask: { $ne: null } }).select("+changes").session(session).lean();
    const ids = schedules.map(row => String(row._id));
    const assignments = await resolveProjectManagerAssignments(ids, session);
    const projects = await ProjectModel.find({ _id: { $in: ids }, status: { $ne: "completed" } }).session(session).lean();
    const result: ProjectWorkflowTaskDto[] = [];
    for (const schedule of schedules) {
      const projectId = String(schedule._id);
      const assignment = assignments.get(projectId);
      const project = projects.find(row => String(row._id) === projectId);
      if (!project || assignment?.state !== "assigned" || assignment.ownerId !== actor.id || !schedule.startedAt) continue;
      const source = await readLifecycleSource(projectId, session);
      if (!source.estimateId) continue;
      const openedAt = new Date(schedule.lastInspectedAt ?? schedule.startedAt);
      const lastChange = schedule.changes?.at(-1)?.at;
      const updatedAt = lastChange && new Date(lastChange) > openedAt ? new Date(lastChange) : openedAt;
      result.push({ id: schedule.nextTask.id, projectId, projectName: String(project.name),
        completionAuthority: project.completionAuthority ?? "legacy_staff", estimateId: source.estimateId,
        kind: "scheduled_inspection", title: "Scheduled site inspection", description: "Record the physical site inspection and findings.",
        assigneeRole: "site_manager", assignedWorker: { id: actor.id, name: user.name, email: user.email, role: "site_manager", active: true },
        sourceSectionId: null, roomName: null, status: "pending", progress: 0, version: schedule.version,
        openedAt: openedAt.toISOString(), updatedAt: updatedAt.toISOString(),
        inspection: { dueDate: schedule.nextTask.dueDate, originalDueDate: schedule.nextTask.originalDueDate } });
    }
    return result;
  });
}
