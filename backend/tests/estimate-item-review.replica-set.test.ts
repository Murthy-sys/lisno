import mongoose from "mongoose";
import { customCostCurrentFields } from "../src/services/estimate-custom-costing-pricing.js";
import { EstimateItemReviewModel as Review } from "../src/models/EstimateItemReview.js";
import { estimateItemReviews as service, assertEstimateItemReviewsReady as ready, reconcileEstimateItemReviews, unapprovedEstimatePriceIds } from "../src/services/estimate-item-reviews.service.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { UserModel } from "../src/models/User.js";
import { LeadModel } from "../src/models/Lead.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel as SubBasket } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../src/models/AiEstimatorKnowledgeSection.js";
import { resolveEstimatorCatalogueLines } from "../src/services/estimator-catalogue.service.js";
import type { PublicUser } from "../src/services/auth.service.js";

const actor = (id: string, role: PublicUser["role"]): PublicUser => ({ id, name: id, role, email: `${id}@example.test` });
const sales = actor("sales", "estimator_sales"), designer = actor("designer", "designer"), second = actor("second", "super_admin"), admin = actor("super", "super_admin"), outsider = actor("outside", "estimator_sales");
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("estimate-item-review-regression");
  await Promise.all([Review,
    EstimateModel, UserModel, LeadModel, AuditEventModel, AuthorizationCoordinationModel].map(model => model.syncIndexes()));
}, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica?.stop(); });

async function fixture(direct = false) {
  await UserModel.insertMany([sales, designer, second, admin, outsider].map(user => ({ _id: user.id, ...user, ...(user === second ? { superAdminSeat: 2 } : {}), emailNormalized: user.email, active: true, passwordHash: "synthetic-only" })));
  await LeadModel.collection.insertOne({ _id: "lead" as never, ownerId: sales.id, projectId: null, projectName: "Synthetic residence", location: "Pune", cityName: "Pune", cityKey: "pune", preferredLanguage: "hindi", clientName: "Synthetic Client", clientEmail: "client@example.test" });
  await Basket.collection.insertOne({ _id: "basket" as never, name: "Works", status: "active", version: 1, displayOrder: 1 });
  await SubBasket.collection.insertOne({ _id: "sub" as never, name: "Custom work", basketId: "basket", version: 1, displayOrder: 1 });
  await Uom.collection.insertOne({ _id: "unit" as never, code: "NOS", name: "Nos", decimalScale: 0, version: 1, status: "active" });
  await MainLine.collection.insertOne({ _id: "main" as never, basketId: "basket", subBasketId: direct ? null : "sub", name: "Window light", itemType: "temporary", status: "active", version: 1, activeRevisionId: "revision", displayOrder: 1 });
  await Revision.collection.insertOne({ _id: "revision" as never, mainLineId: "main", status: "active", version: 1, revisionNumber: 1 });
  await Section.collection.insertMany([
    { _id: "overview" as never, mainLineId: "main", revisionId: "revision", sectionKey: "overview", applicability: "configured", version: 1, payload: { uomId: "unit", applicableTiers: ["signature"], clientVisible: true } },
    { _id: "advanced" as never, mainLineId: "main", revisionId: "revision", sectionKey: "advanced", applicability: "configured", version: 1,
      payload: { subVendorMarginBps: 2500, pmcMarginBps: 2000, modeCalculations: {
        sub_vendor: { baseRatePaise: 5000, lowQuantityLimit: "3", impactBps: 1000 }, pmc: { baseRatePaise: 5000, lowQuantityLimit: "3", impactBps: 1000 }
      } } }
  ]);
  const source = (await resolveEstimatorCatalogueLines(["main"])).get("main")!;
  const line = { id: "line", source: "configuration", itemType: "temporary", catalogueId: "main", roomId: "room", roomName: "Kitchen",
    mainLineId: "main", ...customCostCurrentFields(source), classification: "special", customizationType: "standard", pricingMode: "sub_vendor", modeTier: "signature",
    rateSource: "configuration", specification: null, quantity: 2, included: true, ratePaise: 6667, rate: 66.67, amountPaise: 14667, amount: 146.67 };
  await EstimateModel.collection.insertOne({ _id: "estimate" as never, leadId: "lead", ownerId: sales.id, projectId: null, version: 1, status: "draft", propertyType: "villa",
    rooms: [{ id: "room", typeId: "kitchen", label: "Kitchen" }, { id: "second", typeId: "living", label: "Living" }], scopes: [], selectedMainBasketIds: ["basket"], lineItems: [line], subtotal: 146.67, gst: 0, total: 146.67, subtotalPaise: 14667, gstPaise: 0, totalPaise: 14667,
    roundOffPaise: 0, isIncomplete: false, reviews: [], notifications: [] });
}

const request = { idempotencyKey: "request", expectedEstimateVersion: 1, kind: "price" as const, lineId: "line" };
const missing = { idempotencyKey: "missing", expectedEstimateVersion: 1, kind: "missing" as const, roomId: "second",
  description: "Window light", quantity: 3, unit: "Nos" };
const approval = { idempotencyKey: "approve", expectedVersion: 1, decision: "approve" as const };
const saved = async () => (await EstimateModel.findById("estimate").lean())!;
const page = { limit: 10, offset: 0 };
const setIncluded = (included: boolean) => mongoose.connection.transaction(async session => {
  const row = await EstimateModel.findOneAndUpdate({ _id: "estimate" },
    { $set: { "lineItems.0.included": included }, $inc: { version: 1 } }, { session, returnDocument: "after" }).lean();
  await reconcileEstimateItemReviews(row!, session, designer.id);
});

describe("temporary prices", () => {
  it.each([true, false])("approves a server calculation, retains it across unrelated edits and retires it after exclusion (direct %s)", async direct => {
    await fixture(direct);
    await expect(ready(await saved())).rejects.toMatchObject({ code: "ESTIMATE_ITEM_APPROVAL_REQUIRED" });
    const row = await service.request(sales, "estimate", request);
    expect(row.price).toBeUndefined();
    expect(await service.request(sales, "estimate", request)).toEqual(row);
    expect((await service.request(sales, "estimate", { ...request, idempotencyKey: "duplicate" })).id).toBe(row.id);
    expect((await service.inbox(admin, page)).items[0]).toMatchObject({ id: row.id, price: { amountPaise: 14667, ratePaise: 6667, adjustmentPaise: 1333 } });
    await service.decide(admin, row.id, approval);
    await service.decide(admin, row.id, approval);
    expect(await AuditEventModel.countDocuments({ entityId: "estimate" })).toBe(2);
    expect((await Review.findById(row.id).lean())!.history[1]).toMatchObject({ notifyUserId: sales.id, status: "approved" });
    expect((await service.list(sales, "estimate")).items[0]).toMatchObject({ status: "approved", price: { amountPaise: 14667 } });
    const original = await saved();
    const sources = await resolveEstimatorCatalogueLines(["main"]);
    const copy = { ...original.lineItems[0], id: "copied" };
    const mixed = { ...original, lineItems: [...original.lineItems, copy] };
    expect(await unapprovedEstimatePriceIds(mixed, sources)).toEqual(new Set(["copied"]));
    expect(await unapprovedEstimatePriceIds({ ...mixed, lineItems: [...mixed.lineItems, original.lineItems[0]] }, sources))
      .toEqual(new Set(["copied", original.lineItems[0].id]));
    await expect(ready(mixed)).rejects.toMatchObject({ code: "ESTIMATE_ITEM_APPROVAL_REQUIRED" });
    await ready({ ...original, version: 4, lineItems: [...original.lineItems, { id: "other", included: true }] });
    for (const patch of [{ roomId: "second" }, { id: "copy" }, { quantity: 4 }, { modeTier: "premium" },
      { pricingMode: "pmc" }, { amountPaise: 1 }, { dimensions: { length: "2", width: "3", height: "0" } }]) {
      await expect(ready({ ...original, lineItems: [{ ...original.lineItems[0], ...patch }] })).rejects.toMatchObject({ status: 409 });
    }
    await setIncluded(false);
    expect(await AuditEventModel.countDocuments({ action: "estimate_item_review_stale", actorId: designer.id })).toBe(1);
    await ready(await saved());
    await setIncluded(true);
    await expect(ready(await saved())).rejects.toMatchObject({ status: 409 });
    expect((await service.list(sales, "estimate")).items[0].status).toBe("stale");
  });

  it("rejects stale sources and forged role or project references", async () => {
    await fixture();
    await expect(service.request(outsider, "estimate", request)).rejects.toMatchObject({ status: 404 });
    await expect(service.request(sales, "estimate", { ...request, expectedEstimateVersion: 2 })).rejects.toMatchObject({ status: 409 });
    const row = await service.request(sales, "estimate", request);
    for (const actor of [designer, sales, outsider]) await expect(service.decide(actor, row.id, approval)).rejects.toMatchObject({ status: 403 });
    await expect(service.withdraw(outsider, row.id, approval)).rejects.toMatchObject({ status: 404 });
    await MainLine.collection.updateOne({ _id: "main" as never }, { $inc: { version: 1 } });
    await expect(service.decide(admin, row.id, approval)).rejects.toMatchObject({ status: 409 });
    expect((await service.list(sales, "estimate")).items[0].status).toBe("stale");
    await LeadModel.collection.updateOne({ _id: "lead" as never }, { $set: { projectId: "other" } });
    await expect(service.list(sales, "estimate")).rejects.toMatchObject({ status: 404 });
    expect(await service.inbox(admin, page)).toEqual({ items: [], total: 0 });
  });

  it("supports rejection and fresh review with a single winning decision", async () => {
    await fixture();
    const first = await service.request(sales, "estimate", request);
    await service.decide(admin, first.id, { ...approval, decision: "reject", reason: "Confirm the size." });
    expect((await service.list(sales, "estimate")).items[0]).toMatchObject({ status: "rejected", reason: "Confirm the size." });
    const row = await service.request(sales, "estimate", { ...request, idempotencyKey: "again" });
    const results = await Promise.allSettled([service.decide(admin, row.id, approval), service.decide(second, row.id, approval)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    await ready(await saved());
    await Revision.collection.updateOne({ _id: "revision" as never }, { $inc: { version: 1 } });
    await expect(ready(await saved())).rejects.toMatchObject({ status: 409 });
    const replay = await service.request(sales, "estimate", { ...request, idempotencyKey: "again" });
    expect(replay.status).toBe("stale");
    expect(replay.price).toBeUndefined();
  });

  it("keeps a reviewed PMC split across unrelated tax reallocations and rejects fee changes", async () => {
    await fixture();
    const split = { version: 2, marginBps: 2000, vendorAmountPaise: 11000, lisnoAmountPaise: 2200,
      estimatedValuePaise: 13200, vendorPayablePaise: 11000, lisnoPayablePaise: 2596,
      totalPayablePaise: 13596, taxBasis: { subtotalPaise: 2200, gstPaise: 396 } };
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $set: {
      "lineItems.0.pricingMode": "pmc", "lineItems.0.ratePaise": 1100, "lineItems.0.rate": 11,
      "lineItems.0.amountPaise": 2200, "lineItems.0.amount": 22, "lineItems.0.pmcVendorPayable": true,
      "lineItems.0.pmcPaymentSplit": split
    } });
    const row = await service.request(sales, "estimate", request);
    await service.decide(admin, row.id, approval);
    const draft = await saved();
    const changedSplit = (patch: object) => ({ ...draft, lineItems: [{ ...draft.lineItems[0], pmcPaymentSplit: { ...split, ...patch } }] });
    await ready(changedSplit({ taxBasis: { subtotalPaise: 3401, gstPaise: 612 } }));
    await expect(ready(changedSplit({ marginBps: 1500 }))).rejects.toMatchObject({ status: 409 });
  });
});

describe("unpriced missing work", () => {
  it("preserves the room through waiting and an eligible match, detects stale matches, and never inserts a charge", async () => {
    await fixture();
    const before = await saved();
    await expect(service.request(sales, "estimate", { ...missing, roomId: "other" })).rejects.toMatchObject({ status: 404 });
    const row = await service.request(sales, "estimate", missing);
    expect((await service.request(sales, "estimate", missing)).id).toBe(row.id);
    await expect(service.request(sales, "estimate", { ...missing, description: "Other" })).rejects.toMatchObject({ status: 409 });
    const waiting = await service.decide(admin, row.id, { ...approval, decision: "wait" });
    const command = { ...approval, decision: "match" as const, expectedVersion: waiting.version, idempotencyKey: "match" };
    await expect(service.decide(admin, row.id, { ...command, mainLineId: "unknown" })).rejects.toMatchObject({ status: 409 });
    const matched = await service.decide(admin, row.id, { ...command, mainLineId: "main" });
    expect(matched).toMatchObject({ status: "matched", roomId: "second", match: { mainLineId: "main" } });
    expect((await service.list(sales, "estimate")).items[0]).toEqual(matched);
    expect((await saved()).lineItems).toEqual(before.lineItems);
    await MainLine.collection.updateOne({ _id: "main" as never }, { $set: { status: "inactive" } });
    expect((await service.list(sales, "estimate")).items[0].status).toBe("stale");
  });

  it("handles withdrawal, correction, a declined match and wrong units", async () => {
    await fixture();
    const row = await service.request(sales, "estimate", missing);
    await service.withdraw(sales, row.id, { expectedVersion: 1, idempotencyKey: "withdraw" });
    const corrected = await service.request(sales, "estimate", { ...missing, idempotencyKey: "correct", unit: "sqft" });
    await expect(service.decide(admin, corrected.id, { ...approval, decision: "match", mainLineId: "main" })).rejects.toMatchObject({ status: 409 });
    await service.decide(admin, corrected.id, { ...approval, decision: "decline", reason: "Unavailable unit." });
    expect((await service.list(sales, "estimate")).items.map(item => item.status).sort()).toEqual(["declined", "withdrawn"]);
  });
});
