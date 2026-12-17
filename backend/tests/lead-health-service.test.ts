import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp as createApplication } from "../src/app.js";
import type { HistoricalDeal, LeadHealth } from "../src/contracts/lead-health.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { AppRepository, LeadRecord } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createLeadHealthService, LEAD_HEALTH_SYSTEM_ACTOR_ID } from "../src/services/lead-health.service.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";

const SECRET = "lead-health-test-secret-with-enough-entropy";
/** Wednesday 16 Dec 2026, 12:00 in Asia/Kolkata. */
const NOW = "2026-12-16T06:30:00.000Z";
const NEXT_DAY = "2026-12-17T06:30:00.000Z";
const SALES_A = "user-estimator-sales";
const SALES_B = "second-sales";
const DESIGNER = "user-designer-kabir";

function leadFixture(id: string, ownerId: string, overrides: Partial<LeadRecord> = {}): LeadRecord {
  return {
    projectNumber: null, nativePlace: null, tentativeBudget: null, closureTentativeDate: null, category: null,
    languagesKnown: [], preferredLanguage: null,
    id, ownerId, projectId: null, clientName: `Client ${id}`, clientEmail: `${id}@example.test`, clientMobile: "9000000000",
    projectName: `Project ${id}`, location: "Pune", propertyType: "villa", budgetMin: null, budgetMax: null, source: "referral",
    stage: "new_lead", nextAction: "site visit", nextActionAt: "2026-12-18T10:00:00.000Z", builder: null, areaSqft: null,
    targetHandoverAt: null, notes: null, latestActivityAt: null,
    createdAt: "2026-12-01T06:30:00.000Z", updatedAt: "2026-12-01T06:30:00.000Z", ...overrides
  };
}
const storedHealth = (score: number): LeadHealth => ({ score, band: score >= 70 ? "green" : score >= 40 ? "amber" : "red",
  factors: { sla: 10, frequency: 5, interactionType: 0, progress: score - 15 }, bandSince: "2026-12-05T06:30:00.000Z",
  progressBasis: "default", calculatedAt: "2026-12-15T03:30:00.000Z" });

function setup(leads: LeadRecord[]) {
  const seed = structuredClone(demoSeedData);
  const sales = seed.users.find((user) => user.id === SALES_A)!;
  seed.users.push({ ...sales, id: SALES_B, name: "Second Sales", email: "second-sales@example.test", emailNormalized: "second-sales@example.test" });
  seed.leads = leads;
  seed.leadActivities = [];
  seed.leadStageTransitions = [];
  seed.historicalDeals = [];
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
  const bandAudits = async () => (await audits()).filter((event) => event.action === "lead_updated" && "healthBand" in event.newValues);
  const stored = async (leadId: string) => (await repository.findLeadById(leadId))?.health ?? null;
  const health = createLeadHealthService({ repository, audit: createAuditService(repository), clock, onReport: () => {} });
  return { seed, repository, app, clock, setNow: (value: string) => { now = value; }, salesA, salesB, superAdmin, token, followUp, audits, bandAudits, stored, health };
}

/** A lead with a known stage date, so it scores from its first write. */
const dated = (id: string, ownerId = SALES_A, overrides: Partial<LeadRecord> = {}) =>
  leadFixture(id, ownerId, { stageEnteredAt: "2026-12-14T06:30:00.000Z", nextActionSource: "follow_up", ...overrides });
const call = { type: "call", outcome: "reached", nextActionType: "site_visit", nextActionDate: "2026-12-18", expectedStage: "new_lead" };
const computed = (score: number, band: string, factors: LeadHealth["factors"], at: string, bandSince = at) =>
  ({ score, band, factors, bandSince, progressBasis: "default", calculatedAt: at });

describe("lead health on lead writes", () => {
  it("stores a score when a lead is created, without a band-change audit row", async () => {
    const { app, salesA, stored, bandAudits } = setup([]);

    const response = await request(app).post("/api/v1/leads").set("Authorization", salesA).send({
      clientName: "Asha Rao", clientEmail: "asha@example.test", clientMobile: "9999999999", projectName: "Aurora", location: "Pune",
      propertyType: "villa", source: "referral", nextAction: "site visit", nextActionAt: "2026-12-18T10:00:00.000Z"
    }).expect(201);

    // First-call window still open (10), nothing due (20), no need yet (25), no contact (0), day 0 in stage (25).
    const expected = computed(80, "green", { sla: 30, frequency: 25, interactionType: 0, progress: 25 }, NOW);
    expect(response.body.data.health).toEqual(expected);
    expect(await stored(response.body.data.id)).toEqual(expected);
    expect(await bandAudits()).toEqual([]);
  });

  it("updates the stored score with a follow-up and with a stage change, auditing only the band change", async () => {
    const { salesA, followUp, stored, bandAudits, setNow } = setup([dated("lead-a")]);

    const first = await followUp("lead-a", salesA, call).expect(201);
    // No first call in time (0) + nothing due (20); 1 of 2 weekly touches (12.5); reached call (14); 2 days of 2 (25).
    const afterCall = computed(72, "green", { sla: 20, frequency: 12.5, interactionType: 14, progress: 25 }, NOW);
    expect(first.body.data.lead.health).toEqual(afterCall);
    expect(await stored("lead-a")).toEqual(afterCall);
    expect(await bandAudits()).toEqual([expect.objectContaining({ actorId: SALES_A, entityType: "lead", entityId: "lead-a",
      oldValues: { healthBand: null }, newValues: { healthBand: "green" } })]);

    setNow(NEXT_DAY);
    const second = await followUp("lead-a", salesA, { ...call, type: "site_visit", stage: "contacted", nextActionDate: "2026-12-19" }).expect(201);
    // The 18 Dec action was followed up early (20); 2 touches for a stage needing 1 (25); reached site visit (20); day 0 (25).
    const afterMove = computed(90, "green", { sla: 20, frequency: 25, interactionType: 20, progress: 25 }, NEXT_DAY, NOW);
    expect(second.body.data.lead).toMatchObject({ stage: "contacted", health: afterMove });
    expect(await stored("lead-a")).toEqual(afterMove);
    // Still Green: the recalculation wrote no second band row.
    expect(await bandAudits()).toHaveLength(1);
  });

  it("recalculates with a plain update that starts the estimate", async () => {
    const { app, salesA, stored } = setup([dated("lead-a", SALES_A, { health: storedHealth(20) })]);

    const response = await request(app).patch("/api/v1/leads/lead-a").set("Authorization", salesA).send({ stage: "estimate_in_progress" }).expect(200);

    // 15 days old with no follow-up: no first call (0) + nothing due (20), no touch (0), no contact (0), day 0 (25).
    const expected = computed(45, "amber", { sla: 20, frequency: 0, interactionType: 0, progress: 25 }, NOW);
    expect(response.body.data.health).toEqual(expected);
    expect(await stored("lead-a")).toEqual(expected);
  });

  it("leaves the old score untouched when a follow-up is rejected", async () => {
    const { salesA, followUp, stored, repository, setNow } = setup([dated("lead-a")]);
    await followUp("lead-a", salesA, call).expect(201);
    const before = await repository.findLeadById("lead-a");
    setNow(NEXT_DAY);

    const invalid = await followUp("lead-a", salesA, { ...call, nextActionDate: "2026-12-10" }).expect(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
    const stale = await followUp("lead-a", salesA, { ...call, expectedStage: "contacted" }).expect(409);
    expect(stale.body.error.code).toBe("LEAD_STAGE_CONFLICT");

    expect(await repository.findLeadById("lead-a")).toEqual(before);
    expect((await stored("lead-a"))?.calculatedAt).toBe(NOW);
  });

  it("scores older leads from creation when no stage date exists", async () => {
    const { app, salesA, repository, health, stored } = setup([leadFixture("lead-legacy", SALES_A)]);

    const detail = await request(app).get("/api/v1/leads/lead-legacy").set("Authorization", salesA).expect(200);
    expect(detail.body.data.health).toBeNull();
    expect(await health.recalculateAll()).toMatchObject({ leads: 1, failed: 0 });
    expect(await stored("lead-legacy")).toMatchObject({band: "red"});
    expect(await repository.listRedHealthLeads({})).toHaveLength(1);
  });

  it("removes the score in Nurture and restores it when the lead moves out", async () => {
    const { salesA, followUp, stored, bandAudits } = setup([dated("lead-a")]);
    await followUp("lead-a", salesA, call).expect(201);
    const nurture = { ...call, stage: "nurture", nextActionDate: "2026-12-22" };

    const missingReason = await followUp("lead-a", salesA, nurture).expect(400);
    expect(missingReason.body.error.fields).toHaveProperty("note");
    expect(await stored("lead-a")).toMatchObject({ score: 72 });

    const parked = await followUp("lead-a", salesA, { ...nurture, note: "Travelling until January" }).expect(201);
    expect(parked.body.data.lead).toMatchObject({ stage: "nurture", health: null });
    expect(await stored("lead-a")).toBeNull();

    const back = await followUp("lead-a", salesA, { ...call, expectedStage: "nurture", stage: "contacted", nextActionDate: "2026-12-19" }).expect(201);
    expect(back.body.data.lead).toMatchObject({ stage: "contacted", health: { band: "green", calculatedAt: NOW } });
    expect(await stored("lead-a")).toEqual(back.body.data.lead.health);
    expect((await bandAudits()).map((event) => [event.oldValues.healthBand, event.newValues.healthBand]).sort())
      .toEqual([["green", null], [null, "green"], [null, "green"]].sort());
  });

  it("removes the score when a lead is won or lost", async () => {
    const { salesA, followUp, stored } = setup([dated("lead-won", SALES_A, { health: storedHealth(82) }), dated("lead-lost", SALES_A, { health: storedHealth(20) })]);
    const closing = { type: "call", outcome: "reached", expectedStage: "new_lead" };

    const won = await followUp("lead-won", salesA, { ...closing, stage: "won" }).expect(201);
    const lost = await followUp("lead-lost", salesA, { ...closing, stage: "lost", lostReason: "price_too_high", competitorName: "Acme" }).expect(201);

    expect(won.body.data.lead).toMatchObject({ stage: "won", health: null });
    expect(lost.body.data.lead).toMatchObject({ stage: "lost", health: null });
    expect(await stored("lead-won")).toBeNull();
    expect(await stored("lead-lost")).toBeNull();
  });
});

describe("daily lead health recalculation", () => {
  const leads = () => [
    dated("open-a", SALES_A, { updatedAt: "2026-12-03T06:30:00.000Z" }),
    dated("open-b", SALES_B, { stage: "negotiation", stageEnteredAt: "2026-11-16T06:30:00.000Z", health: storedHealth(82) }),
    leadFixture("legacy", SALES_A),
    dated("parked", SALES_A, { stage: "nurture" }),
    dated("closed-won", SALES_A, { stage: "won" }),
    dated("closed-lost", SALES_B, { stage: "lost", lostReason: "price_too_high" })
  ];

  it("scores every open lead, leaves closed and Nurture leads unscored, and is stable on a second run", async () => {
    const { health, repository, stored, bandAudits, setNow } = setup(leads());
    const all = async () => Object.fromEntries(await Promise.all(leads().map(async (lead) => [lead.id, await repository.findLeadById(lead.id)])));

    expect(await health.recalculateAll()).toEqual({ event: "lead_health_recalculation", startedAt: NOW, leads: 3, failed: 0 });

    // open-a: 0 + 20, no touch (0), no contact (0), 2 days of 2 (25).
    expect(await stored("open-a")).toEqual(computed(45, "amber", { sla: 20, frequency: 0, interactionType: 0, progress: 25 }, NOW));
    // open-b: 30 days in Negotiation against a 10-day target leaves no Progress points.
    expect(await stored("open-b")).toEqual(computed(20, "red", { sla: 20, frequency: 0, interactionType: 0, progress: 0 }, NOW));
    for (const id of ["parked", "closed-won", "closed-lost"]) expect(await stored(id)).toBeNull();
    // A pure recalculation does not make a lead look recently updated.
    expect((await repository.findLeadById("open-a"))?.updatedAt).toBe("2026-12-03T06:30:00.000Z");
    const firstRunAudits = await bandAudits();
    expect(firstRunAudits.map((event) => [event.actorId, event.entityId, event.oldValues.healthBand, event.newValues.healthBand]).sort()).toEqual([
      [LEAD_HEALTH_SYSTEM_ACTOR_ID, "legacy", null, "red"], [LEAD_HEALTH_SYSTEM_ACTOR_ID, "open-a", null, "amber"], [LEAD_HEALTH_SYSTEM_ACTOR_ID, "open-b", "green", "red"]
    ]);

    const afterFirst = await all();
    await health.recalculateAll();
    expect(await all()).toEqual(afterFirst);

    const later = "2026-12-16T06:31:00.000Z";
    setNow(later);
    await health.recalculateAll();
    const withoutTime = (records: Record<string, LeadRecord | null>) => JSON.parse(JSON.stringify(records, (key, value) => key === "calculatedAt" ? undefined : value));
    expect(withoutTime(await all())).toEqual(withoutTime(afterFirst));
    expect((await stored("open-a"))?.calculatedAt).toBe(later);
    expect(await bandAudits()).toHaveLength(firstRunAudits.length);
  });

  it("keeps going when one lead cannot be rescored", async () => {
    const { repository, clock } = setup(leads());
    const failing = new Proxy(repository, { get(target, property, receiver) {
      if (property !== "runInTransaction") return Reflect.get(target, property, receiver);
      return (operation: (tx: AppRepository) => Promise<unknown>) => target.runInTransaction((tx) => operation(new Proxy(tx, { get(inner, key, innerReceiver) {
        if (key !== "updateLead") return Reflect.get(inner, key, innerReceiver);
        return (id: string, change: object) => { if (id === "open-a") throw new Error("synthetic failure"); return inner.updateLead(id, change); };
      } })));
    } });
    const reports: unknown[] = [];
    const health = createLeadHealthService({ repository: failing, audit: createAuditService(repository), clock, onReport: (report) => reports.push(report) });

    const report = await health.recalculateAll();

    expect(report).toMatchObject({ leads: 3, failed: 1 });
    expect(reports).toEqual([report]);
    expect((await repository.findLeadById("open-a"))?.health ?? null).toBeNull();
    expect((await repository.findLeadById("open-b"))?.health).toMatchObject({ score: 20, band: "red" });
  });

  it("runs once per India day, from 09:00", async () => {
    const { health, repository, setNow } = setup(leads());
    const runs = vi.spyOn(repository, "listScoredStageLeadIds");

    setNow("2026-12-16T03:29:00.000Z"); // 08:59
    await health.tick();
    expect(runs).not.toHaveBeenCalled();
    setNow("2026-12-16T03:30:00.000Z"); // 09:00
    await health.tick();
    setNow("2026-12-16T12:00:00.000Z");
    await health.tick();
    expect(runs).toHaveBeenCalledOnce();
    setNow("2026-12-17T03:30:00.000Z");
    await health.tick();
    expect(runs).toHaveBeenCalledTimes(2);
  });
});

describe("lead list order", () => {
  const listed = () => [
    dated("green", SALES_A, { stage: "negotiation", health: storedHealth(82), updatedAt: "2026-12-10T00:00:00.000Z" }),
    dated("red", SALES_A, { stage: "contacted", health: storedHealth(20), updatedAt: "2026-12-01T00:00:00.000Z" }),
    dated("amber-old", SALES_A, { stage: "site_visit", health: storedHealth(55), updatedAt: "2026-12-02T00:00:00.000Z" }),
    dated("amber-new", SALES_A, { stage: "site_visit", health: storedHealth(55), updatedAt: "2026-12-09T00:00:00.000Z" }),
    leadFixture("unscored", SALES_A, { updatedAt: "2026-12-15T00:00:00.000Z" }),
    dated("nurture", SALES_A, { stage: "nurture", updatedAt: "2026-12-14T00:00:00.000Z" }),
    dated("won", SALES_A, { stage: "won", updatedAt: "2026-12-16T00:00:00.000Z" }),
    dated("lost", SALES_A, { stage: "lost", updatedAt: "2026-12-13T00:00:00.000Z" }),
    dated("other-red", SALES_B, { stage: "contacted", health: storedHealth(5), updatedAt: "2026-12-16T01:00:00.000Z" })
  ];
  const BY_HEALTH = ["red", "amber-new", "amber-old", "green", "unscored", "nurture", "won", "lost"];
  const BY_UPDATE = ["won", "unscored", "nurture", "lost", "green", "amber-new", "amber-old", "red"];

  it("defaults to lowest score first for Sales, stable across pages, still filtered, with the old order on request", async () => {
    const { app, salesA, salesB } = setup(listed());
    const ids = async (query: string, authorization = salesA) =>
      (await request(app).get(`/api/v1/leads?${query}`).set("Authorization", authorization).expect(200)).body.data.items.map((item: { id: string }) => item.id);

    expect(await ids("limit=20&offset=0")).toEqual(BY_HEALTH);
    expect(await ids("limit=20&offset=0&sort=health")).toEqual(BY_HEALTH);
    expect([...(await ids("limit=3&offset=0")), ...(await ids("limit=3&offset=3")), ...(await ids("limit=3&offset=6"))]).toEqual(BY_HEALTH);
    expect(await ids("limit=20&offset=0&stage=site_visit")).toEqual(["amber-new", "amber-old"]);
    expect(await ids("limit=20&offset=0&stage=nurture")).toEqual(["nurture"]);
    expect(await ids("limit=20&offset=0&search=Project%20red")).toEqual(["red"]);
    expect(await ids("limit=20&offset=0&sort=updated")).toEqual(BY_UPDATE);
    // Each Sales user lists only their own leads and their health.
    expect(await ids("limit=20&offset=0", salesB)).toEqual(["other-red"]);
    await request(app).get("/api/v1/leads?limit=20&offset=0&sort=score").set("Authorization", salesA).expect(400);
  });

  it("defaults to last update for Super Admin and orders every lead by health on request", async () => {
    const { app, superAdmin } = setup(listed());
    const ids = async (query: string) =>
      (await request(app).get(`/api/v1/leads?${query}`).set("Authorization", superAdmin).expect(200)).body.data.items.map((item: { id: string }) => item.id);

    expect(await ids("limit=20&offset=0")).toEqual(["other-red", ...BY_UPDATE]);
    expect(await ids("limit=20&offset=0&sort=health")).toEqual(["other-red", ...BY_HEALTH]);
  });
});

describe("lead health and benchmark reads", () => {
  const pastDeal = (id: string, outcome: "won" | "lost", days: number): HistoricalDeal => ({
    id, outcome, source: "Walk-in", budgetBand: null, propertyType: "3BHK",
    stageDates: { site_visit: "2026-06-01" }, closedDate: `2026-06-${String(1 + days).padStart(2, "0")}`,
    lostReason: outcome === "lost" ? "price_too_high" : null, dealValuePaise: null, enteredById: "user-super-admin",
    createdAt: NOW, updatedAt: NOW });
  const visit = () => dated("lead-visit", SALES_A, { stage: "site_visit", stageEnteredAt: "2026-12-06T06:30:00.000Z", health: storedHealth(55) });

  it("returns the comparison with the not-enough-deals state, then real figures from five won deals", async () => {
    const { app, salesA, repository, health, stored } = setup([visit()]);
    const benchmark = async () => (await request(app).get("/api/v1/leads/lead-visit").set("Authorization", salesA).expect(200)).body.data.benchmark;
    const add = (deal: HistoricalDeal) => repository.runInTransaction((tx) => tx.createHistoricalDeal(deal));

    expect(await benchmark()).toEqual({ stage: "site_visit", daysInStage: 10, wonMedianDays: null, wonSample: 0,
      lostMedianDays: null, lostSample: 0, minimumSample: 5, suggestion: null });

    for (const [index, days] of [2, 4, 4, 6].entries()) await add(pastDeal(`won-${index}`, "won", days));
    for (const [index, days] of [9, 20].entries()) await add(pastDeal(`lost-${index}`, "lost", days));
    expect(await benchmark()).toMatchObject({ wonMedianDays: null, wonSample: 4, lostMedianDays: null, lostSample: 2, suggestion: null });

    await add(pastDeal("won-4", "won", 8));
    // Won deals spent 2, 4, 4, 6 and 8 days in Site visit: median 4. Ten days is past the median + 3.
    expect(await benchmark()).toEqual({ stage: "site_visit", daysInStage: 10, wonMedianDays: 4, wonSample: 5,
      lostMedianDays: null, lostSample: 2, minimumSample: 5,
      suggestion: { rule: "site_visit_stalled", text: "Book a design meeting this week." } });

    // The stored score now measures Progress against that median: 10 days is past twice the 4-day median.
    await health.recalculateAll();
    expect(await stored("lead-visit")).toMatchObject({ progressBasis: "benchmark", factors: { progress: 0 } });
  });

  it("batches closed facts and latest replies for the Sales page while matching detail", async () => {
    const { app, salesA, repository } = setup(Array.from({ length: 12 }, (_, index) =>
      dated("sent-" + index, SALES_A, { stage: "estimate_sent", stageEnteredAt: "2026-12-11T06:30:00.000Z" })));
    const history = vi.spyOn(repository, "listClosedLeadsWithTransitions");
    const replies = vi.spyOn(repository, "listLastLeadReplies");
    const single = vi.spyOn(repository, "listLeadActivities");
    const list = await request(app).get("/api/v1/leads?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(history).toHaveBeenCalledTimes(1);
    expect(replies).toHaveBeenCalledTimes(1);
    expect(single).not.toHaveBeenCalled();
    const first = list.body.data.items[0];
    expect(first.benchmark.suggestion).toBeNull(); // stage entry alone is not a confirmed send
    const detail = await request(app).get("/api/v1/leads/" + first.id).set("Authorization", salesA).expect(200);
    expect(first.benchmark).toEqual(detail.body.data.benchmark);
  });

  it("returns health on the list, detail, update and follow-up reads of the owner and Super Admin", async () => {
    const { app, salesA, superAdmin } = setup([visit()]);
    const expected = storedHealth(55);

    for (const authorization of [salesA, superAdmin]) {
      const list = await request(app).get("/api/v1/leads?limit=20&offset=0").set("Authorization", authorization).expect(200);
      expect(list.body.data.items[0].health).toEqual(expected);
      const detail = await request(app).get("/api/v1/leads/lead-visit").set("Authorization", authorization).expect(200);
      expect(detail.body.data.health).toEqual(expected);
      expect(detail.body.data.benchmark).toMatchObject({ stage: "site_visit", daysInStage: 10 });
    }
    const patched = await request(app).patch("/api/v1/leads/lead-visit").set("Authorization", salesA).send({ decisionMakers: "Both partners" }).expect(200);
    expect(patched.body.data.health).toMatchObject({ score: expect.any(Number), calculatedAt: NOW });
  });

  it("returns no benchmark for Nurture, Won and Lost leads", async () => {
    const { app, salesA } = setup([dated("parked", SALES_A, { stage: "nurture" }), dated("won", SALES_A, { stage: "won" }), dated("lost", SALES_A, { stage: "lost" })]);

    for (const id of ["parked", "won", "lost"]) {
      const detail = await request(app).get(`/api/v1/leads/${id}`).set("Authorization", salesA).expect(200);
      expect(detail.body.data).toMatchObject({ health: null, benchmark: null });
    }
  });

  it("hides one Sales user's lead health from another", async () => {
    const { app, salesA, salesB } = setup([visit(), dated("lead-b", SALES_B, { health: storedHealth(20) })]);

    await request(app).get("/api/v1/leads/lead-b").set("Authorization", salesA).expect(404);
    await request(app).get("/api/v1/leads/lead-visit").set("Authorization", salesB).expect(404);
    const own = await request(app).get("/api/v1/leads/lead-b").set("Authorization", salesB).expect(200);
    expect(own.body.data.health).toEqual(storedHealth(20));
    const listA = await request(app).get("/api/v1/leads?limit=20&offset=0").set("Authorization", salesA).expect(200);
    expect(listA.body.data.items.map((item: { id: string }) => item.id)).toEqual(["lead-visit"]);
  });

  it("withholds health and the benchmark from an assigned Designer reading an approved lead", async () => {
    const fixture = setup([]);
    const project = fixture.seed.projects[0]!;
    const seed = structuredClone(fixture.seed);
    Object.assign(seed.projects[0]!, { estimationWorkflowVersion: 2, assignedDesignerIds: [DESIGNER] });
    seed.leads = [dated("lead-approved", SALES_A, { projectId: project.id, stage: "site_visit", health: storedHealth(55) })];
    const repository = createMemoryRepository(seed);
    vi.spyOn(repository, "findProjectEstimationContext").mockResolvedValue({ preApprovedAt: NOW } as never);
    const app = createApplication({ repository, auth: { jwtSecret: SECRET, jwtExpiresInSeconds: 900 }, clock: fixture.clock,
      developmentDemoAuthorization: developmentDemoAuthentication() });

    const designer = await request(app).get("/api/v1/leads/lead-approved").set("Authorization", fixture.token(DESIGNER, "designer")).expect(200);
    expect(designer.body.data).toMatchObject({ id: "lead-approved", health: null, benchmark: null, stageHistory: [] });
    const owner = await request(app).get("/api/v1/leads/lead-approved").set("Authorization", fixture.salesA).expect(200);
    expect(owner.body.data.health).toEqual(storedHealth(55));
    expect(owner.body.data.benchmark).toMatchObject({ stage: "site_visit" });
  });
});
