import { ExecutionNotificationModel } from "../src/models/ExecutionNotification.js";
import { acknowledgementChecklist, fixtureExecutionTiming } from "./fixtures/execution-timing.js";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecutionAction, ExecutionCommand, ExecutionWork } from "../src/contracts/vendor-execution.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { VendorWorkAssignmentModel } from "../src/models/VendorWorkAssignment.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { VendorExecutionEventModel } from "../src/models/VendorExecutionEvent.js";
import { VendorExecutionReviewModel } from "../src/models/VendorExecutionReview.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { createVendorExecutionService, initializeIssuedExecution, invalidateExecutionVerificationForClientChanges } from "../src/services/vendor-execution.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

vi.mock("../src/services/vendor-readiness.service.js", () => ({ vendorActivation: vi.fn(async (vendor: { status: string }) => ({ lifecycleStatus: vendor.status, effectiveStatus: vendor.status === "active" ? "active" : "inactive", gates: { vendorSelfKpiComplete: true, procurementKpiComplete: true } })) }));
const actor = (id: string, role: PublicUser["role"], vendorId?: string): PublicUser => ({ id, name: id, email: `${id}@example.test`, role, ...(vendorId ? { vendorId } : {}) });
const vendor = actor("vendor-user", "vendor", "vendor-a");
const otherVendor = actor("other-vendor", "vendor", "vendor-b");
const site = actor("site-a", "site_manager");
const otherSite = actor("site-b", "site_manager");
const manager = site;
const otherManager = otherSite;
const admin = actor("admin", "super_admin");
const client = actor("client", "client");
const id = "vendor-work:order-a:1:line-a";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let clock = new Date("2026-10-08T09:00:00Z");
let serial = 0;
const service = createVendorExecutionService({ audit: createAuditService(createMemoryRepository()), now: () => clock });
const issuedLine = { id: "line-a", procurementItemId: "item-a", procurementItemVersion: 1, estimateId: "estimate-a", estimateVersion: 2, estimateReviewRoundId: "estimate-round-a", sourceSectionId: "basket-a", sourceLineItemKey: "source-a",
  roomName: "Living", itemName: "Ceiling", brand: "Approved", uomId: "sqm", uomCode: "SQM", uomName: "Square metre", quantityMilliUnits: 12_500, unitPricePaise: 7500, gstBasisPoints: 0,
  description: "Install the approved ceiling", targetDate: "2026-10-15", netPaise: 93750, gstPaise: 0, totalPaise: 93750 };
async function initialize(orderId = "order-a", projectId = "project-a", vendorId = "vendor-a") {
  await mongoose.connection.transaction(session => initializeIssuedExecution({ orderId, projectId, vendorId, revision: 1, lines: [issuedLine], actorId: admin.id, occurredAt: clock }, session));
}
async function command(who: PublicUser, action: ExecutionAction, fields: Partial<ExecutionCommand> = {}, workId = id): Promise<ExecutionWork> {
  const row = await service.detail(who, workId);
  return service.command(who, workId, { action, expectedVersion: row.version, idempotencyKey: `command-${++serial}`,
    ...(["acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision"].includes(action) ? { constraintsVersion: row.scheduleConstraints!.version } : {}),
    ...(action === "acknowledge" ? { checklist: acknowledgementChecklist, startDate: "2026-10-09", finishDate: "2026-10-15" } : {}),
    ...(["confirm_schedule", "request_schedule_revision"].includes(action) ? { proposalRevision: row.proposedSchedule?.revision ?? 1 } : {}), ...fields });
}
beforeAll(async () => {
  replica = await startMongoReplicaSet("vendor-execution-tests");
  for (const model of [UserModel, VendorExecutionStateModel, VendorExecutionEventModel, VendorExecutionReviewModel, VendorWorkAssignmentModel, AuditEventModel]) await model.syncIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear(); serial = 0; clock = new Date("2026-10-08T09:00:00Z");
  await UserModel.create([vendor, otherVendor, site, otherSite, admin, client].map(user => ({ _id: user.id, name: user.name, email: user.email, emailNormalized: user.email, passwordHash: "fixture-only", role: user.role, vendorId: user.vendorId ?? null, active: true })));
  await AiEstimatorKnowledgeVendorModel.collection.insertMany([{ _id: "vendor-a", name: "Vendor A", status: "active" }, { _id: "vendor-b", name: "Vendor B", status: "active" }] as any);
  await ProjectModel.collection.insertMany([{ _id: "project-a", name: "Project A", status: "active", programManagerId: manager.id }, { _id: "project-b", name: "Project B", status: "active", programManagerId: otherManager.id }] as any);
  await fixtureExecutionTiming(clock);
  await ProjectWorkflowTaskModel.collection.insertMany([{ _id: "site-task-a", projectId: "project-a", kind: "site_execution", assigneeRole: "site_manager", assigneeUserId: site.id, estimateId: "estimate-a", designPlanVersion: 1, status: "open", version: 1 }, { _id: "site-task-b", projectId: "project-b", kind: "site_execution", assigneeRole: "site_manager", assigneeUserId: otherSite.id, estimateId: "estimate-b", designPlanVersion: 1, status: "open", version: 1 }] as any);
  await EstimateModel.collection.insertMany(["a", "b"].map(key => ({ _id: `estimate-${key}`, projectId: `project-${key}`, status: "client_approved", designPlanStatus: "approved", designPlanVersion: 1 })) as any);
  for (const [orderId, projectId, vendorId] of [["order-a", "project-a", "vendor-a"], ["order-b", "project-a", "vendor-b"]]) {
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: orderId, projectId, vendorId, orderNumber: orderId.toUpperCase(), status: "approved", approvedRevision: 1, approvedRevisionId: `revision-${orderId}`, cancelledAt: null } as any);
    await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: `revision-${orderId}`, orderId, projectId, vendorId, orderNumber: orderId.toUpperCase(), revision: 1, lines: [{ ...issuedLine, quantityMilliUnits: orderId === "order-a" ? 12_500 : 27_000 }] } as any);
    await VendorWorkAssignmentModel.collection.insertOne({ _id: `vendor-work:${orderId}:1:line-a`, projectId, vendorId, orderId, orderRevision: 1, lineId: "line-a", procurementItemId: "item-a", estimateId: "estimate-a", estimateVersion: 2,
      estimateReviewRoundId: "estimate-round-a", sourceSectionId: "basket-a", sourceLineItemKey: "source-a", roomName: "Living", itemName: "Ceiling", description: "Approved ceiling", targetDate: "2026-10-15", status: "ready", version: 1, progress: 0, currentRound: 1, note: "", receipts: [], createdAt: clock, updatedAt: clock } as any);
  }
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "estimate-round-a", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2, status: "approved", decision: "approve", estimateSnapshot: { lineItems: [{ id: "source-a", included: true, pricingMode: "sub_vendor", mainLineId: "main-line-a", mainBasketId: "basket-a", subBasketId: "sub-a", mainBasketName: "POP", subBasketName: "Ceilings" }] } } as any);
});
afterAll(async () => { await replica?.stop(); });

// These tests exercise the real issued-line classifier, without mocking routing.
describe("non-PMC vendor reference dates", () => {
  it("acknowledges without dates and reports without a schedule; references never change deadlines or reporting start", async () => {
    await initialize();
    const before = await service.detail(vendor, id);
    expect(before.dateMode).toBe("reference");
    const row = await command(vendor, "acknowledge", { startDate: undefined, finishDate: undefined, constraintsVersion: undefined });
    expect(row).toMatchObject({ status: "not_started", schedule: null, proposedSchedule: null, referenceDates: { startDate: null, finishDate: null }, reportingStartsOn: "2026-10-09" });
    expect(row.allowedActions).toContain("report");
    expect(row.flags).not.toContain("schedule_required");
    const updated = await command(vendor, "propose_schedule", { startDate: "2025-01-01", finishDate: "2030-01-01", constraintsVersion: undefined });
    expect(updated.referenceDates).toMatchObject({ startDate: "2025-01-01", finishDate: "2030-01-01" });
    expect(updated.originalTargetDate).toBe(before.originalTargetDate);
    expect(updated.priorityDeadline).toEqual(before.priorityDeadline);
    expect(updated.schedule).toBeNull();
    expect(updated.reportingStartsOn).toBe(row.reportingStartsOn);
    const cleared = await command(vendor, "propose_schedule", { startDate: null });
    expect(cleared.referenceDates).toMatchObject({ startDate: null, finishDate: "2030-01-01" });
    await command(vendor, "report", { status: "in_progress", progress: 10, note: "Ceiling installation underway", nextAction: "Install remaining panels" });
    expect(await ExecutionNotificationModel.countDocuments({ kind: "schedule_proposed" })).toBe(0);
  });
  it.each([{ startDate: "2026-01-01" }, { finishDate: "2030-01-01" }])("allows one reference date %j", async fields => {
    await initialize();
    const row = await command(vendor, "acknowledge", { startDate: undefined, finishDate: undefined, ...fields });
    expect(row.status).toBe("not_started");
    expect(row.referenceDates).toMatchObject(fields);
  });
  it("keeps legacy proposals as history without a manager gate and safely resumes without a schedule", async () => {
    await initialize(); await command(vendor, "acknowledge");
    const proposal = { startDate: "2026-10-09", finishDate: "2026-10-15", revision: 1, submittedAt: clock, submittedById: vendor.id, constraintsVersion: "old", status: "pending" };
    await VendorExecutionStateModel.updateOne({ _id: id }, { $set: { status: "awaiting_schedule", proposedSchedule: proposal, reportingStartsOn: null } });
    const row = await service.detail(vendor, id);
    expect(row.status).toBe("not_started"); expect(row.allowedActions).toContain("report");
    expect((await service.detail(manager, id)).allowedActions).not.toContain("confirm_schedule");
    await command(vendor, "propose_schedule", { startDate: null, finishDate: null });
    expect((await VendorExecutionStateModel.findById(id).lean())?.reportingStartsOn).toBeNull();
    await command(manager, "hold", { reason: "Waiting for site access", reviewDate: "2026-10-10" });
    const resumed = await command(manager, "resume", { reason: "Site access restored" });
    expect(resumed.reportingStartsOn).toBe("2026-10-09");
    expect(resumed.schedule).toBeNull(); expect(resumed.proposedSchedule?.revision).toBe(1);
    await mongoose.connection.transaction(session => invalidateExecutionVerificationForClientChanges(id, client.id, "Revise the installation", session, clock));
    expect(await VendorExecutionStateModel.findById(id).lean()).toMatchObject({ status: "changes_requested", schedule: null, reportingStartsOn: "2026-10-09" });
  });
  it("preserves command identity, version, checklist and vendor access checks", async () => {
    await initialize();
    const before = await service.detail(vendor, id);
    const payload = { action: "acknowledge", expectedVersion: before.version, idempotencyKey: "reference-ack-retry", checklist: acknowledgementChecklist };
    const first = await service.command(vendor, id, payload);
    expect((await service.command(vendor, id, payload)).version).toBe(first.version);
    await expect(service.command(vendor, id, { ...payload, action: "propose_schedule", idempotencyKey: "reference-stale-key" })).rejects.toMatchObject({ status: 409 });
    await expect(service.command(otherVendor, id, { action: "propose_schedule", expectedVersion: first.version, idempotencyKey: "wrong-vendor-key" })).rejects.toMatchObject({ status: 404 });
    await expect(command(vendor, "propose_schedule", { startDate: "2030-01-01", finishDate: "2029-01-01" })).rejects.toMatchObject({ status: 400 });
    expect(await VendorExecutionEventModel.countDocuments({ assignmentId: id, action: "acknowledge" })).toBe(1);
    const event = await VendorExecutionEventModel.findOne({ assignmentId: id, action: "acknowledge" }).lean();
    expect(event).toMatchObject({ dateMode: "reference", referenceDates: { startDate: null, finishDate: null, updatedById: vendor.id } });
  });
  it("preserves canonical PMC date requirements and manager review", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "estimate-round-a" }, { $set: { "estimateSnapshot.lineItems.0.pricingMode": "pmc", "estimateSnapshot.lineItems.0.pmcVendorPayable": true, "estimateSnapshot.lineItems.0.pmcPaymentSplit": { version: 2, marginBps: 1000, vendorAmountPaise: 93750, lisnoAmountPaise: 9375, estimatedValuePaise: 103125, vendorPayablePaise: 93750, lisnoPayablePaise: 9375, totalPayablePaise: 103125, taxBasis: { subtotalPaise: 103125, gstPaise: 0 } } } });
    await initialize();
    expect((await service.detail(vendor, id)).dateMode).toBe("schedule");
    await expect(command(vendor, "acknowledge", { checklist: undefined })).rejects.toMatchObject({ status: 400 });
    await expect(command(vendor, "acknowledge", { startDate: undefined, finishDate: undefined })).rejects.toMatchObject({ status: 400 });
    const row = await command(vendor, "acknowledge");
    expect(row.status).toBe("awaiting_schedule"); expect(row.referenceDates).toBeNull();
    expect(row.allowedActions).not.toContain("report");
    expect((await service.detail(manager, id)).allowedActions).toContain("confirm_schedule");
  });
});
