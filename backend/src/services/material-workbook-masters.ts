import { mongo, type ClientSession } from "mongoose";
import { ApiError } from "../middleware/errors.js";
import { createKnowledgeContentDigest, normalizeKnowledgeIdentity as normalize } from "../domain/ai-estimator-knowledge.js";
import type { KnowledgeMaterialItem } from "../domain/ai-estimator-knowledge-material.js";
import { AiEstimatorKnowledgeMaterialOptionModel as Options } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialNameModel as Names } from "../models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeUomModel as Units } from "../models/AiEstimatorKnowledgeUom.js";
import { aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { workbookTypeCategory, type WorkbookOption, type WorkbookReferenceContext } from "./material-workbook-labels.js";

export type WorkbookMaster = {
  id: string; kind: "brand" | "material_category" | "material_type" | "material_name" | "unit"; name: string;
  categoryId?: string; categoryName?: string; materialTypeId?: string; materialTypeName?: string;
  purposes?: ("material" | "pack")[];
};
/** Internal preview-only references. Never accepted from an HTTP body or used on the write path. */
export type WorkbookMasterOverlay = readonly WorkbookMaster[];
export const workbookMasterDisclosure = ({ id: _id, categoryId: _category, materialTypeId: _type, ...master }: WorkbookMaster) => master;
const masterId = (kind: WorkbookMaster["kind"], name: string, parents: string[] = []) =>
  `workbook-master-${createKnowledgeContentDigest([kind, normalize(name), ...parents]).slice(0, 40)}`;
// Names are mutable while IDs are immutable. A renamed imported master can still
// occupy its original name-derived ID. Probe deterministic alternatives so preview
// and Apply agree, including when several historical renames occupy earlier IDs.
async function availableMasterId(kind: WorkbookMaster["kind"], name: string, parents: string[], session?: ClientSession) {
  const base = masterId(kind, name, parents);
  for (let attempt = 0; ; attempt += 1) {
    const candidate = attempt === 0 ? base
      : `workbook-master-${createKnowledgeContentDigest([base, attempt]).slice(0, 40)}`;
    const occupied = kind === "unit" ? await Units.exists({ _id: candidate }).session(session ?? null)
      : kind === "material_name" ? await Names.exists({ _id: candidate }).session(session ?? null)
        : await Options.exists({ _id: candidate }).session(session ?? null);
    if (!occupied) return candidate;
  }
}

const displayName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/gu, " ");

type InputRow = { row: number; id?: string; values: {
  brandName?: string; materialTypeName?: string; materialTypeId?: unknown; materialCategoryName?: string;
  materialName?: string; materialUnitName?: string; packUnitName?: string; brandProducts?: Record<string, unknown>;
}; specificationRows?: readonly { brand?: string }[] };

export async function planWorkbookMasters(actor: PublicUser, rows: readonly InputRow[], saved: readonly KnowledgeMaterialItem[],
  options: WorkbookOption[], references: WorkbookReferenceContext, session?: ClientSession) {
  const masters: WorkbookMaster[] = [];
  const issues: { row: number; column: string; message: string }[] = [];
  function problem(row: number, column: string, message: string) { issues.push({ row, column, message }); }
  function valid(name: string, row: number, column: string) {
    const normalized = normalize(name);
    if (!normalized || normalized.length > 200 || /[\u0000-\u001f\u007f]/u.test(name)) {
      problem(row, column, "Use a valid name with 1 to 200 characters."); return false;
    }
    return true;
  }
  async function option(kind: WorkbookOption["kind"], name: string, row: number, column: string, categoryId?: string, savedId?: string, savedCategoryId?: string) {
    if (!valid(name, row, column)) return;
    const matches = options.filter(candidate => candidate.kind === kind && normalize(candidate.name) === normalize(name) &&
      (kind !== "material_type" || !categoryId || candidate.categoryId === categoryId ||
        (candidate.id === savedId && !candidate.categoryId && categoryId === savedCategoryId)));
    const savedMatch = matches.find(candidate => candidate.id === savedId);
    if (savedMatch && savedMatch.active !== false) return savedMatch.id;
    const ids = new Set(matches.map(candidate => candidate.id));
    if (matches.length) {
      const found = matches[0]!;
      if (ids.size !== 1 || matches.some(candidate => candidate.active === false)) {
        problem(row, column, "The name matches an inactive or ambiguous master. Choose an active unique name."); return;
      }
      return found.id;
    }
    if (kind === "material_type" && !categoryId) {
      problem(row, column, "Enter a Material Category for the new Material Type."); return;
    }
    const id = await availableMasterId(kind, name, kind === "material_type" && categoryId ? [categoryId] : [], session);
    const master: WorkbookMaster = { id, kind, name: displayName(name), ...(categoryId && { categoryId,
      categoryName: options.find(candidate => candidate.id === categoryId)?.name }) };
    masters.push(master);
    options.push({ ...master, kind, active: true });
    return id;
  }
  for (const row of rows) {
    const value = row.values;
    const prior = saved.find(item => item.id === row.id);
    const categoryId = value.materialCategoryName
      ? await option("material_category", value.materialCategoryName, row.row, "Material Category") : workbookTypeCategory(options, undefined, prior);
    const categoryFailed = !!value.materialCategoryName && !categoryId;
    const typeId = categoryFailed ? undefined : value.materialTypeName
      ? await option("material_type", value.materialTypeName, row.row, "Material Type", categoryId, prior?.materialTypeId, prior?.details?.categoryId)
      : typeof value.materialTypeId === "string" ? value.materialTypeId : prior?.materialTypeId;
    const resolvedCategory = categoryId ?? options.find(candidate => candidate.id === typeId)?.categoryId;
    for (const brand of [value.brandName, ...Object.keys(value.brandProducts ?? {}), ...(row.specificationRows ?? []).map(child => child.brand)]) {
      if (brand) await option("brand", brand, row.row, "Brand");
    }
    if (value.materialName && valid(value.materialName, row.row, "Material Name")) {
      if (!resolvedCategory || !typeId) {
        if (!issues.some(issue => issue.row === row.row && ["Material Category", "Material Type"].includes(issue.column))) {
          problem(row.row, "Material Name", "Choose a Material Category and Type for the Material Name.");
        }
      }
      else if (!references.names.some(candidate => normalize(candidate.name) === normalize(value.materialName!) &&
        candidate.categoryId === resolvedCategory && candidate.materialTypeId === typeId)) {
        const master: WorkbookMaster = { id: await availableMasterId("material_name", value.materialName, [resolvedCategory, typeId], session),
          kind: "material_name", name: displayName(value.materialName), categoryId: resolvedCategory, materialTypeId: typeId,
          categoryName: options.find(candidate => candidate.id === resolvedCategory)?.name,
          materialTypeName: options.find(candidate => candidate.id === typeId)?.name };
        masters.push(master);
        references.names.push({ id: master.id, name: master.name, categoryId: resolvedCategory, materialTypeId: typeId });
      }
    }
    for (const [label, purpose, column] of [[value.materialUnitName, "material", "Material Unit"], [value.packUnitName, "pack", "Pack Unit"]] as const) {
      if (!label || !valid(label, row.row, column)) continue;
      const matches = references.units.filter(unit => [unit.name, ...(unit.aliases ?? [])].some(name => normalize(name) === normalize(label)));
      if (matches.length) {
        if (matches.length !== 1 || matches[0]!.status !== "active") problem(row.row, column, "Choose an active, unambiguous unit name or code.");
        const proposed = masters.find(master => master.kind === "unit" && master.id === matches[0]?.id);
        if (proposed && !proposed.purposes!.includes(purpose)) proposed.purposes!.push(purpose);
      } else {
        const master: WorkbookMaster = { id: await availableMasterId("unit", label, [], session), kind: "unit", name: displayName(label), purposes: [purpose] };
        masters.push(master);
        references.units.push({ id: master.id, name: master.name, status: "active" });
      }
    }
  }
  if (masters.some(master => master.kind === "material_name")) await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor, session);
  return { masters, issues };
}

export function usedWorkbookMasters(masters: WorkbookMasterOverlay, changes: readonly { value: Partial<KnowledgeMaterialItem> }[]) {
  const used = new Set(changes.flatMap(({ value }) => [value.brandId, value.materialTypeId, value.details?.categoryId,
    value.details?.materialId, value.details?.materialUnitId, value.details?.packUnitId]).filter(Boolean));
  for (const master of masters) if (used.has(master.id)) { if (master.categoryId) used.add(master.categoryId); if (master.materialTypeId) used.add(master.materialTypeId); }
  return masters.filter(master => used.has(master.id));
}

export async function persistWorkbookMasters(actor: PublicUser, masters: WorkbookMasterOverlay, session: ClientSession,
  audit: Pick<AuditService, "appendInMongoTransaction">, now: () => Date) {
  if (!session.inTransaction()) throw new Error("Workbook masters require a transaction.");
  const authorized = await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
  for (const master of masters) {
    const common = { _id: master.id, name: master.name, createdById: authorized.id };
    let entityType: string;
    if (master.kind === "unit") {
      await Units.create([{ ...common, code: master.name.length <= 64 ? master.name : `U-${master.id.slice(-40)}`,
        decimalScale: 0, purposes: master.purposes, displayOrder: 0, status: "active", version: 1, updatedById: authorized.id }], { session });
      entityType = "ai_estimator_knowledge_uom";
    } else if (master.kind === "material_name") {
      await Names.create([{ ...common, normalizedName: normalize(master.name), categoryId: master.categoryId, materialTypeId: master.materialTypeId }], { session });
      entityType = "ai_estimator_knowledge_material_name";
    } else {
      try {
        await Options.create([{ ...common, kind: master.kind, normalizedName: normalize(master.name), categoryId: master.categoryId,
          active: true, displayOrder: 0, version: 1, updatedById: authorized.id }], { session });
      } catch (error) {
        // The obsolete global type-name index can coexist with the category-scoped replacements.
        // Match that specific conflict; other uniqueness and persistence failures remain unchanged.
        if (master.kind === "material_type" && error instanceof mongo.MongoServerError && error.code === 11000 &&
          /\bindex: kind_1_normalizedName_1 dup key:/u.test(error.message) &&
          error.keyPattern?.kind === 1 && error.keyPattern?.normalizedName === 1 && Object.keys(error.keyPattern).length === 2 &&
          error.keyValue?.kind === "material_type" && error.keyValue?.normalizedName === normalize(master.name) &&
          Object.keys(error.keyValue).length === 2) {
          throw new ApiError(409, "MATERIAL_TYPE_INDEX_UPDATE_REQUIRED",
            "Material Configuration needs a database update before importing this material type. Contact your administrator, then preview the workbook again.");
        }
        throw error;
      }
      entityType = "ai_estimator_knowledge_material_option";
    }
    await audit.appendInMongoTransaction({ actorId: authorized.id, action: master.kind === "unit" ? "ai_estimator_knowledge_master_created" : "ai_estimator_knowledge_material_option_created",
      entityType, entityId: master.id, occurredAt: now().toISOString(), newValues: workbookMasterDisclosure(master) }, session);
  }
}
