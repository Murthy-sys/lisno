import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Readable } from "node:stream";
import { UserModel } from "../src/models/User.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { demoSeedData } from "../src/seed/data.js";
import { emptyDesignWorkflowState } from "../src/domain/design-workflow-state.js";
import { createMaterialSelectionsService } from "../src/services/material-selections.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import type { MaterialSelectionDetail } from "../src/contracts/material-selections.js";
import type { FileStorage } from "../src/storage/storage.js";
import { ProjectModel } from "../src/models/Project.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { ProjectMaterialSelectionModel } from "../src/models/ProjectMaterialSelection.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { normalizeDesignRules } from "../src/domain/main-line-design-rules.js";
import type { MaterialSelectionState } from "../src/domain/material-selections.js";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet("material-selection-regression"); await Promise.all([ProjectMaterialSelectionModel, UserModel, DesignWorkflowStateModel, AuthorizationCoordinationModel, AuditEventModel].map(model => model.syncIndexes())); }, 120_000);
beforeEach(async () => replica.clear());
afterAll(async () => replica?.stop());
const repository = createMongoRepository();
async function fixture() {
  await ProjectModel.collection.insertOne({ _id: "project-a", clientId: "client-a", status: "design" } as never);
  await EstimateModel.collection.insertOne({ _id: "estimate-a", projectId: "project-a", version: 5, status: "client_approved", lineItems: [{ id: "mutable-only", mainLineId: "main-a", included: true, roomName: "Wrong room" }], estimation: { workflowVersion: 2, preApproval: { reviewRoundId: "review-a", estimateVersion: 3, approvedAt: "2026-11-29T10:00:00.000Z" } } } as never);
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "review-a", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 3, status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: "client-a", decidedAt: new Date("2026-11-29T10:00:00.000Z"), estimateSnapshot: { lineItems: [{ id: "approved-line", mainLineId: "main-a", included: true, roomId: "kitchen", roomName: "Kitchen" }, { id: "excluded-line", mainLineId: "main-a", included: false }] } } as never);
  await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "main-a", name: "Laminate", status: "draft", draftRevisionId: "revision-a", activeRevisionId: "old-revision", version: 1 } as never);
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "revision-a", mainLineId: "main-a", status: "draft", category: "work", version: 1, materialItems: ["one", "two"].map(id => ({ id, description: `Material ${id}`, brandId: "brand-a", packSize: "Box XL", materialTypeId: "type-a", minimumOrderQuantity: 1, pricePaise: 1000 })) } as never);
  await AiEstimatorKnowledgeSectionModel.collection.insertMany([
    { _id: "overview", mainLineId: "main-a", revisionId: "revision-a", sectionKey: "overview", payload: { selectionNeeded: true } },
    { _id: "design", mainLineId: "main-a", revisionId: "revision-a", sectionKey: "design", payload: normalizeDesignRules({ answers: { physicalSampleApproval: true } }) }
  ] as never);
  await AiEstimatorKnowledgeMaterialOptionModel.collection.insertMany([{ _id: "brand-a", kind: "brand", name: "Brand A" }, { _id: "type-a", kind: "material_type", name: "Laminate" }] as never);
}
describe("Material selection approved-source and Mongo invariants", () => {
  it("reads immutable included lines and same Main Line retained Work material rows without writes or prices", async () => {
    await fixture(); const before = await AiEstimatorKnowledgeMainLineModel.findById("main-a").lean();
    const source = await repository.findMaterialSelectionSource("project-a");
    expect(source?.issues).toEqual([]); expect(source?.lines).toHaveLength(1);
    expect(source?.lines[0]).toMatchObject({ lineItemId: "approved-line", roomId: "kitchen", materials: [{ id: "one" }, { id: "two" }] });
    expect(JSON.stringify(source)).not.toContain("pricePaise");
    expect(await AiEstimatorKnowledgeMainLineModel.findById("main-a").lean()).toEqual(before);
    expect(await repository.findMaterialSelectionSource("project-other")).toBeNull();
  });
  it("uses the canonical v3 approval and rejects revised or tampered quotations", async () => {
    await fixture();
    const snapshot = { propertyType: "1BHK", bedroomCount: 1, rooms: [{ id: "kitchen", name: "Kitchen" }], scopes: [], selectedMainBasketIds: [], selectedMainBasketClassifications: [],
      lineItems: [{ id: "approved-line", source: "legacy", catalogueId: "main-a", mainLineId: "main-a", roomId: "kitchen", roomName: "Kitchen", unit: "nos", rate: 100, ratePaise: 10000, quantity: 1, included: true, amount: 100, amountPaise: 10000 }],
      subtotal: 100, gst: 18, total: 118, subtotalPaise: 10000, gstPaise: 1800, totalPaise: 11800 };
    const sourceDigest = quotationSnapshotDigest(snapshot);
    const salesApproval = { actorId: "sales-a", pricedRevision: 1, estimateVersion: 3, sourceDigest, approvedAt: "2026-11-29T09:00:00.000Z" };
    await EstimateModel.collection.updateOne({ _id: "estimate-a" } as never, { $set: { ...snapshot, version: 4, estimation: { workflowVersion: 3, phase: "post", status: "draft", requirementsVersion: 1, editClosedAt: null, preApproval: { reviewRoundId: "review-a", estimateVersion: 3, approvedAt: "2026-11-29T10:00:00.000Z" }, finalApproval: null, designScopeRevision: 1, approvedDesignScopeRevision: null, pendingReviewRoundId: null, preparationSnapshotId: null, pricedRevision: 1, designStartedAt: null, salesApproval, designApproval: null } } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $set: { workflowVersion: 3, phase: "pre", requirementsVersion: 1, pricedRevision: 1, designScopeRevision: 1, sourceDigest, estimateSnapshot: snapshot, submittedById: "sales-a", salesApproval } });
    expect(await repository.findMaterialSelectionSource("project-a")).toMatchObject({ issues: [], lines: [{ lineItemId: "approved-line" }] });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $set: { "estimateSnapshot.lineItems.0.roomName": "Tampered room" } });
    expect(await repository.findMaterialSelectionSource("project-a")).toMatchObject({ lines: [], issues: [expect.stringContaining("approval")] });
  });
  it("keeps tokens stable for price-only changes but invalidates changed material and never uses an old revision", async () => {
    await fixture(); const original = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { "materialItems.0.pricePaise": 9000 }, $inc: { version: 1 } });
    expect((await repository.findMaterialSelectionSource("project-a"))!.lines[0]!.sourceToken).toBe(original.sourceToken);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { "materialItems.0.description": "Changed finish" } });
    expect((await repository.findMaterialSelectionSource("project-a"))!.lines[0]!.sourceToken).not.toBe(original.sourceToken);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "main-a" } as never, { $set: { draftRevisionId: "missing-draft" } });
    expect(await repository.findMaterialSelectionSource("project-a")).toMatchObject({ lines: [], issues: [expect.stringContaining("needs correction")] });
  });
  it("does not recover mutable legacy lines when any review round exists and rejects mismatched approval actors", async () => {
    await fixture(); await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $set: { decidedById: "other-client" } });
    expect((await repository.findMaterialSelectionSource("project-a"))?.issues).toEqual([expect.stringContaining("reconciliation")]);
    await EstimateModel.collection.updateOne({ _id: "estimate-a" } as never, { $unset: { estimation: "" } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $set: { status: "withdrawn" } });
    expect(await repository.findMaterialSelectionSource("project-a")).toMatchObject({ lines: [], issues: [expect.stringContaining("reconciliation")] });
  });
  it("rejects collaborative admin approval without its immutable response proof", async () => {
    await fixture(); await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $set: { decisionSource: "admin_proof", decidedById: "admin-a" } });
    expect(await repository.findMaterialSelectionSource("project-a")).toMatchObject({ lines: [], issues: [expect.stringContaining("proof needs reconciliation")] });
  });
  it("requires both current flags and fails explicitly when material options are unavailable", async () => {
    await fixture(); await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": false } });
    expect((await repository.findMaterialSelectionSource("project-a"))?.lines).toEqual([]);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": true } });
    await AiEstimatorKnowledgeMaterialOptionModel.collection.deleteOne({ _id: "brand-a" } as never);
    expect((await repository.findMaterialSelectionSource("project-a"))?.lines[0]?.catalogueIssues?.length).toBeGreaterThan(0);
  });
  it("persists with CAS, rolls back source coordination and state, and keeps project isolation", async () => {
    await fixture(); const line = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    const next: MaterialSelectionState = { ...line, projectId: "project-a", version: 0, rounds: [{ id: "round-a", number: 1, status: "draft", createdAt: "2026-11-29T10:00:00.000Z", submittedAt: null, approvedAt: null, decidedAt: null, selectedOptionId: null, decisionNote: null, sourceToken: line.sourceToken, sourceRevisionId: line.sourceRevisionId, options: [] }], history: [{ id: "event-a", action: "save_draft", actorId: "designer-a", occurredAt: "2026-11-29T10:00:00.000Z", roundId: "round-a", note: "", idempotencyKey: "command-a", requestDigest: "a".repeat(64) }] };
    await expect(repository.runInTransaction(async tx => { await tx.findMaterialSelectionSource("project-a", true); await tx.saveMaterialSelection(next, 0); throw new Error("audit unavailable"); })).rejects.toThrow("audit unavailable");
    expect(await repository.listMaterialSelections("project-a")).toEqual([]);
    expect((await ProjectModel.findById("project-a").lean())?.estimationFenceEpoch).toBeUndefined();
    const results = await Promise.allSettled([1, 2].map(() => repository.runInTransaction(tx => tx.saveMaterialSelection(next, 0))));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await repository.listMaterialSelections("project-other")).toEqual([]);
    expect((await repository.listMaterialSelections("project-a"))[0]?.version).toBe(1);
  });
});


async function serviceSetup(manual = false) {
  await fixture();
  const actors = ["designer", "client"].map(role => ({ ...demoSeedData.users.find(user => user.role === role)!, id: `${role}-a` }));
  await UserModel.create(actors.map(actor => ({ ...actor, _id: actor.id })));
  const designer = actors[0]! as PublicUser, client = actors[1]! as PublicUser;
  const { estimationWorkflowVersion: _workflowVersion, ...projectFields } = demoSeedData.projects[0]!;
  await ProjectModel.collection.updateOne({ _id: "project-a" } as never, { $set: { ...projectFields, clientId: client.id, assignedDesignerIds: [designer.id], status: "design" }, $unset: { estimationWorkflowVersion: "" } });
  const workflow = emptyDesignWorkflowState("project-a"); workflow.initialPaymentAt = "2026-11-28T08:00:00.000Z"; workflow.stages.internal_kickoff = { completedAt: "2026-11-28T09:00:00.000Z" };
  await DesignWorkflowStateModel.collection.insertOne({ ...workflow, _id: "project-a" } as never);
  if (manual) await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": false } });
  const objects = new Map<string, Buffer>(); let sequence = 0;
  const save: FileStorage["save"] = async upload => { const reference = `isolated-${++sequence}`; objects.set(reference, upload.data); return { reference }; };
  const storage: FileStorage = { save, saveGenerated: save, read: async reference => { const data = objects.get(reference); if (!data) throw new Error("missing"); return data; }, delete: async reference => { objects.delete(reference); }, open: async reference => Readable.from(objects.get(reference)!) };
  const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage, clock: () => new Date("2026-11-30T10:00:00.000Z") });
  const command = (view: MaterialSelectionDetail) => ({ expectedVersion: view.version, sourceToken: view.sourceToken!, idempotencyKey: `replica-command-${++sequence}` });
  return { service, designer, client, command, objects, storage };
}

describe("Simple image selections transactional integration", () => {
  it("keeps image tokens independent of material rows and lists other approved room instances as candidates", async () => {
    await fixture(); const original = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { materialItems: [] } });
    const changed = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    expect(changed.imageSourceToken).toBe(original.imageSourceToken); expect(changed.issues).toEqual([]); expect(changed.sourceToken).not.toBe(original.sourceToken);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": false } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "review-a" } as never, { $push: { "estimateSnapshot.lineItems": { id: "second-room", mainLineId: "main-a", included: true, roomId: "bedroom", roomName: "Bedroom" } } } as never);
    const source = (await repository.findMaterialSelectionSource("project-a"))!;
    expect(source.lines).toEqual([]); expect(source.candidates).toHaveLength(2);
    expect(new Set(source.candidates!.map(row => row.id)).size).toBe(2);
    expect(source.candidates!.map(row => row.roomName)).toEqual(["Kitchen", "Bedroom"]);
  });

  it("races manual adds with CAS, preserves a single aggregate and replays the winning command", async () => {
    const f = await serviceSetup(true); const candidate = (await f.service.availableMainLines(f.designer, "project-a")).items[0]!;
    const commands = ["first", "second"].map(key => ({ selectionId: candidate.selectionId, expectedVersion: 0 as const, sourceToken: candidate.sourceToken, idempotencyKey: `replica-add-${key}` }));
    const outcomes = await Promise.allSettled(commands.map(command => f.service.addMainLine(f.designer, "project-a", command)));
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const index = outcomes.findIndex(result => result.status === "fulfilled");
    expect(await f.service.addMainLine(f.designer, "project-a", commands[index]!)).toMatchObject({ origin: "manual", version: 1 });
    expect(await ProjectMaterialSelectionModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ entityType: "material_selection" })).toBe(1);
    expect((await f.service.availableMainLines(f.designer, "project-a")).items).toEqual([]);
    await ProjectModel.collection.updateOne({ _id: "project-a" } as never, { $set: { assignedDesignerIds: [] } });
    await expect(f.service.addMainLine(f.designer, "project-a", commands[index]!)).rejects.toMatchObject({ status: 404 });
  });

  it("rolls back manual membership, audit and source fences when the command cannot commit", async () => {
    const f = await serviceSetup(true);
    const candidate = (await f.service.availableMainLines(f.designer, "project-a")).items[0]!;
    const before = await ProjectModel.findById("project-a").lean();
    const failing = createMaterialSelectionsService({ repository, audit: { append: async () => { throw new Error("audit storage unavailable"); } } as never, storage: {} as never });
    await expect(failing.addMainLine(f.designer, "project-a", { selectionId: candidate.selectionId, expectedVersion: 0, sourceToken: candidate.sourceToken, idempotencyKey: "rollback-manual-line" })).rejects.toThrow("audit storage unavailable");
    expect(await ProjectMaterialSelectionModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments({ entityType: "material_selection" })).toBe(0);
    expect((await ProjectModel.findById("project-a").lean())?.estimationFenceEpoch).toBe(before?.estimationFenceEpoch);
    expect((await f.service.availableMainLines(f.designer, "project-a")).items).toHaveLength(1);
  });

  it("preserves legacy draft evidence and prevents publishing a single approval across configured types", async () => {
    const f = await serviceSetup();
    await giveSecondItemDistinctType();
    let view = (await f.service.list(f.designer, "project-a")).items[0]!;
    view = await f.service.configureMaterials(f.designer, "project-a", view.id, { ...f.command(view), sourceToken: view.preparationSourceToken!, options: [{ id: "option-1", materialItemId: "one" }, { id: "option-2", materialItemId: "two" }] });
    for (const option of ["option-1", "option-2"]) {
      const data = Buffer.from(option);
      view = await f.service.uploadImage(f.designer, "project-a", view.id, view.currentRoundId!, option, f.command(view), { data, extension: ".png", mimeType: "image/png", originalFilename: `${option}.png`, sizeBytes: data.length });
    }
    await expect(f.service.act(f.designer, "project-a", view.id, view.currentRoundId!, { ...f.command(view), action: "publish" })).rejects.toMatchObject({ status: expect.any(Number) });
    const saved = (await repository.listMaterialSelections("project-a"))[0]!;
    expect(saved.rounds[0]!.status).toBe("draft");
    expect(saved.history.some(event => event.action === "publish")).toBe(false);
    expect(f.objects.size).toBe(2);
  });

  it("rejects legacy draft writes before configuration rather than creating a bypass", async () => {
    const f = await serviceSetup(); const line = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    const before = (await f.service.list(f.designer, "project-a")).items[0]!;
    for (const sourceToken of [line.sourceToken, before.sourceToken!]) {
      await expect(f.service.saveDraft(f.designer, "project-a", before.id, { ...f.command(before), sourceToken, options: [{ id: "option-1", materialItemId: "one", note: "old note" }, { id: "option-2", materialItemId: "two", note: "" }] })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    }
    expect(await repository.listMaterialSelections("project-a")).toEqual([]);
  });
});


describe("Configured material source and transactional lifecycle", () => {
  it.each([[true, true], [true, false], [false, true], [false, false]])("uses both automatic flags: selection %s, physical %s", async (selectionNeeded, physicalSampleApproval) => {
    await fixture();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": selectionNeeded } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "design" } as never, { $set: { payload: normalizeDesignRules({ answers: { physicalSampleApproval } }) } });
    const source = (await repository.findMaterialSelectionSource("project-a"))!;
    expect(source.lines).toHaveLength(selectionNeeded && physicalSampleApproval ? 1 : 0);
    expect(source.candidates).toHaveLength(selectionNeeded && physicalSampleApproval ? 0 : 1);
  });

  it("returns every saved row without price or ordering prerequisites and makes bad identities/references explicit", async () => {
    await fixture();
    const rows = [
      { id: "one", description: "Same label", brandId: "brand-a", materialTypeId: "type-a", pricePaise: null },
      { id: "two", description: "Same label", brandId: "brand-a", materialTypeId: "type-a", packSize: "Box XL", minimumOrderQuantity: 2 },
      { id: "three", description: "Missing type", brandId: "brand-a", materialTypeId: "missing" },
      { id: "duplicate", description: "Repeated ID", brandId: "brand-a", materialTypeId: "type-a" },
      { id: "duplicate", description: "Repeated ID", brandId: "brand-a", materialTypeId: "type-a" }
    ];
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { materialItems: rows } });
    const line = (await repository.findMaterialSelectionSource("project-a"))!.lines[0]!;
    expect(line.configuredMaterials).toHaveLength(5);
    expect(line.configuredMaterials!.slice(0, 2)).toMatchObject([{ id: "one", selectable: true, packSize: null, minimumOrderQuantity: null }, { id: "two", selectable: true, packSize: "Box XL", minimumOrderQuantity: 2 }]);
    expect(line.configuredMaterials!.slice(2).every(row => !row.selectable && row.issues.length > 0)).toBe(true);
    expect(JSON.stringify(line.configuredMaterials)).not.toMatch(/price|leadTime|stock/);
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "old-revision", mainLineId: "main-a", status: "active", materialItems: [{ ...rows[0], id: "stale-row" }] } as never);
    expect((await repository.findMaterialSelectionSource("project-a"))!.lines[0]!.configuredMaterials!.map(row => row.id)).not.toContain("stale-row");
  });

  it("commits one concurrent configured draft, replays it exactly and rolls back audit failures with source fences", async () => {
    const f = await serviceSetup(); const view = (await f.service.list(f.designer, "project-a")).items[0]!;
    const options = [{ id: "option-1", materialItemId: "one" }, { id: "option-2", materialItemId: "two" }];
    const commands = ["first", "second"].map(key => ({ ...f.command(view), sourceToken: view.preparationSourceToken!, idempotencyKey: `configure-race-${key}`, options }));
    const results = await Promise.allSettled(commands.map(command => f.service.configureMaterials(f.designer, "project-a", view.id, command)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const winner = results.findIndex(result => result.status === "fulfilled");
    const saved = await f.service.configureMaterials(f.designer, "project-a", view.id, commands[winner]!);
    expect(saved.version).toBe(1); expect(await ProjectMaterialSelectionModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ entityType: "material_selection" })).toBe(1);
    const beforeProject = await ProjectModel.findById("project-a").lean();
    const beforeState = await repository.listMaterialSelections("project-a");
    const failing = createMaterialSelectionsService({ repository, audit: { append: async () => { throw new Error("configured audit unavailable"); } } as never, storage: f.storage });
    await expect(failing.configureMaterials(f.designer, "project-a", view.id, { ...f.command(saved), sourceToken: saved.preparationSourceToken!, options: [...options].reverse().map((option, index) => ({ ...option, id: `option-${index + 1}` })) })).rejects.toThrow("configured audit unavailable");
    expect(await repository.listMaterialSelections("project-a")).toEqual(beforeState);
    expect((await ProjectModel.findById("project-a").lean())?.estimationFenceEpoch).toBe(beforeProject?.estimationFenceEpoch);
    expect(await AuditEventModel.countDocuments({ entityType: "material_selection" })).toBe(1);
  });

  it("keeps pair tokens stable for row reorder, unrelated rows and prices but detects selected reference changes even with identical labels", async () => {
    const f = await serviceSetup(); let view = (await f.service.list(f.designer, "project-a")).items[0]!;
    const options = [{ id: "option-1", materialItemId: "one" }, { id: "option-2", materialItemId: "two" }];
    view = await f.service.configureMaterials(f.designer, "project-a", view.id, { ...f.command(view), sourceToken: view.preparationSourceToken!, options });
    const data = Buffer.from("configured sample");
    view = await f.service.uploadImage(f.designer, "project-a", view.id, view.currentRoundId!, "option-1", f.command(view), { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length });
    const originalToken = view.sourceToken, originalImage = view.rounds[0]!.options[0]!.image;
    const revision = await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean();
    const rows = structuredClone(revision!.materialItems!) as unknown as Array<Record<string, unknown>>;
    rows[0]!.pricePaise = 999999;
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { materialItems: [...rows].reverse().concat([{ ...rows[0], id: "third", description: "Unrelated choice" }]) } });
    const reordered = await f.service.get(f.designer, "project-a", view.id);
    expect(reordered.sourceToken).toBe(originalToken); expect(reordered.availableActions).toContain("upload_image");
    expect(reordered.configuredMaterials).toHaveLength(3);
    await AiEstimatorKnowledgeMaterialOptionModel.collection.insertOne({ _id: "brand-same-label", kind: "brand", name: "Brand A" } as never);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a", "materialItems.id": "one" } as never, { $set: { "materialItems.$.brandId": "brand-same-label" } });
    const changed = await f.service.get(f.designer, "project-a", view.id);
    expect(changed.sourceToken).not.toBe(originalToken); expect(changed.availableActions).not.toContain("upload_image");
    expect(changed.rounds[0]!.options[0]!.image).toEqual(originalImage);
    await expect(f.service.configureMaterials(f.designer, "project-a", view.id, { ...f.command(view), sourceToken: view.preparationSourceToken!, options })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const refreshed = await f.service.configureMaterials(f.designer, "project-a", view.id, { ...f.command(changed), sourceToken: changed.preparationSourceToken!, options });
    expect(refreshed.rounds[0]!.options[0]!.image).toBeNull(); expect(f.objects.size).toBe(0);
    expect(refreshed.materialRows!.find(row => row.materialItemId === "one")!.brandId).toBe("brand-same-label");
    expect(JSON.stringify(refreshed)).not.toMatch(/configuredBindingToken|pricePaise/);
    expect(JSON.stringify(refreshed.rounds)).not.toContain("brand-same-label");
  });

  it("rejects automatic legacy image-only draft uploads/publication without changing historical evidence", async () => {
    const f = await serviceSetup(true);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { materialItems: [] } });
    const candidate = (await f.service.availableMainLines(f.designer, "project-a")).items[0]!;
    let view = await f.service.addMainLine(f.designer, "project-a", { selectionId: candidate.selectionId, expectedVersion: 0, sourceToken: candidate.sourceToken, idempotencyKey: "legacy-manual-draft" });
    const data = Buffer.from("legacy image"); const upload = { data, extension: ".png" as const, mimeType: "image/png" as const, originalFilename: "legacy.png", sizeBytes: data.length };
    view = await f.service.uploadImage(f.designer, "project-a", view.id, view.currentRoundId!, "option-1", f.command(view), upload);
    await ProjectMaterialSelectionModel.collection.updateOne({ _id: view.id } as never, { $set: { "state.origin": "automatic" } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview" } as never, { $set: { "payload.selectionNeeded": true } });
    const before = await repository.listMaterialSelections("project-a");
    const current = await f.service.get(f.designer, "project-a", view.id);
    expect(current.preparationMode).toBe("material_rows"); expect(current.availableActions).not.toContain("upload_image");
    await expect(f.service.uploadImage(f.designer, "project-a", view.id, view.currentRoundId!, "option-2", f.command(current), upload)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    await expect(f.service.act(f.designer, "project-a", view.id, view.currentRoundId!, { ...f.command(current), action: "publish" })).rejects.toMatchObject({ status: 403 });
    expect(await repository.listMaterialSelections("project-a")).toEqual(before); expect(f.objects.size).toBe(1);
  });
});

async function giveSecondItemDistinctType() {
  await AiEstimatorKnowledgeMaterialOptionModel.collection.insertOne({ _id: "type-b", kind: "material_type", name: "Veneer" } as never);
  await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { "materialItems.1.materialTypeId": "type-b" } });
}
function rowCommand(view: MaterialSelectionDetail, materialItemId: string, idempotencyKey: string) {
  const row = view.materialRows!.find(row => row.generation === view.materialRowsGeneration && row.materialItemId === materialItemId)!;
  return { generation: row.generation, expectedVersion: row.version, sourceToken: row.sourceToken!, idempotencyKey };
}
describe("Per-material pair Mongo transactions", () => {
  it("serializes brand choices within a material type and accepts only the chosen brand for Client approval", async () => {
    const f = await serviceSetup();
    await AiEstimatorKnowledgeMaterialOptionModel.collection.insertOne({ _id: "brand-b", kind: "brand", name: "Brand B" } as never);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" } as never, { $set: { "materialItems.1.brandId": "brand-b" } });
    let view = (await f.service.list(f.designer, "project-a")).items[0]!;
    const choices = ["one", "two"];
    const commands = choices.map(id => ({ ...rowCommand(view, id, `select-brand-${id}`), selectBrand: true }));
    const outcomes = await Promise.allSettled(choices.map((id, index) => f.service.prepareRow(f.designer, "project-a", view.id, id, commands[index]!)));
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const selected = choices[outcomes.findIndex(result => result.status === "fulfilled")]!;
    const other = choices.find(id => id !== selected)!;
    view = await f.service.get(f.designer, "project-a", view.id);
    expect(view.materialRows!.filter(row => row.selectedForType).map(row => row.materialItemId)).toEqual([selected]);
    const round = view.materialRows!.find(row => row.materialItemId === selected)!.currentRoundId!;
    const data = Buffer.from("brand-specific photo");
    for (const option of ["option-1", "option-2"] as const) {
      view = await f.service.uploadRowImage(f.designer, "project-a", view.id, selected, round, option, rowCommand(view, selected, `brand-photo-${option}`),
        { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length });
    }
    view = await f.service.actRow(f.designer, "project-a", view.id, selected, round, { ...rowCommand(view, selected, "brand-publish"), action: "publish" });
    await expect(f.service.prepareRow(f.designer, "project-a", view.id, other, { ...rowCommand(view, other, "switch-published-brand"), selectBrand: true })).rejects.toMatchObject({ status: expect.any(Number) });
    const visible = await f.service.get(f.client, "project-a", view.id);
    expect(visible.materialRows!.map(row => row.materialItemId)).toEqual([selected]);
    view = await f.service.actRow(f.client, "project-a", view.id, selected, round, { ...rowCommand(visible, selected, "approve-chosen-brand"), action: "approve", optionId: "option-2" });
    expect(view.status).toBe("approved");
  });

  it("merges concurrent sibling writes, replays uploads once, serializes competing decisions and preserves approved snapshots", async () => {
    const f = await serviceSetup(); let view = (await f.service.list(f.designer, "project-a")).items[0]!;
    await giveSecondItemDistinctType();
    const initial = await f.service.get(f.designer, "project-a", view.id);
    const prepared = await Promise.all(["one", "two"].map(id => f.service.prepareRow(f.designer, "project-a", view.id, id, rowCommand(initial, id, `prepare-row-${id}`))));
    expect(prepared).toHaveLength(2);
    view = await f.service.get(f.designer, "project-a", view.id);
    expect(view.materialRows!.map(row => row.version)).toEqual([1, 1]);
    expect((await repository.listMaterialSelections("project-a"))[0]!.version).toBe(2);
    const data = Buffer.from("row evidence"), upload = { data, extension: ".png" as const, mimeType: "image/png" as const, originalFilename: "sample.png", sizeBytes: data.length };
    // Each upload starts with the same aggregate version but a distinct row version.
    const concurrent = view;
    await Promise.all(["one", "two"].map(id => f.service.uploadRowImage(f.designer, "project-a", view.id, id, concurrent.materialRows!.find(row => row.materialItemId === id)!.currentRoundId!, "option-1", rowCommand(concurrent, id, `upload-first-${id}`), upload)));
    view = await f.service.get(f.designer, "project-a", view.id);
    expect(view.materialRows!.every(row => row.rounds[0]!.options[0]!.image)).toBe(true); expect(f.objects.size).toBe(2);
    const row = view.materialRows!.find(row => row.materialItemId === "one")!;
    const command = rowCommand(view, "one", "upload-second-one");
    view = await f.service.uploadRowImage(f.designer, "project-a", view.id, "one", row.currentRoundId!, "option-2", command, upload);
    expect(await f.service.uploadRowImage(f.designer, "project-a", view.id, "one", row.currentRoundId!, "option-2", command, upload)).toEqual(view);
    expect(f.objects.size).toBe(3);
    view = await f.service.actRow(f.designer, "project-a", view.id, "one", row.currentRoundId!, { ...rowCommand(view, "one", "publish-one-pair"), action: "publish" });
    const outcomes = await Promise.allSettled((["option-1", "option-2"] as const).map(optionId => f.service.actRow(f.client, "project-a", view.id, "one", row.currentRoundId!, { ...rowCommand(view, "one", `approve-one-${optionId}`), action: "approve", optionId })));
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    view = await f.service.get(f.designer, "project-a", view.id); expect(view.status).not.toBe("approved");
    const approved = view.materialRows!.find(row => row.materialItemId === "one")!;
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a", "materialItems.id": "one" } as never, { $set: { "materialItems.$.description": "Changed after approval" } });
    const refreshed = await f.service.get(f.designer, "project-a", view.id);
    expect(refreshed.materialRows!.find(row => row.materialItemId === "one")!.material).toEqual(approved.material);
    expect(refreshed.materialRows!.find(row => row.materialItemId === "one")!.rounds).toEqual(approved.rounds);
    const state = (await repository.listMaterialSelections("project-a"))[0]!;
    expect(state.history.filter(event => event.action === "row_approve")).toHaveLength(1);
    expect(await AuditEventModel.countDocuments({ entityType: "material_selection" })).toBe(state.history.length);
  });
  it("rolls back a row upload and source fences on audit failure and cleans the uncommitted object", async () => {
    const f = await serviceSetup(); let view = (await f.service.list(f.designer, "project-a")).items[0]!;
    view = await f.service.prepareRow(f.designer, "project-a", view.id, "one", { ...rowCommand(view, "one", "prepare-rollback-row"), selectBrand: true });
    const before = await repository.listMaterialSelections("project-a"), project = await ProjectModel.findById("project-a").lean();
    const failing = createMaterialSelectionsService({ repository, audit: { append: async () => { throw new Error("row audit unavailable"); } } as never, storage: f.storage });
    const data = Buffer.from("rollback evidence");
    await expect(failing.uploadRowImage(f.designer, "project-a", view.id, "one", view.materialRows![0]!.currentRoundId!, "option-1", rowCommand(view, "one", "row-upload-rollback"), { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length })).rejects.toThrow("row audit unavailable");
    expect(await repository.listMaterialSelections("project-a")).toEqual(before);
    expect((await ProjectModel.findById("project-a").lean())?.estimationFenceEpoch).toBe(project?.estimationFenceEpoch);
    expect(f.objects.size).toBe(0);
  });
});
