import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it } from "vitest";
import { migrateSharedSuperAdmins } from "../src/migrations/shared-super-admins.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet("shared-admin-cutover-test"); }, 120_000);
afterAll(async () => { await replica?.stop(); });

it("rehearses the legacy index cutover, preserves the existing identity and enforces three valid seats", async () => {
  const db = mongoose.connection.db!;
  const users = db.collection<{ _id: string; role: string; active: boolean; superAdminSeat?: number; version?: number }>("users");
  const first = { _id: "original", role: "super_admin", active: true, version: 7 };
  await users.insertOne(first);
  await users.createIndex({ role: 1 }, { name: "one_super_admin", unique: true, partialFilterExpression: {role:"super_admin"} });
  const before = await migrateSharedSuperAdmins(db);
  expect(before).toMatchObject({active:1, missingSeats:1, legacyIndex:true, conflicts:[]});
  expect(await users.findOne({_id:"original"})).toEqual(first);
  const apply = { digest:before.digest, backupRef:"disposable-fixture", writersStopped:true };
  await expect(migrateSharedSuperAdmins(db,{...apply, digest:"stale"})).rejects.toThrow();
  const after = await migrateSharedSuperAdmins(db,apply);
  expect(after).toMatchObject({missingSeats:0, legacyIndex:false, seatValidation:true, seatIndex:true, conflicts:[]});
  expect(await users.findOne({_id:"original"})).toEqual({...first,superAdminSeat:1});
  expect(await migrateSharedSuperAdmins(db,{...apply,digest:after.digest})).toEqual(after);
  await users.insertMany([2,3].map(superAdminSeat=>({_id:String(superAdminSeat),role:"super_admin",active:true,superAdminSeat})));
  for (const seat of [undefined,1,4]) {
    await expect(users.insertOne({_id:"fourth",role:"super_admin",active:true,superAdminSeat:seat})).rejects.toThrow();
  }
  await db.collection("userinvitations").insertOne({role:"super_admin",status:"pending",expiresAt:new Date(Date.now()+60_000)});
  expect((await migrateSharedSuperAdmins(db)).conflicts).toContain("INVALID_MEMBERSHIP_COUNT");
});
