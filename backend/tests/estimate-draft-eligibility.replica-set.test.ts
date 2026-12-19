import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { UserModel } from "../src/models/User.js";
import { LeadModel } from "../src/models/Lead.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel as Group } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../src/models/AiEstimatorKnowledgeSection.js";
import { estimateDraftEligibility } from "../src/services/estimate-draft-eligibility.service.js";
import { listEstimatorCatalogue } from "../src/services/estimator-catalogue.service.js";

const sales = { id: "sales", role: "estimator_sales" as const, name: "Sales", email: "sales@example.test" };
const estimate = { _id: "draft", ownerId: sales.id, leadId: "lead", projectId: null, status: "draft",
  rooms: [{ id: "r", typeId: "living", label: "Room" }, { id: "s", typeId: "master", label: "Room" }] };
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet("estimate-draft-eligibility"); }, 120_000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear();
  await UserModel.create({ _id: sales.id, ...sales, emailNormalized: sales.email, active: true, passwordHash: "synthetic-only" });
  await LeadModel.collection.insertOne({ _id: "lead" as never, ownerId: sales.id, projectId: null });
  await Basket.collection.insertOne({ _id: "basket" as never, status: "active", name: "Works", version: 1 });
  await Group.collection.insertOne({ _id: "group" as never, basketId: "basket", name: "Lighting", version: 1 });
  await Uom.collection.insertOne({ _id: "unit" as never, code: "NOS", name: "Nos", decimalScale: 0, version: 1, status: "active" });
});

async function item(id: string, options: { row?: Record<string, unknown>; room?: string; unit?: string; price?: number | null } = {}) {
  const revisionId = "rev-" + id;
  await MainLine.collection.insertOne({ _id: id as never, basketId: "basket", subBasketId: "group",
    name: "Work " + id, itemType: "main_line", status: "active", version: 1, activeRevisionId: revisionId, ...options.row });
  await Revision.collection.insertOne({ _id: revisionId as never, mainLineId: id, status: "active", version: 1,
    completeness: { sections: [{ sectionKey: "overview", state: "complete" }, { sectionKey: "advanced", state: "complete" }] } });
  const common = { mainLineId: id, revisionId, applicability: "configured", version: 1 };
  await Section.collection.insertMany([
    { _id: ("overview-" + id) as never, ...common, sectionKey: "overview", payload: {
      uomId: options.unit ?? "unit", applicableRoomCategories: options.room ? [options.room] : [], applicableTiers: ["signature"] } },
    { _id: ("rates-" + id) as never, ...common, sectionKey: "advanced", payload: {
      subVendorMarginBps: 2500, pmcMarginBps: 2000, modeCalculations: {
        sub_vendor: { baseRatePaise: options.price === null ? null : options.price ?? 5000, lowQuantityLimit: "3", impactBps: 1000 },
        pmc: { baseRatePaise: 7000, lowQuantityLimit: "3", impactBps: 1000 }
      } } }
  ]);
}

describe("server-side draft eligibility", () => {
  it("counts disjoint rows, filters rooms and preserves the broader manual catalogue", async () => {
    await item("ready");
    await item("room", { room: "bedroom" });
    await item("wrong-room", { room: "kitchen" });
    await item("draft", { row: { status: "draft" } });
    await item("inactive", { row: { status: "inactive" } });
    await item("temporary", { row: { itemType: "temporary" } });
    await item("orphan", { row: { subBasketId: "other" } });
    await item("no-unit", { unit: "absent" });
    await item("unpriced", { price: null });
    await item("zero", { price: 0 });
    const manual = await listEstimatorCatalogue(sales, { limit: 100, offset: 0 }, true);
    const eligible = await estimateDraftEligibility(sales, estimate);
    expect(eligible.manualUnavailable).toBe(manual.ineligibleLineCount);
    expect(eligible.manualAvailable + eligible.manualUnavailable).toBe(10);
    expect(eligible.candidates.map(row => row.mainLineId)).toEqual(["ready", "room"]);
    expect(eligible.candidates[1].roomIds).toEqual(["s"]);
    expect(eligible.candidates[0].roomIds).toEqual(["r", "s"]);
    expect(eligible.candidates[0].choices).toEqual([{ modeTier: "signature", pricingMode: "sub_vendor" }]);
    expect(new Set(eligible.excluded.map(row => row.mainLineId)).size).toBe(8);
    expect(JSON.stringify(eligible)).not.toMatch(/Paise|Margin|rateSource|baseRate|supplier|profitPricing/);
    const special = await estimateDraftEligibility(sales, { ...estimate, selectedMainBasketClassifications: [{ mainBasketId: "basket", classification: "special" }] });
    expect(special.candidates.find(row => row.mainLineId === "unpriced")?.choices).toEqual([{ modeTier: "signature", pricingMode: "pmc" }]);
  });

  it("rechecks source versions and refuses to fall back to a published rate when a draft diverges", async () => {
    await item("current");
    const result = await estimateDraftEligibility(sales, estimate);
    expect(result.eligibleCount).toBe(1);
    expect((await estimateDraftEligibility(sales, estimate)).fingerprint).toBe(result.fingerprint);
    await Section.collection.insertOne({ _id: "rules" as never, mainLineId: "current", revisionId: "rev-current", sectionKey: "recommendations", version: 1 });
    const rules = await estimateDraftEligibility(sales, estimate);
    expect(rules.fingerprint).not.toBe(result.fingerprint);
    await Section.collection.updateOne({ _id: "rules" as never }, { $inc: { version: 1 } });
    expect((await estimateDraftEligibility(sales, estimate)).fingerprint).not.toBe(rules.fingerprint);
    await MainLine.collection.updateOne({ _id: "current" as never }, { $set: { draftRevisionId: "new-draft" } });
    const stale = await estimateDraftEligibility(sales, estimate);
    expect(stale.candidates).toEqual([]);
    expect(stale.excluded[0].reason).toContain("revisions");
  });

  it("limits visibility to the assigned Sales actor and excludes inactive units", async () => {
    await item("active");
    await expect(estimateDraftEligibility({ ...sales, role: "designer" }, estimate)).rejects.toMatchObject({ status: 403 });
    await expect(estimateDraftEligibility(sales, { ...estimate, ownerId: "other" })).rejects.toMatchObject({ status: 404 });
    await expect(estimateDraftEligibility(sales, { ...estimate, leadId: "other" })).rejects.toMatchObject({ status: 404 });
    await Uom.collection.updateOne({ _id: "unit" as never }, { $set: { status: "inactive" } });
    expect((await estimateDraftEligibility(sales, estimate)).eligibleCount).toBe(0);
  });
});
