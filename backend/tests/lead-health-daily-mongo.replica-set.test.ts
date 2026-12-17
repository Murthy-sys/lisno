import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AuditEventModel } from "../src/models/AuditEvent.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadActivityModel } from "../src/models/LeadActivity.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { LEAD_HEALTH_SYSTEM_ACTOR_ID, createLeadHealthService } from "../src/services/lead-health.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const at = (india: string) => new Date(`${india}+05:30`);
const lead = (id: string, stage: string, extra: Record<string, unknown> = {}) => ({ _id: id, ownerId: "sales-a", projectId: null, clientName: id,
  clientEmail: `${id}@lead.test`, clientMobile: "9000000000", projectName: id, location: "", propertyType: "2BHK", source: "Website", stage,
  nextAction: "Call", nextActionAt: at("2026-12-18T00:00:00"), nextActionSource: "follow_up", stageEnteredAt: at("2026-12-10T12:00:00"),
  createdAt: at("2026-12-01T11:00:00"), updatedAt: at("2026-12-10T12:00:00"), ...extra });

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet(); await Promise.all([LeadModel.syncIndexes(), LeadActivityModel.syncIndexes()]); }, 120_000);
beforeEach(async () => {
  await replica.clear();
  await LeadModel.create([
    lead("active", "site_visit"), lead("silent", "negotiation", { stageEnteredAt: at("2026-10-01T12:00:00") }),
    lead("legacy", "contacted", { stageEnteredAt: null, nextActionSource: null }),
    lead("parked", "nurture"), lead("closed", "won")
  ], { timestamps: false });
  await LeadActivityModel.create([
    { _id: "a1", leadId: "active", actorId: "sales-a", type: "call", outcome: "reached", occurredAt: at("2026-12-01T12:00:00"), nextActionAt: at("2026-12-10T00:00:00") },
    { _id: "a2", leadId: "active", actorId: "sales-a", type: "site_visit", outcome: "reached", occurredAt: at("2026-12-10T12:00:00"), nextActionAt: at("2026-12-18T00:00:00") }
  ]);
});
afterAll(async () => replica.stop(), 60_000);

describe("Mongo daily lead health recalculation", () => {
  it("scores open leads, leaves parked and closed leads alone, and is stable on a second run", async () => {
    const repository = createMongoRepository();
    let now = at("2026-12-16T09:00:00");
    const service = createLeadHealthService({ repository, audit: createAuditService(repository), clock: () => now, onReport: () => {} });

    expect(await service.recalculateAll()).toMatchObject({ leads: 3, failed: 0 });
    const read = async () => Object.fromEntries((await LeadModel.find({}).lean()).map((document) => [String(document._id), document]));
    const first = await read();
    // SLA 10 + 20, one touch against a need of one, a site visit reached, five whole days against the default five.
    expect(first.active!.health).toMatchObject({ score: 100, band: "green", progressBasis: "default" });
    // No follow-ups and long past its stage target.
    expect(first.silent!.health).toMatchObject({ band: "red" });
    expect(first.legacy!.health).toMatchObject({ band: "red" });
    expect(first.parked!.health).toBeNull();
    expect(first.closed!.health).toBeNull();
    // A recalculation is not an edit.
    for (const id of ["active", "silent"]) expect(first[id]!.updatedAt).toEqual(at("2026-12-10T12:00:00"));
    const audits = await AuditEventModel.find({ action: "lead_updated" }).lean();
    expect(audits.map((event) => [event.entityId, event.actorId]).sort()).toEqual([["active", LEAD_HEALTH_SYSTEM_ACTOR_ID], ["legacy", LEAD_HEALTH_SYSTEM_ACTOR_ID], ["silent", LEAD_HEALTH_SYSTEM_ACTOR_ID]]);

    now = at("2026-12-16T09:05:00");
    await service.recalculateAll();
    const second = await read();
    for (const id of ["active", "silent"]) {
      expect(second[id]!.health).toMatchObject({ score: first[id]!.health.score, band: first[id]!.health.band, bandSince: first[id]!.health.bandSince });
      expect(second[id]!.health.calculatedAt).toEqual(now);
    }
    expect(await AuditEventModel.countDocuments({ action: "lead_updated" })).toBe(3);
  });

  it("scores existing leads when the service starts, before the daily hour", async () => {
    const repository = createMongoRepository();
    // 01:00 in India: the daily run is not due yet.
    const service = createLeadHealthService({ repository, audit: createAuditService(repository), clock: () => at("2026-12-17T01:00:00"), onReport: () => {} });
    service.start();
    try {
      await expect.poll(async () => (await LeadModel.findById("legacy").lean())?.health?.band, { timeout: 5_000 }).toBe("red");
      expect((await LeadModel.findById("active").lean())?.health?.band).toBe("green");
    } finally { service.stop(); }
  });
});
