import { completionStudy } from "../src/services/case-study-completion.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import sharp from "sharp";
import { CaseStudy } from "../src/models/CaseStudy.js";
import { UserModel } from "../src/models/User.js";
import { ProjectModel } from "../src/models/Project.js";
import { LeadModel } from "../src/models/Lead.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { emptyStudy, validationIssue, budgetBounds, studyReadiness } from "../src/domain/case-studies.js";
import { caseSuggestions, createCaseStudiesRouter } from "../src/routes/case-studies.js";
import type { AuthService } from "../src/services/auth.service.js";
import { errorHandler } from "../src/middleware/errors.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const files = new Map<string, Buffer>();
let sequence = 0;
const storage = {
  async save({ data }: { data: Buffer }) {
    const reference = String(++sequence);
    files.set(reference, data);
    return { reference };
  },
  async delete(ref: string) {
    files.delete(ref);
  },
  async read(ref: string) {
    return files.get(ref)!;
  },
};
const actors = ["pm", "pm2", "sales", "other", "admin", "client"].map((id, i) => ({
  _id: id,
  id,
  role: ["site_manager", "site_manager", "estimator_sales", "estimator_sales", "super_admin", "client"][i],
  active: true,
  name: id,
  email: id + "@example.invalid",
}));
const authService = {
  authenticate: async (id: string) => actors.find((a) => a.id === id),
} as unknown as AuthService;
const app = express();
app.use(
  express.json(),
  createCaseStudiesRouter({
    authService,
    audit: createAuditService(createMongoRepository()),
    storage,
    maxUploadBytes: 4096,
  }),
  errorHandler,
);
beforeAll(async () => {
  db = await startMongoReplicaSet();
  await CaseStudy.syncIndexes();
}, 120000);
afterAll(async () => db.stop());
beforeEach(async () => {
  await db.clear();
  files.clear();
  await UserModel.collection.insertMany(actors);
  await ProjectModel.collection.insertOne({
    _id: "p",
    programManagerId: "pm",
    name: "Private Home",
    status: "completed",
  });
  await LeadModel.collection.insertOne({
    _id: "l",
    ownerId: "sales",
    budgetBand: "15_20l",
    propertyType: "3BHK",
    builder: "Maple",
    location: "Pune",
  });
});
const draft = {
  ...emptyStudy,
  propertyType: "3BHK",
  builder: "Maple",
  area: 1234,
  tier: "Premium" as const,
  valuePaise: 120000000,
  scope: "Interior",
  plannedStart: "2025-01-01",
  actualStart: "2025-01-02",
  plannedEnd: "2025-05-01",
  actualEnd: "2025-05-01",
  quote: "Private quote",
  consent: "yes" as const,
};
const path = "/projects/p/case-study",
  lead = "/leads/l/case-studies";
const save = (version: number, ready = false) =>
  request(app)
    .put(path)
    .set("Authorization", "Bearer pm")
    .send({ ...draft, ready, version });
const get = (url: string, user = "sales") =>
  request(app)
    .get(url)
    .set("Authorization", "Bearer " + user);
it("validates readiness, chronology and exact paise boundaries", () => {
  expect(validationIssue({ ...draft, ready: true }, false, "2025-06-01")).toBeTruthy();
  expect(validationIssue({ ...draft, actualEnd: "2024-12-31" }, true, "2025-06-01")).toBeTruthy();
  expect(budgetBounds({ budgetBand: "15_20l" })).toEqual({ min: 120000000, max: 240000000 });
});
it("enforces assignment, optimistic concurrency, safe replacement, consent and private images", async () => {
  await get(path, "pm2").expect(404);
  await get(lead, "other").expect(404);
  await get("/case-studies", "sales").expect(403);
  await save(0, true).expect(400);
  const writes = await Promise.all([save(0), save(0)]);
  expect(writes.map((x) => x.status).sort()).toEqual([200, 409]);
  const photo = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } })
    .png()
    .toBuffer();
  const upload = (side: string, version: number, data = photo) =>
    request(app)
      .put(path + "/" + side + "?version=" + version)
      .set("Authorization", "Bearer pm")
      .attach("file", data, "example.png");
  expect((await upload("before", 1, Buffer.from("invalid"))).status).toBeGreaterThanOrEqual(400);
  await upload("before", 1).expect(200);
  await upload("after", 2).expect(200);
  await upload("before", 1).expect(409);
  expect(files.size).toBe(2);
  await upload("before", 3).expect(200);
  expect(files.size).toBe(2);
  expect((await get(lead)).body.data.items).toEqual([]);
  const item = (await save(4, true).expect(200)).body.data;
  const photoPath = "/case-studies/" + item.id + "/photos/before?leadId=l";
  await get(photoPath, "other").expect(404);
  await get(photoPath).expect(404);
  await request(app).put(lead).set("Authorization", "Bearer sales").send({ version: 0, tier: "Premium" }).expect(200);
  await get(photoPath).expect(200);
  const result = (await get(lead)).body.data.items;
  expect(result).toHaveLength(1);
  expect(JSON.stringify(result)).not.toMatch(/Private|Maple|projectId|storageKey/);
  expect((await get("/case-studies?q=Private&state=ready", "admin").expect(200)).body.data.items).toHaveLength(1);
  await request(app)
    .put(path)
    .set("Authorization", "Bearer pm")
    .send({ ...draft, version: 5, consent: "no", ready: true })
    .expect(200);
  await get(photoPath).expect(404);
  expect((await get(lead)).body.data.items).toEqual([]);
  expect(await AuditEventModel.countDocuments({ actorId: "pm" })).toBe(6);
});
it("returns a stable top three, excluding ineligible properties and projects", async () => {
  for (const [index, id] of ["z", "a", "b", "c", "d", "e", "f", "g", "h", "i"].entries()) {
    await ProjectModel.collection.insertOne({ _id: id, status: id === "g" ? "active" : "completed" });
    await CaseStudy.create({
      _id: id,
      projectId: id,
      version: 1,
      propertyKey: id === "i" ? "2bhk" : "3bhk",
      before: "before",
      after: "after",
      cityKey: id === "b" ? "delhi" : "pune",
      localityKey: ["b", "d"].includes(id) ? "west" : "east",
      builderKey: ["z", "b"].includes(id) ? "maple" : "other",
      details: {
        ...draft,
        ready: true,
        consent: id === "e" ? "unknown" : "yes",
        valuePaise: id === "z" ? 120000000 : id === "f" ? 240000001 : id === "h" ? 119999999 : 240000000,
        actualStart: "2023-11-14",
        actualEnd: index === 0 ? "2024-01-01" : "2025-01-01",
      },
    });
  }
  expect((await get(lead)).body.data.items.map((x: { id: string }) => x.id)).toEqual([]);
  await LeadModel.updateOne({ _id: "l" }, { $set: { cityName: "Pune" } });
  await request(app).put(lead).set("Authorization", "Bearer sales")
    .send({ version: 0, tier: "Premium", city: "Delhi", locality: "West" }).expect(400);
  const nearby = await request(app)
    .put(lead)
    .set("Authorization", "Bearer sales")
    .send({ version: 0, tier: "Premium", city: "Pune", locality: "South", nearby: ["West"] })
    .expect(200);
  expect(nearby.body.data.items.map((x: { id: string }) => x.id)).toEqual(["z", "d"]);
  expect(nearby.body.data.items.map((x: { proximity: string }) => x.proximity)).toEqual([
    "exact",
    "nearby",

  ]);
  const batch = await caseSuggestions(
    { id: "sales", name: "Test", email: "test@example.invalid", role: "estimator_sales" },
    ["l", "hidden"],
  );
  expect(batch.get("l")).toHaveLength(2);
  expect(batch.has("hidden")).toBe(false);
  const exact = await request(app).put(lead).set("Authorization", "Bearer sales")
    .send({ version: 1, tier: "Premium", city: "Pune", locality: "East", nearby: ["West"] }).expect(200);
  expect(exact.body.data.items.map((x: { id: string }) => x.id)).toEqual(["a", "c", "z"]);
  await CaseStudy.updateOne({ _id: "a" }, { $set: { "details.quote": "" } });
  expect((await get(lead)).body.data.items.map((x: { id: string }) => x.id)).toEqual(["c", "z", "d"]);
  await LeadModel.updateOne({ _id: "l" }, { $unset: { budgetBand: 1 } });
  expect((await get(lead)).body.data).toMatchObject({ budgetKnown: false, items: [] });
  await LeadModel.updateOne({ _id: "l" }, { $set: { budgetBand: "15_20l" } });
  const pref = await request(app)
    .put(lead)
    .set("Authorization", "Bearer sales")
    .send({ version: 2, tier: "Signature" })
    .expect(200);
  expect(pref.body.data.items).toEqual([]);
});

it("requires all evidence even when the stored Ready flag is true", () => {
  const row = { version: 1, before: "b", after: "a", details: { ...draft, ready: true } };
  const today = "2025-06-01";
  expect(studyReadiness({ ...row, after: "" }, today).missing).toContain("after photo");
  expect(studyReadiness({ ...row, details: { ...row.details, ready: false } }, today).ready).toBe(false);
  expect(studyReadiness({ ...row, details: { ...row.details, consent: "unknown" } }, today).ready).toBe(false);
  expect(studyReadiness({ ...row, details: { ...row.details, consent: "no" } }, today).ready).toBe(true);
});
it("retries closure after a concurrent PM photo replacement and sees the draft", async () => {
  await ProjectModel.updateOne({ _id: "p" }, { $set: { status: "active" } });
  await save(0).expect(200);
  const photo = await sharp({ create: { width: 10, height: 10, channels: 3, background: "blue" } })
    .png()
    .toBuffer();
  const upload = (side: string, v: number) =>
    request(app)
      .put(path + "/" + side + "?version=" + v)
      .set("Authorization", "Bearer pm")
      .attach("file", photo, "photo.png")
      .expect(200);
  await upload("before", 1);
  await upload("after", 2);
  await save(3, true).expect(200);
  let attempts = 0;
  const evidence = await ProjectModel.db.transaction(async (session) => {
    const current = await completionStudy("p", session, new Date());
    if (++attempts === 1) {
      expect(current.ready).toBe(true);
      await upload("after", 4);
    }
    if (current.ready)
      await ProjectModel.updateOne(
        { _id: "p" },
        { $set: { status: "completed", caseStudyVersion: current.version } },
        { session },
      );
    return current;
  });
  expect(evidence).toMatchObject({ ready: false, version: 5 });
  expect(await ProjectModel.findById("p").lean()).toMatchObject({ status: "active" });
});

it("locks accepted evidence while permitting consent withdrawal only", async () => {
  await save(0).expect(200);
  const photo = await sharp({ create: { width: 12, height: 12, channels: 3, background: "green" } })
    .png()
    .toBuffer();
  const upload = (side: string, version: number) =>
    request(app)
      .put(path + "/" + side + "?version=" + version)
      .set("Authorization", "Bearer pm")
      .attach("file", photo, "photo.png");
  await upload("before", 1).expect(200);
  await upload("after", 2).expect(200);
  await save(3, true).expect(200);
  const original = await CaseStudy.findOne({ projectId: "p" }).lean();
  await ProjectModel.updateOne({ _id: "p" }, { $set: { caseStudyVersion: 4 } });
  expect((await get(path, "pm")).body.data.locked).toBe(true);
  await upload("before", 4).expect(409);
  await save(4, false).expect(409);
  const withdraw = (scope: string) =>
    request(app)
      .put(path)
      .set("Authorization", "Bearer pm")
      .send({ ...draft, version: 4, ready: true, consent: "no", scope });
  await withdraw("modified").expect(409);
  await withdraw(draft.scope).expect(200);
  expect((await get(lead)).body.data.items).toEqual([]);
  await save(5, true).expect(409);
  await upload("after", 5).expect(409);
  expect(await CaseStudy.findOne({ projectId: "p" }).lean()).toMatchObject({
    version: 5,
    details: { consent: "no" },
    acceptedSnapshot: {
      version: 4,
      details: original!.details,
      before: original!.before,
      after: original!.after,
    },
  });
});
