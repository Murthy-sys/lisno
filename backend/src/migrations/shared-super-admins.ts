import "dotenv/config";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { mongo } from "mongoose";

const legacyName = "one_super_admin";
const seatName = "active_super_admin_seat";
const member = { role: "super_admin", active: true };
const seatFilter = { ...member, superAdminSeat: { $type: "number" } };
const seatRule = { $or: [{ role: { $ne: "super_admin" } }, { active: { $ne: true } }, { $jsonSchema: { required: ["superAdminSeat"], properties: { superAdminSeat: { enum: [1, 2, 3] } } } }] };
type User = { _id: string; superAdminSeat?: number | null; role: string; active: boolean; deletedAt?: Date | null };

function hasSeatRule(validator: mongo.Document): boolean {
  return isDeepStrictEqual(validator, seatRule) || (Array.isArray(validator.$and) && validator.$and.some((rule: unknown) => isDeepStrictEqual(rule, seatRule)));
}

async function inspect(db: mongo.Db) {
  const info = await db.listCollections({ name: "users" }, { nameOnly: false }).next();
  if (!info) throw new Error("Users collection must exist before migration.");
  const users = db.collection<User>("users");
  const [admins, indexes, reserved] = await Promise.all([
    users.find(member, { projection: { _id: 1, superAdminSeat: 1, deletedAt: 1 } }).sort({ _id: 1 }).toArray(),
    users.indexes(),
    db.collection("userinvitations").countDocuments({ role: "super_admin", status: "pending", expiresAt: { $gt: new Date() } })
  ]);
  const conflicts: string[] = [];
  if (admins.length === 0 || admins.length + reserved > 3) conflicts.push("INVALID_MEMBERSHIP_COUNT");
  if (admins.some(admin => admin.deletedAt)) conflicts.push("DELETED_ACTIVE_MEMBER");
  const seats = admins.flatMap(admin => admin.superAdminSeat == null ? [] : [admin.superAdminSeat]);
  if (seats.some(seat => ![1, 2, 3].includes(seat)) || new Set(seats).size !== seats.length) conflicts.push("INVALID_EXISTING_SEATS");
  const legacy = indexes.find(index => index.name === legacyName);
  const index = indexes.find(index => index.name === seatName);
  if (legacy && (!isDeepStrictEqual(legacy.key, { role: 1 }) || !legacy.unique || !isDeepStrictEqual(legacy.partialFilterExpression, { role: "super_admin" }))) conflicts.push("UNRECOGNIZED_LEGACY_INDEX");
  if (index && (!isDeepStrictEqual(index.key, { superAdminSeat: 1 }) || !index.unique || !isDeepStrictEqual(index.partialFilterExpression, seatFilter))) conflicts.push("INCOMPATIBLE_SEAT_INDEX");
  if (indexes.some(i => i.name !== legacyName && i.unique && isDeepStrictEqual(i.key, { role: 1 }))) conflicts.push("UNRECOGNIZED_ROLE_INDEX");
  const validator = info.options?.validator ?? {};
  if (info.options?.validationAction === "warn" || (info.options?.validationLevel && info.options.validationLevel !== "strict")) conflicts.push("REVIEW_EXISTING_VALIDATION_POLICY");
  const missing = admins.filter(admin => admin.superAdminSeat == null);
  const digest = createHash("sha256").update(JSON.stringify([db.databaseName, info.info?.uuid, admins, reserved, indexes, info.options])).digest("hex");
  return { legacy, index, validator, missing, seats, report: { digest, active: admins.length, reserved, missingSeats: missing.length, legacyIndex: !!legacy, seatIndex: !!index, seatValidation: hasSeatRule(validator), conflicts } };
}

/** The operator quiesces membership writers for DDL, which cannot be combined with the data transaction. */
export async function migrateSharedSuperAdmins(db: mongo.Db, apply?: { digest: string; backupRef: string; writersStopped: boolean }) {
  const state = await inspect(db);
  if (!apply) return state.report;
  if (!apply.writersStopped || !apply.backupRef.trim() || state.report.digest !== apply.digest || state.report.conflicts.length) {
    throw new Error("Apply requires a matching clean dry run, backup reference and quiesced writers.");
  }
  const users = db.collection<User>("users");
  const free = [1, 2, 3].filter(seat => !state.seats.includes(seat));
  for (const [index, admin] of state.missing.entries()) {
    const write = await users.updateOne({ _id: admin._id, ...member, deletedAt: null, superAdminSeat: null }, { $set: { superAdminSeat: free[index]! } });
    if (write.matchedCount !== 1) throw new Error("Membership changed during cutover.");
  }
  if (!state.index) await users.createIndex({ superAdminSeat: 1 }, { name: seatName, partialFilterExpression: seatFilter, unique: true });
  if (!hasSeatRule(state.validator)) {
    const validator = Object.keys(state.validator).length ? { $and: [state.validator, seatRule] } : seatRule;
    await db.command({ collMod: "users", validator });
  }
  const ready = (await inspect(db)).report;
  if (ready.conflicts.length || ready.missingSeats || !ready.seatIndex || !ready.seatValidation) throw new Error("Replacement constraint could not be verified.");
  if (state.legacy) await users.dropIndex(legacyName);
  return (await inspect(db)).report;
}

async function main() {
  const { MONGODB_URI, SUPER_ADMIN_DB, SUPER_ADMIN_DRY_RUN, SUPER_ADMIN_BACKUP_REF, SUPER_ADMIN_WRITERS_STOPPED } = process.env;
  const args = process.argv.slice(2);
  if (!MONGODB_URI || !SUPER_ADMIN_DB || (args.length && !(args.length === 1 && args[0] === "--apply"))) throw new Error("Invalid target or arguments.");
  const client = new mongo.MongoClient(MONGODB_URI);
  try {
    await client.connect();
    const db = client.db();
    if (db.databaseName !== SUPER_ADMIN_DB) throw new Error("Database target mismatch.");
    const report = await migrateSharedSuperAdmins(db, args.length ? { digest: SUPER_ADMIN_DRY_RUN ?? "", backupRef: SUPER_ADMIN_BACKUP_REF ?? "", writersStopped: SUPER_ADMIN_WRITERS_STOPPED === "yes" } : undefined);
    console.log(JSON.stringify(report));
    if (report.conflicts.length) process.exitCode = 1;
  } finally { await client.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Shared Super Admin migration did not complete. Check target, backup, dry run and index state."); process.exitCode = 1; });
}
