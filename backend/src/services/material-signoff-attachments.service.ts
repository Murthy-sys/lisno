import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { Readable } from "node:stream";
import type { ClientSession } from "mongoose";
import { sha256Hex } from "../domain/estimate-client-review.js";
import { ApiError } from "../middleware/errors.js";
import { inspectChatAttachment, sanitizeChatFilename } from "../domain/project-chat-attachment-validation.js";
import { MaterialSignoffAttachmentModel } from "../models/MaterialSignoffAttachment.js";
import type { FileStorage, SaveFileInput } from "../storage/storage.js";
import type { PublicUser } from "./auth.service.js";
import { readMaterialSignoffSource } from "./material-signoff-source.service.js";

const missing = (): never => { throw new ApiError(404, "MATERIAL_SIGNOFF_ATTACHMENT_UNAVAILABLE", "This material sign-off attachment is unavailable."); };

export async function validateMaterialSignoffUploads(projectId: string, actor: PublicUser, ids: readonly string[], session: ClientSession) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return;
  const scope = await readMaterialSignoffSource(projectId, actor, session);
  const count = await MaterialSignoffAttachmentModel.countDocuments({
    _id: { $in: uniqueIds }, projectId, uploaderId: actor.id, approvalDigest: scope.approvalDigest
  }).session(session);
  if (scope.status !== "available" && !(actor.role === "designer" && scope.projectChecklistEnabled) ||
    !scope.approvalDigest || count !== uniqueIds.length) missing();
}

const extensions = new Set<SaveFileInput["extension"]>([".pdf", ".jpg", ".png", ".webp", ".docx", ".xlsx", ".pptx", ".txt", ".csv"]);

export function createMaterialSignoffAttachments(storage: FileStorage) {
  return {
    async save(projectId: string, actor: PublicUser, upload: { data: Buffer; filename: string; mimeType: string; signal?: AbortSignal }) {
      const scope = await readMaterialSignoffSource(projectId, actor);
      if (scope.status !== "available" && !(actor.role === "designer" && scope.projectChecklistEnabled) ||
        !scope.approvalDigest) return missing();
      const filename = sanitizeChatFilename(upload.filename);
      const extension = extname(filename).toLowerCase() as SaveFileInput["extension"];
      if (!extensions.has(extension)) throw new ApiError(400, "MATERIAL_SIGNOFF_ATTACHMENT_TYPE", "Choose a supported image, PDF or document.");
      const id = `material-signoff-file-${randomUUID()}`;
      const data = upload.data;
      const inspected = await inspectChatAttachment({
        open: async (_reference, range) => Readable.from([data.subarray(range?.start, range?.endExclusive)]),
        readRange: async (_reference, { offset, length }) => data.subarray(offset, offset + length)
      }, id, { id, filename, claimedMimeType: upload.mimeType, byteSize: data.length, signal: upload.signal });
      if (!["image", "document"].includes(inspected.kind)) return missing();
      upload.signal?.throwIfAborted();
      const stored = await storage.save({ data, extension });
      try {
        const row = await MaterialSignoffAttachmentModel.create({
          _id: id, projectId, uploaderId: actor.id, approvalDigest: scope.approvalDigest,
          filename, mimeType: inspected.mimeType, storageReference: stored.reference,
          byteSize: data.length, sha256: sha256Hex(data), uploadedAt: new Date()
        });
        return { id: String(row._id), filename: row.filename, mimeType: row.mimeType, byteSize: row.byteSize };
      } catch (error) {
        await storage.delete(stored.reference).catch(() => undefined);
        throw error;
      }
    },
    async read(projectId: string, actor: PublicUser, id: string, canReadSubmitted: () => Promise<boolean>) {
      await readMaterialSignoffSource(projectId, actor);
      const row = await MaterialSignoffAttachmentModel.findOne({ _id: id, projectId }).lean();
      if (!row || row.uploaderId !== actor.id && !await canReadSubmitted()) return missing();
      const bytes = await storage.read(row.storageReference);
      if (bytes.byteLength !== row.byteSize || sha256Hex(bytes) !== row.sha256) {
        throw new ApiError(409, "MATERIAL_SIGNOFF_ATTACHMENT_CHANGED", "This attachment no longer matches its recorded content.");
      }
      return { bytes, filename: row.filename, mimeType: row.mimeType };
    }
  };
}
