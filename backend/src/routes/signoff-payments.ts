import { Router } from "express";
import { z } from "zod";

import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { uploadSingleFile } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import type { AuditService } from "../services/audit.service.js";
import type { AuthService } from "../services/auth.service.js";
import { createSignoffPaymentsService } from "../services/signoff-payments.service.js";
import type { FileStorage } from "../storage/storage.js";
import { sendDownload } from "./estimate-client-responses.js";

const paidOnSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  return value <= new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" }).format(new Date());
}, "Choose a valid payment date on or before today.");

const allocationSchema = z.object({
  estimateId: z.string().trim().min(1).max(500),
  estimateVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  estimateReviewRoundId: z.string().trim().min(1).max(500),
  sourceLineItemKey: z.string().trim().min(1).max(500)
}).strict();
const allocationField = z.string().max(4000).transform((value, context) => {
  try { return JSON.parse(value) as unknown; }
  catch { context.addIssue({ code: "custom", message: "Select a valid Main Line payment scope." }); return z.NEVER; }
}).pipe(allocationSchema);

const submitSchema = z.object({
  amountPaise: z.string().regex(/^[0-9]+$/u).transform(Number).pipe(z.number().int().positive().max(MAX_FINANCE_AMOUNT_PAISE)),
  method: z.enum(["online", "upi"]),
  paidOn: paidOnSchema,
  reference: z.string().trim().min(1).max(160).regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._/-]*$/u),
  sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  allocation: allocationField.optional()
}).strict();

const decisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("verify"), purpose: z.enum(["booking_advance", "other"]).optional(), reason: z.string().trim().max(1000).optional() }).strict(),
  z.object({ decision: z.literal("reject"), reason: z.string().trim().min(1).max(1000) }).strict()
]);

export function createSignoffPaymentsRouter(
  auth: AuthService, storage: FileStorage, audit: AuditService, maxUploadBytes: number,
  methods?: Parameters<typeof createSignoffPaymentsService>[2]
) {
  const router = Router();
  const protectedRoute = authenticate(auth);
  const service = createSignoffPaymentsService(storage, audit, methods);

  router.get("/projects/:projectId/signoff-payments", protectedRoute,
    requireOperation("GET /projects/:projectId/signoff-payments"),
    async (request, response, next) => {
      try {
        const data = await service.read(request.authenticatedUser!, String(request.params.projectId));
        response.set("Cache-Control", "private, no-store").json({ data });
      } catch (error) { next(error); }
    });

  router.post("/projects/:projectId/signoff-payments", protectedRoute,
    requireOperation("POST /projects/:projectId/signoff-payments"),
    uploadSingleFile(maxUploadBytes, {
      fieldName: "receipt", maxFields: 6,
      allowedDetectedMimeTypes: new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
      fieldErrorKey: "receipt", allowedTypeMessage: "Choose a PDF, JPEG, PNG or WebP receipt."
    }),
    validateBody(submitSchema),
    async (request, response, next) => {
      try {
        const data = await service.submit(request.authenticatedUser!, String(request.params.projectId), request.body, request.validatedUpload!);
        response.set("Cache-Control", "private, no-store").json({ data });
      } catch (error) { next(error); }
    });

  router.get("/projects/:projectId/signoff-payments/:receiptId/file", protectedRoute,
    requireOperation("GET /projects/:projectId/signoff-payments/:receiptId/file"),
    async (request, response, next) => {
      try {
        const file = await service.file(request.authenticatedUser!, String(request.params.projectId), String(request.params.receiptId));
        response.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
        sendDownload(response, file);
      } catch (error) { next(error); }
    });

  router.post("/projects/:projectId/signoff-payments/:receiptId/decision", protectedRoute,
    requireOperation("POST /projects/:projectId/signoff-payments/:receiptId/decision"), validateBody(decisionSchema),
    async (request, response, next) => {
      try {
        const data = await service.decide(request.authenticatedUser!, String(request.params.projectId), String(request.params.receiptId), request.body);
        response.set("Cache-Control", "private, no-store").json({ data });
      } catch (error) { next(error); }
    });

  return router;
}
