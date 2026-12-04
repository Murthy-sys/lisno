import { createHmac, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";

import { hasPermission, type PermissionCode } from "../domain/authorization.js";
import { createKnowledgeContentDigest } from "../domain/ai-estimator-knowledge.js";
import {
  knowledgeMaterialItemChangeSchema,
  normalizedMaterialItems
} from "../domain/ai-estimator-knowledge-material.js";
import { ApiError } from "../middleware/errors.js";
import { MaterialWorkbookImportModel } from "../models/MaterialWorkbookImport.js";
import { aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { AiEstimatorKnowledgeItemService } from "./ai-estimator-knowledge-item.service.js";
import type { PublicUser } from "./auth.service.js";

const maximumRows = 100;
const headerRow = 5;
const previewLifetimeMs = 30 * 60 * 1000;
const workbookFields = [
  "description", "brandId", "materialTypeId", "packSize", "minimumOrderQuantity",
  "verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired",
  "packQuantity", "specification"
] as const;

const stableId = z.string().max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const rowSchema = z.object({
  row: z.number().int().min(headerRow + 1).max(headerRow + maximumRows),
  operation: z.enum(["add", "update"]),
  id: stableId.optional(),
  values: z.strictObject(Object.fromEntries(workbookFields.map(field => [field, z.unknown().optional()])))
}).strict();

export const materialWorkbookCommandSchema = z.object({
  revisionId: stableId,
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  rows: z.array(rowSchema).min(1).max(maximumRows)
}).strict();
export const materialWorkbookApplySchema = materialWorkbookCommandSchema.extend({
  previewToken: z.string().regex(/^\d{13}\.[a-f0-9]{64}$/u),
  idempotencyKey: stableId
});

type Command = z.infer<typeof materialWorkbookCommandSchema>;
type Change = Exclude<z.infer<typeof knowledgeMaterialItemChangeSchema>, { operation: "remove" }>;
type PreviewIssue = { row: number | null; column?: string; message: string };
type PlannedRow = {
  row: number;
  operation: "add" | "update" | "ignore";
  id?: string;
  description?: string;
};

export function createMaterialConfigurationWorkbookService(
  item: AiEstimatorKnowledgeItemService,
  signingSecret: string,
  now: () => Date = () => new Date()
) {
  function signPreview(actor: PublicUser, mainLineId: string, digest: string, expires: number): string {
    const signature = createHmac("sha256", signingSecret)
      .update(JSON.stringify(["material-workbook-v1", actor.id, mainLineId, digest, expires]))
      .digest("hex");
    return `${expires}.${signature}`;
  }

  function requireWorkbookPermission(actor: PublicUser, permission: PermissionCode) {
    if (!hasPermission(actor.role, permission)) {
      throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
    }
  }

  async function current(actor: PublicUser, mainLineId: string) {
    const detail = await item.getItem(actor, mainLineId, true);
    const revision = detail.draftRevision ?? detail.activeRevision;
    if (!revision) throw new ApiError(409, "MATERIAL_WORKBOOK_NO_REVISION", "Create a Main Line revision first.");
    return {
      revisionId: revision.id,
      expectedVersion: detail.version,
      archived: detail.status === "archived",
      items: normalizedMaterialItems(revision.material, revision.materialItems)
    };
  }

  async function plan(actor: PublicUser, mainLineId: string, command: Command) {
    const snapshot = await current(actor, mainLineId);
    if (snapshot.archived || snapshot.revisionId !== command.revisionId || snapshot.expectedVersion !== command.expectedVersion) {
      throw new ApiError(409, "MATERIAL_WORKBOOK_STALE", "Refresh the Main Line and download a new workbook.");
    }

    const issues: PreviewIssue[] = [];
    const rows: PlannedRow[] = [];
    const changes: Change[] = [];
    const rowByItemId = new Map<string, number>();
    const seenRows = new Set<number>();
    const existing = new Map(snapshot.items.map(saved => [saved.id, saved]));
    for (const row of command.rows) {
      if (seenRows.has(row.row)) {
        issues.push({ row: row.row, message: "Workbook row numbers must be unique." });
        continue;
      }
      seenRows.add(row.row);
      const id = row.id ?? `mw-${createKnowledgeContentDigest([mainLineId, command.revisionId, command.expectedVersion, row.row]).slice(0, 32)}`;
      if (rowByItemId.has(id)) {
        issues.push({ row: row.row, column: "id", message: "Update each material item only once per workbook." });
        continue;
      }
      rowByItemId.set(id, row.row);
      const saved = existing.get(id);
      if (row.operation === "update" && (!row.id || !saved) || row.operation === "add" && (row.id || saved)) {
        issues.push({ row: row.row, column: "id", message: row.operation === "update"
          ? "Use an existing material item ID from this revision." : "Leave the material item ID empty for a new item." });
        continue;
      }
      if (row.values.specification === null) {
        issues.push({ row: row.row, column: "specification", message: "A specification must retain its definition. Update its values instead." });
        continue;
      }
      const { id: _id, pricePaise: _price, consumption: _consumption, materialGroupId: _group, ...previous } = saved ?? {};
      const value: Record<string, unknown> = { ...previous };
      for (const field of workbookFields) {
        const incoming = row.values[field];
        if (incoming === null) delete value[field];
        else if (incoming !== undefined) value[field] = incoming;
      }
      if (saved && createKnowledgeContentDigest(previous) === createKnowledgeContentDigest(value)) {
        rows.push({ row: row.row, operation: "ignore", id, description: saved.description });
        continue;
      }
      const parsed = knowledgeMaterialItemChangeSchema.safeParse({ id, operation: row.operation, value });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({ row: row.row, column: issue.path[1]?.toString(), message: issue.message });
        }
        continue;
      }
      if (parsed.data.operation === "remove") throw new Error("Unexpected workbook material removal.");
      changes.push(parsed.data);
      rows.push({ row: row.row, operation: row.operation, id: row.id, description: parsed.data.value.description });
    }
    return { changes, rows, issues, rowByItemId };
  }

  return {
    async export(actor: PublicUser, mainLineId: string) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.export");
      const { revisionId, expectedVersion, items } = await current(actor, mainLineId);
      return { revisionId, expectedVersion, items: items.map(saved => ({
        id: saved.id,
        ...Object.fromEntries(workbookFields.map(field => [field, saved[field]]))
      })) };
    },
    async preview(actor: PublicUser, mainLineId: string, command: Command) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.preview");
      const { changes, rows, issues, rowByItemId } = await plan(actor, mainLineId, command);
      if (changes.length && !issues.length) {
        try {
          await item.validateMaterialConfigurationBatch(actor, mainLineId, command.revisionId, {
            expectedVersion: command.expectedVersion, itemChanges: changes
          });
        } catch (error) {
          if (!(error instanceof ApiError) || ![400, 404, 409, 422].includes(error.status)) throw error;
          const fields = Object.entries(error.fields ?? {});
          for (const [path, message] of fields) {
            const itemId = [...rowByItemId.keys()].sort((left, right) => right.length - left.length)
              .find(id => path.startsWith(`items.${id}.`));
            issues.push({ row: itemId ? rowByItemId.get(itemId) ?? null : null,
              column: itemId ? path.slice(`items.${itemId}.`.length) : path, message });
          }
          if (!fields.length) issues.push({ row: null, message: error.message });
        }
      }
      return { issues, rows, previewToken: !issues.length && changes.length
        ? signPreview(actor, mainLineId, createKnowledgeContentDigest(command), now().valueOf() + previewLifetimeMs) : null };
    },
    async apply(actor: PublicUser, mainLineId: string, input: z.infer<typeof materialWorkbookApplySchema>) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.apply");
      const { previewToken, idempotencyKey, ...command } = input;
      const requestDigest = createKnowledgeContentDigest(command);
      const receiptId = createKnowledgeContentDigest([actor.id, mainLineId, idempotencyKey]);
      return mongoose.connection.transaction(async session => {
        await aiEstimatorKnowledgeMaterialActorGuard.requireMutationActor(actor, session);
        const receipt = await MaterialWorkbookImportModel.findById(receiptId).session(session).lean().exec();
        if (receipt) {
          if (receipt.requestDigest !== requestDigest) {
            throw new ApiError(409, "MATERIAL_WORKBOOK_RETRY_MISMATCH", "This workbook action was already used for a different import.");
          }
          return { appliedCount: receipt.itemIds.length };
        }
        const expires = Number(previewToken.split(".")[0]);
        const expected = signPreview(actor, mainLineId, requestDigest, expires);
        if (expires <= now().valueOf() || !timingSafeEqual(Buffer.from(previewToken), Buffer.from(expected))) {
          throw new ApiError(409, "MATERIAL_WORKBOOK_PREVIEW_REQUIRED", "Preview the current workbook again before applying.");
        }
        const { changes, issues } = await plan(actor, mainLineId, command);
        if (issues.length || !changes.length) throw new ApiError(409, "MATERIAL_WORKBOOK_PREVIEW_REQUIRED", "Preview the current workbook again before applying.");
        await item.saveMaterialConfigurationBatchInSession(actor, mainLineId, command.revisionId, {
          expectedVersion: command.expectedVersion, itemChanges: changes
        }, session);
        await MaterialWorkbookImportModel.create([{
          _id: receiptId, mainLineId, sourceRevisionId: command.revisionId, requestDigest,
          actorId: actor.id, appliedAt: now(), itemIds: changes.map(change => change.id)
        }], { session });
        return { appliedCount: changes.length };
      });
    },
    async history(actor: PublicUser, mainLineId: string) {
      requireWorkbookPermission(actor, "procurement.material_configuration.workbook.preview");
      await item.getItem(actor, mainLineId, true);
      const rows = await MaterialWorkbookImportModel.find({ mainLineId })
        .sort({ appliedAt: -1, _id: 1 }).limit(50).lean().exec();
      return { items: rows.map(row => ({
        batchId: row._id,
        appliedCount: row.itemIds.length,
        appliedAt: row.appliedAt.toISOString()
      })) };
    }
  };
}

export type MaterialConfigurationWorkbookService = ReturnType<typeof createMaterialConfigurationWorkbookService>;
