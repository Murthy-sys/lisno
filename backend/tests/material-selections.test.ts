import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createMaterialSelectionsService } from "../src/services/material-selections.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createDesignRequirementsService, assertDesignRequirementsSubmissionAllowed } from "../src/services/design-requirements.service.js";
import { emptyDesignWorkflowState } from "../src/domain/design-workflow-state.js";
import type { PublicUser } from "../src/services/auth.service.js";
import type { FileStorage } from "../src/storage/storage.js";
import type { MaterialSelectionDetail } from "../src/contracts/material-selections.js";
import type { MaterialSelectionSourceLine } from "../src/domain/material-selections.js";
import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { RepositoryConflictError } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import {
  materialSelectionActionSchema, materialSelectionDraftSchema, materialSelectionDigest,
  materialSelectionId, materialSelectionSaveIsValid, type MaterialSelectionState,
  type StoredMaterialSelectionRound
} from "../src/domain/material-selections.js";

const token = materialSelectionDigest({ mainLineId: "main-a", selected: true });
const command = { expectedVersion: 0, sourceToken: token, idempotencyKey: "material-selection-command-one" };
function round(status: StoredMaterialSelectionRound["status"] = "published"): StoredMaterialSelectionRound {
  return { id: "round-one", number: 1, status, createdAt: "2026-11-29T10:00:00.000Z", submittedAt: status === "draft" ? null : "2026-11-29T10:05:00.000Z",
    approvedAt: null, decidedAt: null, selectedOptionId: null, decisionNote: null, sourceToken: token, sourceRevisionId: "revision-a",
    options: [
      { id: "option-1", materialItemId: "material-a", material: { id: "material-a", description: "Walnut laminate", brandName: "Brand A", materialTypeName: "Laminate", packSize: "20 sheets" }, note: "Warm finish",
        image: { id: "image-a", filename: "walnut.png", mimeType: "image/png", byteSize: 20, storageReference: "private-a", sha256: "a".repeat(64) } },
      { id: "option-2", materialItemId: "material-b", material: { id: "material-b", description: "Oak laminate", brandName: "Brand B", materialTypeName: "Laminate", packSize: "Box 12 XL" }, note: "Light finish",
        image: { id: "image-b", filename: "oak.png", mimeType: "image/png", byteSize: 24, storageReference: "private-b", sha256: "b".repeat(64) } }
    ] };
}
function state(): MaterialSelectionState {
  return { id: "selection-a", projectId: "project-a", estimateId: "estimate-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Joinery", roomId: "room-a", roomName: "Kitchen", version: 1,
    rounds: [round()], history: [{ id: "event-published", action: "publish", actorId: "designer-a", occurredAt: "2026-11-29T10:05:00.000Z", roundId: "round-one", note: "", idempotencyKey: "publish-once", requestDigest: "c".repeat(64) }] };
}
function nextState(current: MaterialSelectionState) {
  const next = structuredClone(current);
  next.history.push({ id: "event-approved", action: "approve", actorId: "client-a", occurredAt: "2026-11-29T11:00:00.000Z", roundId: "round-one", note: "", optionId: "option-2", idempotencyKey: "approve-once", requestDigest: "d".repeat(64) });
  return next;
}

describe("Material selection command and immutable history contracts", () => {
  it("requires exactly two distinct option slots while permitting incomplete draft choices", () => {
    const options = [{ id: "option-1", materialItemId: null, note: "" }, { id: "option-2", materialItemId: null, note: "" }];
    expect(materialSelectionDraftSchema.safeParse({ ...command, options }).success).toBe(true);
    expect(materialSelectionDraftSchema.safeParse({ ...command, options: [options[0]] }).success).toBe(false);
    expect(materialSelectionDraftSchema.safeParse({ ...command, options: [options[0], options[0]] }).success).toBe(false);
    expect(materialSelectionDraftSchema.safeParse({ ...command, options: [...options, options[0]] }).success).toBe(false);
    expect(materialSelectionDraftSchema.safeParse({ ...command, options: [{ ...options[0], pricePaise: 100 }, options[1]] }).success).toBe(false);
  });

  it("accepts one approval choice only and requires reasons for revisions or changes", () => {
    expect(materialSelectionActionSchema.safeParse({ ...command, action: "approve", optionId: "option-2" }).success).toBe(true);
    for (const input of [
      { action: "approve" }, { action: "approve", optionId: "option-3" },
      { action: "approve", optionId: ["option-1", "option-2"] },
      { action: "publish", optionId: "option-1" }, { action: "withdraw", note: " " },
      { action: "revise" }, { action: "request_changes" }
    ]) expect(materialSelectionActionSchema.safeParse({ ...command, ...input }).success).toBe(false);
    expect(materialSelectionActionSchema.safeParse({ ...command, action: "request_changes", note: "Please offer a darker finish." }).success).toBe(true);
  });

  it("scopes selection identity to project, estimate, Main Line and estimate-line identity", () => {
    const original = materialSelectionId("project-a", "estimate-a", "room-line-a", "main-a");
    expect(materialSelectionId("project-a", "estimate-a", "room-line-a", "main-a")).toBe(original);
    expect(new Set([
      original, materialSelectionId("project-b", "estimate-a", "room-line-a", "main-a"),
      materialSelectionId("project-a", "estimate-b", "room-line-a", "main-a"),
      materialSelectionId("project-a", "estimate-a", "room-line-b", "main-a"),
      materialSelectionId("project-a", "estimate-a", "room-line-a", "main-b")
    ]).size).toBe(5);
  });

  it("allows a published round decision but rejects rewritten submitted options, images or source", () => {
    const current = state();
    const next = nextState(current);
    Object.assign(next.rounds[0]!, { status: "approved", selectedOptionId: "option-2", decidedAt: "2026-11-29T11:00:00.000Z", approvedAt: "2026-11-29T11:00:00.000Z" });
    expect(materialSelectionSaveIsValid(current, next, 1)).toBe(true);
    for (const mutate of [
      (value: MaterialSelectionState) => { value.rounds[0]!.options[0]!.material!.description = "Another material"; },
      (value: MaterialSelectionState) => { value.rounds[0]!.options[1]!.image!.storageReference = "other-project-image"; },
      (value: MaterialSelectionState) => { value.rounds[0]!.sourceToken = "f".repeat(64); },
      (value: MaterialSelectionState) => { value.rounds[0]!.submittedAt = "2026-11-30T10:05:00.000Z"; }
    ]) {
      const invalid = structuredClone(next); mutate(invalid);
      expect(materialSelectionSaveIsValid(current, invalid, 1)).toBe(false);
    }
  });

  it("preserves acted rounds and append-only events across a reasoned replacement", () => {
    const current = state();
    Object.assign(current.rounds[0]!, { status: "approved", selectedOptionId: "option-1", decidedAt: "2026-11-29T11:00:00.000Z", approvedAt: "2026-11-29T11:00:00.000Z" });
    const next = nextState(current);
    next.rounds.push({ ...round("draft"), id: "round-two", number: 2, createdAt: "2026-11-29T12:00:00.000Z" });
    expect(materialSelectionSaveIsValid(current, next, 1)).toBe(true);
    const changedDecision = structuredClone(next); changedDecision.rounds[0]!.selectedOptionId = "option-2";
    expect(materialSelectionSaveIsValid(current, changedDecision, 1)).toBe(false);
    const rewrittenAudit = structuredClone(next); rewrittenAudit.history[0]!.actorId = "another-actor";
    expect(materialSelectionSaveIsValid(current, rewrittenAudit, 1)).toBe(false);
    expect(materialSelectionSaveIsValid(current, next, 0)).toBe(false);
    const wrongProject = structuredClone(next); wrongProject.projectId = "project-b";
    expect(materialSelectionSaveIsValid(current, wrongProject, 1)).toBe(false);
  });
});


describe("Material selection memory persistence", () => {
  it("returns independent snapshots and enforces CAS without changing another project's state", async () => {
    const seed = structuredClone(demoSeedData);
    const first = state();
    const second = { ...state(), id: "selection-b", projectId: "project-b", estimateId: "estimate-b", lineItemId: "line-b", roomName: "Bedroom" };
    second.rounds[0]!.options[0]!.material!.description = "Bedroom marble";
    seed.materialSelectionStates = [first, second];
    const repository = createMemoryRepository(seed);
    const read = await repository.listMaterialSelections("project-a");
    read[0]!.rounds[0]!.options[0]!.note = "Not a persistence write";
    expect((await repository.listMaterialSelections("project-a"))[0]!.rounds[0]!.options[0]!.note).toBe("Warm finish");
    const next = nextState(first);
    Object.assign(next.rounds[0]!, { status: "approved", selectedOptionId: "option-2", decidedAt: "2026-11-29T11:00:00.000Z", approvedAt: "2026-11-29T11:00:00.000Z" });
    expect((await repository.saveMaterialSelection(next, 1)).version).toBe(2);
    await expect(repository.saveMaterialSelection(next, 1)).rejects.toBeInstanceOf(RepositoryConflictError);
    expect(await repository.listMaterialSelections("project-b")).toEqual([second]);
    expect((await repository.listMaterialSelections("project-a"))[0]!.history).toHaveLength(2);
  });

  it("rolls back a selection decision when the surrounding transaction fails", async () => {
    const seed = structuredClone(demoSeedData);
    const current = state(); seed.materialSelectionStates = [current];
    const repository = createMemoryRepository(seed);
    await expect(repository.runInTransaction(async tx => {
      const next = nextState(current);
      Object.assign(next.rounds[0]!, { status: "approved", selectedOptionId: "option-1", decidedAt: "2026-11-29T11:00:00.000Z", approvedAt: "2026-11-29T11:00:00.000Z" });
      await tx.saveMaterialSelection(next, 1);
      throw new Error("Audit persistence failed");
    })).rejects.toThrow("Audit persistence failed");
    expect(await repository.listMaterialSelections("project-a")).toEqual([current]);
  });
});

function serviceFixture(options: { kickoff?: boolean; completed?: boolean; imageOnly?: boolean; manual?: boolean; physical?: boolean; legacy?: "draft" | "published" } = {}) {
  const seed = structuredClone(demoSeedData);
  const actor = (role: string): PublicUser => { const user = seed.users.find(row => row.role === role)!; return { id: user.id, role: user.role, name: user.name, email: user.email }; };
  const designer = actor("designer"), client = actor("client"), admin = actor("super_admin");
  const otherUser = { ...seed.users.find(row => row.id === client.id)!, id: "other-project-client", email: "other-client@example.test" };
  seed.users.push(otherUser);
  const otherClient: PublicUser = { id: otherUser.id, role: otherUser.role, name: otherUser.name, email: otherUser.email };
  const project = seed.projects[0]!, otherProject = seed.projects[1]!;
  project.estimationWorkflowVersion = undefined;
  project.assignedDesignerIds = [designer.id]; project.clientId = client.id;
  project.designWorkflowStages = undefined;
  if (options.completed) project.status = "completed";
  otherProject.clientId = otherClient.id;
  otherProject.estimationWorkflowVersion = undefined;
  otherProject.assignedDesignerIds = [designer.id];
  const source: MaterialSelectionSourceLine = {
    id: materialSelectionId(project.id, "estimate-a", "line-a", "main-a"), estimateId: "estimate-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Kitchen joinery",
    roomId: "room-a", roomName: "Kitchen", sourceToken: token, sourceRevisionId: "revision-a", issues: [],
    materials: round().options.map(option => option.material!)
  };
  if (options.imageOnly) { source.imageSourceToken = materialSelectionDigest("image scope"); source.catalogueIssues = ["No saved materials"]; source.materials = []; }
  if (options.physical !== undefined) source.requiresPhysicalApproval = options.physical;
  const otherSource: MaterialSelectionSourceLine = {
    ...structuredClone(source), id: materialSelectionId(otherProject.id, "estimate-b", "line-b", "main-b"), estimateId: "estimate-b", lineItemId: "line-b", mainLineId: "main-b",
    lineName: "Bathroom flooring", roomId: "room-b", roomName: "Bathroom", sourceToken: materialSelectionDigest("unequal-project-b"),
    materials: [{ id: "marble-c", description: "Marble slab", brandName: "Brand C", materialTypeName: "Marble", packSize: "1 slab" }]
  };
  seed.materialSelectionSources = [{ projectId: project.id, lines: options.manual ? [] : [source], candidates: options.manual ? [source] : [], issues: [] }, { projectId: otherProject.id, lines: [otherSource], issues: [] }];
  const workflow = emptyDesignWorkflowState(project.id);
  if (options.kickoff !== false) { workflow.initialPaymentAt = "2026-11-28T08:00:00.000Z"; workflow.stages.internal_kickoff = { completedAt: "2026-11-28T09:00:00.000Z" }; }
  seed.designWorkflowStates = [workflow];
  const objects = new Map<string, Buffer>(); let storageSerial = 0;
  const save: FileStorage["save"] = async input => { const reference = `private-material-${++storageSerial}`; objects.set(reference, Buffer.from(input.data)); return { reference }; };
  const storage: FileStorage = {
    save, saveGenerated: save,
    read: async reference => { const data = objects.get(reference); if (!data) throw new Error("Missing object"); return Buffer.from(data); },
    delete: async reference => { objects.delete(reference); },
    open: async reference => Readable.from([objects.get(reference)!])
  };
  if (options.legacy) {
    const legacy = round(options.legacy);
    for (const option of legacy.options) {
      const data = Buffer.from(`legacy evidence ${option.id}`);
      objects.set(option.image!.storageReference, data);
      option.image!.byteSize = data.length;
      option.image!.sha256 = createHash("sha256").update(data).digest("hex");
    }
    seed.materialSelectionStates = [{ ...state(), ...source, projectId: project.id, rounds: [legacy] }];
  }
  const repository = createMemoryRepository(seed);
  const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage, clock: () => new Date("2026-11-29T12:00:00.000Z") });
  let serial = 0;
  const nextCommand = (view: MaterialSelectionDetail) => ({ expectedVersion: view.version, sourceToken: view.sourceToken!, idempotencyKey: `selection-test-${++serial}` });
  const choices = [{ id: "option-1" as const, materialItemId: "material-a", note: "Warm finish" }, { id: "option-2" as const, materialItemId: "material-b", note: "Light finish" }];
  async function configured(view?: MaterialSelectionDetail) {
    const current = view ?? await service.get(designer, project.id, source.id);
    return service.configureMaterials(designer, project.id, source.id, { ...nextCommand(current), sourceToken: current.preparationSourceToken!, options: choices.map(({ id, materialItemId }) => ({ id, materialItemId })) });
  }
  async function addManual() {
    const candidate = (await service.availableMainLines(designer, project.id)).items[0]!;
    return service.addMainLine(designer, project.id, { selectionId: candidate.selectionId, expectedVersion: 0, sourceToken: candidate.sourceToken, idempotencyKey: `add-manual-${++serial}` });
  }
  async function draft() { return configured(); }
  async function upload(view: MaterialSelectionDetail, optionId: string) {
    const data = Buffer.from(`image bytes for ${optionId}`);
    return service.uploadImage(designer, project.id, source.id, view.currentRoundId!, optionId, nextCommand(view), { data, extension: ".png", originalFilename: `${optionId}.png`, mimeType: "image/png", sizeBytes: data.length });
  }
  async function publish() {
    let view = await draft(); view = await upload(view, "option-1"); view = await upload(view, "option-2");
    return service.act(designer, project.id, source.id, view.currentRoundId!, { ...nextCommand(view), action: "publish" });
  }
  return { seed, project, otherProject, designer, client, otherClient, admin, source, otherSource, repository, service, storage, objects, nextCommand, choices, draft, configured, addManual, upload, publish };
}

describe("Material selection service workflow", () => {
  it("reveals eligible project lines only at kickoff and keeps completed projects read-only", async () => {
    const early = serviceFixture({ kickoff: false });
    expect(await early.service.list(early.designer, early.project.id)).toMatchObject({ kickoffAvailable: false, readOnly: true, items: [] });
    await expect(early.draft()).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const completed = serviceFixture({ completed: true });
    expect(await completed.service.list(completed.designer, completed.project.id)).toMatchObject({ readOnly: true, canPrepare: false, items: [] });
    await expect(completed.draft()).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const ready = serviceFixture();
    expect(await ready.service.list(ready.designer, ready.project.id)).toMatchObject({ kickoffAvailable: true, canPrepare: true, pendingCount: 1, items: [{ lineName: "Kitchen joinery", status: "needs_options" }] });
    expect(await ready.repository.listMaterialSelections(ready.project.id)).toEqual([]);
  });

  it("keeps drafts and draft images private from the Client without leaking storage metadata", async () => {
    const f = serviceFixture(); let draft = await f.draft(); draft = await f.upload(draft, "option-1");
    expect((await f.service.list(f.client, f.project.id)).items).toEqual([]);
    await expect(f.service.get(f.client, f.project.id, f.source.id)).rejects.toMatchObject({ status: 404 });
    await expect(f.service.image(f.client, f.project.id, f.source.id, draft.rounds[0]!.options[0]!.image!.id)).rejects.toMatchObject({ status: 404 });
    expect(JSON.stringify(draft)).not.toMatch(/storageReference|sha256|private-material|pricePaise/);
    expect(draft.availableActions).not.toContain("publish");
  });

  it("requires distinct same-line materials and two available images before publication", async () => {
    const f = serviceFixture(); const view = await f.service.get(f.designer, f.project.id, f.source.id);
    await expect(f.service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(view), options: f.choices.map(option => ({ ...option, materialItemId: "material-a" })) })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    await expect(f.service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(view), options: [{ ...f.choices[0]!, materialItemId: "marble-c" }, f.choices[1]!] })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    let draft = await f.draft();
    await expect(f.service.act(f.designer, f.project.id, f.source.id, draft.currentRoundId!, { ...f.nextCommand(draft), action: "publish" })).rejects.toMatchObject({ status: 403 });
    draft = await f.upload(draft, "option-1"); draft = await f.upload(draft, "option-2"); f.objects.clear();
    await expect(f.service.act(f.designer, f.project.id, f.source.id, draft.currentRoundId!, { ...f.nextCommand(draft), action: "publish" })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IMAGE_UNAVAILABLE" });
    expect((await f.service.get(f.designer, f.project.id, f.source.id)).rounds[0]!.status).toBe("draft");
  });

  it("allows only the project Client to choose exactly one option, replays safely and isolates projects", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const client = await f.service.get(f.client, f.project.id, f.source.id);
    expect(client).toMatchObject({ status: "awaiting_client", availableMaterials: [], availableActions: ["approve", "request_changes"] });
    const approve = { ...f.nextCommand(client), action: "approve" as const, optionId: "option-2" as const };
    await expect(f.service.act(f.designer, f.project.id, f.source.id, client.currentRoundId!, approve)).rejects.toMatchObject({ status: 403 });
    await expect(f.service.act(f.admin, f.project.id, f.source.id, client.currentRoundId!, approve)).rejects.toMatchObject({ status: 403 });
    await expect(f.service.act(f.otherClient, f.project.id, f.source.id, client.currentRoundId!, approve)).rejects.toMatchObject({ status: 404 });
    await expect(f.service.get(f.client, f.otherProject.id, f.otherSource.id)).rejects.toMatchObject({ status: 404 });
    const approved = await f.service.act(f.client, f.project.id, f.source.id, client.currentRoundId!, approve);
    expect(approved).toMatchObject({ status: "approved", availableActions: [], rounds: [{ selectedOptionId: "option-2", status: "approved" }] });
    expect(approved.rounds[0]!.options).toEqual(published.rounds[0]!.options);
    expect(await f.service.act(f.client, f.project.id, f.source.id, client.currentRoundId!, approve)).toEqual(approved);
    await expect(f.service.act(f.client, f.project.id, f.source.id, client.currentRoundId!, { ...approve, optionId: "option-1" })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect((await f.repository.listMaterialSelections(f.project.id))[0]!.history.filter(event => event.action === "approve")).toHaveLength(1);
    expect(await f.repository.listMaterialSelections(f.otherProject.id)).toEqual([]);
    expect(JSON.stringify(approved)).not.toMatch(/storageReference|sha256|actorId|pricePaise/);
  });

  it("preserves approved history while a new draft revision reopens Designer work without revealing it to Client", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const approved = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" });
    const revision = await f.service.act(f.designer, f.project.id, f.source.id, approved.currentRoundId!, { ...f.nextCommand(approved), action: "revise", note: "Client requested another finish comparison" });
    expect(revision.availableActions).toContain("configure_materials"); expect(revision.rounds).toHaveLength(2);
    expect(revision.rounds[0]).toEqual(approved.rounds[0]);
    expect((await f.service.list(f.designer, f.project.id)).pendingCount).toBe(1);
    const client = await f.service.get(f.client, f.project.id, f.source.id);
    expect(client.rounds).toEqual(approved.rounds); expect(client.availableActions).toEqual([]);
    await expect(f.service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(revision), options: f.choices })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    let updated = await f.configured(revision); updated = await f.upload(updated, "option-1"); updated = await f.upload(updated, "option-2");
    expect(updated.rounds[0]).toEqual(approved.rounds[0]);
    const republished = await f.service.act(f.designer, f.project.id, f.source.id, updated.currentRoundId!, { ...f.nextCommand(updated), action: "publish" });
    expect((await f.service.get(f.client, f.project.id, f.source.id)).currentRoundId).toBe(republished.currentRoundId);
  });

  it("allows reasoned Client changes and preserves the submitted evidence in a replacement revision", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const changed = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "request_changes", note: "Please offer darker materials" });
    expect(changed).toMatchObject({ status: "changes_requested", rounds: [{ status: "changes_requested", decisionNote: "Please offer darker materials", selectedOptionId: null }] });
    const revision = await f.service.act(f.designer, f.project.id, f.source.id, changed.currentRoundId!, { ...f.nextCommand(changed), action: "revise", note: "Replacing the options" });
    expect(revision.rounds[0]).toEqual(changed.rounds[0]);
    await expect(f.service.saveDraft(f.client, f.project.id, f.source.id, { ...f.nextCommand(revision), options: f.choices })).rejects.toMatchObject({ status: 403 });
  });

  it("rejects tampered evidence at Client decision and leaves the round pending", async () => {
    const f = serviceFixture(); const published = await f.publish();
    f.objects.set([...f.objects.keys()][0]!, Buffer.from("replaced image"));
    await expect(f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IMAGE_CHANGED" });
    expect((await f.service.get(f.client, f.project.id, f.source.id)).status).toBe("awaiting_client");
  });

  it("cleans uploaded objects on stale mutation and on replay without recording duplicate events", async () => {
    const f = serviceFixture(); const draft = await f.draft();
    const data = Buffer.from("sample evidence");
    const upload = { data, extension: ".png" as const, originalFilename: "sample.png", mimeType: "image/png", sizeBytes: data.length };
    const uploadCommand = f.nextCommand(draft);
    const updated = await f.service.uploadImage(f.designer, f.project.id, f.source.id, draft.currentRoundId!, "option-1", uploadCommand, upload);
    expect(f.objects.size).toBe(1);
    expect(await f.service.uploadImage(f.designer, f.project.id, f.source.id, draft.currentRoundId!, "option-1", uploadCommand, upload)).toEqual(updated);
    expect(f.objects.size).toBe(1);
    await expect(f.service.uploadImage(f.designer, f.project.id, f.source.id, draft.currentRoundId!, "option-2", { ...uploadCommand, idempotencyKey: "stale-upload-key" }, upload)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect(f.objects.size).toBe(1);
    expect((await f.repository.listMaterialSelections(f.project.id))[0]!.history.filter(event => event.action === "upload_image")).toHaveLength(1);
  });
});


describe("Material selection conflict and requirement integration", () => {
  it("serializes competing Client choices so only one decision is persisted", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const results = await Promise.allSettled([
      f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" }),
      f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-2" })
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_SELECTION_CONFLICT" } });
    const saved = (await f.repository.listMaterialSelections(f.project.id))[0]!;
    expect(saved.history.filter(event => event.action === "approve")).toHaveLength(1);
    expect(saved.rounds[0]!.selectedOptionId).toBe("option-1");
  });

  it("rejects a stale source and retains immutable historical options after current Configuration changes", async () => {
    const f = serviceFixture(); const published = await f.publish();
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    const source = f.seed.materialSelectionSources![0]!.lines[0]!;
    source.sourceToken = materialSelectionDigest("changed current description");
    source.materials[0]!.description = "Updated walnut finish";
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const client = await service.get(f.client, f.project.id, f.source.id);
    expect(client).toMatchObject({ status: "configuration_issue", availableActions: [], availableMaterials: [] });
    expect(client.rounds[0]!.options).toEqual(published.rounds[0]!.options);
    await expect(service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const designer = await service.get(f.designer, f.project.id, f.source.id);
    expect(designer.availableActions).toEqual(["withdraw"]);
    const withdrawn = await service.act(f.designer, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(designer), action: "withdraw", note: "Current material information changed" });
    const revised = await service.act(f.designer, f.project.id, f.source.id, withdrawn.currentRoundId!, { ...f.nextCommand(withdrawn), action: "revise", note: "Refresh current material information" });
    expect(revised.rounds[0]!.options).toEqual(published.rounds[0]!.options);
    expect(revised.rounds[1]).toMatchObject({ optionMode: "configured", options: [{ material: null, note: "" }, { material: null, note: "" }] });
  });

  it("returns removed approved-scope items only as read-only history with no mutation fallback", async () => {
    const f = serviceFixture(); const published = await f.publish();
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionSources![0]!.lines = [];
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    expect(await service.get(f.designer, f.project.id, f.source.id)).toMatchObject({ sourceToken: null, availableActions: [], status: "configuration_issue" });
    await expect(service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect((await repository.listMaterialSelections(f.project.id))[0]!.rounds[0]!.status).toBe("published");
  });

  it("blocks generic Designer approval, preserves reasoned deferral, and derives completion from the Client decision", async () => {
    const f = serviceFixture();
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository), clock: () => new Date("2026-11-28T10:00:00.000Z") });
    let view = await requirements.get(f.designer, f.project.id);
    const entry = view.entries.find(entry => entry.materialSelectionId === f.source.id)!;
    expect(entry).toMatchObject({ status: "pending", availableActions: ["defer"] });
    const input = { expectedVersion: view.version, sourceToken: view.sourceToken, entryId: entry.id, checkedPointIds: [], note: "Client decision required", idempotencyKey: "generic-approve-denied", action: "approve" as const };
    await expect(requirements.act(f.designer, f.project.id, input)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENT_ACTION_FORBIDDEN" });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_BLOCKED" });
    view = await requirements.act(f.designer, f.project.id, { ...input, action: "defer", idempotencyKey: "generic-reasoned-defer", note: "Physical materials will be confirmed after kickoff" });
    expect(view.entries.find(entry => entry.materialSelectionId === f.source.id)).toMatchObject({ status: "deferred", availableActions: ["reopen"] });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).resolves.toMatchObject({ entries: [{ status: "deferred" }] });
    const published = await f.publish();
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_BLOCKED" });
    const approved = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-2" });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === f.source.id)).toMatchObject({ status: "approved", completedById: f.client.id, availableActions: [] });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).resolves.toMatchObject({ entries: [{ status: "approved" }] });
    await f.service.act(f.designer, f.project.id, f.source.id, approved.currentRoundId!, { ...f.nextCommand(approved), action: "revise", note: "Client requested revised materials" });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_BLOCKED" });
  });
});


describe("Material requirement revision-bound deferral", () => {
  it("preserves unchanged legacy no-round deferrals but invalidates changed sources and initialized rounds", async () => {
    const f = serviceFixture();
    const legacyRequirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    const legacyView = await legacyRequirements.get(f.designer, f.project.id);
    const entry = legacyView.entries.find(row => row.materialSelectionId === f.source.id)!;
    await legacyRequirements.act(f.designer, f.project.id, { expectedVersion: legacyView.version, sourceToken: legacyView.sourceToken, entryId: entry.id, checkedPointIds: [], action: "defer", note: "Approved plan to inspect during the project", idempotencyKey: "legacy-no-round-deferral" });
    f.seed.designRequirementsStates = [(await f.repository.findDesignRequirementsState(f.project.id))!];
    f.seed.materialSelectionSources![0]!.lines[0]!.imageSourceToken = materialSelectionDigest("new image-only token semantics");
    const repository = createMemoryRepository(f.seed);
    const requirements = createDesignRequirementsService({ repository, audit: createAuditService(repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(row => row.id === entry.id)).toMatchObject({ status: "deferred", note: "Approved plan to inspect during the project" });
    await expect(assertDesignRequirementsSubmissionAllowed(repository, f.project.id)).resolves.toBeDefined();
    // A genuinely changed source cannot recover the prior catalogue-bound decision.
    const changedSeed = structuredClone(f.seed);
    changedSeed.materialSelectionSources![0]!.lines[0]!.sourceToken = materialSelectionDigest("changed current room");
    changedSeed.materialSelectionSources![0]!.lines[0]!.imageSourceToken = materialSelectionDigest("changed current room image token");
    const changedRepository = createMemoryRepository(changedSeed);
    const changedRequirements = createDesignRequirementsService({ repository: changedRepository, audit: createAuditService(changedRepository) });
    expect((await changedRequirements.get(f.designer, f.project.id)).entries.find(row => row.id === entry.id)).toMatchObject({ status: "pending" });
    // Initialization starts a new round-bound requirement; never reuse a no-round decision.
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const initial = await service.get(f.designer, f.project.id, f.source.id);
    await service.configureMaterials(f.designer, f.project.id, f.source.id, { ...f.nextCommand(initial), sourceToken: initial.preparationSourceToken!, options: f.choices.map(({ id, materialItemId }) => ({ id, materialItemId })) });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(row => row.id === entry.id)).toMatchObject({ status: "pending" });
  });

  it("rejects a generic deferral prepared before the material round was revised", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    const oldView = await requirements.get(f.designer, f.project.id);
    const oldEntry = oldView.entries.find(entry => entry.materialSelectionId === f.source.id)!;
    const staleDeferral = { expectedVersion: oldView.version, sourceToken: oldView.sourceToken, entryId: oldEntry.id, checkedPointIds: [], action: "defer" as const, note: "Applies to the original samples", idempotencyKey: "defer-original-round" };
    const withdrawn = await f.service.act(f.designer, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "withdraw", note: "Replace the offered samples" });
    await f.service.act(f.designer, f.project.id, f.source.id, withdrawn.currentRoundId!, { ...f.nextCommand(withdrawn), action: "revise", note: "Prepare replacement samples" });
    await expect(requirements.act(f.designer, f.project.id, staleDeferral)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_CONFLICT" });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === f.source.id)).toMatchObject({ status: "pending" });
  });

  it("reopens a previously deferred requirement for a new revision even when all events share a timestamp", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository), clock: () => new Date("2026-11-29T12:00:00.000Z") });
    const view = await requirements.get(f.designer, f.project.id);
    const entry = view.entries.find(entry => entry.materialSelectionId === f.source.id)!;
    await requirements.act(f.designer, f.project.id, { expectedVersion: view.version, sourceToken: view.sourceToken, entryId: entry.id, checkedPointIds: [], action: "defer", note: "Waiting for another sample", idempotencyKey: "defer-same-millisecond" });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).resolves.toMatchObject({ entries: [{ status: "deferred" }] });
    const withdrawn = await f.service.act(f.designer, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "withdraw", note: "Need a different finish" });
    const revised = await f.service.act(f.designer, f.project.id, f.source.id, withdrawn.currentRoundId!, { ...f.nextCommand(withdrawn), action: "revise", note: "New physical samples" });
    expect(revised.rounds[1]!.createdAt).toBe(revised.rounds[0]!.decidedAt);
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === f.source.id)).toMatchObject({ status: "pending", availableActions: ["defer"] });
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_BLOCKED" });
  });
});


describe("Material draft image cleanup", () => {
  it("removes unreferenced uploads when replacing, removing or changing draft materials", async () => {
    const f = serviceFixture(); let draft = await f.draft();
    draft = await f.upload(draft, "option-1");
    const originalReference = [...f.objects.keys()][0]!;
    draft = await f.upload(draft, "option-1");
    expect(f.objects.has(originalReference)).toBe(false);
    expect(f.objects.size).toBe(1);
    draft = await f.service.removeImage(f.designer, f.project.id, f.source.id, draft.currentRoundId!, "option-1", f.nextCommand(draft));
    expect(f.objects.size).toBe(0);
    draft = await f.upload(draft, "option-1"); draft = await f.upload(draft, "option-2");
    expect(f.objects.size).toBe(2);
    draft = await f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...f.nextCommand(draft), sourceToken: draft.preparationSourceToken!, options: [
      { id: "option-1", materialItemId: "material-b" }, { id: "option-2", materialItemId: "material-a" }
    ] });
    expect(draft.rounds[0]!.options.every(option => option.image === null)).toBe(true);
    expect(f.objects.size).toBe(0);
  });

  it("retains evidence referenced by approved history while preparing new configured draft images", async () => {
    const f = serviceFixture(); const published = await f.publish();
    const approved = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-2" });
    const historicalReferences = [...f.objects.keys()];
    let revised = await f.service.act(f.designer, f.project.id, f.source.id, approved.currentRoundId!, { ...f.nextCommand(approved), action: "revise", note: "Show another sample image" });
    revised = await f.configured(revised);
    revised = await f.upload(revised, "option-1");
    expect(f.objects.size).toBe(3);
    revised = await f.service.removeImage(f.designer, f.project.id, f.source.id, revised.currentRoundId!, "option-2", f.nextCommand(revised));
    expect(f.objects.size).toBe(3);
    expect(historicalReferences.every(reference => f.objects.has(reference))).toBe(true);
    expect(revised.rounds[0]).toEqual(approved.rounds[0]);
    await expect(f.service.image(f.client, f.project.id, f.source.id, approved.rounds[0]!.options[0]!.image!.id)).resolves.toMatchObject({ mimeType: "image/png" });
  });
});


describe("Material evidence recovery and published upload retries", () => {
  it.each(["missing", "corrupt"] as const)("allows Client changes when evidence is %s while refusing approval", async damage => {
    const f = serviceFixture(); const published = await f.publish();
    const reference = [...f.objects.keys()][0]!;
    if (damage === "missing") f.objects.delete(reference);
    else f.objects.set(reference, Buffer.from("changed evidence"));
    await expect(f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).rejects.toMatchObject({ code: damage === "missing" ? "MATERIAL_SELECTION_IMAGE_UNAVAILABLE" : "MATERIAL_SELECTION_IMAGE_CHANGED" });
    const result = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "request_changes", note: "Please provide a working sample image" });
    expect(result).toMatchObject({ status: "changes_requested", rounds: [{ status: "changes_requested", selectedOptionId: null, decisionNote: "Please provide a working sample image" }] });
    expect(result.rounds[0]!.options).toEqual(published.rounds[0]!.options);
    expect((await f.repository.listMaterialSelections(f.project.id))[0]!.history.filter(event => event.action === "approve")).toEqual([]);
  });

  it("replays an identical upload after publication without writing storage and rejects a new upload before storage", async () => {
    const f = serviceFixture(); let draft = await f.draft();
    const data = Buffer.from("sample evidence before publication");
    const upload = { data, extension: ".png" as const, originalFilename: "sample.png", mimeType: "image/png" as const, sizeBytes: data.length };
    const originalCommand = f.nextCommand(draft), roundId = draft.currentRoundId!;
    draft = await f.service.uploadImage(f.designer, f.project.id, f.source.id, roundId, "option-1", originalCommand, upload);
    draft = await f.upload(draft, "option-2");
    const published = await f.service.act(f.designer, f.project.id, f.source.id, roundId, { ...f.nextCommand(draft), action: "publish" });
    const save = vi.spyOn(f.storage, "save");
    await expect(f.service.uploadImage(f.designer, f.project.id, f.source.id, roundId, "option-1", originalCommand, upload)).resolves.toEqual(published);
    expect(save).not.toHaveBeenCalled();
    await expect(f.service.uploadImage(f.designer, f.project.id, f.source.id, roundId, "option-1", f.nextCommand(published), upload)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect(save).not.toHaveBeenCalled();
    await expect(f.service.uploadImage(f.designer, f.project.id, f.source.id, roundId, "option-1", originalCommand, { ...upload, data: Buffer.from("different retry payload") })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect(save).not.toHaveBeenCalled();
    expect(f.objects.size).toBe(2);
    expect((await f.repository.listMaterialSelections(f.project.id))[0]!.history.filter(event => event.action === "upload_image")).toHaveLength(2);
  });
});


describe("Simple image selection preparation", () => {
  it("adds a manual line without materials, uploads both images and records a single Client choice", async () => {
    const f = serviceFixture({ imageOnly: true, manual: true });
    await f.addManual();
    const initial = await f.service.get(f.designer, f.project.id, f.source.id);
    expect(initial).toMatchObject({ status: "needs_options", origin: "manual", requiresPhysicalApproval: true, issues: [] });
    const command = f.nextCommand(initial);
    let draft = initial;
    await expect(f.service.initializeImages(f.designer, f.project.id, f.source.id, command)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect(draft.rounds[0]).toMatchObject({ optionMode: "image_only", options: [{ materialItemId: null, note: "" }, { materialItemId: null, note: "" }] });
    await expect(f.service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(draft), options: f.choices })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    await expect(f.service.act(f.designer, f.project.id, f.source.id, draft.currentRoundId!, { ...f.nextCommand(draft), action: "publish" })).rejects.toMatchObject({ status: 403 });
    draft = await f.upload(draft, "option-1"); draft = await f.upload(draft, "option-2");
    const published = await f.service.act(f.designer, f.project.id, f.source.id, draft.currentRoundId!, { ...f.nextCommand(draft), action: "publish" });
    const approved = await f.service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-2" });
    expect(approved.rounds[0]).toMatchObject({ optionMode: "image_only", selectedOptionId: "option-2", status: "approved" });
    await expect(f.service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(approved))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
  });

  it("requires configured linking for automatic legacy drafts and clears unconfirmed image bindings", async () => {
    const f = serviceFixture({ legacy: "draft" }); const old = await f.service.get(f.designer, f.project.id, f.source.id);
    await expect(f.service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(old))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const converted = await f.configured(old);
    expect(converted.rounds[0]!.optionMode).toBe("configured");
    expect(converted.rounds[0]!.options.every(option => option.image === null && option.note === "")).toBe(true);
    expect(f.objects.size).toBe(0);
  });

  it("keeps image-only rounds valid when unused material data changes", async () => {
    const f = serviceFixture({ imageOnly: true, manual: true });
    await f.addManual();
    let draft = await f.service.get(f.designer, f.project.id, f.source.id);
    draft = await f.upload(draft, "option-1"); draft = await f.upload(draft, "option-2");
    const published = await f.service.act(f.designer, f.project.id, f.source.id, draft.currentRoundId!, { ...f.nextCommand(draft), action: "publish" });
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionSources![0]!.candidates![0]!.sourceToken = materialSelectionDigest("changed unused catalogue");
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    expect((await service.get(f.client, f.project.id, f.source.id)).availableActions).toEqual(["approve", "request_changes"]);
    await expect(service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).resolves.toMatchObject({ status: "approved" });
  });

  it("refreshes a stale image draft explicitly while preserving uploaded evidence", async () => {
    const f = serviceFixture({ imageOnly: true, manual: true });
    await f.addManual();
    let draft = await f.service.get(f.designer, f.project.id, f.source.id);
    draft = await f.upload(draft, "option-1");
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionSources![0]!.candidates![0]!.imageSourceToken = materialSelectionDigest("changed room context");
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const changed = await service.get(f.designer, f.project.id, f.source.id);
    expect(changed.availableActions).toContain("initialize_images");
    await expect(service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(draft))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const refreshed = await service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(changed));
    expect(refreshed.availableActions).not.toContain("initialize_images");
    expect(refreshed.rounds[0]!.options).toEqual(draft.rounds[0]!.options);
  });

  it("rejects candidate access after Designer revocation and Client decisions after account deletion", async () => {
    const f = serviceFixture(); const published = await f.publish();
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.projects.find(project => project.id === f.project.id)!.assignedDesignerIds = [];
    f.seed.projects.find(project => project.id === f.project.id)!.initiatingDesignerId = undefined;
    f.seed.users.find(user => user.id === f.client.id)!.deletedAt = "2026-11-30T00:00:00.000Z";
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    await expect(service.availableMainLines(f.designer, f.project.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.act(f.client, f.project.id, f.source.id, published.currentRoundId!, { ...f.nextCommand(published), action: "approve", optionId: "option-1" })).rejects.toMatchObject({ status: 404 });
  });

  it("adds a scoped optional Main Line once, keeps candidates read-only and rejects other actors", async () => {
    const f = serviceFixture({ manual: true, imageOnly: true, physical: false });
    const candidates = await f.service.availableMainLines(f.designer, f.project.id);
    expect(candidates.items).toHaveLength(1);
    expect((await f.service.list(f.designer, f.project.id)).items).toEqual([]);
    expect(await f.repository.listMaterialSelections(f.project.id)).toEqual([]);
    await expect(f.service.availableMainLines(f.client, f.project.id)).rejects.toMatchObject({ status: 403 });
    await expect(f.service.availableMainLines(f.admin, f.project.id)).rejects.toMatchObject({ status: 403 });
    const candidate = candidates.items[0]!;
    const command = { selectionId: candidate.selectionId, expectedVersion: 0 as const, sourceToken: candidate.sourceToken, idempotencyKey: "manual-main-line-add" };
    await expect(f.service.addMainLine(f.otherClient, f.project.id, command)).rejects.toMatchObject({ status: 404 });
    await expect(f.service.addMainLine(f.designer, f.otherProject.id, command)).rejects.toMatchObject({ status: 404 });
    const results = await Promise.allSettled([command, { ...command, idempotencyKey: "competing-main-line-add" }].map(value => f.service.addMainLine(f.designer, f.project.id, value)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const added = await f.service.addMainLine(f.designer, f.project.id, command);
    expect(added).toMatchObject({ origin: "manual", requiresPhysicalApproval: false, version: 1, rounds: [{ optionMode: "image_only" }] });
    expect((await f.service.availableMainLines(f.designer, f.project.id)).items).toEqual([]);
    expect((await f.service.list(f.designer, f.project.id)).items).toHaveLength(1);
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.filter(entry => entry.materialSelectionId === f.source.id)).toEqual([]);
    await expect(assertDesignRequirementsSubmissionAllowed(f.repository, f.project.id)).resolves.toBeDefined();
  });

  it("links only an explicitly added physical requirement, preserving other candidate eligibility", async () => {
    const f = serviceFixture({ manual: true, imageOnly: true, physical: true });
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.filter(entry => entry.materialSelectionId)).toEqual([]);
    const candidate = (await f.service.availableMainLines(f.designer, f.project.id)).items[0]!;
    await f.service.addMainLine(f.designer, f.project.id, { selectionId: candidate.selectionId, sourceToken: candidate.sourceToken, expectedVersion: 0, idempotencyKey: "physical-main-line-add" });
    expect((await requirements.get(f.designer, f.project.id)).entries.filter(entry => entry.materialSelectionId === f.source.id)).toMatchObject([{ status: "pending" }]);
  });
});


describe("Configured material bindings", () => {
  it("projects choices without writes, binds two distinct same-line rows and keeps private preparation data out of Client responses", async () => {
    const f = serviceFixture(); const initial = await f.service.get(f.designer, f.project.id, f.source.id);
    expect(initial.preparationMode).toBe("material_rows"); expect(initial.configuredMaterials).toHaveLength(2);
    expect(await f.repository.listMaterialSelections(f.project.id)).toEqual([]);
    const base = { ...f.nextCommand(initial), sourceToken: initial.preparationSourceToken! };
    const choices = f.choices.map(({ id, materialItemId }) => ({ id, materialItemId }));
    for (const options of [[choices[0]], [choices[0], choices[0]], [choices[0], { ...choices[1], materialItemId: "material-a" }]]) {
      await expect(f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    }
    await expect(f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options: [choices[0], { ...choices[1], materialItemId: "marble-c" }] })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    await expect(f.service.configureMaterials(f.client, f.project.id, f.source.id, { ...base, options: choices })).rejects.toMatchObject({ status: 403 });
    await expect(f.service.configureMaterials(f.otherClient, f.project.id, f.source.id, { ...base, options: choices })).rejects.toMatchObject({ status: 404 });
    let view = await f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options: choices });
    expect(await f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options: choices })).toEqual(view);
    expect(view.rounds[0]!.options[0]).toMatchObject({ material: null, configuredMaterial: { description: "Walnut laminate", minimumOrderQuantity: null } });
    expect(JSON.stringify(view)).not.toMatch(/configuredBindingToken|configuredReferenceIds|storageReference|pricePaise/);
    await expect(f.service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(view), options: f.choices })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    await expect(f.service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(view))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    view = await f.upload(view, "option-1"); view = await f.upload(view, "option-2");
    view = await f.service.act(f.designer, f.project.id, f.source.id, view.currentRoundId!, { ...f.nextCommand(view), action: "publish" });
    const client = await f.service.get(f.client, f.project.id, f.source.id);
    expect(client).toMatchObject({ configuredMaterials: [], preparationMode: null, preparationSourceToken: null, availableMaterials: [], availableActions: ["approve", "request_changes"] });
    const approved = await f.service.act(f.client, f.project.id, f.source.id, view.currentRoundId!, { ...f.nextCommand(client), action: "approve", optionId: "option-1" });
    expect(approved.rounds[0]!.options).toEqual(view.rounds[0]!.options);
    expect(approved.availableActions).toEqual([]);
  });

  it("prevents automatic image-only fallback when saved materials are absent or unusable", async () => {
    for (const count of [0, 1]) {
      const f = serviceFixture({ imageOnly: true });
      f.seed.materialSelectionSources![0]!.lines[0]!.materials = round().options.slice(0, count).map(option => option.material!);
      const repository = createMemoryRepository(f.seed);
      const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
      const view = await service.get(f.designer, f.project.id, f.source.id);
      expect(view.preparationMode).toBe("material_rows"); expect(view.materialRows).toHaveLength(count); if (count === 0) expect(view.issues.join(" ")).toContain("Save a material");
      expect(view.availableActions).not.toContain("initialize_images");
      await expect(service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(view))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    }
    const f = serviceFixture({ manual: true }); const view = await f.addManual();
    expect(view.preparationMode).toBe("material_rows");
    await expect(f.service.initializeImages(f.designer, f.project.id, f.source.id, f.nextCommand(view))).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
  });

  it("retains unchanged bindings but clears swapped images unless explicitly confirmed in the same slot", async () => {
    const f = serviceFixture(); let view = await f.configured();
    view = await f.upload(view, "option-1"); view = await f.upload(view, "option-2");
    const before = view.rounds[0]!.options;
    view = await f.configured(view);
    expect(view.rounds[0]!.options).toEqual(before);
    const swapped = [{ id: "option-1", materialItemId: "material-b" }, { id: "option-2", materialItemId: "material-a" }];
    const base = { ...f.nextCommand(view), sourceToken: view.preparationSourceToken! };
    await expect(f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options: [{ ...swapped[0], retainImageId: before[1]!.image!.id }, swapped[1]] })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    view = await f.service.configureMaterials(f.designer, f.project.id, f.source.id, { ...base, options: [{ ...swapped[0], retainImageId: before[0]!.image!.id }, swapped[1]] });
    expect(view.rounds[0]!.options[0]).toMatchObject({ materialItemId: "material-b", image: before[0]!.image });
    expect(view.rounds[0]!.options[1]!.image).toBeNull(); expect(f.objects.size).toBe(1);
    expect((await f.repository.listMaterialSelections(f.project.id))[0]!.history.at(-1)!.action).toBe("configure_materials");
  });

  it("requires explicit refresh after selected metadata changes and never silently relabels uploaded evidence", async () => {
    const f = serviceFixture(); let view = await f.configured(); view = await f.upload(view, "option-1");
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionSources![0]!.lines[0]!.materials[0]!.description = "Updated walnut";
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const stale = await service.get(f.designer, f.project.id, f.source.id);
    expect(stale.status).toBe("configuration_issue"); expect(stale.availableActions).not.toContain("upload_image");
    expect(stale.rounds[0]!.options[0]!.configuredMaterial!.description).toBe("Walnut laminate");
    await expect(service.configureMaterials(f.designer, f.project.id, f.source.id, { ...f.nextCommand(view), sourceToken: view.preparationSourceToken!, options: f.choices.map(({ id, materialItemId }) => ({ id, materialItemId })) })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const refreshed = await service.configureMaterials(f.designer, f.project.id, f.source.id, { ...f.nextCommand(stale), sourceToken: stale.preparationSourceToken!, options: f.choices.map(({ id, materialItemId }) => ({ id, materialItemId })) });
    expect(refreshed.rounds[0]!.options[0]).toMatchObject({ configuredMaterial: { description: "Updated walnut" }, image: null });
    expect(f.objects.size).toBe(0);
  });

  it("preserves published legacy image-only decisions when an automatic line now has configured rows", async () => {
    const f = serviceFixture({ imageOnly: true, manual: true }); let view = await f.addManual();
    view = await f.upload(view, "option-1"); view = await f.upload(view, "option-2");
    view = await f.service.act(f.designer, f.project.id, f.source.id, view.currentRoundId!, { ...f.nextCommand(view), action: "publish" });
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionStates[0]!.origin = "automatic";
    const source = f.seed.materialSelectionSources![0]!; source.lines = source.candidates!; source.candidates = [];
    source.lines[0]!.materials = round().options.map(option => option.material!);
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const client = await service.get(f.client, f.project.id, f.source.id);
    expect(client.availableActions).toEqual(["approve", "request_changes"]);
    const approved = await service.act(f.client, f.project.id, f.source.id, view.currentRoundId!, { ...f.nextCommand(client), action: "approve", optionId: "option-1" });
    expect(approved.rounds[0]!.options).toEqual(view.rounds[0]!.options);
    const revised = await service.act(f.designer, f.project.id, f.source.id, approved.currentRoundId!, { ...f.nextCommand(approved), action: "revise", note: "Prepare current saved materials" });
    expect(revised.rounds[1]!.optionMode).toBe("configured");
    expect(revised.rounds[1]!.options.every(option => option.image === null)).toBe(true);
    expect(f.objects.size).toBe(2);
  });
});


describe("Legacy catalogue draft upgrade boundaries", () => {
  it("blocks legacy save/upload/publish after a same-ID metadata change until explicit configured image confirmation", async () => {
    const f = serviceFixture({ legacy: "draft" });
    const legacy = await f.service.get(f.designer, f.project.id, f.source.id);
    f.seed.materialSelectionSources![0]!.lines[0]!.materials[0]!.description = "Updated walnut finish";
    f.seed.materialSelectionSources![0]!.lines[0]!.sourceToken = materialSelectionDigest("updated catalogue metadata");
    const repository = createMemoryRepository(f.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    const current = await service.get(f.designer, f.project.id, f.source.id);
    expect(current.availableActions).toEqual(["configure_materials", "remove_image"]);
    const original = await repository.listMaterialSelections(f.project.id);
    await expect(service.saveDraft(f.designer, f.project.id, f.source.id, { ...f.nextCommand(current), options: f.choices })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    const data = Buffer.from("replacement image"); const save = vi.spyOn(f.storage, "save");
    await expect(service.uploadImage(f.designer, f.project.id, f.source.id, current.currentRoundId!, "option-1", f.nextCommand(current), { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_CONFLICT" });
    expect(save).not.toHaveBeenCalled();
    await expect(service.act(f.designer, f.project.id, f.source.id, current.currentRoundId!, { ...f.nextCommand(current), action: "publish" })).rejects.toMatchObject({ status: 403 });
    expect(await repository.listMaterialSelections(f.project.id)).toEqual(original);
    const upgraded = await service.configureMaterials(f.designer, f.project.id, f.source.id, { ...f.nextCommand(current), sourceToken: current.preparationSourceToken!, options: f.choices.map(({ id, materialItemId }, index) => ({ id, materialItemId, retainImageId: legacy.rounds[0]!.options[index]!.image!.id })) });
    expect(upgraded.rounds[0]!.options[0]).toMatchObject({ configuredMaterial: { description: "Updated walnut finish" }, image: legacy.rounds[0]!.options[0]!.image });
    expect(upgraded.availableActions).toContain("publish"); expect(f.objects.size).toBe(2);
  });

  it("still approves previously published legacy catalogue snapshots without altering their mode or evidence", async () => {
    const f = serviceFixture({ legacy: "published" }); const before = await f.service.get(f.client, f.project.id, f.source.id);
    expect(before.availableActions).toEqual(["approve", "request_changes"]);
    const approved = await f.service.act(f.client, f.project.id, f.source.id, before.currentRoundId!, { ...f.nextCommand(before), action: "approve", optionId: "option-2" });
    expect(approved.rounds[0]!.options).toEqual(before.rounds[0]!.options);
    expect(approved.rounds[0]!.optionMode).toBe("catalogue");
  });
});

function rowCommand(view: MaterialSelectionDetail, materialItemId: string, key: string) {
  const row = view.materialRows!.find(row => row.materialItemId === materialItemId && row.generation === view.materialRowsGeneration)!;
  return { generation: row.generation, expectedVersion: row.version, sourceToken: row.sourceToken!, idempotencyKey: key };
}
async function submitMaterialRow(f: ReturnType<typeof serviceFixture>, view: MaterialSelectionDetail, materialItemId: string) {
  view = await f.service.prepareRow(f.designer, f.project.id, view.id, materialItemId, rowCommand(view, materialItemId, `prepare-${materialItemId}`));
  for (const optionId of ["option-1", "option-2"]) {
    const row = view.materialRows!.find(row => row.materialItemId === materialItemId && row.generation === view.materialRowsGeneration)!;
    const data = Buffer.from(`${materialItemId}-${optionId}`);
    view = await f.service.uploadRowImage(f.designer, f.project.id, view.id, materialItemId, row.currentRoundId!, optionId, rowCommand(view, materialItemId, `upload-${materialItemId}-${optionId}`), { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length });
  }
  return f.service.actRow(f.designer, f.project.id, view.id, materialItemId, view.materialRows!.find(row => row.materialItemId === materialItemId)!.currentRoundId!, { ...rowCommand(view, materialItemId, `publish-${materialItemId}`), action: "publish" });
}
describe("Independent saved material pairs", () => {
  it("locks one saved brand to each material type and approves the type once", async () => {
    const fixture = serviceFixture();
    const line = fixture.seed.materialSelectionSources![0]!.lines[0]!;
    line.configuredReferenceIds = {
      "material-a": { materialTypeId: "type-1", brandId: "brand-1" },
      "material-b": { materialTypeId: "type-1", brandId: "brand-2" }
    };
    const repository = createMemoryRepository(fixture.seed);
    const service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: fixture.storage });
    const f = { ...fixture, repository, service };
    let view = await service.get(f.designer, f.project.id, line.id);
    expect(view.materialRows!.map(({ selectedForType, materialTypeId, availableActions }) => [selectedForType, materialTypeId, availableActions]))
      .toEqual([[false, "type-1", ["select_brand"]], [false, "type-1", ["select_brand"]]]);
    const bBefore = { ...rowCommand(view, "material-b", "stale-brand-choice"), selectBrand: true as const };
    const choose = (id: string, key: string) => service.prepareRow(f.designer, f.project.id, line.id, id, { ...rowCommand(view, id, key), selectBrand: true });
    const replay = { ...rowCommand(view, "material-a", "choose-brand-a"), selectBrand: true as const };
    view = await service.prepareRow(f.designer, f.project.id, line.id, "material-a", replay);
    await expect(service.prepareRow(f.designer, f.project.id, line.id, "material-b", bBefore)).rejects.toMatchObject({status: 409});
    const first = view.materialRows!.find(row => row.materialItemId === "material-a")!;
    const data = Buffer.from("brand-a");
    view = await service.uploadRowImage(f.designer, f.project.id, line.id, "material-a", first.currentRoundId!, "option-1",
      rowCommand(view, "material-a", "first-brand-photo"), { data, extension: ".png", mimeType: "image/png", originalFilename: "one.png", sizeBytes: data.length });
    view = await choose("material-b", "choose-brand-b");
    expect(view.materialRows![1]!.rounds[0]!.options.every(option => !option.image)).toBe(true);
    expect((await service.prepareRow(f.designer, f.project.id, line.id, "material-a", replay)).materialRows![0]!.selectedForType).toBe(false);
    expect((await service.get(f.designer, f.project.id, line.id)).materialRows![1]!.selectedForType).toBe(true);
    await expect(service.prepareRow(f.designer, f.project.id, line.id, "material-a", rowCommand(view, "material-a", "inactive-upload-prepare"))).rejects.toMatchObject({status: 403});
    view = await choose("material-a", "choose-first-brand-again");
    expect(view.materialRows![0]!.rounds[0]!.options[0]!.image).toBeTruthy();
    view = await submitMaterialRow(f, view, "material-a");
    expect(view.materialRows![1]!.availableActions).toEqual([]);
    await expect(choose("material-b", "cannot-switch-published")).rejects.toMatchObject({status: 403});
    const client = await service.get(f.client, f.project.id, line.id);
    expect(client.materialRows!.map(row => row.materialItemId)).toEqual(["material-a"]);
    view = await service.actRow(f.client, f.project.id, line.id, "material-a", client.materialRows![0]!.currentRoundId!, {
      ...rowCommand(client, "material-a", "approve-first-brand"), action: "approve", optionId: "option-1" });
    expect(view.status).toBe("approved");
    const requirements = createDesignRequirementsService({ repository, audit: createAuditService(repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === line.id))
      .toMatchObject({ status: "approved", completedById: f.client.id });

    // A replacement brand using the same saved item ID cannot inherit that Client's decision.
    const saved = (await repository.listMaterialSelections(f.project.id))[0]!;
    fixture.seed.materialSelectionStates = [saved];
    line.configuredReferenceIds!["material-a"]!.brandId = "new-brand";
    const changedRepo = createMemoryRepository(fixture.seed);
    const changedService = createMaterialSelectionsService({ repository: changedRepo, audit: createAuditService(changedRepo), storage: fixture.storage });
    const changed = await changedService.get(f.designer, f.project.id, line.id);
    expect(changed.status).not.toBe("approved");
    expect(changed.materialRows!.some(row => row.selectedForType)).toBe(false);
    expect(changed.materialRows![0]!.rounds.at(-1)).toEqual(view.materialRows![0]!.rounds.at(-1));
    expect(changed.materialRows![1]!.availableActions).toEqual(["select_brand"]);
  });
  it("projects 0, 1 and 3 rows without writes and preserves duplicate type labels", async () => {
    for (const count of [0, 1, 3]) {
      const f = serviceFixture();
      f.seed.materialSelectionSources![0]!.lines[0]!.materials = Array.from({ length: count }, (_, index) => ({ ...f.source.materials[0]!, id: `saved-${index}` }));
      const repository = createMemoryRepository(f.seed), service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
      const view = await service.get(f.designer, f.project.id, f.source.id);
      expect(view.materialRows).toHaveLength(count); expect(view.preparationMode).toBe("material_rows");
      expect(view.materialRows!.every(row => row.version === 0 && row.generation === 1)).toBe(true);
      expect(await repository.listMaterialSelections(f.project.id)).toEqual([]);
    }
  });
  it("keeps both image slots in each saved material, independent approvals and required completion", async () => {
    const f = serviceFixture(); let view = await f.service.get(f.designer, f.project.id, f.source.id);
    const initialB = rowCommand(view, "material-b", "prepare-sibling-before-writes");
    view = await submitMaterialRow(f, view, "material-a");
    expect((await f.service.list(f.client, f.project.id)).items[0]!.materialRows).toHaveLength(1);
    const first = view.materialRows!.find(row => row.materialItemId === "material-a")!;
    expect(first.rounds[0]!.options.map(option => option.materialItemId)).toEqual(["material-a", "material-a"]);
    view = await f.service.actRow(f.client, f.project.id, view.id, "material-a", first.currentRoundId!, { ...rowCommand(view, "material-a", "approve-material-a"), action: "approve", optionId: "option-2" });
    expect(view.status).not.toBe("approved");
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === view.id)?.status).toBe("pending");
    // The command read before all sibling writes remains valid.
    view = await f.service.prepareRow(f.designer, f.project.id, view.id, "material-b", initialB);
    view = await submitMaterialRow(f, view, "material-b");
    const second = view.materialRows!.find(row => row.materialItemId === "material-b")!;
    view = await f.service.actRow(f.client, f.project.id, view.id, "material-b", second.currentRoundId!, { ...rowCommand(view, "material-b", "approve-material-b"), action: "approve", optionId: "option-1" });
    expect(view.status).toBe("approved"); expect(f.objects.size).toBe(4);
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === view.id)).toMatchObject({ status: "approved", completedById: f.client.id });
    const stored = (await f.repository.listMaterialSelections(f.project.id))[0]!;
    const invalid = structuredClone(stored); invalid.materialRows![0]!.rounds[0]!.options[0]!.configuredMaterial!.description = "tamper"; invalid.materialRows![0]!.version++; invalid.history.push({ ...invalid.history.at(-1)!, id: "tamper" });
    expect(materialSelectionSaveIsValid(stored, invalid, stored.version)).toBe(false);
  });
  it("preserves legacy draft evidence, hides private row images, rejects cross-row IDs and stale old endpoints", async () => {
    const f = serviceFixture({ legacy: "draft" }); const before = await f.service.get(f.designer, f.project.id, f.source.id);
    const view = await f.service.prepareRow(f.designer, f.project.id, before.id, "material-a", rowCommand(before, "material-a", "start-corrected-rows"));
    expect(view.rounds).toEqual(before.rounds); expect(view.materialRows![0]!.rounds[0]!.options.every(option => !option.image)).toBe(true);
    await expect(f.service.configureMaterials(f.designer, f.project.id, view.id, { ...f.nextCommand(view), sourceToken: view.preparationSourceToken!, options: f.choices.map(({ id, materialItemId }) => ({ id, materialItemId })) })).rejects.toMatchObject({ status: 409 });
    await expect(f.service.prepareRow(f.designer, f.project.id, view.id, "other-project-material", rowCommand(view, "material-a", "wrong-material-id"))).rejects.toMatchObject({ status: 404 });
    await expect(f.service.prepareRow(f.client, f.project.id, view.id, "material-b", rowCommand(view, "material-b", "client-prepare-row"))).rejects.toMatchObject({ status: 403 });
    expect((await f.service.list(f.client, f.project.id)).items).toEqual([]);
    await expect(f.service.image(f.client, f.project.id, view.id, before.rounds[0]!.options[0]!.image!.id)).rejects.toMatchObject({ status: 404 });
  });
  it("requires explicit image confirmation on metadata changes and fences scope generations", async () => {
    const f = serviceFixture(); let view = await f.service.get(f.designer, f.project.id, f.source.id);
    view = await f.service.prepareRow(f.designer, f.project.id, view.id, "material-a", rowCommand(view, "material-a", "prepare-first-row"));
    const data = Buffer.from("first sample"), row = view.materialRows![0]!;
    const uploadCommand = rowCommand(view, "material-a", "upload-first-row");
    view = await f.service.uploadRowImage(f.designer, f.project.id, view.id, "material-a", row.currentRoundId!, "option-1", uploadCommand, { data, extension: ".png", mimeType: "image/png", originalFilename: "sample.png", sizeBytes: data.length });
    const image = view.materialRows![0]!.rounds[0]!.options[0]!.image!;
    f.seed.materialSelectionStates = await f.repository.listMaterialSelections(f.project.id);
    f.seed.materialSelectionSources![0]!.lines[0]!.materials[0]!.description = "Changed finish";
    const repository = createMemoryRepository(f.seed), service = createMaterialSelectionsService({ repository, audit: createAuditService(repository), storage: f.storage });
    let changed = await service.get(f.designer, f.project.id, view.id);
    expect(changed.materialRows![0]!.availableActions).not.toContain("upload_image");
    expect(changed.materialRows![1]!.sourceToken).toBe(view.materialRows![1]!.sourceToken);
    changed = await service.prepareRow(f.designer, f.project.id, view.id, "material-a", { ...rowCommand(changed, "material-a", "confirm-changed-row"), retainImages: [{ optionId: "option-1", imageId: image.id }] });
    expect(changed.materialRows![0]!.rounds[0]!.options[0]!.image).toEqual(image);
    expect(changed.materialRows![0]!.material!.description).toBe("Changed finish");
    const seed = structuredClone(f.seed); seed.materialSelectionStates = await repository.listMaterialSelections(f.project.id); seed.materialSelectionSources![0]!.lines[0]!.materials.push({ ...f.source.materials[0]!, id: "added-material" });
    const nextRepository = createMemoryRepository(seed), next = createMaterialSelectionsService({ repository: nextRepository, audit: createAuditService(nextRepository), storage: f.storage });
    const projected = await next.get(f.designer, f.project.id, view.id);
    expect(projected.materialRowsGeneration).toBe(2);
    expect(projected.materialRows!.find(row => row.generation === 1)!.availableActions).toEqual([]);
    await expect(next.prepareRow(f.designer, f.project.id, view.id, "material-a", rowCommand(changed, "material-a", "stale-generation"))).rejects.toMatchObject({ status: 409 });
  });
});

describe("Material row historical and optional requirements", () => {
  it("honors a legacy approval until explicit revision, then requires independent material approvals", async () => {
    const f = serviceFixture(); let view = await f.publish();
    view = await f.service.act(f.client, f.project.id, view.id, view.currentRoundId!, { ...f.nextCommand(view), action: "approve", optionId: "option-1" });
    expect(view.status).toBe("approved"); expect(view.materialRows).toBeUndefined();
    await expect(f.service.prepareRow(f.designer, f.project.id, view.id, "material-a", { generation: 1, expectedVersion: 0, sourceToken: view.sourceToken!, idempotencyKey: "cannot-reinterpret-approval" })).rejects.toMatchObject({ status: 409 });
    const approved = view.rounds[0]!;
    view = await f.service.act(f.designer, f.project.id, view.id, view.currentRoundId!, { ...f.nextCommand(view), action: "revise", note: "Prepare separate pairs" });
    view = await f.service.prepareRow(f.designer, f.project.id, view.id, "material-a", rowCommand(view, "material-a", "prepare-after-legacy-revision"));
    expect(view.rounds[0]).toEqual(approved);
    expect(view.materialRows!.every(row => row.status !== "approved")).toBe(true);
    const clientView = await f.service.get(f.client, f.project.id, view.id);
    expect(clientView.rounds).toEqual([approved]); expect(clientView.materialRows).toEqual([]);
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.find(entry => entry.materialSelectionId === view.id)?.status).toBe("pending");
  });
  it("keeps row drafts private, serves historical approved evidence, and optional manual pairs never block", async () => {
    const f = serviceFixture({ manual: true, physical: false }); let view = await f.addManual();
    view = await submitMaterialRow(f, view, "material-a");
    const row = view.materialRows!.find(row => row.materialItemId === "material-a")!;
    view = await f.service.actRow(f.client, f.project.id, view.id, "material-a", row.currentRoundId!, { ...rowCommand(view, "material-a", "manual-row-approve"), action: "approve", optionId: "option-1" });
    const historicalImage = row.rounds[0]!.options[0]!.image!;
    expect((await f.service.image(f.client, f.project.id, view.id, historicalImage.id)).byteSize).toBeGreaterThan(0);
    view = await f.service.actRow(f.designer, f.project.id, view.id, "material-a", row.currentRoundId!, { ...rowCommand(view, "material-a", "manual-row-revise"), action: "revise", note: "New sample pair" });
    const draft = view.materialRows!.find(row => row.materialItemId === "material-a")!;
    const data = Buffer.from("private next revision");
    view = await f.service.uploadRowImage(f.designer, f.project.id, view.id, "material-a", draft.currentRoundId!, "option-1", rowCommand(view, "material-a", "private-row-upload"), { data, extension: ".png", mimeType: "image/png", originalFilename: "private.png", sizeBytes: data.length });
    const draftImage = view.materialRows!.find(row => row.materialItemId === "material-a")!.rounds.at(-1)!.options[0]!.image!;
    await expect(f.service.image(f.client, f.project.id, view.id, draftImage.id)).rejects.toMatchObject({ status: 404 });
    const client = await f.service.get(f.client, f.project.id, view.id);
    expect(client.materialRows).toHaveLength(1); expect(client.materialRows![0]!.rounds).toHaveLength(1);
    expect(JSON.stringify(client)).not.toMatch(/private.png|storageReference|sha256|configuredBindingToken/);
    const requirements = createDesignRequirementsService({ repository: f.repository, audit: createAuditService(f.repository) });
    expect((await requirements.get(f.designer, f.project.id)).entries.some(entry => entry.materialSelectionId === view.id)).toBe(false);
  });
});
