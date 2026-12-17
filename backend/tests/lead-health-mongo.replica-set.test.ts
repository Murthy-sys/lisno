import { LeadActivityModel } from "../src/models/LeadActivity.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { HistoricalDeal, LeadHealth } from "../src/contracts/lead-health.js";
import { HistoricalDealModel } from "../src/models/HistoricalDeal.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const health = (score: number): LeadHealth => ({ score, band: score >= 70 ? "green" : score >= 40 ? "amber" : "red",
  factors: { sla: 10, frequency: 5, interactionType: 0, progress: score - 15 }, bandSince: "2026-12-01T06:30:00.000Z",
  progressBasis: "default", calculatedAt: "2026-12-16T06:30:00.000Z" });
const lead = (id: string, stage: string, score: number | null, updatedAt: string, ownerId = "sales-a") => ({ _id: id, ownerId, projectId: null,
  clientName: `Client ${id}`, clientEmail: `${id}@lead.test`, clientMobile: "9000000000", projectName: `Project ${id}`, location: "", propertyType: "2BHK",
  source: "Website", stage, nextAction: "Call", nextActionAt: new Date("2026-12-18T18:30:00.000Z"), health: score === null ? null : health(score), createdAt: new Date("2026-11-20T00:00:00.000Z"), updatedAt: new Date(updatedAt) });

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet(); await Promise.all([LeadModel.syncIndexes(), HistoricalDealModel.syncIndexes()]); }, 120_000);
beforeEach(async () => {
  await replica.clear();
  await LeadModel.create([
    lead("green", "negotiation", 82, "2026-12-10T00:00:00.000Z"), lead("red", "contacted", 20, "2026-12-01T00:00:00.000Z"),
    lead("amber-old", "site_visit", 55, "2026-12-02T00:00:00.000Z"), lead("amber-new", "site_visit", 55, "2026-12-09T00:00:00.000Z"),
    lead("unscored", "new_lead", null, "2026-12-15T00:00:00.000Z"), lead("nurture", "nurture", null, "2026-12-14T00:00:00.000Z"),
    lead("won", "won", null, "2026-12-16T00:00:00.000Z"), lead("lost", "lost", null, "2026-12-13T00:00:00.000Z"),
    lead("other-red", "contacted", 5, "2026-12-16T00:00:00.000Z", "sales-b")
  ], { timestamps: false });
});
afterAll(async () => replica.stop(), 60_000);

describe("Mongo lead health", () => {
  it("returns the latest real reply per requested lead, excluding future touches and no answer", async () => {
    const repository = createMongoRepository();
    const touch = (leadId: string, day: number, outcome: string) => ({ _id: leadId + day, leadId, actorId: "sales-a",
      occurredAt: new Date(Date.UTC(2026, 11, day)), type: "call", outcome });
    await LeadActivityModel.insertMany([touch("red", 10, "reached"), touch("red", 11, "asked_for_time"),
      touch("red", 12, "no_answer"), touch("red", 15, "reached"), touch("green", 13, "no_answer"), touch("other-red", 10, "reached")]);
    const replies = await repository.listLastLeadReplies(["red", "green"], new Date("2026-12-14T00:00:00Z"));
    expect([...replies]).toEqual([["red", { occurredAt: "2026-12-11T00:00:00.000Z", outcome: "asked_for_time" }]]);
  });

  it("orders an owner's leads by health across pages and still filters", async () => {
    const repository = createMongoRepository();
    const ids = async (offset: number, limit: number, filters = {}) =>
      (await repository.pageLeadsForOwner("sales-a", { sort: "health", ...filters }, { offset, limit })).items.map((item) => item.id);
    const expected = ["red", "amber-new", "amber-old", "green", "unscored", "nurture", "won", "lost"];
    expect(await ids(0, 20)).toEqual(expected);
    expect([...(await ids(0, 3)), ...(await ids(3, 3)), ...(await ids(6, 3))]).toEqual(expected);
    expect(await ids(0, 20, { stage: "site_visit" })).toEqual(["amber-new", "amber-old"]);
    expect(await ids(0, 20, { search: "Project red" })).toEqual(["red"]);
    const byUpdate = (await repository.pageLeadsForOwner("sales-a", {}, { offset: 0, limit: 20 })).items.map((item) => item.id);
    expect(byUpdate[0]).toBe("won");
    expect((await repository.pageAllLeads({ sort: "health" }, { offset: 0, limit: 2 })).items.map((item) => item.id)).toEqual(["other-red", "red"]);
  });

  it("stores, clears and rolls back health with its lead write, and finds Red and scored leads", async () => {
    const repository = createMongoRepository();
    await expect(repository.runInTransaction(async (transaction) => { await transaction.updateLead("green", { health: health(10) }); throw new Error("abort"); })).rejects.toThrow("abort");
    expect((await repository.findLeadById("green"))?.health).toEqual(health(82));
    const rescored = await repository.runInTransaction((transaction) => transaction.updateLead("green", { health: health(10) }));
    expect(rescored.health).toEqual(health(10));
    // A recalculation is not an edit: the lead keeps its place in the "recently updated" order.
    expect(rescored.updatedAt).toBe("2026-12-10T00:00:00.000Z");
    expect((await repository.runInTransaction((transaction) => transaction.updateLead("green", {}))).updatedAt).toBe("2026-12-10T00:00:00.000Z");
    expect((await repository.runInTransaction((transaction) => transaction.updateLead("green", { notes: "edited" }))).updatedAt).not.toBe("2026-12-10T00:00:00.000Z");
    expect((await repository.listRedHealthLeads({})).map((item) => item.id)).toEqual(["other-red", "green", "red"]);
    expect((await repository.listRedHealthLeads({ ownerId: "sales-a" })).map((item) => item.id)).toEqual(["green", "red"]);
    expect((await repository.runInTransaction((transaction) => transaction.updateLead("green", { health: null }))).health).toBeNull();
    expect(await repository.listScoredStageLeadIds()).toEqual(["amber-new", "amber-old", "green", "other-red", "red", "unscored"]);
  });

  it("lists closed leads with their stage history only when they have one", async () => {
    await LeadStageTransitionModel.create([
      { _id: "t2", leadId: "won", fromStage: "new_lead", toStage: "won", occurredAt: new Date("2026-12-05T00:00:00.000Z"), actorId: "sales-a", source: "follow_up" },
      { _id: "t1", leadId: "won", fromStage: null, toStage: "new_lead", occurredAt: new Date("2026-12-01T00:00:00.000Z"), actorId: "sales-a", source: "initiation" },
      { _id: "t3", leadId: "red", fromStage: null, toStage: "contacted", occurredAt: new Date("2026-12-01T00:00:00.000Z"), actorId: "sales-a", source: "initiation" }
    ]);
    const closed = await createMongoRepository().listClosedLeadsWithTransitions();
    expect(closed.map((entry) => [entry.lead.id, entry.transitions.map((transition) => transition.id)])).toEqual([["won", ["t1", "t2"]]]);
  });

  it("creates, updates, lists and deletes past deals", async () => {
    const repository = createMongoRepository();
    const deal: HistoricalDeal = { id: "deal-1", outcome: "lost", source: "Walk-in", budgetBand: "20_30l", propertyType: "3BHK",
      stageDates: { new_lead: "2026-06-01", site_visit: "2026-06-04" }, closedDate: "2026-06-20", lostReason: "price_too_high", dealValuePaise: null,
      enteredById: "admin", createdAt: "2026-12-16T06:30:00.000Z", updatedAt: "2026-12-16T06:30:00.000Z" };
    expect(await repository.runInTransaction((transaction) => transaction.createHistoricalDeal(deal))).toEqual(deal);
    const updated = await repository.runInTransaction((transaction) => transaction.updateHistoricalDeal("deal-1",
      { outcome: "won", lostReason: null, dealValuePaise: 2_500_000_00, stageDates: { new_lead: "2026-06-01" }, updatedAt: "2026-12-17T06:30:00.000Z" }));
    expect(updated).toEqual({ ...deal, outcome: "won", lostReason: null, dealValuePaise: 2_500_000_00, stageDates: { new_lead: "2026-06-01" }, updatedAt: "2026-12-17T06:30:00.000Z" });
    expect(await repository.listHistoricalDeals()).toEqual([updated]);
    expect(await repository.findHistoricalDealById("deal-1")).toEqual(updated);
    await repository.runInTransaction((transaction) => transaction.deleteHistoricalDeal("deal-1"));
    expect(await repository.listHistoricalDeals()).toEqual([]);
    await expect(repository.runInTransaction((transaction) => transaction.deleteHistoricalDeal("deal-1"))).rejects.toThrow("not found");
  });
});
