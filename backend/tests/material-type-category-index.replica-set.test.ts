import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { type mongo } from "mongoose";
import { AiEstimatorKnowledgeMaterialOptionModel as Option } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { MATERIAL_OPTION_COLLECTION, MATERIAL_OPTION_GLOBAL_INDEX, MATERIAL_OPTION_LEGACY_INDEX,
  MATERIAL_TYPE_CATEGORY_INDEX, migrateMaterialTypeCategoryIndex, runMaterialTypeCategoryIndexCommand } from "../src/migrations/material-type-category-index.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let collection: mongo.Collection<{ _id: string; kind: string; normalizedName: string; categoryId?: string | null }>;
const apply = () => ({ mode: "apply" as const, backupVerified: true, writesQuiesced: true, backupIndexMetadata: vi.fn(async () => {}) });
const type = (_id: string, normalizedName: string, categoryId?: string | null) => ({ _id, kind: "material_type", normalizedName,
  ...(categoryId !== undefined ? { categoryId } : {}) });
beforeAll(async () => {
  replica = await startMongoReplicaSet("material-type-index-transition");
  collection = mongoose.connection.db!.collection(MATERIAL_OPTION_COLLECTION);
}, 120_000);
beforeEach(async () => {
  await collection.drop().catch(error => { if (error.code !== 26) throw error; });
  await collection.createIndex({ kind: 1, normalizedName: 1 }, { unique: true });
});
afterAll(async () => { await replica?.stop(); });

describe("Material type index transition", { timeout: 30_000 }, () => {
  it("defaults to read-only, preserves IDs, transitions idempotently and matches model indexes", async () => {
    await collection.insertMany([type("legacy", "shared"), type("scoped", "other", "a")]);
    const documents = await collection.find().sort({ _id: 1 }).toArray();
    const indexes = await collection.listIndexes().toArray();
    expect(await migrateMaterialTypeCategoryIndex(collection)).toMatchObject({ mode: "dry-run", legacyPresent: true,
      replacementsPresent: false, recordCount: 2, scopedDuplicates: [], rollbackDuplicates: [] });
    expect(await collection.listIndexes().toArray()).toEqual(indexes);
    await expect(migrateMaterialTypeCategoryIndex(collection, { mode: "apply" })).rejects.toThrow("verified backup");
    const options = apply();
    expect(await migrateMaterialTypeCategoryIndex(collection, options)).toMatchObject({ legacyPresent: false, replacementsPresent: true });
    expect(options.backupIndexMetadata).toHaveBeenCalledTimes(1);
    await migrateMaterialTypeCategoryIndex(collection, options);
    expect(options.backupIndexMetadata).toHaveBeenCalledTimes(1);
    expect(await collection.find().sort({ _id: 1 }).toArray()).toEqual(documents);
    const { toDrop, toCreate } = await Option.diffIndexes();
    expect(toDrop).toEqual([]);
    expect(toCreate).toEqual([{ kind: 1, categoryId: 1, active: 1, displayOrder: 1, normalizedName: 1, _id: 1 }]);
    const rollback = { ...apply(), mode: "rollback" as const };
    expect(await migrateMaterialTypeCategoryIndex(collection, rollback)).toMatchObject({ legacyPresent: true, replacementsPresent: false });
    await migrateMaterialTypeCategoryIndex(collection, rollback);
    expect(await collection.find().sort({ _id: 1 }).toArray()).toEqual(documents);
  });

  it("enforces scoped type and global non-type uniqueness, including null/missing legacy categories", async () => {
    await migrateMaterialTypeCategoryIndex(collection, apply());
    await collection.insertMany([type("a", "shared", "a"), type("b", "shared", "b"), type("legacy", "shared")]);
    await expect(collection.insertOne(type("duplicate", "shared", "a"))).rejects.toMatchObject({ code: 11000 });
    await expect(collection.insertOne(type("legacy-null", "shared", null))).rejects.toMatchObject({ code: 11000 });
    for (const kind of ["brand", "pack_size", "material_category"]) {
      await collection.insertOne({ _id: kind, kind, normalizedName: "shared", categoryId: "a" });
      await expect(collection.insertOne({ _id: `${kind}-duplicate`, kind, normalizedName: "shared", categoryId: "b" }))
        .rejects.toMatchObject({ code: 11000 });
    }
    const before = await collection.find().toArray();
    const report = await migrateMaterialTypeCategoryIndex(collection);
    expect(report.scopedDuplicates).toEqual([]);
    expect(report.rollbackDuplicates).toEqual([{ kind: "material_type", normalizedName: "shared", ids: ["a", "b", "legacy"], count: 3 }]);
    await expect(migrateMaterialTypeCategoryIndex(collection, { ...apply(), mode: "rollback" })).rejects.toThrow("cross-category duplicate");
    expect(await collection.find().toArray()).toEqual(before);
    expect((await collection.listIndexes().toArray()).map(index => index.name)).toEqual(expect.arrayContaining([MATERIAL_OPTION_GLOBAL_INDEX, MATERIAL_TYPE_CATEGORY_INDEX]));
  });

  it("reports scoped conflicts and invalid records without modifying records or indexes", async () => {
    await collection.dropIndex(MATERIAL_OPTION_LEGACY_INDEX);
    await collection.insertMany([type("missing", "shared"), type("null", "shared", null), type("empty-parent", "empty", "")]);
    const before = await collection.find().toArray();
    const report = await migrateMaterialTypeCategoryIndex(collection);
    expect(report.invalidIds).toEqual(["empty-parent"]);
    expect(report.scopedDuplicates).toEqual([{ kind: "material_type", normalizedName: "shared", categoryId: null, ids: ["missing", "null"], count: 2 }]);
    await expect(migrateMaterialTypeCategoryIndex(collection, apply())).rejects.toThrow("invalid identities and scoped duplicates");
    expect(await collection.find().toArray()).toEqual(before);
    expect(await collection.listIndexes().toArray()).toHaveLength(1);
  });

  it("refuses unknown index definitions and retains old protection when replacement creation fails", async () => {
    await collection.createIndex({ categoryId: 1, normalizedName: 1 }, { name: MATERIAL_TYPE_CATEGORY_INDEX });
    expect((await migrateMaterialTypeCategoryIndex(collection)).indexConflicts).toEqual([`Unexpected definition for ${MATERIAL_TYPE_CATEGORY_INDEX}`]);
    await expect(migrateMaterialTypeCategoryIndex(collection, apply())).rejects.toThrow("index definitions");
    await collection.dropIndex(MATERIAL_TYPE_CATEGORY_INDEX);
    const original = collection.createIndex.bind(collection);
    const spy = vi.spyOn(collection, "createIndex").mockImplementation(async (keys, options) => {
      if (options?.name === MATERIAL_TYPE_CATEGORY_INDEX) throw new Error("simulated build failure");
      return original(keys, options);
    });
    await expect(migrateMaterialTypeCategoryIndex(collection, apply())).rejects.toThrow("simulated build failure");
    spy.mockRestore();
    expect((await migrateMaterialTypeCategoryIndex(collection)).legacyPresent).toBe(true);
    expect(await migrateMaterialTypeCategoryIndex(collection, apply())).toMatchObject({ legacyPresent: false, replacementsPresent: true });
  });

  it("does not create a missing collection and refuses index changes after metadata capture", async () => {
    await collection.drop();
    expect(await migrateMaterialTypeCategoryIndex(collection)).toMatchObject({ indexes: [], recordCount: 0 });
    expect(await mongoose.connection.db!.listCollections({ name: MATERIAL_OPTION_COLLECTION }).toArray()).toEqual([]);
    await collection.createIndex({ kind: 1, normalizedName: 1 }, { unique: true });
    await expect(migrateMaterialTypeCategoryIndex(collection, { ...apply(), backupIndexMetadata: async () => {
      await collection.createIndex({ categoryId: 1 });
    } })).rejects.toThrow("Index metadata changed");
    const report = await migrateMaterialTypeCategoryIndex(collection);
    expect(report).toMatchObject({ legacyPresent: true, replacementsPresent: false });
  });

  it("requires explicit CLI target and backup prerequisites before connecting", async () => {
    await expect(runMaterialTypeCategoryIndexCommand([], {})).rejects.toThrow("--database");
    await expect(runMaterialTypeCategoryIndexCommand(["--database=test", "--apply"], {})).rejects.toThrow("verified backup");
    await expect(runMaterialTypeCategoryIndexCommand(["--database=test"], {})).rejects.toThrow("MONGODB_URI");
    expect(await runMaterialTypeCategoryIndexCommand(["--database=material-type-index-transition"], { MONGODB_URI: replica.uri }))
      .toMatchObject({ mode: "dry-run", legacyPresent: true });
  });
});
