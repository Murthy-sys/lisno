import { Readable } from "node:stream";
import express from "express";
import { PDFDocument } from "pdf-lib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { MaterialVerificationPage } from "../src/contracts/material-verification.js";
import { lcDigest } from "../src/domain/procurement-lifecycle.js";
import { errorHandler } from "../src/middleware/errors.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { ProcurementFindingModel } from "../src/models/ProcurementFinding.js";
import { ProcurementHandoverModel } from "../src/models/ProcurementHandover.js";
import { ProcurementHandoverRevisionModel } from "../src/models/ProcurementHandoverRevision.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProcurementLifecycleCommandModel } from "../src/models/ProcurementLifecycleCommand.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectSnagModel } from "../src/models/ProjectSnag.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createProcurementLifecycleRouter } from "../src/routes/procurement-lifecycle.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { AuthService } from "../src/services/auth.service.js";
import { handoverEvidenceEntityId } from "../src/services/procurement-handover.service.js";
import { createLifecycleEvidenceService } from "../src/services/procurement-lifecycle/evidence.js";
import { createLifecycleFindingBridge } from "../src/services/procurement-lifecycle/findings-bridge.js";
import { readLifecycleSource } from "../src/services/procurement-lifecycle/source.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { createMaterialVerificationService, readMaterialVerificationReadiness } from "../src/services/procurement-material-verification.service.js";
import type { FileStorage, SaveFileInput } from "../src/storage/storage.js";
import { lifecycleActor, seedLifecycleFixture } from "./fixtures/procurement-lifecycle.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const issuedMaterial = {
  materialItemId: "material-board", revisionId: "board-config-v1", specificationDefinitionId: null, description: "Timber boards",
  brandName: "Synthetic brand", approvedWorkQuantity: "1", workUomId: "work-unit", unitsPerWorkUnit: "1",
  materialUnit: "piece", requiredQuantity: "1", packSize: null, packQuantity: null, orderPacks: null,
  verificationBeforeDelivery: true, verificationAfterDelivery: true
};
const beforeAt = "2026-11-28T10:00:00.000Z";
const receiptAt = "2026-11-28T11:00:00.000Z";
const afterAt = "2026-11-28T12:00:00.000Z";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let a: Awaited<ReturnType<typeof seedLifecycleFixture>>, b: typeof a;
const designer = lifecycleActor("verification-designer", "designer");
const admin = lifecycleActor("verification-admin", "super_admin");
const deps = { audit: createAuditService(createMemoryRepository()), now: () => new Date("2026-11-28T13:00:00Z") };
const service = createMaterialVerificationService({ ...deps, createFindingInSession: createLifecycleFindingBridge(deps) });

beforeAll(async () => {
  replica = await startMongoReplicaSet("material-verification");
  await ProcurementLifecycleCommandModel.syncIndexes();
  await ProcurementHandoverModel.syncIndexes();
  await ProcurementHandoverRevisionModel.syncIndexes();
}, 120_000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear();
  a = await seedLifecycleFixture("verification-a");
  b = await seedLifecycleFixture("verification-b");
  for (const actor of [designer, admin]) await UserModel.collection.insertOne({ _id: actor.id, ...actor, active: true } as any);
  await ProjectModel.collection.updateOne({ _id: a.projectId }, { $set: { assignedDesignerIds: [designer.id] } });
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: a.revisionId }, { $set: {
    "lines.0.scopeType": "supply", "lines.0.materialRequirements": [{ ...issuedMaterial, verificationPolicyVersion: 1,
      beforeDeliveryResponsibleRoles: ["designer", "procurement"], afterDeliveryResponsibleRoles: ["site_manager"] }],
    "lines.1.scopeType": "supply", "lines.1.materialRequirements": [issuedMaterial]
  } });
});

const page = () => service.list(a.buyer, a.projectId);
it("keeps verification results and evidence authorization tied to the selected source occurrence", async () => {
  const source = await lcTransaction(session => readLifecycleSource(a.projectId, session));
  const scope = source.itemScopes![0]!, sibling = source.itemScopes![1]!;
  const revision = await ProjectPurchaseOrderRevisionModel.findById(a.revisionId).lean();
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: a.revisionId }, { $set: {
    lines: revision!.lines.map((line: Record<string, unknown>) => ({ ...line, estimateId: scope.estimateId,
      estimateVersion: scope.estimateVersion, estimateReviewRoundId: scope.estimateReviewRoundId }))
  } });
  const scoped = await service.list(a.buyer, a.projectId, { scopeId: scope.id, limit: 1 });
  expect(scoped.scope?.id).toBe(scope.id);
  expect(scoped.total).toBe(2);
  expect(scoped.items).toHaveLength(1);
  expect((await service.list(a.buyer, a.projectId, { scopeId: sibling.id })).items).toEqual([]);
  const before = check(await page(), "before_delivery");
  await expect(service.record(a.buyer, a.projectId, before.id, { ...command(scoped), scopeId: sibling.id })).rejects.toMatchObject({ status: 404 });
  await expect(service.authorizeEvidenceUpload(a.buyer, a.projectId, before.id, { scopeId: sibling.id })).rejects.toMatchObject({ status: 404 });
  const saved = await service.record(a.buyer, a.projectId, before.id, { ...command(scoped), scopeId: scope.id });
  expect(saved.check.id).toBe(before.id);
  await expect(service.authorizeEvidenceRead(a.buyer, a.projectId, before.id, { scopeId: scope.id })).resolves.toBeUndefined();
  await expect(service.authorizeEvidenceRead(a.buyer, a.projectId, before.id, { scopeId: sibling.id })).rejects.toMatchObject({ status: 404 });
});
function command(view: MaterialVerificationPage, version = 0) {
  return { expectedVersion: version, sourceDigest: view.sourceDigest, idempotencyKey: "initial-result",
    performedAt: beforeAt, result: "pass", remarks: "Quantity and finish checked", evidenceIds: [] };
}
function check(view: MaterialVerificationPage, stage: "before_delivery" | "after_delivery") {
  return view.items.find(item => item.stage === stage)!;
}

async function recordReceipt() {
  const source = await lcTransaction(session => readLifecycleSource(a.projectId, session));
  const item = source.items.find(row => row.lineId === `${a.orderId}-line-0`)!;
  const entityId = handoverEvidenceEntityId(a.projectId);
  const id = `handover-check-${lcDigest([item.id, "receipt"]).slice(0, 40)}`;
  await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "delivery-proof", projectId: a.projectId, entityId,
    purpose: "handover", kind: "document", originalFilename: "receipt.pdf" } as any);
  await ProcurementHandoverRevisionModel.collection.insertOne({ _id: "check-receipt-v1", projectId: a.projectId,
    version: 1, sourceSnapshot: source, answers: [{ checkId: id, answer: "pass", note: "Delivery receipt checked", evidenceIds: ["delivery-proof"],
      actorId: a.buyer.id, recordedAt: receiptAt }] } as any);
  await ProcurementHandoverModel.collection.insertOne({ _id: entityId, projectId: a.projectId,
    currentRevisionId: "check-receipt-v1", version: 1 } as any);
}

describe("issued material delivery verification", () => {
  it("routes scoped users through existing lifecycle middleware and enforces frozen stage roles", async () => {
    const people = [a.buyer, b.buyer, a.manager, a.finance, designer, admin];
    const auth = { authenticate: async (id: string) => people.find(actor => actor.id === id)! } as AuthService;
    const services = { materialVerification: service } as Parameters<typeof createProcurementLifecycleRouter>[1];
    const app = express();
    app.use(express.json());
    app.use(createProcurementLifecycleRouter(auth, services, 1024));
    app.use(errorHandler);
    const base = `/projects/${a.projectId}/procurement-lifecycle/material-verifications`;
    const listed = await request(app).get(base).set("Authorization", `Bearer ${designer.id}`).expect(200);
    const view: MaterialVerificationPage = listed.body.data;
    const before = check(view, "before_delivery");
    expect(view.items).toHaveLength(2);
    expect(before).toMatchObject({ canRecord: true, eligibleRoles: ["designer", "procurement"], materialItemId: issuedMaterial.materialItemId });
    await request(app).get(base).set("Authorization", `Bearer ${b.buyer.id}`).expect(404);
    await request(app).get(base).set("Authorization", `Bearer ${a.finance.id}`).expect(403);
    await request(app).post(`${base}/${before.id}/results`).set("Authorization", `Bearer ${admin.id}`).send(command(view)).expect(404);
    const saved = await request(app).post(`${base}/${before.id}/results`).set("Authorization", `Bearer ${designer.id}`).send(command(view)).expect(200);
    expect(saved.body.data).toMatchObject({ actorRole: "designer", actorId: designer.id, result: "pass", check: { orderRevisionId: a.revisionId } });
    expect(await ProcurementInspectionVisitModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments({ actorId: designer.id })).toBe(1);
  });

  it("uploads and downloads private evidence through only the authorized stage", async () => {
    const people = [designer, b.buyer, a.manager, a.buyer];
    const auth = { authenticate: async (id: string) => people.find(actor => actor.id === id)! } as AuthService;
    const files = new Map<string, Buffer>();
    const save = async ({ data }: SaveFileInput) => {
      const reference = `recorded-${files.size}`;
      files.set(reference, data);
      return { reference };
    };
    const storage: FileStorage = { save, saveGenerated: save, read: async id => files.get(id)!,
      open: async id => Readable.from(files.get(id)!), delete: async id => { files.delete(id); } };
    const services = { materialVerification: service, evidence: createLifecycleEvidenceService(storage) } as Parameters<typeof createProcurementLifecycleRouter>[1];
    const app = express();
    app.use(express.json());
    app.use(createProcurementLifecycleRouter(auth, services, 4096));
    app.use(errorHandler);
    const view = await page();
    const before = check(view, "before_delivery"), after = check(view, "after_delivery");
    const base = `/projects/${a.projectId}/procurement-lifecycle/material-verifications`;
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const pdf = Buffer.from(await document.save({ useObjectStreams: false }));
    const lifecycleEvidencePath = `/procurement/projects/${a.projectId}/lifecycle/evidence`;
    const deliveryEvidence = await request(app).post(lifecycleEvidencePath).set("Authorization", `Bearer ${a.buyer.id}`)
      .field("entityId", handoverEvidenceEntityId(a.projectId)).field("purpose", "handover")
      .attach("file", pdf, { filename: "delivery-receipt.pdf", contentType: "application/pdf" }).expect(201);
    expect(deliveryEvidence.body.data.items[0]).toMatchObject({ purpose: "handover", entityId: handoverEvidenceEntityId(a.projectId) });
    await request(app).post(`${base}/${before.id}/evidence`).set("Authorization", `Bearer ${a.manager.id}`)
      .attach("file", pdf, { filename: "check.pdf", contentType: "application/pdf" }).expect(404);
    const saved = await request(app).post(`${base}/${before.id}/evidence`).set("Authorization", `Bearer ${designer.id}`)
      .attach("file", pdf, { filename: "check.pdf", contentType: "application/pdf" }).expect(201);
    const evidenceId = saved.body.data.items[0].id;
    expect(saved.body.data.items[0]).toMatchObject({ purpose: "material_verification", entityId: before.id });
    await request(app).get(`${base}/${after.id}/evidence/${evidenceId}`).set("Authorization", `Bearer ${designer.id}`).expect(404);
    await request(app).get(`/procurement/projects/${a.projectId}/lifecycle/evidence/${evidenceId}`)
      .set("Authorization", `Bearer ${a.buyer.id}`).expect(404);
    await request(app).get(`${base}/${before.id}/evidence/${evidenceId}`).set("Authorization", `Bearer ${b.buyer.id}`).expect(404);
    await request(app).get(`${base}/${before.id}/evidence/${evidenceId}`).set("Authorization", `Bearer ${designer.id}`)
      .expect("Content-Type", "application/pdf").expect(200);
    const result = await service.record(designer, a.projectId, before.id, { ...command(view), evidenceIds: [evidenceId] });
    expect(result.evidenceIds).toEqual([evidenceId]);
  });

  it("requires receipt evidence for after-delivery and does not satisfy that check with the before result", async () => {
    const firstPage = await page();
    const before = check(firstPage, "before_delivery"), after = check(firstPage, "after_delivery");
    await service.record(a.buyer, a.projectId, before.id, command(firstPage));
    expect(after.status).toBe("awaiting_delivery");
    await expect(service.record(a.manager, a.projectId, after.id, command(firstPage))).rejects.toMatchObject({ status: 409 });
    await recordReceipt();
    const current = await service.list(a.manager, a.projectId);
    expect(check(current, "after_delivery")).toMatchObject({ status: "pending", canRecord: true, deliveryRecordedAt: receiptAt });
    await expect(service.record(a.manager, a.projectId, after.id, command(current))).rejects.toMatchObject({ status: 409 });
    const saved = await service.record(a.manager, a.projectId, after.id, { ...command(current), performedAt: afterAt });
    expect(saved).toMatchObject({ check: { stage: "after_delivery" }, result: "pass" });
    expect((await lcTransaction(session => readMaterialVerificationReadiness(a.projectId, session))).blockers).toEqual([]);
  });

  it("records one concurrent result, retains failures and immutable corrections, and links the canonical snag", async () => {
    await recordReceipt();
    const view = await page(), before = check(view, "before_delivery");
    const failed = { ...command(view), result: "fail", performedAt: afterAt,
      finding: { ownerId: a.manager.id, dueAt: "2026-11-29T12:00:00.000Z" } };
    const outcomes = await Promise.allSettled([
      service.record(designer, a.projectId, before.id, failed),
      service.record(a.buyer, a.projectId, before.id, { ...failed, idempotencyKey: "concurrent-result" })
    ]);
    const succeeded = outcomes.filter(outcome => outcome.status === "fulfilled");
    expect(succeeded).toHaveLength(1);
    const original = succeeded[0]!.value;
    const replayed = original.actorId === designer.id
      ? await service.record(designer, a.projectId, before.id, failed)
      : await service.record(a.buyer, a.projectId, before.id, { ...failed, idempotencyKey: "concurrent-result" });
    expect(replayed).toEqual(original);
    expect(original).toMatchObject({ result: "fail", late: true });
    expect(await ProjectSnagModel.countDocuments({ projectId: a.projectId })).toBe(1);
    expect(await ProcurementFindingModel.findById(original.findingId).lean()).toMatchObject({ origin: { kind: "material_verification", entityId: before.id } });
    const next = await page();
    await expect(service.record(a.buyer, a.projectId, before.id, { ...command(next, 1), idempotencyKey: "no-reason" }))
      .rejects.toMatchObject({ status: 409 });
    const corrected = await service.record(a.buyer, a.projectId, before.id, { ...command(next, 1),
      idempotencyKey: "corrected-result", performedAt: afterAt, correctionReason: "Replacement inspected" });
    expect(corrected).toMatchObject({ correctionOf: original.id, version: 2, result: "pass", late: true });
    expect(check(await page(), "before_delivery").results).toEqual([corrected, original]);
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: a.orderId }, { $set: { cancelledAt: new Date(afterAt) } });
    expect(check(await page(), "before_delivery")).toMatchObject({ status: "historical", canRecord: false });
  });

  it("rejects evidence from another check and surfaces ownerless current policy without changing legacy orders", async () => {
    const view = await page(), before = check(view, "before_delivery"), after = check(view, "after_delivery");
    await ProcurementLifecycleEvidenceModel.collection.insertOne({ _id: "wrong-stage-file", projectId: a.projectId,
      entityId: after.id, purpose: "material_verification", referenceEpoch: 0 } as any);
    await expect(service.record(a.buyer, a.projectId, before.id, { ...command(view), evidenceIds: ["wrong-stage-file"] }))
      .rejects.toMatchObject({ status: 409 });
    expect(await ProcurementLifecycleCommandModel.countDocuments({ projectId: a.projectId })).toBe(0);
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: a.revisionId }, { $set: { "lines.0.materialRequirements.0.beforeDeliveryResponsibleRoles": [] } });
    expect(check(await page(), "before_delivery")).toMatchObject({ status: "owners_required", canRecord: false });
    expect((await lcTransaction(session => readMaterialVerificationReadiness(a.projectId, session))).blockers)
      .toContainEqual(expect.objectContaining({ code: "MATERIAL_VERIFICATION_OWNERS_REQUIRED" }));
    expect(await service.list(b.buyer, b.projectId)).toMatchObject({ total: 0 });
  });
});
