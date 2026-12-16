import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { LeadModel } from "../src/models/Lead.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const floorPlan = { storageKey: "3f2c9d0e-aaaa-4bbb-8ccc-123456789abc.pdf", fileName: "plan.pdf", mimeType: "application/pdf" as const,
  sizeBytes: 2048, uploadedById: "sales-floor-plan", uploadedAt: "2026-12-17T06:30:00.000Z" };

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet(); await LeadModel.syncIndexes(); }, 120_000);
beforeEach(async () => {
  await replica.clear();
  await LeadModel.create({ _id: "lead-floor-plan", ownerId: "sales-floor-plan", projectId: null, clientName: "Client", clientEmail: "client@lead.test",
    clientMobile: "9000000000", projectName: "Floor plan lead", location: "", propertyType: "2BHK", source: "Website", stage: "contacted",
    nextAction: "Call", nextActionAt: new Date("2026-12-18T18:30:00.000Z") });
});
afterAll(async () => replica.stop(), 60_000);

describe("Mongo lead floor plan reference", () => {
  it("round-trips the reference through the repository and rolls back with its transaction", async () => {
    const repository = createMongoRepository();
    await expect(repository.runInTransaction(async (transaction) => {
      await transaction.updateLead("lead-floor-plan", { floorPlan });
      throw new Error("abort");
    })).rejects.toThrow("abort");
    expect((await repository.findLeadById("lead-floor-plan"))?.floorPlan).toBeNull();

    const saved = await repository.runInTransaction((transaction) => transaction.updateLead("lead-floor-plan", { floorPlan }));
    expect(saved.floorPlan).toEqual(floorPlan);
    expect((await repository.findLeadById("lead-floor-plan"))?.floorPlan).toEqual(floorPlan);
    const page = await repository.pageLeadsForOwner("sales-floor-plan", {}, { limit: 10, offset: 0 });
    expect(page.items[0]?.floorPlan).toEqual(floorPlan);

    const cleared = await repository.runInTransaction((transaction) => transaction.updateLead("lead-floor-plan", { floorPlan: null }));
    expect(cleared.floorPlan).toBeNull();
  });

  it("keeps the storage reference out of every lead read that does not ask for it", async () => {
    await createMongoRepository().runInTransaction((transaction) => transaction.updateLead("lead-floor-plan", { floorPlan }));
    const raw = await LeadModel.findById("lead-floor-plan").lean();
    const listed = await LeadModel.find({}).lean();
    const hydrated = (await LeadModel.findById("lead-floor-plan"))!.toObject();
    for (const document of [raw, listed[0], hydrated]) {
      expect(JSON.stringify(document)).not.toContain(floorPlan.storageKey);
      expect(JSON.stringify(document)).not.toContain("uploadedById");
      expect((document as { floorPlan: { fileName: string } }).floorPlan.fileName).toBe("plan.pdf");
    }
  });
});
