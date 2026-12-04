import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { MaterialVendorPriceModel } from "../src/models/MaterialVendorPrice.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import {
  createMaterialVendorPricingService, materialVendorPriceUpsertSchema, readCurrentMaterialVendorPrices
} from "../src/services/material-vendor-pricing.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

vi.mock("../src/services/vendor-readiness.service.js", () => ({
  vendorActivation: async (vendor: { status: string }) => ({ effectiveStatus: vendor.status }),
  vendorActivations: async (vendors: { _id: string; status: string }[]) =>
    new Map(vendors.map(vendor => [vendor._id, { effectiveStatus: vendor.status }]))
}));

const admin: PublicUser = { id: "prices-admin", name: "Admin", email: "admin@example.test", role: "super_admin" };
const buyer: PublicUser = { id: "prices-procurement", name: "Procurement", email: "buyer@example.test", role: "procurement" };
const basketId = "prices-basket";
const vendorId = "vendor-ply";
const itemId = "material-1";
const input = {
  expectedVersion: 0, vendorId, basis: "per_pack" as const, pricePaise: 87550,
  effectiveFrom: "2031-06-01", effectiveTo: "2031-07-01"
};

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("material-vendor-prices");
  await MaterialVendorPriceModel.createIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, buyer]) {
    await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email, emailNormalized: actor.email,
      passwordHash: "integration-unused", role: actor.role, active: true,
      accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
  }
  await AiEstimatorKnowledgeBasketModel.create({ _id: basketId, name: "Material pricing test", nameNormalized: "material pricing test",
    displayOrder: 1, status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
  await AiEstimatorKnowledgeVendorModel.create({ _id: vendorId, code: "PLY", codeNormalized: "ply", name: "Plywood Vendor",
    nameNormalized: "plywood vendor", status: "active", displayOrder: 1, createdById: admin.id, updatedById: admin.id });
});
afterAll(async () => { await replica?.stop(); });

async function fixtures(withPack = true) {
  const audit = createAuditService(createMemoryRepository());
  const appendAudit = vi.spyOn(audit, "appendInMongoTransaction");
  let date = new Date("2031-05-20T07:30:00.000Z");
  const prices = createMaterialVendorPricingService({ audit, now: () => date });
  const items = createAiEstimatorKnowledgeItemService({ audit });
  const line = await items.createMainLine(admin, basketId, { name: "Plywood backs" });
  const other = await items.createMainLine(admin, basketId, { name: "Plywood fronts" });
  const brand = await items.createMaterialOption(admin, { kind: "brand", name: "Brand" });
  const type = await items.createMaterialOption(admin, { kind: "material_type", name: "Plywood" });
  const value = { description: "Plywood pack", brandId: brand.id, materialTypeId: type.id, packSize: "Each stack",
    minimumOrderQuantity: 1, ...(withPack ? { packQuantity: { quantity: "2.5", unit: "sq-ft" } } : {}) };
  const saved = await items.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
    expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: itemId, value }
  });
  await items.updateMaterialConfiguration(admin, other.mainLineId, other.draftRevisionId!, {
    expectedVersion: other.version, category: "material", itemChange: { operation: "add", id: itemId, value }
  });
  appendAudit.mockClear();
  return { prices, items, saved, mainLineId: line.mainLineId, otherMainLineId: other.mainLineId, appendAudit,
    advanceDate: (now: string) => { date = new Date(now); } };
}

describe("shared material vendor prices", { timeout: 30_000 }, () => {
  it("keeps scoped, concurrent associations non-overlapping and allows adjacency", async () => {
    const { prices, mainLineId, otherMainLineId, appendAudit } = await fixtures();
    const attempts = await Promise.allSettled([
      prices.upsert(admin, mainLineId, itemId, input),
      prices.upsert(admin, mainLineId, itemId, { ...input, effectiveFrom: "2031-06-04" })
    ]);
    expect(attempts.filter(attempt => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.find(attempt => attempt.status === "rejected")).toMatchObject({ reason: { code: "MATERIAL_VENDOR_PRICE_OVERLAP" } });
    const first = (await prices.list(admin, mainLineId, itemId)).items[0]!;
    expect(first).toMatchObject({ pricePaise: 87550, priceUnit: "sq-ft", packQuantity: { quantity: "2.5", unit: "sq-ft" },
      vendorName: "Plywood Vendor", version: 1 });
    expect(await prices.list(admin, otherMainLineId, itemId)).toEqual({ items: [] });
    await expect(prices.upsert(admin, otherMainLineId, itemId, { ...input, id: first.id, expectedVersion: 1 }))
      .rejects.toMatchObject({ code: "MATERIAL_VENDOR_PRICE_VERSION_CONFLICT" });
    const adjacent = await prices.upsert(admin, mainLineId, itemId, { ...input, basis: "per_unit", effectiveFrom: "2031-07-01", effectiveTo: null });
    expect(adjacent.items[0]).toMatchObject({ packQuantity: null, priceUnit: "sq-ft", basis: "per_unit" });
    expect(adjacent.items).toHaveLength(2);
    expect(appendAudit).toHaveBeenCalledWith(expect.objectContaining({ actorId: admin.id, entityType: "material_vendor_price" }), expect.anything());
  });

  it("protects prices from non-admins and enforces active references and units", async () => {
    const { prices, mainLineId } = await fixtures(false);
    await expect(prices.list(buyer, mainLineId, itemId)).rejects.toMatchObject({ status: 403 });
    await expect(prices.upsert(buyer, mainLineId, itemId, input)).rejects.toMatchObject({ status: 403 });
    await expect(prices.upsert(admin, mainLineId, itemId, { ...input, vendorId: "missing-vendor" }))
      .rejects.toMatchObject({ fields: { vendorId: expect.any(String) } });
    await expect(prices.upsert(admin, mainLineId, "missing-item", input)).rejects.toMatchObject({ status: 404 });
    await expect(prices.upsert(admin, mainLineId, itemId, input)).rejects.toMatchObject({ code: "MATERIAL_VENDOR_PRICE_UNIT_REQUIRED" });
    expect(materialVendorPriceUpsertSchema.safeParse({ ...input, pricePaise: 1.25 }).success).toBe(false);
    expect(materialVendorPriceUpsertSchema.safeParse({ ...input, effectiveTo: "2031-02-30" }).success).toBe(false);
    expect(await MaterialVendorPriceModel.countDocuments()).toBe(0);
  });

  it("protects existing prices and their unit snapshots, applying compare-and-swap to valid updates", async () => {
    const { prices, mainLineId, advanceDate } = await fixtures();
    const first = (await prices.upsert(admin, mainLineId, itemId, input)).items[0]!;
    const edit = { ...input, id: first.id, expectedVersion: 1, pricePaise: 98000 };
    expect((await prices.upsert(admin, mainLineId, itemId, edit)).items[0]).toMatchObject({ pricePaise: 98000, version: 2 });
    await expect(prices.upsert(admin, mainLineId, itemId, edit)).rejects.toMatchObject({ code: "MATERIAL_VENDOR_PRICE_VERSION_CONFLICT" });
    advanceDate("2031-06-10T00:00:00.000Z");
    await AiEstimatorKnowledgeVendorModel.updateOne({ _id: vendorId }, { $set: { status: "inactive" } });
    await expect(prices.upsert(admin, mainLineId, itemId, { ...edit, expectedVersion: 2, pricePaise: 1 }))
      .rejects.toMatchObject({ code: "MATERIAL_VENDOR_PRICE_HISTORY" });
    const ended = await prices.upsert(admin, mainLineId, itemId, { ...edit, expectedVersion: 2, effectiveTo: "2031-06-11" });
    expect(ended.items[0]).toMatchObject({ vendorName: "Plywood Vendor", pricePaise: 98000, effectiveTo: "2031-06-11", priceUnit: "sq-ft", version: 3 });
  });

  it("projects only the pinned, current unit and pack for active vendor comparisons", async () => {
    const { prices, mainLineId, otherMainLineId } = await fixtures();
    await prices.upsert(admin, mainLineId, itemId, input);
    await prices.upsert(admin, otherMainLineId, itemId, { ...input, pricePaise: 9999 });
    await prices.upsert(admin, mainLineId, itemId, { ...input, basis: "per_unit", effectiveFrom: "2031-07-01", effectiveTo: null });
    const target = { mainLineId, itemId, materialUnit: "sq-ft", packQuantity: "2.50" };
    const asOf = new Date("2031-06-15T14:00:00.000Z");
    await mongoose.connection.transaction(async session => {
      const matching = await readCurrentMaterialVendorPrices([target], session, asOf);
      expect(matching).toEqual([expect.objectContaining({ mainLineId, itemId, pricePaise: input.pricePaise, basis: "per_pack" })]);
      expect(await readCurrentMaterialVendorPrices([{ ...target, packQuantity: "2" }], session, asOf)).toEqual([]);
      expect(await readCurrentMaterialVendorPrices([{ ...target, materialUnit: "kg" }], session, asOf)).toEqual([]);
      expect(await readCurrentMaterialVendorPrices([{ ...target, packQuantity: null }], session, new Date("2031-07-01T00:00:00.000Z")))
        .toEqual([expect.objectContaining({ mainLineId, itemId, basis: "per_unit" })]);
    });
    await AiEstimatorKnowledgeVendorModel.updateOne({ _id: vendorId }, { $set: { status: "inactive" } });
    await mongoose.connection.transaction(async session => {
      expect(await readCurrentMaterialVendorPrices([target], session, asOf)).toEqual([]);
    });
  });
});
