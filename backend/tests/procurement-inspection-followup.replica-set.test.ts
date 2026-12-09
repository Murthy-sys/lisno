import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { lifecycleAt, seedLifecycleFixture, lifecycleActor } from "./fixtures/procurement-lifecycle.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProcurementLifecycleService } from "../src/services/procurement-lifecycle.service.js";
import { createLifecycleFindingBridge } from "../src/services/procurement-lifecycle/findings-bridge.js";
import { ProjectSnagModel } from "../src/models/ProjectSnag.js";
import { ProcurementFindingModel } from "../src/models/ProcurementFinding.js";
import { createProcurementInspectionsService } from "../src/services/procurement-inspections.service.js";
import { createProcurementInspectionFollowupService } from "../src/services/procurement-inspection-followup.service.js";
import { readInspectionObligation } from "../src/services/procurement-inspection-obligation.service.js";
import { reconcileInspectionScheduleObligation } from "../src/services/procurement-inspection-schedule.service.js";
import { requireLifecycleProject } from "../src/services/procurement-lifecycle/access.js";
import { reconcileInspectionNotifications } from "../src/services/procurement-inspection-notification-delivery.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { ProcurementInspectionScheduleModel } from "../src/models/ProcurementInspectionSchedule.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProcurementLifecycleCommandModel } from "../src/models/ProcurementLifecycleCommand.js";
import { ProcurementLifecycleNotificationModel } from "../src/models/ProcurementLifecycleNotification.js";
import { ProcurementInspectionFollowupEventModel } from "../src/models/ProcurementInspectionFollowupEvent.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { VendorWorkAssignmentModel } from "../src/models/VendorWorkAssignment.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { VendorExecutionReviewModel } from "../src/models/VendorExecutionReview.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let at = new Date(lifecycleAt); let serial = 0;
const deps = { audit: createAuditService(createMemoryRepository()), now: () => at };
const lifecycle = createProcurementLifecycleService(deps);
const inspections = createProcurementInspectionsService({ ...deps, createFindingInSession: createLifecycleFindingBridge(deps) });
const followups = createProcurementInspectionFollowupService(deps);
const key = () => `followup-test-command-${++serial}`;
beforeAll(async () => {
  replica = await startMongoReplicaSet("inspection-followup-core");
  for (const model of [ProcurementInspectionScheduleModel, ProcurementInspectionVisitModel, ProcurementLifecycleCommandModel, ProcurementLifecycleNotificationModel, ProcurementInspectionFollowupEventModel]) await model.syncIndexes();
}, 120000);
beforeEach(async () => { await replica.clear(); at = new Date(lifecycleAt); serial = 0; });
afterAll(async () => { await replica?.stop(); });
async function fixture(suffix = "a") {
  const f = await seedLifecycleFixture(suffix);
  const summary = await lifecycle.get(f.buyer, f.projectId); const scope = summary.source.itemScopes![0]!;
  const revision = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
  for (const [i, line] of (revision!.lines as any[]).entries()) {
    const source = summary.source.itemScopes![i]!;
    const fields = { estimateId: source.estimateId, estimateVersion: source.estimateVersion, estimateReviewRoundId: source.estimateReviewRoundId };
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { [`lines.${i}`]: { ...line, ...fields, quantityMilliUnits: 1000, uomCode: "nos" } } });
    await VendorWorkAssignmentModel.collection.updateOne({ _id: `${f.projectId}-assignment-${i}` }, { $set: { ...fields, procurementItemId: line.procurementItemId, scopeType: "execution" } });
  }
  const designer = lifecycleActor(`designer-${suffix}`, "designer");
  const outsider = lifecycleActor(`outsider-${suffix}`, "designer");
  const admin = lifecycleActor(`admin-${suffix}`, "super_admin");
  for (const actor of [designer, outsider, admin]) await UserModel.collection.insertOne({ _id: actor.id, ...actor, active: true } as any);
  await ProjectModel.updateOne({ _id: f.projectId }, { $set: { assignedDesignerIds: [designer.id] } });
  const page = await inspections.list(f.buyer, f.projectId, { scopeId: scope.id });
  const configured = await inspections.configureSchedule(f.buyer, f.projectId, { scopeId: scope.id, sourceDigest: page.sourceDigest, expectedVersion: 0, intervalDays: 2, ownerId: f.manager.id, reason: "Inspect until verified completion", idempotencyKey: key() });
  return { ...f, scope, designer, outsider, admin, page: configured };
}
async function commandInput(f: Awaited<ReturnType<typeof fixture>>) {
  const page = await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id });
  return { scopeId: f.scope.id, taskId: page.schedule!.nextTask!.id, expectedVersion: page.schedule!.version, sourceDigest: page.sourceDigest, idempotencyKey: key() };
}
async function verification(f: Awaited<ReturnType<typeof fixture>>) {
  const assignmentId = `${f.projectId}-assignment-0`; const reviewId = `${assignmentId}-review`;
  await VendorExecutionStateModel.collection.insertOne({ _id: assignmentId, assignmentId, projectId: f.projectId, vendorId: f.vendorId, executionRound: 1, status: "site_verified", submissionId: reviewId, verificationId: reviewId, roundStartedAt: lifecycleAt } as any);
  await VendorExecutionReviewModel.collection.insertOne({ _id: reviewId, assignmentId, projectId: f.projectId, vendorId: f.vendorId, executionRound: 1, submissionVersion: 1, imageIds: [], decision: { outcome: "verified", actorId: f.manager.id, decidedAt: at } } as any);
  return { assignmentId, reviewId };
}

describe("Main Line inspection follow-up", () => {
  it("limits manual reminders by task, owner and local day and retains idempotent retries", async () => {
    const f = await fixture(); const input = await commandInput(f);
    const result = await followups.command(f.buyer, f.projectId, "remind", input);
    expect(await followups.command(f.buyer, f.projectId, "remind", input)).toEqual(result);
    await expect(followups.command(f.buyer, f.projectId, "remind", await commandInput(f))).rejects.toThrow("already been reminded today");
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ recipientId: f.manager.id, kind: "inspection_reminder" })).toBe(1);
    const other = await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id });
    expect(other.allowedActions).not.toContain("remind_inspector");
    expect(other.followup?.history[0]?.recipientIds).toEqual([f.manager.id]);
  });
  it("escalates only after the deadline and notifies the inspector and active admin", async () => {
    const f = await fixture();
    await expect(followups.command(f.buyer, f.projectId, "escalate", { ...await commandInput(f), reason: "No inspection update" })).rejects.toThrow("deadline");
    at = new Date(lifecycleAt.getTime() + 3 * 86400000);
    await followups.command(f.buyer, f.projectId, "escalate", { ...await commandInput(f), reason: "No inspection update" });
    const alerts = await ProcurementLifecycleNotificationModel.find({ kind: "inspection_escalated" }).lean();
    expect(alerts.map(row => row.recipientId).sort()).toEqual([f.admin.id, f.manager.id].sort());
    await expect(followups.command(f.buyer, f.projectId, "escalate", { ...await commandInput(f), reason: "Again" })).rejects.toThrow("already been escalated");
  });
  it("reassigns only to project members and preserves the exact pending task and deadline", async () => {
    const f = await fixture(); const original = f.page.schedule!.nextTask;
    await expect(followups.command(f.buyer, f.projectId, "reassign", { ...await commandInput(f), ownerId: f.outsider.id, reason: "Alternate" })).rejects.toThrow("assigned to this project");
    await followups.command(f.buyer, f.projectId, "reassign", { ...await commandInput(f), ownerId: f.designer.id, reason: "Assigned PM unavailable" });
    const page = await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id });
    expect(page.schedule?.ownerId).toBe(f.designer.id); expect(page.schedule?.nextTask).toEqual(original);
    expect(page.followup?.history[0]?.previousOwnerId).toBe(f.manager.id);
    expect(page.ownerChoices?.map(owner => owner.id)).not.toContain(f.outsider.id);
    await expect(inspections.list(f.outsider, f.projectId, { scopeId: f.scope.id })).rejects.toThrow();
  });
  it("rejects former inspector submissions while the newly assigned Designer can record", async () => {
    const f = await fixture();
    await followups.command(f.buyer, f.projectId, "reassign", { ...await commandInput(f), ownerId: f.designer.id, reason: "Designer alternate" });
    const page = await inspections.list(f.designer, f.projectId, { scopeId: f.scope.id }, true);
    const summary = await lifecycle.get(f.buyer, f.projectId);
    at = new Date(lifecycleAt.getTime() + 60000);
    const input = { scopeId: f.scope.id, sourceDigest: page.sourceDigest, expectedVersion: 0, visitId: "designer-scoped-visit", slotId: null,
      taskId: page.schedule!.nextTask!.id, scheduleVersion: page.schedule!.version, inspectedAt: at.toISOString(),
      itemIds: summary.source.items.filter(item => item.scopeId === f.scope.id).map(item => item.id), notes: "Designer inspected assigned work", idempotencyKey: key() };
    await expect(inspections.record(f.manager, f.projectId, input)).rejects.toThrow("reassignment");
    await expect(inspections.list(f.manager, f.projectId, { scopeId: f.scope.id }, true)).rejects.toThrow();
    const finding = { id: "designer-inspection-finding", itemId: input.itemIds[0]!, title: "Loose bracket", note: "Repair bracket before closing work", ownerId: f.manager.id, dueAt: "2026-12-01T06:00:00Z", evidenceIds: [] };
    const sibling = summary.source.items.find(item => item.scopeId !== f.scope.id)!;
    await expect(inspections.record(f.designer, f.projectId, { ...input, idempotencyKey: key(), findings: [{ ...finding, itemId: sibling.id }] })).rejects.toThrow("inspected item in this scope");
    expect(await ProcurementFindingModel.countDocuments({ projectId: f.projectId })).toBe(0);
    const recorded = await inspections.record(f.designer, f.projectId, { ...input, idempotencyKey: key(), findings: [finding] });
    expect(recorded.findings).toHaveLength(1);
    const linked = await ProcurementFindingModel.findById(finding.id).lean();
    expect(linked?.reportedById).toBe(f.designer.id);
    const snag = await ProjectSnagModel.findById(linked!.snagId).lean();
    expect(snag?.procurementFindingId).toBe(finding.id);
    expect(snag?.createdById).toBe(f.designer.id);
    expect(recorded.inspectorId).toBe(f.designer.id);
    expect(recorded.scopeId).toBe(f.scope.id);
    expect((await inspections.list(f.designer, f.projectId, { scopeId: f.scope.id }, true)).schedule?.nextTask?.id).not.toBe(input.taskId);
  });
  it("serializes concurrent reminder commands without duplicate delivery", async () => {
    const f = await fixture(); const input = await commandInput(f);
    const results = await Promise.allSettled([
      followups.command(f.buyer, f.projectId, "remind", input),
      followups.command(f.buyer, f.projectId, "remind", { ...input, idempotencyKey: key() })
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementInspectionFollowupEventModel.countDocuments({ projectId: f.projectId, action: "remind" })).toBe(1);
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ projectId: f.projectId, kind: "inspection_reminder" })).toBe(1);
  });
  it("serializes real reassignment and recording commands against the same task version", async () => {
    const f = await fixture(); const command = await commandInput(f);
    const summary = await lifecycle.get(f.buyer, f.projectId);
    at = new Date(lifecycleAt.getTime() + 60000);
    const visit = { scopeId: f.scope.id, sourceDigest: command.sourceDigest, expectedVersion: 0, visitId: "concurrent-owner-visit", slotId: null,
      taskId: command.taskId, scheduleVersion: command.expectedVersion, inspectedAt: at.toISOString(),
      itemIds: summary.source.items.filter(item => item.scopeId === f.scope.id).map(item => item.id), notes: "Inspected pending task", idempotencyKey: key() };
    const [reassignment, recording] = await Promise.allSettled([
      followups.command(f.buyer, f.projectId, "reassign", { ...command, ownerId: f.designer.id, reason: "Alternate needed" }),
      inspections.record(f.manager, f.projectId, visit)
    ]);
    expect([reassignment, recording].filter(result => result.status === "fulfilled")).toHaveLength(1);
    const page = await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id });
    if (reassignment.status === "fulfilled") {
      expect(page.schedule?.ownerId).toBe(f.designer.id);
      expect(page.schedule?.nextTask?.id).toBe(command.taskId);
      expect(await ProcurementInspectionVisitModel.countDocuments({ _id: visit.visitId })).toBe(0);
      await expect(inspections.record(f.manager, f.projectId, { ...visit, scheduleVersion: page.schedule!.version, idempotencyKey: key() })).rejects.toThrow("reassignment");
    } else {
      expect(page.schedule?.ownerId).toBe(f.manager.id);
      expect(page.schedule?.nextTask?.id).not.toBe(command.taskId);
      expect(await ProcurementInspectionFollowupEventModel.countDocuments({ projectId: f.projectId, action: "reassign" })).toBe(0);
      expect(await ProcurementInspectionVisitModel.countDocuments({ _id: visit.visitId })).toBe(1);
    }
  });
  it("serializes the verification transition contract fence against a real manual reminder", async () => {
    const f = await fixture(); const { assignmentId, reviewId } = await verification(f);
    await VendorExecutionStateModel.collection.updateOne({ _id: assignmentId }, { $set: { status: "awaiting_verification", verificationId: null } });
    await VendorExecutionReviewModel.collection.updateOne({ _id: reviewId }, { $set: { decision: null } });
    const input = await commandInput(f);
    // Contract-level race: simulate only the vendor verification state transition using
    // its real shared authorization/project transaction fences. The reminder is the real command.
    const verify = () => lcTransaction(async session => {
      await requireLifecycleProject(f.manager, f.projectId, session, true, ["site_manager"]);
      await VendorExecutionReviewModel.updateOne({ _id: reviewId, decision: null }, { $set: { decision: { outcome: "verified", actorId: f.manager.id, decidedAt: at, idempotencyKey: "contract-verify-transition" } } }, { session });
      await VendorExecutionStateModel.updateOne({ _id: assignmentId, status: "awaiting_verification" }, { $set: { status: "site_verified", verificationId: reviewId } }, { session });
    });
    const [verified, reminded] = await Promise.allSettled([verify(), followups.command(f.buyer, f.projectId, "remind", input)]);
    expect(verified.status).toBe("fulfilled");
    const alerts = await ProcurementLifecycleNotificationModel.find({ projectId: f.projectId, kind: "inspection_reminder" }).lean();
    expect(alerts).toHaveLength(reminded.status === "fulfilled" ? 1 : 0);
    expect((await lcTransaction(session => readInspectionObligation(f.projectId, f.scope, session))).state).toBe("completed");
    await expect(followups.command(f.buyer, f.projectId, "remind", { ...input, idempotencyKey: key() })).rejects.toThrow("no active inspection obligation");
    await lcTransaction(async session => {
      const project = await requireLifecycleProject(f.buyer, f.projectId, session, true, ["procurement"]);
      await reconcileInspectionNotifications(project, session, at, deps.audit);
    });
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ projectId: f.projectId, kind: "inspection_reminder", resolvedAt: null })).toBe(0);
    expect(await ProcurementLifecycleNotificationModel.countDocuments({ projectId: f.projectId, kind: "inspection_reminder" })).toBe(alerts.length);
  });
  it("does not let schedule configuration bypass audited reassignment", async () => {
    const f = await fixture();
    const { taskId: _taskId, ...input } = await commandInput(f);
    await expect(inspections.configureSchedule(f.buyer, f.projectId, { ...input, intervalDays: 2, ownerId: f.designer.id, reason: "Change owner" })).rejects.toThrow("Use Reassign inspector");
    expect((await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule?.ownerId).toBe(f.manager.id);
  });
  it("requires exact PM verified coverage and reopens from the authoritative execution timestamp once", async () => {
    const f = await fixture(); const read = () => lcTransaction(session => readInspectionObligation(f.projectId, f.scope, session));
    expect((await read()).state).toBe("required");
    const { assignmentId, reviewId } = await verification(f);
    expect((await read()).state).toBe("completed");
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    expect((await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule?.nextTask).toBeNull();
    at = new Date(lifecycleAt.getTime() + 4 * 86400000);
    await VendorExecutionStateModel.collection.updateOne({ _id: assignmentId }, { $set: { executionRound: 2, status: "changes_requested", verificationId: null, submissionId: null, roundStartedAt: at } });
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    const reopened = (await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule!;
    expect(reopened.nextTask?.dueDate).toBe("2026-12-03");
    at = new Date(at.getTime() + 86400000);
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    expect((await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule?.nextTask).toEqual(reopened.nextTask);
    await VendorExecutionStateModel.collection.updateOne({ _id: assignmentId }, { $set: { status: "site_verified", verificationId: reviewId, submissionId: reviewId } });
    expect((await read()).state).toBe("required");
  });
  it("detects a reopened round even if completion and reopen happened between scheduler sweeps", async () => {
    const f = await fixture(); const { assignmentId } = await verification(f);
    const oldTask = f.page.schedule!.nextTask!.id;
    at = new Date(lifecycleAt.getTime() + 4 * 86400000);
    await VendorExecutionStateModel.collection.updateOne({ _id: assignmentId }, { $set: { executionRound: 2, status: "changes_requested", verificationId: null, submissionId: null, roundStartedAt: at } });
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    const task = (await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule!.nextTask!;
    expect(task.id).not.toBe(oldTask); expect(task.dueDate).toBe("2026-12-03");
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, new Date(at.getTime() + 86400000)));
    expect((await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id })).schedule!.nextTask).toEqual(task);
  });
  it("restores the original pending deadline when verification loses its valid evidence", async () => {
    const f = await fixture(); const { reviewId } = await verification(f); const original = f.page.schedule!.nextTask;
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    await VendorExecutionReviewModel.collection.updateOne({ _id: reviewId }, { $set: { imageIds: ["missing-current-image"] } });
    at = new Date(lifecycleAt.getTime() + 5 * 86400000);
    await lcTransaction(session => reconcileInspectionScheduleObligation(f.projectId, f.scope, session, at));
    const page = await inspections.list(f.buyer, f.projectId, { scopeId: f.scope.id });
    expect(page.schedule?.nextTask).toEqual(original); expect(page.schedule?.state).toBe("overdue");
  });
  it("cannot stop inspections from another source revision, partial quantity or supply-only coverage", async () => {
    const f = await fixture(); await verification(f);
    const read = () => lcTransaction(session => readInspectionObligation(f.projectId, f.scope, session));
    for (const patch of [{ quantityMilliUnits: 500 }, { quantityMilliUnits: 1000, estimateVersion: 99 }, { estimateVersion: f.scope.estimateVersion, scopeType: "supply" }]) {
      await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: Object.fromEntries(Object.entries(patch).map(([key, value]) => [`lines.0.${key}`, value])) });
      expect((await read()).state).toBe("required");
    }
  });
});
