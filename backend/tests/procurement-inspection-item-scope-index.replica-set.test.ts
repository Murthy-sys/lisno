import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { inspectInspectionScopeIndexes, transitionInspectionScopeIndexes } from "../src/migrations/procurement-inspection-item-scope-index.js";
import { assertInspectionScopeIndexesReady, readInspectionScopeWriteAvailability } from "../src/domain/procurement-inspection-scope-index.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const options = { mode: "apply" as const, backupVerified: true, writesQuiesced: true, saveMetadata: async () => {} };
beforeAll(async () => { replica = await startMongoReplicaSet(); });
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => { await mongoose.connection.db!.dropDatabase(); });

describe("inspection scope index transition", () => {
  it("does not enable writes when scope indexes exist but original revision/slot protection is missing", async () => {
    const db = mongoose.connection.db!;
    await db.collection("procurementinspectionvisits").createIndex({ projectId: 1, scopeId: 1, inspectedAt: 1 },
      { name: "inspection_original_scope_time", unique: true, partialFilterExpression: { isOriginal: true } });
    await db.collection("procurementinspectionschedules").createIndex({ projectId: 1, scopeId: 1 },
      { name: "inspection_schedule_item_scope", unique: true, partialFilterExpression: { scopeId: { $type: "string" } } });
    expect((await readInspectionScopeWriteAvailability()).available).toBe(false);
    await transitionInspectionScopeIndexes(db, options);
    expect((await readInspectionScopeWriteAvailability()).available).toBe(true);
    await db.collection("procurementinspectionvisits").dropIndex("projectId_1_slotId_1");
    await db.collection("procurementinspectionvisits").createIndex({ projectId: 1, slotId: 1 }, { name: "projectId_1_slotId_1" });
    expect((await inspectInspectionScopeIndexes(db)).conflicts).toContain("Unexpected index definition: projectId_1_slotId_1");
    expect((await readInspectionScopeWriteAvailability()).available).toBe(false);
  });
  it("defaults to read-only and refuses writes without verified prerequisites", async () => {
    const db = mongoose.connection.db!;
    expect((await inspectInspectionScopeIndexes(db)).replacementsPresent).toBe(false);
    expect((await readInspectionScopeWriteAvailability()).available).toBe(false);
    await expect(assertInspectionScopeIndexesReady()).rejects.toMatchObject({ status: 503 });
    expect(await db.listCollections().toArray()).toEqual([]);
    await expect(transitionInspectionScopeIndexes(db, { mode: "apply" })).rejects.toThrow("Verified backup");
    expect(await db.listCollections().toArray()).toEqual([]);
  });
  it("replaces protection idempotently, permits different items at the same instant, and preserves legacy uniqueness", async () => {
    const db = mongoose.connection.db!, visits = db.collection("procurementinspectionvisits");
    await visits.createIndex({ projectId: 1, inspectedAt: 1 }, { name: "projectId_1_inspectedAt_1", unique: true, partialFilterExpression: { isOriginal: true } });
    const at = new Date("2026-12-09T10:00:00Z");
    await visits.insertOne({ projectId: "project-a", rootVisitId: "legacy", revision: 1, isOriginal: true, inspectedAt: at });
    const report = await transitionInspectionScopeIndexes(db, options);
    expect(report.replacementsPresent).toBe(true); expect(report.legacyPresent).toBe(false);
    await expect(assertInspectionScopeIndexesReady()).resolves.toBeUndefined();
    await visits.insertMany([{ projectId: "project-a", rootVisitId: "visit-a", revision: 1, scopeId: "item-a", isOriginal: true, inspectedAt: at },
      { projectId: "project-a", rootVisitId: "visit-b", revision: 1, scopeId: "item-b", isOriginal: true, inspectedAt: at }]);
    await expect(visits.insertOne({ projectId: "project-a", scopeId: "item-a", isOriginal: true, inspectedAt: at })).rejects.toMatchObject({ code: 11000 });
    await expect(visits.insertOne({ projectId: "project-a", isOriginal: true, inspectedAt: at })).rejects.toMatchObject({ code: 11000 });
    expect((await transitionInspectionScopeIndexes(db, options)).replacementsPresent).toBe(true);
    await expect(transitionInspectionScopeIndexes(db, { ...options, mode: "rollback" })).rejects.toThrow("Independent visits");
    expect(await visits.countDocuments()).toBe(3);
  });
  it("reports conflicting definitions and duplicates before touching indexes or records", async () => {
    const db = mongoose.connection.db!, visits = db.collection("procurementinspectionvisits");
    await visits.createIndex({ projectId: 1 }, { name: "inspection_original_scope_time" });
    await visits.insertMany([1, 2].map(() => ({ projectId: "p", scopeId: "s", inspectedAt: new Date(0), isOriginal: true })));
    const report = await inspectInspectionScopeIndexes(db);
    expect(report.conflicts).toContain("Unexpected index definition: inspection_original_scope_time");
    expect(report.scopedVisitDuplicates).toBe(1);
    await expect(transitionInspectionScopeIndexes(db, options)).rejects.toThrow("Index conflicts");
    expect(await visits.countDocuments()).toBe(2);
  });
  it("can restore legacy uniqueness without deleting additive indexes or records when compatible", async () => {
    const db = mongoose.connection.db!;
    await transitionInspectionScopeIndexes(db, options);
    const report = await transitionInspectionScopeIndexes(db, { ...options, mode: "rollback" });
    expect(report.legacyPresent).toBe(true); expect(report.replacementsPresent).toBe(true);
    expect((await readInspectionScopeWriteAvailability()).available).toBe(false);
  });
});
