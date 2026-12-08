import { createProjectWorkflowService } from "../src/services/project-workflow.service.js";
import { UserModel } from "../src/models/User.js";
import { listScheduledInspectionTasks } from "../src/services/procurement-inspection-tasks.service.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { lifecycleAt, seedLifecycleFixture } from "./fixtures/procurement-lifecycle.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProcurementLifecycleService } from "../src/services/procurement-lifecycle.service.js";
import { createProcurementProgressService } from "../src/services/procurement-progress.service.js";
import { createProcurementInspectionsService, readInspectionReadiness } from "../src/services/procurement-inspections.service.js";
import { startProcurementInspectionSchedule } from "../src/services/procurement-inspection-schedule.service.js";
import { createLifecycleFindingBridge } from "../src/services/procurement-lifecycle/findings-bridge.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { ProcurementInspectionPlanModel } from "../src/models/ProcurementInspectionPlan.js";
import { ProcurementInspectionScheduleModel } from "../src/models/ProcurementInspectionSchedule.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { ProcurementLifecycleStateModel } from "../src/models/ProcurementLifecycleState.js";
import { ProcurementLifecycleCommandModel } from "../src/models/ProcurementLifecycleCommand.js";
import { ProcurementReviewRoundModel } from "../src/models/ProcurementReviewRound.js";
import { ProcurementFindingModel } from "../src/models/ProcurementFinding.js";
import { ProjectSnagModel } from "../src/models/ProjectSnag.js";
import { ProjectManagerEventModel } from "../src/models/ProjectManagerEvent.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import type { ProcurementInspectionPage } from "../src/contracts/procurement-inspections.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let at = lifecycleAt; let serial = 0;
const random = vi.fn(() => 0.5);
const deps = { audit: createAuditService(createMemoryRepository()), now: () => at };
const lifecycle = createProcurementLifecycleService(deps);
const service = createProcurementInspectionsService({ ...deps, random, createFindingInSession: createLifecycleFindingBridge(deps) });
const key = () => `inspection-test-command-${++serial}`;
const windows = [
  { id: "morning", startsAt: "2026-11-27T07:00:00.000Z", endsAt: "2026-11-27T08:00:00.000Z" },
  { id: "afternoon", startsAt: "2026-11-27T09:00:00.000Z", endsAt: "2026-11-27T10:00:00.000Z" },
  { id: "evening", startsAt: "2026-11-27T11:00:00.000Z", endsAt: "2026-11-27T12:00:00.000Z" }
];
async function setup(count: 2 | 3 = 2) {
  const fixture = await seedLifecycleFixture();
  const summary = await lifecycle.get(fixture.buyer, fixture.projectId);
  await lifecycle.setup(fixture.buyer, fixture.projectId, { expectedVersion: 0, sourceDigest: summary.sourceDigest, idempotencyKey: key(), policy: { timezone: "Asia/Kolkata", reviewIntervalDays: 7, inspectionCount: 2 }, reason: "Start project inspections" });
  const planInput = { expectedVersion: 0, sourceDigest: summary.sourceDigest, idempotencyKey: key(), count, windows: windows.slice(0, count), reason: "Inspect staged one-day work" };
  const page = await service.plan(fixture.buyer, fixture.projectId, planInput);
  return { ...fixture, page, planInput, itemIds: summary.source.items.map(item => item.id) };
}
const visitInput = (page: ProcurementInspectionPage, slotId: string | null, itemIds: string[], extra: Record<string, unknown> = {}) => ({ expectedVersion: page.plan!.version, sourceDigest: page.sourceDigest, idempotencyKey: key(), visitId: `visit-${serial}`, slotId, inspectedAt: at.toISOString(), itemIds, notes: `Physical visit ${serial}: inspected fitting and clearances`, ...extra });
beforeAll(async () => {
  replica = await startMongoReplicaSet("procurement-inspection-regression");
  for (const model of [ProcurementInspectionPlanModel, ProcurementInspectionScheduleModel, ProcurementInspectionVisitModel, ProcurementLifecycleStateModel, ProcurementLifecycleCommandModel, ProcurementReviewRoundModel, ProcurementFindingModel, ProjectSnagModel, ProjectManagerEventModel, AuditEventModel, ProcurementLifecycleEvidenceModel]) await model.syncIndexes();
}, 120000);
beforeEach(async () => { await replica.clear(); at = new Date(lifecycleAt); serial = 0; random.mockClear(); });
afterAll(async () => { await replica?.stop(); });

describe("project-wide physical inspections", () => {
  it("persists randomness across retries and reasoned unchanged-window plans", async () => {
    const f = await setup(); expect(random).toHaveBeenCalledTimes(2);
    expect(f.page.plan!.slots.map(slot => slot.plannedAt)).toEqual(["2026-11-27T07:30:00.000Z", "2026-11-27T09:30:00.000Z"]);
    expect(await service.plan(f.buyer, f.projectId, f.planInput)).toEqual(f.page); expect(random).toHaveBeenCalledTimes(2);
    const again = await service.plan(f.buyer, f.projectId, { ...f.planInput, expectedVersion: 1, idempotencyKey: key(), reason: "Confirm original planned windows" });
    expect(again.plan!.slots).toEqual(f.page.plan!.slots); expect(random).toHaveBeenCalledTimes(2);
    expect((await ProcurementInspectionPlanModel.findOne({ projectId: f.projectId }).lean())!.revisions).toHaveLength(2);
    await expect(service.plan(f.buyer, f.projectId, { ...f.planInput, expectedVersion: 2, idempotencyKey: key(), windows: windows.slice(0, 2).map(window => ({ ...window, id: `renamed-${window.id}` })), reason: "Try to regenerate original deadlines" })).rejects.toMatchObject({ status: 409 });
  });

  it("counts multi-item visits once and requires all three planned slots despite additional visits", async () => {
    const f = await setup(3); expect((await ProcurementLifecycleStateModel.findById(f.projectId).lean())!.policy.inspectionCount).toBe(3);
    at = new Date("2026-11-27T07:20:00Z"); const first = await service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds)); expect(first.items).toHaveLength(3);
    at = new Date("2026-11-27T09:20:00Z"); await service.record(f.buyer, f.projectId, visitInput(f.page, "afternoon", f.itemIds));
    at = new Date("2026-11-27T10:20:00Z"); await service.record(f.buyer, f.projectId, visitInput(f.page, null, [f.itemIds[0]!]));
    expect((await service.list(f.buyer, f.projectId)).completedCount).toBe(2);
    expect(await lcTransaction(s => readInspectionReadiness(f.projectId, s, at))).toMatchObject({ ready: false, blockers: [expect.objectContaining({ code: "INSPECTION_REQUIRED", entityId: "evening" })] });
    await expect(service.plan(f.buyer, f.projectId, { ...f.planInput, expectedVersion: 1, idempotencyKey: key(), count: 2, windows: windows.slice(0, 2), reason: "Try to lower inspection requirement" })).rejects.toMatchObject({ status: 409 });
    at = new Date("2026-11-27T11:20:00Z"); await service.record(f.buyer, f.projectId, visitInput(f.page, "evening", f.itemIds));
    expect(await lcTransaction(s => readInspectionReadiness(f.projectId, s, at))).toMatchObject({ ready: true });
    const page = await service.list(f.buyer, f.projectId); expect(page.completedCount).toBe(3); expect(page.total).toBe(4);
  });

  it("preserves original planned lateness through rescheduling and backdated recording", async () => {
    const f = await setup(); at = new Date("2026-11-27T08:30:00Z");
    const page = await service.plan(f.buyer, f.projectId, { ...f.planInput, expectedVersion: 1, idempotencyKey: key(), windows: [{ ...windows[0], startsAt: "2026-11-27T08:40:00Z", endsAt: "2026-11-27T08:50:00Z" }, windows[1]], reason: "Delayed site access after original visit was missed" });
    expect(page.plan!.slots[0]).toMatchObject({ originalPlannedAt: "2026-11-27T07:30:00.000Z", plannedAt: "2026-11-27T08:45:00.000Z", late: true });
    at = new Date("2026-11-27T10:00:00Z");
    const visit = await service.record(f.buyer, f.projectId, visitInput(page, "morning", f.itemIds, { inspectedAt: "2026-11-27T08:42:00Z" }));
    expect(visit).toMatchObject({ late: true, inspectedAt: "2026-11-27T08:42:00.000Z", recordedAt: at.toISOString() });
  });

  it("appends corrections, retains original notes, and changes the signoff snapshot without increasing quota", async () => {
    const f = await setup(); at = new Date("2026-11-27T07:20:00Z");
    const input = visitInput(f.page, "morning", f.itemIds); const original = await service.record(f.buyer, f.projectId, input);
    const before = await lcTransaction(s => readInspectionReadiness(f.projectId, s, at));
    const correction = await service.correct(f.buyer, f.projectId, original.id, { expectedVersion: 1, sourceDigest: f.page.sourceDigest, idempotencyKey: key(), correctionId: "corrected-visit", reason: "Clarify the measured clearance", inspectedAt: original.inspectedAt, itemIds: f.itemIds, notes: "Clearance was 22 mm, measured on the same visit" });
    expect(correction).toMatchObject({ revision: 2, correctionOf: original.id, inspectedAt: original.inspectedAt });
    expect(await ProcurementInspectionVisitModel.findById(original.id).lean()).toMatchObject({ notes: input.notes, revision: 1 });
    await expect(ProcurementInspectionVisitModel.updateOne({ _id: original.id }, { $set: { notes: "Rewrite original notes" } })).rejects.toThrow("immutable");
    expect((await service.list(f.buyer, f.projectId)).completedCount).toBe(1);
    const after = await lcTransaction(s => readInspectionReadiness(f.projectId, s, at)); expect(after.sourceDigest).not.toBe(before.sourceDigest); expect(after.references.inspectionVisitIds).toEqual([correction.id]);
    await expect(service.correct(f.buyer, f.projectId, original.id, { expectedVersion: 1, sourceDigest: f.page.sourceDigest, idempotencyKey: key(), correctionId: "stale-correction", reason: "Stale note correction", inspectedAt: original.inspectedAt, itemIds: f.itemIds, notes: "Stale notes" })).rejects.toMatchObject({ status: 409 });
  });

  it("records P3 defects before any P1 check and atomically creates one canonical snag", async () => {
    const f = await setup(); at = new Date("2026-11-27T07:20:00Z");
    const input = visitInput(f.page, "morning", [f.itemIds[2]!], { findings: [{ id: "inspection-finding-1", itemId: f.itemIds[2], title: "Damaged fixing", note: "Bracket is fractured and needs replacement", ownerId: f.buyer.id, dueAt: "2026-11-28T06:00:00Z", evidenceIds: [] }] });
    const visit = await service.record(f.buyer, f.projectId, input); expect(visit.findings[0]!.snagId).toBeTruthy();
    expect(await service.record(f.buyer, f.projectId, input)).toEqual(visit);
    expect(await ProjectSnagModel.countDocuments({ projectId: f.projectId })).toBe(1); expect(await ProcurementFindingModel.countDocuments({ projectId: f.projectId })).toBe(1);
    expect((await createProcurementProgressService(deps).list(f.buyer, f.projectId)).current!.checkedCount).toBe(0);
  });

  it("rejects foreign evidence, future or duplicate occurrences, and out-of-scope actors", async () => {
    const f = await setup(); at = new Date("2026-11-27T07:20:00Z"); const other = await seedLifecycleFixture("other");
    await expect(service.list(other.buyer, f.projectId)).rejects.toMatchObject({ status: 404 });
    await expect(service.list(f.finance, f.projectId)).rejects.toMatchObject({ status: 404 });
    await expect(service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds, { inspectedAt: "2026-11-27T07:30:00Z" }))).rejects.toMatchObject({ status: 409 });
    await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "foreign-inspection-file", projectId: other.projectId, entityId: "foreign-visit", purpose: "inspection", referenceEpoch: 0 } as any);
    await expect(service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds, { evidenceIds: ["foreign-inspection-file"] }))).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(0);
    await service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds));
    await expect(service.record(f.buyer, f.projectId, visitInput(f.page, null, f.itemIds))).rejects.toMatchObject({ status: 409 });
    at = new Date("2026-11-27T07:21:00Z");
    await expect(service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds))).rejects.toMatchObject({ status: 409 });
  });

  it("requires source reconciliation without redrawing stored inspection dates and keeps GET pure", async () => {
    const f = await setup(); await AiEstimatorKnowledgeSectionModel.updateOne({ _id: `${f.lines[0]!.mainLineId}-overview` }, { $set: { "payload.closurePriority": "P2" } });
    const page = await service.list(f.buyer, f.projectId); expect(page.blockers.some(blocker => blocker.code === "INSPECTION_SOURCE_CHANGED")).toBe(true);
    await lcTransaction(s => readInspectionReadiness(f.projectId, s, at));
    expect((await ProcurementInspectionPlanModel.findOne({ projectId: f.projectId }).lean())!.version).toBe(1);
    const reconciled = await service.plan(f.buyer, f.projectId, { ...f.planInput, sourceDigest: page.sourceDigest, expectedVersion: 1, idempotencyKey: key(), reason: "Confirm coverage against current Configuration" });
    expect(random).toHaveBeenCalledTimes(2); expect(reconciled.plan!.slots).toEqual(f.page.plan!.slots);
    expect(reconciled.blockers.some(blocker => blocker.code === "INSPECTION_SOURCE_CHANGED")).toBe(false);
  });

  it("allows only one concurrent occurrence to consume a planned slot", async () => {
    const f = await setup(); at = new Date("2026-11-27T07:20:00Z");
    const outcomes = await Promise.allSettled([
      service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds)),
      service.record(f.buyer, f.projectId, visitInput(f.page, "morning", f.itemIds, { inspectedAt: "2026-11-27T07:19:00Z" }))
    ]);
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(1);
  });
});

describe("recurring inspection schedules", () => {
  function scheduleInput(page: ProcurementInspectionPage, ownerId: string, intervalDays: 2 | 3) {
    return { expectedVersion: page.schedule?.version ?? 0, sourceDigest: page.sourceDigest, idempotencyKey: key(),
      ownerId, intervalDays, reason: "Schedule regular physical inspections" };
  }

  it("records recurring inspections without lifecycle setup and keeps legacy visits gated", async () => {
    const f = await seedLifecycleFixture();
    const other = await seedLifecycleFixture("other");
    const initial = await service.list(f.buyer, f.projectId);
    const configured = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(initial, f.manager.id, 2));
    const page = await service.list(f.manager, f.projectId);
    expect(page.plan).toBeNull();
    expect(page.allowedActions).toEqual(["record_scheduled"]);
    expect(configured.allowedActions).toContain("record_scheduled");
    expect(configured.allowedActions).not.toContain("plan");
    const summary = await lifecycle.inspectionSummary(f.manager, f.projectId);
    const input = { expectedVersion: 0, sourceDigest: page.sourceDigest, idempotencyKey: key(), visitId: "no-setup-visit",
      taskId: page.schedule!.nextTask!.id, scheduleVersion: page.schedule!.version, slotId: null,
      inspectedAt: at.toISOString(), itemIds: summary.source.items.map(item => item.id), notes: "Inspected the installed work" };
    await expect(service.record(other.manager, f.projectId, input)).rejects.toMatchObject({ status: 404 });
    await ProcurementInspectionScheduleModel.updateOne({ _id: f.projectId }, { $set: { ownerId: f.buyer.id } });
    expect((await service.list(f.manager, f.projectId)).allowedActions).toEqual([]);
    await expect(service.record(f.manager, f.projectId, input)).rejects.toMatchObject({ status: 409 });
    await ProcurementInspectionScheduleModel.updateOne({ _id: f.projectId }, { $set: { ownerId: f.manager.id } });
    await expect(service.record(f.manager, f.projectId, { ...input, scheduleVersion: input.scheduleVersion + 1 })).rejects.toMatchObject({ status: 409 });
    await expect(service.record(f.manager, f.projectId, { ...input, inspectedAt: new Date(at.getTime() - 1).toISOString() })).rejects.toMatchObject({ status: 409 });
    await expect(service.record(f.buyer, f.projectId, { ...input, taskId: undefined, scheduleVersion: undefined })).rejects.toMatchObject({ status: 409 });
    const [visit, retry] = await Promise.all([service.record(f.manager, f.projectId, input), service.record(f.manager, f.projectId, input)]);
    expect(retry).toEqual(visit);
    expect(visit.evidenceIds).toEqual([]);
    expect(visit.inspectorId).toBe(f.manager.id);
    await expect(service.record(f.manager, f.projectId, { ...input, idempotencyKey: key(), visitId: "repeat-task" })).rejects.toMatchObject({ status: 409 });
    const next = await service.list(f.manager, f.projectId);
    expect(next.total).toBe(1);
    expect(next.schedule!.nextTask!.id).not.toBe(input.taskId);
    const correction = await service.correct(f.buyer, f.projectId, visit.id, { expectedVersion: 1, sourceDigest: page.sourceDigest,
      idempotencyKey: key(), correctionId: "no-setup-correction", reason: "Clarify visit notes", inspectedAt: input.inspectedAt,
      itemIds: input.itemIds, notes: "Clarified installed work inspection" });
    expect(correction.revision).toBe(2);
    expect((await service.list(f.manager, f.projectId)).schedule).toEqual(next.schedule);
    at = new Date(at.getTime() + 3600000);
    await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "visit-photo", projectId: f.projectId, entityId: "photo-visit", purpose: "inspection", referenceEpoch: 0 } as any);
    const withPhoto = await service.record(f.manager, f.projectId, { ...input, idempotencyKey: key(), visitId: "photo-visit",
      taskId: next.schedule!.nextTask!.id, scheduleVersion: next.schedule!.version, inspectedAt: at.toISOString(), evidenceIds: ["visit-photo"],
      findings: [{ id: "no-setup-finding", itemId: input.itemIds[0], title: "Loose fixing", note: "Tighten the loose fitting",
        ownerId: f.manager.id, dueAt: "2026-12-01T06:00:00Z", evidenceIds: ["visit-photo"] }] });
    expect(withPhoto.evidenceIds).toEqual(["visit-photo"]);
    expect(withPhoto.findings[0]!.snagId).toBeTruthy();
    expect(await ProjectSnagModel.countDocuments({ projectId: f.projectId })).toBe(1);
    expect(await ProcurementLifecycleStateModel.findById(f.projectId)).toBeNull();
    expect(await ProcurementInspectionVisitModel.countDocuments({ projectId: f.projectId, isOriginal: true })).toBe(2);
  });

  it("excludes missing, inactive and legacy Procurement owners and preserves explicit reassignment history", async () => {
    const f = await setup();
    const saved = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(f.page, f.manager.id, 2));
    await ProcurementInspectionScheduleModel.updateOne({ _id: f.projectId }, { $set: { ownerId: f.buyer.id } });
    const legacy = await service.list(f.buyer, f.projectId);
    expect(legacy.schedule?.state).toBe("reassignment_required");
    expect(await listScheduledInspectionTasks(f.manager)).toEqual([]);
    await expect(service.configureSchedule(f.buyer, f.projectId, scheduleInput(legacy, f.buyer.id, 2))).rejects.toMatchObject({ status: 409 });
    const reassigned = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(legacy, f.manager.id, 2));
    expect(reassigned.schedule?.nextTask).toEqual(saved.schedule?.nextTask);
    expect(reassigned.schedule?.changes).toHaveLength(2);
    await UserModel.updateOne({ _id: f.manager.id }, { $set: { active: false } });
    const inactive = await service.list(f.buyer, f.projectId);
    expect(inactive.ownerChoices).toEqual([]);
    expect(inactive.schedule?.state).toBe("reassignment_required");
    await expect(service.configureSchedule(f.buyer, f.projectId, scheduleInput(inactive, f.manager.id, 2))).rejects.toMatchObject({ status: 409 });
    await UserModel.updateOne({ _id: f.manager.id }, { $set: { active: true } });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { programManagerId: null, managerId: f.manager.id } });
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: `${f.projectId}-site_execution` }, { $set: { assigneeUserId: null } });
    expect((await service.list(f.buyer, f.projectId)).ownerChoices).toEqual([]);
  });

  it("projects one PM task without writes, completes it idempotently, and preserves planned readiness", async () => {
    const f = await setup();
    const other = await seedLifecycleFixture("other");
    const page = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(f.page, f.manager.id, 2));
    const task = page.schedule!.nextTask!;
    await ProjectWorkflowTaskModel.collection.updateMany({}, { $set: { openedAt: lifecycleAt, updatedAt: lifecycleAt, title: "Execution task" } });
    const workflow = createProjectWorkflowService({ ...deps, storage: {} as never, mailer: {} as never, portalUrl: "http://localhost" });
    const before = await ProjectWorkflowTaskModel.find({}).lean();
    const tasks = await listScheduledInspectionTasks(f.manager);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: task.id, projectId: f.projectId, estimateId: `${f.projectId}-estimate`,
      kind: "scheduled_inspection", version: page.schedule!.version, inspection: { dueDate: task.dueDate, originalDueDate: task.originalDueDate }, openedAt: lifecycleAt.toISOString() });
    expect(await listScheduledInspectionTasks(f.manager)).toEqual(tasks);
    expect((await workflow.listOperationalTasks(f.manager)).filter(row => row.kind === "scheduled_inspection")).toEqual(tasks);
    await expect(workflow.updateOperationalTask(f.manager, task.id, page.schedule!.version, 100)).rejects.toMatchObject({ status: 404 });
    expect(await ProjectWorkflowTaskModel.find({}).lean()).toEqual(before);
    expect(await listScheduledInspectionTasks(other.manager)).toEqual([]);
    const pmPage = await service.list(f.manager, f.projectId);
    expect(pmPage.allowedActions).toEqual(["record_scheduled"]);
    const summary = await lifecycle.inspectionSummary(f.manager, f.projectId);
    expect(summary.source.orders).toEqual([]);
    expect(summary.allowedActions).toEqual([]);
    await expect(lifecycle.inspectionSummary(other.manager, f.projectId)).rejects.toMatchObject({ status: 404 });
    await expect(service.list(other.manager, f.projectId)).rejects.toMatchObject({ status: 404 });
    at = new Date("2026-11-29T08:00:00Z");
    const input = visitInput(page, null, f.itemIds, { taskId: task.id, scheduleVersion: page.schedule!.version,
      findings: [{ id: "pm-inspection-finding", itemId: f.itemIds[0], title: "Repair fixing", note: "Repair the loose fixing", ownerId: f.manager.id, dueAt: "2026-12-01T06:00:00Z", evidenceIds: [] }] });
    await expect(service.record(other.manager, f.projectId, input)).rejects.toMatchObject({ status: 404 });
    await expect(service.configureSchedule(f.manager, f.projectId, scheduleInput(page, f.manager.id, 3))).rejects.toMatchObject({ status: 404 });
    await expect(service.record(f.manager, f.projectId, { ...input, slotId: "morning" })).rejects.toMatchObject({ status: 409 });
    await expect(service.record(f.manager, f.projectId, { ...input, scheduleVersion: page.schedule!.version + 1 })).rejects.toMatchObject({ status: 409 });
    const [visit, retry] = await Promise.all([service.record(f.manager, f.projectId, input), service.record(f.manager, f.projectId, input)]);
    expect(retry).toEqual(visit);
    expect(visit).toMatchObject({ inspectorId: f.manager.id, taskId: task.id, slotId: null });
    expect(visit.findings).toHaveLength(1);
    expect(await ProcurementInspectionVisitModel.countDocuments({ projectId: f.projectId })).toBe(1);
    expect(await ProjectSnagModel.countDocuments({ projectId: f.projectId })).toBe(1);
    const next = await listScheduledInspectionTasks(f.manager);
    expect(next).toHaveLength(1);
    expect(next[0]!.id).not.toBe(task.id);
    expect(next[0]!.inspection?.dueDate).toBe("2026-12-01");
    await expect(service.record(f.manager, f.projectId, { ...input, idempotencyKey: key(), visitId: "stale-pm-visit" })).rejects.toMatchObject({ status: 409 });
    expect((await service.list(f.manager, f.projectId)).completedCount).toBe(0);
    expect((await lcTransaction(session => readInspectionReadiness(f.projectId, session, at))).ready).toBe(false);
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    expect(await listScheduledInspectionTasks(f.manager)).toEqual([]);
  });

  it("allows assigned Procurement to configure a schedule before Design signoff and release", async () => {
    const fixture = await seedLifecycleFixture("unsigned", { unsigned: true });
    await ProjectPurchaseOrderModel.deleteOne({ _id: fixture.orderId });
    const page = await service.list(fixture.buyer, fixture.projectId);
    expect(page.allowedActions).toContain("configure_schedule");
    const saved = await service.configureSchedule(fixture.buyer, fixture.projectId, scheduleInput(page, fixture.manager.id, 2));
    expect(saved.schedule).toMatchObject({ state: "pending_issue", nextTask: null });
    expect(saved.allowedActions).not.toContain("record_scheduled");
  });

  it("starts once on first issue after setup and calculates the first date in the project timezone", async () => {
    const f = await seedLifecycleFixture();
    const order = await ProjectPurchaseOrderModel.collection.findOneAndDelete({ _id: f.orderId });
    const page = await service.list(f.buyer, f.projectId);
    expect(page.allowedActions).toContain("configure_schedule");
    expect(page.ownerChoices).toEqual([{ id: f.manager.id, name: f.manager.name }]);
    const input = scheduleInput(page, f.manager.id, 2);
    await expect(service.configureSchedule(f.buyer, f.projectId, { ...input, ownerId: f.buyer.id })).rejects.toMatchObject({ status: 409 });
    const pending = await service.configureSchedule(f.buyer, f.projectId, input);
    expect(pending.schedule).toMatchObject({ state: "pending_issue", version: 1, nextTask: null });
    expect(await service.configureSchedule(f.buyer, f.projectId, input)).toEqual(pending);
    at = new Date("2026-11-27T19:00:00Z");
    await lcTransaction(async session => {
      await ProjectPurchaseOrderModel.collection.insertOne({ ...order!, approvedAt: at }, { session });
      await startProcurementInspectionSchedule(f.projectId, at, session);
    });
    const started = (await service.list(f.buyer, f.projectId)).schedule;
    expect(started).toMatchObject({ state: "scheduled", version: 2, nextTask: { dueDate: "2026-11-30", originalDueDate: "2026-11-30" } });
    await lcTransaction(session => startProcurementInspectionSchedule(f.projectId, new Date("2026-12-01T19:00:00Z"), session));
    expect((await service.list(f.buyer, f.projectId)).schedule).toEqual(started);
  });

  it("keeps the original deadline when rescheduling and rolls one late visit into one successor", async () => {
    const f = await setup();
    const first = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(f.page, f.manager.id, 2));
    expect(first.schedule).toMatchObject({ nextTask: { dueDate: "2026-11-29", originalDueDate: "2026-11-29" } });
    const reschedule = scheduleInput(first, f.manager.id, 3);
    const updated = await service.configureSchedule(f.buyer, f.projectId, reschedule);
    expect(updated.schedule).toMatchObject({ nextTask: { id: first.schedule!.nextTask!.id, dueDate: "2026-11-30", originalDueDate: "2026-11-29" } });
    expect(updated.schedule?.changes).toMatchObject([
      { version: 2, ownerId: f.manager.id, ownerName: f.manager.name, dueDate: "2026-11-30", originalDueDate: "2026-11-29" },
      { version: 1, ownerId: f.manager.id, ownerName: f.manager.name, dueDate: "2026-11-29", originalDueDate: "2026-11-29" }
    ]);
    await expect(service.configureSchedule(f.buyer, f.projectId, { ...reschedule, idempotencyKey: key() })).rejects.toMatchObject({ status: 409 });

    at = new Date("2026-12-01T19:00:00Z");
    const overdue = await service.list(f.buyer, f.projectId);
    expect(overdue.schedule?.state).toBe("overdue");
    const taskId = updated.schedule!.nextTask!.id;
    const input = visitInput(updated, "morning", f.itemIds, { taskId, scheduleVersion: updated.schedule!.version });
    const failed = { ...input, findings: [{ id: "foreign-finding", itemId: "foreign-item", title: "Foreign item",
      note: "The selected item is outside this inspection", ownerId: f.buyer.id, dueAt: "2026-12-03T06:00:00Z", evidenceIds: [] }] };
    await expect(service.record(f.buyer, f.projectId, failed)).rejects.toMatchObject({ status: 409 });
    expect((await service.list(f.buyer, f.projectId)).schedule).toEqual(overdue.schedule);
    const competing = visitInput(updated, null, f.itemIds, { taskId, scheduleVersion: updated.schedule!.version, inspectedAt: "2026-12-01T18:59:00Z" });
    const results = await Promise.allSettled([service.record(f.buyer, f.projectId, input), service.record(f.buyer, f.projectId, competing)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const winner = results[0]!.status === "fulfilled" ? input : competing;
    const visit = await service.record(f.buyer, f.projectId, winner);
    expect(visit).toMatchObject({ taskId, late: true });
    const next = await service.list(f.buyer, f.projectId);
    expect(next.completedCount).toBe(winner.slotId ? 1 : 0);
    expect(next.schedule).toMatchObject({ latestVisitId: visit.id, nextTask: { dueDate: "2026-12-05", originalDueDate: "2026-12-05" } });
    expect(next.schedule!.nextTask!.id).not.toBe(taskId);
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(1);
    await service.correct(f.buyer, f.projectId, visit.id, { expectedVersion: 1, sourceDigest: next.sourceDigest, idempotencyKey: key(), correctionId: "scheduled-correction", reason: "Clarify inspection details", inspectedAt: visit.inspectedAt, itemIds: f.itemIds, notes: "Clarify inspection details" });
    expect((await service.list(f.buyer, f.projectId)).schedule).toEqual(next.schedule);
  });

  it("records a standalone scheduled visit and requires reassignment after the project owner changes", async () => {
    const f = await seedLifecycleFixture();
    const replacement = await seedLifecycleFixture("replacement");
    const summary = await lifecycle.get(f.buyer, f.projectId);
    await lifecycle.setup(f.buyer, f.projectId, { expectedVersion: 0, sourceDigest: summary.sourceDigest, idempotencyKey: key(), policy: { timezone: "Asia/Kolkata", reviewIntervalDays: 7, inspectionCount: 2 }, reason: "Start project inspections" });
    const empty = await service.list(f.buyer, f.projectId);
    const page = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(empty, f.manager.id, 2));
    at = new Date("2026-11-27T08:00:00Z");
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: `${f.projectId}-site_execution` }, { $set: { assigneeUserId: replacement.manager.id } });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { programManagerId: replacement.manager.id } });
    const withoutOwner = await service.list(f.buyer, f.projectId);
    expect(withoutOwner.schedule?.state).toBe("reassignment_required");
    expect(await listScheduledInspectionTasks(f.manager)).toEqual([]);
    expect(await listScheduledInspectionTasks(replacement.manager)).toEqual([]);
    expect(withoutOwner.allowedActions).not.toContain("record_scheduled");
    await expect(service.list(f.manager, f.projectId)).rejects.toMatchObject({ status: 404 });
    const reassigned = await service.configureSchedule(f.buyer, f.projectId, scheduleInput(withoutOwner, replacement.manager.id, 2));
    expect(reassigned.schedule?.nextTask).toEqual(page.schedule?.nextTask);
    expect(await listScheduledInspectionTasks(f.manager)).toEqual([]);
    expect((await listScheduledInspectionTasks(replacement.manager)).map(task => task.id)).toEqual([page.schedule!.nextTask!.id]);
    const visit = await service.record(replacement.manager, f.projectId, {
      expectedVersion: 0, sourceDigest: reassigned.sourceDigest, idempotencyKey: key(), visitId: "standalone-visit", slotId: null,
      taskId: reassigned.schedule!.nextTask!.id, scheduleVersion: reassigned.schedule!.version, inspectedAt: at.toISOString(),
      itemIds: summary.source.items.map(item => item.id), notes: "Reviewed installation work"
    });
    expect(visit).toMatchObject({ planId: null, planVersion: null, inspectorId: replacement.manager.id });
    const beforeClose = await service.list(f.buyer, f.projectId);
    expect(beforeClose).toMatchObject({ completedCount: 0, requiredCount: 2 });
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { status: "completed" } });
    expect(await service.list(f.buyer, f.projectId)).toMatchObject({ allowedActions: [], schedule: { state: "completed" } });
    await expect(service.configureSchedule(f.buyer, f.projectId, scheduleInput(beforeClose, replacement.manager.id, 3))).rejects.toMatchObject({ status: 409 });
  });
});
