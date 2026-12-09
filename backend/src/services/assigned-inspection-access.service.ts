import type { ClientSession } from "mongoose";
import type { PublicUser } from "./auth.service.js";
import { lcMissing } from "../domain/procurement-lifecycle.js";
import { ProcurementInspectionScheduleModel } from "../models/ProcurementInspectionSchedule.js";
import { requireLifecycleProject } from "./procurement-lifecycle/access.js";
import { resolveLifecycleItemScope } from "./procurement-lifecycle/item-scope.js";
import { eligibleInspectionOwners, inspectionScheduleId } from "./procurement-inspection-schedule.service.js";

/** Narrow inspector access never grants a project-wide PM workspace. */
export async function requireAssignedInspectionScope(actor: PublicUser, projectId: string, scopeId: string | undefined,
  session: ClientSession, mutation = false) {
  if (!scopeId || !["site_manager", "designer"].includes(actor.role)) lcMissing();
  const project = await requireLifecycleProject(actor, projectId, session, mutation, ["site_manager", "designer"]);
  const scope = await resolveLifecycleItemScope(projectId, scopeId, session, mutation);
  if (!scope) lcMissing();
  const schedule = await ProcurementInspectionScheduleModel.findById(inspectionScheduleId(projectId, scope)).session(session).lean();
  const owners = await eligibleInspectionOwners(projectId, session);
  if (!schedule || schedule.ownerId !== actor.id || !owners.some(owner => owner.id === actor.id)) lcMissing();
  return { project, scope, schedule };
}
