import { classifyDesignLayoutSchema, designLayoutUploadSchema } from "../services/design-layout-requirements.service.js";
import { pipeline } from "node:stream/promises";

import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { uploadSingleFile } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { annotationDocumentSchema } from "../domain/estimate-design.js";
import type { AuthService } from "../services/auth.service.js";
import type { EstimateDesignService } from "../services/estimate-design.service.js";

const cropSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive()
}).strict();

const estimateItemAssignmentSchema = z.object({
  version: z.number().int().positive(),
  roomId: z.string().trim().min(1).max(128),
  catalogueId: z.string().trim().min(1).max(64)
}).strict();
const editDrawingBase = z.object({
  version: z.number().int().positive(),
  displayTitle: z.string().trim().min(1).max(500).optional(),
  crop: cropSchema.optional(),
  verified: z.boolean().optional()
});
const editDrawingSchema = z.union([
  editDrawingBase.extend({
    roomId: z.string().trim().min(1).max(128),
    catalogueId: z.string().trim().min(1).max(64)
  }).strict(),
  editDrawingBase.extend({
    roomId: z.string().trim().min(1).max(128),
    scopeSectionId: z.string().trim().min(1).max(64)
  }).strict(),
  editDrawingBase.strict()
]).refine(
  (value) => Object.keys(value).some((key) => key !== "version"),
  { message: "Provide at least one drawing change." }
);
const annotationDraftSchema = z.object({
  version: z.number().int().nonnegative(),
  annotations: annotationDocumentSchema
}).strict();
const drawingDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    version: z.number().int().positive(),
    decision: z.literal("approve")
  }).strict(),
  z.object({
    version: z.number().int().positive(),
    decision: z.literal("request_changes"),
    summary: z.string().min(1).max(1_000).refine(
      (value) => value.trim().length > 0,
      { message: "A change summary is required." }
    ),
    annotations: annotationDocumentSchema.refine(
      (value) => value.elements.length > 0,
      { message: "Add at least one annotation or text note." }
    )
  }).strict()
]);
const replacementBodySchema = z.object({
  version: z.coerce.number().int().positive()
}).strict();
const removeDrawingSchema = z.object({ version: z.number().int().positive() }).strict();
const createManualDrawingBase = z.object({
  displayTitle: z.string().trim().min(1).max(500),
  crop: cropSchema
});
const createManualDrawingSchema = z.union([
  createManualDrawingBase.extend({
    roomId: z.string().trim().min(1).max(128),
    catalogueId: z.string().trim().min(1).max(64)
  }).strict(),
  createManualDrawingBase.extend({
    roomId: z.string().trim().min(1).max(128),
    scopeSectionId: z.string().trim().min(1).max(64)
  }).strict()
]);

export function createEstimateDesignsRouter(
  authService: AuthService,
  estimateDesigns: EstimateDesignService,
  maxUploadBytes: number
): Router {
  const router = Router();
  const protectedRoute = authenticate(authService);

  router.post("/estimates/:estimateId/design-renders/start", protectedRoute, requireOperation("POST /estimates/:estimateId/design-renders/start"),
    validateBody(z.object({ expectedDesignPlanVersion: z.number().int().positive() }).strict()), async (request, response, next) => {
      try {
        response.json({ data: await estimateDesigns.startRenders(request.authenticatedUser!, request.params.estimateId as string, request.body.expectedDesignPlanVersion) });
      } catch (error) {
        next(error);
      }
    });

  router.post("/estimates/:estimateId/design-renders/send", protectedRoute, requireOperation("POST /estimates/:estimateId/design-renders/send"),
    validateBody(z.object({ uploadId: z.string().trim().min(1).max(128), expectedDesignPlanVersion: z.number().int().positive() }).strict()),
    async (request, response, next) => {
      try { response.json({ data: await estimateDesigns.sendRender(request.authenticatedUser!, String(request.params.estimateId), request.body.uploadId, request.body.expectedDesignPlanVersion) }); }
      catch (error) { next(error); }
    });
  router.get("/estimate-design-uploads/:uploadId/render-pdf", protectedRoute, requireOperation("GET /estimate-design-uploads/:uploadId/render-pdf"),
    renderPdf((user, request) => estimateDesigns.designerRenderPdf(user, String(request.params.uploadId))));
  router.get("/design-render-rounds/:roundId/pdf", protectedRoute, requireOperation("GET /design-render-rounds/:roundId/pdf"),
    renderPdf((user, request) => estimateDesigns.designerSubmittedRenderPdf(user, String(request.params.roundId))));
  router.get("/client/estimates/:estimateId/design-render", protectedRoute, requireOperation("GET /client/estimates/:estimateId/design-render"),
    async (request, response, next) => {
      try { response.json({ data: await estimateDesigns.readClientRender(request.authenticatedUser!, String(request.params.estimateId)) }); }
      catch (error) { next(error); }
    });
  router.get("/client/design-render-rounds/:roundId/pdf", protectedRoute, requireOperation("GET /client/design-render-rounds/:roundId/pdf"),
    renderPdf((user, request) => estimateDesigns.clientRenderPdf(user, String(request.params.roundId))));
  router.post("/client/design-render-rounds/:roundId/decision", protectedRoute, requireOperation("POST /client/design-render-rounds/:roundId/decision"),
    validateBody(z.discriminatedUnion("decision", [
      z.object({ decision: z.literal("approve") }).strict(),
      z.object({ decision: z.literal("request_changes"), note: z.string().trim().min(1).max(1000) }).strict()
    ])),
    async (request, response, next) => {
      try { response.json({ data: await estimateDesigns.decideRender(request.authenticatedUser!, String(request.params.roundId), request.body.decision, request.body.note ?? "") }); }
      catch (error) { next(error); }
    });

  router.post(
    "/estimates/:estimateId/design-uploads",
    protectedRoute,
    requireOperation("POST /estimates/:estimateId/design-uploads"),
    uploadSingleFile(maxUploadBytes, { maxFields: 1 }),
    validateBody(designLayoutUploadSchema),
    async (request, response, next) => {
      try {
        response.status(201).json({ data: await estimateDesigns.upload(request.authenticatedUser!, request.params.estimateId as string, request.validatedUpload!, request.body.layoutType) });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch("/estimate-design-uploads/:uploadId/layout-type", protectedRoute, requireOperation("PATCH /estimate-design-uploads/:uploadId/layout-type"), validateBody(classifyDesignLayoutSchema), async (request, response, next) => {
    try { response.json({ data: await estimateDesigns.classifyLayoutType(request.authenticatedUser!, request.params.uploadId as string, request.body) }); } catch (error) { next(error); }
  });
  router.get("/estimates/:estimateId/design-uploads", protectedRoute, requireOperation("GET /estimates/:estimateId/design-uploads"), async (request, response, next) => {
    try {
      response.json({ data: await estimateDesigns.listEstimator(request.authenticatedUser!, request.params.estimateId as string) });
    } catch (error) {
      next(error);
    }
  });
  router.delete("/estimate-design-uploads/:uploadId", protectedRoute, requireOperation("DELETE /estimate-design-uploads/:uploadId"), async (request, response, next) => {
    try { response.json({ data: await estimateDesigns.deleteUpload(request.authenticatedUser!, request.params.uploadId as string) }); } catch (error) { next(error); }
  });
  router.post("/estimate-design-uploads/:uploadId/retry", protectedRoute, requireOperation("POST /estimate-design-uploads/:uploadId/retry"), async (request, response, next) => {
    try { response.json({ data: await estimateDesigns.retryUpload(request.authenticatedUser!, request.params.uploadId as string) }); } catch (error) { next(error); }
  });

  router.get("/estimate-design-source-pages/:pageId/image", protectedRoute, requireOperation("GET /estimate-design-source-pages/:pageId/image"), streamImage((user, id) => estimateDesigns.sourceImage(user, id)));
  router.post(
    "/estimate-design-source-pages/:pageId/drawings",
    protectedRoute,
    requireOperation("POST /estimate-design-source-pages/:pageId/drawings"),
    validateBody(createManualDrawingSchema),
    async (request, response, next) => {
      try {
        response.status(201).json({
          data: await estimateDesigns.createManualDrawing(
            request.authenticatedUser!,
            request.params.pageId as string,
            request.body
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.get("/estimate-design-revisions/:revisionId/image", protectedRoute, requireOperation("GET /estimate-design-revisions/:revisionId/image"), streamImage((user, id) => estimateDesigns.revisionImage(user, id)));
  router.get(
    "/client/estimates/:estimateId/design-drawings",
    protectedRoute,
    requireOperation("GET /client/estimates/:estimateId/design-drawings"),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.listClient(
            request.authenticatedUser!,
            request.params.estimateId as string
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.put(
    "/client/estimate-design-revisions/:revisionId/annotation-draft",
    protectedRoute,
    requireOperation("PUT /client/estimate-design-revisions/:revisionId/annotation-draft"),
    validateBody(annotationDraftSchema),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.saveAnnotationDraft(
            request.authenticatedUser!,
            request.params.revisionId as string,
            request.body
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.post(
    "/client/estimate-design-revisions/:revisionId/decision",
    protectedRoute,
    requireOperation("POST /client/estimate-design-revisions/:revisionId/decision"),
    validateBody(drawingDecisionSchema),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.decideDrawing(
            request.authenticatedUser!,
            request.params.revisionId as string,
            request.body
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.patch(
    "/estimate-design-drawings/:drawingId",
    protectedRoute,
    requireOperation("PATCH /estimate-design-drawings/:drawingId"),
    validateBody(editDrawingSchema),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.editDrawing(
            request.authenticatedUser!,
            request.params.drawingId as string,
            request.body
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.put(
    "/estimate-design-drawings/:drawingId/estimate-item",
    protectedRoute,
    requireOperation("PUT /estimate-design-drawings/:drawingId/estimate-item"),
    validateBody(estimateItemAssignmentSchema),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.assignEstimateItem(
            request.authenticatedUser!,
            request.params.drawingId as string,
            request.body
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.delete(
    "/estimate-design-drawings/:drawingId",
    protectedRoute,
    requireOperation("DELETE /estimate-design-drawings/:drawingId"),
    validateBody(removeDrawingSchema),
    async (request, response, next) => {
      try { response.json({ data: await estimateDesigns.removeDrawing(request.authenticatedUser!, request.params.drawingId as string, request.body.version) }); } catch (error) { next(error); }
    }
  );
  router.post(
    "/estimate-design-drawings/:drawingId/replacement",
    protectedRoute,
    requireOperation("POST /estimate-design-drawings/:drawingId/replacement"),
    uploadSingleFile(maxUploadBytes, 1),
    validateBody(replacementBodySchema),
    async (request, response, next) => {
      try {
        response.status(201).json({
          data: await estimateDesigns.replaceDrawing(
            request.authenticatedUser!,
            request.params.drawingId as string,
            { version: request.body.version, file: request.validatedUpload! }
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );
  router.post(
    "/estimates/:estimateId/design-drawings/submit",
    protectedRoute,
    requireOperation("POST /estimates/:estimateId/design-drawings/submit"),
    async (request, response, next) => {
      try {
        response.json({
          data: await estimateDesigns.submitDrawings(
            request.authenticatedUser!,
            request.params.estimateId as string
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

function streamImage(load: (user: NonNullable<Request["authenticatedUser"]>, id: string) => Promise<NodeJS.ReadableStream>) {
  return async (request: Request, response: Response, next: NextFunction) => {
    try {
      response.setHeader("Content-Type", "image/png");
      response.setHeader("Cache-Control", "private, no-store");
      await pipeline(await load(request.authenticatedUser!, String(request.params.pageId ?? request.params.revisionId)), response);
    } catch (error) {
      if (response.headersSent) {
        response.destroy(error instanceof Error ? error : undefined);
        return;
      }
      next(error);
    }
  };
}

function renderPdf(load: (user: NonNullable<Request["authenticatedUser"]>, request: Request) => Promise<{ filename: string; bytes: Buffer }>) {
  return async (request: Request, response: Response, next: NextFunction) => {
    try {
      const file = await load(request.authenticatedUser!, request);
      response.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": "inline" })
        .type("application/pdf").send(file.bytes);
    } catch (error) { next(error); }
  };
}
