import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaudeDraftOutput, ClaudeDraftPreview } from "../src/contracts/estimate-claude.js";
import { ApiError, errorHandler } from "../src/middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSubBasketModel as Group } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../src/models/AiEstimatorKnowledgeUom.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClaudeJobModel as Job } from "../src/models/EstimateClaudeJob.js";
import { LeadModel } from "../src/models/Lead.js";
import { UserModel } from "../src/models/User.js";
import { createEstimateClaudeRouter } from "../src/routes/estimate-claude.js";
import { createEstimatesRouter } from "../src/routes/estimates.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { estimateBriefService } from "../src/services/estimate-brief.service.js";
import { InvalidTokenError, type AuthService, type PublicUser } from "../src/services/auth.service.js";
import { createClaudeJobs, validateClaudeReview } from "../src/services/estimate-claude-jobs.js";
import type { generateClaudeDraft } from "../src/services/estimate-claude-provider.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const actor = (id: string, role: PublicUser["role"]): PublicUser => ({ id, role, name: id, email: id + "@example.test" });
const sales = actor("sales", "estimator_sales");
const users = [sales, actor("other", "estimator_sales"), actor("client", "client"), actor("designer", "designer"), actor("super", "super_admin")];
const auth: AuthService = {
  login: vi.fn(), signupClient: vi.fn(), authorization: vi.fn(),
  async authenticate(id) {
    const user = users.find(user => user.id === id);
    if (!user) throw new InvalidTokenError();
    return user;
  }
};
const path = "/api/v1/estimates/estimate/claude-drafts";
const headers = { Authorization: "Bearer sales" };
const mode = { pricingMode: "sub_vendor", modeTier: "signature" } as const;
const output: ClaudeDraftOutput = { suggestions: [{ roomId: "bedroom", mainLineId: "light", unit: "Nos",
  ...mode, quantity: null, basis: "manual", rationale: "Reading light" }], unknowns: [] };
const selection = { ...mode, index: 0, quantity: 2, basis: "manual" as const };
const command = (preview: ClaudeDraftPreview, key = "request") =>
  ({ fingerprint: preview.fingerprint, includePlan: false, idempotencyKey: key });
function setup(enabled = true) {
  const generate = vi.fn<typeof generateClaudeDraft>().mockResolvedValue(output);
  const open = vi.fn();
  const jobs = createClaudeJobs(enabled ? { apiKey: "synthetic-key" } : {}, { open }, generate);
  const app = express().use(express.json()).use("/api/v1", createEstimateClaudeRouter(auth, jobs)).use(errorHandler);
  return { app, jobs, generate, open };
}

function saveEstimateApp() {
  const leads = { get: async (_actor: PublicUser, id: string) => ({ id, ...await LeadModel.findById(id).lean() }) };
  const reviews = { currentSummaryForEstimate: async () => null, currentClientFeedbackForEstimate: async () => null };
  const router = createEstimatesRouter(auth, leads as unknown as Parameters<typeof createEstimatesRouter>[1],
    {} as Parameters<typeof createEstimatesRouter>[2], {} as Parameters<typeof createEstimatesRouter>[3],
    createAuditService(createMongoRepository()), {} as Parameters<typeof createEstimatesRouter>[5],
    {} as Parameters<typeof createEstimatesRouter>[6], reviews as unknown as Parameters<typeof createEstimatesRouter>[7],
    {} as Parameters<typeof createEstimatesRouter>[8]);
  return express().use(express.json()).use("/api/v1", router).use(errorHandler);
}
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let saveServer: Server;
beforeAll(async () => {
  replica = await startMongoReplicaSet("estimate-claude-jobs-regression");
  await Job.syncIndexes();
  // Send every version of the draft to the same listener, including consecutive rejected saves.
  saveServer = saveEstimateApp().listen(0, "127.0.0.1");
  await once(saveServer, "listening");
}, 120_000);
afterAll(async () => {
  if (saveServer?.listening) await new Promise<void>(resolve => saveServer.close(() => resolve()));
  await replica?.stop();
});
beforeEach(async () => {
  await replica.clear();
  await UserModel.insertMany(users.map(user => ({ _id: user.id, ...user, active: true, emailNormalized: user.email, passwordHash: "synthetic-only" })));
  await LeadModel.collection.insertOne({ _id: "lead" as never, ownerId: sales.id, projectId: null, stage: "new",
    clientName: "Synthetic Homeowner", clientEmail: "private@example.test", budgetMin: 300000, budgetMax: 600000 });
  await EstimateModel.collection.insertOne({ _id: "estimate" as never, leadId: "lead", ownerId: sales.id, version: 1, status: "draft",
    projectId: null, rooms: [{ id: "bedroom", typeId: "master", label: "Reading room", length: 25, width: 10, height: 10 }],
    selectedMainBasketIds: ["basket"], lineItems: [], subtotalPaise: 0, gstPaise: 0, totalPaise: 0 });
  await Basket.collection.insertOne({ _id: "basket" as never, name: "Works", status: "active", version: 1 });
  await Group.collection.insertOne({ _id: "group" as never, basketId: "basket", name: "Lighting", version: 1 });
  await Uom.collection.insertOne({ _id: "unit" as never, code: "NOS", name: "Nos", decimalScale: 0, version: 1, status: "active" });
  await MainLine.collection.insertOne({ _id: "light" as never, basketId: "basket", subBasketId: "group",
    name: "Bedside light", itemType: "main_line", status: "active", version: 1, activeRevisionId: "revision" });
  await Revision.collection.insertOne({ _id: "revision" as never, mainLineId: "light", status: "active", version: 1,
    completeness: { sections: [{ sectionKey: "overview", state: "complete" }, { sectionKey: "advanced", state: "complete" }] } });
  const common = { mainLineId: "light", revisionId: "revision", applicability: "configured", version: 1 };
  await Section.collection.insertMany([
    { _id: "overview" as never, ...common, sectionKey: "overview", payload: {
      uomId: "unit", applicableRoomCategories: ["bedroom"], applicableTiers: ["signature"] } },
    { _id: "rates" as never, ...common, sectionKey: "advanced", payload: {
      subVendorMarginBps: 2500, pmcMarginBps: 2000, modeCalculations: {
        sub_vendor: { baseRatePaise: 5000, lowQuantityLimit: "3", impactBps: 1000 },
        pmc: { baseRatePaise: 7000, lowQuantityLimit: "3", impactBps: 1000 }
      } } }
  ]);
});

async function ready(jobs: ReturnType<typeof createClaudeJobs>) {
  const preview = await jobs.preview(sales, "estimate");
  const job = await jobs.start(sales, "estimate", command(preview));
  await vi.waitFor(async () => expect((await jobs.status(sales, "estimate", job.id)).status).toBe("ready"), { timeout: 7000 });
  return { job, review: { fingerprint: preview.fingerprint, selections: [selection] } };
}

const reviewedLight = { source: "configuration", catalogueId: "light", roomId: "bedroom", roomName: "Reading room", mainBasketId: "basket",
  subBasketId: "group", mainLineId: "light", revisionId: "revision", uomId: "unit", quantity: 2, quantityBasis: "manual",
  included: true, rateSource: "configuration", ...mode, itemVersion: 1, revisionVersion: 1, ratePaise: 6667 };

describe("Sales draft generation and review", () => {
  it("rejects edited rooms at a fixed manual quantity but accepts reordered rooms, openings and equivalent defaults", async () => {
    const { jobs } = setup();
    const openings = [
      { id: "door", kind: "door", count: 1, width: 3, height: 7 },
      { id: "window", kind: "window", count: 2, width: 4, height: 4 }
    ];
    const bedroom = { id: "bedroom", typeId: "master", label: "Reading room", length: 25, width: 10, height: 10, openings };
    const kitchen = { id: "kitchen", typeId: "kitchen", label: "Kitchen" };
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $set: { rooms: [bedroom, kitchen] } });
    const original = await EstimateModel.findById("estimate").lean();
    const { job, review } = await ready(jobs);
    const save = (rooms: object[]) => request(saveServer).put("/api/v1/leads/lead/estimate").set(headers).send({
      expectedVersion: 1, propertyType: "apartment", rooms, selectedMainBasketIds: ["basket"],
      scopes: [], lineItems: [reviewedLight], claudeReview: { ...review, jobId: job.id }
    });
    for (const rooms of [
      [{ ...bedroom, length: 10, width: 25 }, kitchen],
      [{ ...bedroom, height: 11 }, kitchen],
      [{ ...bedroom, typeId: "guest" }, kitchen],
      [bedroom, { ...kitchen, label: "Different room" }],
      [{ ...bedroom, openings: [openings[0], { ...openings[1], count: 1 }] }, kitchen],
      [bedroom, { ...kitchen, id: "replacement" }],
      [bedroom], [bedroom, kitchen, { ...kitchen, id: "addition" }]
    ]) {
      const changed = await save(rooms);
      expect(changed.status, changed.text).toBe(409);
      expect(changed.body.error.code).toBe("CLAUDE_DRAFT_STALE");
    }
    await save([bedroom, kitchen, kitchen]).expect(400);
    expect(await EstimateModel.findById("estimate").lean()).toEqual(original);
    const saved = await save([{ ...kitchen, height: null, openings: [] },
      { ...bedroom, height: undefined, openings: [...openings].reverse(), icon: "bedroom" }]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ mainLineId: "light", quantity: 2, quantityBasis: "manual" });
  });

  it("revalidates selections during the normal estimate save and rejects changed rows, stale briefs and duplicate application", async () => {
    const { jobs } = setup();
    const save = (input: unknown) => request(saveServer).put("/api/v1/leads/lead/estimate").set(headers).send(input as object);
    const original = await EstimateModel.findById("estimate").lean();
    const { job, review } = await ready(jobs);
    const line = reviewedLight;
    const input = { expectedVersion: 1, propertyType: "apartment", rooms: original!.rooms, selectedMainBasketIds: ["basket"],
      scopes: [], lineItems: [line], claudeReview: { ...review, jobId: job.id } };
    const changed = await save({ ...input, lineItems: [{ ...line, quantity: 3 }] });
    expect(changed.status, changed.text).toBe(409);
    expect(changed.body.error.code).toBe("CLAUDE_SELECTION_CHANGED");
    expect(await EstimateModel.findById("estimate").lean()).toEqual(original);

    const brief = await estimateBriefService.read(sales, "estimate");
    const fields = { requirements: "Reading lights", designBrief: "Warm lighting", preferences: "", constraints: "",
      inclusions: "", exclusions: "", notes: "" };
    await estimateBriefService.save(sales, "estimate", { ...fields, rooms: [{ ...fields, roomId: "bedroom" }],
      expectedEstimateVersion: 1, expectedVersion: 0, scopeFingerprint: brief.scopeFingerprint });
    const stale = await save(input);
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body.error.code).toBe("CLAUDE_DRAFT_STALE");
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ version: 1, status: "draft", lineItems: [] });

    const fresh = await jobs.preview(sales, "estimate");
    const next = await jobs.start(sales, "estimate", command(fresh, "after-brief-edit"));
    await vi.waitFor(async () => expect((await jobs.status(sales, "estimate", next.id)).status).toBe("ready"), { timeout: 7000 });
    const current = { ...input, claudeReview: { ...review, fingerprint: fresh.fingerprint, jobId: next.id } };
    const response = await save(current);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.data).toMatchObject({ status: "draft", version: 2, lineItems: [{
      mainLineId: "light", roomId: "bedroom", quantity: 2, quantityBasis: "manual", rateSource: "configuration",
      ratePaise: 6667, amountPaise: 14667 }] });
    await save(current).expect(409);
    expect((await EstimateModel.findById("estimate").lean())!.lineItems).toHaveLength(1);
  });

  it("allows a disabled preview, rejects unauthorized and disabled generation and does not call a provider", async () => {
    const { app, generate, open } = setup(false);
    await request(app).get(path + "/preview").set("Authorization", "Bearer unknown").expect(401);
    const preview = await request(app).get(path + "/preview").set(headers).expect(200);
    expect(preview.headers["cache-control"]).toContain("no-store");
    expect(preview.body.data.available).toBe(false);
    expect(JSON.stringify(preview.body.data)).not.toMatch(/Synthetic Homeowner|private@example|storageKey|baseRatePaise/);
    for (const id of ["super", "client", "designer"]) await request(app).get(path + "/preview").set("Authorization", "Bearer " + id).expect(403);
    await request(app).get(path + "/preview").set("Authorization", "Bearer other").expect(404);
    await request(app).post(path).set(headers).send(command(preview.body.data)).expect(409);
    await request(app).post(path).set(headers).send({ ...command(preview.body.data), prompt: "override" }).expect(400);
    expect(generate).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(await Job.countDocuments()).toBe(0);
  });

  it("accepts only current reviewed values and leaves the estimate untouched until an ordinary save", async () => {
    const { app, jobs, generate, open } = setup();
    const original = await EstimateModel.findById("estimate").lean();
    const preview = (await request(app).get(path + "/preview").set(headers).expect(200)).body.data;
    expect(preview).toMatchObject({ available: true, planAvailable: false, inputs: { candidates: [{ mainLineId: "light" }] } });
    await request(app).post(path).set(headers).send({ ...command(preview), includePlan: true }).expect(409);
    const { id } = (await request(app).post(path).set(headers).send(command(preview)).expect(200)).body.data;
    await vi.waitFor(async () => expect((await jobs.status(sales, "estimate", id)).status).toBe("ready"), { timeout: 7000 });
    const result = await request(app).get(path + "/" + id).set(headers).expect(200);
    expect(result.body.data.result).toEqual(output);
    const review = { fingerprint: preview.fingerprint, selections: [selection] };
    const validate = path + "/" + id + "/validate";
    await request(app).post(validate).set(headers).send({ ...review, selections: [{ ...selection, ratePaise: 5 }] }).expect(400);
    await request(app).post(validate).set(headers).send({ ...review, selections: [selection, selection] }).expect(422);
    await request(app).post(validate).set("Authorization", "Bearer other").send(review).expect(404);
    await request(app).post(validate).set(headers).send(review).expect(200, { data: { valid: true } });
    expect(await validateClaudeReview(sales, "estimate", id, review)).toMatchObject([{ roomId: "bedroom", mainLineId: "light", quantity: 2 }]);
    const replay = await jobs.start(sales, "estimate", command(preview));
    expect(replay.id).toBe(id);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    expect(JSON.stringify(await Job.findById(id).lean())).not.toMatch(/synthetic-key|private@example|Synthetic Homeowner|storageKey/);
    expect(await EstimateModel.findById("estimate").lean()).toEqual(original);
  });

  it("serializes simultaneous requests, cancels a pending result, and ignores a late provider response", async () => {
    const { app, jobs, generate } = setup();
    let release!: (output: ClaudeDraftOutput) => void;
    generate.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const preview = await jobs.preview(sales, "estimate");
    const start = () => jobs.start(sales, "estimate", command(preview));
    const [first, duplicate] = await Promise.all([start(), start()]);
    expect(duplicate.id).toBe(first.id);
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1), { timeout: 5000 });
    await expect(jobs.start(sales, "estimate", command(preview, "different"))).rejects.toMatchObject({ code: "CLAUDE_DRAFT_BUSY" });
    const cancel = path + "/" + first.id + "/cancel";
    await request(app).post(cancel).set("Authorization", "Bearer other").send({}).expect(404);
    await request(app).post(cancel).set(headers).send({}).expect(200);
    expect(generate.mock.calls[0]![1].signal.aborted).toBe(true);
    release(output);
    await request(app).post(cancel).set(headers).send({}).expect(200);
    const cancelled = await jobs.status(sales, "estimate", first.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.result).toBeUndefined();
    expect(await start()).toEqual(cancelled);
    expect(await Job.countDocuments()).toBe(1);
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ version: 1, lineItems: [] });
  });

  it.each(["room", "budget", "catalogue", "deleted", "ownership"])("blocks a previously ready job after changing %s", async change => {
    const { jobs } = setup();
    const { job, review } = await ready(jobs);
    if (change === "room") await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "rooms.0.length": 42 } });
    if (change === "budget") await LeadModel.updateOne({ _id: "lead" }, { $set: { budgetMin: 450000 } });
    if (change === "catalogue") await Revision.updateOne({ _id: "revision" }, { $inc: { version: 1 } });
    if (change === "deleted") await LeadModel.deleteOne({ _id: "lead" });
    if (change === "ownership") await LeadModel.updateOne({ _id: "lead" }, { $set: { ownerId: "other" } });
    const status = change === "deleted" || change === "ownership" ? 404 : 409;
    await expect(validateClaudeReview(sales, "estimate", job.id, review)).rejects.toMatchObject({ status });
    await expect(jobs.status(sales, "estimate", job.id)).rejects.toMatchObject({ status });
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ lineItems: [] });
  });

  it("only reports a known, safe failure category to Sales", async () => {
    const { jobs, generate } = setup();
    generate.mockRejectedValueOnce(new ApiError(503, "CLAUDE_DRAFT_ACCESS", "sensitive provider details"));
    const started = await jobs.start(sales, "estimate", command(await jobs.preview(sales, "estimate")));
    await vi.waitFor(async () => expect((await jobs.status(sales, "estimate", started.id)).status).toBe("failed"), { timeout: 7000 });
    const failed = await jobs.status(sales, "estimate", started.id);
    expect(failed.message).toContain("Claude denied access");
    expect(failed.message).not.toContain("sensitive provider details");
    expect(failed.result).toBeUndefined();
  });

  it("keeps the estimate editable after an unavailable provider without logging or returning its error", async () => {
    const { jobs, generate } = setup();
    generate.mockRejectedValueOnce(new Error("sensitive provider details"));
    const preview = await jobs.preview(sales, "estimate");
    const started = await jobs.start(sales, "estimate", command(preview));
    await vi.waitFor(async () => expect((await jobs.status(sales, "estimate", started.id)).status).toBe("failed"), { timeout: 7000 });
    const failed = await jobs.status(sales, "estimate", started.id);
    expect(failed.message).not.toContain("sensitive provider details");
    expect(failed.result).toBeUndefined();
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ status: "draft", version: 1, lineItems: [] });
  });
});
