import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { LeadRecord } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";
import { withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

const jwtSecret = "lead-intake-test-secret-at-least-32-characters";
// 11:30 on 16 Dec 2026 in Asia/Kolkata.
const NOW = "2026-12-16T06:00:00.000Z";
const SALES = "user-estimator-sales";
const OTHER_SALES = "second-sales";

const required = {
  clientName: "Synthetic Client", clientEmail: "intake-client@example.test", clientMobile: "9000000000",
  projectName: "Synthetic home", propertyType: "3BHK",
  leadTemperature: "warm", nextActionType: "site_visit", nextActionAt: "2026-12-18T10:30:00+05:30"
};
const siteScope = {
  siteAddress: "12 Synthetic Lane, Indiranagar", builder: "Synthetic Heights", areaSqft: 1450, possessionDate: "2027-03-31",
  roomsInScope: ["kitchen", "master_bedroom"], decisionMakers: "Mr Synthetic (owner), Mrs Synthetic",
  referredByName: "Referrer Synthetic", budgetBand: "20_30l"
};
const FREE_TEXT = [siteScope.siteAddress, siteScope.builder, siteScope.decisionMakers, siteScope.referredByName];

function bearer(id = SALES, role = "estimator_sales") {
  return `Bearer ${jwt.sign({ id, role }, jwtSecret, { expiresIn: 900 })}`;
}

function setup(extraLeads: LeadRecord[] = []) {
  const seed = withProjectInitiationDefault(demoSeedData);
  const sales = seed.users.find(({ id }) => id === SALES)!;
  seed.users.push({ ...sales, id: OTHER_SALES, name: "Second Sales", email: "second-sales@example.test", emailNormalized: "second-sales@example.test" });
  seed.projects = []; seed.leads = extraLeads; seed.projectAccessGrants = []; seed.auditEvents = [];
  const repository = createMemoryRepository(seed);
  let now = NOW;
  const clock = () => new Date(now);
  const app = createApp({ repository, auth: { jwtSecret, jwtExpiresInSeconds: 900 }, clock, developmentDemoAuthorization: developmentDemoAuthentication() });
  const admin = seed.users.find(({ role }) => role === "admin")!;
  const superAdmin = seed.users.find(({ role }) => role === "super_admin")!;
  const counts = async () => ({
    leads: (await repository.pageAllLeads({}, { limit: 100, offset: 0 })).total,
    audits: (await repository.listAuditEvents({})).length
  });
  return { seed, repository, app, clock, counts, setNow: (value: string) => { now = value; },
    adminToken: bearer(admin.id, "admin"), superAdminToken: bearer(superAdmin.id, "super_admin"), admin, superAdmin };
}

const initiate = (app: ReturnType<typeof setup>["app"], body: object, token = bearer()) =>
  request(app).post("/api/v1/admin/projects").set("Authorization", token).send(body);

function legacyLead(overrides: Partial<LeadRecord> = {}): LeadRecord {
  return { id: "lead-older", projectId: null, ownerId: SALES, clientName: "Older Client", clientEmail: "older@example.test", clientMobile: "9000000001",
    projectName: "Older home", location: "Pune", propertyType: "2BHK", budgetMin: null, budgetMax: null, source: "Walk-in", stage: "new_lead",
    nextAction: "Estimation", nextActionAt: "2026-12-17T00:00:00.000Z", builder: null, areaSqft: null, targetHandoverAt: null, notes: null,
    latestActivityAt: null, createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z", ...overrides };
}

describe("project initiation with site and scope values", () => {
  it("requires the lead temperature and the next action and creates nothing without them", async () => {
    const f = setup();
    const before = await f.counts();
    const { leadTemperature: _temperature, nextActionType: _type, ...withoutRequired } = required;
    const response = await initiate(f.app, withoutRequired).expect(400);
    expect(response.body.error).toMatchObject({ code: "VALIDATION_ERROR",
      fields: { leadTemperature: "Choose the lead temperature.", nextActionType: "Choose the next action." } });
    expect(await f.counts()).toEqual(before);
  });

  it.each([
    ["areaSqft", { areaSqft: 99 }], ["areaSqft", { areaSqft: 50_001 }], ["areaSqft", { areaSqft: 1200.5 }],
    ["possessionDate", { possessionDate: "2027-02-30" }], ["possessionDate", { possessionDate: "31-03-2027" }],
    ["roomsInScope", { roomsInScope: ["garage"] }], ["roomsInScope", { roomsInScope: ["kitchen", "kitchen"] }],
    ["siteAddress", { siteAddress: "x".repeat(301) }], ["builder", { builder: "x".repeat(201) }],
    ["decisionMakers", { decisionMakers: "x".repeat(301) }], ["referredByName", { referredByName: "x".repeat(121) }],
    ["budgetBand", { budgetBand: "15-20" }], ["leadTemperature", { leadTemperature: "lukewarm" }],
    ["leadTemperature", { leadTemperature: null }], ["nextActionType", { nextActionType: "send_estimate" }],
    ["nextAction", { nextAction: "Estimation" }], ["floorPlan", { floorPlan: { storageKey: "forged" } }],
    // 15 Dec is yesterday in Asia/Kolkata; 24 Dec is eight days ahead.
    ["nextActionAt", { nextActionAt: "2026-12-15T23:00:00+05:30" }], ["nextActionAt", { nextActionAt: "2026-12-24T00:30:00+05:30" }]
  ])("rejects an invalid %s with a field message and creates nothing (%j)", async (field, change) => {
    const f = setup();
    const before = await f.counts();
    const response = await initiate(f.app, { ...required, ...siteScope, ...change }).expect(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.fields[field]).toEqual(expect.any(String));
    expect(await f.counts()).toEqual(before);
  });

  it("states which side of the next-action window was missed and accepts both edges", async () => {
    const f = setup();
    const past = await initiate(f.app, { ...required, nextActionAt: "2026-12-15T18:29:59.000Z" }).expect(400);
    expect(past.body.error.fields).toEqual({ nextActionAt: "The next action date cannot be in the past." });
    const late = await initiate(f.app, { ...required, nextActionAt: "2026-12-23T18:30:00.000Z" }).expect(400);
    expect(late.body.error.fields).toEqual({ nextActionAt: "The next action date must be within 7 days." });
    // Start of today and the last instant of today + 7 days in Asia/Kolkata.
    await initiate(f.app, { ...required, clientEmail: "edge-a@example.test", nextActionAt: "2026-12-15T18:30:00.000Z" }).expect(201);
    await initiate(f.app, { ...required, clientEmail: "edge-b@example.test", nextActionAt: "2026-12-23T18:29:59.000Z" }).expect(201);
  });

  it("validates again at the service boundary", async () => {
    const f = setup();
    const service = createAdminProjectService(f.repository, createAuditService(f.repository), f.clock);
    const actor = f.seed.users.find(({ id }) => id === SALES)!;
    const before = await f.counts();
    const cases: Array<[string, object]> = [
      ["leadTemperature", { leadTemperature: undefined }], ["nextActionType", { nextActionType: undefined }],
      ["nextAction", { nextAction: "Estimation" }], ["areaSqft", { areaSqft: 12.5 }], ["builder", { builder: "x".repeat(201) }],
      ["roomsInScope", { roomsInScope: ["garage"] }], ["nextActionAt", { nextActionAt: "2027-01-20T00:00:00.000Z" }]
    ];
    for (const [field, change] of cases) {
      await expect(service.initiate(actor, { ...required, ...change } as never)).rejects.toMatchObject({
        status: 400, code: "VALIDATION_ERROR", fields: { [field]: expect.any(String) } });
    }
    expect(await f.counts()).toEqual(before);
  });

  it("stores every value and returns it on the lead and on the Admin project read", async () => {
    const f = setup();
    const created = await initiate(f.app, { ...required, ...siteScope, tentativeBudget: "Around 25 lakh" }).expect(201);
    const expected = { siteAddress: siteScope.siteAddress, possessionDate: "2027-03-31", roomsInScope: ["kitchen", "master_bedroom"],
      decisionMakers: siteScope.decisionMakers, referredByName: siteScope.referredByName, leadTemperature: "warm", budgetBand: "20_30l",
      tentativeBudget: "Around 25 lakh", builder: "Synthetic Heights", areaSqft: 1450, floorPlan: null };
    expect(created.body.data).toMatchObject({ ...expected, lead: { stage: "new_lead", nextAction: "Site visit" } });
    const leadId = created.body.data.lead.id as string;

    const lead = await request(f.app).get(`/api/v1/leads/${leadId}`).set("Authorization", bearer()).expect(200);
    expect(lead.body.data).toMatchObject({ ...expected, nextAction: "Site visit", nextActionSource: "initiation", ownerId: SALES });
    const listed = await request(f.app).get("/api/v1/leads").set("Authorization", bearer()).expect(200);
    expect(listed.body.data.items).toEqual([expect.objectContaining({ id: leadId, ...expected })]);
    const project = await request(f.app).get(`/api/v1/admin/projects/${created.body.data.id}`).set("Authorization", f.superAdminToken).expect(200);
    expect(project.body.data).toMatchObject({ ...expected, lead: { id: leadId, nextAction: "Site visit" } });
  });

  it("reads a lead created with only the required values as not captured", async () => {
    const f = setup();
    const created = await initiate(f.app, required).expect(201);
    const empty = { siteAddress: null, possessionDate: null, roomsInScope: [], decisionMakers: null, referredByName: null,
      budgetBand: null, tentativeBudget: null, builder: null, areaSqft: null, floorPlan: null, leadTemperature: "warm" };
    expect(created.body.data).toMatchObject(empty);
    const lead = await request(f.app).get(`/api/v1/leads/${created.body.data.lead.id}`).set("Authorization", bearer()).expect(200);
    expect(lead.body.data).toMatchObject({ ...empty, nextAction: "Site visit" });
  });

  it("replays the same key and values and conflicts when any value changes", async () => {
    const f = setup();
    const body = { ...required, ...siteScope, initiationKey: "site-scope-retry-1" };
    const first = await initiate(f.app, body).expect(201);
    const after = await f.counts();
    // Room order and surrounding whitespace do not make a different request.
    const replay = await initiate(f.app, { ...body, roomsInScope: ["master_bedroom", "kitchen"], siteAddress: ` ${siteScope.siteAddress} ` }).expect(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    for (const changed of [{ siteAddress: "Another address" }, { builder: "Another builder" }, { areaSqft: 1451 }, { possessionDate: "2027-04-01" },
      { roomsInScope: ["kitchen"] }, { decisionMakers: "Someone else" }, { referredByName: null }, { leadTemperature: "hot" },
      { budgetBand: "30_50l" }, { nextActionType: "call" }, { nextActionAt: "2026-12-19T10:30:00+05:30" }]) {
      const conflict = await initiate(f.app, { ...body, ...changed }).expect(409);
      expect(conflict.body.error.code).toBe("INITIATION_KEY_REUSED");
    }
    expect(await f.counts()).toEqual(after);
    // A retry after the next-action date has passed still returns the project.
    f.setNow("2026-12-30T06:00:00.000Z");
    expect((await initiate(f.app, body).expect(201)).body.data.id).toBe(first.body.data.id);
    expect(await f.counts()).toEqual(after);
  });

  it("replays a receipt saved before site and scope only for a request that adds nothing but the temperature", async () => {
    const f = setup();
    const service = createAdminProjectService(f.repository, createAuditService(f.repository), f.clock);
    const actor = f.seed.users.find(({ id }) => id === SALES)!;
    const created = await service.initiate(actor, required as never);
    const fingerprint = (input: Record<string, unknown>) =>
      createHash("sha256").update(JSON.stringify(Object.keys(input).sort().map((key) => [key, input[key]]))).digest("hex");
    const { leadTemperature: _temperature, nextActionType: _type, ...identity } = required;
    const receipt = (initiationKey: string, body: Record<string, unknown>) => ({
      id: createHash("sha256").update(`${actor.id}:${initiationKey}`).digest("hex"), actorId: actor.id, projectId: created.id, fingerprint: fingerprint(body) });
    // The oldest receipts hashed the request as sent, with its free-text next action.
    await f.repository.runInTransaction(async (tx) => {
      await tx.createProjectInitiationReceipt(receipt("legacy-site-visit", { ...identity, nextAction: "Site visit" }));
      await tx.createProjectInitiationReceipt(receipt("legacy-estimation", { ...identity, nextAction: "Estimation" }));
    });
    const after = await f.counts();
    expect((await service.initiate(actor, { ...required, initiationKey: "legacy-site-visit" } as never)).id).toBe(created.id);
    for (const changed of [{ siteAddress: "Now with an address" }, { areaSqft: 900 }, { budgetBand: "10_15l" }, { nextActionType: "call" }, { projectName: "Changed" }]) {
      await expect(service.initiate(actor, { ...required, initiationKey: "legacy-site-visit", ...changed } as never)).rejects.toMatchObject({ code: "INITIATION_KEY_REUSED" });
    }
    // "Estimation" can no longer be chosen, so that receipt cannot be replayed.
    await expect(service.initiate(actor, { ...required, initiationKey: "legacy-estimation" } as never)).rejects.toMatchObject({ code: "INITIATION_KEY_REUSED" });
    expect(await f.counts()).toEqual(after);
  });

  it.each([
    ["Sales", () => bearer(), {}, SALES],
    ["Admin", (f: ReturnType<typeof setup>) => f.adminToken, { estimatorId: SALES }, SALES],
    ["Super Admin", (f: ReturnType<typeof setup>) => f.superAdminToken, {}, null]
  ] as const)("creates the lead with the values when %s initiates", async (_label, token, extra, ownerId) => {
    const f = setup();
    const created = await initiate(f.app, { ...required, ...siteScope, ...extra }, token(f)).expect(201);
    expect(await f.repository.findLeadById(created.body.data.lead.id)).toMatchObject({ ownerId, siteAddress: siteScope.siteAddress,
      builder: "Synthetic Heights", areaSqft: 1450, possessionDate: "2027-03-31", roomsInScope: ["kitchen", "master_bedroom"],
      decisionMakers: siteScope.decisionMakers, referredByName: siteScope.referredByName, leadTemperature: "warm", budgetBand: "20_30l",
      nextAction: "Site visit", nextActionSource: "initiation" });
    expect(created.body.data).toMatchObject({ siteAddress: siteScope.siteAddress, builder: "Synthetic Heights", leadTemperature: "warm" });
  });

  it("records creation in the audit trail by field name only", async () => {
    const f = setup();
    const created = await initiate(f.app, { ...required, ...siteScope }).expect(201);
    const audits = await f.repository.listAuditEvents({});
    expect(audits.find((row) => row.action === "lead_created")).toMatchObject({ entityId: created.body.data.lead.id,
      newValues: { capturedFields: ["siteAddress", "possessionDate", "roomsInScope", "decisionMakers", "referredByName", "budgetBand", "leadTemperature", "builder", "areaSqft"] } });
    const serialized = JSON.stringify(audits);
    for (const text of FREE_TEXT) expect(serialized).not.toContain(text);
  });
});

describe("PATCH /leads/:leadId site and scope values", () => {
  async function created(f: ReturnType<typeof setup>, body: object = { ...required, ...siteScope }) {
    const response = await initiate(f.app, body).expect(201);
    return response.body.data.lead.id as string;
  }
  const patch = (f: ReturnType<typeof setup>, leadId: string, body: object, token = bearer()) =>
    request(f.app).patch(`/api/v1/leads/${leadId}`).set("Authorization", token).send(body);

  it("sets every value and lists the changed fields in the audit row without their text", async () => {
    const f = setup();
    const leadId = await created(f, required);
    const response = await patch(f, leadId, { ...siteScope, leadTemperature: "hot" }).expect(200);
    expect(response.body.data).toMatchObject({ ...siteScope, leadTemperature: "hot", nextAction: "Site visit", floorPlan: null });
    const detail = await request(f.app).get(`/api/v1/leads/${leadId}`).set("Authorization", bearer()).expect(200);
    expect(detail.body.data).toMatchObject({ ...siteScope, leadTemperature: "hot" });
    const audits = await f.repository.listAuditEvents({});
    const updated = audits.filter((row) => row.action === "lead_updated");
    expect(updated).toHaveLength(1);
    expect(updated[0]!.newValues).toMatchObject({ changedFields: ["siteAddress", "builder", "areaSqft", "possessionDate", "roomsInScope",
      "decisionMakers", "referredByName", "leadTemperature", "budgetBand"] });
    const serialized = JSON.stringify(audits);
    for (const text of FREE_TEXT) expect(serialized).not.toContain(text);
  });

  it("names only the fields whose value actually changed", async () => {
    const f = setup();
    const leadId = await created(f);
    await patch(f, leadId, { siteAddress: siteScope.siteAddress, roomsInScope: ["kitchen"], budgetBand: "20_30l" }).expect(200);
    const updated = (await f.repository.listAuditEvents({})).filter((row) => row.action === "lead_updated");
    expect(updated[0]!.newValues).toMatchObject({ changedFields: ["roomsInScope"] });
  });

  it("clears every value with null except the temperature", async () => {
    const f = setup();
    const leadId = await created(f);
    const response = await patch(f, leadId, { siteAddress: null, builder: null, areaSqft: null, possessionDate: null, roomsInScope: null,
      decisionMakers: "  ", referredByName: null, budgetBand: null }).expect(200);
    expect(response.body.data).toMatchObject({ siteAddress: null, builder: null, areaSqft: null, possessionDate: null, roomsInScope: [],
      decisionMakers: null, referredByName: null, budgetBand: null, leadTemperature: "warm" });

    const refused = await patch(f, leadId, { leadTemperature: null }).expect(400);
    expect(refused.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { leadTemperature: expect.stringContaining("cannot be cleared") } });
    expect(await f.repository.findLeadById(leadId)).toMatchObject({ leadTemperature: "warm" });
  });

  it.each([
    ["areaSqft", { areaSqft: 99 }], ["areaSqft", { areaSqft: 100.5 }], ["builder", { builder: "x".repeat(201) }],
    ["siteAddress", { siteAddress: "x".repeat(301) }], ["possessionDate", { possessionDate: "2027-13-01" }],
    ["roomsInScope", { roomsInScope: ["kitchen", "kitchen"] }], ["roomsInScope", { roomsInScope: ["garage"] }],
    ["decisionMakers", { decisionMakers: "x".repeat(301) }], ["referredByName", { referredByName: "x".repeat(121) }],
    ["budgetBand", { budgetBand: "huge" }], ["leadTemperature", { leadTemperature: "boiling" }],
    ["floorPlan", { floorPlan: { storageKey: "forged", fileName: "plan.pdf", mimeType: "application/pdf", sizeBytes: 1 } }],
    ["floorPlan", { floorPlan: null }]
  ])("rejects an invalid %s and writes nothing (%j)", async (field, change) => {
    const f = setup();
    const leadId = await created(f);
    const before = { lead: await f.repository.findLeadById(leadId), audits: (await f.repository.listAuditEvents({})).length };
    const response = await patch(f, leadId, { siteAddress: "Valid companion change", ...change }).expect(400);
    expect(response.body.error.fields[field]).toEqual(expect.any(String));
    expect(await f.repository.findLeadById(leadId)).toEqual(before.lead);
    expect(await f.repository.listAuditEvents({})).toHaveLength(before.audits);
  });

  it("hides another Sales user's lead and still sends stage and next-action changes to a follow-up", async () => {
    const f = setup();
    const leadId = await created(f);
    const other = bearer(OTHER_SALES);
    await patch(f, leadId, { siteAddress: "Not mine" }, other).expect(404);
    await request(f.app).get(`/api/v1/leads/${leadId}`).set("Authorization", other).expect(404);
    await patch(f, leadId, { leadTemperature: "hot" }, f.adminToken).expect(403);
    await patch(f, leadId, { leadTemperature: "hot" }, f.superAdminToken).expect(403);
    for (const [field, change] of [["stage", { stage: "contacted" }], ["nextAction", { nextAction: "Call" }],
      ["nextActionAt", { nextActionAt: "2026-12-19T00:00:00.000Z" }]] as const) {
      const response = await patch(f, leadId, { siteAddress: "Sent together", ...change }).expect(409);
      expect(response.body.error).toMatchObject({ code: "LEAD_CHANGE_REQUIRES_FOLLOW_UP", fields: { [field]: expect.any(String) } });
    }
    expect(await f.repository.findLeadById(leadId)).toMatchObject({ siteAddress: siteScope.siteAddress, stage: "new_lead", leadTemperature: "warm" });
  });
});

describe("lead reads", () => {
  it("reads a lead saved before the site and scope values without error", async () => {
    const f = setup([legacyLead({ tentativeBudget: "Around 18 lakh" })]);
    const empty = { siteAddress: null, possessionDate: null, roomsInScope: [], decisionMakers: null, referredByName: null,
      leadTemperature: null, budgetBand: null, builder: null, areaSqft: null, floorPlan: null, tentativeBudget: "Around 18 lakh" };
    const detail = await request(f.app).get("/api/v1/leads/lead-older").set("Authorization", bearer()).expect(200);
    expect(detail.body.data).toMatchObject(empty);
    const listed = await request(f.app).get("/api/v1/leads").set("Authorization", bearer()).expect(200);
    expect(listed.body.data.items[0]).toMatchObject(empty);
    // An older lead can be completed, including its first temperature.
    const patched = await request(f.app).patch("/api/v1/leads/lead-older").set("Authorization", bearer()).send({ leadTemperature: "cold", areaSqft: 800 }).expect(200);
    expect(patched.body.data).toMatchObject({ leadTemperature: "cold", areaSqft: 800 });
  });

  it("returns the floor plan as a summary and never its storage reference", async () => {
    const floorPlan = { storageKey: "lead-floor-plans/opaque-reference-1", fileName: "plan.pdf", mimeType: "application/pdf" as const,
      sizeBytes: 2048, uploadedById: SALES, uploadedAt: "2026-12-10T09:00:00.000Z" };
    const summary = { fileName: "plan.pdf", mimeType: "application/pdf", sizeBytes: 2048, uploadedAt: "2026-12-10T09:00:00.000Z" };
    const f = setup();
    const created = await initiate(f.app, { ...required, ...siteScope }).expect(201);
    const leadId = created.body.data.lead.id as string;
    await f.repository.updateLead(leadId, { floorPlan });
    const sales = bearer();

    const bodies = [
      (await request(f.app).get("/api/v1/leads").set("Authorization", sales).expect(200)).body,
      (await request(f.app).get("/api/v1/leads").set("Authorization", f.superAdminToken).expect(200)).body,
      (await request(f.app).get(`/api/v1/leads/${leadId}`).set("Authorization", sales).expect(200)).body,
      (await request(f.app).get(`/api/v1/leads/${leadId}`).set("Authorization", f.superAdminToken).expect(200)).body,
      (await request(f.app).patch(`/api/v1/leads/${leadId}`).set("Authorization", sales).send({ budgetBand: "30_50l" }).expect(200)).body,
      (await request(f.app).post(`/api/v1/leads/${leadId}/activities`).set("Authorization", sales)
        .send({ type: "call", outcome: "reached", expectedStage: "new_lead", nextActionType: "call", nextActionDate: "2026-12-18" }).expect(201)).body,
      (await request(f.app).get(`/api/v1/admin/projects/${created.body.data.id}`).set("Authorization", f.superAdminToken).expect(200)).body,
      (await request(f.app).get("/api/v1/admin/projects").set("Authorization", f.superAdminToken).expect(200)).body
    ];
    for (const body of bodies) {
      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain("storageKey");
      expect(serialized).not.toContain("opaque-reference-1");
      expect(serialized).not.toContain("uploadedById");
    }
    expect(bodies[2].data.floorPlan).toEqual(summary);
    expect(bodies[4].data.floorPlan).toEqual(summary);
    expect(bodies[5].data.lead.floorPlan).toEqual(summary);
    expect(bodies[6].data.floorPlan).toEqual(summary);
    expect(bodies[0].data.items[0].floorPlan).toEqual(summary);
    // The reference itself is untouched by the plain update.
    expect((await f.repository.findLeadById(leadId))!.floorPlan).toEqual(floorPlan);
  });
});
