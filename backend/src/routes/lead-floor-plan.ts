import { pipeline } from "node:stream/promises";
import { Router, type RequestHandler } from "express";

import { LEAD_FLOOR_PLAN_MIME_TYPES } from "../contracts/project-initiation.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { uploadSingleFile, type ValidatedUpload } from "../middleware/upload.js";
import type { AuthService } from "../services/auth.service.js";
import {
  LEAD_FLOOR_PLAN_ALLOWED_TYPE_MESSAGE,
  type LeadFloorPlanService
} from "../services/lead-floor-plan.service.js";

const allowedDetectedMimeTypes: ReadonlySet<ValidatedUpload["mimeType"]> = new Set(LEAD_FLOOR_PLAN_MIME_TYPES);

/** `inline` with an ASCII fallback and an RFC 5987 encoded name; the stored name never reaches a header raw. */
export function leadFloorPlanContentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/gu, "_").replace(/["\\;%]/gu, "_").trim() || "floor-plan";
  const encoded = encodeURIComponent(fileName).replace(/['()*]/gu, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export function createLeadFloorPlanRouter(input: {
  authService: AuthService;
  floorPlans: LeadFloorPlanService;
  maxUploadBytes: number;
}): Router {
  const router = Router();
  const authenticated = authenticate(input.authService);
  const leadId = (request: { params: Record<string, unknown> }) => String(request.params.leadId);
  // Ownership is settled before any upload bytes are buffered.
  const canManage: RequestHandler = async (request, _response, next) => {
    try { await input.floorPlans.assertCanManage(request.authenticatedUser!, leadId(request)); next(); }
    catch (error) { next(error); }
  };
  const parseFile = uploadSingleFile(input.maxUploadBytes, {
    fieldName: "file",
    fieldErrorKey: "file",
    maxFields: 0,
    allowedDetectedMimeTypes,
    allowedTypeMessage: LEAD_FLOOR_PLAN_ALLOWED_TYPE_MESSAGE
  });

  router.put(
    "/leads/:leadId/floor-plan",
    authenticated,
    requireOperation("PUT /leads/:leadId/floor-plan"),
    canManage,
    parseFile,
    async (request, response, next) => {
      try {
        response.json({
          data: await input.floorPlans.upload(request.authenticatedUser!, leadId(request), request.validatedUpload!)
        });
      } catch (error) { next(error); }
    }
  );

  router.get(
    "/leads/:leadId/floor-plan",
    authenticated,
    requireOperation("GET /leads/:leadId/floor-plan"),
    async (request, response, next) => {
      const controller = new AbortController();
      const abort = () => {
        if (!response.writableFinished) controller.abort(new Error("Download cancelled."));
      };
      response.once("close", abort);
      try {
        const floorPlan = await input.floorPlans.open(request.authenticatedUser!, leadId(request));
        response
          .set("Cache-Control", "private, no-store")
          .set("X-Content-Type-Options", "nosniff")
          .set("Content-Security-Policy", "default-src 'none'; sandbox")
          .set("Content-Disposition", leadFloorPlanContentDisposition(floorPlan.fileName))
          .set("Content-Length", String(floorPlan.sizeBytes))
          .type(floorPlan.mimeType);
        await pipeline(floorPlan.stream, response, { signal: controller.signal });
      } catch (error) {
        if (response.headersSent) {
          response.destroy(error instanceof Error ? error : undefined);
          return;
        }
        for (const header of ["Cache-Control", "Content-Security-Policy", "Content-Disposition", "Content-Length", "Content-Type"]) {
          response.removeHeader(header);
        }
        next(error);
      } finally {
        response.removeListener("close", abort);
      }
    }
  );

  router.delete(
    "/leads/:leadId/floor-plan",
    authenticated,
    requireOperation("DELETE /leads/:leadId/floor-plan"),
    async (request, response, next) => {
      try {
        await input.floorPlans.remove(request.authenticatedUser!, leadId(request));
        // A JSON envelope, like every other mutation, so the shared web client can read the result.
        response.json({ data: { floorPlan: null } });
      } catch (error) { next(error); }
    }
  );

  return router;
}
