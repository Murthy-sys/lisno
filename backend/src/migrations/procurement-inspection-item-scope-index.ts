/** Explicit operator transition only. No model imports, record writes, or startup execution. */
import { writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { mongo } from "mongoose";

const definitions = [
  { collection: "procurementinspectionvisits", name: "inspection_original_scope_time", key: { projectId: 1, scopeId: 1, inspectedAt: 1 }, unique: true, partialFilterExpression: { isOriginal: true } },
  { collection: "procurementinspectionvisits", name: "inspection_scope_history", key: { projectId: 1, scopeId: 1, recordedAt: -1, _id: 1 } },
  { collection: "procurementinspectionschedules", name: "inspection_schedule_item_scope", key: { projectId: 1, scopeId: 1 }, unique: true, partialFilterExpression: { scopeId: { $type: "string" } } },
  { collection: "procurementinspectionvisits", name: "projectId_1_rootVisitId_1_revision_1", key: { projectId: 1, rootVisitId: 1, revision: 1 }, unique: true },
  { collection: "procurementinspectionvisits", name: "projectId_1_slotId_1", key: { projectId: 1, slotId: 1 }, unique: true, partialFilterExpression: { slotId: { $type: "string" }, isOriginal: true } },
  { collection: "procurementinspectionvisits", name: "projectId_1_recordedAt_-1__id_1", key: { projectId: 1, recordedAt: -1, _id: 1 } },
  { collection: "procurementinspectionschedules", name: "ownerId_1_projectId_1", key: { ownerId: 1, projectId: 1 } }
] as const;
const legacyName = "projectId_1_inspectedAt_1";
const legacyKey = { projectId: 1, inspectedAt: 1 } as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Mode = "dry-run" | "apply" | "rollback";
async function indexes(collection: mongo.Collection) {
  try { return await collection.listIndexes().toArray(); }
  catch (error) { if (error instanceof mongo.MongoServerError && error.code === 26) return []; throw error; }
}
function exact(index: mongo.IndexDescriptionInfo, definition: { key: object; unique?: boolean; partialFilterExpression?: object }) {
  return same(index.key, definition.key) && Boolean(index.unique) === Boolean(definition.unique)
    && same(index.partialFilterExpression, definition.partialFilterExpression) && !index.sparse && !index.collation
    && !index.hidden && index.expireAfterSeconds === undefined && !index.prepareUnique;
}
async function duplicateCount(collection: mongo.Collection, match: object, group: object) {
  const result = await collection.aggregate([{ $match: match }, { $group: { _id: group, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } }, { $count: "count" }]).toArray();
  return Number(result[0]?.count ?? 0);
}
export async function inspectInspectionScopeIndexes(db: mongo.Db) {
  const visits = db.collection("procurementinspectionvisits"), schedules = db.collection("procurementinspectionschedules");
  const inventory = { procurementinspectionvisits: await indexes(visits), procurementinspectionschedules: await indexes(schedules) };
  const conflicts: string[] = [];
  for (const definition of definitions) {
    const found = inventory[definition.collection].find(index => index.name === definition.name);
    if (found && !exact(found, definition)) conflicts.push(`Unexpected index definition: ${definition.name}`);
  }
  const legacy = inventory.procurementinspectionvisits.find(index => index.name === legacyName);
  if (legacy && !exact(legacy, { key: legacyKey, unique: true, partialFilterExpression: { isOriginal: true } })) conflicts.push("Unexpected legacy timestamp index");
  const knownVisitKeys = [legacyKey, { projectId: 1, rootVisitId: 1, revision: 1 }, { projectId: 1, slotId: 1 }, definitions[0].key];
  for (const index of inventory.procurementinspectionvisits) {
    if (index.unique && index.name !== "_id_" && !knownVisitKeys.some(key => same(key, index.key))) conflicts.push(`Unrecognized visit uniqueness index: ${index.name}`);
    if (same(index.key, legacyKey) && index.name !== legacyName) conflicts.push(`Unexpected timestamp index name: ${index.name}`);
  }
  for (const index of inventory.procurementinspectionschedules) {
    if (index.unique && index.name !== "_id_" && index.name !== definitions[2].name) conflicts.push(`Unrecognized schedule uniqueness index: ${index.name}`);
  }
  const scopedVisitDuplicates = await duplicateCount(visits, { isOriginal: true }, { projectId: "$projectId", scopeId: { $ifNull: ["$scopeId", null] }, inspectedAt: "$inspectedAt" });
  const scheduleDuplicates = await duplicateCount(schedules, { scopeId: { $type: "string" } }, { projectId: "$projectId", scopeId: "$scopeId" });
  const rollbackDuplicates = await duplicateCount(visits, { isOriginal: true }, { projectId: "$projectId", inspectedAt: "$inspectedAt" });
  const revisionDuplicates = await duplicateCount(visits, {}, { projectId: "$projectId", rootVisitId: "$rootVisitId", revision: "$revision" });
  const slotDuplicates = await duplicateCount(visits, { isOriginal: true, slotId: { $type: "string" } }, { projectId: "$projectId", slotId: "$slotId" });
  const invalidScopes = await schedules.countDocuments({ scopeId: { $exists: true }, $or: [
    { scopeId: { $not: { $type: "string" } } }, { scopeId: "" }, { projectId: { $not: { $type: "string" } } }, { projectId: "" },
    { "scope.id": { $not: { $type: "string" } } }, { "scope.projectId": { $not: { $type: "string" } } },
    { $expr: { $ne: ["$scopeId", "$scope.id"] } }, { $expr: { $ne: ["$projectId", "$scope.projectId"] } }
  ] });
  const invalidVisits = await visits.countDocuments({ scopeId: { $exists: true }, $or: [
    { scopeId: { $not: { $type: "string" } } }, { scopeId: "" }, { projectId: { $not: { $type: "string" } } },
    { projectId: "" }, { inspectedAt: { $not: { $type: "date" } } }
  ] });
  return { database: db.databaseName, inventory, conflicts, scopedVisitDuplicates, scheduleDuplicates, rollbackDuplicates, revisionDuplicates, slotDuplicates, invalidScopes, invalidVisits,
    legacyPresent: Boolean(legacy), replacementsPresent: definitions.every(definition => inventory[definition.collection].some(index => index.name === definition.name && exact(index, definition))) };
}

export async function transitionInspectionScopeIndexes(db: mongo.Db, options: {
  mode?: Mode; backupVerified?: boolean; writesQuiesced?: boolean;
  saveMetadata?: (report: Awaited<ReturnType<typeof inspectInspectionScopeIndexes>>) => Promise<void>;
} = {}) {
  const mode = options.mode ?? "dry-run";
  if (!["dry-run", "apply", "rollback"].includes(mode)) throw new Error("Unknown transition mode");
  const before = await inspectInspectionScopeIndexes(db);
  if (mode === "dry-run") return before;
  if (!options.backupVerified || !options.writesQuiesced || !options.saveMetadata) throw new Error("Verified backup, paused writers and exclusive metadata backup are required");
  if (before.conflicts.length || before.scopedVisitDuplicates || before.scheduleDuplicates || before.revisionDuplicates || before.slotDuplicates || before.invalidScopes || before.invalidVisits) throw new Error("Index conflicts or invalid/duplicate scope identities block transition");
  if (mode === "rollback" && before.rollbackDuplicates) throw new Error("Independent visits prevent legacy timestamp uniqueness; retain item-aware readers and pause writers");
  await options.saveMetadata(before);
  const visits = db.collection("procurementinspectionvisits");
  if (mode === "apply") {
    for (const definition of definitions) {
      const { collection, key, ...indexOptions } = definition;
      await db.collection(collection).createIndex(key, indexOptions);
    }
    const protectedState = await inspectInspectionScopeIndexes(db);
    if (!protectedState.replacementsPresent || protectedState.conflicts.length) throw new Error("Replacement protection was not verified; keep writers paused");
    if (protectedState.legacyPresent) await visits.dropIndex(legacyName);
  } else {
    // Retain additive indexes and all item records. This never authorizes singleton-reader rollback.
    await visits.createIndex(legacyKey, { name: legacyName, unique: true, partialFilterExpression: { isOriginal: true } });
  }
  return inspectInspectionScopeIndexes(db);
}

export async function runInspectionScopeIndexCommand(args = process.argv.slice(2)) {
  const allowed = /^(--database=.+|--index-metadata=.+|--apply|--rollback|--backup-verified|--writes-quiesced)$/u;
  if (args.some(arg => !allowed.test(arg)) || new Set(args.map(arg => arg.split("=")[0])).size !== args.length) throw new Error("Invalid or duplicate arguments");
  if (args.includes("--apply") && args.includes("--rollback")) throw new Error("Choose one mode");
  const database = args.find(arg => arg.startsWith("--database="))?.slice(11);
  const uri = process.env.MONGODB_URI;
  if (!database || !uri) throw new Error("Explicit database and securely configured MONGODB_URI required");
  const mode: Mode = args.includes("--apply") ? "apply" : args.includes("--rollback") ? "rollback" : "dry-run";
  const metadata = args.find(arg => arg.startsWith("--index-metadata="))?.slice(17);
  if (mode !== "dry-run" && (!metadata || !isAbsolute(metadata) || !args.includes("--backup-verified") || !args.includes("--writes-quiesced"))) throw new Error("Missing write prerequisites");
  const client = new mongo.MongoClient(uri);
  try {
    await client.connect();
    return await transitionInspectionScopeIndexes(client.db(database), { mode, backupVerified: args.includes("--backup-verified"),
      writesQuiesced: args.includes("--writes-quiesced"), saveMetadata: metadata ? report => writeFile(metadata, JSON.stringify(report, null, 2), { flag: "wx", mode: 0o600 }) : undefined });
  } finally { await client.close(); }
}
