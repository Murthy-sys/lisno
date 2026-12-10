import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { lifecycleActor, lifecycleAt, seedLifecycleFixture } from "./fixtures/procurement-lifecycle.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProcurementLifecycleService } from "../src/services/procurement-lifecycle.service.js";
import { createProcurementLifecycleScheduler } from "../src/services/procurement-lifecycle-scheduler.service.js";
import { createProcurementLifecycleNotificationsService } from "../src/services/procurement-lifecycle-notifications.service.js";
import { deliverInspectionFollowupNotification } from "../src/services/procurement-inspection-notification-delivery.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { ProcurementInspectionScheduleModel } from "../src/models/ProcurementInspectionSchedule.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProcurementLifecycleNotificationModel } from "../src/models/ProcurementLifecycleNotification.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let at = new Date(lifecycleAt);
const deps = { audit: createAuditService(createMemoryRepository()), now: () => at };
const lifecycle = createProcurementLifecycleService(deps);
const feed = createProcurementLifecycleNotificationsService({ now: () => at });
beforeAll(async () => { replica = await startMongoReplicaSet("inspection-reminders"); for (const model of [ProcurementInspectionScheduleModel, ProcurementInspectionVisitModel, ProcurementLifecycleNotificationModel]) await model.syncIndexes(); }, 120000);
beforeEach(async () => { await replica.clear(); at = new Date(lifecycleAt); });
afterAll(async () => { await replica?.stop(); });
async function fixture(suffix = "a") {
  const f = await seedLifecycleFixture(suffix);
  const summary = await lifecycle.get(f.buyer, f.projectId);
  const scope = summary.source.itemScopes![0]!;
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: {
    estimateId: scope.estimateId, estimateVersion: scope.estimateVersion, estimateReviewRoundId: scope.estimateReviewRoundId,
    "lines.$[].estimateId": scope.estimateId, "lines.$[].estimateVersion": scope.estimateVersion, "lines.$[].estimateReviewRoundId": scope.estimateReviewRoundId
  } });
  const scheduleId = `inspection-schedule:${scope.id}`;
  await ProcurementInspectionScheduleModel.create({ _id: scheduleId, projectId: f.projectId, scopeId: scope.id, scope, version: 1, intervalDays: 2,
    ownerId: f.manager.id, timezone: "Asia/Kolkata", startedAt: at, nextTask: { id: `task-${suffix}`, dueDate: "2026-11-29", originalDueDate: "2026-11-29" }, changes: [] });
  return { ...f, scope, scheduleId, taskId: `task-${suffix}` };
}

describe("Main Line inspector notification delivery", () => {
  it("delivers once on the local due day and once per overdue day without a catch-up storm", async () => {
    const f = await fixture();
    at = new Date("2026-11-28T18:29:59Z");
    await createProcurementLifecycleScheduler(deps).runOnce();
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ recipientId: f.manager.id })).toBe(0);
    const setup = await ProcurementLifecycleNotificationModel.find({ kind: "inspection_schedule_required" }).lean();
    expect(setup).toHaveLength(2);
    expect(setup.every(row => row.recipientId === f.buyer.id && row.scopeId !== f.scope.id)).toBe(true);
    at = new Date("2026-11-28T18:30:00Z");
    await createProcurementLifecycleScheduler(deps).runOnce();
    await createProcurementLifecycleScheduler(deps).runOnce();
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ recipientId: f.manager.id, kind: "inspection_due" })).toBe(1);
    at = new Date("2026-12-03T06:00:00Z");
    await createProcurementLifecycleScheduler(deps).runOnce();
    const rows = await ProcurementLifecycleNotificationModel.find({ recipientId: f.manager.id }).lean();
    expect(rows.map(row => row.localDate).sort()).toEqual(["2026-11-29", "2026-12-03"]);
    expect(rows.every(row => row.scopeId === f.scope.id && row.snapshot.remainingPaise === null)).toBe(true);
  });

  it("keeps manual escalation active through scheduler sweeps and gives every active admin a separate notification", async () => {
    const f = await fixture(); at = new Date("2026-11-30T06:00:00Z");
    const admins = [lifecycleActor("admin-one", "super_admin"), lifecycleActor("admin-two", "super_admin")];
    for (const admin of admins) await UserModel.collection.insertOne({ _id: admin.id, ...admin, active: true } as any);
    await UserModel.collection.insertOne({ _id: "inactive-admin", role: "super_admin", active: false } as any);
    const input = { projectId: f.projectId, scope: f.scope, scheduleId: f.scheduleId, taskId: f.taskId, ownerId: f.manager.id,
      kind: "inspection_escalated" as const, eventId: "escalation-one", actorId: f.buyer.id, at, dueDate: "2026-11-29", timezone: "Asia/Kolkata" };
    await lcTransaction(session => deliverInspectionFollowupNotification(input, session));
    await lcTransaction(session => deliverInspectionFollowupNotification(input, session));
    await createProcurementLifecycleScheduler(deps).runOnce();
    const rows = await ProcurementLifecycleNotificationModel.find({ kind: "inspection_escalated" }).lean();
    expect(rows).toHaveLength(3); expect(rows.every(row => row.resolvedAt === null)).toBe(true);
    expect(rows.map(row => row.recipientId).sort()).toEqual([f.manager.id, ...admins.map(admin => admin.id)].sort());
    const managerPage = await feed.list(f.manager);
    expect(managerPage.items.some(row => row.kind === "inspection_escalated" && row.status === "active")).toBe(true);
    expect(managerPage.items.every(row => row.deepLink.startsWith(`/projects/${f.projectId}/inspections?`))).toBe(true);
    const adminPage = await feed.list(admins[0]!);
    const alert = adminPage.items.find(row => row.kind === "inspection_escalated")!;
    await expect(feed.read(admins[1]!, alert.id)).rejects.toMatchObject({ status: 404 });
  });

  it("limits Designer reads to owned assigned inspection scopes and removes former owner access", async () => {
    const f = await fixture(); const other = await fixture("b");
    const designer = lifecycleActor("designer-a", "designer");
    await UserModel.collection.insertOne({ _id: designer.id, ...designer, active: true } as any);
    await ProjectModel.updateOne({ _id: f.projectId }, { $set: { assignedDesignerIds: [designer.id] } });
    await ProcurementInspectionScheduleModel.updateOne({ _id: f.scheduleId }, { $set: { ownerId: designer.id } });
    at = new Date("2026-11-30T06:00:00Z");
    await createProcurementLifecycleScheduler(deps).runOnce();
    await ProcurementLifecycleNotificationModel.collection.insertOne({ _id: "forged-financial-recipient", recipientId: designer.id, recipientRole: "designer",
      projectId: f.projectId, scopeId: f.scope.id, kind: "payment_overdue", snapshot: { remainingPaise: 99999 }, readAt: null, createdAt: at } as any);
    const page = await feed.list(designer);
    expect(page.items).toHaveLength(1); expect(page.items[0]).toMatchObject({ projectId: f.projectId, kind: "inspection_overdue", snapshot: { remainingPaise: null } });
    expect(page.health.backlog).toBe(0);
    await expect(feed.list(designer, { projectId: other.projectId })).rejects.toMatchObject({ status: 404 });
    expect((await feed.list(f.manager)).items).toEqual([]);
    await ProcurementInspectionScheduleModel.updateOne({ _id: f.scheduleId }, { $set: { ownerId: f.manager.id } });
    expect((await feed.list(designer)).items).toEqual([]);
    await expect(feed.read(designer, page.items[0]!.id)).rejects.toMatchObject({ status: 404 });
  });
});
