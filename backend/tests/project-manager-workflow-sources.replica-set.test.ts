import { defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import mongoose from "mongoose";
import { beforeAll, afterAll, beforeEach, expect, it } from "vitest";
import { createAuditService } from "../src/services/audit.service.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createPMWorkflowService } from "../src/services/project-manager/workflow.js";
import { createPMHandoverDocuments } from "../src/services/project-manager/handover.js";
import { readMaterialSignoffSource } from "../src/services/material-signoff-source.service.js";
import { readClientDesignSignoff, signOffClientDesign } from "../src/services/design-signoff.service.js";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { defaultMaterialSignoffTemplate } from "../src/domain/material-signoff-template.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { MaterialSignoffBatchModel, MaterialSignoffEventModel } from "../src/models/MaterialSignoff.js";
import { ProjectScopeExceptionModel } from "../src/models/ProjectScopeException.js";
import { ProjectManagerEvidenceModel } from "../src/models/ProjectManagerEvidence.js";
import { ProjectManagerWorkflowModel } from "../src/models/ProjectManagerWorkflow.js";
import { ProjectManagerEventModel } from "../src/models/ProjectManagerEvent.js";
import { ProjectSnagModel } from "../src/models/ProjectSnag.js";
import { createProjectManagerClientService } from "../src/services/project-manager/client.js";
import type { PublicUser } from "../src/services/auth.service.js";
import type { FileStorage } from "../src/storage/storage.js";
import type { PMWorkflowView } from "../src/contracts/project-manager-workflow.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const at = new Date("2026-12-14T08:00:00Z");
const pm: PublicUser = { id: "source-pm", role: "site_manager", name: "Manager", email: "pm@example.test" };
const client: PublicUser = { id: "source-client", role: "client", name: "Client", email: "client@example.test" };
const designer: PublicUser = { id: "source-designer", role: "designer", name: "Designer", email: "designer@example.test" };
const bytes = Buffer.from("Synthetic approved design document");
const storage = { read: async () => bytes } as unknown as FileStorage;
const audit = createAuditService(createMemoryRepository());
const service = createPMWorkflowService({ audit, now: () => at, verifyHandoverDocuments: createPMHandoverDocuments(storage).verify });
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>, sequence = 0;
const command = (view: PMWorkflowView, action: Record<string, unknown>) => service.command(pm, "source-project", { expectedVersion: view.version, sourceToken: view.sourceToken, idempotencyKey: `source-workflow-${++sequence}`, ...action });
beforeAll(async () => { replica = await startMongoReplicaSet("pm-workflow-real-sources"); }, 120000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear(); sequence = 0;
  await UserModel.collection.insertMany([pm, client, designer].map(user => ({ _id: user.id, ...user, active: true, deletedAt: null })) as any);
  await ProjectModel.collection.insertOne({ _id: "source-project", name: "Source project", programManagerId: pm.id, clientId: client.id, primaryDesignerId: designer.id,
    assignedDesignerIds: [designer.id], status: "active", completionAuthority: "vendor_client", completionAuthorityVersion: 1,
    estimationWorkflowVersion: 3, estimateRequirementsVersion: 0, designTeamVersion: 0, actualStartAt: at, plannedEndAt: new Date("2027-02-01"),
    executionTiming: { estimateId: "estimate-a", estimateVersion: 1, estimateReviewRoundId: "approved-round", configurationVersion: 0, configurationBases: defaultWorkflowTimelines().bases, band: "below_10_lakh", column: 0, provenance: "activation", startedAt: at.toISOString(), duration: { status: "calculated", workdays: 40 }, timezone: "Asia/Kolkata", calculatedDueAt: "2027-02-01T00:00:00Z" } } as any);
  const lineItems = [{ id: "source-line", catalogueId: "CA01", roomName: "Living", specification: "Cabinet", unit: "nos", quantity: 1, rate: 100, ratePaise: 10000, amount: 100, amountPaise: 10000, included: true }];
  const snapshot = { propertyType: "villa", bedroomCount: null, rooms: [], scopes: [], selectedMainBasketIds: [], selectedMainBasketClassifications: [], lineItems,
    subtotal: 100, gst: 0, total: 100, subtotalPaise: 10000, gstPaise: 0, totalPaise: 10000 };
  const sourceDigest = quotationSnapshotDigest(snapshot);
  const salesApproval = { actorId: "source-sales", estimateVersion: 1, pricedRevision: 1, sourceDigest, approvedAt: at.toISOString() };
  const estimation = { ...newQuotationLifecycle(), phase: "post", status: "draft", preApproval: { reviewRoundId: "source-quote", estimateVersion: 1, approvedAt: at.toISOString() }, salesApproval,
    approvedDesignScopeRevision: 1, designApproval: { reviewRoundId: "source-design", designPlanVersion: 1, designScopeRevision: 1, estimateReviewRoundId: "source-quote", approvedAt: at.toISOString() } };
  await EstimateModel.collection.insertOne({ _id: "source-estimate", projectId: "source-project", leadId: "source-lead", ownerId: "source-sales", version: 2,
    ...snapshot, status: "client_approved", estimation, designPlanStatus: "approved", designPlanVersion: 1, designLifecycleVersion: 0,
    designPlanDesignerId: designer.id, designPlanAssignedAt: at } as any);
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "source-quote", estimateId: "source-estimate", projectId: "source-project", leadId: "source-lead", estimateVersion: 1,
    workflowVersion: 3, phase: "pre", requirementsVersion: 0, designScopeRevision: 1, pricedRevision: 1, sourceDigest, submittedById: "source-sales", salesApproval,
    estimateSnapshot: snapshot, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: at } as any);
  await DesignPlanReviewRoundModel.collection.insertOne({ _id: "source-design", projectId: "source-project", estimateId: "source-estimate", designPlanVersion: 1,
    designScopeRevision: 1, status: "approved", decision: "approve", decidedById: client.id, decidedAt: at, submittedRevisionIds: ["source-2d-revision", "source-render-revision"],
    attachments: ["layout_2d", "renders"].map(layoutType => ({ uploadId: layoutType, layoutType, filename: `${layoutType}.pdf`, mimeType: "application/pdf", byteSize: bytes.length, sha256: sha256Hex(bytes), storageReference: `fixture-${layoutType}` })) } as any);
  const clientView = await readClientDesignSignoff(client, "source-project");
  expect(clientView.source, JSON.stringify(clientView.blockers)).not.toBeNull();
  await signOffClientDesign({ actor: client, projectId: "source-project", audit, now: () => at, command: {
    expectedReviewRoundId: clientView.source!.reviewRoundId, expectedDesignPlanVersion: 1, expectedDesignLifecycleVersion: 0,
    expectedSourceDigest: clientView.source!.sourceDigest, confirmation: true, idempotencyKey: "source-client-signoff"
  } });
  const source = await readMaterialSignoffSource("source-project");
  expect(source.approvalDigest, source.reason).toBeTruthy();
  const checklist = { template: defaultMaterialSignoffTemplate(), answers: { D01: true, D02: true, D03: "preferred", D04: false, D06: "yes", D07: true, D08: true, D09: false, D11: false, D14: true } };
  const handover = { submittedVersion: 1, sourceDigest: source.digest, approvalDigest: source.approvalDigest, submittedBy: { actorId: designer.id, name: designer.name, at: at.toISOString() }, itemKeys: [], projectChecklist: checklist };
  await MaterialSignoffBatchModel.create({ _id: "source-project", projectId: "source-project", version: 1, sourceDigest: source.digest, updatedAt: at.toISOString(), handover });
  await MaterialSignoffEventModel.collection.insertOne({ _id: "source-handover", projectId: "source-project", key: "project-handover-checklist", action: "submit_checklist", visibility: "project_staff", at: at.toISOString(), checklist: handover, attachmentIds: [] } as any);
  // An existing, explicit approved scope exception satisfies execution without a vendor assignment.
  await ProjectScopeExceptionModel.collection.insertOne({ _id: "source-exception", projectId: "source-project", estimateId: "source-estimate", estimateVersion: 1,
    estimateReviewRoundId: "source-quote", sourceLineItemKey: "source-line", sourceSectionId: "CA", kind: "externally_fulfilled", reason: "Client installed this approved cabinet", createdAt: at } as any);
});

async function completeChecks(view: PMWorkflowView, quality: boolean) {
  const answers = [];
  for (const check of view.checks.filter(row => (row.section === "quality") === quality)) {
    const evidenceIds: string[] = [];
    if (check.id.endsWith("-photos")) {
      const id = `source-photo-${++sequence}`;
      await ProjectManagerEvidenceModel.collection.insertOne({ _id: id, projectId: "source-project", entityId: check.id, kind: "image" } as any);
      evidenceIds.push(id);
    }
    answers.push({ id: check.id, answer: "pass", remarks: "Verified against approved scope", evidenceIds });
  }
  return command(view, { action: "save_checks", answers });
}
async function finalReady() {
  let view = await service.read(pm, "source-project");
  expect(view.handover.blockers).toEqual([]);
  view = await command(view, { action: "revise_schedule", startDate: "2026-12-14", totalDays: 40, calendarVersion: 0, reason: "Initial stage schedule" });
  view = await command(view, { action: "acknowledge_handover", comments: "Documents checked" });
  view = await completeChecks(view, false);
  view = await command(view, { action: "acknowledge_readiness", comments: "Site ready for commencement", evidenceIds: [] });
  expect(view.stages[2]?.blockers).toEqual([]);
  return completeChecks(view, true);
}
it("completes the four stages against concrete quotation/design/handover sources and preserves downstream approval", async () => {
  let view = await finalReady();
  view = await command(view, { action: "sign_off", comments: "Quality inspection complete", evidenceIds: [] });
  expect(view.stages.map(stage => stage.status)).toEqual(["completed", "completed", "completed", "completed"]);
  expect(view.signoff?.actorId).toBe(pm.id);
  expect(view.handover.procurementAcknowledgedAt).toBeNull();
  expect((await ProjectModel.findById("source-project").lean())?.status).toBe("active");
  expect((await ProjectManagerWorkflowModel.findById("source-project").lean())?.actualCompleted.execution).toBeTruthy();
  await ProjectModel.updateOne({ _id: "source-project" }, { $set: { status: "completed", actualEndAt: at } });
  const historical = await service.read(pm, "source-project");
  expect(historical.historical).toBe(true); expect(historical.allowedActions).toEqual([]);
  expect(historical.signoff).toEqual(view.signoff); expect(historical.handover.acknowledgement).toEqual(view.handover.acknowledgement);
  expect(historical.stages.map(stage => stage.status)).toEqual(["completed", "completed", "completed", "completed"]);
  await expect(command(historical, { action: "sign_off", comments: "Must stay read only", evidenceIds: [] })).rejects.toMatchObject({ status: 409 });
});
it("serializes a new snag with final signing and invalidates stale completion without deleting its history", async () => {
  const view = await finalReady();
  const snags = createProjectManagerClientService({ audit, now: () => at });
  const outcomes = await Promise.allSettled([
    command(view, { action: "sign_off", comments: "Final verification complete", evidenceIds: [] }),
    snags.createSnag(pm, "source-project", { expectedVersion: 0, idempotencyKey: "source-critical-snag", title: "Sharp cabinet edge", description: "Repair sharp exposed edge", severity: "critical", evidenceIds: [] })
  ]);
  expect(outcomes[1]?.status).toBe("fulfilled");
  expect(await ProjectSnagModel.countDocuments({ projectId: "source-project" })).toBe(1);
  expect((await service.read(pm, "source-project")).signoff).toBeNull();
  expect(await ProjectManagerEventModel.countDocuments({ action: "sign_off" })).toBe(outcomes[0]?.status === "fulfilled" ? 1 : 0);
});
it("fences a revised handover against stale acknowledgment", async () => {
  let view = await service.read(pm, "source-project");
  view = await command(view, { action: "revise_schedule", startDate: "2026-12-14", totalDays: 40, calendarVersion: 0, reason: "Initial schedule" });
  await mongoose.connection.transaction(async session => {
    await ProjectModel.updateOne({ _id: "source-project" }, { $inc: { estimationFenceEpoch: 1 } }, { session });
    await MaterialSignoffBatchModel.updateOne({ _id: "source-project" }, { $inc: { version: 1 }, $set: { "handover.submittedVersion": 2 } }, { session });
  });
  await expect(command(view, { action: "acknowledge_handover", comments: "Cannot acknowledge stale submission" })).rejects.toMatchObject({ status: 409 });
  expect(await ProjectManagerEventModel.countDocuments({ action: "acknowledge_handover" })).toBe(0);
});
