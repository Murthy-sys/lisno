import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EstimateBrief, EstimateBriefFields, UpdateEstimateBrief } from "../src/contracts/estimate-brief.js";
import { errorHandler } from "../src/middleware/errors.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateBriefModel } from "../src/models/EstimateBrief.js";
import { EstimateRequirementModel } from "../src/models/EstimateRequirement.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { createEstimateBriefRouter } from "../src/routes/estimate-brief.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import { estimateBriefService as service, readEstimateDraftContext } from "../src/services/estimate-brief.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const actor = (id: string, role: PublicUser["role"]): PublicUser => ({ id, role, name: "Test " + id, email: id + "@example.test" });
const sales = actor("sales", "estimator_sales"), other = actor("other", "estimator_sales");
const users = [sales, other, actor("client", "client"), actor("designer", "designer"), actor("super", "super_admin")];
const auth = { authenticate: async (id: string) => users.find(user => user.id === id) } as AuthService;
const path = "/api/v1/estimates/estimate/brief";
const app = express().use(express.json()).use("/api/v1", createEstimateBriefRouter(auth)).use(errorHandler);
const headers = { Authorization: "Bearer sales" };
const fields: EstimateBriefFields = { requirements: "Reading corner", designBrief: "Keep circulation clear", notes: "",
  preferences: "Warm light", constraints: "Limited sockets", inclusions: "Desk", exclusions: "Cabinet" };
function update(brief: EstimateBrief): UpdateEstimateBrief {
  return { ...fields, expectedVersion: brief.version, expectedEstimateVersion: brief.estimateVersion,
    scopeFingerprint: brief.scopeFingerprint,
    rooms: brief.rooms.map(room => ({ roomId: room.roomId, ...fields, notes: "Finish " + room.roomId })) };
}

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("estimate-brief-regression");
  await Promise.all([UserModel, LeadModel, EstimateModel, EstimateBriefModel, ProjectModel, EstimateRequirementModel,
    AuditEventModel, AuthorizationCoordinationModel].map(model => model.syncIndexes()));
}, 120_000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear();
  await UserModel.insertMany(users.map(user => ({ _id: user.id, ...user, active: true, emailNormalized: user.email, passwordHash: "synthetic-only" })));
  await LeadModel.collection.insertOne({ _id: "lead" as never, ownerId: sales.id, projectId: null, stage: "new",
    budgetMin: 300000, budgetMax: 600000, floorPlan: { fileName: "Plan.pdf", mimeType: "application/pdf", sizeBytes: 100,
      uploadedAt: new Date(), storageKey: "private-first", uploadedById: sales.id } });
  await EstimateModel.collection.insertOne({ _id: "estimate" as never, leadId: "lead", ownerId: sales.id, version: 1,
    projectId: null, status: "draft", rooms: ["one", "two"].map(id => ({ id, label: "Bedroom", typeId: "bedroom" })),
    lineItems: [{ id: "work", roomId: "one", included: true, modeTier: "premium" }, { included: false, modeTier: "functional" }] });
});

describe("estimate documents and brief", () => {
  it("saves and reloads both same-name rooms before a project exists without touching commercial amounts or approval", async () => {
    const brief: EstimateBrief = (await request(app).get(path).set(headers).expect(200)).body.data;
    expect(brief).toMatchObject({ version: 0, requirements: "", budgetMin: 300000, budgetMax: 600000, tiers: ["premium"],
      floorPlan: { fileName: "Plan.pdf", sizeBytes: 100 }, rooms: [{ roomId: "one" }, { roomId: "two" }] });
    expect(JSON.stringify(brief)).not.toMatch(/storageKey|private-first|uploadedById/);
    const command = update(brief);
    const saved = (await request(app).put(path).set(headers).send({ ...command, rooms: command.rooms.reverse() }).expect(200)).body.data;
    expect(saved).toMatchObject({ version: 1, updatedBy: sales.name, updatedAt: expect.any(String), ...fields,
      rooms: [{ roomId: "one", notes: "Finish one" }, { roomId: "two", notes: "Finish two" }] });
    expect((await request(app).get(path).set(headers).expect(200)).body.data).toEqual(saved);
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ version: 1, status: "draft" });
    expect(await AuditEventModel.countDocuments({ action: "estimate.brief.updated" })).toBe(1);
    expect(JSON.stringify(await AuditEventModel.find().lean())).not.toMatch(/Reading corner|private-first/);
  });

  it("rejects stale edits after replacing a plan by a different file with the same name and byte count, then removing it", async () => {
    const first = await service.save(sales, "estimate", update(await service.read(sales, "estimate")));
    await LeadModel.updateOne({ _id: "lead" }, { $set: { "floorPlan.storageKey": "private-second" } });
    await expect(service.save(sales, "estimate", update(first))).rejects.toMatchObject({ code: "ESTIMATE_BRIEF_STALE" });
    const second = await readEstimateDraftContext(sales, "estimate");
    expect(second.brief.scopeFingerprint).not.toBe(first.scopeFingerprint);
    expect(JSON.stringify(second)).not.toMatch(/private-second|storageKey|uploadedById/);
    await LeadModel.updateOne({ _id: "lead" }, { $unset: { floorPlan: "" } });
    const last = await service.read(sales, "estimate");
    expect(last.floorPlan).toBeNull();
    expect(last.requirements).toBe(fields.requirements);
    expect(last.scopeFingerprint).not.toBe(second.brief.scopeFingerprint);
  });

  it("serializes concurrent writes, persists separate revisions, and rejects changed budget or room identity", async () => {
    const command = update(await service.read(sales, "estimate"));
    const results = await Promise.allSettled([service.save(sales, "estimate", command), service.save(sales, "estimate", command)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const current = update(await service.read(sales, "estimate"));
    await expect(service.save(sales, "estimate", { ...current, rooms: [] })).rejects.toMatchObject({ code: "ESTIMATE_BRIEF_STALE" });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { budgetMax: 750000 } });
    await expect(service.save(sales, "estimate", current)).rejects.toMatchObject({ code: "ESTIMATE_BRIEF_STALE" });
    const next = await service.save(sales, "estimate", update(await service.read(sales, "estimate")));
    expect(next.version).toBe(2);
    expect(await EstimateBriefModel.countDocuments()).toBe(2);
    expect(await AuditEventModel.countDocuments()).toBe(2);
  });

  it("rejects cross-owner, closed, private and non-Sales actions and all forged fields", async () => {
    const command = update(await service.read(sales, "estimate"));
    for (const id of ["client", "designer", "super"]) await request(app).get(path).set("Authorization", "Bearer " + id).expect(403);
    await request(app).get(path).set("Authorization", "Bearer other").expect(404);
    for (const value of [{ updatedBy: "forged" }, { floorPlan: null }, { requirements: "x".repeat(4001) },
      { rooms: [command.rooms[0], command.rooms[0]] }, { rooms: [{ ...command.rooms[0], constraints: "x".repeat(1001) }] }]) {
      await request(app).put(path).set(headers).send({ ...command, ...value }).expect(400);
    }
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { status: "sent_to_client" } });
    await request(app).put(path).set(headers).send(command).expect(409);
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $set: { status: "draft", designerDraftContext: { id: "private" } } });
    await request(app).get(path).set(headers).expect(404);
    expect(await EstimateBriefModel.countDocuments()).toBe(0);
  });

  it("keeps active client requests distinct and rejects reassignment or stale project requirements", async () => {
    await ProjectModel.collection.insertOne({ _id: "project" as never, assignedEstimatorId: sales.id, status: "active",
      estimationWorkflowVersion: 3, estimateRequirementsVersion: 2 });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectId: "project" } });
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $set: { projectId: "project",
      estimation: { phase: "pre", workflowVersion: 3, status: "draft", requirementsVersion: 2 } } });
    for (const id of ["request", "foreign"]) await EstimateRequirementModel.collection.insertOne({ _id: id as never,
      version: 2, projectId: "project", authorId: "client", idempotencyKey: id,
      estimateId: id === "request" ? null : "other", status: "open", mainBasketId: "painting", text: id });
    const brief = await service.read(sales, "estimate");
    expect(brief.clientRequests.map(row => row.text)).toEqual(["request"]);
    expect(brief.requirements).toBe("");
    expect((await service.save(sales, "estimate", update(brief))).clientRequests).toEqual(brief.clientRequests);
    await ProjectModel.updateOne({ _id: "project" }, { $inc: { estimateRequirementsVersion: 1 } });
    await expect(service.read(sales, "estimate")).rejects.toMatchObject({ code: "ESTIMATE_BRIEF_STALE" });
    await ProjectModel.updateOne({ _id: "project" }, { $set: { assignedEstimatorId: other.id } });
    await expect(service.read(sales, "estimate")).rejects.toMatchObject({ status: 404 });
  });
});
