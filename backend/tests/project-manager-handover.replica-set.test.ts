import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { hashPlanDocumentManifest } from "../src/domain/estimate-plan-document.js";
import type { PlanDocumentManifest } from "../src/contracts/estimate-plan-document.js";
import { defaultMaterialSignoffTemplate } from "../src/domain/material-signoff-template.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { MaterialSignoffBatchModel, MaterialSignoffEventModel } from "../src/models/MaterialSignoff.js";
import { MaterialSignoffAttachmentModel } from "../src/models/MaterialSignoffAttachment.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { EstimateDesignPlanDocumentModel } from "../src/models/EstimateDesignPlanDocument.js";
import { ProjectManagerEventModel } from "../src/models/ProjectManagerEvent.js";
import { createPMHandoverDocuments, readPMWorkflowHandover } from "../src/services/project-manager/handover.js";
import type { PublicUser } from "../src/services/auth.service.js";
import type { PMWorkflowDecision } from "../src/contracts/project-manager-workflow.js";
import type { FileStorage } from "../src/storage/storage.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const upstream = vi.hoisted(() => ({ source: vi.fn(), design: vi.fn(), scope: vi.fn() }));
vi.mock("../src/services/material-signoff-source.service.js", () => ({ readMaterialSignoffSource: upstream.source }));
vi.mock("../src/services/design-signoff.service.js", () => ({ readDesignSignoff: upstream.design }));
vi.mock("../src/services/procurement.service.js", () => ({ procurementItemSourceSnapshot: upstream.scope }));

const pm: PublicUser = { id: "pm-one", role: "site_manager", name: "Manager One", email: "manager-one@example.test" };
const other: PublicUser = { id: "pm-two", role: "site_manager", name: "Manager Two", email: "manager-two@example.test" };
const at = "2026-12-12T09:00:00.000Z";
const approvalDigest = "a".repeat(64);
const content = Buffer.from("synthetic handover evidence");
const answers = { D01: true, D02: true, D03: "preferred", D04: false, D06: "yes", D07: true,
  D08: true, D09: false, D11: true, D12: "Protect the original floor during installation.", D13: ["submitted-file"], D14: true };
const checklist = { template: defaultMaterialSignoffTemplate(), answers };
let mongo: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let bytes: Buffer;
const storage = { read: vi.fn(async () => bytes) } as unknown as FileStorage;

async function read(ack: PMWorkflowDecision | null = null, actor = pm, projectId = "project-one") {
  return mongoose.connection.transaction(session => readPMWorkflowHandover(actor, projectId, session, ack));
}

beforeAll(async () => { mongo = await startMongoReplicaSet("pm-handover-tests"); }, 30_000);
afterAll(async () => { await mongo?.stop(); });
beforeEach(async () => {
  await mongo.clear(); vi.clearAllMocks(); bytes = content;
  vi.mocked(storage.read).mockImplementation(async () => bytes);
  await UserModel.collection.insertMany([pm, other].map(user => ({ _id: user.id, name: user.name, email: user.email, role: user.role, active: true, deletedAt: null })));
  await ProjectModel.create([
    { _id: "project-one", name: "One", programManagerId: pm.id, status: "active", plannedStartAt: at, plannedEndAt: at,
      clientName: "Synthetic One", clientEmail: "one@example.test", clientEmailNormalized: "one@example.test", clientMobile: "0000000000" },
    { _id: "project-two", name: "Two", programManagerId: other.id, status: "active", plannedStartAt: at, plannedEndAt: at,
      clientName: "Synthetic Two", clientEmail: "two@example.test", clientEmailNormalized: "two@example.test", clientMobile: "0000000000" }
  ]);
  const handover = { submittedVersion: 2, sourceDigest: "b".repeat(64), approvalDigest,
    submittedBy: { actorId: "designer", name: "Designer", at }, itemKeys: [], projectChecklist: checklist };
  await MaterialSignoffBatchModel.create({ _id: "project-one", projectId: "project-one", version: 2,
    sourceDigest: "b".repeat(64), updatedAt: at, handover,
    projectChecklistDraft: { approvalDigest, template: checklist.template, answers: { D12: "PRIVATE DRAFT" } } });
  await MaterialSignoffEventModel.collection.insertMany([
    { _id: "submission", projectId: "project-one", visibility: "project_staff", key: "project-handover-checklist", action: "submit_checklist", at,
      checklist: handover, attachmentIds: ["submitted-file"] },
    { _id: "draft", projectId: "project-one", visibility: "designer", action: "save_checklist", at,
      attachmentIds: ["draft-file"] }
  ]);
  await MaterialSignoffAttachmentModel.collection.insertMany(["submitted-file", "draft-file"].map(id => ({ _id: id,
    projectId: "project-one", approvalDigest, uploaderId: "designer", filename: `${id}.pdf`, mimeType: "application/pdf",
    byteSize: content.length, sha256: sha256Hex(content), storageReference: `opaque-${id}`, uploadedAt: at })));
  await DesignPlanReviewRoundModel.collection.insertOne({ _id: "design-round", estimateId: "estimate", projectId: "project-one", status: "approved", decision: "approve",
    attachments: ["layout_2d", "renders"].map(layoutType => ({ uploadId: layoutType, layoutType, filename: `${layoutType}.pdf`, mimeType: "application/pdf",
      byteSize: content.length, sha256: sha256Hex(content), storageReference: `opaque-${layoutType}` })) });
  upstream.source.mockResolvedValue({ status: "available", approvalDigest, digest: "b".repeat(64), projectChecklistEnabled: true });
  upstream.design.mockResolvedValue({ source: { reviewRoundId: "design-round", sourceDigest: "c".repeat(64) }, clientSignoff: { id: "signed" } });
  upstream.scope.mockResolvedValue({ estimateId: "estimate", estimateVersion: 3, estimateReviewRoundId: "estimate-round",
    lineItems: [{ key: "line-one", mainLineName: "Joinery", mainBasketName: "Woodwork", subBasketName: "Cabinetry", roomName: "Kitchen",
      quantity: 7, unit: "sq ft", specification: "Approved hardwood" }] });
});

async function pinGenerated2DPlan() {
  const manifest: PlanDocumentManifest = { schemaVersion: 1, rendererVersion: 1, estimateId: "estimate", sourceUploadId: "layout_2d",
    originalFilename: "original-layout.pdf", originalMimeType: "application/pdf", originalFileReference: "opaque-original",
    originalSizeBytes: content.length, layoutType: "layout_2d", pages: [{ sourcePageId: "page-one", pageNumber: 1,
      width: 100, height: 100, basePageReference: "opaque-page", patches: [] }] };
  const manifestHash = hashPlanDocumentManifest(manifest);
  await EstimateDesignPlanDocumentModel.create({ _id: "generated-plan", estimateId: "estimate", sourceUploadId: "layout_2d",
    manifestHash, manifest, rendererVersion: 1, status: "ready", filename: "layout_2d.pdf", storageReference: "opaque-layout_2d",
    sha256: sha256Hex(content), byteSize: content.length, pageCount: 1, createdById: "designer" });
  await DesignPlanReviewRoundModel.collection.updateOne({ _id: "design-round" }, { $set: {
    planDocuments: [{ documentId: "generated-plan", sourceUploadId: "layout_2d", manifestHash }]
  }, $unset: { "attachments.0.layoutType": 1 } });
}

describe("Project Manager submitted handover", () => {
  it("shares submitted answers and approved documents without exposing drafts or creating state", async () => {
    const before = await MaterialSignoffEventModel.countDocuments();
    const view = await read();
    expect(view.available).toBe(true);
    expect(view.checks).toContainEqual({ id: "D12", label: "Additional instructions for Procurement", value: answers.D12 });
    expect(JSON.stringify(view)).not.toContain("PRIVATE DRAFT");
    expect(JSON.stringify(view)).not.toContain("opaque-");
    expect(view.documents.map(row => row.label).sort()).toEqual(["layout_2d.pdf", "renders.pdf", "submitted-file.pdf"]);
    expect(view.scope[0]).toMatchObject({ id: "line-one", label: "Joinery" });
    expect(view.scope[0]!.detail).toContain("Cabinetry");
    expect(await MaterialSignoffEventModel.countDocuments()).toBe(before);
  });

  it("keeps Procurement acknowledgment and unrelated configuration independent of the PM receipt", async () => {
    const original = await read();
    const ack: PMWorkflowDecision = { actorId: pm.id, actorName: pm.name, at, sourceToken: original.sourceToken!, comments: "Reviewed", evidenceIds: [] };
    await MaterialSignoffBatchModel.updateOne({ _id: "project-one" }, { $set: { "handover.acknowledgment": { actorId: "procurement", name: "Buyer", at } } });
    upstream.source.mockResolvedValue({ status: "unavailable", approvalDigest, digest: "d".repeat(64), projectChecklistEnabled: true });
    const next = await read(ack);
    expect(next.sourceToken).toBe(original.sourceToken);
    expect(next.acknowledgement).toEqual(ack);
    expect(next.procurementAcknowledgedBy).toBe("Buyer");
    expect(await read()).toMatchObject({ acknowledgement: null });
  });

  it("invalidates a receipt for revised approval and preserves the submitted history for reading", async () => {
    const original = await read();
    upstream.source.mockResolvedValue({ status: "available", approvalDigest: "e".repeat(64), digest: "b".repeat(64), projectChecklistEnabled: true });
    const next = await read({ actorId: pm.id, actorName: pm.name, at, sourceToken: original.sourceToken!, comments: "Reviewed", evidenceIds: [] });
    expect(next).toMatchObject({ available: false, sourceToken: null, acknowledgement: null, submittedVersion: 2 });
    expect(next.checks.length).toBeGreaterThan(0);
  });

  it("requires acknowledgment again for a revised submission under the same approved design", async () => {
    const original = await read();
    const batch = await MaterialSignoffBatchModel.findById("project-one").lean();
    const revised = { ...batch!.handover, submittedVersion: 3,
      projectChecklist: { ...checklist, answers: { ...answers, D12: "Protect the floor and the existing doorway." } } };
    await MaterialSignoffBatchModel.updateOne({ _id: "project-one" }, { $set: { handover: revised, version: 3 } });
    await MaterialSignoffEventModel.collection.insertOne({ _id: "revised-submission", projectId: "project-one",
      key: "project-handover-checklist", visibility: "project_staff", action: "submit_checklist", at,
      checklist: revised, attachmentIds: ["submitted-file"] });
    const next = await read({ actorId: pm.id, actorName: pm.name, at, sourceToken: original.sourceToken!, comments: "Reviewed", evidenceIds: [] });
    expect(next).toMatchObject({ available: true, submittedVersion: 3, acknowledgement: null });
    expect(next.sourceToken).not.toBe(original.sourceToken);
    expect(await MaterialSignoffEventModel.exists({ _id: "submission" })).not.toBeNull();
  });

  it("blocks missing mandatory answers, files and approved renders", async () => {
    await MaterialSignoffBatchModel.updateOne({ _id: "project-one" }, { $unset: { "handover.projectChecklist.answers.D14": 1 } });
    await MaterialSignoffEventModel.collection.updateOne({ _id: "submission" }, { $unset: { "checklist.projectChecklist.answers.D14": 1 } });
    await MaterialSignoffAttachmentModel.deleteOne({ _id: "submitted-file" });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "design-round" }, { $set: { attachments: [] } });
    const view = await read();
    expect(view.available).toBe(false);
    expect(view.blockers.join(" ")).toMatch(/Mandatory submitted handover answers/);
    expect(view.blockers.join(" ")).toMatch(/attachment is missing/);
    expect(view.blockers.join(" ")).toMatch(/Approved final 3D renders/);
  });

  it("rejects unrelated managers and cross-project access", async () => {
    await expect(read(null, other)).rejects.toMatchObject({ status: 404 });
    await expect(read(null, pm, "project-two")).rejects.toMatchObject({ status: 404 });
    expect(upstream.source).not.toHaveBeenCalled();
  });

  it("serves only submitted member files and validates bytes before acknowledgment", async () => {
    const documents = createPMHandoverDocuments(storage);
    expect(await documents.read(pm, "project-one", "material:submitted-file")).toMatchObject({ bytes: content, filename: "submitted-file.pdf" });
    await expect(documents.read(pm, "project-one", "material:draft-file")).rejects.toMatchObject({ status: 404 });
    await expect(documents.read(other, "project-one", "design:renders")).rejects.toMatchObject({ status: 404 });
    await mongoose.connection.transaction(session => documents.verify(pm, "project-one", session));
    bytes = Buffer.from("corrupt");
    await expect(mongoose.connection.transaction(session => documents.verify(pm, "project-one", session))).rejects.toMatchObject({ code: "PM_HANDOVER_DOCUMENT_CHANGED" });
  });

  it("renders completed project submissions read-only without inventing a PM acknowledgment", async () => {
    await ProjectModel.updateOne({ _id: "project-one" }, { $set: { status: "completed" } });
    upstream.source.mockResolvedValue({ status: "unavailable", reason: "Completed projects are read-only." });
    const view = await read();
    expect(view).toMatchObject({ available: false, acknowledgement: null, submittedVersion: 2 });
    expect(view.checks.length).toBeGreaterThan(0);
    expect(view.blockers).toContain("Historical handover is read-only.");
  });

  it("serves the approved generated 2D PDF using its pinned manifest classification", async () => {
    await pinGenerated2DPlan();
    const view = await read();
    expect(view.available).toBe(true);
    expect(view.documents.find(file => file.label === "layout_2d.pdf")).toMatchObject({ kind: "design" });
    expect(JSON.stringify(view)).not.toContain("opaque-");
    const documents = createPMHandoverDocuments(storage);
    expect(await documents.read(pm, "project-one", "design:layout_2d")).toMatchObject({ bytes: content, filename: "layout_2d.pdf" });
    await mongoose.connection.transaction(session => documents.verify(pm, "project-one", session));
  });

  it.each([
    { "manifest.originalFilename": "changed-original.pdf" },
    { sourceUploadId: "another-upload" },
    { estimateId: "another-estimate" },
    { sha256: "f".repeat(64) }
  ])("rejects a generated plan that no longer matches its approved pin: %j", async changed => {
    await pinGenerated2DPlan();
    await EstimateDesignPlanDocumentModel.collection.updateOne({ _id: "generated-plan" }, { $set: changed });
    const view = await read();
    expect(view.available).toBe(false);
    expect(view.blockers.join(" ")).toMatch(/pinned manifest/);
    expect(view.documents.some(file => file.label === "layout_2d.pdf")).toBe(false);
    await expect(createPMHandoverDocuments(storage).read(pm, "project-one", "design:layout_2d")).rejects.toMatchObject({ status: 404 });
  });

  it("downloads exact acknowledged historical PDFs after completion even when an upload appears in a newer round", async () => {
    await pinGenerated2DPlan();
    const handover = await read();
    const document = handover.documents.find(file => file.label === "layout_2d.pdf")!;
    const documentId = decodeURIComponent(document.href.split("/").at(-1)!);
    expect(documentId).not.toBe("design:layout_2d");
    const receipt = { actorId: pm.id, actorName: pm.name, at, sourceToken: handover.sourceToken!, comments: "Reviewed", evidenceIds: [] };
    await ProjectManagerEventModel.collection.insertOne({ _id: "frozen-stage-event", projectId: "project-one", entityId: "project-one",
      family: "stage_workflow", version: 4, occurredAt: new Date(at), result: { projectId: "project-one", handover: { ...handover, acknowledgement: receipt } } });
    await ProjectModel.updateOne({ _id: "project-one" }, { $set: { status: "completed" } });
    const newerBytes = Buffer.from("different revision of the same original drawing upload");
    await DesignPlanReviewRoundModel.collection.insertOne({ _id: "newer-design-round", estimateId: "estimate", projectId: "project-one", status: "approved", decision: "approve",
      attachments: [{ uploadId: "layout_2d", layoutType: "layout_2d", filename: "newer-layout.pdf", mimeType: "application/pdf",
        byteSize: newerBytes.length, sha256: sha256Hex(newerBytes), storageReference: "opaque-newer-layout" }] });
    upstream.design.mockResolvedValue({ source: { reviewRoundId: "newer-design-round", sourceDigest: "d".repeat(64) }, clientSignoff: { id: "newer-signature" } });
    vi.mocked(storage.read).mockImplementation(async reference => reference === "opaque-newer-layout" ? newerBytes : content);
    const documents = createPMHandoverDocuments(storage);
    const result = await documents.read(pm, "project-one", documentId);
    expect(result).toMatchObject({ bytes: content, filename: "layout_2d.pdf" });
    expect(storage.read).toHaveBeenLastCalledWith("opaque-layout_2d");
    await expect(documents.read(pm, "project-one", "design:layout_2d")).rejects.toMatchObject({ status: 404 });
    await expect(documents.read(other, "project-one", documentId)).rejects.toMatchObject({ status: 404 });
    await ProjectManagerEventModel.collection.updateOne({ _id: "frozen-stage-event" }, { $set: { "result.handover.acknowledgement": null } });
    await expect(documents.read(pm, "project-one", documentId)).rejects.toMatchObject({ status: 404 });
  });
});
