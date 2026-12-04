import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { uploadSingleFile } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import type { AuditService } from "../services/audit.service.js";
import type { AuthService } from "../services/auth.service.js";
import type { EstimateClientReviewStorage } from "../services/estimate-client-review-storage.js";
import { createSignoffAgreementService } from "../services/signoff-agreement.service.js";
import { loadSignoffAgreementTemplate } from "../services/signoff-agreement-template.js";
import { sendDownload } from "./estimate-client-responses.js";

const agreementPath = "/projects/:projectId/signoff-agreement";
const generationSchema = z.object({ sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u) }).strict();
const acceptanceSchema = generationSchema.extend({ documentId: z.string().trim().min(1).max(128) });

export function createSignoffAgreementRouter(auth: AuthService, storage: EstimateClientReviewStorage, audit: AuditService, maxUploadBytes: number, templatePath?: string) {
  const router = Router();
  const protectedRoute = authenticate(auth);
  const service = createSignoffAgreementService(storage, audit, templatePath ? loadSignoffAgreementTemplate(templatePath) : undefined);

  router.get(agreementPath, protectedRoute, requireOperation("GET /projects/:projectId/signoff-agreement"),
    async (request, response, next) => {
      try {
        response.set("Cache-Control", "private, no-store");
        response.json({ data: await service.read(request.authenticatedUser!, String(request.params.projectId)) });
      } catch (error) { next(error); }
    });

  router.put(agreementPath, protectedRoute, requireOperation("PUT /projects/:projectId/signoff-agreement"),
    async (request, _response, next) => {
      try {
        await service.requirePublishAccess(request.authenticatedUser!, String(request.params.projectId));
        next();
      } catch (error) { next(error); }
    },
    uploadSingleFile(maxUploadBytes, { allowedDetectedMimeTypes: new Set(["application/pdf"]), allowedTypeMessage: "Choose a PDF agreement." }),
    async (request, response, next) => {
      try {
        response.json({ data: await service.publish(request.authenticatedUser!, String(request.params.projectId), request.validatedUpload!) });
      } catch (error) { next(error); }
    });

  router.post(`${agreementPath}/generate`, protectedRoute, requireOperation("POST /projects/:projectId/signoff-agreement/generate"),
    validateBody(generationSchema), async (request, response, next) => {
      try {
        response.set("Cache-Control", "private, no-store");
        response.json({ data: await service.generate(request.authenticatedUser!, String(request.params.projectId), request.body.sourceDigest) });
      } catch (error) { next(error); }
    });

  router.post(`${agreementPath}/accept`, protectedRoute, requireOperation("POST /projects/:projectId/signoff-agreement/accept"),
    validateBody(acceptanceSchema), async (request, response, next) => {
      try {
        response.json({ data: await service.accept(request.authenticatedUser!, String(request.params.projectId), request.body) });
      } catch (error) { next(error); }
    });

  router.get(`${agreementPath}/:documentId/pdf`, protectedRoute, requireOperation("GET /projects/:projectId/signoff-agreement/:documentId/pdf"),
    async (request, response, next) => {
      try {
        const pdf = await service.readPdf(request.authenticatedUser!, String(request.params.projectId), String(request.params.documentId));
        response.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
        sendDownload(response, pdf);
      } catch (error) { next(error); }
    });

  return router;
}
