import type { ClientSession } from "mongoose";
import type { PMWorkingCalendar } from "../contracts/project-manager-workflow.js";
import { defaultWorkingCalendar, updateWorkingCalendarSchema } from "../domain/project-manager/working-calendar.js";
import { WorkingCalendarModel } from "../models/WorkingCalendar.js";
import { UserModel } from "../models/User.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { ApiError } from "../middleware/errors.js";
import type { PublicUser } from "./auth.service.js";
import { pmTransaction, type PMDependencies } from "./project-manager/common.js";

export { updateWorkingCalendarSchema } from "../domain/project-manager/working-calendar.js";
export async function readWorkingCalendar(session?: ClientSession): Promise<PMWorkingCalendar> {
  const row = await WorkingCalendarModel.findById("organization").session(session ?? null).lean();
  return row ? { version: row.version, timezone: row.timezone, excludedWeekdays: [...row.excludedWeekdays], holidays: [...row.holidays], updatedAt: row.updatedAt, updatedById: row.updatedById } : defaultWorkingCalendar();
}
async function requireAdministrator(actor: PublicUser, session?: ClientSession) {
  if (actor.role !== "super_admin" || !await UserModel.exists({ _id: actor.id, role: "super_admin", active: true, deletedAt: null }).session(session ?? null)) {
    throw new ApiError(403, "FORBIDDEN", "Working calendar configuration requires an active Super Admin.");
  }
}
export function createWorkingCalendarService(deps: PMDependencies) {
  const now = deps.now ?? (() => new Date());
  return {
    async read(actor: PublicUser) { await requireAdministrator(actor); return readWorkingCalendar(); },
    async update(actor: PublicUser, input: unknown): Promise<PMWorkingCalendar> {
      const parsed = updateWorkingCalendarSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Use valid calendar settings and a reason for the change.");
      const fields = parsed.data;
      return pmTransaction(async session => {
        await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: now() } }, { upsert: true, session });
        await requireAdministrator(actor, session);
        const previous = await readWorkingCalendar(session);
        if (previous.version !== fields.expectedVersion) throw new ApiError(409, "WORKING_CALENDAR_CONFLICT", "The calendar changed. Refresh before saving.");
        const result: PMWorkingCalendar = {
          version: previous.version + 1, timezone: fields.timezone, excludedWeekdays: [...fields.excludedWeekdays].sort((a, b) => a - b),
          holidays: [...fields.holidays].sort(), updatedAt: now().toISOString(), updatedById: actor.id
        };
        if (!previous.version) await WorkingCalendarModel.create([{ _id: "organization", ...result }], { session });
        else {
          const changed = await WorkingCalendarModel.updateOne({ _id: "organization", version: fields.expectedVersion }, { $set: result }, { session });
          if (changed.matchedCount !== 1) throw new ApiError(409, "WORKING_CALENDAR_CONFLICT", "The calendar changed. Refresh before saving.");
        }
        await deps.audit.appendInMongoTransaction({ actorId: actor.id, action: "working_calendar_updated", entityType: "working_calendar", entityId: "organization",
          occurredAt: result.updatedAt!, reason: fields.reason,
          oldValues: { ...previous }, newValues: { ...result } }, session);
        return result;
      });
    }
  };
}
