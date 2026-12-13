import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PublicUser } from "../src/services/auth.service.js";
import type { FileStorage } from "../src/storage/storage.js";
import { createPMWorkflowQueryReader } from "../src/services/project-manager/workflow-query-read.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectManagerWorkflowQueryModel } from "../src/models/ProjectManagerWorkflow.js";
import { ProjectManagerEvidenceModel } from "../src/models/ProjectManagerEvidence.js";
import { ProjectManagerEventModel } from "../src/models/ProjectManagerEvent.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const user = (id: string, role: PublicUser["role"], vendorId?: string): PublicUser => ({ id, role, name: id, email: `${id}@example.test`, ...(vendorId ? { vendorId } : {}) });
const pm = user("query-pm", "site_manager"), otherPM = user("query-other-pm", "site_manager");
const designer = user("query-designer", "designer"), unrelated = user("query-other-designer", "designer");
const procurement = user("query-procurement", "procurement"), vendor = user("query-vendor", "vendor", "vendor-identity");
const at = new Date("2026-12-14T08:00:00Z");
const original = Buffer.from("Synthetic query attachment");
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
let contents = original, reads: string[] = [], duringRead: (() => Promise<void>) | null = null;
const storage = { read: async (reference: string) => { reads.push(reference); if (duringRead) await duringRead(); return contents; } } as unknown as FileStorage;
const service = createPMWorkflowQueryReader(storage);
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

async function query(id: string, projectId: string, owner: PublicUser, evidenceIds: string[] = []) {
  await ProjectManagerWorkflowQueryModel.create({ _id: id, projectId, version: 1, title: `Question ${id}`, description: "Verify the approved material finish", category: "design_clarification",
    raisedById: projectId === "query-project" ? pm.id : otherPM.id, assignedToId: owner.id, priority: "high", mandatory: true, status: "open",
    evidenceIds, dependencyIds: [], sourceId: "approved-line", resolutionRemarks: null, createdAt: at.toISOString(), resolvedAt: null });
}
async function evidence(id: string, projectId: string, entityId: string) {
  await ProjectManagerEvidenceModel.create({ _id: id, projectId, entityId, uploaderId: pm.id, storageReference: `opaque-${id}`, originalFilename: `${id}.pdf`,
    mimeType: "application/pdf", byteSize: original.length, sha256: hash(original), kind: "document", createdAt: at });
}

beforeAll(async () => { replica = await startMongoReplicaSet("pm-workflow-query-recipient"); }, 120000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear(); contents = original; reads = []; duringRead = null;
  await UserModel.collection.insertMany([pm, otherPM, designer, unrelated, procurement, vendor].map(actor => ({ _id: actor.id, ...actor, active: true, deletedAt: null })) as any);
  await ProjectModel.create([
    { _id: "query-project", name: "Query project", programManagerId: pm.id, assignedDesignerIds: [designer.id, unrelated.id], status: "active", plannedStartAt: at, plannedEndAt: at, clientName: "Fixture client", clientEmail: "first@example.test", clientEmailNormalized: "first@example.test", clientMobile: "0000000000" },
    { _id: "other-query-project", name: "Other project", programManagerId: otherPM.id, assignedDesignerIds: [designer.id], status: "active", plannedStartAt: at, plannedEndAt: at, clientName: "Other client", clientEmail: "second@example.test", clientEmailNormalized: "second@example.test", clientMobile: "0000000000" }
  ]);
  await ProjectWorkflowTaskModel.create({ _id: "query-procurement-task", dedupeKey: "query-procurement-task", projectId: "query-project", estimateId: "fixture-estimate", designPlanVersion: 1,
    kind: "procurement", title: "Procurement", assigneeRole: "procurement", assigneeUserId: procurement.id, status: "open", progress: 0, version: 1, openedAt: at });
  await ProjectPurchaseOrderModel.collection.insertOne({ _id: "query-issued-order", projectId: "query-project", vendorId: vendor.vendorId, approvedRevisionId: "issued-revision", cancelledAt: null } as any);
  await query("query-designer-record", "query-project", designer, ["query-file"]);
  await query("query-procurement-record", "query-project", procurement);
  await query("query-vendor-record", "query-project", vendor, ["vendor-file"]);
  await query("foreign-record", "other-query-project", designer, ["foreign-file"]);
  await evidence("query-file", "query-project", "query-designer-record");
  await evidence("vendor-file", "query-project", "query-vendor-record");
  await evidence("foreign-file", "other-query-project", "foreign-record");
  await evidence("unlinked-file", "query-project", "query-designer-record");
});

describe("Project Manager query recipient reads", () => {
  it("allows the assigned PM and each current Designer, Procurement and vendor recipient", async () => {
    expect((await service.read(pm, "query-project", "query-designer-record")).query.assignedToId).toBe(designer.id);
    for (const [actor, id] of [[designer, "query-designer-record"], [procurement, "query-procurement-record"], [vendor, "query-vendor-record"]] as const) {
      const result = await service.read(actor, "query-project", id);
      expect(result.query.id).toBe(id); expect(result.assignedToName).toBe(actor.name); expect(result.raisedByName).toBe(pm.name);
    }
    expect(await service.evidence(vendor, "query-project", "query-vendor-record", "vendor-file")).toMatchObject({ bytes: original, filename: "vendor-file.pdf", mimeType: "application/pdf" });
  });

  it("denies unrelated project members, other PMs and a foreign project's query", async () => {
    await expect(service.read(unrelated, "query-project", "query-designer-record")).rejects.toMatchObject({ status: 404 });
    await expect(service.read(otherPM, "query-project", "query-designer-record")).rejects.toMatchObject({ status: 404 });
    await expect(service.read(designer, "query-project", "foreign-record")).rejects.toMatchObject({ status: 404 });
    await expect(service.read(pm, "other-query-project", "foreign-record")).rejects.toMatchObject({ status: 404 });
    expect(reads).toEqual([]);
  });

  it("revokes a prior recipient immediately after reassignment and after project membership changes", async () => {
    await ProjectManagerWorkflowQueryModel.updateOne({ _id: "query-designer-record" }, { $set: { assignedToId: unrelated.id }, $inc: { version: 1 } });
    await expect(service.read(designer, "query-project", "query-designer-record")).rejects.toMatchObject({ status: 404 });
    await expect(service.evidence(designer, "query-project", "query-designer-record", "query-file")).rejects.toMatchObject({ status: 404 });
    expect((await service.read(unrelated, "query-project", "query-designer-record")).query.version).toBe(2);
    await ProjectModel.updateOne({ _id: "query-project" }, { $pull: { assignedDesignerIds: unrelated.id } });
    await expect(service.read(unrelated, "query-project", "query-designer-record")).rejects.toMatchObject({ status: 404 });
    expect(reads).toEqual([]);
  });

  it("checks current Procurement assignment, issued vendor membership and active user identity", async () => {
    await ProjectWorkflowTaskModel.updateOne({ _id: "query-procurement-task" }, { $set: { assigneeUserId: "other-buyer" } });
    await expect(service.read(procurement, "query-project", "query-procurement-record")).rejects.toMatchObject({ status: 404 });
    await expect(service.read({ ...vendor, vendorId: "forged-vendor" }, "query-project", "query-vendor-record")).rejects.toMatchObject({ status: 404 });
    await ProjectPurchaseOrderModel.updateOne({ _id: "query-issued-order" }, { $set: { cancelledAt: at } });
    await expect(service.read(vendor, "query-project", "query-vendor-record")).rejects.toMatchObject({ status: 404 });
    await UserModel.updateOne({ _id: pm.id }, { $set: { active: false } });
    await expect(service.read(pm, "query-project", "query-designer-record")).rejects.toMatchObject({ status: 404 });
  });

  it("requires exact query evidence membership and project/entity identity before reading storage", async () => {
    await expect(service.evidence(designer, "query-project", "query-designer-record", "foreign-file")).rejects.toMatchObject({ status: 404 });
    await expect(service.evidence(designer, "query-project", "query-designer-record", "unlinked-file")).rejects.toMatchObject({ status: 404 });
    await ProjectManagerWorkflowQueryModel.updateOne({ _id: "query-designer-record" }, { $push: { evidenceIds: "vendor-file" } });
    await expect(service.evidence(designer, "query-project", "query-designer-record", "vendor-file")).rejects.toMatchObject({ status: 404 });
    expect(reads).toEqual([]);
    expect(await service.evidence(designer, "query-project", "query-designer-record", "query-file")).toMatchObject({ bytes: original });
    expect(reads).toEqual(["opaque-query-file"]);
  });

  it("rejects corrupted bytes even when the length matches and rechecks assignment after storage access", async () => {
    contents = Buffer.alloc(original.length, 65);
    await expect(service.evidence(designer, "query-project", "query-designer-record", "query-file")).rejects.toMatchObject({ status: 409 });
    contents = original;
    duringRead = async () => { await ProjectManagerWorkflowQueryModel.updateOne({ _id: "query-designer-record" }, { $set: { assignedToId: unrelated.id }, $inc: { version: 1 } }); };
    await expect(service.evidence(designer, "query-project", "query-designer-record", "query-file")).rejects.toMatchObject({ status: 404 });
  });

  it("returns only query-version changes in history and never serializes other queries", async () => {
    const record = await ProjectManagerWorkflowQueryModel.findById("query-designer-record").lean();
    for (const [index, version, action, reason] of [[1, 1, "create_query", "Initial query"], [2, 1, "save_checks", "Unrelated inspection note"], [3, 2, "act_query", "Clarification recorded"]] as const) {
      await ProjectManagerEventModel.create({ _id: `query-event-${index}`, projectId: "query-project", entityId: "query-project", family: "stage_workflow", actorId: pm.id, actorName: pm.name,
        idempotencyKey: `query-history-${index}`, digest: "a".repeat(64), action, reason, version: index, occurredAt: new Date(at.getTime() + index),
        result: { queries: [{ ...record, id: "query-designer-record", version }, { id: "private-query", version: 1, description: "OTHER RECIPIENT PRIVATE QUERY" }] } });
    }
    const result = await service.read(designer, "query-project", "query-designer-record");
    expect(result.history.map(event => event.action)).toEqual(["create_query", "act_query"]);
    expect(JSON.stringify(result)).not.toContain("OTHER RECIPIENT PRIVATE QUERY");
    expect(JSON.stringify(result)).not.toContain("Unrelated inspection note");
    expect(JSON.stringify(result)).not.toContain("opaque-");
  });
});
