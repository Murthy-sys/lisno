import path from "node:path";
import type { Readable } from "node:stream";

import {
  LEAD_FLOOR_PLAN_EXTENSIONS,
  LEAD_FLOOR_PLAN_MIME_TYPES,
  type LeadFloorPlanMimeType,
  type LeadFloorPlanSummary
} from "../contracts/project-initiation.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import type { AppRepository, LeadFloorPlanRecord, LeadRecord } from "../repositories/types.js";
import type { FileStorage, SaveFileInput } from "../storage/storage.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { forbidden, requireActor, type Clock } from "./workflow.js";

export const LEAD_FLOOR_PLAN_ALLOWED_TYPE_MESSAGE = "Choose a PDF, JPG or PNG file.";

export type LeadFloorPlanCleanupStage = "compensation" | "previous_object" | "removed_object";

export interface LeadFloorPlanServiceDependencies {
  repository: AppRepository;
  audit: AuditService;
  storage: Pick<FileStorage, "save" | "delete" | "open">;
  clock: Clock;
  /** Receives only the stage; storage keys and file names are never reported. */
  reportOrphan?: (stage: LeadFloorPlanCleanupStage) => void;
}

export interface LeadFloorPlanService {
  /** Rejects before any upload bytes are read when the actor cannot change this lead's floor plan. */
  assertCanManage(actor: PublicUser, leadId: string): Promise<void>;
  upload(actor: PublicUser, leadId: string, file: ValidatedUpload): Promise<{ floorPlan: LeadFloorPlanSummary }>;
  open(actor: PublicUser, leadId: string): Promise<LeadFloorPlanSummary & { stream: Readable }>;
  remove(actor: PublicUser, leadId: string): Promise<void>;
}

const notFound = () => new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
const unsupportedType = () => new ApiError(
  415,
  "UNSUPPORTED_FILE_TYPE",
  "The file contents do not match an allowed file type.",
  { file: LEAD_FLOOR_PLAN_ALLOWED_TYPE_MESSAGE }
);

const STORAGE_EXTENSION_BY_MIME_TYPE: Record<LeadFloorPlanMimeType, SaveFileInput["extension"]> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png"
};
const FILENAME_EXTENSIONS_BY_MIME_TYPE: Record<LeadFloorPlanMimeType, readonly string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"]
};

/** Base name only, without control or bidirectional-override characters, at most 255 characters. */
export function sanitizeLeadFloorPlanFileName(value: string): string {
  return path
    .basename(value.replaceAll("\\", "/"))
    .replace(/[\u0000-\u001f\u007f-\u009f؜‎-‏‪-‮⁦-⁩]/gu, "")
    .trim()
    .slice(0, 255);
}

export function leadFloorPlanSummary(record: LeadFloorPlanRecord): LeadFloorPlanSummary {
  return { fileName: record.fileName, mimeType: record.mimeType, sizeBytes: record.sizeBytes, uploadedAt: record.uploadedAt };
}

export function createLeadFloorPlanService(dependencies: LeadFloorPlanServiceDependencies): LeadFloorPlanService {
  const { repository, audit, storage, clock } = dependencies;
  const reportOrphan = dependencies.reportOrphan ?? ((stage: LeadFloorPlanCleanupStage) => {
    console.warn(`[lead-floor-plan] orphan-cleanup-failed ${stage}`);
  });
  const removeObject = async (storageKey: string, stage: LeadFloorPlanCleanupStage) => {
    try { await storage.delete(storageKey); }
    catch { try { reportOrphan(stage); } catch { /* reporting must not fail the request */ } }
  };

  /** Only the owning Sales user changes a floor plan; another Sales user's lead is not disclosed. */
  const managedLead = async (actor: PublicUser, leadId: string): Promise<LeadRecord> => {
    await requireActor(repository, actor);
    if (actor.role !== "estimator_sales") forbidden();
    const lead = await repository.findLeadById(leadId);
    if (!lead || lead.ownerId !== actor.id) throw notFound();
    return lead;
  };
  /** The owning Sales user, any Admin and any Super Admin may view; every other role is denied. */
  const readableLead = async (actor: PublicUser, leadId: string): Promise<LeadRecord> => {
    await requireActor(repository, actor);
    if (actor.role !== "estimator_sales" && actor.role !== "admin" && actor.role !== "super_admin") forbidden();
    const lead = await repository.findLeadById(leadId);
    if (!lead || (actor.role === "estimator_sales" && lead.ownerId !== actor.id)) throw notFound();
    return lead;
  };

  return {
    async assertCanManage(actor, leadId) {
      await managedLead(actor, leadId);
    },

    async upload(actor, leadId, file) {
      await managedLead(actor, leadId);
      const mimeType = LEAD_FLOOR_PLAN_MIME_TYPES.find((candidate) => candidate === file.mimeType);
      if (!mimeType) throw unsupportedType();
      const fileName = sanitizeLeadFloorPlanFileName(file.originalFilename);
      const extension = path.extname(fileName).toLowerCase();
      if (
        !fileName ||
        !LEAD_FLOOR_PLAN_EXTENSIONS.includes(extension) ||
        !FILENAME_EXTENSIONS_BY_MIME_TYPE[mimeType].includes(extension)
      ) throw unsupportedType();
      if (file.data.length < 1) throw unsupportedType();

      const stored = await storage.save({ data: file.data, extension: STORAGE_EXTENSION_BY_MIME_TYPE[mimeType] });
      const uploadedAt = clock().toISOString();
      const record: LeadFloorPlanRecord = {
        storageKey: stored.reference,
        fileName,
        mimeType,
        sizeBytes: file.data.length,
        uploadedById: actor.id,
        uploadedAt
      };
      let previous: LeadFloorPlanRecord | null;
      try {
        previous = await repository.runInTransaction(async (transaction) => {
          const current = await transaction.findLeadById(leadId);
          if (!current || current.ownerId !== actor.id) throw notFound();
          const replaced = current.floorPlan ?? null;
          await transaction.updateLead(leadId, { floorPlan: record, updatedAt: uploadedAt });
          await audit.append({
            actorId: actor.id,
            action: "lead_updated",
            entityType: "lead",
            entityId: leadId,
            occurredAt: uploadedAt,
            oldValues: { floorPlan: replaced ? "present" : "none" },
            newValues: { floorPlan: replaced ? "replaced" : "uploaded", mimeType: record.mimeType, sizeBytes: record.sizeBytes }
          }, transaction);
          return replaced;
        });
      } catch (error) {
        await removeObject(stored.reference, "compensation");
        throw error;
      }
      if (previous && previous.storageKey !== stored.reference) await removeObject(previous.storageKey, "previous_object");
      return { floorPlan: leadFloorPlanSummary(record) };
    },

    async open(actor, leadId) {
      const lead = await readableLead(actor, leadId);
      const floorPlan = lead.floorPlan ?? null;
      if (!floorPlan) throw notFound();
      let stream: Readable;
      try { stream = await storage.open(floorPlan.storageKey); }
      catch { throw notFound(); }
      return { ...leadFloorPlanSummary(floorPlan), stream };
    },

    async remove(actor, leadId) {
      const lead = await managedLead(actor, leadId);
      if (!lead.floorPlan) throw notFound();
      const occurredAt = clock().toISOString();
      const removed = await repository.runInTransaction(async (transaction) => {
        const current = await transaction.findLeadById(leadId);
        if (!current || current.ownerId !== actor.id || !current.floorPlan) throw notFound();
        const existing = current.floorPlan;
        await transaction.updateLead(leadId, { floorPlan: null, updatedAt: occurredAt });
        await audit.append({
          actorId: actor.id,
          action: "lead_updated",
          entityType: "lead",
          entityId: leadId,
          occurredAt,
          oldValues: { floorPlan: "present" },
          newValues: { floorPlan: "removed", mimeType: existing.mimeType, sizeBytes: existing.sizeBytes }
        }, transaction);
        return existing;
      });
      await removeObject(removed.storageKey, "removed_object");
    }
  };
}
