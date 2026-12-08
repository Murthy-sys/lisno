/**
 * Operator runbook (this file never selects a default database):
 * 1. Quiesce every material-option writer, including workbook imports, and verify
 *    a restorable database backup. Capture a final read-only report for the exact target.
 * 2. From backend/: npx tsx scripts/material-type-category-index.ts --database=<target>
 *    Set MONGODB_URI securely in the environment; do not put it in reports or shell history.
 * 3. After explicit target authorization, append --apply --backup-verified
 *    --writes-quiesced --index-metadata=/absolute/new-backup.json. Metadata uses exclusive
 *    creation; never overwrite an earlier snapshot. Check replacementsPresent=true,
 *    legacyPresent=false and empty indexConflicts/scopedDuplicates before resuming writes.
 * 4. To roll back, quiesce writers, take a fresh backup and dry run, then use --rollback
 *    with the same prerequisites and a fresh metadata path. rollbackDuplicates must be
 *    empty. Build legacy protection before reverting application code. If duplicate type
 *    names now span categories, rollback is blocked: retain the new indexes/code or plan
 *    a separately authorized recovery from the verified backup. Never delete or rename
 *    records to make rollback pass. On partial failure, inspect and resume the idempotent
 *    transition with writes still quiesced; no data IDs or references are rewritten.
 */
import { writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { mongo } from "mongoose";

export const MATERIAL_OPTION_COLLECTION = "aiEstimatorKnowledgeMaterialOptions";
export const MATERIAL_OPTION_LEGACY_INDEX = "kind_1_normalizedName_1";
export const MATERIAL_OPTION_GLOBAL_INDEX = "material_option_global_name";
export const MATERIAL_TYPE_CATEGORY_INDEX = "material_type_category_name";
const legacyKey = { kind: 1, normalizedName: 1 } as const;
const typeKey = { categoryId: 1, normalizedName: 1 } as const;
const globalFilter = { kind: { $in: ["brand", "pack_size", "material_category"] } };
const typeFilter = { kind: "material_type" };
type Mode = "dry-run" | "apply" | "rollback";
type Index = mongo.IndexDescriptionInfo;
type Conflict = { kind: string; categoryId?: string | null; normalizedName: string; ids: string[]; count: number };
class IndexTransitionError extends Error {}
export interface MaterialTypeIndexReport {
  mode: Mode;
  database: string;
  collection: string;
  indexes: Index[];
  legacyPresent: boolean;
  replacementsPresent: boolean;
  indexConflicts: string[];
  invalidIds: string[];
  scopedDuplicates: Conflict[];
  rollbackDuplicates: Conflict[];
  recordCount: number;
  instructions: string;
}
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const exact = (index: Index, key: object, filter?: object) => same(index.key, key) && index.unique === true &&
  same(index.partialFilterExpression, filter) && !index.sparse && !index.collation && !index.hidden &&
  index.expireAfterSeconds === undefined && !index.prepareUnique;

/** Native reads only: never load models or auto-create indexes during a dry run. */
export async function inspectMaterialTypeCategoryIndex(collection: mongo.Collection): Promise<MaterialTypeIndexReport> {
  const indexes = await collection.listIndexes().toArray().catch((error: unknown) => {
    if (error instanceof mongo.MongoServerError && error.code === 26) return [] as Index[];
    throw error;
  });
  indexes.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const definitions = [
    { name: MATERIAL_OPTION_LEGACY_INDEX, key: legacyKey, filter: undefined },
    { name: MATERIAL_OPTION_GLOBAL_INDEX, key: legacyKey, filter: globalFilter },
    { name: MATERIAL_TYPE_CATEGORY_INDEX, key: typeKey, filter: typeFilter }
  ];
  const indexConflicts: string[] = [];
  for (const index of indexes) {
    const definition = definitions.find(value => value.name === index.name);
    if (definition && !exact(index, definition.key, definition.filter)) indexConflicts.push(`Unexpected definition for ${index.name}`);
    else if (!definition && index.unique && index.name !== "_id_") indexConflicts.push(`Unrecognized uniqueness index ${index.name}`);
  }
  const invalidIds: string[] = [];
  const scoped = new Map<string, Conflict>();
  const global = new Map<string, Conflict>();
  let recordCount = 0;
  for await (const row of collection.find({}, { projection: { kind: 1, categoryId: 1, normalizedName: 1 } })) {
    recordCount++;
    if (!["brand", "pack_size", "material_category", "material_type"].includes(row.kind) ||
      typeof row.normalizedName !== "string" || !row.normalizedName.trim() ||
      (row.categoryId != null && (typeof row.categoryId !== "string" || !row.categoryId.trim()))) {
      invalidIds.push(String(row._id));
      continue;
    }
    const base = { kind: row.kind as string, normalizedName: row.normalizedName as string };
    const scopedIdentity = { ...base, ...(row.kind === "material_type" ? { categoryId: (row.categoryId ?? null) as string | null } : {}) };
    for (const [map, identity] of [[scoped, scopedIdentity], [global, base]] as const) {
      const key = JSON.stringify(identity);
      const group = map.get(key) ?? { ...identity, ids: [], count: 0 };
      group.ids.push(String(row._id)); group.count++;
      map.set(key, group);
    }
  }
  const duplicates = (map: Map<string, Conflict>) => [...map.values()].filter(row => row.count > 1)
    .map(row => ({ ...row, ids: row.ids.sort() })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return {
    mode: "dry-run", database: collection.dbName, collection: collection.collectionName, indexes,
    legacyPresent: indexes.some(index => index.name === MATERIAL_OPTION_LEGACY_INDEX),
    replacementsPresent: [MATERIAL_OPTION_GLOBAL_INDEX, MATERIAL_TYPE_CATEGORY_INDEX].every(name => indexes.some(index => index.name === name)),
    indexConflicts, invalidIds: invalidIds.sort(), scopedDuplicates: duplicates(scoped), rollbackDuplicates: duplicates(global), recordCount,
    instructions: "Quiesce all material option writes and verify a restorable database backup plus index metadata. Run a final dry run. Apply builds and verifies both replacements before dropping legacy uniqueness. Rollback builds and verifies legacy uniqueness before dropping replacements; same-name types across categories obstruct rollback. Never delete, rename or reparent records to force rollback. Restore the verified backup to an isolated target if recovery requires restoring historical data. Keep writes quiesced after any failure until indexes are inspected and protection verified."
  };
}
function assertReady(report: MaterialTypeIndexReport, mode: Mode) {
  if (report.indexConflicts.length || report.invalidIds.length || report.scopedDuplicates.length)
    throw new IndexTransitionError("Resolve reported index definitions, invalid identities and scoped duplicates before index writes.");
  if (mode === "rollback" && report.rollbackDuplicates.length)
    throw new IndexTransitionError("Rollback refused: cross-category duplicate type names prevent restoring global uniqueness. No records were changed.");
}

/** No record mutations. On failure existing protection is retained, and a fresh invocation can resume. */
export async function migrateMaterialTypeCategoryIndex(collection: mongo.Collection, options: {
  mode?: Mode; backupVerified?: boolean; writesQuiesced?: boolean;
  backupIndexMetadata?: (report: MaterialTypeIndexReport) => Promise<void>;
} = {}): Promise<MaterialTypeIndexReport> {
  const mode = options.mode ?? "dry-run";
  if (!["dry-run", "apply", "rollback"].includes(mode)) throw new IndexTransitionError("Unknown index transition mode.");
  const report = await inspectMaterialTypeCategoryIndex(collection);
  if (mode === "dry-run") return report;
  assertReady(report, mode);
  if (!options.backupVerified || !options.writesQuiesced || !options.backupIndexMetadata)
    throw new IndexTransitionError("Index writes require verified backup, captured metadata and quiesced writes.");
  const reached = (state: MaterialTypeIndexReport) => mode === "apply" ? state.replacementsPresent && !state.legacyPresent :
    state.legacyPresent && !state.indexes.some(index => [MATERIAL_OPTION_GLOBAL_INDEX, MATERIAL_TYPE_CATEGORY_INDEX].includes(String(index.name)));
  if (reached(report)) return { ...report, mode };
  await options.backupIndexMetadata(report);
  const ready = await inspectMaterialTypeCategoryIndex(collection);
  assertReady(ready, mode);
  if (!same(ready.indexes, report.indexes)) throw new IndexTransitionError("Index metadata changed; capture a fresh dry run.");
  if (mode === "apply") {
    await collection.createIndex(legacyKey, { name: MATERIAL_OPTION_GLOBAL_INDEX, unique: true, partialFilterExpression: globalFilter });
    await collection.createIndex(typeKey, { name: MATERIAL_TYPE_CATEGORY_INDEX, unique: true, partialFilterExpression: typeFilter });
  } else {
    await collection.createIndex(legacyKey, { name: MATERIAL_OPTION_LEGACY_INDEX, unique: true });
  }
  const protectedReport = await inspectMaterialTypeCategoryIndex(collection);
  assertReady(protectedReport, mode);
  if (!(mode === "apply" ? protectedReport.replacementsPresent : protectedReport.legacyPresent))
    throw new IndexTransitionError("Required protection was not verified. Previous indexes retained.");
  for (const name of mode === "apply" ? [MATERIAL_OPTION_LEGACY_INDEX] : [MATERIAL_OPTION_GLOBAL_INDEX, MATERIAL_TYPE_CATEGORY_INDEX]) {
    if (protectedReport.indexes.some(index => index.name === name)) await collection.dropIndex(name);
  }
  const final = await inspectMaterialTypeCategoryIndex(collection);
  assertReady(final, mode);
  if (!reached(final)) throw new IndexTransitionError("Final index state differs from requested state. Keep writes quiesced and inspect again.");
  return { ...final, mode };
}

/** Explicit server and database, dry-run by default; credentials are never printed. */
export async function runMaterialTypeCategoryIndexCommand(argv = process.argv.slice(2), env = process.env): Promise<MaterialTypeIndexReport> {
  const modes = argv.filter(arg => ["--dry-run", "--apply", "--rollback"].includes(arg));
  const databases = argv.filter(arg => arg.startsWith("--database="));
  const metadata = argv.filter(arg => arg.startsWith("--index-metadata="));
  if (modes.length > 1 || databases.length !== 1 || !databases[0]?.slice(11).trim() || metadata.length > 1 ||
    new Set(argv).size !== argv.length || argv.some(arg =>
      !["--dry-run", "--apply", "--rollback", "--backup-verified", "--writes-quiesced"].includes(arg) &&
      !arg.startsWith("--database=") && !arg.startsWith("--index-metadata=")))
    throw new IndexTransitionError("Use --database=<name> [--dry-run | --apply | --rollback] [--backup-verified --writes-quiesced --index-metadata=/absolute/path.json].");
  const mode: Mode = modes.includes("--apply") ? "apply" : modes.includes("--rollback") ? "rollback" : "dry-run";
  const database = databases[0].slice(11);
  const metadataPath = metadata[0]?.slice(17);
  if (mode !== "dry-run" && (!argv.includes("--backup-verified") || !argv.includes("--writes-quiesced") || !metadataPath || !isAbsolute(metadataPath)))
    throw new IndexTransitionError("Index writes require verified backup, quiesced writes and an absolute metadata backup path.");
  if (!env.MONGODB_URI) throw new IndexTransitionError("MONGODB_URI is required; no default server is selected.");
  const client = new mongo.MongoClient(env.MONGODB_URI);
  try {
    await client.connect();
    return await migrateMaterialTypeCategoryIndex(client.db(database).collection(MATERIAL_OPTION_COLLECTION), {
      mode, backupVerified: argv.includes("--backup-verified"), writesQuiesced: argv.includes("--writes-quiesced"),
      backupIndexMetadata: metadataPath ? report => writeFile(metadataPath,
        JSON.stringify({ recordedAt: new Date().toISOString(), ...report }, null, 2), { flag: "wx", mode: 0o600 }) : undefined
    });
  } finally { await client.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMaterialTypeCategoryIndexCommand().then(report => {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.indexConflicts.length || report.invalidIds.length || report.scopedDuplicates.length) process.exitCode = 1;
  }).catch(error => {
    process.stderr.write(`Material type index transition failed: ${error instanceof IndexTransitionError ? error.message : "Check the target, backup and dry-run report; material option writes must remain quiesced until index state is verified."}\n`);
    process.exitCode = 1;
  });
}
