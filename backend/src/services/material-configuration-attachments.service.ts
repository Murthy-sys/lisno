import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { Readable } from "node:stream";
import type { Request } from "express";
import { sha256Hex } from "../domain/estimate-client-review.js";
import { inspectChatAttachment, sanitizeChatFilename } from "../domain/project-chat-attachment-validation.js";
import { ApiError } from "../middleware/errors.js";
import { consumeChatMultipart } from "../middleware/project-chat-upload.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { MaterialConfigurationAttachmentModel } from "../models/MaterialConfigurationAttachment.js";
import type { FileStorage } from "../storage/storage.js";
import { aiEstimatorKnowledgeActorGuard, aiEstimatorKnowledgeMaterialActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { PublicUser } from "./auth.service.js";

const extensions = [".pdf", ".jpg", ".png", ".webp"] as const;

const unavailable = () => new ApiError(404, "MATERIAL_CONFIGURATION_ATTACHMENT_UNAVAILABLE", "This Material Configuration attachment is unavailable.");

export function createMaterialConfigurationAttachments(storage: FileStorage, maxUploadBytes: number) {
  return {
    async upload(request: Request, actor: PublicUser, mainLineId: string) {
      await aiEstimatorKnowledgeMaterialActorGuard.requireReadActor(actor);
      if (!await AiEstimatorKnowledgeMainLineModel.exists({ _id: mainLineId, status: { $ne: "archived" } })) throw unavailable();
      return consumeChatMultipart(request, { sizeBytes: Math.min(maxUploadBytes, 10 * 1024 * 1024), signal: AbortSignal.timeout(45_000) },
        async ({ source, filename: originalFilename, mimeType, signal, multipartComplete }) => {
          const chunks: Buffer[] = [];
          for await (const chunk of source) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          await multipartComplete;
          const data = Buffer.concat(chunks);
          const filename = sanitizeChatFilename(originalFilename);
          const inputExtension = extname(filename).toLowerCase();
          const extension = extensions.find(candidate => candidate === (inputExtension === ".jpeg" ? ".jpg" : inputExtension));
          if (!extension) throw new ApiError(422, "MATERIAL_CONFIGURATION_ATTACHMENT_TYPE", "Upload a JPEG, PNG, WebP image or PDF file.");
          const id = `material-configuration-file-${randomUUID()}`;
          const inspected = await inspectChatAttachment({
            open: async (_reference, range) => Readable.from([data.subarray(range?.start, range?.endExclusive)]),
            readRange: async (_reference, { offset, length }) => data.subarray(offset, offset + length)
          }, id, { id, filename, claimedMimeType: mimeType, byteSize: data.length, signal });
          signal.throwIfAborted();
          if (!await AiEstimatorKnowledgeMainLineModel.exists({ _id: mainLineId, status: { $ne: "archived" } })) throw unavailable();
          const stored = await storage.save({ data, extension });
          try {
            signal.throwIfAborted();
            const row = await MaterialConfigurationAttachmentModel.create({
              _id: id, mainLineId, uploaderId: actor.id, filename, mimeType: inspected.mimeType,
              storageReference: stored.reference, byteSize: data.length, sha256: sha256Hex(data), uploadedAt: new Date()
            });
            return { id: String(row._id), filename: row.filename, mimeType: row.mimeType, byteSize: row.byteSize };
          } catch (error) {
            await storage.delete(stored.reference).catch(() => undefined);
            throw error;
          }
        });
    },
    async read(actor: PublicUser, mainLineId: string, attachmentId: string, specification = false) {
      await (specification ? aiEstimatorKnowledgeActorGuard : aiEstimatorKnowledgeMaterialActorGuard).requireReadActor(actor);
      if (attachmentId.startsWith("knowledge-specification-file-") !== specification) throw unavailable();
      const row = await MaterialConfigurationAttachmentModel.findOne({ _id: attachmentId, mainLineId }).lean().exec();
      if (!row) throw unavailable();
      const bytes = await storage.read(row.storageReference);
      if (bytes.length !== row.byteSize || sha256Hex(bytes) !== row.sha256) {
        throw new ApiError(409, "MATERIAL_CONFIGURATION_ATTACHMENT_CHANGED", "The attachment no longer matches its recorded content.");
      }
      return { bytes, filename: row.filename, mimeType: row.mimeType };
    }
  };
}
