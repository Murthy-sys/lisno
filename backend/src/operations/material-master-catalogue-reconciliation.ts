import "dotenv/config";
import { pathToFileURL } from "node:url";
import mongoose, { type ClientSession } from "mongoose";
import { createKnowledgeContentDigest, normalizeKnowledgeIdentity } from "../domain/ai-estimator-knowledge.js";
import type { MaterialMasterOptionKind } from "../domain/material-master-options.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel as Option } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { UserModel } from "../models/User.js";
import { createMemoryRepository } from "../repositories/memory.js";
import { aiEstimatorKnowledgeActorGuard } from "../services/ai-estimator-knowledge-actor.js";
import { createAuditService, type AuditService } from "../services/audit.service.js";
import type { PublicUser } from "../services/auth.service.js";

export const MATERIAL_MASTER_SEED = [
  { name: "Flooring & Tiles", types: ["Vitrified Tiles", "Ceramic Tiles", "Porcelain Tiles", "Wooden Flooring"] },
  { name: "Natural Stones", types: [] },
  { name: "Plywood & Wood Boards", types: ["Commercial Plywood", "BWP Plywood", "MDF", "HDHMR", "WPC"] },
  { name: "Laminates & Decorative Surfaces", types: ["HPL", "Acrylic", "PET", "PVC", "Natural Veneer"] },
  { name: "Furniture & Modular Hardware", types: ["Hinges", "Drawer Channels", "Handles", "Kitchen Baskets"] },
  { name: "Paints & Coatings", types: ["Interior Emulsion", "Exterior Paint", "Primer", "Texture Paint"] },
  { name: "Gypsum & Ceiling Materials", types: [] },
  { name: "Electrical Materials", types: ["Wires", "Switches", "Sockets", "MCB", "LED Lights"] },
  { name: "Lighting Fixtures", types: [] },
  { name: "Plumbing Materials", types: [] },
  { name: "Sanitaryware & Bathroom Fittings", types: [] },
  { name: "Glass & Mirrors", types: [] },
  { name: "Aluminium & Metal", types: [] },
  { name: "Doors & Windows", types: [] },
  { name: "Furniture & Cabinetry", types: [] },
  { name: "Upholstery & Soft Furnishings", types: [] },
  { name: "Adhesives & Construction Chemicals", types: [] },
  { name: "Appliances & Equipment", types: [] }
] as const;

type Master = {
  _id: string;
  kind: string;
  normalizedName: string;
  name: string;
  active?: boolean;
  categoryId?: string | null;
  version?: number;
};
type EvidenceSource = "revision" | "material_name" | "specification";
type PairEvidence = { materialTypeId: string; categoryId: string; source: EvidenceSource };
type Backfill = { typeId: string; categoryId: string; expectedVersion?: number };
type SeedItem = { _id: string; kind: MaterialMasterOptionKind; name: string; normalizedName: string; displayOrder: number; categoryId?: string };
type SeedConflict = { kind: MaterialMasterOptionKind; name: string; existingId: string; reason: "identifier_in_use" | "inactive" | "parent_mismatch" | "missing_parent" | "ambiguous_identity" };
type ReconciliationResult = {
  typeId: string;
  name: string;
  status: "already_linked" | "backfill_ready" | "missing_evidence" | "conflicting_evidence" | "unavailable_category";
  categoryId?: string;
  evidence: { categoryId: string; sources: EvidenceSource[] }[];
};

function seedId(kind: MaterialMasterOptionKind, name: string) {
  return `material-option-seed-${createKnowledgeContentDigest([kind, normalizeKnowledgeIdentity(name)]).slice(0, 32)}`;
}

export function buildMaterialMasterReconciliation(dbName: string, options: readonly Master[], evidence: readonly PairEvidence[], includeSeed: boolean) {
  const categories = new Map(options.filter(row => row.kind === "material_category").map(row => [row._id, row]));
  const optionsByIdentity = new Map<string, Master[]>();
  for (const row of options) {
    const key = JSON.stringify([row.kind, row.normalizedName]);
    optionsByIdentity.set(key, [...(optionsByIdentity.get(key) ?? []), row].sort((a, b) => a._id.localeCompare(b._id)));
  }
  const ids = new Map(options.map(row => [row._id, row]));
  const evidenceByType = new Map<string, Map<string, Set<EvidenceSource>>>();
  for (const row of evidence) {
    const pairs = evidenceByType.get(row.materialTypeId) ?? new Map<string, Set<EvidenceSource>>();
    const sources = pairs.get(row.categoryId) ?? new Set<EvidenceSource>();
    sources.add(row.source);
    pairs.set(row.categoryId, sources);
    evidenceByType.set(row.materialTypeId, pairs);
  }

  const reconciliations: ReconciliationResult[] = [];
  const backfill: Backfill[] = [];
  for (const type of options.filter(row => row.kind === "material_type").sort((a, b) => a._id.localeCompare(b._id))) {
    const candidates = [...(evidenceByType.get(type._id) ?? [])].sort(([a], [b]) => a.localeCompare(b))
      .map(([categoryId, sources]) => ({ categoryId, sources: [...sources].sort() }));
    const common = { typeId: type._id, name: type.name, evidence: candidates };
    if (type.categoryId) {
      const status = candidates.some(candidate => candidate.categoryId !== type.categoryId) ? "conflicting_evidence"
        : !categories.has(type.categoryId) || categories.get(type.categoryId)?.active === false ? "unavailable_category" : "already_linked";
      reconciliations.push({ ...common, categoryId: type.categoryId, status });
    } else if (candidates.length !== 1) {
      reconciliations.push({ ...common, status: candidates.length ? "conflicting_evidence" : "missing_evidence" });
    } else {
      const categoryId = candidates[0]!.categoryId;
      const category = categories.get(categoryId);
      if (category && category.active !== false) {
        reconciliations.push({ ...common, categoryId, status: "backfill_ready" });
        backfill.push({ typeId: type._id, categoryId, expectedVersion: type.version });
      } else {
        reconciliations.push({ ...common, categoryId, status: "unavailable_category" });
      }
    }
  }

  // A legacy parent inferred from evidence must not collide with a saved or another inferred identity.
  const proposedParents = new Map(backfill.map(row => [row.typeId, row.categoryId]));
  const blockedBackfill = new Set(backfill.filter(item => {
    const current = ids.get(item.typeId)!;
    const sameName = optionsByIdentity.get(JSON.stringify(["material_type", current.normalizedName])) ?? [];
    return sameName.some(other => other._id !== item.typeId &&
      (other.categoryId ?? proposedParents.get(other._id)) === item.categoryId);
  }).map(item => item.typeId));
  for (const row of reconciliations) {
    if (blockedBackfill.has(row.typeId)) row.status = "conflicting_evidence";
  }
  for (let index = backfill.length - 1; index >= 0; index--) {
    if (blockedBackfill.has(backfill[index]!.typeId)) backfill.splice(index, 1);
  }

  const seed: SeedItem[] = [];
  const seedConflicts: SeedConflict[] = [];
  if (includeSeed) {
    const inferredParent = new Map(backfill.map(row => [row.typeId, row.categoryId]));
    const ensureSeed = (kind: MaterialMasterOptionKind, name: string, displayOrder: number, categoryId?: string): string | undefined => {
      const normalizedName = normalizeKnowledgeIdentity(name);
      const candidates = optionsByIdentity.get(JSON.stringify([kind, normalizedName])) ?? [];
      const matching = kind === "material_type" ? candidates.filter(row =>
        (row.categoryId ?? inferredParent.get(row._id)) === categoryId) : candidates;
      if (matching.length > 1) {
        for (const row of matching) seedConflicts.push({ kind, name, existingId: row._id, reason: "ambiguous_identity" });
        return undefined;
      }
      const current = matching[0];
      if (!current && candidates.length) {
        for (const row of candidates) {
          const parent = row.categoryId ?? inferredParent.get(row._id);
          seedConflicts.push({ kind, name, existingId: row._id,
            reason: row.active === false ? "inactive" : parent ? "parent_mismatch" : "missing_parent" });
        }
        return undefined;
      }
      if (current) {
        const parent = current.categoryId ?? inferredParent.get(current._id);
        const reason = current.active === false ? "inactive"
          : kind === "material_type" && parent !== categoryId ? (parent ? "parent_mismatch" : "missing_parent") : undefined;
        if (reason) {
          seedConflicts.push({ kind, name, existingId: current._id, reason });
          return undefined;
        }
        return current._id;
      }
      const _id = seedId(kind, name);
      if (ids.has(_id)) {
        seedConflicts.push({ kind, name, existingId: _id, reason: "identifier_in_use" });
        return undefined;
      }
      seed.push({ _id, kind, name, normalizedName, displayOrder, ...(categoryId ? { categoryId } : {}) });
      return _id;
    };
    for (const [index, group] of MATERIAL_MASTER_SEED.entries()) {
      const categoryId = ensureSeed("material_category", group.name, index + 1);
      if (!categoryId) continue;
      for (const [position, name] of group.types.entries()) {
        ensureSeed("material_type", name, position + 1, categoryId);
      }
    }
  }

  const body = { dbName, includeSeed, reconciliations, backfill, seed, seedConflicts };
  return { ...body, digest: createKnowledgeContentDigest(body) };
}

async function catalogueFacts(session?: ClientSession): Promise<{ options: Master[]; evidence: PairEvidence[] }> {
  const options = await Option.find({ kind: { $in: ["material_category", "material_type"] } })
    .select({ kind: 1, normalizedName: 1, name: 1, categoryId: 1, active: 1, version: 1 }).session(session ?? null).lean().exec();
  const evidence: PairEvidence[] = [];
  function add(materialTypeId: unknown, categoryId: unknown, source: EvidenceSource) {
    if (typeof materialTypeId === "string" && typeof categoryId === "string" && categoryId) {
      evidence.push({ materialTypeId, categoryId, source });
    }
  }
  const revisions = AiEstimatorKnowledgeRevisionModel.find({
    $or: [{ "materialItems.details.categoryId": { $exists: true } }, { "material.details.categoryId": { $exists: true } }]
  }).select({ "material.materialTypeId": 1, "material.details.categoryId": 1,
    "materialItems.materialTypeId": 1, "materialItems.details.categoryId": 1 }).session(session ?? null).lean().cursor();
  for await (const revision of revisions) {
    const items = (revision.materialItems ?? (revision.material ? [revision.material] : [])) as
      { materialTypeId?: string; details?: { categoryId?: string } }[];
    for (const item of items) add(item.materialTypeId, item.details?.categoryId, "revision");
  }
  for await (const row of AiEstimatorKnowledgeMaterialNameModel.find().select({ materialTypeId: 1, categoryId: 1 })
    .session(session ?? null).lean().cursor()) add(row.materialTypeId, row.categoryId, "material_name");
  for await (const row of AiEstimatorKnowledgeMaterialSpecificationModel.find({ categoryId: { $type: "string" } })
    .select({ materialTypeId: 1, categoryId: 1 }).session(session ?? null).lean().cursor()) add(row.materialTypeId, row.categoryId, "specification");
  return { options, evidence };
}

function assertDatabase(dbName: string) {
  if (mongoose.connection.name !== dbName) throw new Error("MATERIAL_MASTER_DATABASE_MISMATCH");
}

export async function inventoryMaterialMasterCatalogue(dbName: string, includeSeed = false, session?: ClientSession) {
  assertDatabase(dbName);
  const { options, evidence } = await catalogueFacts(session);
  return buildMaterialMasterReconciliation(dbName, options, evidence, includeSeed);
}

export async function applyMaterialMasterCatalogue(input: { dbName: string; includeSeed: boolean; expectedDigest: string;
  actor: PublicUser; audit: Pick<AuditService, "appendInMongoTransaction">; now?: () => Date }) {
  assertDatabase(input.dbName);
  return mongoose.connection.transaction(async session => {
    const actor = await aiEstimatorKnowledgeActorGuard.requireMutationActor(input.actor, session);
    const report = await inventoryMaterialMasterCatalogue(input.dbName, input.includeSeed, session);
    if (report.digest !== input.expectedDigest) throw new Error("MATERIAL_MASTER_INVENTORY_STALE");
    const occurredAt = input.now?.() ?? new Date();
    for (const item of report.seed) {
      await Option.create([{ ...item, createdById: actor.id, updatedById: actor.id, active: true, version: 1,
        createdAt: occurredAt, updatedAt: occurredAt }], { session });
      await input.audit.appendInMongoTransaction({
        actorId: actor.id, action: "ai_estimator_knowledge_material_option_created",
        entityType: "ai_estimator_knowledge_material_option", entityId: item._id, occurredAt: occurredAt.toISOString(),
        newValues: { ...item, active: true, version: 1, source: "material_master_catalogue_seed" }
      }, session);
    }
    for (const item of report.backfill) {
      const version = (item.expectedVersion ?? 1) + 1;
      const updated = await Option.updateOne({
        _id: item.typeId, kind: "material_type", categoryId: null,
        ...(item.expectedVersion === undefined ? { version: { $exists: false } } : { version: item.expectedVersion })
      }, { $set: { categoryId: item.categoryId, version, updatedById: actor.id, updatedAt: occurredAt } },
      { session, runValidators: true, timestamps: false });
      if (updated.modifiedCount !== 1) throw new Error("MATERIAL_MASTER_INVENTORY_STALE");
      await input.audit.appendInMongoTransaction({
        actorId: actor.id, action: "ai_estimator_knowledge_material_configuration_updated",
        entityType: "ai_estimator_knowledge_material_option", entityId: item.typeId, occurredAt: occurredAt.toISOString(),
        oldValues: { categoryId: null, version: item.expectedVersion ?? 1 },
        newValues: { categoryId: item.categoryId, version, source: "material_master_catalogue_reconciliation" }
      }, session);
    }
    return { ...report, applied: report.seed.length + report.backfill.length };
  });
}

async function cli(args: string[]) {
  const dbName = args.find(arg => arg.startsWith("--db="))?.slice("--db=".length);
  const digest = args.find(arg => arg.startsWith("--apply="))?.slice("--apply=".length);
  const actorId = args.find(arg => arg.startsWith("--actor="))?.slice("--actor=".length);
  const includeSeed = args.includes("--seed");
  const uri = process.env.MONGODB_URI;
  if (!uri || !dbName || args.some(arg => !["--seed", "--dry-run"].includes(arg) && !/^--(db|actor|apply)=.+/u.test(arg)) ||
    digest && (args.includes("--dry-run") || !actorId || !/^[a-f0-9]{64}$/u.test(digest))) {
    throw new Error("Usage: tsx src/operations/material-master-catalogue-reconciliation.ts --db=NAME [--seed] [--dry-run | --apply=DIGEST --actor=ACTOR_ID]");
  }
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  try {
    assertDatabase(dbName);
    if (!digest) {
      process.stdout.write(`${JSON.stringify(await inventoryMaterialMasterCatalogue(dbName, includeSeed), null, 2)}\n`);
      return;
    }
    const actor = await UserModel.findOne({ _id: actorId, role: "super_admin", active: true, deletedAt: null }).lean();
    if (!actor) throw new Error("MATERIAL_MASTER_SUPER_ADMIN_REQUIRED");
    const report = await applyMaterialMasterCatalogue({
      dbName, includeSeed, expectedDigest: digest, audit: createAuditService(createMemoryRepository()),
      actor: { id: String(actor._id), role: actor.role, email: actor.email, name: actor.name }
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  cli(process.argv.slice(2)).catch(error => {
    process.stderr.write(error instanceof Error && /^(?:Usage:|MATERIAL_MASTER_[A-Z_]+$)/u.test(error.message)
      ? `${error.message}\n` : "Material catalogue reconciliation failed. Review the database connection and transaction support.\n");
    process.exitCode = 1;
  });
}
