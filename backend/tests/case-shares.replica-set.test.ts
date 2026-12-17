import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, it, expect } from "vitest";
import sharp from "sharp";
import { createCaseSharesRouter } from "../src/routes/case-shares.js";
import { CaseStudy, CasePreference } from "../src/models/CaseStudy.js";
import { LeadModel } from "../src/models/Lead.js";
import { CaseShare, CaseShareOpen } from "../src/models/CaseShare.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { LeadActivityModel } from "../src/models/LeadActivity.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import type { AuthService } from "../src/services/auth.service.js";
import { errorHandler } from "../src/middleware/errors.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let now = new Date();
let image: Buffer;
const users = ["sales", "other", "client", "super_admin"].map((id, i) => ({
  _id: id,
  id,
  name: id,
  email: id + "@test.invalid",
  active: true,
  role: i < 2 ? "estimator_sales" : id,
}));
const authService = {
  authenticate: async (id: string) => users.find((u) => u.id === id),
} as unknown as AuthService;
const app = express();
app.use(
  express.json(),
  createCaseSharesRouter({
    signingKey: randomUUID(),
    authService,
    storage: { read: async () => image },
    audit: createAuditService(createMongoRepository()),
    clock: () => now,
  }),
  errorHandler,
);
const url = "/leads/lead/case-shares";
const send = (suffix: string, data: object, user = "sales") =>
  request(app)
    .post(url + suffix)
    .set("Authorization", "Bearer " + user)
    .send(data);
const view = (token: string, requestId = randomUUID()) =>
  request(app).post("/shared-studies/open").send({ token, requestId });
const payload = { studies: [{ id: "sample", version: 1 }], reviewed: true };
async function reviewed() {
  const { proof, previewedAt } = (await send("/preview", { ids: ["sample"] }).expect(200)).body.data;
  return { ...payload, proof, previewedAt };
}
async function issue() {
  return (await send("", await reviewed()).expect(200)).body.data;
}
beforeAll(async () => {
  db = await startMongoReplicaSet();
  image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } })
    .withMetadata()
    .jpeg()
    .toBuffer();
}, 120000);
afterAll(async () => db?.stop());
beforeEach(async () => {
  await db.clear();
  now = new Date("2026-12-18T10:00:00Z");
  await UserModel.collection.insertMany(users);
  await LeadModel.collection.insertOne({ _id: "lead", propertyType: "3BHK", ownerId: "sales", builder: "Maple", budgetBand: "15_20l" });
  await CasePreference.create({ _id: "lead", version: 1, tier: "Premium" });
  await ProjectModel.collection.insertOne({ _id: "private-project", name: "Client address", status: "completed" });
  await CaseStudy.create({
    _id: "sample",
    projectId: "private-project",
    version: 1,
    before: "private-file",
    after: "after-file",
    propertyKey: "3bhk",
    builderKey: "maple",
    localityKey: "",
    details: {
      propertyType: "3BHK",
      builder: "Maple",
      locality: "",
      area: 1234,
      tier: "Premium",
      valuePaise: 170000000,
      scope: "Kitchen at 12 Private Avenue, client@test.invalid",
      plannedStart: "2025-01-01",
      actualStart: "2025-01-02",
      plannedEnd: "2025-05-01",
      actualEnd: "2025-05-01",
      quote: "Confidential",
      consent: "yes",
      ready: true,
    },
  });
});
it("limits sharing to owners and explicitly reviewed eligible versions", async () => {
  for (const user of ["other", "client", "super_admin"])
    expect([403, 404]).toContain((await send("", payload, user)).status);
  await send("", payload).expect(400);
  const valid = await reviewed();
  await send("", { ...valid, reviewed: false }).expect(400);
  await send("", { ...valid, studies: [...payload.studies, ...payload.studies] }).expect(404);
  await send("", { ...valid, studies: [{ id: "sample", version: 2 }] }).expect(404);
  await send("/preview", { ids: ["sample"] }).expect(200);
  now = new Date(+now + 16 * 60000);
  await send("", valid).expect(404);
  expect(await CaseShareOpen.countDocuments()).toBe(0);
});
it("shows sanitized content, deduplicates retries, keeps passive opens separate and revokes access", async () => {
  const { id, token } = await issue();
  const row = await CaseShare.findById(id).select("+digest").lean();
  expect(JSON.stringify(row)).not.toContain(token);
  const nonce = randomUUID();
  const results = await Promise.all([view(token, nonce), view(token, nonce)]);
  for (const res of results) {
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.body.data.items[0]).toMatchObject({ scope: "Kitchen", band: "₹15–20 lakh" });
    expect(JSON.stringify(res.body)).not.toMatch(/Private|Confidential|Maple|170000000|private-file|client@test/);
    expect(
      (await sharp(Buffer.from(res.body.data.items[0].before.split(",")[1], "base64")).metadata()).exif,
    ).toBeUndefined();
  }
  const history = await request(app).get(url).set("Authorization", "Bearer sales").expect(200);
  expect(history.body.data.opens).toHaveLength(1);
  expect(history.text).not.toContain(token);
  expect(await LeadActivityModel.countDocuments()).toBe(0);
  await send("/" + id + "/revoke", {}).expect(200);
  await view(token).expect(404);
  expect(await CaseShareOpen.countDocuments()).toBe(1);
});
it("denies changed project, consent, study version, owner and expired or tampered links", async () => {
  const { token } = await issue();
  await view((token[0] === "a" ? "b" : "a") + token.slice(1)).expect(404);
  await ProjectModel.updateOne({}, { $set: { status: "active" } });
  await view(token).expect(404);
  await ProjectModel.updateOne({}, { $set: { status: "completed" } });
  for (const consent of ["no", "unknown"]) {
    await CaseStudy.updateOne({}, { $set: { "details.consent": consent } });
    await view(token).expect(404);
  }
  await CaseStudy.updateOne({}, { $set: { "details.consent": "yes", version: 2 } });
  await view(token).expect(404);
  await CaseStudy.updateOne({}, { $set: { version: 1 } });
  await LeadModel.updateOne({}, { $set: { ownerId: "other" } });
  await view(token).expect(404);
  await LeadModel.updateOne({}, { $set: { ownerId: "sales" } });
  now = new Date(+now + 7 * 86400000);
  await view(token).expect(404);
  expect(await CaseShareOpen.countDocuments()).toBe(0);
});


it("rechecks matching evidence after the Sales preview", async () => {
  const preview = await reviewed();
  await CasePreference.updateOne({ _id: "lead" }, { $set: { tier: "Functional" } });
  await send("", preview).expect(404);
  await send("/preview", { ids: ["sample"] }).expect(404);
  expect(await CaseShare.countDocuments()).toBe(0);
});
