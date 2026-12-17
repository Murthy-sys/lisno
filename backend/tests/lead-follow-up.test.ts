import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp as createApplication } from "../src/app.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { LeadRecord } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";

const SECRET = "lead-follow-up-test-secret-with-enough-entropy";
/** 12:00 on 16 Dec 2026 in Asia/Kolkata. */
const NOW = "2026-12-16T06:30:00.000Z";
const TODAY = "2026-12-16";
const SALES_A = "user-estimator-sales";
const SALES_B = "second-sales";
const CLIENT_SAID = "Wants a revised kitchen layout before deciding";
const COMPETITOR = "Rival Interiors Private Limited";

function leadFixture(id: string, ownerId: string, overrides: Partial<LeadRecord> = {}): LeadRecord {
  return {
    projectNumber: null, nativePlace: null, tentativeBudget: null, closureTentativeDate: null, category: null,
    languagesKnown: [], preferredLanguage: null,
    id, ownerId, projectId: null, clientName: `Client ${id}`, clientEmail: `${id}@example.test`, clientMobile: "9000000000",
    projectName: `Project ${id}`, location: "Pune", propertyType: "villa", budgetMin: null, budgetMax: null, source: "referral",
    stage: "new_lead", nextAction: "site visit", nextActionAt: "2026-12-10T10:00:00.000Z", builder: null, areaSqft: null,
    targetHandoverAt: null, notes: null, latestActivityAt: null,
    createdAt: "2026-12-01T06:30:00.000Z", updatedAt: "2026-12-01T06:30:00.000Z", ...overrides
  };
}

function setup() {
  const seed = structuredClone(demoSeedData);
  const sales = seed.users.find((user) => user.id === SALES_A)!;
  seed.users.push({ ...sales, id: SALES_B, name: "Second Sales", email: "second-sales@example.test", emailNormalized: "second-sales@example.test" });
  seed.leads = [leadFixture("lead-a", SALES_A), leadFixture("lead-b", SALES_B, { stage: "contacted" })];
  // A row saved before follow-ups: only type, note and occurredAt.
  seed.leadActivities = [{ id: "lead-activity-legacy", leadId: "lead-a", actorId: SALES_A, type: "note", note: "Older note",
    occurredAt: "2026-12-02T06:30:00.000Z", createdAt: "2026-12-02T06:30:00.000Z" }];
  seed.leadStageTransitions = [];
  seed.auditEvents = [];
  const repository = createMemoryRepository(seed);
  let now = NOW;
  const clock = () => new Date(now);
  const app = createApplication({ repository, auth: { jwtSecret: SECRET, jwtExpiresInSeconds: 900 }, clock,
    developmentDemoAuthorization: developmentDemoAuthentication() });
  const token = (id: string, role: string) => `Bearer ${jwt.sign({ id, role }, SECRET, { expiresIn: 900 })}`;
  const salesA = token(SALES_A, "estimator_sales");
  const salesB = token(SALES_B, "estimator_sales");
  const superAdmin = token("user-super-admin", "super_admin");
  const followUp = (leadId: string, authorization: string, body: object) =>
    request(app).post(`/api/v1/leads/${leadId}/activities`).set("Authorization", authorization).send(body);
  const audits = async () => (await repository.pageAuditEvents({}, { limit: 100, offset: 0 })).items;
  /** Everything a follow-up may write, for no-write assertions. */
  const written = async (leadId: string) => ({
    lead: await repository.findLeadById(leadId),
    activities: await repository.listLeadActivities(leadId),
    transitions: await repository.listLeadStageTransitions(leadId),
    audits: await audits()
  });
  return { seed, repository, app, clock, setNow: (value: string) => { now = value; }, salesA, salesB, superAdmin, followUp, audits, written,
    salesAName: sales.name };
}

const open = { type: "call", outcome: "reached", nextActionType: "site_visit", nextActionDate: "2026-12-18", expectedStage: "new_lead" };

describe("lead follow-up write", () => {
  it("saves a follow-up without a stage change and returns the activity and lead", async () => {
    const { app, salesA, followUp, repository, salesAName } = setup();

    const response = await followUp("lead-a", salesA, { ...open, note: `  ${CLIENT_SAID}  ` }).expect(201);

    expect(response.body.data.activity).toEqual({
      id: expect.stringMatching(/^lead-activity-/), leadId: "lead-a", actorId: SALES_A, actorName: salesAName, type: "call",
      outcome: "reached", note: CLIENT_SAID, nextActionType: "site_visit", nextActionAt: "2026-12-17T18:30:00.000Z",
      stageBefore: null, stageAfter: null, lostReason: null, competitorName: null, occurredAt: NOW, createdAt: NOW
    });
    expect(response.body.data.lead).toMatchObject({
      id: "lead-a", stage: "new_lead", nextAction: "Site visit", nextActionAt: "2026-12-17T18:30:00.000Z",
      nextActionSource: "follow_up", latestActivityAt: NOW, stageEnteredAt: null, lostReason: null, competitorName: null, updatedAt: NOW
    });
    expect(await repository.listLeadStageTransitions("lead-a")).toEqual([]);

    const listed = await request(app).get("/api/v1/leads/lead-a/activities?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listed.body.data.items[0]).toEqual(response.body.data.activity);
    expect(listed.body.data.pagination.total).toBe(2);
  });

  it("saves the stage, entry date, transition and both audit rows with a stage-changing follow-up", async () => {
    const { app, salesA, followUp, repository, audits, salesAName } = setup();

    const response = await followUp("lead-a", salesA, { ...open, type: "site_visit", stage: "contacted", note: CLIENT_SAID }).expect(201);
    const activityId = response.body.data.activity.id as string;

    expect(response.body.data.activity).toMatchObject({ stageBefore: "new_lead", stageAfter: "contacted" });
    expect(response.body.data.lead).toMatchObject({ stage: "contacted", stageEnteredAt: NOW, nextActionSource: "follow_up" });
    expect(await repository.listLeadStageTransitions("lead-a")).toEqual([{
      id: expect.stringMatching(/^lead-stage-/), leadId: "lead-a", fromStage: "new_lead", toStage: "contacted",
      occurredAt: NOW, actorId: SALES_A, source: "follow_up", activityId, createdAt: NOW
    }]);

    const detail = await request(app).get("/api/v1/leads/lead-a").set("Authorization", salesA).expect(200);
    expect(detail.body.data.stageHistory).toEqual([{
      id: expect.stringMatching(/^lead-stage-/), fromStage: "new_lead", toStage: "contacted", occurredAt: NOW,
      source: "follow_up", actorId: SALES_A, actorName: salesAName, activityId
    }]);

    const events = await audits();
    // The lead also gains its first score with this follow-up, which is a band change of its own.
    expect(events.map((event) => event.action).sort()).toEqual(["lead_activity_added", "lead_updated", "lead_updated"]);
    expect(events.find((event) => event.action === "lead_activity_added")).toMatchObject({
      actorId: SALES_A, entityId: "lead-a",
      newValues: { type: "site_visit", outcome: "reached", nextActionType: "site_visit", stageBefore: "new_lead", stageAfter: "contacted", lostReason: null }
    });
    expect(events.find((event) => event.action === "lead_updated" && "stage" in event.newValues)).toMatchObject({
      actorId: SALES_A, oldValues: { stage: "new_lead" }, newValues: { stage: "contacted" }
    });
    expect(events.find((event) => event.action === "lead_updated" && "healthBand" in event.newValues)).toMatchObject({
      actorId: SALES_A, entityId: "lead-a", oldValues: { healthBand: null }, newValues: { healthBand: expect.stringMatching(/^(green|amber|red)$/) }
    });
  });

  it.each([
    ["a missing type", { type: undefined }, "type"],
    ["a retired type", { type: "email" }, "type"],
    ["a missing outcome", { outcome: undefined }, "outcome"],
    ["a missing expected stage", { expectedStage: undefined }, "expectedStage"],
    ["an over-long client-said line", { note: "x".repeat(281) }, "note"],
    ["an invalid calendar date", { nextActionDate: "2026-02-30" }, "nextActionDate"],
    ["a client-supplied follow-up time", { occurredAt: NOW }, undefined],
    ["a missing next action", { nextActionType: undefined }, "nextActionType"],
    ["a missing next action date", { nextActionDate: undefined }, "nextActionDate"],
    ["a past next action date", { nextActionDate: "2026-12-15" }, "nextActionDate"],
    ["a next action date more than 7 days ahead", { nextActionDate: "2026-12-24" }, "nextActionDate"],
    ["a next action on a closing follow-up", { stage: "won" }, "nextActionType"],
    ["Lost without a reason", { stage: "lost", nextActionType: undefined, nextActionDate: undefined }, "lostReason"],
    ["a competitor loss without the competitor", { stage: "lost", nextActionType: undefined, nextActionDate: undefined, lostReason: "chose_competitor" }, "competitorName"],
    ["an Other loss without client said", { stage: "lost", nextActionType: undefined, nextActionDate: undefined, lostReason: "other" }, "note"],
    ["a lost reason on an open lead", { lostReason: "price_too_high" }, "lostReason"],
    ["a competitor on an open lead", { competitorName: COMPETITOR }, "competitorName"]
  ] as const)("rejects %s with a field message and writes nothing", async (_label, change, field) => {
    const { salesA, followUp, written } = setup();
    const before = await written("lead-a");

    const response = await followUp("lead-a", salesA, { ...open, ...change }).expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    if (field) expect(response.body.error.fields[field]).toEqual(expect.any(String));
    expect(await written("lead-a")).toEqual(before);
  });

  it("accepts the window edges: today and today + 7 days in Asia/Kolkata", async () => {
    const { salesA, followUp, setNow } = setup();
    await followUp("lead-a", salesA, { ...open, nextActionDate: TODAY }).expect(201);
    await followUp("lead-a", salesA, { ...open, nextActionDate: "2026-12-23" }).expect(201);
    // 00:15 on 17 Dec in India is still 16 Dec in UTC: the window follows the India date.
    setNow("2026-12-16T18:45:00.000Z");
    const rejected = await followUp("lead-a", salesA, { ...open, nextActionDate: TODAY }).expect(400);
    expect(rejected.body.error.fields.nextActionDate).toEqual(expect.any(String));
    await followUp("lead-a", salesA, { ...open, nextActionDate: "2026-12-24" }).expect(201);
  });

  it("closes a lead as Won or Lost without a next action and keeps the earlier next action", async () => {
    const { salesA, salesB, followUp } = setup();

    const won = await followUp("lead-a", salesA, { type: "meeting", outcome: "reached", stage: "won", expectedStage: "new_lead" }).expect(201);
    expect(won.body.data.activity).toMatchObject({ nextActionType: null, nextActionAt: null, stageAfter: "won" });
    expect(won.body.data.lead).toMatchObject({ stage: "won", nextAction: "site visit", lostReason: null });

    const lost = await followUp("lead-b", salesB, { type: "call", outcome: "not_interested", stage: "lost", expectedStage: "contacted",
      lostReason: "price_too_high", competitorName: COMPETITOR }).expect(201);
    expect(lost.body.data.lead).toMatchObject({ stage: "lost", lostReason: "price_too_high", competitorName: COMPETITOR, stageEnteredAt: NOW });
  });

  it("clears the lead's lost reason on reopening while the earlier follow-up keeps it", async () => {
    const { app, salesA, followUp, repository, audits, setNow } = setup();

    const lost = await followUp("lead-a", salesA, { type: "call", outcome: "not_interested", note: CLIENT_SAID, stage: "lost",
      expectedStage: "new_lead", lostReason: "chose_competitor", competitorName: ` ${COMPETITOR} ` }).expect(201);
    expect(lost.body.data.lead).toMatchObject({ stage: "lost", lostReason: "chose_competitor", competitorName: COMPETITOR });
    expect(lost.body.data.activity).toMatchObject({ lostReason: "chose_competitor", competitorName: COMPETITOR });

    setNow("2026-12-16T07:30:00.000Z");
    const reopened = await followUp("lead-a", salesA, { ...open, stage: "negotiation", expectedStage: "lost" }).expect(201);
    expect(reopened.body.data.lead).toMatchObject({ stage: "negotiation", lostReason: null, competitorName: null });
    expect(await repository.findLeadById("lead-a")).toMatchObject({ lostReason: null, competitorName: null });

    const listed = await request(app).get("/api/v1/leads/lead-a/activities?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listed.body.data.items.find((item: { id: string }) => item.id === lost.body.data.activity.id))
      .toMatchObject({ lostReason: "chose_competitor", competitorName: COMPETITOR, stageBefore: "new_lead", stageAfter: "lost" });
    expect((await repository.listLeadStageTransitions("lead-a")).map((row) => [row.fromStage, row.toStage, row.source]))
      .toEqual([["new_lead", "lost", "follow_up"], ["lost", "negotiation", "follow_up"]]);

    // Audit rows carry stable keys only, never the client-said line or the competitor name.
    const serialized = JSON.stringify(await audits());
    expect(serialized).toContain("chose_competitor");
    expect(serialized).not.toContain(CLIENT_SAID);
    expect(serialized).not.toContain(COMPETITOR);
  });

  it("rejects a stale expected stage with a conflict and writes nothing", async () => {
    const { salesA, followUp, written } = setup();
    await followUp("lead-a", salesA, { ...open, stage: "contacted" }).expect(201);
    const before = await written("lead-a");

    const response = await followUp("lead-a", salesA, { ...open, stage: "site_visit" }).expect(409);

    expect(response.body.error.code).toBe("LEAD_STAGE_CONFLICT");
    expect(await written("lead-a")).toEqual(before);
  });

  it("lets exactly one of two simultaneous stage changes succeed", async () => {
    const { salesA, followUp, repository } = setup();

    const responses = await Promise.all([
      followUp("lead-a", salesA, { ...open, stage: "contacted" }),
      followUp("lead-a", salesA, { ...open, stage: "site_visit" })
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(responses.find((response) => response.status === 409)!.body.error.code).toBe("LEAD_STAGE_CONFLICT");
    const winner = responses.find((response) => response.status === 201)!.body.data.lead.stage;
    expect((await repository.findLeadById("lead-a"))!.stage).toBe(winner);
    expect(await repository.listLeadStageTransitions("lead-a")).toHaveLength(1);
    expect((await repository.listLeadActivities("lead-a")).filter((row) => row.type !== "note")).toHaveLength(1);
  });
});

describe("plain lead update", () => {
  it.each([
    ["a Lost stage", { stage: "lost" }, "stage"],
    ["any other stage", { stage: "negotiation" }, "stage"],
    ["a next action date", { nextActionAt: "2026-12-20T10:00:00+05:30" }, "nextActionAt"],
    ["a next action label", { nextAction: "Call back" }, "nextAction"],
    ["a next action alongside an allowed field", { notes: "Prefers weekends", nextAction: "Call back" }, "nextAction"]
  ] as const)("rejects %s and changes nothing", async (_label, body, field) => {
    const { app, salesA, written } = setup();
    const before = await written("lead-a");

    const response = await request(app).patch("/api/v1/leads/lead-a").set("Authorization", salesA).send(body).expect(409);

    expect(response.body.error.code).toBe("LEAD_CHANGE_REQUIRES_FOLLOW_UP");
    expect(response.body.error.fields[field]).toEqual(expect.any(String));
    expect(await written("lead-a")).toEqual(before);
  });

  it("starts the estimate and records an estimate_started transition", async () => {
    const { app, salesA, repository } = setup();

    const response = await request(app).patch("/api/v1/leads/lead-a").set("Authorization", salesA)
      .send({ stage: "estimate_in_progress" }).expect(200);

    expect(response.body.data).toMatchObject({ stage: "estimate_in_progress", stageEnteredAt: NOW, nextAction: "site visit", nextActionSource: null });
    expect(await repository.listLeadStageTransitions("lead-a")).toEqual([{
      id: expect.stringMatching(/^lead-stage-/), leadId: "lead-a", fromStage: "new_lead", toStage: "estimate_in_progress",
      occurredAt: NOW, actorId: SALES_A, source: "estimate_started", activityId: null, createdAt: NOW
    }]);
    expect(await repository.listLeadActivities("lead-a")).toHaveLength(1);
  });

  it("treats the saved stage as no stage change and refuses start-estimate from a later stage", async () => {
    const { app, salesA, followUp, repository } = setup();

    const same = await request(app).patch("/api/v1/leads/lead-a").set("Authorization", salesA)
      .send({ stage: "new_lead", notes: "Prefers weekends" }).expect(200);
    expect(same.body.data).toMatchObject({ stage: "new_lead", stageEnteredAt: null, notes: "Prefers weekends" });
    expect(await repository.listLeadStageTransitions("lead-a")).toEqual([]);

    await followUp("lead-a", salesA, { ...open, stage: "negotiation" }).expect(201);
    const refused = await request(app).patch("/api/v1/leads/lead-a").set("Authorization", salesA)
      .send({ stage: "estimate_in_progress" }).expect(409);
    expect(refused.body.error.code).toBe("LEAD_CHANGE_REQUIRES_FOLLOW_UP");
    expect((await repository.findLeadById("lead-a"))!.stage).toBe("negotiation");
  });
});

describe("lead follow-up permissions", () => {
  it("hides another Sales user's lead on every read and write, in both directions", async () => {
    const { app, salesA, salesB, followUp, written } = setup();
    const cases = [
      { authorization: salesB, leadId: "lead-a", expectedStage: "new_lead" },
      { authorization: salesA, leadId: "lead-b", expectedStage: "contacted" }
    ];
    for (const { authorization, leadId, expectedStage } of cases) {
      const before = await written(leadId);
      await request(app).get(`/api/v1/leads/${leadId}`).set("Authorization", authorization).expect(404);
      await request(app).get(`/api/v1/leads/${leadId}/activities?limit=20&offset=0`).set("Authorization", authorization).expect(404);
      await followUp(leadId, authorization, { ...open, expectedStage }).expect(404);
      await followUp(leadId, authorization, { ...open, expectedStage: "won" }).expect(404);
      await request(app).patch(`/api/v1/leads/${leadId}`).set("Authorization", authorization).send({ stage: "estimate_in_progress" }).expect(404);
      expect(await written(leadId)).toEqual(before);
    }
    const listA = await request(app).get("/api/v1/leads?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listA.body.data.items.map((item: { id: string }) => item.id)).toEqual(["lead-a"]);
    await followUp("lead-b", salesB, { ...open, expectedStage: "contacted" }).expect(201);
  });

  it("lets Super Admin read follow-ups and stage history but not log one", async () => {
    const { app, salesA, superAdmin, followUp, written } = setup();
    await followUp("lead-a", salesA, { ...open, stage: "contacted" }).expect(201);
    const before = await written("lead-a");

    const listed = await request(app).get("/api/v1/leads/lead-a/activities?limit=20&offset=0").set("Authorization", superAdmin).expect(200);
    expect(listed.body.data.items).toHaveLength(2);
    const detail = await request(app).get("/api/v1/leads/lead-a").set("Authorization", superAdmin).expect(200);
    expect(detail.body.data.stageHistory).toHaveLength(1);

    await followUp("lead-a", superAdmin, { ...open, expectedStage: "contacted" }).expect(403);
    await request(app).patch("/api/v1/leads/lead-a").set("Authorization", superAdmin).send({ stage: "estimate_in_progress" }).expect(403);
    expect(await written("lead-a")).toEqual(before);
  });
});

describe("lead history reads", () => {
  it("lists a follow-up saved before this contract with the fields it has", async () => {
    const { app, salesA, salesAName } = setup();

    const listed = await request(app).get("/api/v1/leads/lead-a/activities?limit=20&offset=0").set("Authorization", salesA).expect(200);

    expect(listed.body.data.items).toEqual([{
      id: "lead-activity-legacy", leadId: "lead-a", actorId: SALES_A, actorName: salesAName, type: "note", note: "Older note",
      occurredAt: "2026-12-02T06:30:00.000Z", createdAt: "2026-12-02T06:30:00.000Z",
      outcome: null, nextActionType: null, nextActionAt: null, stageBefore: null, stageAfter: null, lostReason: null, competitorName: null
    }]);
    const detail = await request(app).get("/api/v1/leads/lead-a").set("Authorization", salesA).expect(200);
    expect(detail.body.data).toMatchObject({ stageEnteredAt: null, lostReason: null, competitorName: null, nextActionSource: null, stageHistory: [] });
  });

  it("gives a newly created lead an initiation transition, an entry date and stage history", async () => {
    const { app, salesA, repository, salesAName } = setup();

    const created = await request(app).post("/api/v1/leads").set("Authorization", salesA).send({
      clientName: "Asha Rao", clientEmail: "asha@example.test", clientMobile: "9999999999", projectName: "Aurora", location: "Pune",
      propertyType: "villa", source: "referral", nextAction: "Call", nextActionAt: "2026-12-18T10:00:00+05:30"
    }).expect(201);
    const id = created.body.data.id as string;

    expect(created.body.data).toMatchObject({ stage: "new_lead", stageEnteredAt: NOW, nextActionSource: "initiation", lostReason: null, competitorName: null });
    expect(await repository.listLeadStageTransitions(id)).toEqual([{
      id: expect.stringMatching(/^lead-stage-/), leadId: id, fromStage: null, toStage: "new_lead", occurredAt: NOW,
      actorId: SALES_A, source: "initiation", activityId: null, createdAt: NOW
    }]);
    const detail = await request(app).get(`/api/v1/leads/${id}`).set("Authorization", salesA).expect(200);
    expect(detail.body.data.stageHistory).toEqual([expect.objectContaining({
      fromStage: null, toStage: "new_lead", source: "initiation", actorId: SALES_A, actorName: salesAName, activityId: null
    })]);
    const listed = await request(app).get("/api/v1/leads?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listed.body.data.items.find((item: { id: string }) => item.id === id)).toMatchObject({ stageEnteredAt: NOW, nextActionSource: "initiation" });
  });

  it("reports a missing actor as a null name", async () => {
    const { app, salesA, seed } = setup();
    seed.leadActivities.push({ id: "lead-activity-orphan", leadId: "lead-a", actorId: "user-removed", type: "call", note: null,
      occurredAt: "2026-12-03T06:30:00.000Z", createdAt: "2026-12-03T06:30:00.000Z" });
    seed.leadStageTransitions = [{ id: "lead-stage-orphan", leadId: "lead-a", fromStage: null, toStage: "new_lead",
      occurredAt: "2026-12-01T06:30:00.000Z", actorId: "user-removed", source: "initiation", activityId: null, createdAt: "2026-12-01T06:30:00.000Z" }];
    const orphanApp = createApplication({ repository: createMemoryRepository(seed), auth: { jwtSecret: SECRET, jwtExpiresInSeconds: 900 },
      clock: () => new Date(NOW), developmentDemoAuthorization: developmentDemoAuthentication() });
    void app;

    const listed = await request(orphanApp).get("/api/v1/leads/lead-a/activities?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listed.body.data.items[0]).toMatchObject({ id: "lead-activity-orphan", actorName: null });
    const detail = await request(orphanApp).get("/api/v1/leads/lead-a").set("Authorization", salesA).expect(200);
    expect(detail.body.data.stageHistory).toEqual([expect.objectContaining({ actorId: "user-removed", actorName: null })]);
  });
});

describe("project initiation lead history", () => {
  it.each(["super_admin", "estimator_sales"] as const)("records the initiation transition under the %s initiator", async (role) => {
    const seed = structuredClone(demoSeedData);
    seed.projects = []; seed.leads = []; seed.projectAccessGrants = []; seed.auditEvents = [];
    const repository = createMemoryRepository(seed);
    const service = createAdminProjectService(repository, createAuditService(repository), () => new Date(NOW));
    const actor = seed.users.find((user) => user.role === role)!;

    const created = await service.initiate(actor, { clientName: "Synthetic client", clientEmail: `initiated-${role}@example.test`,
      clientMobile: "9000000000", projectName: "Initiated project", propertyType: "Apartment", leadTemperature: "warm", nextActionType: "site_visit", nextActionAt: "2026-12-20T00:00:00.000Z",
      initiationKey: `follow-up-${role}` });
    const leadId = created.lead!.id;

    expect(await repository.findLeadById(leadId)).toMatchObject({ stage: "new_lead", stageEnteredAt: NOW, nextActionSource: "initiation",
      lostReason: null, competitorName: null });
    expect(await repository.listLeadStageTransitions(leadId)).toEqual([{
      id: expect.stringMatching(/^lead-stage-/), leadId, fromStage: null, toStage: "new_lead", occurredAt: NOW,
      actorId: actor.id, source: "initiation", activityId: null, createdAt: NOW
    }]);
    // An idempotent replay does not write a second transition.
    await service.initiate(actor, { clientName: "Synthetic client", clientEmail: `initiated-${role}@example.test`,
      clientMobile: "9000000000", projectName: "Initiated project", propertyType: "Apartment", leadTemperature: "warm", nextActionType: "site_visit", nextActionAt: "2026-12-20T00:00:00.000Z",
      initiationKey: `follow-up-${role}` });
    expect(await repository.listLeadStageTransitions(leadId)).toHaveLength(1);
  });
});
