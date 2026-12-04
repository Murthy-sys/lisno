import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";

import { normalizedMaterialItems, type KnowledgeMaterialItem } from "../domain/ai-estimator-knowledge-material.js";
import { canonicalizeScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { MaterialVendorPriceModel } from "../models/MaterialVendorPrice.js";
import { aiEstimatorKnowledgeActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { lockProcurementVendors } from "./procurement-vendor-allocation.service.js";
import { vendorActivation, vendorActivations } from "./vendor-readiness.service.js";

const stableId = z.string().trim().max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const calendarDay = z.string().date();
export const materialVendorPriceUpsertSchema = z.strictObject({
  id: stableId.optional(),
  expectedVersion: z.number().int().nonnegative(),
  vendorId: stableId,
  pricePaise: z.number().int().min(0).max(MAX_FINANCE_AMOUNT_PAISE),
  basis: z.enum(["per_pack", "per_unit"]),
  effectiveFrom: calendarDay,
  effectiveTo: calendarDay.nullable()
}).superRefine((value, ctx) => {
  if (value.effectiveTo !== null && value.effectiveTo <= value.effectiveFrom) {
    ctx.addIssue({ code: "custom", path: ["effectiveTo"], message: "Choose an end date after the start date." });
  }
  if (value.id ? value.expectedVersion < 1 : value.expectedVersion !== 0) {
    ctx.addIssue({ code: "custom", path: ["expectedVersion"], message: "Refresh the vendor prices before saving." });
  }
});

export type MaterialVendorPriceUpsert = z.infer<typeof materialVendorPriceUpsertSchema>;
export interface MaterialVendorPrice extends Omit<MaterialVendorPriceUpsert, "id" | "expectedVersion"> {
  readonly id: string;
  readonly mainLineId: string;
  readonly itemId: string;
  readonly vendorName: string;
  readonly version: number;
  readonly priceUnit: string;
  readonly packQuantity: NonNullable<KnowledgeMaterialItem["packQuantity"]> | null;
  readonly updatedAt: string;
}
export interface MaterialVendorPriceList {
  readonly items: readonly MaterialVendorPrice[];
}

export interface CurrentMaterialVendorPriceTarget {
  readonly mainLineId: string;
  readonly itemId: string;
  readonly materialUnit: string;
  readonly packQuantity: string | null;
}

const PRICE_TARGET_LIMIT = 100;
const CURRENT_PRICE_LIMIT = 5_000;

type StoredPrice = Omit<MaterialVendorPrice, "id" | "effectiveFrom" | "effectiveTo" | "updatedAt"> & {
  _id: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  updatedAt: Date;
};
const day = (date: Date) => date.toISOString().slice(0, 10);
const stale = () => new ApiError(409, "MATERIAL_VENDOR_PRICE_VERSION_CONFLICT", "Refresh the vendor prices before saving.");
const missing = () => new ApiError(404, "MATERIAL_ITEM_NOT_FOUND", "The material item is unavailable on this Main Line.");

function dto(row: StoredPrice): MaterialVendorPrice {
  return {
    id: row._id, mainLineId: row.mainLineId, itemId: row.itemId, vendorId: row.vendorId, vendorName: row.vendorName, version: row.version,
    pricePaise: row.pricePaise, basis: row.basis, priceUnit: row.priceUnit, packQuantity: row.packQuantity ?? null,
    effectiveFrom: day(row.effectiveFrom), effectiveTo: row.effectiveTo ? day(row.effectiveTo) : null,
    updatedAt: row.updatedAt.toISOString()
  };
}

async function currentMaterial(mainLineId: string, itemId: string, session?: ClientSession): Promise<KnowledgeMaterialItem> {
  const line = session
    ? await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
        { _id: mainLineId, itemType: { $ne: "temporary" }, status: { $ne: "archived" } }, { $inc: { dependencyEpoch: 1 } },
        { session, timestamps: false, returnDocument: "after" }
      ).select({ draftRevisionId: 1, activeRevisionId: 1 }).lean().exec()
    : await AiEstimatorKnowledgeMainLineModel.findOne({ _id: mainLineId, itemType: { $ne: "temporary" } })
      .select({ draftRevisionId: 1, activeRevisionId: 1 }).lean().exec();
  const revisionId = line?.draftRevisionId ?? line?.activeRevisionId;
  if (!revisionId) throw missing();
  const query = AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId }).select({ material: 1, materialItems: 1 }).lean();
  if (session) query.session(session);
  const revision = await query.exec();
  const material = revision && normalizedMaterialItems(revision.material, revision.materialItems).find(row => row.id === itemId);
  if (!material) throw missing();
  return material;
}

async function listPrices(mainLineId: string, itemId: string, session?: ClientSession): Promise<MaterialVendorPriceList> {
  const query = MaterialVendorPriceModel.find({ mainLineId, itemId }).sort({ effectiveFrom: -1, _id: 1 }).lean();
  if (session) query.session(session);
  const rows = await query.exec() as unknown as StoredPrice[];
  return { items: rows.map(dto) };
}

const materialKey = ({ mainLineId, itemId }: Pick<CurrentMaterialVendorPriceTarget, "mainLineId" | "itemId">) =>
  JSON.stringify([mainLineId, itemId]);

function canonicalQuantity(value: string | null): string | null {
  if (value === null) return null;
  try { return canonicalizeScaledDecimal(value, 18); }
  catch { return null; }
}

/** The caller enforces the Super Admin price permission before using this projection. */
export async function readCurrentMaterialVendorPrices(
  targets: readonly CurrentMaterialVendorPriceTarget[], session: ClientSession, at: Date
): Promise<readonly MaterialVendorPrice[]> {
  if (!targets.length) return [];
  if (targets.length > PRICE_TARGET_LIMIT) {
    throw new ApiError(422, "MATERIAL_VENDOR_PRICE_COMPARISON_LIMIT", "Compare vendor prices for up to 100 material items.");
  }
  const targetByKey = new Map<string, CurrentMaterialVendorPriceTarget[]>();
  const scopes: { mainLineId: string; itemId: string }[] = [];
  for (const target of targets) {
    const key = materialKey(target);
    const siblings = targetByKey.get(key);
    const normalized = { ...target, packQuantity: canonicalQuantity(target.packQuantity) };
    if (siblings) siblings.push(normalized);
    else {
      targetByKey.set(key, [normalized]);
      scopes.push({ mainLineId: target.mainLineId, itemId: target.itemId });
    }
  }
  const asOf = new Date(day(at));
  const rows = await MaterialVendorPriceModel.find({
    effectiveFrom: { $lte: asOf },
    $and: [{ $or: scopes }, { $or: [{ effectiveTo: null }, { effectiveTo: { $gt: asOf } }] }]
  }).sort({ mainLineId: 1, itemId: 1, vendorId: 1, _id: 1 }).limit(CURRENT_PRICE_LIMIT + 1).session(session).lean().exec() as unknown as StoredPrice[];
  if (rows.length > CURRENT_PRICE_LIMIT) {
    throw new ApiError(422, "MATERIAL_VENDOR_PRICE_COMPARISON_LIMIT", "Narrow the materials selected for vendor price comparison.");
  }
  const matched = rows.filter(row => targetByKey.get(materialKey(row))?.some(target =>
    target.materialUnit === row.priceUnit && (
      row.basis === "per_unit" || target.packQuantity !== null && row.packQuantity?.unit === target.materialUnit &&
      canonicalQuantity(row.packQuantity.quantity) === target.packQuantity
    )
  ));
  const vendorIds = [...new Set(matched.map(row => row.vendorId))];
  if (!vendorIds.length) return [];
  const vendors = await AiEstimatorKnowledgeVendorModel.find({ _id: { $in: vendorIds }, status: "active" }).session(session).lean().exec();
  const readiness = await vendorActivations(vendors, session);
  return matched.filter(row => readiness.get(row.vendorId)?.effectiveStatus === "active").map(dto);
}

export function createMaterialVendorPricingService({ audit, now = () => new Date() }: {
  audit: Pick<AuditService, "appendInMongoTransaction">;
  now?: () => Date;
}) {
  return {
    async list(actor: PublicUser, mainLineId: string, itemId: string): Promise<MaterialVendorPriceList> {
      await aiEstimatorKnowledgeActorGuard.requireReadActor(actor);
      await currentMaterial(mainLineId, itemId);
      return listPrices(mainLineId, itemId);
    },

    async upsert(actor: PublicUser, mainLineId: string, itemId: string, input: MaterialVendorPriceUpsert): Promise<MaterialVendorPriceList> {
      const parsed = materialVendorPriceUpsertSchema.safeParse(input);
      if (!parsed.success) {
        throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid vendor price.", Object.fromEntries(
          parsed.error.issues.map(issue => [issue.path.join("."), issue.message])
        ));
      }
      const command = parsed.data;
      return mongoose.connection.transaction(async session => {
        const { id: actorId } = await aiEstimatorKnowledgeActorGuard.requireMutationActor(actor, session);
        // The same Main Line write lock covers catalogue revision changes and checks for overlapping price intervals.
        const material = await currentMaterial(mainLineId, itemId, session);
        const current = command.id
          ? await MaterialVendorPriceModel.findOne({ _id: command.id, mainLineId, itemId }).session(session).lean().exec() as unknown as StoredPrice | null
          : null;
        if (command.id && (!current || current.version !== command.expectedVersion)) throw stale();
        if (current && current.vendorId !== command.vendorId) {
          throw new ApiError(400, "VALIDATION_ERROR", "Create a new vendor price to associate a different vendor.", { vendorId: "A saved price keeps its vendor." });
        }
        const occurredAt = now();
        const today = day(occurredAt);
        const started = current && day(current.effectiveFrom) <= today ? current : null;
        if (started) {
          if (started.effectiveTo && day(started.effectiveTo) <= today || command.effectiveFrom !== day(started.effectiveFrom) ||
            command.pricePaise !== started.pricePaise || command.basis !== started.basis ||
            !command.effectiveTo || command.effectiveTo <= today) {
            throw new ApiError(409, "MATERIAL_VENDOR_PRICE_HISTORY", "A price in effect can only receive a future end date.");
          }
        } else if (command.effectiveFrom < today) {
          throw new ApiError(400, "VALIDATION_ERROR", "Choose a start date today or later.", { effectiveFrom: "The start date has passed." });
        }
        const vendor = started ? undefined : (await lockProcurementVendors([command.vendorId], session)).get(command.vendorId);
        const vendorName = current?.vendorName ?? (typeof vendor?.name === "string" ? vendor.name : undefined);
        const readyVendor = vendor && (await vendorActivation(vendor, session)).effectiveStatus === "active";
        if (!vendorName || !started && !readyVendor) {
          throw new ApiError(400, "VALIDATION_ERROR", "Choose an active vendor.", { vendorId: "This vendor is unavailable." });
        }
        const priceUnit = started?.priceUnit ?? material.packQuantity?.unit;
        if (!priceUnit) {
          throw new ApiError(409, "MATERIAL_VENDOR_PRICE_UNIT_REQUIRED", "Save the material's pack quantity and unit before adding vendor prices.");
        }
        const packQuantity = started ? started.packQuantity : command.basis === "per_pack" ? material.packQuantity ?? null : null;
        const effectiveFrom = new Date(command.effectiveFrom);
        const effectiveTo = command.effectiveTo ? new Date(command.effectiveTo) : null;
        const overlap = {
          mainLineId, itemId, vendorId: command.vendorId,
          ...(current ? { _id: { $ne: current._id } } : {}),
          ...(effectiveTo ? { effectiveFrom: { $lt: effectiveTo } } : {}),
          $or: [{ effectiveTo: null }, { effectiveTo: { $gt: effectiveFrom } }]
        };
        if (await MaterialVendorPriceModel.exists(overlap).session(session).exec()) {
          throw new ApiError(409, "MATERIAL_VENDOR_PRICE_OVERLAP", "Choose dates that do not overlap another price for this vendor and material.");
        }
        const values = {
          pricePaise: command.pricePaise, basis: command.basis, priceUnit, packQuantity, effectiveFrom, effectiveTo,
          updatedAt: occurredAt, updatedById: actorId
        };
        const document = {
          ...values, _id: current?._id ?? `material-vendor-price-${randomUUID()}`,
          mainLineId, itemId, vendorId: command.vendorId, vendorName,
          version: command.expectedVersion + 1
        };
        if (current) {
          const result = await MaterialVendorPriceModel.updateOne(
            { _id: current._id, mainLineId, itemId, version: command.expectedVersion },
            { $set: values, $inc: { version: 1 } }, { session, runValidators: true }
          ).exec();
          if (result.modifiedCount !== 1) throw stale();
        } else {
          await MaterialVendorPriceModel.create([{ ...document, createdAt: occurredAt, createdById: actorId }], { session });
        }
        await audit.appendInMongoTransaction({
          actorId, action: "ai_estimator_knowledge_material_configuration_updated",
          entityType: "material_vendor_price", entityId: document._id, occurredAt: occurredAt.toISOString(),
          oldValues: current ? { ...dto(current) } : undefined, newValues: { ...dto(document) }
        }, session);
        return listPrices(mainLineId, itemId, session);
      });
    }
  };
}

export type MaterialVendorPricingService = ReturnType<typeof createMaterialVendorPricingService>;
