import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { lifecycleAt, seedLifecycleFixture } from "./fixtures/procurement-lifecycle.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProcurementLifecycleService } from "../src/services/procurement-lifecycle.service.js";
import { createProcurementInspectionsService } from "../src/services/procurement-inspections.service.js";
import { listScheduledInspectionTasks } from "../src/services/procurement-inspection-tasks.service.js";
import { startProcurementInspectionSchedule } from "../src/services/procurement-inspection-schedule.service.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { ProcurementInspectionScheduleModel } from "../src/models/ProcurementInspectionSchedule.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProcurementLifecycleCommandModel } from "../src/models/ProcurementLifecycleCommand.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import type { ProcurementInspectionPage } from "../src/contracts/procurement-inspections.js";
import type { LifecycleItemScope } from "../src/contracts/procurement-lifecycle.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let at = new Date(lifecycleAt); let serial = 0;
const deps = { audit: createAuditService(createMemoryRepository()), now: () => at };
const lifecycle = createProcurementLifecycleService(deps);
const service = createProcurementInspectionsService(deps);
const key = () => `item-inspection-command-${++serial}`;
beforeAll(async () => {
  replica = await startMongoReplicaSet("item-inspection-isolation");
  for (const model of [ProcurementInspectionScheduleModel, ProcurementInspectionVisitModel, ProcurementLifecycleCommandModel, ProcurementLifecycleEvidenceModel]) await model.syncIndexes();
}, 120000);
beforeEach(async () => { await replica.clear(); at = new Date(lifecycleAt); serial = 0; });
afterAll(async () => { await replica?.stop(); });
async function fixture(suffix = "a") {
  const f = await seedLifecycleFixture(suffix);
  const summary = await lifecycle.get(f.buyer, f.projectId);
  const scopes = summary.source.itemScopes!;
  const source = scopes[0]!;
  // These fixtures predate immutable order-line source metadata; add authentic approved lineage.
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: {
    estimateId: source.estimateId, estimateVersion: source.estimateVersion, estimateReviewRoundId: source.estimateReviewRoundId,
    "lines.$[].estimateId": source.estimateId, "lines.$[].estimateVersion": source.estimateVersion,
    "lines.$[].estimateReviewRoundId": source.estimateReviewRoundId
  } });
  return { ...f, summary: await lifecycle.get(f.buyer, f.projectId), scopes };
}
async function configure(f: Awaited<ReturnType<typeof fixture>>, scope: LifecycleItemScope, intervalDays: 2 | 3) {
  const page = await service.list(f.buyer, f.projectId, { scopeId: scope.id });
  return service.configureSchedule(f.buyer, f.projectId, { scopeId: scope.id, expectedVersion: page.schedule?.version ?? 0,
    sourceDigest: page.sourceDigest, intervalDays, ownerId: f.manager.id, reason: "Independent item inspection", idempotencyKey: key() });
}
function recordInput(f: Awaited<ReturnType<typeof fixture>>, page: ProcurementInspectionPage) {
  return { scopeId: page.scope!.id, expectedVersion: 0, sourceDigest: page.sourceDigest, idempotencyKey: key(), visitId: `visit-${serial}`,
    slotId: null, taskId: page.schedule!.nextTask!.id, scheduleVersion: page.schedule!.version, inspectedAt: at.toISOString(),
    itemIds: f.summary.source.items.filter(item => item.sourceLineItemKey === page.scope!.sourceLineItemKey).map(item => item.id), notes: "Inspected this item" };
}

describe("independent Main Line inspection schedules", () => {
  it("retains retired item visits in labelled project history without adopting them into the new source", async () => {
    const f = await fixture(); const page = await configure(f, f.scopes[0]!, 2);
    at = new Date(lifecycleAt.getTime() + 60_000);
    const visit = await service.record(f.manager, f.projectId, recordInput(f, page));
    const prior = await EstimateClientReviewRoundModel.collection.findOne({ _id: f.scopes[0]!.estimateReviewRoundId! });
    await EstimateClientReviewRoundModel.collection.insertOne({ ...prior!, _id: `${f.projectId}-review-next`, estimateVersion: 2 } as any);
    await EstimateModel.collection.updateOne({ _id: f.scopes[0]!.estimateId }, { $set: { version: 3 } });
    const next = (await lifecycle.get(f.buyer, f.projectId)).source.itemScopes![0]!;
    expect(next.id).not.toBe(page.scope!.id);
    const history = await service.list(f.buyer, f.projectId);
    expect(history.visits.find(row => row.id === visit.id)).toMatchObject({ scopeArchived: true, scope: { id: page.scope!.id, itemName: page.scope!.itemName, roomName: page.scope!.roomName } });
    expect((await service.list(f.buyer, f.projectId, { scopeId: next.id })).visits).toEqual([]);
    await expect(service.list(f.buyer, f.projectId, { scopeId: page.scope!.id })).rejects.toMatchObject({ status: 404 });
  });

  it("blocks item writes until verified indexes exist and serializes concurrent creation", async () => {
    const f = await fixture(); const scope = f.scopes[0]!;
    await ProcurementInspectionVisitModel.collection.dropIndex("inspection_original_scope_time");
    try {
      const page = await service.list(f.buyer, f.projectId, { scopeId: scope.id });
      expect(page.allowedActions).toEqual([]);
      expect(page.blockers.some(blocker => blocker.code === "INSPECTION_SCOPE_MIGRATION_REQUIRED")).toBe(true);
      await expect(configure(f, scope, 2)).rejects.toMatchObject({ code: "PROCUREMENT_INSPECTION_INDEXES_UNAVAILABLE" });
      expect(await ProcurementInspectionScheduleModel.countDocuments()).toBe(0);
    } finally { await ProcurementInspectionVisitModel.createIndexes(); }
    const commands = [2, 3].map(intervalDays => ({ scopeId: scope.id, expectedVersion: 0, sourceDigest: f.summary.sourceDigest,
      intervalDays, ownerId: f.manager.id, reason: "Create item schedule", idempotencyKey: key() }));
    const results = await Promise.allSettled(commands.map(command => service.configureSchedule(f.buyer, f.projectId, command)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await ProcurementInspectionScheduleModel.countDocuments({ scopeId: scope.id })).toBe(1);
  });

  it("filters mixed legacy visits before pagination without exposing shared evidence or notes", async () => {
    const f = await fixture(); const a = f.scopes[0]!, b = f.scopes[1]!;
    await ProcurementInspectionVisitModel.collection.insertMany([
      { _id: "legacy-mixed", projectId: f.projectId, rootVisitId: "legacy-mixed", revision: 1, isOriginal: true, inspectedAt: at, recordedAt: at,
        sourceDigest: f.summary.sourceDigest, inspectorId: f.manager.id, inspectorName: f.manager.name, itemIds: f.summary.source.items.map(item => item.id), items: f.summary.source.items,
        notes: "Project visit covering multiple rooms", evidenceIds: ["unattributed-photo"], findings: [] },
      { _id: "sibling-only", projectId: f.projectId, rootVisitId: "sibling-only", revision: 1, isOriginal: true, inspectedAt: new Date(at.getTime()+1), recordedAt: new Date(at.getTime()+1),
        sourceDigest: f.summary.sourceDigest, inspectorId: f.manager.id, inspectorName: f.manager.name, itemIds: [f.summary.source.items[1]!.id], items: [f.summary.source.items[1]!],
        notes: "Other room", evidenceIds: [], findings: [] }
    ] as any);
    const page = await service.list(f.buyer, f.projectId, { scopeId: a.id, limit: 1 });
    expect(page.total).toBe(1); expect(page.visits[0]!.items).toHaveLength(1); expect(page.visits[0]!.evidenceIds).toEqual([]);
    expect((await service.list(f.buyer, f.projectId, { scopeId: b.id, limit: 1, offset: 1 })).total).toBe(2);
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(2);
  });

  it("keeps same-named rooms separate, completes simultaneous visits independently and excludes project history", async () => {
    const f = await fixture();
    const a = await configure(f, f.scopes[0]!, 2), b = await configure(f, f.scopes[1]!, 3);
    expect(a.schedule?.nextTask?.dueDate).not.toEqual(b.schedule?.nextTask?.dueDate);
    expect((await listScheduledInspectionTasks(f.manager)).map(task => task.inspection?.scopeId).sort()).toEqual([a.scope!.id, b.scope!.id].sort());
    at = new Date(lifecycleAt.getTime() + 60_000);
    const inputs = [recordInput(f, a), recordInput(f, b)];
    const [va, vb] = await Promise.all(inputs.map(input => service.record(f.manager, f.projectId, input)));
    expect(va.scopeId).not.toEqual(vb.scopeId); expect(va.planId).toBeNull(); expect(vb.planId).toBeNull();
    const pa = await service.list(f.buyer, f.projectId, { scopeId: a.scope!.id, limit: 1 });
    expect(pa.total).toBe(1); expect(pa.visits.map(visit => visit.id)).toEqual([va.id]); expect(pa.completedCount).toBe(0);
    expect(await service.record(f.manager, f.projectId, inputs[0])).toEqual(va);
    expect((await service.list(f.buyer, f.projectId)).visits.map(visit => visit.id).sort()).toEqual([va.id, vb.id].sort());
    expect(pa.schedule!.nextTask!.id).not.toBe(a.schedule!.nextTask!.id);
    expect((await service.list(f.buyer, f.projectId, { scopeId: b.scope!.id })).schedule!.latestVisitId).toBe(vb.id);
  });

  it("rejects cross-item tasks/items, cross-project scope, stale configuration and conflicting retries", async () => {
    const f = await fixture(), other = await fixture("b");
    const a = await configure(f, f.scopes[0]!, 2), b = await configure(f, f.scopes[1]!, 3);
    await expect(service.list(f.buyer, f.projectId, { scopeId: other.scopes[0]!.id })).rejects.toMatchObject({ status: 404 });
    at = new Date(lifecycleAt.getTime() + 60_000);
    await expect(service.record(f.manager, f.projectId, { ...recordInput(f, a), taskId: b.schedule!.nextTask!.id })).rejects.toMatchObject({ status: 409 });
    await expect(service.record(f.manager, f.projectId, { ...recordInput(f, a), itemIds: recordInput(f, b).itemIds })).rejects.toMatchObject({ status: 409 });
    const command = { scopeId: a.scope!.id, expectedVersion: a.schedule!.version, sourceDigest: a.sourceDigest, intervalDays: 3, ownerId: f.manager.id, reason: "Adjust this item only", idempotencyKey: key() };
    const results = await Promise.allSettled([service.configureSchedule(f.buyer, f.projectId, command), service.configureSchedule(f.buyer, f.projectId, { ...command, idempotencyKey: key() })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((await service.list(f.buyer, f.projectId, { scopeId: b.scope!.id })).schedule).toEqual(b.schedule);
  });

  it("starts only actual issued scope and does not attach pending item schedules to an unrelated order", async () => {
    const f = await fixture();
    await ProjectPurchaseOrderModel.deleteOne({ _id: f.orderId });
    const a = await configure(f, f.scopes[0]!, 2), b = await configure(f, f.scopes[1]!, 3);
    expect(a.schedule?.state).toBe("pending_issue"); expect(b.schedule?.state).toBe("pending_issue");
    const scope = f.scopes[0]!;
    await lcTransaction(session => startProcurementInspectionSchedule(f.projectId, at, session, { ...scope, sourceLineItemKeys: [scope.sourceLineItemKey] }));
    expect((await service.list(f.buyer, f.projectId, { scopeId: scope.id })).schedule?.state).toBe("scheduled");
    expect((await service.list(f.buyer, f.projectId, { scopeId: b.scope!.id })).schedule?.state).toBe("pending_issue");
  });

  it("does not attach evidence from a sibling task even under the same visit identity", async () => {
    const f = await fixture(); const a = await configure(f, f.scopes[0]!, 2), b = await configure(f, f.scopes[1]!, 3);
    at = new Date(lifecycleAt.getTime() + 60_000); const input = recordInput(f, a);
    await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "sibling-evidence", projectId: f.projectId, entityId: input.visitId,
      purpose: "inspection", scopeId: b.scope!.id, scheduleId: b.schedule!.id, taskId: b.schedule!.nextTask!.id } as any);
    await expect(service.record(f.manager, f.projectId, { ...input, evidenceIds: ["sibling-evidence"] })).rejects.toMatchObject({ status: 409 });
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(0);
  });
});
