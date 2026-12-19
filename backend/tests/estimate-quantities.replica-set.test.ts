import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { assertMeasurementQuantities } from "../src/domain/estimate-quantities.js";

let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { db = await startMongoReplicaSet("sales_estimate_quantities"); }, 60000);
afterAll(async () => { await db?.stop(); });

it("preserves measured rooms and linked quantities, rejects stale saves and rolls back inconsistent values", async () => {
  for (const [id, length] of [["one", 25], ["two", 32]] as const) {
    const line = { source: "configuration", roomId: "room", roomName: "Living", uomName: "sqft", unit: "sqft",
      uomDecimalScale: 2, quantity: length * 10, included: true };
    await EstimateModel.create({ _id: id, leadId: "lead-" + id, ownerId: "owner-" + id, projectId: "project-" + id,
      propertyType: "3BHK", rooms: [{ id: "room", length, width: 10, height: 9, openings: [
        { id: "door", kind: "door", width: 3, height: 7, count: 1 }
      ] }], lineItems: [
        { ...line, catalogueId: "ceiling", mainLineId: "ceiling", quantityBasis: "ceiling" },
        { ...line, catalogueId: "paint", mainLineId: "paint", quantityBasis: "parent",
          quantityParentId: "ceiling", recommendationSourceMainLineIds: ["ceiling"] }
      ] });
  }
  const one = await EstimateModel.findById("one").lean();
  expect(one.rooms[0].openings[0].height).toBe(7);
  expect(one.lineItems[1]).toMatchObject({ quantity: 250, quantityBasis: "parent", quantityParentId: "ceiling" });
  expect(assertMeasurementQuantities(one.rooms, one.lineItems)).toHaveLength(1);
  await expect(mongoose.connection.transaction(async session => {
    const draft = await EstimateModel.findOneAndUpdate({ _id: "one", version: 1 },
      { $set: { "rooms.0.length": 20 }, $inc: { version: 1 } }, { session, returnDocument: "after" }).lean();
    assertMeasurementQuantities(draft.rooms, draft.lineItems);
  })).rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_CONFLICT" });
  expect((await EstimateModel.findById("one").lean()).rooms[0].length).toBe(25);
  const save = () => EstimateModel.updateOne({ _id: "one", version: 1 },
    { $set: { "rooms.0.length": 20, "lineItems.0.quantity": 200, "lineItems.1.quantity": 200 }, $inc: { version: 1 } });
  expect((await Promise.all([save(), save()])).map(result => result.modifiedCount).sort()).toEqual([0, 1]);
  const updated = await EstimateModel.findById("one").lean();
  expect(assertMeasurementQuantities(updated.rooms, updated.lineItems)).toHaveLength(1);
  expect((await EstimateModel.findById("two").lean()).lineItems[1].quantity).toBe(320);
});
