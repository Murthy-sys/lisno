import { VendorExecutionReportReviewModel } from "../src/models/VendorExecutionReportReview.js";
import { ExecutionNotificationModel } from "../src/models/ExecutionNotification.js";
import { acknowledgementChecklist, fixtureExecutionTiming } from "./fixtures/execution-timing.js";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecutionAction, ExecutionCommand, ExecutionWork } from "../src/contracts/vendor-execution.js";
import { executionCommandSchema, executionCutoff, executionDigest, executionLocalDate } from "../src/domain/vendor-execution.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { ProjectModel } from "../src/models/Project.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { SiteCompletionStateModel } from "../src/models/SiteCompletionState.js";
import { UserModel } from "../src/models/User.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { VendorWorkAssignmentModel } from "../src/models/VendorWorkAssignment.js";
import { VendorWorkImageModel } from "../src/models/VendorWorkImage.js";
import { VendorWorkReviewModel } from "../src/models/VendorWorkReview.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { VendorExecutionEventModel } from "../src/models/VendorExecutionEvent.js";
import { VendorExecutionReviewModel } from "../src/models/VendorExecutionReview.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { assertExecutionEditable, assertExecutionVerified, assertNoExecutionActivityForAmendment, createVendorExecutionService, currentExecutionVerification, initializeIssuedExecution, invalidateExecutionVerificationForClientChanges } from "../src/services/vendor-execution.service.js";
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
const secondId = "vendor-work:order-b:1:line-a";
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
async function schedule() {
  await initialize(); await command(vendor, "acknowledge");
  await command(vendor, "propose_schedule", { startDate: "2026-10-09", finishDate: "2026-10-15", reason: "Confirming the proposed window" });
  return command(manager, "confirm_schedule", { startDate: "2026-10-09", finishDate: "2026-10-15" });
}
async function photo(imageId = "current-photo", overrides: Record<string, unknown> = {}) {
  await VendorWorkImageModel.collection.insertOne({ _id: imageId, assignmentId: id, projectId: "project-a", vendorId: "vendor-a", executionRound: 1, uploadedAt: clock, ...overrides } as any);
  return imageId;
}
async function savedWork() {
  return {
    state: await VendorExecutionStateModel.findById(id).lean(),
    assignment: await VendorWorkAssignmentModel.findById(id).lean(),
    events: await VendorExecutionEventModel.find({ assignmentId: id }).sort({ _id: 1 }).lean(),
    reviews: await VendorExecutionReviewModel.find({ assignmentId: id }).sort({ _id: 1 }).lean(),
    audit: await AuditEventModel.find().sort({ _id: 1 }).lean()
  };
}
async function submission() {
  await schedule();
  await command(vendor, "report", { progress: 100, status: "in_progress", note: "Ceiling completed" });
  await photo();
  return command(vendor, "submit", { note: "Ready for inspection" });
}
beforeAll(async () => {
  replica = await startMongoReplicaSet("execution-report-review-tests");
  for (const model of [VendorExecutionReportReviewModel, UserModel, VendorExecutionStateModel, VendorExecutionEventModel, VendorExecutionReviewModel, VendorWorkAssignmentModel, AuditEventModel]) await model.syncIndexes();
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


async function progress(note = "Installed the first ceiling frame") {
  const image = await photo(`photo-${++serial}`);
  await command(vendor, "report", { updateType: "progress", progress: 20, status: "in_progress", note, nextAction: "Install the remaining ceiling frame", imageIds: [image] });
  return (await service.reports(manager, id, { state: "open" })).items[0]!;
}
async function review(action: "approve_report" | "query_report" | "reply_report", reportId: string, expectedReportRevision: number, who = manager, fields: Partial<ExecutionCommand> = {}) {
  return command(who, action, { reportId, expectedReportRevision, ...fields });
}
describe("report-specific progress review", () => {
  it("retains query/reply evidence and older open reports without changing work or completion", async () => {
    await schedule();
    const first = await progress();
    expect(first.review).toEqual({ state: "pending", revision: 0, history: [] });
    await review("query_report", first.eventId, 0, manager, { note: "Please show the corner fixing" });
    await progress("Installed the remaining ceiling frame");
    expect((await service.reports(vendor, id, { state: "queried" })).items.map(row => row.eventId)).toContain(first.eventId);
    const before = await service.detail(vendor, id);
    await command(manager, "hold", { reason: "Awaiting inspection", reviewDate: "2026-10-12" });
    const replyImage = await photo("corner-photo");
    await review("reply_report", first.eventId, 1, vendor, { note: "Corner fixing is now visible", imageIds: [replyImage] });
    const afterReply = (await service.reports(manager, id, { reportId: first.eventId })).items[0]!;
    expect(afterReply.review.state).toBe("reply_pending");
    expect(afterReply.imageIds).toEqual(first.imageIds);
    expect(afterReply.review.history[1]?.imageIds).toEqual([replyImage]);
    await review("approve_report", first.eventId, 2);
    const after = await service.detail(manager, id);
    expect(after.progress).toBe(before.progress);
    expect(after.latestNote).toBe(before.latestNote);
    expect(after.verification).toBeNull();
    expect(after.submission).toBeNull();
    expect(after.hold?.reason).toBe("Awaiting inspection");
    expect(after.scheduleConstraints).toEqual(before.scheduleConstraints);
    expect(after.reportReviewCounts).toEqual({ pending: 1, queried: 0, replyPending: 0 });
    expect((await service.reports(manager, id, { reportId: first.eventId })).items[0]?.review.history.map(row => row.action)).toEqual(["query_report", "reply_report", "approve_report"]);
    expect(await ExecutionNotificationModel.countDocuments({ kind: { $in: ["report_pending", "report_queried", "report_replied", "report_approved"] }, deliveryStatus: { $ne: "suppressed" } })).toBe(0);
  });
  it("retains repeated query cycles and isolates another report on the same assignment", async () => {
    await schedule();
    const first = await progress("Installed the first ceiling frame");
    const second = await progress("Installed the second room frame");
    await review("query_report", first.eventId, 0, manager, { note: "Show the corner fastening" });
    await review("reply_report", first.eventId, 1, vendor, { note: "Corner fastening shown", imageIds: first.imageIds });
    const firstCycle = (await service.reports(manager, id, { reportId: first.eventId })).items[0]!.review.history;
    await review("query_report", first.eventId, 2, manager, { note: "Please also show the wall clearance" });
    expect((await service.reports(manager, id, { reportId: first.eventId })).items[0]!.review.history.slice(0, 2)).toEqual(firstCycle);
    const untouched = (await service.reports(manager, id, { reportId: second.eventId })).items[0]!;
    expect(untouched.review).toEqual({ state: "pending", revision: 0, history: [] });
    expect(untouched.imageIds).toEqual(second.imageIds);
    await expect(review("reply_report", second.eventId, 3, vendor, { note: "Reply addressed to the wrong report" })).rejects.toMatchObject({ status: 409 });
    await review("reply_report", first.eventId, 3, vendor, { note: "Wall clearance is twenty millimetres" });
    await review("approve_report", first.eventId, 4);
    const approved = (await service.reports(manager, id, { reportId: first.eventId })).items[0]!;
    expect(approved.review.history.map(entry => [entry.action, entry.revision])).toEqual([
      ["query_report", 1], ["reply_report", 2], ["query_report", 3], ["reply_report", 4], ["approve_report", 5]
    ]);
    expect(approved.review.history.slice(0, 2)).toEqual(firstCycle);
    expect(approved.imageIds).toEqual(first.imageIds);
    expect((await service.reports(manager, id, { reportId: second.eventId })).items[0]).toEqual(untouched);
    expect((await service.reports(manager, id, { state: "open" })).items.map(row => row.eventId)).toEqual([second.eventId]);
  });
  it("rejects unauthorized identities, wrong evidence, stale revisions and concurrent conflicting decisions", async () => {
    await schedule(); const report = await progress();
    for (const who of [otherSite, otherVendor, admin]) await expect(review("approve_report", report.eventId, 0, who)).rejects.toMatchObject({ status: who === admin ? 403 : 404 });
    await expect(review("query_report", report.eventId, 5, manager, { note: "Need detail" })).rejects.toMatchObject({ status: 409 });
    const current = await service.detail(manager, id);
    const base = { expectedVersion: current.version, reportId: report.eventId, expectedReportRevision: 0 };
    const outcomes = await Promise.allSettled([
      service.command(manager, id, { ...base, action: "query_report", note: "Explain fixing detail", idempotencyKey: "concurrent-query" }),
      service.command(manager, id, { ...base, action: "approve_report", idempotencyKey: "concurrent-approve" })
    ]);
    expect(outcomes.filter(row => row.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter(row => row.status === "rejected")).toHaveLength(1);
    expect((await service.reports(manager, id, { reportId: report.eventId })).items[0]?.review.history).toHaveLength(1);
  });
  it("deduplicates retries, rejects cross-round replies, and preserves historical unreviewed reports", async () => {
    await schedule(); const report = await progress();
    const current = await service.detail(manager, id);
    const input: ExecutionCommand = { action: "query_report", expectedVersion: current.version, reportId: report.eventId, expectedReportRevision: 0, note: "Please clarify fixing", idempotencyKey: "query-idempotent" };
    await service.command(manager, id, input); await service.command(manager, id, input);
    expect((await service.reports(manager, id, { reportId: report.eventId })).items[0]?.review.history).toHaveLength(1);
    await expect(service.command(manager, id, { ...input, note: "Different query" })).rejects.toMatchObject({ status: 409 });
    await VendorExecutionStateModel.updateOne({ _id: id }, { $inc: { executionRound: 1, version: 1 } });
    await expect(review("reply_report", report.eventId, 1, vendor, { note: "Answer from wrong round" })).rejects.toMatchObject({ status: 403 });
    expect((await service.reports(vendor, id, { reportId: report.eventId })).items[0]?.allowedActions).toEqual([]);
    expect((await service.reports(vendor, id, { state: "open" })).total).toBe(0);
    await VendorExecutionReportReviewModel.deleteMany({ reportId: report.eventId });
    expect((await service.reports(manager, id, { state: "unreviewed" })).items[0]?.review.state).toBe("unreviewed");
  });
  it("requires meaningful content and isolates explicit evidence", async () => {
    await schedule();
    await expect(command(vendor, "report", { updateType: "progress", progress: 20, status: "in_progress", note: "In progress.", imageIds: ["none"] })).rejects.toMatchObject({ status: 400 });
    await photo("foreign", { vendorId: "vendor-b" });
    await expect(command(vendor, "report", { updateType: "progress", progress: 20, status: "in_progress", note: "Installed first frame", nextAction: "Install next frame", imageIds: ["foreign"] })).rejects.toMatchObject({ status: 409 });
    const report = await progress();
    await review("query_report", report.eventId, 0, manager, { note: "Please clarify fixing" });
    await expect(review("reply_report", report.eventId, 1, vendor, { note: "Added detail", imageIds: ["foreign"] })).rejects.toMatchObject({ status: 409 });
  });
  it("projects the saved deadline independently from expired line bounds and works without assignments", async () => {
    await schedule();
    const page = await service.project(manager, "project-a");
    expect(page.project?.executionDeadline?.date).toBeTruthy();
    expect(page.project?.executionDeadline).toEqual((await service.detail(manager, id)).executionDeadline);
    clock = new Date("2027-01-01T09:00:00Z");
    expect((await service.detail(manager, id)).scheduleConstraints?.status).toBe("unavailable");
    expect((await service.detail(manager, id)).executionDeadline?.status).not.toBe("unavailable");
    await VendorWorkAssignmentModel.deleteMany({ projectId: "project-a" });
    expect((await service.project(manager, "project-a")).project?.executionDeadline?.date).toBe(page.project?.executionDeadline?.date);
  });
});
