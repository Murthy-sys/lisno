import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { WorkingCalendarModel } from "../src/models/WorkingCalendar.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { WorkflowTimelineConfigurationModel } from "../src/models/WorkflowTimelineConfiguration.js";
import { createWorkingCalendarService, readWorkingCalendar } from "../src/services/working-calendar.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { PublicUser } from "../src/services/auth.service.js";

const admin: PublicUser = { id: "calendar-admin", name: "Calendar Admin", email: "calendar-admin@example.test", role: "super_admin" };
const manager: PublicUser = { id: "calendar-manager", name: "Calendar Manager", email: "calendar-manager@example.test", role: "site_manager" };
const at = new Date("2026-12-12T00:00:00.000Z");
const audit = createAuditService(createMemoryRepository());
const service = createWorkingCalendarService({ audit, now: () => at });
const input = { expectedVersion: 0, timezone: "Asia/Kolkata", excludedWeekdays: [6, 0], holidays: ["2027-01-01"], reason: "Calendar for next year" };
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("working-calendar-isolated");
  await Promise.all([WorkingCalendarModel, UserModel, AuthorizationCoordinationModel, AuditEventModel, WorkflowTimelineConfigurationModel].map(model => model.syncIndexes()));
}, 120_000);
afterAll(async () => replica?.stop());
beforeEach(async () => {
  vi.restoreAllMocks(); await replica.clear();
  await UserModel.create([admin, manager].map(user => ({ ...user, _id: user.id, emailNormalized: user.email, passwordHash: "fixture-only", active: true })));
});
describe("working calendar transactions", () => {
  it("reads explicit defaults without writing and restricts configuration authority", async () => {
    expect(await service.read(admin)).toMatchObject({ version: 0, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [] });
    expect(await readWorkingCalendar()).toMatchObject({ version: 0 });
    expect(await WorkingCalendarModel.countDocuments()).toBe(0);
    await expect(service.read(manager)).rejects.toMatchObject({ status: 403 });
    await expect(service.update(manager, input)).rejects.toMatchObject({ status: 403 });
    await UserModel.updateOne({ _id: admin.id }, { $set: { active: false } });
    await expect(service.update(admin, input)).rejects.toMatchObject({ status: 403 });
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });
  it("uses an independent revision/audit and rejects stale saves", async () => {
    const value = await service.update(admin, input);
    expect(value).toMatchObject({ version: 1, excludedWeekdays: [0, 6], updatedById: admin.id, updatedAt: at.toISOString() });
    expect(await WorkflowTimelineConfigurationModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.findOne().lean()).toMatchObject({ actorId: admin.id, action: "working_calendar_updated", entityType: "working_calendar", reason: input.reason });
    await expect(service.update(admin, input)).rejects.toMatchObject({ status: 409 });
    expect(await AuditEventModel.countDocuments()).toBe(1);
  });
  it("allows only one concurrent revision and rolls back failed audit writes", async () => {
    const results = await Promise.allSettled([service.update(admin, input), service.update(admin, { ...input, holidays: ["2027-01-02"] })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(await AuditEventModel.countDocuments()).toBe(1);
    vi.spyOn(audit, "appendInMongoTransaction").mockRejectedValueOnce(new Error("Audit unavailable"));
    await expect(service.update(admin, { ...input, expectedVersion: 1 })).rejects.toThrow("Audit unavailable");
    expect((await readWorkingCalendar()).version).toBe(1);
    expect(await AuditEventModel.countDocuments()).toBe(1);
  });
});
