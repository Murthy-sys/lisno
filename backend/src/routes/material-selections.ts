import { pipeline } from "node:stream/promises";
import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody } from "../middleware/validate.js";
import { uploadSingleFile } from "../middleware/upload.js";
import { materialSelectionRowPrepareSchema, materialSelectionRowActionSchema, materialSelectionRowCommandSchema, materialSelectionConfigureSchema, materialSelectionAddSchema, materialSelectionDraftSchema, materialSelectionActionSchema, materialSelectionCommandSchema } from "../domain/material-selections.js";
import type { AuthService } from "../services/auth.service.js";
import type { MaterialSelectionsService } from "../services/material-selections.service.js";
export function createMaterialSelectionsRouter(auth: AuthService, service: MaterialSelectionsService, maxUploadBytes: number) {
  const router = Router(); const protect = authenticate(auth);
  const base = "/projects/:projectId/material-selections";
  router.get(base, protect, requireOperation("GET /projects/:projectId/material-selections"), async (request, response, next) => {
    try { response.set("Cache-Control", "private, no-store").json({ data: await service.list(request.authenticatedUser!, String(request.params.projectId)) }); } catch (error) { next(error); }
  });
  router.get(`${base}/available-main-lines`, protect, requireOperation("GET /projects/:projectId/material-selections/available-main-lines"), async (request, response, next) => {
    try { response.set("Cache-Control", "private, no-store").json({ data: await service.availableMainLines(request.authenticatedUser!, String(request.params.projectId)) }); } catch (error) { next(error); }
  });
  router.post(base, protect, requireOperation("POST /projects/:projectId/material-selections"), validateBody(materialSelectionAddSchema), async (request, response, next) => {
    try { response.json({ data: await service.addMainLine(request.authenticatedUser!, String(request.params.projectId), request.body) }); } catch (error) { next(error); }
  });
  router.post(`${base}/:selectionId/image-draft`, protect, requireOperation("POST /projects/:projectId/material-selections/:selectionId/image-draft"), validateBody(materialSelectionCommandSchema), async (request, response, next) => {
    try { response.json({ data: await service.initializeImages(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), request.body) }); } catch (error) { next(error); }
  });
  router.get(`${base}/:selectionId`, protect, requireOperation("GET /projects/:projectId/material-selections/:selectionId"), async (request, response, next) => {
    try { response.set("Cache-Control", "private, no-store").json({ data: await service.get(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId)) }); } catch (error) { next(error); }
  });
  router.put(`${base}/:selectionId/configured-draft`, protect, requireOperation("PUT /projects/:projectId/material-selections/:selectionId/configured-draft"), validateBody(materialSelectionConfigureSchema), async (request, response, next) => {
    try { response.json({ data: await service.configureMaterials(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), request.body) }); } catch (error) { next(error); }
  });
  router.put(`${base}/:selectionId/draft`, protect, requireOperation("PUT /projects/:projectId/material-selections/:selectionId/draft"), validateBody(materialSelectionDraftSchema), async (request, response, next) => {
    try { response.json({ data: await service.saveDraft(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), request.body) }); } catch (error) { next(error); }
  });
  router.post(`${base}/:selectionId/rounds/:roundId/actions`, protect, requireOperation("POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/actions"), validateBody(materialSelectionActionSchema), async (request, response, next) => {
    try { response.json({ data: await service.act(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.roundId), request.body) }); } catch (error) { next(error); }
  });
  const imageRoute = `${base}/:selectionId/rounds/:roundId/options/:optionId/image`;
  router.post(imageRoute, protect, requireOperation("POST /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image"),
    async (request, _response, next) => { try { await service.authorizeUpload(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.roundId), String(request.params.optionId)); next(); } catch (error) { next(error); } },
    uploadSingleFile(maxUploadBytes, { fieldName: "image", maxFields: 3, allowedDetectedMimeTypes: new Set(["image/jpeg", "image/png", "image/webp"]), allowedTypeMessage: "Choose a JPEG, PNG or WebP image." }), validateBody(materialSelectionCommandSchema), async (request, response, next) => {
      try { response.status(201).json({ data: await service.uploadImage(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.roundId), String(request.params.optionId), request.body, request.validatedUpload!) }); } catch (error) { next(error); }
    });
  router.delete(imageRoute, protect, requireOperation("DELETE /projects/:projectId/material-selections/:selectionId/rounds/:roundId/options/:optionId/image"), validateBody(materialSelectionCommandSchema), async (request, response, next) => {
    try { response.json({ data: await service.removeImage(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.roundId), String(request.params.optionId), request.body) }); } catch (error) { next(error); }
  });
  router.put(`${base}/:selectionId/material-items/:materialItemId/draft`, protect, requireOperation("PUT /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/draft"), validateBody(materialSelectionRowPrepareSchema), async (request, response, next) => {
    try { response.json({ data: await service.prepareRow(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.materialItemId), request.body) }); } catch (error) { next(error); }
  });
  router.post(`${base}/:selectionId/material-items/:materialItemId/rounds/:roundId/actions`, protect, requireOperation("POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/actions"), validateBody(materialSelectionRowActionSchema), async (request, response, next) => {
    try { response.json({ data: await service.actRow(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.materialItemId), String(request.params.roundId), request.body) }); } catch (error) { next(error); }
  });
  const rowImageRoute = `${base}/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image`;
  router.post(rowImageRoute, protect, requireOperation("POST /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image"),
    async (request, _response, next) => { try { await service.authorizeRowUpload(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.materialItemId), String(request.params.roundId), String(request.params.optionId)); next(); } catch (error) { next(error); } },
    uploadSingleFile(maxUploadBytes, { fieldName: "image", maxFields: 4, allowedDetectedMimeTypes: new Set(["image/jpeg", "image/png", "image/webp"]), allowedTypeMessage: "Choose a JPEG, PNG or WebP image." }), validateBody(materialSelectionRowCommandSchema), async (request, response, next) => {
      try { response.status(201).json({ data: await service.uploadRowImage(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.materialItemId), String(request.params.roundId), String(request.params.optionId), request.body, request.validatedUpload!) }); } catch (error) { next(error); }
    });
  router.delete(rowImageRoute, protect, requireOperation("DELETE /projects/:projectId/material-selections/:selectionId/material-items/:materialItemId/rounds/:roundId/options/:optionId/image"), validateBody(materialSelectionRowCommandSchema), async (request, response, next) => {
    try { response.json({ data: await service.removeRowImage(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.materialItemId), String(request.params.roundId), String(request.params.optionId), request.body) }); } catch (error) { next(error); }
  });
  router.get(`${base}/:selectionId/images/:imageId`, protect, requireOperation("GET /projects/:projectId/material-selections/:selectionId/images/:imageId"), async (request, response, next) => {
    try { const file = await service.image(request.authenticatedUser!, String(request.params.projectId), String(request.params.selectionId), String(request.params.imageId));
      response.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Length": String(file.byteSize), "Content-Disposition": "inline" }).type(file.mimeType);
      await pipeline(file.stream, response);
    } catch (error) { if (response.headersSent) response.destroy(); else next(error); }
  });
  return router;
}
