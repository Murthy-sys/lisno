import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AuditEventModel } from "../src/models/AuditEvent.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadActivityModel } from "../src/models/LeadActivity.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { createLeadService } from "../src/services/lead.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const NOW = new Date("2026-12-16T06:30:00.000Z");
const SALES = "sales-follow-up";
const actor = { id: SALES, role: "estimator_sales", name: SALES, email: `${SALES}@lead.test` } as unknown as PublicUser;
const body = { type: "call", outcome: "reached", expectedStage: "contacted", stage: "site_visit", nextActionType: "site_visit", nextActionDate: "2026-12-18" } as const;

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet();
  await Promise.all([LeadModel.syncIndexes(), LeadActivityModel.syncIndexes(), LeadStageTransitionModel.syncIndexes()]);
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  await UserModel.create({ _id: SALES, name: SALES, email: `${SALES}@lead.test`, emailNormalized: `${SALES}@lead.test`,
    passwordHash: "unused", role: "estimator_sales", active: true, accountKind: "standard" });
  await LeadModel.create({ _id: "lead-mongo", ownerId: SALES, projectId: null, clientName: "Client", clientEmail: "client@lead.test",
    clientMobile: "9000000000", projectName: "Mongo lead", location: "", propertyType: "2BHK", source: "Website", stage: "contacted",
    nextAction: "Estimation", nextActionAt: new Date("2026-12-10T18:30:00.000Z") });
});
afterAll(async () => replica.stop(), 60_000);

const service = () => { const repository = createMongoRepository(); return createLeadService(repository, createAuditService(repository), () => NOW); };
const counts = async () => ({
  activities: await LeadActivityModel.countDocuments({ leadId: "lead-mongo" }),
  transitions: await LeadStageTransitionModel.countDocuments({ leadId: "lead-mongo" }),
  audits: await AuditEventModel.countDocuments({ entityId: "lead-mongo" })
});

describe("Mongo lead follow-up write", () => {
  it("commits the follow-up, stage, transition and audit rows together", async () => {
    const result = await service().addActivity(actor, "lead-mongo", body);
    expect(result.lead).toMatchObject({ stage: "site_visit", nextAction: "Site visit", nextActionAt: "2026-12-17T18:30:00.000Z",
      nextActionSource: "follow_up", stageEnteredAt: NOW.toISOString() });
    expect(result.activity).toMatchObject({ stageBefore: "contacted", stageAfter: "site_visit", outcome: "reached" });
    // The follow-up gives the lead its first score in the same transaction, which adds the band-change audit row.
    expect(await counts()).toEqual({ activities: 1, transitions: 1, audits: 3 });
    expect(result.lead.health).toMatchObject({ band: expect.stringMatching(/^(green|amber|red)$/), calculatedAt: NOW.toISOString() });
    expect((await LeadModel.findById("lead-mongo").lean())?.health).toMatchObject({ score: result.lead.health!.score, band: result.lead.health!.band });
    const detail = await service().get(actor, "lead-mongo");
    expect(detail.stageHistory).toEqual([expect.objectContaining({ fromStage: "contacted", toStage: "site_visit", source: "follow_up", activityId: result.activity.id })]);
  });

  it("lets exactly one of two concurrent stage-changing follow-ups win", async () => {
    const results = await Promise.allSettled([service().addActivity(actor, "lead-mongo", body), service().addActivity(actor, "lead-mongo", { ...body, stage: "design_meeting", nextActionType: "design_meeting" })]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409, code: "LEAD_STAGE_CONFLICT" });
    expect(await counts()).toEqual({ activities: 1, transitions: 1, audits: 3 });
  });

  it("rolls everything back when a later write in the transaction fails", async () => {
    const before = await LeadModel.findById("lead-mongo").lean();
    const failure = vi.spyOn(LeadStageTransitionModel, "create").mockRejectedValueOnce(new Error("forced transition failure"));
    await expect(service().addActivity(actor, "lead-mongo", body)).rejects.toThrow();
    failure.mockRestore();
    expect(await counts()).toEqual({ activities: 0, transitions: 0, audits: 0 });
    expect(await LeadModel.findById("lead-mongo").lean()).toEqual(before);
  });

  it("rejects a stale expected stage without writing", async () => {
    await expect(service().addActivity(actor, "lead-mongo", { ...body, expectedStage: "new_lead" })).rejects.toMatchObject({ code: "LEAD_STAGE_CONFLICT" });
    expect(await counts()).toEqual({ activities: 0, transitions: 0, audits: 0 });
  });
});
